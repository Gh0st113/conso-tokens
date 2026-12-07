// Tests du serveur HTTP local (lib/serveur.mjs), du thème CSS (30 variables) et du shim (page/shim-dash.js).
// Port éphémère (0) sur 127.0.0.1 et dossier temporaire : aucun effet sur les vraies données.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import {
  creerServeur, construireCoquille, extraireControles, lireOptionsServeur, nomExportValide, validerHote,
} from './serveur.mjs';

const PAGE_DIR = new URL('../page', import.meta.url);
const PAGE_PATH = PAGE_DIR.pathname.replace(/^\/([A-Za-z]:)/, '$1');

function requete({ port, method = 'GET', path = '/', headers = {}, body = null }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, res => {
      const morceaux = [];
      res.on('data', c => morceaux.push(c));
      res.on('end', () => resolve({
        statut: res.statusCode,
        headers: res.headers,
        texte: Buffer.concat(morceaux).toString('utf8'),
      }));
    });
    req.on('error', reject);
    if (body !== null) req.write(body);
    req.end();
  });
}

function creerDossierExport(tables = { semaines: [{ debut: '2026-10-18', cout: 42 }] }) {
  const base = mkdtempSync(join(tmpdir(), 'conso-serveur-'));
  const exp = join(base, 'export');
  mkdirSync(exp, { recursive: true });
  for (const [nom, rows] of Object.entries(tables)) {
    writeFileSync(join(exp, `${nom}.json`), JSON.stringify(rows));
  }
  writeFileSync(join(exp, '_tables.json'), JSON.stringify(Object.keys(tables).sort()));
  writeFileSync(join(base, 'donnees.json'), '{"secret":"ne-jamais-servir"}');
  return base;
}

test('theme.css : définit les 30 variables CSS utilisées par page/index.html', () => {
  const html = readFileSync(new URL('../page/index.html', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../page/theme.css', import.meta.url), 'utf8');
  const attendues = [...new Set([...html.matchAll(/var\((--[a-zA-Z0-9-]+)\)/g)].map(m => m[1]))].sort();
  assert.equal(attendues.length, 30);
  const manquantes = attendues.filter(v => !css.includes(`${v}:`));
  assert.deepEqual(manquantes, []);
});

test('helpers purs : validerHote, nomExportValide, extraireControles, lireOptionsServeur, coquille statique', () => {
  assert.equal(validerHote('127.0.0.1:8421', 8421), true);
  assert.equal(validerHote('localhost:8421', 8421), false);
  assert.equal(validerHote('evil.example:8421', 8421), false);
  assert.equal(validerHote('127.0.0.1:9999', 8421), false);

  assert.equal(nomExportValide('_tables.json'), true);
  assert.equal(nomExportValide('plafondsHebdo.json'), true);
  assert.equal(nomExportValide('../donnees.json'), false);
  assert.equal(nomExportValide('%2e%2e/donnees.json'), false);
  assert.equal(nomExportValide('sous/table.json'), false);
  assert.equal(nomExportValide('table.txt'), false);

  assert.deepEqual(extraireControles('semaines: 2\nCONTRÔLES : OK\n'), { resume: 'OK', details: [] });
  assert.deepEqual(extraireControles(
    'CONTRÔLES : 0 anomalie(s), 1 à vérifier\n  À VÉRIFIER : sonar muet ?\nDÉPÔT : 1 fichier\n',
  ), { resume: '0 anomalie(s), 1 à vérifier', details: ['À VÉRIFIER : sonar muet ?'] });
  assert.deepEqual(extraireControles('sans ligne'), { resume: null, details: [] });

  assert.deepEqual(lireOptionsServeur([]), { port: 8421, sansOuvrir: false, aide: false });
  assert.deepEqual(lireOptionsServeur(['--port', '0', '--no-open']), { port: 0, sansOuvrir: true, aide: false });
  assert.deepEqual(lireOptionsServeur(['--sans-ouvrir']), { port: 8421, sansOuvrir: true, aide: false });
  assert.throws(() => lireOptionsServeur(['--no-open', '--sans-ouvrir']), /deux noms/);
  assert.throws(() => lireOptionsServeur(['--port', '70000']), /0 et 65535/);
  assert.throws(() => lireOptionsServeur(['--port', 'abc']), /0 et 65535/);
  assert.throws(() => lireOptionsServeur(['--inconnu']), /option inconnue/);

  const locale = construireCoquille('<p>ok</p>', { apiLocale: true });
  const statique = construireCoquille('<p>ok</p>', { apiLocale: false });
  assert.ok(locale.includes('<script src="local-api.js"></script>'));
  assert.ok(!statique.includes('local-api.js'));
  assert.ok(statique.includes('<script src="vendor/d3.v7.min.js"></script>'));
  assert.ok(statique.includes('<script src="shim-dash.js"></script>'));
});

test('routes valides, port 0, en-têtes sécurité et absence CORS', async () => {
  const donnees = creerDossierExport();
  const srv = creerServeur({
    dossierPage: PAGE_PATH, dossierDonnees: donnees, executerMaj: async () => ({ ok: true }), port: 0,
  });
  try {
    const { port, url } = await srv.demarrer();
    assert.ok(port > 0);
    assert.equal(url, `http://127.0.0.1:${port}/`);

    const accueil = await requete({ port, path: '/' });
    assert.equal(accueil.statut, 200);
    assert.match(accueil.headers['content-type'], /text\/html/);
    assert.equal(accueil.headers['cache-control'], 'no-store');
    assert.equal(accueil.headers['x-content-type-options'], 'nosniff');
    assert.equal(accueil.headers['x-frame-options'], 'DENY');
    assert.equal(accueil.headers['access-control-allow-origin'], undefined);
    assert.match(accueil.headers['content-security-policy'], /default-src 'self'/);
    assert.ok(accueil.texte.includes('src="local-api.js"'));
    assert.ok(accueil.texte.includes('id="libelles"'));

    for (const [p, mime] of [
      ['/local-api.js', /javascript/], ['/theme.css', /text\/css/],
      ['/shim-dash.js', /javascript/], ['/vendor/d3.v7.min.js', /javascript/],
    ]) {
      const r = await requete({ port, path: p });
      assert.equal(r.statut, 200, p);
      assert.match(r.headers['content-type'], mime, p);
      assert.equal(r.headers['cache-control'], 'no-store', p);
    }

    const exp = await requete({ port, path: '/export/semaines.json' });
    assert.equal(exp.statut, 200);
    assert.ok(exp.headers['x-conso-gen']);
    assert.deepEqual(JSON.parse(exp.texte), [{ debut: '2026-10-18', cout: 42 }]);

    const fav = await requete({ port, path: '/favicon.ico' });
    assert.equal(fav.statut, 204);
  } finally {
    await srv.arreter();
    rmSync(donnees, { recursive: true, force: true });
  }
});

test('sécurité : Host/Origin/Sec-Fetch-Site/Content-Type/méthode/taille/traversée', async () => {
  const donnees = creerDossierExport();
  let appelsMaj = 0;
  const srv = creerServeur({
    dossierPage: PAGE_PATH, dossierDonnees: donnees,
    executerMaj: async () => { appelsMaj++; return { ok: true }; }, port: 0,
  });
  try {
    const { port } = await srv.demarrer();
    const okHeaders = {
      Host: `127.0.0.1:${port}`,
      Origin: `http://127.0.0.1:${port}`,
      'Content-Type': 'application/json',
    };

    // DNS rebinding : Host forgé refusé sur GET et sur POST
    const hostGet = await requete({ port, path: '/export/semaines.json', headers: { Host: `evil.test:${port}` } });
    assert.equal(hostGet.statut, 403);
    const hostLocalhost = await requete({ port, path: '/', headers: { Host: `localhost:${port}` } });
    assert.equal(hostLocalhost.statut, 403);

    // POST /api/update : refus Origin, Sec-Fetch-Site, Content-Type, méthode, corps trop grand, JSON invalide
    const sansOrigin = await requete({
      port, method: 'POST', path: '/api/update',
      headers: { Host: `127.0.0.1:${port}`, 'Content-Type': 'application/json' }, body: '{}',
    });
    assert.equal(sansOrigin.statut, 403);

    const originNull = await requete({
      port, method: 'POST', path: '/api/update', headers: { ...okHeaders, Origin: 'null' }, body: '{}',
    });
    assert.equal(originNull.statut, 403);

    const originAutrePort = await requete({
      port, method: 'POST', path: '/api/update',
      headers: { ...okHeaders, Origin: `http://127.0.0.1:${port + 1}` }, body: '{}',
    });
    assert.equal(originAutrePort.statut, 403);

    const crossSite = await requete({
      port, method: 'POST', path: '/api/update',
      headers: { ...okHeaders, 'Sec-Fetch-Site': 'cross-site' }, body: '{}',
    });
    assert.equal(crossSite.statut, 403);

    const mauvaisCt = await requete({
      port, method: 'POST', path: '/api/update',
      headers: { ...okHeaders, 'Content-Type': 'text/plain' }, body: '{}',
    });
    assert.equal(mauvaisCt.statut, 415);
    assert.equal(mauvaisCt.headers.connection, 'close');

    const postExport = await requete({
      port, method: 'POST', path: '/export/semaines.json', headers: okHeaders, body: '{}',
    });
    assert.equal(postExport.statut, 405);
    assert.equal(postExport.headers.connection, 'close');

    const getApi = await requete({ port, method: 'GET', path: '/api/update', headers: okHeaders });
    assert.equal(getApi.statut, 405);
    assert.equal(getApi.headers.allow, 'POST');

    const tropGros = await requete({
      port, method: 'POST', path: '/api/update', headers: okHeaders, body: 'x'.repeat(2048),
    });
    assert.equal(tropGros.statut, 413);

    const jsonInvalide = await requete({
      port, method: 'POST', path: '/api/update', headers: okHeaders, body: '[1,2]',
    });
    assert.equal(jsonInvalide.statut, 400);

    // Traversée de répertoire : jamais de fuite de donnees.json ni package.json
    for (const p of ['/export/../donnees.json', '/export/%2e%2e/donnees.json', '/package.json', '/config.local.json']) {
      const r = await requete({ port, path: p });
      assert.equal(r.statut, 404, p);
      assert.ok(!r.texte.includes('ne-jamais-servir'), p);
    }

    assert.equal(appelsMaj, 0);
  } finally {
    await srv.arreter();
    rmSync(donnees, { recursive: true, force: true });
  }
});

test('concurrence : 2e POST → 409, GET /export attend la fin de maj et reçoit la nouvelle génération', async () => {
  const donnees = creerDossierExport({ semaines: [{ debut: '2026-10-18', cout: 10 }] });
  let debloquer;
  const majDemarree = new Promise(r => { debloquer = r; });
  let finirMaj;
  const attendreSuite = new Promise(r => { finirMaj = r; });

  const srv = creerServeur({
    dossierPage: PAGE_PATH, dossierDonnees: donnees, port: 0,
    executerMaj: async () => {
      debloquer();
      await attendreSuite;
      writeFileSync(join(donnees, 'export', 'semaines.json'), JSON.stringify([{ debut: '2026-10-18', cout: 99 }]));
      return { ok: true, controles: '0 anomalie(s), 1 à vérifier', controlesDetails: ['À VÉRIFIER : sonar muet ?'] };
    },
  });
  try {
    const { port } = await srv.demarrer();
    const headers = {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`,
      'Content-Type': 'application/json; charset=utf-8', 'Sec-Fetch-Site': 'same-origin',
    };

    const avant = await requete({ port, path: '/export/semaines.json' });
    const genAvant = avant.headers['x-conso-gen'];

    const pMaj1 = requete({ port, method: 'POST', path: '/api/update', headers, body: '{}' });
    await majDemarree;

    // Pendant la maj : un 2e POST est refusé immédiatement en 409
    const maj2 = await requete({ port, method: 'POST', path: '/api/update', headers, body: '{}' });
    assert.equal(maj2.statut, 409);
    assert.equal(JSON.parse(maj2.texte).erreur, 'occupe');

    // Pendant la maj : un GET /export attend sa fin au lieu de lire pendant l'écriture
    let getFini = false;
    const pGet = requete({ port, path: '/export/semaines.json' }).then(r => { getFini = true; return r; });
    await new Promise(r => setTimeout(r, 40));
    assert.equal(getFini, false, 'GET /export ne doit pas lire pendant majEnCours');

    finirMaj();
    const [maj1, apres] = await Promise.all([pMaj1, pGet]);
    assert.equal(maj1.statut, 200);
    const corpsMaj1 = JSON.parse(maj1.texte);
    assert.equal(corpsMaj1.controles, '0 anomalie(s), 1 à vérifier');
    assert.deepEqual(corpsMaj1.controlesDetails, ['À VÉRIFIER : sonar muet ?']);
    assert.equal(apres.statut, 200);
    assert.deepEqual(JSON.parse(apres.texte), [{ debut: '2026-10-18', cout: 99 }]);
    assert.notEqual(apres.headers['x-conso-gen'], genAvant);
  } finally {
    await srv.arreter();
    rmSync(donnees, { recursive: true, force: true });
  }
});

test('échec d’executerMaj : renvoie 500 et relâche le verrou pour le POST suivant', async () => {
  const donnees = creerDossierExport();
  let appel = 0;
  const srv = creerServeur({
    dossierPage: PAGE_PATH, dossierDonnees: donnees, port: 0,
    executerMaj: async () => (++appel === 1
      ? { ok: false, etape: 'aggregate', message: 'archive illisible' }
      : { ok: true, controles: 'OK' }),
  });
  try {
    const { port } = await srv.demarrer();
    const headers = {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json',
    };
    const r1 = await requete({ port, method: 'POST', path: '/api/update', headers, body: '{}' });
    assert.equal(r1.statut, 500);
    assert.equal(JSON.parse(r1.texte).message, 'archive illisible');

    const r2 = await requete({ port, method: 'POST', path: '/api/update', headers, body: '{}' });
    assert.equal(r2.statut, 200);
    assert.equal(JSON.parse(r2.texte).ok, true);
  } finally {
    await srv.arreter();
    rmSync(donnees, { recursive: true, force: true });
  }
});

test('shim-dash.js : data, calc, draw multi-éléments, retry X-Conso-Gen et visibilité bouton', async () => {
  const src = readFileSync(new URL('../page/shim-dash.js', import.meta.url), 'utf8');

  const executerShim = async ({ apiLocale, reponseFetch }) => {
    const blocMaj = {
      hidden: true,
      bouton: { disabled: false, ecouteurs: {}, addEventListener(ev, fn) { this.ecouteurs[ev] = fn; } },
      etats: ['enCours', 'ok', 'occupe', 'erreur'].map(e => ({ hidden: true, dataset: { majEtat: e } })),
      detail: { hidden: true, textContent: '' },
      querySelector(sel) {
        if (sel === '[data-maj]') return this.bouton;
        if (sel === '[data-maj-detail]') return this.detail;
        return null;
      },
      querySelectorAll(sel) { return sel === '[data-maj-etat]' ? this.etats : []; },
    };
    const noeudsDraw = [
      { dataset: { draw: 'heureReset' }, textContent: '' },
      { dataset: { draw: 'heureReset' }, textContent: '' },
      { dataset: { draw: 'tot' }, textContent: '' },
    ];
    let surPret = null;
    const ctx = {
      __CONSO_LOCAL_API__: apiLocale,
      fetch: reponseFetch,
      setTimeout, clearTimeout,
      document: {
        readyState: 'loading',
        addEventListener(ev, fn) { if (ev === 'DOMContentLoaded') surPret = fn; },
        querySelector(sel) { return sel === '.cc-maj' ? blocMaj : null; },
        querySelectorAll(sel) { return sel === '[data-draw]' ? noeudsDraw : []; },
      },
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(src, ctx);
    return { ctx, blocMaj, noeudsDraw, declencher: () => surPret() };
  };

  // 1) Mode statique : bouton caché ; retry automatique si X-Conso-Gen change entre deux tables
  let appels = 0;
  const { ctx, blocMaj, noeudsDraw, declencher } = await executerShim({
    apiLocale: undefined,
    reponseFetch: async url => {
      appels++;
      if (url === 'export/_tables.json') {
        const gen = appels <= 2 ? '1-100' : '2-200';
        return { ok: true, headers: new Map([['X-Conso-Gen', gen]]), json: async () => ['semaines'] };
      }
      // 1re lecture retourne une autre génération → doit relancer un lot complet
      const gen = appels === 2 ? '2-200' : '2-200';
      const cout = appels === 2 ? 10 : 77;
      return { ok: true, headers: new Map([['X-Conso-Gen', gen]]), json: async () => [{ cout }] };
    },
  });

  // Calcul déclaré AVANT le calcul dont il dépend : le tri multi-passes doit réussir
  ctx.dash.calc('doubleTotal', { inputs: ['total'], fn: t => [{ val: t[0].somme * 2 }] });
  ctx.dash.calc('total', { inputs: ['semaines'], fn: s => [{ somme: s.reduce((a, r) => a + r.cout, 0) }] });
  ctx.dash.draw('heureReset', el => { el.textContent = '10 h UTC'; });
  ctx.dash.draw('tot', el => {
    const g = ctx.dash.data('doubleTotal');
    el.textContent = g.status === 'ok' ? String(g.data[0].val) : '—';
  });
  let onDataVu = 0;
  ctx.dash.onData(() => { onDataVu++; });

  assert.equal(ctx.dash.data('semaines').status, 'loading');
  declencher();
  await new Promise(r => setTimeout(r, 30));

  assert.equal(blocMaj.hidden, true, 'bouton caché en mode statique');
  assert.equal(noeudsDraw[0].textContent, '10 h UTC');
  assert.equal(noeudsDraw[1].textContent, '10 h UTC');
  assert.equal(noeudsDraw[2].textContent, '154', 'lot relancé après X-Conso-Gen + calc chaîné hors ordre');
  assert.equal(onDataVu, 1);

  // 2) Mode local : __CONSO_LOCAL_API__ = true → bouton démasqué
  const local = await executerShim({
    apiLocale: true,
    reponseFetch: async () => ({ ok: false, headers: new Map(), json: async () => [] }),
  });
  local.declencher();
  await new Promise(r => setTimeout(r, 20));
  assert.equal(local.blocMaj.hidden, false, 'bouton visible en mode local');
});

test('arreter() : envoie le signal d’abandon à la mise à jour en cours', async () => {
  const donnees = creerDossierExport();
  let signale = false;
  let demarree;
  const majPrete = new Promise(r => { demarree = r; });
  const srv = creerServeur({
    dossierPage: PAGE_PATH, dossierDonnees: donnees, port: 0,
    executerMaj: ({ signal }) => new Promise(resolve => {
      demarree();
      signal.addEventListener('abort', () => {
        signale = true;
        resolve({ ok: false, etape: 'aggregate', message: 'annulé' });
      }, { once: true });
    }),
  });
  try {
    const { port } = await srv.demarrer();
    const headers = {
      Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, 'Content-Type': 'application/json',
    };
    const pReq = requete({ port, method: 'POST', path: '/api/update', headers, body: '{}' }).catch(() => null);
    await majPrete;
    await srv.arreter();
    await pReq;
    assert.equal(signale, true);
  } finally {
    rmSync(donnees, { recursive: true, force: true });
  }
});
