// Spectre de la rétrospective : le coût de chaque mois, empilé par modèle. Un mois sans réponse aux relevés incomplets,
// ou sans aucun prix connu, garde une case vide marquée « inconnu ».
import { INCONNU } from './recap-calcul.js';
import { arrondi, cadreDefilant, svg, teinte } from './recap-svg.js';

const LARGEUR = 840, HAUTEUR = 256, BASE = 220, HAUTEUR_MAX = 164, HAUTEUR_INCONNU = 24;
const DEBUT = 42, PAS = 66, BARRE = 38;

const texte = (x, y, contenu, classe) => svg('text', { x: x + BARRE / 2, y: arrondi(y), class: classe }, contenu);

function colonneInconnue(m, x, ecriture) {
  const { textes } = ecriture, mois = ecriture.moisLong(m.mois);
  const info = m.etat === INCONNU
    ? textes.moisInconnu(mois) : textes.moisInfo(mois, textes.cout, ecriture.usd(null));
  return [
    svg('rect', {
      x, y: BASE - HAUTEUR_INCONNU, width: BARRE, height: HAUTEUR_INCONNU, rx: 3, class: 'rc-case-inconnue',
      'data-info': info,
    }),
    texte(x, BASE - HAUTEUR_INCONNU - 6, textes.inconnu, 'rc-mois'),
  ];
}

function colonne(m, x, max, ecriture) {
  let y = BASE;
  const parts = m.parts.map(({ modele, cout }) => {
    const hauteur = Math.max(2, (cout / max) * HAUTEUR_MAX);
    y -= hauteur;
    return svg('rect', {
      x, y: arrondi(y), width: BARRE, height: arrondi(hauteur), rx: 2, class: 'rc-part', fill: teinte(modele),
      'data-info': ecriture.textes.moisInfo(ecriture.moisLong(m.mois), ecriture.modele(modele), ecriture.usd(cout)),
    });
  });
  return [...parts, texte(x, y - 8, ecriture.usd(m.cout), 'rc-total')];
}

export function dessinerSpectre({ bilan, ecriture }) {
  const max = Math.max(...bilan.mois.map(m => m.cout ?? 0));
  const colonnes = bilan.mois.map((m, i) => {
    const x = DEBUT + i * PAS;
    const dessin = m.cout === null ? colonneInconnue(m, x, ecriture) : colonne(m, x, max, ecriture);
    return svg('g', {}, ...dessin, texte(x, BASE + 20, ecriture.moisCourt(m.mois), 'rc-mois'));
  });
  const dessin = svg('svg', {
    class: 'rc-spectre', viewBox: `0 0 ${LARGEUR} ${HAUTEUR}`, role: 'img', 'aria-label': ecriture.textes.spectreAria,
  }, svg('line', { x1: 24, y1: BASE, x2: LARGEUR - 20, y2: BASE, class: 'rc-sol' }), ...colonnes);
  const dernier = bilan.mois.findIndex(m => m.mois === bilan.au.slice(0, 7));
  return [cadreDefilant(dessin, { fin: DEBUT + (dernier + 1) * PAS, largeur: LARGEUR })];
}
