// Passage entre le tableau de bord et la rétrospective (page/navigation.js) et nombres partagés (page/formats.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anneeAOuvrir, lienRetrospective, lienTableau, lireDemande, oublierDemande } from './page/navigation.js';
import { formatsDe } from './page/formats.js';
import { themeAffiche } from './page/stockage.js';

test('aller et retour : l’adresse porte l’outil et l’année, une valeur inconnue est ignorée', () => {
  const aller = new URL(lienRetrospective({ annee: '2026', source: 'antigravity' }), 'http://localhost/');
  assert.equal(aller.pathname, '/recap.html');
  assert.deepEqual(lireDemande(aller.search), { annee: '2026', source: 'antigravity' });
  const retour = new URL(lienTableau('claude'), 'http://localhost/');
  assert.equal(retour.pathname, '/index.html');
  assert.deepEqual(lireDemande(retour.search), { annee: null, source: 'claude' });
  assert.deepEqual(lireDemande('?year=20260&source=toString'), { annee: null, source: null });
  assert.deepEqual(lireDemande(), { annee: null, source: null });
});

test('demande lue : elle quitte l’adresse, l’ancre reste', t => {
  const appels = [];
  Object.assign(globalThis, {
    location: { pathname: '/index.html', search: '?source=claude', hash: '#heures' },
    history: { replaceState: (...args) => appels.push(args[2]) },
  });
  t.after(() => { delete globalThis.location; delete globalThis.history; });
  oublierDemande();
  globalThis.location.search = '';
  oublierDemande();
  assert.deepEqual(appels, ['/index.html#heures']);
});

test('thème de la rétrospective : celui du tableau de bord, sinon celui du système', t => {
  let choisi = null, systemeClair = true;
  Object.assign(globalThis, { document: {}, matchMedia: () => ({ matches: systemeClair }) });
  const stockage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: { getItem: () => choisi }, configurable: true });
  t.after(() => {
    delete globalThis.document;
    delete globalThis.matchMedia;
    delete globalThis.localStorage;
    if (stockage) Object.defineProperty(globalThis, 'localStorage', stockage);
  });
  const lus = [[null, true], [null, false], ['dark', true], ['light', false], ['autre', false]].map(([c, s]) => {
    [choisi, systemeClair] = [c, s];
    return themeAffiche();
  });
  assert.deepEqual(lus, ['light', 'dark', 'dark', 'light', 'dark']);
});

test('année à ouvrir : la plus récente, mais l’année écoulée en janvier', () => {
  assert.equal(anneeAOuvrir(['2025', '2026'], '2026-12-28'), '2026');
  assert.equal(anneeAOuvrir(['2026', '2027'], '2027-01-31'), '2026');
  assert.equal(anneeAOuvrir(['2026', '2027'], '2027-02-01'), '2027');
  assert.equal(anneeAOuvrir(['2027'], '2027-01-02'), '2027');
  assert.equal(anneeAOuvrir([], '2027-01-02'), null);
});

test('nombres : un petit montant connu ne s’affiche jamais 0', () => {
  const { usd, pct } = formatsDe('en');
  assert.deepEqual([0, 0.001, 3.456, 9, 1234.5].map(usd), ['$0', '< $0.01', '$3.46', '$9', '$1,235']);
  assert.deepEqual([0, 0.001, 0.256].map(pct), ['0%', '< 1%', '26%']);
});
