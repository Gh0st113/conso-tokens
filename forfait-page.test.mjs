// Carte de la semaine de forfait (vue Claude) : elle porte aussi la prochaine remise à zéro et le détail du cycle.
// Lancer : node --test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ctx, dessinerUn, etat } from './page/app.js';
import { LANGUES } from './page/dico.js';
import { libelles } from './page/libelles.js';
import { Noeud, creerDocument } from './tests-dom.mjs';

const ok = data => ({ status: 'ok', data });
const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8');
const REGLAGES = { jourNum: 3, heureUTC: '08:30', timeZone: 'Europe/Paris' };

let avant;
const regler = langue => {
  etat.langue = libelles.langue = langue;
  libelles.formats = LANGUES[langue];
};
before(() => { avant = { document: globalThis.document, etat: { ...etat } }; });
after(() => {
  Object.assign(etat, avant.etat);
  regler(avant.etat.langue);
  globalThis.document = avant.document;
});

function dessiner(nom, tables, { langue = 'fr', charge = true } = {}) {
  regler(langue);
  Object.assign(etat, { charge, source: 'claude', tables });
  const el = new Noeud('div');
  globalThis.document = creerDocument(s => (s === `[data-draw="${nom}"]` ? [el] : []));
  dessinerUn(nom);
  return el;
}

test('page : plus de carte dans le menu ; tout est dans la carte du forfait, propre à Claude', () => {
  const menu = html.slice(html.indexOf('<aside'), html.indexOf('</aside>'));
  assert.doesNotMatch(menu, /data-draw="(prochain|cycleJour|heureReset|cycleRepli)"/);
  const debut = html.indexOf('<section class="cc-card cc-forfait" id="forfait" data-pour="claude">');
  assert.ok(debut > 0);
  const carte = html.slice(debut, html.indexOf('</section>', debut));
  const detail = carte.slice(carte.indexOf('<details'), carte.indexOf('</details>'));
  for (const attendu of ['data-draw="prochain"', 'data-draw="cycleJour"', 'data-draw="heureReset"', 'data-fuseau',
    '<code>/usage</code>', '<code>weeklyReset</code>', 'Ce PC seulement']) {
    assert.ok(detail.includes(attendu), attendu);
  }
  // Hors du bloc redessiné (il se refermerait à chaque dessin), et l'alerte se lit sans rien déplier
  assert.match(carte, /data-draw="vueForfait"><\/div>/);
  const alerte = carte.indexOf('data-draw="cycleRepli"');
  assert.ok(alerte > 0 && alerte < carte.indexOf('<details'));
  assert.ok(carte.includes('href="#plafond"'));
  assert.doesNotMatch(html, /(id="|href="#)reset"/);
});

test('notes pliables : une ligne par intitulé, avec son explication, dans un ordre logique', () => {
  const notes = html.match(/<details class="cc-aide">[\s\S]*?<\/details>/g);
  assert.equal(notes.length, 5);
  // Celle de la qualité a une fiche par source
  const fiches = notes.map(note => note.match(/<dl[\s\S]*?<\/dl>/g));
  assert.deepEqual(fiches.map(f => f.length), [1, 2, 1, 1, 1]);
  const lignes = fiches.flat().map(fiche => (
    fiche.split('<div>').slice(1).map(ligne => ligne.replace(/\s+/g, ' ').match(
      /^ <dt><span lang="fr">([^<]+)<\/span><span lang="en">([^<]+)<\/span><\/dt> <dd>.+<\/dd> <\/div>/))));
  assert.deepEqual(lignes.map(l => l.length), [5, 8, 8, 9, 5, 6]);
  for (const ligne of lignes.flat()) {
    assert.ok(ligne, 'une ligne = un intitulé en deux langues et une explication');
    assert.doesNotMatch(ligne[1] + ligne[2], /\./);
  }
  const intitules = i => lignes[i].map(l => l[1]);
  assert.deepEqual(intitules(3), ['Barre', 'Point plein', 'Point creux', 'Sans point', 'Semaine avec reset (↺)',
    'Hors PC', 'Repérage', 'Fourchette', 'Limites']);
  assert.deepEqual(intitules(5).slice(0, 4), ['Ordre', 'Compactage', 'Pause', 'Consignes ou outils']);
});

test('cycle par défaut : signalé si « reglages » manque, est vide, en erreur ou invalide, pas au chargement', () => {
  const visible = (reglages, options) => !dessiner('cycleRepli', reglages ? { reglages } : {}, options).hidden;
  for (const valide of [{}, { jourNum: 0 }, { heureUTC: '00:00' }, { heureUTC: '23:59' }]) {
    assert.equal(visible(ok([{ ...REGLAGES, ...valide }])), false, JSON.stringify(valide));
  }
  assert.equal(visible(undefined, { charge: false }), false, 'chargement');
  assert.equal(visible(undefined), true, 'absente');
  assert.equal(visible(ok([])), true, 'vide');
  assert.equal(visible({ status: 'error', data: [] }), true, 'en erreur');
  const invalides = [
    { jourNum: 9 }, { jourNum: '' }, { jourNum: null }, { heureUTC: 'midi' }, { heureUTC: null },
    { heureUTC: '25:00' }, { heureUTC: '24:00' }, { heureUTC: '08:60' }, { heureUTC: '8:30' },
  ];
  for (const invalide of invalides) {
    assert.equal(visible(ok([{ ...REGLAGES, ...invalide }])), true, JSON.stringify(invalide));
  }
});

test('détail : jour, heure et prochaine remise à zéro viennent du cycle réglé', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-24T12:00:00Z') });
  const lire = (nom, langue) => dessiner(nom, { reglages: ok([REGLAGES]) }, { langue }).textContent;
  assert.equal(lire('cycleJour', 'fr'), 'mercredi');
  assert.equal(lire('heureReset', 'fr'), '8 h 30 UTC');
  assert.equal(lire('prochain', 'fr'), 'mercredi 30 décembre à 9:30 (Europe/Paris)');
  assert.equal(lire('cycleJour', 'en'), 'Wednesday');
});

test('aucune semaine connue : la carte garde un titre et dit pourquoi', () => {
  const lire = (plafondsHebdo, options) => (
    dessiner('vueForfait', { reglages: ok([REGLAGES]), plafondsHebdo }, options).enfants.map(n => n.textContent));
  assert.deepEqual(lire(ok([])), ['Semaine de forfait', 'Aucune donnée à afficher']);
  assert.deepEqual(lire(ok([]), { langue: 'en' }), ['Plan week', 'No data to display']);
  assert.deepEqual(lire({ status: 'error', data: [] }), ['Semaine de forfait', 'Impossible de charger les données']);
  assert.deepEqual(lire({ status: 'loading', data: [] }, { charge: false }), []);
  assert.equal(ctx.cycle().repli, false);
});
