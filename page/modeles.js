// Nom lisible, symbole, version et couleur d'un modèle, pour les deux sources : tirés de son nom et jamais de son coût,
// donc stables d'une période à l'autre. Module sans DOM, testable directement sous Node.
import { tr } from './dico.js';

// Code d'un modèle non fourni (null dans l'export) : un filtre vide veut dire « tous les modèles »
export const MODELE_INCONNU = '?';

const MOTIF_SLUG = /^[a-z0-9.]+(?:-[a-z0-9.]+)*$/;
const SIGLES = new Set(['gpt', 'oss', 'glm']);

// « gemini-4-carbon » → « Gemini 4 Carbon », « claude-opus-5-5 » → « Claude Opus 5.5 ». Aucune liste de modèles : un
// nouveau s'affiche bien sans mise à jour, et un nom d'une autre forme (« Opus 5.6 ») reste tel quel.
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

// Couleur de repli au-delà des teintes de chaque famille ou pour un modèle inconnu
export const COULEUR_NEUTRE = 'var(--cc-vue-neutre)';

// Familles de Claude Code : teintes écrites en entier pour l'analyse statique de theme.css.
// Une famille à plusieurs teintes dégrade ses versions les plus récentes (du plus vif au plus patiné).
export const FAMILLES_CLAUDE = Object.freeze([
  { nom: 'Opus', symbole: 'Op', teintes: ['var(--cc-opus-0)', 'var(--cc-opus-1)', 'var(--cc-opus-2)'] },
  { nom: 'Sonnet', symbole: 'So', teintes: ['var(--cc-sonnet-0)', 'var(--cc-sonnet-1)', 'var(--cc-sonnet-2)'] },
  { nom: 'Haiku', symbole: 'Ha', teintes: ['var(--cc-haiku)'] },
  { nom: 'Fable', symbole: 'Fa', teintes: ['var(--cc-fable)'] },
]);

// Case du tableau périodique d'Antigravity : [mots du nom, symbole, couleur]. Opus et Sonnet réutilisent les teintes
// de Claude Code ; une variante se place après sa famille, car le dernier élément qui convient l'emporte.
const ELEMENTS_ANTIGRAVITY = [
  [['gemini', 'carbon'], 'C', 'var(--cc-vue-f0)'],
  [['gemini', 'helium'], 'He', 'var(--cc-vue-f1)'],
  [['gemini', 'hydrogen'], 'H', 'var(--cc-vue-f2)'],
  [['gemini', 'hydrogen', 'tiered'], 'Ht', 'var(--cc-vue-f3)'],
  [['gemini', 'neon'], 'Ne', 'var(--cc-vue-f4)'],
  [['claude', 'opus'], 'Op', 'var(--cc-opus-0)'],
  [['claude', 'sonnet'], 'So', 'var(--cc-sonnet-0)'],
  [['claude', 'haiku'], 'Ha', COULEUR_NEUTRE],
  [['claude', 'fable'], 'Fa', COULEUR_NEUTRE],
];

const nomVariableCss = cssVar => /^var\((--[\w-]+)\)$/.exec(cssVar)?.[1];
const extraireVariables = couleurs => [...new Set(
  couleurs.filter(c => c !== COULEUR_NEUTRE).map(nomVariableCss).filter(Boolean),
)];
export const TEINTES_CLAUDE = extraireVariables(FAMILLES_CLAUDE.flatMap(f => f.teintes));
export const TEINTES_ANTIGRAVITY = extraireVariables(ELEMENTS_ANTIGRAVITY.map(e => e[2]));

const FAMILLES_CLAUDE_PAR_NOM = new Map(FAMILLES_CLAUDE.map((famille, rang) => [famille.nom, { ...famille, rang }]));

const versionDe = nom => /(?<=^| )\d{1,2}(?:\.\d{1,2})?(?= |$)/.exec(nom)?.[0] ?? '';
const segmentsVersion = version => String(version ?? '').split('.').filter(Boolean).map(Number);

// Comparaison par segments entiers (« 5.10 » > « 5.6 », « 4 » > « ») : Number('5.10') vaudrait 5.1
export function comparerVersions(a, b) {
  const segA = segmentsVersion(a);
  const segB = segmentsVersion(b);
  const max = Math.max(segA.length, segB.length);
  for (let i = 0; i < max; i++) {
    const ecart = (segA[i] ?? -1) - (segB[i] ?? -1);
    if (ecart !== 0) return ecart;
  }
  return 0;
}

// Versions vues par famille multi-teintes sur tout l'historique (décroissant), pour figer les teintes entre périodes
let versionsParFamille = new Map();

function extraireNomsModeles(entree) {
  if (entree == null) return [];
  if (typeof entree !== 'string' && typeof entree[Symbol.iterator] === 'function') return [...entree];
  const noms = [];
  for (const cle of ['modeles', 'heures', 'sessions']) {
    const table = entree[cle];
    if (table?.status !== 'ok' || !Array.isArray(table.data)) continue;
    for (const ligne of table.data) {
      if (ligne?.modele != null) noms.push(ligne.modele);
    }
  }
  return noms;
}

export function noterModelesConnus(entree) {
  const collecte = new Map();
  for (const modele of extraireNomsModeles(entree)) {
    const texte = String(modele ?? '');
    if (!texte.includes(' ')) continue;
    const famille = FAMILLES_CLAUDE_PAR_NOM.get(texte.split(/[- ]/)[0]);
    if (!famille || famille.teintes.length <= 1) continue;
    if (!collecte.has(famille.nom)) collecte.set(famille.nom, new Set());
    collecte.get(famille.nom).add(versionDe(nomModele(modele)));
  }
  versionsParFamille = new Map(
    [...collecte].map(([nom, versions]) => [nom, [...versions].sort((a, b) => comparerVersions(b, a))]),
  );
}

// Les versions les plus récentes d'une famille multi-teintes prennent ses paliers ; au-delà, gris neutre
function elementFamilleClaude(famille, version) {
  if (famille.teintes.length === 1) {
    return { symbole: famille.symbole, version, couleur: famille.teintes[0], rang: famille.rang };
  }
  const versions = versionsParFamille.get(famille.nom) ?? [];
  const indice = versions.length ? versions.indexOf(version) : 0;
  const couleur = indice >= 0 && indice < famille.teintes.length ? famille.teintes[indice] : COULEUR_NEUTRE;
  return { symbole: famille.symbole, version, couleur, rang: famille.rang };
}

function elementInconnu(slug, nom, version, rang) {
  const lettres = slug === MODELE_INCONNU ? '' : nom.replace(/[^\p{L}]/gu, '').slice(0, 2);
  const symbole = lettres ? lettres[0].toUpperCase() + lettres.slice(1).toLowerCase() : MODELE_INCONNU;
  return { symbole, version, couleur: COULEUR_NEUTRE, rang };
}

export function elementModele(slug) {
  const texte = String(slug ?? ''), nom = nomModele(slug);
  const version = versionDe(nom);
  const mots = texte.split(/[- ]/);
  if (texte.includes(' ')) {
    const famille = FAMILLES_CLAUDE_PAR_NOM.get(mots[0]);
    if (famille) return elementFamilleClaude(famille, version);
    return elementInconnu(slug, nom, version, FAMILLES_CLAUDE.length);
  }
  const rang = ELEMENTS_ANTIGRAVITY.findLastIndex(([[premier, ...suite]]) => (
    mots[0] === premier && suite.every(mot => mots.includes(mot))
  ));
  if (rang >= 0) {
    return {
      symbole: ELEMENTS_ANTIGRAVITY[rang][1],
      version,
      couleur: ELEMENTS_ANTIGRAVITY[rang][2],
      rang,
    };
  }
  return elementInconnu(slug, nom, version, ELEMENTS_ANTIGRAVITY.length);
}

// Dans une famille, la version la plus récente d'abord
export function comparerModeles(a, b) {
  const ea = elementModele(a), eb = elementModele(b);
  return ea.rang - eb.rang || comparerVersions(eb.version, ea.version)
    || nomModele(a).localeCompare(nomModele(b), undefined, { numeric: true });
}

// Légende d'un graphique : une entrée par couleur. Des versions de même couleur y sont réunies sous leurs mots communs
// (« Sonnet ») ; en gris neutre, chaque modèle garde la sienne.
export function legendeModeles(modeles) {
  const parCouleur = Map.groupBy(modeles, m => {
    const { couleur } = elementModele(m);
    return couleur === COULEUR_NEUTRE ? m : couleur;
  });
  return [...parCouleur.values()].map(groupe => {
    const noms = groupe.map(m => nomModele(m).split(' '));
    const communs = noms[0].filter(mot => noms.every(autres => autres.includes(mot)));
    return { couleur: elementModele(groupe[0]).couleur, nom: communs.join(' ') || nomModele(groupe[0]) };
  });
}
