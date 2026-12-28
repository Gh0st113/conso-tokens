// Petites pièces communes aux dessins de la rétrospective : SVG, fond céleste, teintes, cadre, arrivée à l'écran.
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

// Éclat ✦ à quatre branches incurvées : sert au fond nocturne et aux sommets du spectrogramme
export function eclatEtoile(x, y, taille, attributs = {}) {
  const s = arrondi(taille), cx = arrondi(x), cy = arrondi(y);
  const d = `M${cx} ${arrondi(cy - s)}Q${cx} ${cy} ${arrondi(cx + s)} ${cy}`
    + `Q${cx} ${cy} ${cx} ${arrondi(cy + s)}Q${cx} ${cy} ${arrondi(cx - s)} ${cy}`
    + `Q${cx} ${cy} ${cx} ${arrondi(cy - s)}Z`;
  return svg('path', { d, ...attributs });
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

// Couronne graduée d'astrolabe : `nombre` traits autour de (cx, cy), plus longs aux multiples de `majeur` et `moyen`
export function couronneGraduee({ cx, cy, rayon, nombre, majeur, moyen }) {
  return Array.from({ length: nombre }, (_, i) => {
    const angle = (i / nombre) * 2 * Math.PI - Math.PI / 2;
    let interieur = rayon - 2.5;
    if (i % majeur === 0) interieur = rayon - 7;
    else if (moyen && i % moyen === 0) interieur = rayon - 4.5;
    return svg('line', {
      x1: arrondi(cx + interieur * Math.cos(angle)), y1: arrondi(cy + interieur * Math.sin(angle)),
      x2: arrondi(cx + rayon * Math.cos(angle)), y2: arrondi(cy + rayon * Math.sin(angle)),
      class: 'rc-cran',
    });
  });
}

// Fond céleste commun aux deux thèmes (méridiens, écliptique et réticules en Nuit comme sur l'Atlas Vélin, étoiles de
// nuit seulement). Placé dans [data-contenu] : il voyage tel quel dans l'export .html autonome.
export function dessinerFond({ bilan }) {
  const etoiles = Array.from({ length: 64 }, (_, i) => svg('circle', {
    cx: arrondi(((i * 0.6180339) % 1) * 1440),
    cy: arrondi(((i * 0.381966 + (i % 7) * 0.09) % 1) * 900),
    r: arrondi(0.6 + (i % 4) * 0.35),
    class: i % 5 === 0 ? 'rc-etoile-fond rc-etoile-bleue' : 'rc-etoile-fond',
  }));
  const eclats = [[210, 95, 5], [1290, 140, 6], [980, 480, 4.5], [120, 720, 5]]
    .map(([x, y, s]) => eclatEtoile(x, y, s, { class: 'rc-eclat-fond' }));
  const croix = 'M136 140h16M144 132v16M396 680h16M404 672v16M1272 620h16M1280 612v16M240 420h12M246 414v12';
  const toile = svg('svg', {
    viewBox: '0 0 1440 900', preserveAspectRatio: 'xMidYMid slice', 'aria-hidden': 'true',
  },
  svg('circle', { cx: 1120, cy: 190, r: 340, class: 'rc-atlas-arc' }),
  svg('circle', { cx: 1120, cy: 190, r: 520, class: 'rc-atlas-fin' }),
  svg('circle', { cx: 1120, cy: 190, r: 720, class: 'rc-atlas-arc' }),
  svg('ellipse', { cx: 720, cy: 460, rx: 860, ry: 340, transform: 'rotate(-14 720 460)', class: 'rc-atlas-arc' }),
  svg('ellipse', { cx: 720, cy: 460, rx: 640, ry: 230, transform: 'rotate(-14 720 460)', class: 'rc-atlas-fin' }),
  svg('line', { x1: 0, y1: 190, x2: 1440, y2: 190, class: 'rc-atlas-fin' }),
  svg('line', { x1: 1120, y1: 0, x2: 1120, y2: 900, class: 'rc-atlas-fin' }),
  svg('path', { d: croix, class: 'rc-atlas-croix' }),
  svg('text', { x: 158, y: 143, class: 'rc-atlas-repere' }, 'RA 19h 00m · +48°51′'),
  svg('text', { x: 1132, y: 34, class: 'rc-atlas-repere' }, `DECL. +60° // EPOCH ${bilan.annee}.0`),
  svg('text', { x: 418, y: 683, class: 'rc-atlas-repere' }, 'AZ 240° · MERIDIAN'),
  svg('g', { class: 'rc-fond-etoiles' }, ...etoiles, ...eclats));
  return [toile];
}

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
