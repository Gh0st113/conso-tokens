// Petites pièces communes aux dessins de la rétrospective : SVG, teintes, cadre, arrivée à l'écran.
import { COULEUR_NEUTRE, elementModele } from './modeles.js';
import { noeud } from './vue-outils.js';

export const ESPACE_SVG = 'http://www.w3.org/2000/svg';

export function svg(balise, attributs = {}, ...enfants) {
  const el = document.createElementNS(ESPACE_SVG, balise);
  for (const [nom, valeur] of Object.entries(attributs)) el.setAttribute(nom, valeur);
  el.append(...enfants);
  return el;
}

// Un dixième d'unité suffit à l'écran et garde l'export léger
export const arrondi = n => Math.round(n * 10) / 10;

// Cadre d'un dessin plus large qu'un petit écran : il s'ouvre sur `fin` (abscisse des dernières données), pas sur un
// début d'année souvent vide.
export function cadreDefilant(dessin, { fin, largeur }) {
  const cadre = noeud('div', 'rc-defile', dessin);
  requestAnimationFrame(() => {
    cadre.scrollLeft = Math.max(0, fin / largeur * cadre.scrollWidth - cadre.clientWidth);
  });
  return cadre;
}

// null : les modèles réunis sous « autres »
export const teinte = modele => (modele === null ? COULEUR_NEUTRE : elementModele(modele).couleur);

export function pastille(modele) {
  const el = noeud('i');
  el.style.setProperty('--rc-teinte', teinte(modele));
  return el;
}

// Poussière d'étoiles, décorative : répartie sans amas ni alignement, et toujours la même (aucun hasard, pour que deux
// exports de la même année soient identiques). depart : un autre ciel, pour deux dessins voisins
const NOMBRE_POUSSIERES = 26;
export const poussieres = (largeur, hauteur, depart = 0) => Array.from({ length: NOMBRE_POUSSIERES }, (_, n) => {
  const i = depart + n;
  return svg('circle', {
    cx: arrondi((i * 0.7549 + 0.13) % 1 * largeur), cy: arrondi((i * 0.5698 + 0.07) % 1 * hauteur),
    r: arrondi(0.8 + (i % 3) * 0.2), class: 'rc-poussiere',
  });
});

// Remplit les barres au moment où la carte arrive à l'écran. Avant, et sans cette API, elles sont déjà pleines : aucune
// proportion ne dépend de l'animation.
export function animerALArrivee(liste) {
  if (!globalThis.IntersectionObserver) return;
  const veille = new IntersectionObserver(([entree]) => {
    if (!entree.isIntersecting) return;
    liste.classList.add('rc-arrivee');
    veille.disconnect();
  });
  veille.observe(liste);
}
