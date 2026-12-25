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

// Semaine du mercredi 16 décembre 8:30 UTC (9:30 à Paris), données lues à la moitié, 84 h plus tard
const MOITIE = '2026-12-19T20:30:00.000Z';
function lireCarte(t, { consomme, maintenant = MOITIE, langue, ...champs }) {
  t.mock.timers.setTime(Date.parse(maintenant));
  const ligne = {
    semaine: '2026-12-16', etat: 'projete', forfait: 'Max 5x', consomme, consommeSortie: 1000, plafond: 200,
    sortie: 4000, horsEstime: null, promo: null, indicatifA: null, coupeeDepuis: null, ...champs,
  };
  const el = dessiner('vueForfait', {
    reglages: ok([{ ...REGLAGES, genereLe: MOITIE }]), plafondsHebdo: ok([ligne]),
  }, { langue });
  const [un] = el.querySelectorAll('.cc-forfait-rythme'), pastille = el.querySelectorAll('.cc-pastille')[0];
  return {
    texte: un?.enfants[0].textContent.replace(/\s+/g, ' ').trim(), pastille: pastille?.textContent.replace(/\s/g, ' '),
    alerte: pastille?.className.includes('cc-ko'), tete: el.enfants[0].textContent,
    repere: el.querySelectorAll('.cc-forfait-piste')[0]?.enfants[1]?.style.left,
  };
}

test('rythme : trait, temps restant et pastille, dans les deux langues', t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const reset = 'Remise à zéro mercredi 23 décembre à 9:30, dans';
  const calme = lireCarte(t, { consomme: 78 });
  assert.equal(calme.texte, `50 % de la semaine écoulée. ${reset} 3 j 12 h.`);
  assert.deepEqual([calme.pastille, calme.alerte, calme.repere],
    ['Au rythme actuel : environ 78 % à la remise à zéro', false, '50%']);
  assert.doesNotMatch(calme.tete, /Remise à zéro/, 'dite une seule fois');
  assert.equal(lireCarte(t, { consomme: 99.6 }).pastille, 'Au rythme actuel : environ 99 % à la remise à zéro');
  assert.equal(lireCarte(t, { consomme: 0 }).pastille, 'Au rythme actuel : environ 0 % à la remise à zéro');
  assert.equal(lireCarte(t, { consomme: 0.1 }).pastille, 'Au rythme actuel : environ 1 % à la remise à zéro');
  const pile = lireCarte(t, { consomme: 100 });
  assert.deepEqual([pile.pastille, pile.alerte], ['Au rythme actuel : environ 100 % à la remise à zéro', true]);
  // 112 h après l'ouverture : lundi 21 à 0:30 UTC, 1:30 à Paris, arrondi à 2 h ; de là à mercredi 9:30, 55 h 30
  const tot = lireCarte(t, { consomme: 150 });
  assert.deepEqual([tot.pastille, tot.alerte],
    ['Au rythme actuel : plafond atteint lundi 21 décembre vers 2 h, 2 j 7 h trop tôt', true]);
  // Plafond à 3:20, lu à 3:10 : l'heure ronde (3 h) serait déjà passée
  assert.equal(lireCarte(t, { consomme: 187, maintenant: '2026-12-20T02:10:00Z' }).pastille,
    'Au rythme actuel : plafond atteint dimanche 20 décembre vers 3:30, 3 j 6 h trop tôt');
  const anglais = lireCarte(t, { consomme: 78, langue: 'en' });
  assert.equal(anglais.texte, '50% of the week gone. Reset on Wednesday, December 23 at 9:30 AM, in 3 d 12 h.');
  assert.equal(anglais.pastille, 'At this pace: about 78% at the reset');
});

test('rythme : données lues il y a plus d\'une heure, plafond passé, ou prévision impossible', t => {
  t.mock.timers.enable({ apis: ['Date'] });
  const apres = lireCarte(t, { consomme: 78, maintenant: '2026-12-20T06:30:00Z' });
  assert.match(apres.texte, /^50 % de la semaine écoulée à l'heure des données\. Remise .+, dans 3 j 2 h\.$/);
  const passe = lireCarte(t, { consomme: 196, maintenant: '2026-12-20T06:30:00Z' });
  assert.equal(passe.pastille, 'Au rythme actuel : plafond sans doute déjà atteint', 'aucun bouton Actualiser ici');
  // Plafond inconnu : la remise à zéro reste, sans trait ni pastille
  const sans = lireCarte(t, { consomme: 78, plafond: null, sortie: null, maintenant: '2026-12-23T08:10:00Z' });
  assert.deepEqual([sans.texte, sans.pastille, sans.repere],
    ['Remise à zéro mercredi 23 décembre à 9:30, dans 20 min.', undefined, undefined]);
  assert.equal(lireCarte(t, { consomme: 78, maintenant: '2026-12-23T08:30:00Z' }).texte, undefined, 'semaine finie');
});
