// Resets déclarés sur le graphique des tendances : chaque échelle (jours, semaines, mois) doit les montrer, au
// dessin, en légende ou au survol. La refonte de la 0.10.0 les avait fait disparaître de la vue par défaut sans
// qu'aucun test échoue : ici le vrai D3 dessine dans un DOM réduit au strict nécessaire.
// Lancer : node --test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { vueClaude } from './page/claude.js';
import { ctx as ctxPage, etat } from './page/contexte.js';
import { LANGUES } from './page/dico.js';
import { dernierJourDonnees, premierJourDonnees } from './page/donnees.js';
import { dessinerTendances } from './page/graphiques-tendances.js';
import { libelles } from './page/libelles.js';

class Noeud {
  constructor(balise) {
    Object.assign(this, { tagName: balise, enfants: [], attributs: new Map(), ecouteurs: {}, texte: '', dataset: {} });
    this.styles = new Map();
    this.style = { setProperty: (nom, v) => this.styles.set(nom, v), removeProperty: nom => this.styles.delete(nom) };
    this.classList = { remove() {}, add() {} };
    this.clientWidth = 1000;
    this.offsetWidth = this.offsetHeight = this.scrollLeft = 0;
  }
  get ownerDocument() { return globalThis.document; }
  get namespaceURI() { return 'http://www.w3.org/2000/svg'; }
  get children() { return this.enfants; }
  get childNodes() { return this.enfants; }
  get firstChild() { return this.enfants[0] ?? null; }
  get nextSibling() { return this.parentNode?.enfants[this.parentNode.enfants.indexOf(this) + 1] ?? null; }
  get className() { return this.getAttribute('class') ?? ''; }
  set className(v) { this.setAttribute('class', v); }
  get textContent() { return this.texte + this.enfants.map(e => e.textContent).join(''); }
  set textContent(v) { this.enfants = []; this.texte = String(v); }
  setAttribute(nom, v) { this.attributs.set(nom, String(v)); }
  getAttribute(nom) { return this.attributs.get(nom) ?? null; }
  removeAttribute(nom) { this.attributs.delete(nom); }
  hasAttribute(nom) { return this.attributs.has(nom); }
  compareDocumentPosition() { return 4; } // déjà dans l'ordre : D3 n'a rien à déplacer
  addEventListener(type, f) { this.ecouteurs[type] = f; }
  removeEventListener(type) { delete this.ecouteurs[type]; }
  getBoundingClientRect() { return { width: this.clientWidth }; }
  insertBefore(enfant, suivant) {
    enfant.parentNode?.removeChild(enfant);
    enfant.parentNode = this;
    this.enfants.splice(suivant ? this.enfants.indexOf(suivant) : this.enfants.length, 0, enfant);
    return enfant;
  }
  appendChild(enfant) { return this.insertBefore(enfant, null); }
  removeChild(enfant) { this.enfants.splice(this.enfants.indexOf(enfant), 1); enfant.parentNode = null; return enfant; }
  append(...enfants) { enfants.forEach(e => this.appendChild(e)); }
  replaceChildren(...enfants) { this.enfants = []; this.texte = ''; this.append(...enfants); }
  tous() { return this.enfants.flatMap(e => [e, ...e.tous()]); }
  // Sélecteurs utilisés par la page et D3 : « balise », « .classe », et leur descendance « .tick line »
  querySelectorAll(selecteur) {
    const convient = (n, s) => (s[0] === '.' ? n.className.split(' ').includes(s.slice(1)) : n.tagName === s);
    const [dernier, ...parents] = selecteur.split(' ').reverse();
    return this.tous().filter(n => {
      if (!convient(n, dernier)) return false;
      return parents.every(s => { for (let p = n.parentNode; p; p = p.parentNode) if (convient(p, s)) return true; });
    });
  }
  querySelector(selecteur) { return this.querySelectorAll(selecteur)[0] ?? null; }
}

const LEGENDES = ['cycle', 'precis', 'fable', 'complet', 'semaine'].map(nom => `cc-reset-${nom}`);
let avant, legende;
before(() => {
  // La page suit la langue du système, anglais sur GitHub : les phrases attendues ici sont en français
  etat.langue = libelles.langue = 'fr';
  libelles.formats = LANGUES.fr;
  avant = { document: globalThis.document, d3: globalThis.d3 };
  legende = new Noeud('div');
  globalThis.document = {
    documentElement: new Noeud('html'),
    createElement: balise => new Noeud(balise), createElementNS: (_, balise) => new Noeud(balise),
    createTextNode: texte => { const n = new Noeud('#text'); n.texte = texte; return n; },
    querySelectorAll: s => (s.startsWith('#legJours ') ? legende.querySelectorAll(s.slice(10)) : []),
  };
  const bac = {};
  vm.runInNewContext(readFileSync(new URL('./page/vendor/d3.v7.min.js', import.meta.url), 'utf8'), bac);
  globalThis.d3 = bac.d3;
});
after(() => Object.assign(globalThis, avant));

const ok = data => ({ status: 'ok', data });
const detail = (jour, semaine) => ({
  jour, semaine, modele: 'Opus 5.6', appels: 1, cout: 10, jetons: 100, entree: 5, ecritureCache: 5, lectureCache: 80,
  sortie: 10, sansTarif: false,
});
// Cycle par défaut (dimanche 10 h UTC). 23:30 UTC le 30 novembre = 00:30 à Paris le 1er décembre.
const RESETS = [
  { quand: '2026-11-18T17:20', type: 'all', note: 'bouton', semaine: '2026-11-15' },
  { quand: '2026-11-19T12:00', type: 'fable', note: '', semaine: '2026-11-15' },
  { quand: '2026-11-30T23:30', type: 'hebdo', note: 'nuit', semaine: '2026-11-29' },
];
// Abscisse attendue dans un cadre de 1000 px, marges de 54 et 22 : rang de la colonne, plus une fraction de colonne
const abscisse = (rang, fraction, nb) => 54 + (rang + fraction) * (1000 - 54 - 22) / nb;
const proche = (noeud, nom, attendu) => {
  const lu = Number(noeud.getAttribute(nom));
  assert.ok(Math.abs(lu - attendu) < 1e-6, `${nom} : ${lu} au lieu de ${attendu}`);
};
function dessiner(grain, { resets = RESETS, source = 'claude' } = {}) {
  legende.replaceChildren(...LEGENDES.map(classe => {
    const n = new Noeud('span');
    n.className = classe;
    n.hidden = true;
    return n;
  }));
  const tables = vueClaude({
    details: ok([detail('2026-11-16', '2026-11-15'), detail('2026-11-18', '2026-11-15'),
      detail('2026-11-24', '2026-11-22'), detail('2026-12-02', '2026-11-29')]),
    jours: ok([]), sessions: ok([]), resets: ok(resets),
    semaines: ok(['2026-11-15', '2026-11-22', '2026-11-29'].map(debut => (
      { debut, manque: debut === '2026-11-29' ? 'journaux absents' : '' }))),
    mois: ok(['2026-11', '2026-12'].map(mois => ({ mois, manque: '' }))),
  });
  const ctx = Object.create(ctxPage, Object.getOwnPropertyDescriptors({
    source, grain, periode: 'tout', filtreSessions: { modele: '' },
    premierJour: () => premierJourDonnees(tables), dernierJour: () => dernierJourDonnees(tables),
    table: nom => tables[nom] ?? { status: 'error', data: [] },
  }));
  const el = new Noeud('div');
  dessinerTendances(el, ctx);
  const noeuds = el.tous();
  const survoler = i => {
    const zones = noeuds.filter(n => n.ecouteurs.pointermove);
    zones[i].ecouteurs.pointermove.call(zones[i], {});
    return el.querySelector('.cc-tip').textContent;
  };
  return {
    noeuds, survoler, marques: noeuds.filter(n => n.tagName === 'text' && n.textContent === '↺'),
    traits: noeuds.filter(n => n.tagName === 'line' && n.getAttribute('stroke') === 'var(--color-fg)'),
    legendes: legende.enfants.filter(n => !n.hidden).map(n => n.className),
  };
}

test('jours : un trait par reset déclaré, devant les barres et dans la couleur du texte', () => {
  const { noeuds, traits, marques, legendes, survoler } = dessiner('jours');
  assert.deepEqual(traits.map(t => [t.getAttribute('stroke-width'), t.getAttribute('stroke-dasharray')]).sort(),
    [['1.5', '6 3'], ['1.5', null], ['3', null]].sort());
  const derniereBarre = noeuds.findLastIndex(n => n.tagName === 'path' && n.getAttribute('fill-opacity'));
  assert.ok(derniereBarre > 0);
  for (const trait of traits) assert.ok(noeuds.indexOf(trait) > derniereBarre, 'trait caché par une barre');
  // Du 16 novembre au 2 décembre : 17 jours. À Paris : 18 novembre 18:20, et 1er décembre 00:30 (la veille en UTC)
  const trait = (epaisseur, pointille) => traits.find(t => (
    t.getAttribute('stroke-width') === epaisseur && t.getAttribute('stroke-dasharray') === pointille));
  proche(trait('3', null), 'x1', abscisse(2, (18 + 20 / 60) / 24, 17));
  proche(trait('1.5', null), 'x1', abscisse(15, 0.5 / 24, 17));
  assert.equal(marques.length, 0);
  assert.deepEqual(legendes, ['cc-reset-cycle', 'cc-reset-precis', 'cc-reset-fable', 'cc-reset-complet']);
  assert.match(survoler(2), /reset complet déclaré à 18.*20.*\(bouton\)/);
});

test('semaines : un repère ↺ par semaine coupée, légende et détail au survol', () => {
  const { noeuds, traits, marques, legendes, survoler } = dessiner('semaines');
  assert.equal(marques.length, 2, 'deux resets la même semaine : un seul repère');
  proche(marques[0], 'x', abscisse(0, 0.5, 3));
  proche(marques[1], 'x', abscisse(2, 0.5, 3));
  // Semaine sans tous ses journaux : le repère passe au-dessus de sa mention, dans le cadre
  const mention = noeuds.find(n => n.tagName === 'text' && ['incomplète', 'en cours'].includes(n.textContent)
    && n.getAttribute('x') === marques[1].getAttribute('x'));
  const [yRepere, yMention] = [marques[1], mention].map(n => Number(n.getAttribute('y')));
  assert.ok(yRepere <= yMention - 14 && yRepere >= 12, `repère à ${yRepere}, mention à ${yMention}`);
  assert.equal(traits.length, 0);
  assert.deepEqual(legendes, ['cc-reset-semaine']);
  assert.match(survoler(0), /reset complet déclaré.*18 novembre à 18.*20.*\(bouton\)/);
  assert.match(survoler(0), /reset Fable déclaré.*19 novembre/);
  assert.doesNotMatch(survoler(1), /déclaré/);
  assert.match(survoler(2), /reset hebdo déclaré.*1er décembre.*\(nuit\)/);
});

test('mois : pas de repère, le reset est dit au survol du mois de Paris où il tombe', () => {
  const { traits, marques, legendes, survoler } = dessiner('mois');
  assert.deepEqual([traits.length, marques.length, legendes], [0, 0, []]);
  assert.match(survoler(0), /reset complet déclaré.*reset Fable déclaré/);
  assert.doesNotMatch(survoler(0), /reset hebdo déclaré/);
  assert.match(survoler(1), /reset hebdo déclaré/);
});

test('ancienne forme sans heure : montrée sur sa semaine, seule date connue ; rien pour Antigravity', () => {
  const resets = [{ quand: '', type: 'hebdo', note: 'mardi soir', semaine: '2026-11-22' }];
  const semaines = dessiner('semaines', { resets });
  assert.equal(semaines.marques.length, 1);
  assert.match(semaines.survoler(1), /reset hebdo déclaré.*mardi soir/);
  assert.equal(dessiner('jours', { resets }).traits.length, 0);
  assert.doesNotMatch(dessiner('mois', { resets }).survoler(0), /déclaré/);
  const antigravity = dessiner('semaines', { source: 'antigravity' });
  assert.deepEqual([antigravity.marques.length, antigravity.legendes], [0, []]);
});
