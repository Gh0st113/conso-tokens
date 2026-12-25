// Menu « Réglages » : thème Auto / Clair / Sombre, ouverture et fermeture du panneau, version, noms de dossiers.
// Lancer : node --test
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { choisirAnonyme } from './page/app.js';
import { etat } from './page/contexte.js';
import { brancherReglages, choisirTheme, themeChoisi } from './page/reglages-page.js';
import { Noeud, creerDocument } from './tests-dom.mjs';

const GLOBALES = ['document', 'window', 'localStorage'];
let avant, page;

// Bouton Réglages à 700 px du haut dans une fenêtre de 900, panneau de 200 px
function creerPage({ version = null, hauteur = 900 } = {}) {
  const creer = (parent, attributs) => {
    const n = new Noeud('button');
    for (const [nom, v] of Object.entries(attributs)) n.setAttribute(nom, v);
    n.focus = () => { page.focus = n; };
    n.contains = cible => cible === n || n.tous().includes(cible);
    parent.append(n);
    return n;
  };
  const racine = new Noeud('body'), ecouteurs = {}, fenetre = {};
  globalThis.document = {
    ...creerDocument(s => racine.querySelectorAll(s)),
    querySelector: s => racine.querySelector(s),
    head: { querySelector: () => (version ? { getAttribute: () => version } : null) },
    addEventListener: (type, f) => { ecouteurs[type] = f; },
  };
  const bouton = creer(racine, { 'data-reglages-bouton': '' });
  bouton.getBoundingClientRect = () => ({ top: 700 });
  const panneau = creer(racine, { 'data-reglages': '' });
  Object.assign(panneau, { hidden: true, offsetHeight: 200 });
  const fermer = creer(panneau, { 'data-reglages-fermer': '' });
  const themes = ['auto', 'light', 'dark'].map(choix => creer(panneau, { 'data-theme-choix': choix }));
  const dossiers = ['0', '1'].map(v => creer(panneau, { 'data-anonyme': v }));
  const ligneVersion = creer(panneau, { 'data-version': '' });
  const ailleurs = creer(racine, {});
  globalThis.window = { innerHeight: hauteur, addEventListener: (type, f) => { fenetre[type] = f; } };
  page = { bouton, panneau, fermer, themes, dossiers, ligneVersion, ailleurs, ecouteurs, fenetre, focus: null };
  return page;
}
const enfonces = boutons => boutons.map(b => b.getAttribute('aria-pressed') === 'true');
const cliquer = n => { n.ecouteurs.click?.({ target: n }); page.ecouteurs.click({ target: n }); };

function installerStockage(bloque = false) {
  const valeurs = new Map();
  const acces = f => (...args) => { if (bloque) throw new Error('stockage bloqué'); return f(...args); };
  globalThis.localStorage = {
    getItem: acces(k => valeurs.get(k) ?? null), setItem: acces((k, v) => valeurs.set(k, v)),
    removeItem: acces(k => valeurs.delete(k)),
  };
  return valeurs;
}

beforeEach(() => {
  avant = Object.fromEntries(GLOBALES.map(nom => [nom, Object.getOwnPropertyDescriptor(globalThis, nom)]));
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, writable: true, value: null });
});
afterEach(() => {
  for (const nom of GLOBALES) {
    if (avant[nom]) Object.defineProperty(globalThis, nom, avant[nom]);
    else delete globalThis[nom];
  }
});

test('thème : Auto efface le choix, et la page suit de nouveau le système', () => {
  const stockage = installerStockage(), { themes } = creerPage();
  const { dataset } = document.documentElement;
  brancherReglages();
  assert.deepEqual(enfonces(themes), [true, false, false], 'Auto tant que rien n\'est choisi');
  cliquer(themes[2]);
  assert.deepEqual([stockage.get('cc-theme'), dataset.theme], ['dark', 'dark']);
  assert.deepEqual(enfonces(themes), [false, false, true]);
  cliquer(themes[1]);
  assert.deepEqual([stockage.get('cc-theme'), dataset.theme], ['light', 'light']);
  cliquer(themes[0]);
  assert.equal(stockage.has('cc-theme'), false);
  assert.equal('theme' in dataset, false, 'theme.css ne suit le système que sans data-theme');
  assert.deepEqual(enfonces(themes), [true, false, false]);
});

test('thème : stockage bloqué, le choix vaut quand même et le bon bouton est enfoncé', () => {
  installerStockage(true);
  const { themes } = creerPage();
  brancherReglages();
  cliquer(themes[2]);
  assert.equal(themeChoisi(), 'dark');
  assert.deepEqual(enfonces(themes), [false, false, true]);
  choisirTheme('auto');
  assert.deepEqual(enfonces(themes), [true, false, false]);
});

test('panneau : bouton, croix, Échap et clic à côté ; un choix dedans le laisse ouvert', () => {
  installerStockage();
  const { bouton, panneau, fermer, themes, ailleurs, ecouteurs } = creerPage();
  brancherReglages();
  const etatPanneau = () => [!panneau.hidden, bouton.getAttribute('aria-expanded')];
  const ouvrir = () => { page.focus = null; cliquer(bouton); assert.deepEqual(etatPanneau(), [true, 'true']); };
  ouvrir();
  cliquer(themes[1]);
  assert.deepEqual(etatPanneau(), [true, 'true']);
  cliquer(bouton);
  assert.deepEqual(etatPanneau(), [false, 'false']);
  ouvrir();
  cliquer(fermer);
  assert.deepEqual([...etatPanneau(), page.focus], [false, 'false', bouton]);
  ouvrir();
  ecouteurs.keydown({ key: 'Escape' });
  assert.deepEqual([...etatPanneau(), page.focus], [false, 'false', bouton]);
  // Le focus reste où l'on vient de cliquer
  ouvrir();
  cliquer(ailleurs);
  assert.deepEqual([...etatPanneau(), page.focus], [false, 'false', null]);
  // Fermé : Échap sert à autre chose dans la page, le focus ne bouge pas
  ecouteurs.keydown({ key: 'Escape' });
  assert.equal(page.focus, null);
});

test('panneau : posé au-dessus du bouton, sans jamais sortir de la fenêtre', () => {
  installerStockage();
  const bas = hauteur => {
    const { bouton, panneau, fenetre } = creerPage({ hauteur });
    brancherReglages();
    cliquer(bouton);
    const lu = panneau.styles.get('--reglages-bas');
    window.innerHeight = 1000;
    fenetre.resize();
    assert.equal(panneau.styles.get('--reglages-bas'), '306px', 'replacé quand la fenêtre change');
    return lu;
  };
  assert.equal(bas(900), '206px'); // 900 - 700 + 6
  assert.equal(bas(710), '16px');
  assert.equal(bas(690), '8px', 'bouton sous le bas de la fenêtre');
});

test('version : dite par le serveur local, ligne cachée sans lui', () => {
  installerStockage();
  const servie = creerPage({ version: '1.2.3' }).ligneVersion;
  brancherReglages();
  assert.deepEqual([servie.hidden, servie.textContent], [false, 'conso-tokens 1.2.3']);
  const statique = creerPage().ligneVersion;
  brancherReglages();
  assert.deepEqual([statique.hidden, statique.textContent], [true, '']);
});

test('noms des dossiers : le bouton enfoncé suit le choix, qui est mémorisé', () => {
  const stockage = installerStockage(), { dossiers } = creerPage(), anonymeAvant = { ...etat };
  try {
    etat.charge = false;
    for (const masques of [true, true, false]) {
      choisirAnonyme(masques);
      assert.equal(etat.anonyme, masques);
      assert.equal(stockage.get('cc-anonyme'), masques ? '1' : '0');
      assert.deepEqual(enfonces(dossiers), [!masques, masques]);
    }
  } finally {
    Object.assign(etat, anonymeAvant);
  }
});
