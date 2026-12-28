// Noms des dossiers à l'écran, en clair ou masqués, communs au tableau de bord et à la rétrospective : un dossier porte
// le même numéro sur les deux pages. Module sans état ni DOM.
import { SANS_DOSSIER, tablesClaude } from './antigravity.js';
import { tr } from './dico.js';
import { construireAnonymatDossiers } from './graphiques-calcul.js';

// Numéros d'Antigravity à la suite de ceux de Claude Code : un dossier commun aux deux garde le même, et ceux de Claude
// Code ne dépendent pas de l'autre source.
function rangsDossiers({ source, tables, brutes }) {
  if (source !== 'antigravity') return construireAnonymatDossiers(tables);
  const rangs = construireAnonymatDossiers(tablesClaude(brutes));
  for (const nom of construireAnonymatDossiers(tables).keys()) {
    if (nom !== SANS_DOSSIER && !rangs.has(nom)) rangs.set(nom, rangs.size + 1);
  }
  return rangs;
}

// tables : celles de la vue de `source` ; brutes : tout l'export. Un dossier absent des deux prend le numéro suivant.
export function numeroterDossiers({ source, tables, brutes }) {
  const rangs = rangsDossiers({ source, tables, brutes });
  const noms = new Map([...rangs].map(([nom, rang]) => [rang, nom]));
  return {
    rangDe(nom) {
      if (!rangs.has(nom)) {
        rangs.set(nom, rangs.size + 1);
        noms.set(rangs.size, nom);
      }
      return rangs.get(nom);
    },
    nomDe: rang => noms.get(rang),
  };
}

// langue : celle de la page par défaut (tr). numeros : fonction qui rend la numérotation, appelée seulement si les
// noms sont masqués
export function nommerDossier(nom, { source, langue, masque, numeros }) {
  // Ne révèle aucun nom : lisible aussi en mode anonyme
  if (source === 'antigravity' && nom === SANS_DOSSIER) return tr('dossier.sans', langue);
  return masque ? `${tr('dossier.anonyme', langue)} ${numeros().rangDe(nom)}` : nom;
}
