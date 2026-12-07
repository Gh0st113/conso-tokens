// Serveur HTTP local de conso-tokens (node:http, zéro dépendance, écoute 127.0.0.1 uniquement).
// Sert page/index.html quasi intacte dans une coquille HTML5 avec D3 v7 embarqué, theme.css, shim-dash.js et
// <data>/export/*.json, plus POST /api/update protégé (Host/Origin/Content-Type stricts, verrou lecture/écriture).
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { spawn } from 'node:child_process';

export const PORT_DEFAUT = 8421;
export const HOTE_LOCAL = '127.0.0.1';
const LIMITE_CORPS = 1024;
const LIMITE_SORTIE = 1024 * 1024;
const DELAI_MAJ_MS = 120_000;
const NOM_EXPORT = /^(_tables|[a-zA-Z0-9_-]+)\.json$/;
// 'unsafe-inline' reste nécessaire en PR 1 pour les 5 <script> et <style> inline de page/index.html ;
// default-src 'self' et connect-src 'self' garantissent le 100 % hors ligne.
const CSP_HTML = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "
  + "img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const SCRIPT_API_LOCALE = 'window.__CONSO_LOCAL_API__ = true;\n';

const ASSETS_STATIQUES = new Map([
  ['/theme.css', { fichier: 'theme.css', type: 'text/css; charset=utf-8' }],
  ['/shim-dash.js', { fichier: 'shim-dash.js', type: 'text/javascript; charset=utf-8' }],
  ['/vendor/d3.v7.min.js', { fichier: join('vendor', 'd3.v7.min.js'), type: 'text/javascript; charset=utf-8' }],
]);

export const validerHote = (enteteHote, port) => typeof enteteHote === 'string'
  && enteteHote.toLowerCase() === `${HOTE_LOCAL}:${port}`;

export const nomExportValide = segment => typeof segment === 'string' && NOM_EXPORT.test(segment);

export function validerRequeteMaj(req, port) {
  if (req.method !== 'POST') return { statut: 405, message: 'Méthode non autorisée (POST requis)' };
  if (!validerHote(req.headers.host, port)) {
    return { statut: 403, message: `En-tête Host refusé (attendu ${HOTE_LOCAL}:${port})` };
  }
  const origineAttendue = `http://${HOTE_LOCAL}:${port}`;
  if (req.headers.origin !== origineAttendue) return { statut: 403, message: 'En-tête Origin refusé' };
  const secSite = req.headers['sec-fetch-site'];
  if (secSite !== undefined && secSite !== 'same-origin') return { statut: 403, message: 'Requête cross-site refusée' };
  const ct = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
  if (ct !== 'application/json') return { statut: 415, message: 'Content-Type application/json requis' };
  return null;
}

// Coquille HTML5 à chemins relatifs : fonctionne sur 127.0.0.1 et, sans local-api.js, en statique sous un sous-chemin
export function construireCoquille(htmlPage, { apiLocale = true } = {}) {
  const baliseApi = apiLocale ? '  <script src="local-api.js"></script>\n' : '';
  return `<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>conso-tokens</title>
  <link rel="stylesheet" href="theme.css">
</head>
<body>
${baliseApi}  <script src="vendor/d3.v7.min.js"></script>
  <script src="shim-dash.js"></script>
  <main class="cc-wrap">
${htmlPage}
  </main>
</body>
</html>
`;
}

export function extraireControles(sortie) {
  const lignes = String(sortie ?? '').split(/\r?\n/);
  const idx = lignes.findIndex(l => l.startsWith('CONTRÔLES :'));
  if (idx < 0) return { resume: null, details: [] };
  const details = [];
  for (let i = idx + 1; i < lignes.length; i++) {
    if (!lignes[i].startsWith('  ')) break;
    const texte = lignes[i].trim();
    if (texte) details.push(texte);
  }
  return { resume: lignes[idx].slice('CONTRÔLES :'.length).trim(), details };
}

export function lireOptionsServeur(argv) {
  let port = PORT_DEFAUT;
  let portVu = false;
  let noOpen = false;
  let sansOuvrir = false;
  let aide = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { aide = true; continue; }
    if (a === '--no-open') { noOpen = true; continue; }
    if (a === '--sans-ouvrir') { sansOuvrir = true; continue; }
    if (a === '--port') {
      if (portVu) throw new Error('--port ne peut être donné qu’une fois');
      const brut = argv[++i];
      if (!brut || !/^[0-9]+$/.test(brut)) throw new Error('--port attend un entier entre 0 et 65535');
      const n = Number(brut);
      if (n < 0 || n > 65535) throw new Error('--port attend un entier entre 0 et 65535');
      port = n;
      portVu = true;
      continue;
    }
    throw new Error(`option inconnue « ${a} »`);
  }
  if (noOpen && sansOuvrir) {
    throw new Error('--no-open et --sans-ouvrir : deux noms de la même option, n’en garder qu’un');
  }
  return { port, sansOuvrir: noOpen || sansOuvrir, aide };
}

function lancerScript(cheminScript, { delaiMs = DELAI_MAJ_MS, signal } = {}) {
  return new Promise(resolveProm => {
    if (signal?.aborted) return resolveProm({ code: 1, stdout: '', stderr: 'Arrêt du serveur', expire: false });
    const fils = spawn(process.execPath, [cheminScript], { stdio: ['ignore', 'pipe', 'pipe'] });
    const outChunks = [];
    const errChunks = [];
    let outTaille = 0;
    let errTaille = 0;
    let expire = false;
    const accumuler = (chunks, taille, morceau) => {
      if (taille >= LIMITE_SORTIE) return taille;
      chunks.push(morceau);
      return taille + morceau.length;
    };
    fils.stdout.on('data', d => { outTaille = accumuler(outChunks, outTaille, d); });
    fils.stderr.on('data', d => { errTaille = accumuler(errChunks, errTaille, d); });
    const surArret = () => { fils.kill(); };
    signal?.addEventListener('abort', surArret, { once: true });
    const chrono = setTimeout(() => { expire = true; fils.kill(); }, delaiMs);
    const finir = (code, errExtra) => {
      clearTimeout(chrono);
      signal?.removeEventListener('abort', surArret);
      const stdout = Buffer.concat(outChunks).toString('utf8');
      const stderr = errExtra ?? Buffer.concat(errChunks).toString('utf8');
      resolveProm({ code, stdout, stderr, expire });
    };
    fils.on('error', e => finir(1, e.message));
    fils.on('close', code => finir(code ?? 1));
  });
}

const derniereLigne = texte => String(texte ?? '').trim().split(/\r?\n/).filter(Boolean).at(-1) ?? '';

export async function executerMajParDefaut(dossierCode, { delaiMs = DELAI_MAJ_MS, signal } = {}) {
  const agg = await lancerScript(join(dossierCode, 'agreger.mjs'), { delaiMs, signal });
  if (agg.code !== 0) {
    const msg = agg.expire ? 'Délai dépassé (aggregate)' : derniereLigne(agg.stderr || agg.stdout) || 'Échec aggregate';
    return { ok: false, etape: 'aggregate', message: msg };
  }
  const exp = await lancerScript(join(dossierCode, 'exporter.mjs'), { delaiMs, signal });
  if (exp.code !== 0) {
    const msg = exp.expire ? 'Délai dépassé (export)' : derniereLigne(exp.stderr || exp.stdout) || 'Échec export';
    return { ok: false, etape: 'export', message: msg };
  }
  const { resume, details } = extraireControles(exp.stdout);
  return { ok: true, controles: resume ?? 'inconnu', controlesDetails: details };
}

function lireCorpsLimite(req) {
  return new Promise((resolveProm, rejectProm) => {
    const longueur = Number(req.headers['content-length']);
    if (Number.isFinite(longueur) && longueur > LIMITE_CORPS) {
      rejectProm(Object.assign(new Error('Corps trop volumineux'), { statut: 413 }));
      return;
    }
    const morceaux = [];
    let taille = 0;
    let regle = false;
    req.on('data', chunk => {
      if (regle) return;
      taille += chunk.length;
      if (taille > LIMITE_CORPS) {
        regle = true;
        morceaux.length = 0;
        req.pause();
        rejectProm(Object.assign(new Error('Corps trop volumineux'), { statut: 413 }));
        return;
      }
      morceaux.push(chunk);
    });
    req.on('end', () => {
      if (regle) return;
      regle = true;
      resolveProm(Buffer.concat(morceaux).toString('utf8'));
    });
    req.on('close', () => {
      if (!regle && !req.complete) {
        regle = true;
        rejectProm(Object.assign(new Error('Connexion fermée avant fin de requête'), { statut: 400 }));
      }
    });
    req.on('error', e => { if (!regle) { regle = true; rejectProm(e); } });
  });
}

function entetes(type, extra = {}) {
  return {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    ...extra,
  };
}

function envoyerTexte(res, statut, texte, extra = {}) {
  if (res.writableEnded) return;
  res.writeHead(statut, entetes('text/plain; charset=utf-8', extra));
  res.end(texte);
}

function envoyerJson(res, statut, valeur, extra = {}) {
  if (res.writableEnded) return;
  res.writeHead(statut, entetes('application/json; charset=utf-8', extra));
  res.end(JSON.stringify(valeur));
}

export function creerServeur({ dossierPage, dossierDonnees, executerMaj, port = PORT_DEFAUT }) {
  const racinePage = resolve(dossierPage);
  const dossierExport = resolve(dossierDonnees, 'export');
  const arretCtrl = new AbortController();
  let majEnCours = null;
  let lecturesEnCours = 0;
  const attenteLectures = [];
  let generation = 0;

  const portReel = () => {
    const adr = serveur.address();
    return adr && typeof adr === 'object' ? adr.port : port;
  };

  // Jeton de génération : change sur chaque POST /api/update ET si _tables.json est réécrit hors du serveur
  const jetonGeneration = async () => {
    const info = await stat(join(dossierExport, '_tables.json')).catch(() => null);
    return `${generation}-${Math.trunc(info?.mtimeMs ?? 0)}`;
  };

  async function attendreFinMaj(res) {
    while (majEnCours) {
      let deconnecte = false;
      let reveil = null;
      const surFermeture = () => {
        if (!res.writableFinished) { deconnecte = true; reveil?.(); }
      };
      res.once('close', surFermeture);
      try {
        await Promise.race([majEnCours, new Promise(r => { reveil = r; })]);
      } finally {
        res.off('close', surFermeture);
      }
      if (deconnecte) return false;
    }
    return true;
  }

  async function servirExport(req, res, segment) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return envoyerTexte(res, 405, 'Méthode non autorisée', { Allow: 'GET, HEAD', Connection: 'close' });
    }
    if (!nomExportValide(segment)) return envoyerTexte(res, 404, 'Introuvable');
    const chemin = resolve(dossierExport, segment);
    if (!chemin.startsWith(dossierExport + sep)) return envoyerTexte(res, 404, 'Introuvable');

    if (!(await attendreFinMaj(res))) return;
    lecturesEnCours++;
    try {
      const contenu = await readFile(chemin);
      const gen = await jetonGeneration();
      if (res.writableEnded) return;
      res.writeHead(200, entetes('application/json; charset=utf-8', { 'X-Conso-Gen': gen }));
      res.end(req.method === 'HEAD' ? undefined : contenu);
    } catch (e) {
      if (e.code === 'ENOENT') envoyerTexte(res, 404, 'Table introuvable');
      else envoyerTexte(res, 500, 'Lecture impossible');
    } finally {
      lecturesEnCours--;
      if (lecturesEnCours === 0) while (attenteLectures.length) attenteLectures.shift()();
    }
  }

  async function traiterMaj(req, res) {
    const refus = validerRequeteMaj(req, portReel());
    if (refus) {
      const extra = refus.statut === 405 ? { Allow: 'POST', Connection: 'close' } : { Connection: 'close' };
      return envoyerJson(res, refus.statut, { ok: false, message: refus.message }, extra);
    }
    let brut = '';
    try { brut = await lireCorpsLimite(req); }
    catch (e) {
      const statut = e.statut === 413 ? 413 : 400;
      const extra = statut === 413 ? { Connection: 'close' } : {};
      return envoyerJson(res, statut, { ok: false, message: e.message }, extra);
    }
    if (brut.trim()) {
      try {
        const parsed = JSON.parse(brut);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return envoyerJson(res, 400, { ok: false, message: 'Corps JSON invalide' });
        }
      } catch {
        return envoyerJson(res, 400, { ok: false, message: 'Corps JSON invalide' });
      }
    }
    // Prise de verrou synchrone avant tout await : deux POST simultanés ne peuvent jamais lancer deux écritures
    if (majEnCours) {
      return envoyerJson(res, 409, { ok: false, erreur: 'occupe', message: 'Mise à jour déjà en cours' });
    }
    let libererMaj;
    majEnCours = new Promise(r => { libererMaj = r; });
    const debut = Date.now();
    try {
      if (lecturesEnCours > 0) await new Promise(r => attenteLectures.push(r));
      const resultat = await executerMaj({ signal: arretCtrl.signal });
      generation++;
      if (!resultat?.ok) {
        return envoyerJson(res, 500, {
          ok: false,
          etape: resultat?.etape ?? 'update',
          message: resultat?.message || 'Échec de la mise à jour',
        });
      }
      return envoyerJson(res, 200, {
        ok: true,
        controles: resultat.controles ?? 'OK',
        controlesDetails: Array.isArray(resultat.controlesDetails) ? resultat.controlesDetails : [],
        dureeMs: Date.now() - debut,
        misAJourLe: new Date().toISOString(),
      });
    } catch (e) {
      generation++;
      return envoyerJson(res, 500, { ok: false, etape: 'update', message: e?.message || 'Erreur interne' });
    } finally {
      majEnCours = null;
      libererMaj();
    }
  }

  const serveur = createServer(async (req, res) => {
    const p = portReel();
    if (!validerHote(req.headers.host, p)) {
      return envoyerTexte(res, 403, `Accès limité à http://${HOTE_LOCAL}:${p}/`, { Connection: 'close' });
    }
    let pathname;
    try { pathname = new URL(req.url ?? '/', `http://${HOTE_LOCAL}:${p}`).pathname; }
    catch { return envoyerTexte(res, 400, 'Requête invalide', { Connection: 'close' }); }

    if (pathname === '/api/update') return traiterMaj(req, res);
    if (pathname.startsWith('/export/')) return servirExport(req, res, pathname.slice('/export/'.length));

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return envoyerTexte(res, 405, 'Méthode non autorisée', { Allow: 'GET, HEAD', Connection: 'close' });
    }
    if (pathname === '/favicon.ico') {
      res.writeHead(204, entetes('image/x-icon'));
      return res.end();
    }
    if (pathname === '/local-api.js') {
      res.writeHead(200, entetes('text/javascript; charset=utf-8'));
      return res.end(req.method === 'HEAD' ? undefined : SCRIPT_API_LOCALE);
    }
    if (pathname === '/' || pathname === '/index.html') {
      try {
        const html = await readFile(join(racinePage, 'index.html'), 'utf8');
        const page = construireCoquille(html, { apiLocale: true });
        res.writeHead(200, entetes('text/html; charset=utf-8', { 'Content-Security-Policy': CSP_HTML }));
        return res.end(req.method === 'HEAD' ? undefined : page);
      } catch {
        return envoyerTexte(res, 500, 'Page introuvable');
      }
    }
    const asset = ASSETS_STATIQUES.get(pathname);
    if (asset) {
      try {
        const contenu = await readFile(join(racinePage, asset.fichier));
        res.writeHead(200, entetes(asset.type));
        return res.end(req.method === 'HEAD' ? undefined : contenu);
      } catch {
        return envoyerTexte(res, 404, 'Ressource introuvable');
      }
    }
    return envoyerTexte(res, 404, 'Introuvable');
  });

  const demarrer = () => new Promise((resolveProm, rejectProm) => {
    serveur.once('error', rejectProm);
    serveur.listen(port, HOTE_LOCAL, () => {
      serveur.off('error', rejectProm);
      const p = portReel();
      resolveProm({ hote: HOTE_LOCAL, port: p, url: `http://${HOTE_LOCAL}:${p}/` });
    });
  });

  const arreter = async () => {
    arretCtrl.abort();
    serveur.closeAllConnections?.();
    await new Promise(resolveProm => serveur.close(() => resolveProm()));
    if (majEnCours) await majEnCours;
  };

  return { serveur, demarrer, arreter };
}
