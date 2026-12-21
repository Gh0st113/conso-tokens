// Tout ce qu'agreger.mjs lit sur le disque : journaux, archive des compteurs, relevés du %.
// Des journaux, seuls les champs usage / model / timestamp / chemin sont lus, jamais le contenu des conversations ; des
// lignes de compactage (subtype compact_boundary), seulement l'heure, le déclencheur et les tailles avant / après ; des
// lignes api-request-shape (forme de la requête : consignes et outils), seulement l'heure et l'empreinte shapeHash.
// Seule exception : le bandeau « You've hit your … limit · resets … » des messages <synthetic>, pour l'heure de remise
// à zéro.
import { readdirSync, statSync, lstatSync, createReadStream, readFileSync } from 'node:fs';
import { join, basename, relative, resolve, sep } from 'node:path';
import { createInterface } from 'node:readline';
import { ecrireAtomique } from './fichiers.mjs';
import { JOUR_MS } from './temps.mjs';

// Cowork (sessions locales de Claude Desktop sous Windows) : même format de journal que Claude Code. Il n'y écrit plus
// depuis fin octobre 2026 (son usage passe en hors PC) : le dossier n'est lu que pour l'historique.
export function racinesCowork(maison) {
  const base = join(maison, 'AppData', 'Local', 'Claude-Data');
  const estDossier = p => {
    try {
      const info = lstatSync(p);
      return !info.isSymbolicLink() && info.isDirectory();
    } catch {
      return false;
    }
  };
  try {
    return readdirSync(base, { withFileTypes: true })
      .filter(e => !e.isSymbolicLink() && e.name.startsWith('claude_') && e.isDirectory())
      .map(e => join(base, e.name, 'local-agent-mode-sessions'))
      .filter(estDossier);
  } catch {
    return [];
  }
}

// Tous les .jsonl sous dir, sous-dossiers compris (liens symboliques ignorés : évite liens cassés et boucles)
export function lister(dir) {
  const out = [];
  let entrees;
  try {
    entrees = readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    console.error(`ATTENTION : dossier de journaux illisible, ignoré : ${dir} (${e.message})`);
    return out;
  }
  for (const entree of entrees) {
    if (entree.isSymbolicLink()) continue;
    const p = join(dir, entree.name);
    if (entree.isDirectory()) out.push(...lister(p));
    else if (entree.isFile() && entree.name.endsWith('.jsonl')) out.push(p);
    else if (!entree.isFile() && !entree.isDirectory()) {
      // Certains systèmes de fichiers laissent le type inconnu dans Dirent : lstatSync sans suivre les liens
      try {
        const info = lstatSync(p);
        if (info.isSymbolicLink()) continue;
        if (info.isDirectory()) out.push(...lister(p));
        else if (info.isFile() && entree.name.endsWith('.jsonl')) out.push(p);
      } catch { /* entrée disparue entre le listage et lstat */ }
    }
  }
  return out;
}

// claude-opus-4-6, claude-opus-4-1-20250805 → « Opus 4.6 », « Opus 4.1 » ; ancien ordre claude-3-7-sonnet-20250219 →
// « Sonnet 3.7 » ; suffixe « [1m] » ou « :… » ignoré. Autre forme : nom brut (il sera signalé « sans tarif »).
export function famille(model) {
  const id = model.replace(/\[.*\]$|:.*$/, '');
  const FAM = 'opus|sonnet|haiku|fable|mythos', VER = '\\d+(?:-\\d)?', DATE = '(?:-\\d{8})?$';
  let fam, ver, m;
  if ((m = id.match(new RegExp(`^claude-(${FAM})-(${VER})${DATE}`)))) [, fam, ver] = m;
  else if ((m = id.match(new RegExp(`^claude-(${VER})-(${FAM})${DATE}`)))) [, ver, fam] = m;
  else return model;
  return fam[0].toUpperCase() + fam.slice(1) + ' ' + ver.replaceAll('-', '.');
}

const CHAMPS_ENTIER_FICHIER = ['taille', 'lignes', 'illisibles'];
const metaFichierValide = v => v && typeof v === 'object' && !Array.isArray(v)
  && typeof v.mtimeMs === 'number' && Number.isFinite(v.mtimeMs) && v.mtimeMs >= 0
  && CHAMPS_ENTIER_FICHIER.every(k => Number.isInteger(v[k]) && v[k] >= 0);

// Archive des passages précédents (Claude Code efface les vieux journaux, l'archive garde leurs compteurs).
// Illisible ou de forme inattendue → erreur : elle ne doit jamais être réécrite avec moins.
export function lireArchive(fichier) {
  let archive = { appels: {}, limites: {}, releves: {} };
  let nouvelle = false;
  try {
    archive = JSON.parse(readFileSync(fichier, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error(`archive illisible, rien n'est écrit : ${fichier} (${e.message})`);
    nouvelle = true;
  }
  const objet = o => o && typeof o === 'object' && !Array.isArray(o);
  // compactages, formes : ajoutés le 24/11 ; fichiers : index incrémental (#99), absent d'une archive plus ancienne
  if (!objet(archive) || !['appels', 'limites', 'releves'].every(k => objet(archive[k]))
    || ['compactages', 'formes'].some(k => archive[k] !== undefined && !objet(archive[k]))
    || (archive.fichiers !== undefined
      && (!objet(archive.fichiers) || !Object.values(archive.fichiers).every(metaFichierValide)))) {
    throw new Error(`archive de forme inattendue, rien n'est écrit : ${fichier}`);
  }
  const fichiers = new Map(
    Object.entries(archive.fichiers ?? {}).map(([k, v]) => [k, {
      taille: v.taille, mtimeMs: v.mtimeMs, lignes: v.lignes, illisibles: v.illisibles,
    }]),
  );
  return {
    appels: new Map(Object.entries(archive.appels)),
    limites: new Map(Object.entries(archive.limites)),
    releves: new Map(Object.entries(archive.releves)),
    compactages: new Map(Object.entries(archive.compactages ?? {})),
    formes: new Map(Object.entries(archive.formes ?? {})),
    fichiers,
    nouvelle,
  };
}

// Écrite dans un fichier temporaire puis renommée : un arrêt en cours d'écriture ne laisse jamais une archive tronquée
export function ecrireArchive(
  fichier,
  { appels, limites, releves, compactages = new Map(), formes = new Map(), fichiers = new Map() },
) {
  ecrireAtomique(fichier, JSON.stringify({
    majLe: new Date().toISOString(),
    appels: Object.fromEntries(appels), limites: Object.fromEntries(limites), releves: Object.fromEntries(releves),
    compactages: Object.fromEntries(compactages), formes: Object.fromEntries(formes),
    fichiers: Object.fromEntries(fichiers),
  }));
}

// Détail 5 min / 1 h de l'écriture cache. Une réponse avec conseiller fait plusieurs étapes « message » : le détail du
// haut ne couvre que la première, alors que le total du haut les couvre toutes. Somme des étapes quand chacune a son
// détail, sinon le détail du haut (même règle que ccusage).
function detailEcriture(u) {
  const etapes = (Array.isArray(u.iterations) ? u.iterations : []).filter(e => e?.type === 'message');
  const objet = v => v && typeof v === 'object';
  if (!etapes.length || !etapes.every(e => objet(e.cache_creation))) return null;
  let cinqMin = 0, uneHeure = 0;
  for (const { cache_creation: c } of etapes) {
    cinqMin += c.ephemeral_5m_input_tokens || 0;
    uneHeure += c.ephemeral_1h_input_tokens || 0;
  }
  return { cinqMin, uneHeure };
}

// Compteurs d'un objet usage (celui du haut, ou une étape du conseiller). Sans aucun détail 5 min / 1 h, toute
// l'écriture cache est comptée à 5 min ; avec un détail, une clé absente vaut 0 (comme ccusage). Total absent : celui
// du détail, pour que jetons et coût restent d'accord.
function compteurs(v, detail) {
  const c = v.cache_creation && typeof v.cache_creation === 'object' ? v.cache_creation : null;
  const total = v.cache_creation_input_tokens;
  const ecriture1h = detail?.uneHeure ?? c?.ephemeral_1h_input_tokens ?? 0;
  const ecriture5m = detail?.cinqMin ?? (c ? c.ephemeral_5m_input_tokens ?? 0 : total || 0);
  return {
    entree: v.input_tokens || 0,
    ecritureCache: typeof total === 'number' ? total : ecriture1h + ecriture5m,
    ecriture1h,
    ecriture5m,
    lectureCache: v.cache_read_input_tokens || 0,
    sortie: v.output_tokens || 0,
    reflexion: v.output_tokens_details?.thinking_tokens || 0,
  };
}

// Réponses d'une ligne « assistant » : celle du modèle principal (compteurs du haut de usage), puis une par étape du
// conseiller (usage.iterations, type advisor_message), avec son propre modèle et la clé « <id>:advisor:<n> » de
// ccusage. Les étapes « message » sont déjà dans les compteurs du haut : jamais ajoutées une seconde fois.
export function appelsDeLaLigne(o, { projet, cleProjet, session, sousAgent, agent = null }) {
  const m = o.message, u = m.usage;
  const id = m.id || o.requestId || o.uuid;
  // agent : nom du fichier du sous-agent (24/11, fil de son cache) ; null pour la conversation principale.
  // cleProjet : clé brute du dossier dans ~/.claude/projects (null pour Cowork), gardée dans l'archive (#69)
  // afin que renommerProjets et motifProjet restent rétroactifs et réversibles.
  const base = {
    ts: o.timestamp, projet, ...(cleProjet !== undefined ? { cleProjet } : {}),
    session, sousAgent: sousAgent || !!o.isSidechain, agent,
  };
  const appels = [[id, { ...base, modele: famille(m.model), ...compteurs(u, detailEcriture(u)) }]];
  const conseiller = (Array.isArray(u.iterations) ? u.iterations : [])
    .filter(e => e?.type === 'advisor_message' && typeof e.model === 'string' && e.model);
  conseiller.forEach((e, n) => {
    appels.push([`${id}:advisor:${n}`, { ...base, modele: famille(e.model), ...compteurs(e, null) }]);
  });
  return appels;
}

const rattachement = precedent => ({
  ts: precedent.ts, projet: precedent.projet,
  ...(precedent.cleProjet !== undefined ? { cleProjet: precedent.cleProjet } : {}),
  session: precedent.session, sousAgent: precedent.sousAgent,
  ...(precedent.agent !== undefined ? { agent: precedent.agent } : {}),
});

// Une archive d'avant #69 n'a pas `cleProjet` : on la complète si le journal relu est celui de la même session, mais
// on retire celle d'un autre dossier (#14, session reprise ailleurs) pour ne pas détourner le rattachement d'origine.
// Même règle pour `agent` (archive d'avant le 24/11) : une session reprise ne doit pas imposer son fil de sous-agent.
// Identité par la session et non par le nom : le nom archivé dépend des règles d'alors (renameProjects,
// projectPattern), alors qu'une session reprise ailleurs porte toujours un autre identifiant de session.
function rattacher(appel, precedent) {
  const copie = { ...appel, ...rattachement(precedent) };
  if (precedent.cleProjet === undefined && !(precedent.session === appel.session && appel.cleProjet)) {
    delete copie.cleProjet;
  }
  if (precedent.agent === undefined && precedent.session !== appel.session) {
    delete copie.agent;
  }
  return copie;
}

function memeObjet(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const clesA = Object.keys(a);
  const clesB = Object.keys(b);
  if (clesA.length !== clesB.length) return false;
  return clesA.every(k => Object.hasOwn(b, k) && memeObjet(a[k], b[k]));
}

function enregistrer(map, cle, valeur) {
  const precedent = map.get(cle);
  if (precedent !== undefined && memeObjet(precedent, valeur)) return false;
  map.set(cle, valeur);
  return true;
}

// Une réponse découpée en plusieurs lignes monte en jetons de sortie ; à sortie égale, un journal encore présent
// corrige les compteurs archivés (#14) sans déplacer le rattachement d'origine (une session reprise recopie les lignes)
function garder(appels, id, appel) {
  const precedent = appels.get(id);
  if (!precedent || appel.sortie > precedent.sortie) return enregistrer(appels, id, appel);
  if (appel.sortie === precedent.sortie) return enregistrer(appels, id, rattacher(appel, precedent));
  return false;
}

// Ligne de compactage (type system, subtype compact_boundary) → { ts, session, agent, declencheur, avant, apres }, ou
// null. Seuls l'heure, le déclencheur (manual / auto) et les tailles avant / après sont gardés. agent : nom du fichier
// du sous-agent (un sous-agent compacte aussi, constaté le 24/11), null pour la conversation principale.
export function compactageDeLaLigne(o, session, agent = null) {
  if (o?.type !== 'system' || o.subtype !== 'compact_boundary' || !horodate(o)) return null;
  const m = o.compactMetadata && typeof o.compactMetadata === 'object' ? o.compactMetadata : {};
  const nombre = v => Number.isFinite(v) ? v : null;
  return {
    ts: o.timestamp, session, agent,
    declencheur: m.trigger === 'auto' || m.trigger === 'manual' ? m.trigger : 'inconnu',
    avant: nombre(m.preTokens), apres: nombre(m.postTokens),
  };
}

// Ligne api-request-shape (forme de la requête envoyée : consignes et outils, écrite par Claude Code depuis le 20/10)
// → { ts, session, agent, empreinte }, ou null. Seuls l'heure et l'empreinte shapeHash sont lus, dans le début de la
// ligne : la forme elle-même (texte des consignes) n'est jamais lue.
const DEBUT_FORME = '{"type":"api-request-shape"';
export function formeDeLaLigne(l, session, agent = null) {
  if (!l.startsWith(DEBUT_FORME)) return null;
  const tete = l.slice(0, 400);
  const empreinte = tete.match(/"shapeHash":"([0-9a-f]{8,128})"/)?.[1];
  const ts = tete.match(/"timestamp":"([^"]{10,40})"/)?.[1];
  if (!empreinte || !Number.isFinite(Date.parse(ts))) return null;
  return { ts, session, agent, empreinte };
}

// Bandeau de blocage <synthetic> : session (5 h), hebdo tous modèles ou hebdo Fable (date facultative avant l'heure)
const MOIS_BANDEAU = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};
const MOTIF_MOIS = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?'
  + '|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';
const LIMITE = new RegExp(
  'hit your (session|weekly|fable(?:\\s+\\d+(?:\\.\\d+)?)?(?:\\s+weekly)?|weekly\\s+fable(?:\\s+\\d+(?:\\.\\d+)?)?)'
  + ` limit · resets (?:(${MOTIF_MOIS})\\.?\\s+(\\d{1,2}),?\\s+(?:at\\s+)?)?(\\d{1,2})(?::(\\d\\d))?(am|pm)`,
  'i',
);
const CLE_ARCHIVE_LIMITE = { '5h': 'session', hebdo: 'weekly', fable: 'fable' };
export function limiteDuTexte(texte, ts) {
  const lim = String(texte ?? '').match(LIMITE);
  if (!lim) return null;
  const nom = lim[1].toLowerCase();
  let type = '5h';
  if (nom.includes('fable')) type = 'fable';
  else if (nom === 'weekly') type = 'hebdo';
  const mois = lim[2] ? MOIS_BANDEAU[lim[2].slice(0, 3).toLowerCase()] : null;
  const jour = lim[3] ? +lim[3] : null;
  const h = (+lim[4] % 12) + (lim[6].toLowerCase() === 'pm' ? 12 : 0);
  const valeur = { ts, type, h, min: +(lim[5] || 0) };
  if (mois && jour >= 1 && jour <= 31) {
    valeur.mois = mois;
    valeur.jour = jour;
  }
  return { cle: ts + CLE_ARCHIVE_LIMITE[type], valeur };
}
const horodate = o => Number.isFinite(Date.parse(o.timestamp));

// Lit un journal et complète les Map de l'archive :
// - appels : clé = id du message (une réponse en plusieurs blocs garde le dernier, au plus grand compteur de sortie ;
//   l'étape du conseiller suit le rattachement de sa réponse principale) ;
// - limites : messages de blocage, clé = horodatage + type (évite les doublons lors d'une reprise de session) ;
// - releves : % écrits par l'appli (rate_limit_event), clé = uuid ;
// - compactages : lignes compact_boundary, conversation principale et sous-agents, clé = uuid ;
// - formes : lignes api-request-shape (heure + empreinte), clé = session / agent / heure.
async function lireFichierJournal({ f, racine, cowork }, etat, nomProjet) {
  const { appels, limites, releves, compactages, formes } = etat;
  // Claude Code : <clé du dossier>/<session>.jsonl (ou <session>/subagents/…) ; Cowork : <compte>/<org>/<session>/…
  const rel = relative(racine, f).split(sep);
  const cleProjet = cowork ? null : rel[0];
  const projet = cowork ? 'Cowork' : nomProjet(cleProjet);
  let session = basename(f, '.jsonl');
  if (cowork) session = 'cw-' + (rel[2]?.replace(/^local_/, '') ?? session);
  else if (rel.length > 2) session = rel[1];
  const sousAgent = rel.includes('subagents');
  const agent = sousAgent ? basename(f, '.jsonl') : null;

  let lignes = 0;
  let illisibles = 0;
  let modifiee = false;
  const flux = createReadStream(f, 'utf8');
  flux.on('error', () => {});
  const rl = createInterface({ input: flux, crlfDelay: Infinity });
  try {
    for await (const l of rl) {
      if (l.includes('"rate_limit_event"')) {
        try {
          const o = JSON.parse(l), w = o.rate_limit_info?.unifiedWindows;
          if (o.type === 'rate_limit_event' && w && horodate(o)) {
            if (enregistrer(releves, o.uuid ?? o.timestamp, { ts: o.timestamp, w })) modifiee = true;
          }
        } catch { /* ligne tronquée */ }
        continue;
      }
      // Forme de la requête : jamais une ligne de compteurs (ses descriptions d'outils peuvent citer « usage »)
      if (l.startsWith(DEBUT_FORME)) {
        const forme = formeDeLaLigne(l, session, agent);
        if (forme && enregistrer(formes, `${session}/${agent ?? ''}/${forme.ts}`, forme)) modifiee = true;
        continue;
      }
      // Forme exacte, non échappée : un message qui cite ce mot dans son texte ne la contient pas. Une ligne qui n'est
      // pas un compactage continue vers la lecture des compteurs.
      if (l.includes('"subtype":"compact_boundary"')) {
        let c = null, o;
        try {
          o = JSON.parse(l);
          c = compactageDeLaLigne(o, session, agent);
        } catch { /* ligne tronquée */ }
        if (c) {
          if (enregistrer(compactages, o.uuid ?? o.timestamp + session + (agent ?? ''), c)) modifiee = true;
          continue;
        }
      }
      if (!l.includes('"usage"')) continue;
      lignes++;
      let o;
      try {
        o = JSON.parse(l);
      } catch {
        illisibles++;
        continue;
      }
      const m = o.message;
      if (m?.model === '<synthetic>') {
        if (!horodate(o)) continue; // sans horodatage, la remise à zéro est incalculable
        const texte = (Array.isArray(m.content) ? m.content : []).map(c => String(c?.text ?? '')).join(' ');
        const lim = limiteDuTexte(texte, o.timestamp);
        if (lim && enregistrer(limites, lim.cle, lim.valeur)) modifiee = true;
        continue;
      }
      if (o.type !== 'assistant' || !m?.usage || !m.model) continue;
      if (!horodate(o)) { // sans horodatage : ni jour ni semaine
        illisibles++;
        continue;
      }
      const [[id, principal], ...conseiller] = appelsDeLaLigne(o, { projet, cleProjet, session, sousAgent, agent });
      if (garder(appels, id, principal)) modifiee = true;
      const principalGarde = appels.get(id);
      for (const [idConseiller, appel] of conseiller) {
        if (garder(appels, idConseiller, appel)) modifiee = true;
        if (enregistrer(appels, idConseiller, rattacher(appels.get(idConseiller), principalGarde))) modifiee = true;
      }
    }
  } finally {
    rl.close();
    flux.destroy();
  }
  return { lignes, illisibles, modifiee };
}

// Signale une éventuelle dérive du format des journaux : la détection par texte exact en début de ligne
// (`api-request-shape` et `compact_boundary`) protège la confidentialité, mais deviendrait muette si Claude Code
// changeait l'ordre des clés. Seuil minimal pour éviter de polluer un tout petit jeu d'essai.
const SEUIL_DERIVE_REPONSES = 50;
const JOURS_DERIVE = 14;
export function detecterDeriveFormat({
  appels, compactages = [], formes = [], jours = JOURS_DERIVE, seuil = SEUIL_DERIVE_REPONSES,
  maintenant = Date.now(),
}) {
  const valeurs = x => (x instanceof Map ? [...x.values()] : [...(x ?? [])]);
  // Cowork s'est arrêté avant l'apparition d'api-request-shape : exclu du comptage (y compris avant #69 sans cleProjet)
  const estCowork = a => a?.cleProjet === null || (a?.cleProjet === undefined && a?.projet === 'Cowork');
  const appelsClaude = valeurs(appels).filter(a => !estCowork(a) && Number.isFinite(Date.parse(a?.ts)));
  if (appelsClaude.length < seuil) return null;
  const debut = maintenant - jours * JOUR_MS;
  let recents = 0;
  for (const a of appelsClaude) {
    const t = Date.parse(a.ts);
    if (t >= debut && t <= maintenant) recents++;
  }
  if (recents < seuil) return null;

  const listeFormes = valeurs(formes);
  const dansFenetre = x => { const t = Date.parse(x?.ts); return t >= debut && t <= maintenant; };
  const formesRecentes = listeFormes.filter(dansFenetre).length;
  const compactagesRecents = valeurs(compactages).filter(dansFenetre).length;
  if (formesRecentes === 0 && compactagesRecents === 0) {
    return `ATTENTION : aucune ligne api-request-shape ni compact_boundary sur les ${jours} derniers jours `
      + `(${recents} réponses) : format des journaux modifié ?`;
  }
  if (listeFormes.length > 0 && formesRecentes === 0) {
    return `ATTENTION : aucune ligne api-request-shape sur les ${jours} derniers jours (${recents} réponses) `
      + 'alors que l’archive en contient : format des journaux modifié ?';
  }
  return null;
}

// Garde anti-course : un fichier modifié dans les ±2 s autour de maintenant peut être en cours d'écriture, donc on ne
// met pas son empreinte (taille + mtimeMs) en cache pour le relire au passage suivant.
const MARGE_CHAUD_MS = 2000;

// Parcourt fichiers : [{ f, racine, cowork }] en sautant ceux dont taille et mtimeMs n'ont pas changé (sauf complet).
export async function lireJournaux(fichiers, tables, nomProjet, { complet = false, maintenant = Date.now() } = {}) {
  const etat = {
    appels: tables.appels,
    limites: tables.limites,
    releves: tables.releves,
    compactages: tables.compactages ?? new Map(),
    formes: tables.formes ?? new Map(),
    fichiers: tables.fichiers ?? new Map(),
  };
  let lignes = 0;
  let illisibles = 0;
  let fichiersEnEchec = 0;
  let fichiersRelus = 0;
  let modifiee = false;
  const clesVues = new Set();
  for (const entree of fichiers) {
    const cle = resolve(entree.f);
    clesVues.add(cle);
    try {
      const st = statSync(entree.f);
      const meta = etat.fichiers.get(cle);
      const chaud = st.mtimeMs >= maintenant - MARGE_CHAUD_MS && st.mtimeMs <= maintenant + MARGE_CHAUD_MS;
      if (!complet && !chaud && st.isFile() && meta && meta.taille === st.size && meta.mtimeMs === st.mtimeMs) {
        lignes += meta.lignes;
        illisibles += meta.illisibles;
        continue;
      }
      const res = await lireFichierJournal(entree, etat, nomProjet);
      fichiersRelus++;
      lignes += res.lignes;
      illisibles += res.illisibles;
      if (res.modifiee) modifiee = true;
      if (chaud) {
        if (etat.fichiers.delete(cle)) modifiee = true;
      } else if (enregistrer(etat.fichiers, cle, {
        taille: st.size, mtimeMs: st.mtimeMs, lignes: res.lignes, illisibles: res.illisibles,
      })) {
        modifiee = true;
      }
    } catch (e) {
      // Un journal supprimé en cours de route (purge à 30 jours) ou illisible ne doit pas bloquer l'archive
      if (etat.fichiers.delete(cle)) modifiee = true;
      fichiersEnEchec++;
      console.error(`ATTENTION : journal illisible, ignoré : ${entree.f} (${e.message})`);
    }
  }
  // Purge des entrées d'index des journaux absents ce passage (les compteurs déjà archivés ne sont jamais effacés)
  for (const cle of [...etat.fichiers.keys()]) {
    if (!clesVues.has(cle)) {
      etat.fichiers.delete(cle);
      modifiee = true;
    }
  }
  const derive = detecterDeriveFormat({ ...etat, maintenant });
  if (derive) console.error(derive);
  return { lignes, illisibles, fichiersEnEchec, modifiee, fichiersRelus };
}

// Fichier des relevés à la main : readings.json (nom anglais) ou releves.json (ancien nom), jamais les deux. Un dossier
// homonyme ne compte pas. À appeler avant toute écriture : l'erreur doit arrêter le passage avant l'archive.
export function choisirFichierReleves(dossier) {
  const estFichier = p => statSync(p, { throwIfNoEntry: false })?.isFile() ?? false;
  const anglais = estFichier(join(dossier, 'readings.json')), ancien = estFichier(join(dossier, 'releves.json'));
  if (anglais && ancien) throw new Error(`readings.json et releves.json présents dans ${dossier} : n'en garder qu'un`);
  return join(dossier, anglais ? 'readings.json' : 'releves.json');
}

const pctValide = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100;
const CHAMPS_PCT = ['hebdo', 'cinqH', 'fable'];

// Relevés à la main : % notés par vous ou par un outil,
// [{ ts, hebdo, hebdoReset, cinqH, cinqHReset, fable, fableReset }, …] (README).
// Illisible ou pas une liste : ignoré et signalé ; entrée sans date ts ou % invalide écartée et signalée.
export function lireRelevesManuels(fichier) {
  const nom = basename(fichier);
  let releves = [];
  try {
    releves = JSON.parse(readFileSync(fichier, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`ATTENTION : ${nom} illisible, ignoré (${e.message})`);
  }
  if (!Array.isArray(releves)) {
    console.error(`ATTENTION : ${nom} doit contenir une liste [ … ], ignoré`);
    releves = [];
  }
  const valides = [];
  for (let i = 0; i < releves.length; i++) {
    const r = releves[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)
      || typeof r.ts !== 'string' || !Number.isFinite(Date.parse(r.ts))) {
      console.error(`ATTENTION : ${nom}[${i}] sans date ts valide, entrée écartée`);
      continue;
    }
    const invalide = CHAMPS_PCT.find(c => r[c] !== undefined && r[c] !== null && !pctValide(r[c]));
    if (invalide) {
      console.error(`ATTENTION : ${nom}[${i}].${invalide} invalide (${JSON.stringify(r[invalide])}), entrée écartée`);
      continue;
    }
    valides.push(r);
  }
  return valides;
}

// Fenêtre hebdo Fable d'un objet unifiedWindows ou d'une ligne sonar : clé canonique seven_day_fable, sinon toute clé
// d'objet portant « fable » (résilience si l'appli nomme la fenêtre autrement).
function extraireFenetreFable(objet) {
  if (!objet || typeof objet !== 'object') return null;
  if (objet.seven_day_fable && typeof objet.seven_day_fable === 'object') return objet.seven_day_fable;
  const entree = Object.entries(objet).find(([k, v]) => /fable/i.test(k) && v && typeof v === 'object');
  return entree ? entree[1] : null;
}

// Relevés rate_limit_event de l'archive, au format de releves.json (% entier, resets en ISO)
export function relevesDeLAppli(releves) {
  const isoReset = brut => {
    if (typeof brut === 'number' && brut > 0) {
      const t = new Date(brut * 1000);
      return Number.isFinite(t.getTime()) ? t.toISOString() : null;
    }
    if (typeof brut === 'string' && Number.isFinite(Date.parse(brut))) return new Date(Date.parse(brut)).toISOString();
    return null;
  };
  const pct = fenetre => {
    if (!fenetre) return null;
    if (typeof fenetre.utilization === 'number') return Math.round(fenetre.utilization * 100);
    return typeof fenetre.pct === 'number' ? Math.round(fenetre.pct) : null;
  };
  const resetDe = fenetre => isoReset(fenetre?.resetsAt ?? fenetre?.resets_at);
  return [...releves.values()].map(({ ts, w }) => {
    const fableWin = extraireFenetreFable(w);
    return {
      ts, source: 'rate_limit_event',
      hebdo: pct(w?.seven_day), hebdoReset: resetDe(w?.seven_day),
      cinqH: pct(w?.five_hour), cinqHReset: resetDe(w?.five_hour),
      fable: pct(fableWin), fableReset: resetDe(fableWin),
    };
  });
}

// Une ligne du journal sonar sans champ source vient de Claude Code (format d'origine, le seul que son mod écrit). Les
// autres outils nomment la leur (ex. « antigravity »).
const SOURCE_CLAUDE = 'claude-code';
const estReleveClaude = o => o.source === undefined || o.source === SOURCE_CLAUDE;

// Journal du mod sonar (option quotaLog) : une ligne par changement de % ou d'heure de remise à zéro. Absent : aucun.
// Les relevés d'une autre source sont laissés de côté : deux outils peuvent écrire dans le même fichier (quotaLogPath),
// et le % d'un autre quota, divisé par le coût de Claude Code, donnerait de faux plafonds et de fausses remises à zéro.
export function lireSonar(fichier) {
  const releves = [];
  let contenu;
  try {
    contenu = readFileSync(fichier, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') console.error(`ATTENTION : journal sonar illisible, ignoré : ${fichier} (${e.message})`);
    return releves;
  }
  let illisibles = 0;
  let autresSources = 0;
  const pct = v => (pctValide(v) ? v : null);
  for (const l of contenu.split('\n')) {
    if (!l.trim()) continue;
    let o;
    try {
      o = JSON.parse(l);
    } catch {
      illisibles++;
      continue;
    }
    if (!o || typeof o !== 'object' || Array.isArray(o)
      || typeof o.ts !== 'string' || !Number.isFinite(Date.parse(o.ts))) {
      illisibles++;
      continue;
    }
    if (!estReleveClaude(o)) {
      autresSources++;
      continue;
    }
    const fableWin = extraireFenetreFable(o);
    releves.push({
      ts: o.ts, source: 'sonar',
      hebdo: pct(o.seven_day?.pct), hebdoReset: o.seven_day?.resets_at ?? null,
      cinqH: pct(o.five_hour?.pct), cinqHReset: o.five_hour?.resets_at ?? null,
      fable: pct(fableWin?.pct), fableReset: fableWin?.resets_at ?? fableWin?.resetsAt ?? null,
    });
  }
  if (illisibles > 0) {
    console.error(`ATTENTION : journal sonar (${fichier}) : ${illisibles} ligne(s) illisible(s) ignorée(s)`);
  }
  if (autresSources > 0) {
    console.log(`Info : journal sonar (${fichier}) : ${autresSources} relevé(s) d'une autre source que Claude Code, `
      + 'laissé(s) de côté');
  }
  return releves;
}
