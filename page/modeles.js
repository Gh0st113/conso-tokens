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

// Case du tableau périodique d'une famille de modèles : [mots du nom, symbole, couleur]. Chaque source a ses six
// teintes (--cc-vue-f0 à f5 de theme.css), vérifiées pour les daltoniens (couleurs.test.mjs) : au-delà, gris neutre,
// pas une septième. Une variante se place après sa famille, car le dernier élément qui convient l'emporte.
const ELEMENTS_ANTIGRAVITY = [
  [['gemini', 'carbon'], 'C', 'f0'], [['gemini', 'helium'], 'He', 'f1'], [['gemini', 'hydrogen'], 'H', 'f2'],
  [['gemini', 'hydrogen', 'tiered'], 'Ht', 'f3'], [['gemini', 'neon'], 'Ne', 'f4'], [['claude', 'opus'], 'Op', 'f5'],
  [['claude', 'sonnet'], 'So', 'neutre'], [['claude', 'haiku'], 'Ha', 'neutre'], [['claude', 'fable'], 'Fa', 'neutre'],
];
// Claude Code donne des noms affichés (« Opus 5.6 »). Une teinte par version d'Opus, les plus utilisés ; les versions
// d'une autre famille partagent la sienne, leur numéro les sépare.
const ELEMENTS_CLAUDE = [
  [['Opus', '5.6'], 'Op', 'f0'], [['Opus', '5.5'], 'Op', 'f1'], [['Opus', '4.8'], 'Op', 'f2'],
  [['Sonnet'], 'So', 'f3'], [['Haiku'], 'Ha', 'f4'], [['Fable'], 'Fa', 'f5'],
];
export const COULEUR_NEUTRE = 'var(--cc-vue-neutre)';

const versionDe = nom => /(?<=^| )\d{1,2}(?:\.\d{1,2})?(?= |$)/.exec(nom)?.[0] ?? '';

export function elementModele(slug) {
  const texte = String(slug ?? ''), nom = nomModele(slug);
  const elements = texte.includes(' ') ? ELEMENTS_CLAUDE : ELEMENTS_ANTIGRAVITY;
  const mots = texte.split(/[- ]/);
  const rang = elements.findLastIndex(([[premier, ...suite]]) => (
    mots[0] === premier && suite.every(mot => mots.includes(mot))
  ));
  const version = versionDe(nom);
  if (rang >= 0) {
    return { symbole: elements[rang][1], version, couleur: `var(--cc-vue-${elements[rang][2]})`, rang };
  }
  const lettres = slug === MODELE_INCONNU ? '' : nom.replace(/[^\p{L}]/gu, '').slice(0, 2);
  const symbole = lettres ? lettres[0].toUpperCase() + lettres.slice(1).toLowerCase() : MODELE_INCONNU;
  return { symbole, version, couleur: COULEUR_NEUTRE, rang: elements.length };
}

// Dans une famille, la version la plus récente d'abord
export function comparerModeles(a, b) {
  const ea = elementModele(a), eb = elementModele(b);
  return ea.rang - eb.rang || Number(eb.version) - Number(ea.version)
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
