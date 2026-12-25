// Carte des quotas hebdo (vue Antigravity) : barre, rythme, volet « Claude et GPT », relevé dépassé ou absent.
// Lancer : node --test
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ctx, dessinerUn, etat } from './page/app.js';
import { vueAntigravity } from './page/antigravity.js';
import { LANGUES } from './page/dico.js';
import { libelles } from './page/libelles.js';
import { calculerQuota } from './page/vue-calcul.js';
import { Noeud, creerDocument } from './tests-dom.mjs';

const ok = data => ({ status: 'ok', data });
const html = readFileSync(new URL('./page/index.html', import.meta.url), 'utf8');
const MAINTENANT = Date.parse('2026-12-17T04:00:00Z');
// Fenêtre du 13 à 16:00 au 20 à 16:00 UTC : à la moitié le 17 à 04:00
const GEMINI = {
  quota: 'gemini', pct: 30, remise: '2026-12-20T16:00:00.000Z', debut: '2026-12-13T16:00:00.000Z',
  vuLe: '2026-12-17T04:00:00.000Z',
};
const TIERS = { ...GEMINI, quota: '3p', pct: 16.09 };

let avant;
const regler = langue => {
  etat.langue = libelles.langue = langue;
  libelles.formats = LANGUES[langue];
};
before(() => {
  avant = { document: globalThis.document, etat: { ...etat } };
  mock.timers.enable({ apis: ['Date'], now: MAINTENANT });
});
after(() => {
  mock.timers.reset();
  Object.assign(etat, avant.etat);
  regler(avant.etat.langue);
  globalThis.document = avant.document;
});

const REGLAGES = ok([{ jourNum: 0, heureUTC: '10:00', timeZone: 'Europe/Paris' }]);
const installer = (quotas, langue = 'fr') => {
  regler(langue);
  Object.assign(etat, { charge: true, source: 'antigravity', tables: { reglages: REGLAGES, quotas } });
};
function dessiner(nom, quotas, langue) {
  installer(quotas, langue);
  const el = new Noeud('div');
  globalThis.document = creerDocument(s => (s === `[data-draw="${nom}"]` ? [el] : []));
  dessinerUn(nom);
  return el;
}
const texte = (...args) => dessiner(...args).textContent.replace(/[\u00a0\u202f]/g, ' ');
const calculer = (champs, maintenant = MAINTENANT) => {
  installer(ok([{ ...GEMINI, ...champs }]));
  return calculerQuota(ctx, 'gemini', maintenant);
};

test('page : carte propre à Antigravity, second quota dans un volet replié qui survit aux dessins', () => {
  const debut = html.indexOf('<section class="cc-card cc-forfait" id="quotas" data-pour="antigravity">');
  assert.ok(debut > html.indexOf('id="forfait"') && debut < html.indexOf('id="synthese"'));
  const carte = html.slice(debut, html.indexOf('</section>', debut));
  assert.match(carte, /<details [^>]*data-draw="vueQuotaTiersVolet" hidden>/);
  assert.doesNotMatch(carte, /<details[^>]* open/);
  assert.match(carte, /<summary data-draw="vueQuotaTiersResume"><\/summary>/);
});

test('barre : % officiel, repère à la moitié de la semaine et prévision au même rythme', () => {
  const q = calculer({});
  assert.deepEqual([q.part, q.rythme.ecoule, q.rythme.prevision, q.rythme.depuisReset], [0.3, 0.5, 0.6, false]);
  const lu = texte('vueQuotaGemini', ok([GEMINI, TIERS]));
  assert.match(lu, /^Semaine Gemini en cours, depuis le dimanche 13 décembre/);
  assert.match(lu, /Pourcentage officiel, relevé il y a 1 min\./);
  assert.match(lu, /30 %50 % de la semaine écoulée\. Remise à zéro dimanche 20 décembre à 17:00, dans 3 j 12 h\./);
  assert.match(lu, /Au rythme actuel : environ 60 % à la remise à zéro$/);
  assert.match(texte('vueQuotaGemini', ok([GEMINI]), 'en'), /^Current Gemini week, since .+Official percentage, read/);
});

test('rythme trop rapide : heure du plafond ; quota atteint : dit, sans prévision', () => {
  assert.match(texte('vueQuotaGemini', ok([{ ...GEMINI, pct: 80 }])), /plafond atteint .+ trop tôt$/);
  const plein = texte('vueQuotaGemini', ok([{ ...GEMINI, pct: 100 }]));
  assert.match(plein, /Quota atteint\. Pourcentage officiel/);
  assert.doesNotMatch(plein, /rythme/);
});

test('remise à zéro anticipée : rythme mesuré depuis elle, jusqu\'à la date prévue', () => {
  // Reparti le 15 à 16:00 : 36 h sur 120
  const q = calculer({ pct: 15, debut: '2026-12-15T16:00:00.000Z' });
  assert.deepEqual([q.rythme.ecoule, q.rythme.prevision, q.rythme.depuisReset], [0.3, 0.5, true]);
  const lu = texte('vueQuotaGemini', ok([{ ...GEMINI, pct: 15, debut: '2026-12-15T16:00:00.000Z' }]));
  assert.match(lu, /Remise à zéro anticipée, vue le .+ à 17:00\./);
  assert.match(lu, /Depuis le reset, 30 % du temps est passé/);
  // Heure inconnue, ou moins d'un jour : la barre reste, sans repère ni prévision
  for (const debut of [null, '2026-12-16T16:00:00.000Z']) {
    assert.deepEqual([calculer({ debut }).part, calculer({ debut }).rythme], [0.3, null]);
  }
});

test('date de remise à zéro passée : inconnu, jamais 0 ni l\'ancien chiffre', () => {
  const q = calculer({}, Date.parse(GEMINI.remise));
  assert.deepEqual([q.part, q.fini, q.rythme], [null, true, null]);
  const lu = texte('vueQuotaGemini', ok([{ ...GEMINI, remise: '2026-12-17T03:00:00.000Z' }]));
  assert.match(lu, /Remis à zéro .+ Pas de nouveau relevé depuis\.—$/);
});

test('% absent de l\'export : inconnu, pas 0', () => {
  for (const pct of [null, undefined]) {
    const { part, rythme } = calculer({ pct });
    assert.deepEqual([part, rythme], [null, null]);
  }
  assert.equal(texte('vueQuotaTiersResume', ok([{ ...TIERS, pct: null }])), 'Claude et GPT : inconnu');
});

test('date inconnue : la barre seule ; relevé de plus d\'un jour : plus de prévision', () => {
  const q = calculer({ remise: null, debut: null });
  assert.deepEqual([q.part, q.fini, q.rythme, q.resetLe], [0.3, false, null, null]);
  assert.match(texte('vueQuotaGemini', ok([{ ...GEMINI, remise: null, debut: null }])), /^Semaine Gemini.+30 %$/);
  assert.equal(calculer({}, MAINTENANT + 25 * 36e5).rythme, null);
  assert.equal(calculer({}, MAINTENANT + 2 * 36e5).rythme.decale, true);
});

test('volet « Claude et GPT » : le chiffre se lit sans l\'ouvrir ; caché sans relevé', () => {
  assert.equal(texte('vueQuotaTiersResume', ok([TIERS])), 'Claude et GPT : 16 %');
  assert.equal(texte('vueQuotaTiersResume', ok([{ ...TIERS, remise: '2026-12-16T03:00:00.000Z' }])),
    'Claude et GPT : inconnu');
  assert.equal(texte('vueQuotaTiersResume', ok([TIERS]), 'en'), 'Claude and GPT: 16%');
  assert.match(texte('vueQuotaTiers', ok([TIERS])), /^Semaine Claude et GPT en cours/);
  assert.equal(dessiner('vueQuotaTiersVolet', ok([TIERS])).hidden, false);
  assert.equal(dessiner('vueQuotaTiersVolet', ok([GEMINI])).hidden, true);
});

test('sans relevé, export plus ancien ou table illisible : une raison différente', () => {
  assert.match(texte('vueQuotaGemini', ok([])), /Aucun relevé\. .+ plugin sonar/);
  const { quotas } = vueAntigravity({});
  assert.equal(quotas.status, 'absente');
  assert.match(texte('vueQuotaGemini', quotas), /version précédente/);
  assert.equal(vueAntigravity({ quotas_antigravity: { status: 'error', data: [] } }).quotas.status, 'error');
  assert.match(texte('vueQuotaGemini', { status: 'error', data: [] }), /^Semaine Gemini./);
});
