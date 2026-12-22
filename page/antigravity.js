// Source Antigravity (#130) : choix de la source affichée, tables de sa vue, noms et symboles de ses modèles.
// Ses chiffres ne sont jamais additionnés avec ceux de Claude Code : une seule source est dans `etat.tables` à la fois.
// Module sans DOM à l'import, testable directement sous Node.
import { tr } from './dico.js';

export const SOURCES = Object.freeze(['claude', 'antigravity']);
export const SOURCE_DEFAUT = 'claude';
const SUFFIXE = '_antigravity';
// Sans « heures », ajoutée après la 0.8.0 : un export plus ancien garde sa vue
const TABLES = ['jours', 'projets', 'modeles', 'sessions', 'compactages'];

// Même texte que SANS_DOSSIER de lib/sources/antigravity-dossiers.mjs (vérifié par un test)
export const SANS_DOSSIER = 'Antigravity (sans dossier)';
// Code d'un modèle non fourni (null dans l'export) : un filtre vide veut dire « tous les modèles »
export const MODELE_INCONNU = '?';

export const antigravityPresente = brutes => TABLES.every(nom => Object.hasOwn(brutes ?? {}, nom + SUFFIXE));

// Source réellement affichable : le choix mémorisé peut viser une source éteinte depuis
export const sourceAffichable = (voulue, brutes) => (
  voulue === 'antigravity' && antigravityPresente(brutes) ? 'antigravity' : SOURCE_DEFAUT
);

// Vue Claude : les tables d'Antigravity en sortent, pour que rien (jours, années, erreurs) ne puisse en dépendre
export const tablesClaude = brutes => Object.fromEntries(
  Object.entries(brutes ?? {}).filter(([nom]) => !nom.endsWith(SUFFIXE)),
);

// Vrai si la source qui sera affichée a au moins une table lisible, sans compter celles de l'autre
export function sourceLisible(voulue, brutes) {
  const estAntigravity = sourceAffichable(voulue, brutes) === 'antigravity';
  return Object.entries(brutes ?? {})
    .some(([nom, table]) => nom.endsWith(SUFFIXE) === estAntigravity && table?.status === 'ok');
}

const avecModele = lignes => lignes.map(r => ({ ...r, modele: r.modele ?? MODELE_INCONNU }));

// Part des sous-agents dans les jetons de la session : 0 sans sous-agent, null si l'un des deux compteurs manque
function partSousAgents({ sousAgents, jetons }) {
  if (sousAgents === 0) return 0;
  return sousAgents == null || !jetons ? null : sousAgents / jetons;
}

// totalJetons : l'en-tête « Jetons » de la vue Claude partage sa clé de tri avec « Coût », pas celui de cette vue
const preparerSessions = lignes => avecModele(lignes).map(r => ({
  ...r,
  partiel: r.cout != null && (r.appelsSansTarif > 0 || r.appelsIncomplets > 0),
  partSousAgents: partSousAgents(r),
  totalJetons: r.jetons,
}));

// Tables de l'export → tables de la vue, sous leur nom sans suffixe. Une table en erreur le reste.
export function vueAntigravity(brutes) {
  const deriver = (nom, fn = lignes => lignes) => {
    const table = brutes?.[nom + SUFFIXE];
    return table?.status === 'ok' ? { status: 'ok', data: fn(table.data) } : { status: 'error', data: [] };
  };
  return {
    // Fuseau calendaire, commun aux deux sources
    ...(brutes?.reglages ? { reglages: brutes.reglages } : {}),
    jours: deriver('jours'),
    projets: deriver('projets'),
    modeles: deriver('modeles', avecModele),
    // Absente d'un export de la 0.8.0 : la carte le dit, sans bannière d'erreur
    heures: Object.hasOwn(brutes ?? {}, `heures${SUFFIXE}`)
      ? deriver('heures', avecModele) : { status: 'absente', data: [] },
    sessions: deriver('sessions', preparerSessions),
    compactages: deriver('compactages'),
  };
}

const MOTIF_SLUG = /^[a-z0-9.]+(?:-[a-z0-9.]+)*$/;
const SIGLES = new Set(['gpt', 'oss', 'glm']);

// « gemini-4-carbon » → « Gemini 4 Carbon », « claude-opus-5-5 » → « Claude Opus 5.5 ». Aucune liste de modèles : un
// nouveau s'affiche bien sans mise à jour, et un nom d'une autre forme reste tel quel.
export function nomModele(slug) {
  if (slug == null || slug === '' || slug === MODELE_INCONNU) return tr('modele.inconnu');
  const brut = String(slug);
  if (!MOTIF_SLUG.test(brut)) return brut;
  // Deux petits nombres à la suite sont une version ; une date (8 chiffres) reste à part
  const avecVersion = brut.replace(/(?<=(?:^|-)\d{1,2})-(?=\d{1,2}(?:-|$))/g, '.');
  return avecVersion.split('-')
    .map(mot => (SIGLES.has(mot) ? mot.toUpperCase() : mot.replace(/^./, c => c.toUpperCase())))
    .join(' ');
}

// Case du tableau périodique d'une famille de modèles : [mots du nom, symbole, couleur]. Les six teintes (--cc-vue-f0 à
// f5 de theme.css) sont vérifiées pour les daltoniens (couleurs.test.mjs) : au-delà, gris neutre, pas une septième.
// Une variante se place après sa famille, car le dernier élément qui convient l'emporte.
const ELEMENTS = [
  [['gemini', 'carbon'], 'C', 'f0'], [['gemini', 'helium'], 'He', 'f1'], [['gemini', 'hydrogen'], 'H', 'f2'],
  [['gemini', 'hydrogen', 'tiered'], 'Ht', 'f3'], [['gemini', 'neon'], 'Ne', 'f4'], [['claude', 'opus'], 'Op', 'f5'],
  [['claude', 'sonnet'], 'So', 'neutre'], [['claude', 'haiku'], 'Ha', 'neutre'], [['claude', 'fable'], 'Fa', 'neutre'],
];

// Symbole, couleur et rang d'un modèle, tirés de son nom et jamais de son coût : la couleur ne change pas avec la
// période.
export function elementModele(slug) {
  const mots = String(slug ?? '').split('-');
  const rang = ELEMENTS.findLastIndex(([[marque, ...suite]]) => (
    mots[0] === marque && suite.every(mot => mots.includes(mot))
  ));
  if (rang >= 0) return { symbole: ELEMENTS[rang][1], couleur: `var(--cc-vue-${ELEMENTS[rang][2]})`, rang };
  const lettres = slug === MODELE_INCONNU ? '' : nomModele(slug).replace(/[^\p{L}]/gu, '').slice(0, 2);
  const symbole = lettres ? lettres[0].toUpperCase() + lettres.slice(1).toLowerCase() : MODELE_INCONNU;
  return { symbole, couleur: 'var(--cc-vue-neutre)', rang: ELEMENTS.length };
}

export const comparerModeles = (a, b) => (
  elementModele(a).rang - elementModele(b).rang
  || nomModele(a).localeCompare(nomModele(b), undefined, { numeric: true })
);
