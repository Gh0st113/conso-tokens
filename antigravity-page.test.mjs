// Vue Antigravity de la page (#130) : choix de la source, null contre 0, arrondis, libellés, mode anonyme et CSV.
// Lancer : node --test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SANS_DOSSIER as SANS_DOSSIER_EXPORT } from './lib/sources/antigravity-dossiers.mjs';
import { LANGUES } from './page/dico.js';
import { libelles } from './page/libelles.js';
import {
  SANS_DOSSIER, calculerSyntheseAntigravity, nomModele, reservesCout, sourceAffichable, tablesClaude, vueAntigravity,
} from './page/antigravity.js';
import { cellulesSession, construireCsvSessions, filtrerSessions, seriesCouleurs } from './page/graphiques-calcul.js';
import { dessinerBarresHorizontales } from './page/graphiques-socle.js';
import { etat, ctx, chargerDonnees, choisirSource, dessinerUn } from './page/app.js';

const ok = data => ({ status: 'ok', data });
// Ligne d'une table « …_antigravity » : écriture du cache et réflexion jamais fournies, comme dans les vrais exports
const ligne = champs => ({
  cout: 1, appels: 1, jetons: 100, entree: 10, ecritureCache: null, lectureCache: 80, sortie: 10, reflexion: null,
  coutSuppose: 0, appelsSansTarif: 0, appelsIncomplets: 0, ...champs,
});
const SANS_PRIX = { cout: null, appels: 3, appelsSansTarif: 3 };
const session = champs => ligne({
  session: 'a1', projet: 'commun', jour: '2026-12-10', jourFin: '2026-12-10', debut: '2026-12-10 09:00',
  modele: 'gemini-4-carbon', ctxMax: 90, sousAgents: 0, ...champs,
});

const claude = () => ({
  reglages: ok([{ jourNum: 0, heureUTC: '10:00', timeZone: 'Europe/Paris' }]),
  jours: ok([{ jour: '2026-12-01', cout: 40, jetons: 900, appels: 5 }]),
  semaines: ok([{ debut: '2026-11-29', cout: 40, jetons: 900, appels: 5, opus55: 40, jopus55: 900 }]),
  modeles: ok([{ jour: '2026-12-01', modele: 'Opus 5.5', cout: 40, jetons: 900, appels: 5 }]),
  contexte: ok([]),
  projets: ok([
    { jour: '2026-12-01', projet: 'claude-seul', cout: 30, jetons: 500 },
    { jour: '2026-12-01', projet: 'commun', cout: 10, jetons: 400 },
  ]),
  sessions: ok([]),
});
const antigravity = () => ({
  jours_antigravity: ok([
    ligne({ jour: '2025-12-30' }),
    ligne({ jour: '2026-12-10', cout: 0.4, coutSuppose: 0.1, appelsIncomplets: 1 }),
    ligne({ jour: '2026-12-13', ...SANS_PRIX }),
  ]),
  projets_antigravity: ok([
    ligne({ jour: '2026-12-10', projet: 'anti-secret', cout: 9 }),
    ligne({ jour: '2026-12-10', projet: 'commun' }),
    ligne({ jour: '2026-12-13', projet: SANS_DOSSIER, ...SANS_PRIX }),
  ]),
  modeles_antigravity: ok([
    ligne({ jour: '2026-12-10', modele: 'claude-opus-5-5', cout: 0.1 }),
    ligne({ jour: '2026-12-10', modele: 'gemini-4-hydrogen-tiered', cout: 0.3, coutSuppose: 0.1 }),
    ligne({ jour: '2026-12-13', modele: 'gemini-9-inconnu', ...SANS_PRIX }),
  ]),
  sessions_antigravity: ok([
    session({ cout: 0.123456, sousAgents: null, ctxMax: null, appelsIncomplets: 1 }),
    session({ session: 'b2', projet: 'anti-secret', modele: 'gemini-9-inconnu', jetons: null, ...SANS_PRIX }),
    session({ session: 'c3', projet: SANS_DOSSIER, coutSuppose: 1 }),
  ]),
  compactages_antigravity: ok([{ jour: '2026-12-10', appels: 2, jetons: 5000 }]),
});
const lesDeux = () => ({ ...claude(), ...antigravity() });

const regler = code => {
  etat.langue = code;
  libelles.langue = code;
  libelles.formats = LANGUES[code];
};

// Page chargée avec ces tables, sans vrai DOM ; l'état et les globales sont remis comme avant
async function avecPage(brutes, champs, fn) {
  const avant = { ...etat };
  const docAvant = globalThis.document;
  const stockageAvant = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const stockage = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true, writable: true,
    value: { getItem: k => stockage.get(k) ?? null, setItem: (k, v) => stockage.set(k, v) },
  });
  const selecteur = { hidden: true };
  globalThis.document = {
    documentElement: {}, getElementById: () => null, querySelector: () => null,
    querySelectorAll: sel => (sel === '[data-sources]' ? [selecteur] : []),
  };
  try {
    Object.assign(etat, { periode: 'tout', unite: 'usd', anonyme: false, ...champs });
    regler(champs?.langue ?? 'fr');
    const charger = tables => chargerDonnees({ chargerLotFn: async () => tables });
    await charger(brutes);
    await fn({ stockage, selecteur, charger });
  } finally {
    globalThis.document = docAvant;
    if (stockageAvant) Object.defineProperty(globalThis, 'localStorage', stockageAvant);
    else delete globalThis.localStorage;
    Object.assign(etat, avant);
    regler('fr');
  }
}
const ANTIGRAVITY = { sourceVoulue: 'antigravity' };

test('source : Claude par défaut, Antigravity seulement si ses cinq tables sont là', () => {
  assert.equal(sourceAffichable('claude', lesDeux()), 'claude');
  assert.equal(sourceAffichable('antigravity', lesDeux()), 'antigravity');
  assert.equal(sourceAffichable('antigravity', claude()), 'claude');
  assert.equal(sourceAffichable('antigravity', undefined), 'claude');
  const { sessions_antigravity: _, ...incompletes } = lesDeux();
  assert.equal(sourceAffichable('antigravity', incompletes), 'claude');
});

test('source : choix mémorisé, sélecteur caché et retour à Claude quand les tables disparaissent', async () => {
  await avecPage(lesDeux(), {}, async ({ stockage, selecteur, charger }) => {
    assert.equal(etat.source, 'claude');
    assert.equal(selecteur.hidden, false);
    etat.filtreSessions = { texte: '', projet: 'commun', modele: 'Opus 5.5' };
    choisirSource('antigravity');
    assert.equal(stockage.get('cc-source'), 'antigravity');
    assert.equal(ctx.source, 'antigravity');
    assert.deepEqual(etat.filtreSessions, { texte: '', projet: '', modele: '' });

    await charger(claude());
    assert.equal(etat.source, 'claude');
    assert.equal(selecteur.hidden, true);
    assert.equal(etat.dernierJour, '2026-12-01');
  });
});

test('source : année sans données Antigravity remplacée par 90 j, puis rendue au retour à Claude', async () => {
  const brutes = lesDeux();
  brutes.jours.data.unshift({ jour: '2024-05-01', cout: 1, jetons: 1, appels: 1 });
  await avecPage(brutes, { periode: '2024' }, ({ stockage }) => {
    stockage.set('cc-periode', '2024');
    assert.equal(etat.periode, '2024');
    choisirSource('antigravity');
    assert.equal(etat.periode, '90');
    assert.deepEqual(etat.annees, ['2025', '2026']);
    choisirSource('claude');
    assert.equal(etat.periode, '2024');
  });
});

test('vue Claude identique, source Antigravity allumée ou éteinte', async () => {
  const photographier = () => structuredClone({
    tables: etat.tables, jours: [etat.premierJour, etat.dernierJour], annees: etat.annees, periode: etat.periode,
    montants: [ctx.usd(0.4), ctx.usd(40)], resets: ctx.resetsDuJourParis('2026-12-06').length,
  });
  let eteinte;
  await avecPage(claude(), { periode: '30' }, () => { eteinte = photographier(); });
  await avecPage(lesDeux(), { periode: '30' }, () => assert.deepEqual(photographier(), eteinte));
  assert.deepEqual(eteinte.jours, ['2026-12-01', '2026-12-01']);
  assert.equal(eteinte.resets, 1);
  // Une table d'Antigravity en erreur ne concerne pas la vue Claude
  assert.deepEqual(tablesClaude({ ...claude(), jours_antigravity: { status: 'error', data: [] } }), claude());
});

test('vue Antigravity : jours sans réponse à 0, table en erreur gardée telle quelle, aucun reset', async () => {
  const { jours } = vueAntigravity(lesDeux());
  const decembre = jours.data.slice(-4).map(r => [r.jour, r.cout, r.appels]);
  assert.deepEqual(decembre, [
    ['2026-12-10', 0.4, 1], ['2026-12-11', 0, 0], ['2026-12-12', 0, 0], ['2026-12-13', null, 3],
  ]);
  const enErreur = vueAntigravity({ ...lesDeux(), projets_antigravity: { status: 'error', data: [] } });
  assert.equal(enErreur.projets.status, 'error');
  assert.equal(enErreur.jours.status, 'ok');
  await avecPage(lesDeux(), ANTIGRAVITY, () => {
    assert.deepEqual(ctx.resetsDuJourParis('2026-12-06'), []);
    assert.equal(ctx.table('semaines').status, 'error');
  });
});

test('null contre 0 : un total inconnu le reste, une période sans réponse vaut 0', () => {
  const vue = vueAntigravity(lesDeux());
  const synthese = periode => calculerSyntheseAntigravity(nom => vue[nom], periode, '2026-12-13');
  const tout = synthese('tout');
  assert.equal(tout.cout, 1.4);
  assert.equal(tout.appels, 5);
  assert.equal(tout.compactages, 2);
  assert.equal(tout.jetonsCompactages, 5000);
  assert.equal(tout.jetons, 300, 'compactages hors du total');
  assert.ok(Math.abs(tout.partGeminiCout - 0.75) < 1e-9);
  const sansPrix = synthese('2026-12-13..2026-12-13');
  assert.equal(sansPrix.cout, null);
  assert.equal(sansPrix.jetons, 100);
  assert.equal(sansPrix.partGeminiCout, null);
  const vide = synthese('2026-12-11..2026-12-12');
  assert.deepEqual([vide.cout, vide.appels, vide.jetons, vide.compactages], [0, 0, 0, 0]);
  const types = vue.types.data.filter(r => r.jour === '2026-12-10').map(r => r.jetons);
  assert.deepEqual(types, [80, null, 10, 10, null]);
});

test('null contre 0 : cellules des sessions, coûts arrondis et pastilles', async () => {
  await avecPage(lesDeux(), ANTIGRAVITY, () => {
    const [a, b, c] = ctx.table('sessions').data.map(r => cellulesSession(r, ctx, seriesCouleurs(ctx)).map(x => x[0]));
    assert.deepEqual(a.slice(3), ['Gemini 4 Carbon', '1', 'non fourni', 'non fourni', ctx.usd(0.12), '100']);
    assert.deepEqual(b.slice(4), ['3', '—', '90', 'inconnu', 'non fourni']);
    assert.equal(c[1], '(sans dossier)');
  });
});

test('null contre 0 : part de Gemini inconnue, et compactages illisibles, jamais affichés 0', async () => {
  const modele = champs => ligne({ jour: '2026-12-10', ...champs });
  const partGemini = (...lignes) => {
    const vue = vueAntigravity({ ...lesDeux(), modeles_antigravity: ok(lignes) });
    return calculerSyntheseAntigravity(nom => vue[nom], 'tout', '2026-12-13').partGeminiCout;
  };
  assert.equal(partGemini(modele({ modele: 'claude-opus-5-5' }), modele({ modele: 'gemini-9', cout: null })), null);
  assert.equal(partGemini(modele({ modele: 'claude-opus-5-5' })), 0);

  const brutes = { ...lesDeux(), compactages_antigravity: { status: 'error', data: [] } };
  await avecPage(brutes, ANTIGRAVITY, () => {
    const el = { textContent: '' };
    globalThis.document.querySelectorAll = sel => (sel === '[data-draw="jetonsCompactages"]' ? [el] : []);
    dessinerUn('jetonsCompactages');
    assert.equal(el.textContent, '—');
  });
});

test('actualisation ratée d\'une source : ses données restent, même si l\'autre source est lisible', async () => {
  const enErreur = tables => Object.fromEntries(
    Object.keys(tables).map(nom => [nom, { status: 'error', data: [] }]),
  );
  const actualiser = brutes => chargerDonnees({ rechargement: true, chargerLotFn: async () => brutes });
  await avecPage(lesDeux(), {}, async () => {
    const avant = etat.tables;
    await assert.rejects(actualiser({ ...enErreur(claude()), ...antigravity() }));
    assert.equal(etat.tables, avant);
  });
  await avecPage(lesDeux(), ANTIGRAVITY, async () => {
    const avant = etat.tables;
    await assert.rejects(actualiser({ ...claude(), ...enErreur(antigravity()) }));
    assert.equal(etat.tables, avant);
  });
});

test('arrondis : au centime sous 10 $, au dollar au-dessus, jamais 0 pour un coût connu', async () => {
  await avecPage(lesDeux(), { ...ANTIGRAVITY, langue: 'en' }, () => {
    assert.deepEqual(
      [0, 0.000012, 0.123456, 2, 5.438792, 12.7].map(ctx.usd), ['$0', '< $0.01', '$0.12', '$2', '$5.44', '$13'],
    );
  });
  await avecPage(lesDeux(), { langue: 'en' }, () => assert.equal(ctx.usd(5.438792), '$5'));
});

test('barres : une valeur inconnue ne dessine rien, au lieu d\'une largeur NaN', () => {
  const noeuds = [];
  const selection = (donnees = []) => new Proxy({}, {
    get: (_, nom) => (...args) => {
      if (nom === 'data') return selection(args[0]);
      if (nom === 'append') return selection();
      if (nom === 'attr' && typeof args[1] === 'function') {
        noeuds.push([args[0], donnees.map((d, i) => args[1](d, i))]);
      }
      return selection(donnees);
    },
  });
  const d3Avant = globalThis.d3;
  // Comme la vraie échelle de D3 : null n'est pas un nombre
  const scaleLinear = () => v => (v === null ? NaN : v * 10);
  globalThis.d3 = { select: () => selection(), max: (rows, f) => Math.max(...rows.map(f)), scaleLinear };
  try {
    const el = { replaceChildren() {}, classList: { remove() {} }, clientWidth: 600 };
    dessinerBarresHorizontales(el, [{ n: 'a', v: 5 }, { n: 'b', v: null }, { n: 'c', v: 0 }], 'n', 'v', String, 'red');
  } finally {
    globalThis.d3 = d3Avant;
  }
  assert.deepEqual(noeuds.find(([nom]) => nom === 'width')[1], [50, 0, 1]);
  assert.ok(noeuds.every(([, valeurs]) => valeurs.every(v => !Number.isNaN(v))));
});

test('libellés : noms de modèles lisibles, repli pour un nom d\'une autre forme', () => {
  const attendus = {
    'gemini-4-carbon': 'Gemini 4 Carbon', 'gemini-helium': 'Gemini Helium', 'claude-opus-5-5': 'Claude Opus 5.5',
    'gemini-4-hydrogen-tiered': 'Gemini 4 Hydrogen Tiered', 'gemini-3.5-pro': 'Gemini 3.5 Pro',
    'claude-haiku-4-5-20251001': 'Claude Haiku 4.5 20251001', 'gpt-oss-120b': 'GPT OSS 120b',
    'MODEL_PLACEHOLDER_M8': 'MODEL_PLACEHOLDER_M8', 'constructor': 'Constructor',
  };
  for (const [slug, nom] of Object.entries(attendus)) assert.equal(nomModele(slug), nom);
  assert.equal(nomModele(null), 'modèle inconnu');
});

test('libellés : « sans dossier » et réserves sur le coût, dans les deux langues', async () => {
  assert.equal(SANS_DOSSIER, SANS_DOSSIER_EXPORT);
  const attendus = {
    fr: ['(sans dossier)', [
      `Dont ${'0,10\u00a0$'} à un prix supposé (Gemini 4 Hydrogen Tiered : absent de la page de Google).`,
      '3 réponses sans tarif (Gemini 9 Inconnu) : jetons comptés, coût inconnu et hors du total.',
      '1 réponse à compteur manquant : total un peu sous-estimé.',
    ]],
    en: ['(no folder)', [
      "Of which $0.10 at an assumed price (Gemini 4 Hydrogen Tiered: not on Google's page).",
      '3 replies without a price (Gemini 9 Inconnu): tokens counted, cost unknown and not in the total.',
      '1 reply with a missing counter: total slightly underestimated.',
    ]],
  };
  for (const [langue, [dossier, phrases]] of Object.entries(attendus)) {
    await avecPage(lesDeux(), { ...ANTIGRAVITY, langue }, () => {
      assert.equal(ctx.nomDossier(SANS_DOSSIER), dossier);
      const synthese = periode => calculerSyntheseAntigravity(ctx.table, periode, ctx.dernierJour());
      assert.deepEqual(reservesCout(synthese('tout'), ctx), phrases);
      assert.deepEqual(reservesCout(synthese('2025'), ctx), []);
    });
  }
});

test('mode anonyme : dossiers Antigravity masqués, même numéro qu\'en vue Claude pour un dossier commun', async () => {
  let enClaude;
  await avecPage(lesDeux(), { anonyme: true }, () => {
    enClaude = ['claude-seul', 'commun'].map(ctx.nomDossier);
  });
  assert.deepEqual(enClaude, ['Dossier 1', 'Dossier 2']);
  await avecPage(lesDeux(), { ...ANTIGRAVITY, anonyme: true }, () => {
    assert.deepEqual(['commun', 'anti-secret', SANS_DOSSIER].map(ctx.nomDossier),
      ['Dossier 2', 'Dossier 3', '(sans dossier)']);
    assert.equal(ctx.resoudreDossier(ctx.cleDossier('anti-secret')), 'anti-secret');
    assert.doesNotMatch(construireCsvSessions(ctx).contenu, /anti-secret|commun/);
  });
});

test('CSV : fichier à part, null en toutes lettres, réserves dans la colonne Tarif', async () => {
  await avecPage(lesDeux(), ANTIGRAVITY, () => {
    const { nomFichier, contenu, nbLignes } = construireCsvSessions(ctx);
    assert.equal(nomFichier, 'conso-tokens-sessions-antigravity.csv');
    assert.equal(nbLignes, 3);
    assert.deepEqual(contenu.split('\r\n').slice(1), [
      'c3,(sans dossier),2026-12-10 09:00,Gemini 4 Carbon,prix supposé,1,0,90,1,100',
      'a1,commun,2026-12-10 09:00,Gemini 4 Carbon,coût partiel,1,non fourni,non fourni,0.123456,100',
      'b2,anti-secret,2026-12-10 09:00,Gemini 9 Inconnu,sans tarif,3,0,90,inconnu,non fourni',
    ]);
  });
  await avecPage(lesDeux(), { ...ANTIGRAVITY, langue: 'en' }, () => {
    const { nomFichier, contenu } = construireCsvSessions(ctx);
    assert.equal(nomFichier, 'conso-tokens-antigravity-sessions.csv');
    assert.match(contenu, /a1,commun,.*,partial cost,1,not provided,not provided,/);
  });
});

test('filtres : recherche et tri sur le nom affiché du modèle, valeur du filtre sur son code', () => {
  const lignes = antigravity().sessions_antigravity.data;
  const chercher = filtre => filtrerSessions(lignes, { periode: 'tout', filtre, nomModele }).correspondantes
    .map(r => r.session);
  assert.deepEqual(chercher({ texte: '4 carbon' }), ['c3', 'a1']);
  assert.deepEqual(chercher({ modele: 'gemini-9-inconnu' }), ['b2']);
});

test('page : cartes et liens du forfait Claude réservés à sa vue, compactages et réserves à l\'autre', () => {
  const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8');
  for (const id of ['reset', 'plafond', 'plafondFable', 'semaines', 'legJours', 'contexte', 'reconstructions']) {
    assert.match(html, new RegExp(`id="${id}"[^>]*data-pour="claude"`), id);
  }
  for (const id of ['synthese', 'jours', 'types', 'projets', 'modeles', 'sessions', 'methode']) {
    assert.doesNotMatch(html, new RegExp(`id="${id}"[^>]*data-pour=`), id);
  }
  assert.match(html, /<div class="cc-grid" data-pour="claude">\s*<section class="cc-card" id="pentes">/);
  assert.match(html, /<a href="#plafond" data-pour="claude">/);
  assert.match(html, /<a href="#jours" data-pour="antigravity">/);
  const css = readFileSync(new URL('./page/theme.css', import.meta.url), 'utf8');
  assert.match(css, /\.cc:not\(\.cc-source-antigravity\) \[data-pour="antigravity"\],\s*\.cc\.cc-source-antigravity/);
});
