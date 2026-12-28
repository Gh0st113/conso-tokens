// Projets de la rétrospective : une étoile par dossier de travail, dont l'aire suit le coût, entourée d'un anneau
// découpé par modèle. Les projets réunis sous « autres » forment un amas. Une constellation relie le tout.
import { animerALArrivee, arrondi, cadreDefilant, pastille, poussieres, svg, teinte } from './recap-svg.js';
import { noeud } from './vue-outils.js';

const LARGEUR = 1080, HAUTEUR = 300, PAS = 180;
const RAYON_MIN = 7, RAYON_MAX = 40, ECART_ANNEAU = 14, ECART_ORBITE = 27;
// Hauteur de chaque astre : décalés, pour dessiner une constellation et non une rangée
const HAUTEURS = [136, 104, 146, 98, 138, 108];
// Chasse fixe (recap.css) : au-delà, un nom toucherait celui du voisin. Il reste entier au survol.
const NOM_MAX = 22;
const GRAINS_MAX = 40, ANGLE_OR = Math.PI * (3 - Math.sqrt(5));

const abreger = nom => (nom.length > NOM_MAX ? `${nom.slice(0, NOM_MAX - 1)}…` : nom);

// Arc de l'anneau, de `debut` à `fin` (parts du tour, depuis le haut) ; un tour entier ne s'écrit pas en arc
function arc(rayon, debut, fin, attributs) {
  if (fin - debut > 0.999) return svg('circle', { r: arrondi(rayon), ...attributs });
  const point = part => {
    const angle = (part - 0.25) * 2 * Math.PI;
    return `${(rayon * Math.cos(angle)).toFixed(2)} ${(rayon * Math.sin(angle)).toFixed(2)}`;
  };
  const grand = fin - debut > 0.5 ? 1 : 0;
  const trace = `A${arrondi(rayon)} ${arrondi(rayon)} 0 ${grand} 1 `;
  return svg('path', { d: `M${point(debut)}${trace}${point(fin)}`, ...attributs });
}

function anneau({ cout, parts }, rayon, nom, ecriture) {
  let debut = 0;
  const arcs = parts.map(part => {
    const fin = debut + part.cout / cout;
    const el = arc(rayon, debut, fin, {
      class: 'rc-arc', stroke: teinte(part.modele),
      'data-info': ecriture.textes.partInfo(nom, ecriture.modele(part.modele), ecriture.usd(part.cout)),
    });
    debut = fin;
    return el;
  });
  const contour = svg('circle', { r: arrondi(rayon), class: 'rc-arc-contour' });
  return svg('g', { class: 'rc-anneau-modeles' }, contour, ...arcs);
}

// Amas : un grain par projet réuni, en spirale régulière
function amas(nombre, rayon) {
  const grains = Math.min(nombre, GRAINS_MAX);
  return Array.from({ length: grains }, (_, i) => {
    const distance = rayon * 0.9 * Math.sqrt((i + 0.5) / grains), angle = i * ANGLE_OR;
    return svg('circle', {
      cx: arrondi(distance * Math.cos(angle)), cy: arrondi(distance * Math.sin(angle)),
      r: arrondi(Math.max(1.2, rayon * 0.5 / Math.sqrt(grains))), class: 'rc-grain',
    });
  });
}

function astre(projet, rayon) {
  // Sans coût connu : cercle vide, comme un jour inconnu de la carte
  if (projet.cout === null) return [svg('circle', { r: rayon, class: 'rc-astre-inconnu' })];
  if (projet.projet === null) return amas(projet.nombre, rayon);
  // Modèle principal : la plus grosse part. Un projet à 0 $ n'en a aucune
  const [principal] = projet.parts.toSorted((a, b) => b.cout - a.cout);
  const couleur = teinte(principal?.modele ?? null);
  return [
    svg('circle', { r: arrondi(rayon * 1.18), class: 'rc-lueur', fill: couleur }),
    svg('circle', { r: rayon, class: 'rc-etoile', fill: couleur }),
  ];
}

function systeme({ projet, x, y, rayon, rang }, ecriture) {
  const { textes } = ecriture, estAmas = projet.projet === null;
  const nom = estAmas ? textes.autresProjets(ecriture.entier(projet.nombre)) : ecriture.projet(projet.projet);
  const bas = rayon + ECART_ORBITE;
  const info = textes.projetInfo(nom, ecriture.usd(projet.cout), ecriture.reponses(projet.appels));
  const dessin = svg('g', { class: 'rc-systeme', 'data-info': info },
  svg('circle', { r: arrondi(bas), class: 'rc-anneau rc-systeme-orbite' }), ...astre(projet, rayon),
  ...(projet.cout ? [anneau(projet, rayon + ECART_ANNEAU, nom, ecriture)] : []),
  svg('text', { y: arrondi(bas + 21), class: 'rc-systeme-nom' }, abreger(nom)),
  svg('text', { y: arrondi(bas + 38), class: 'rc-systeme-cout' }, ecriture.usd(projet.cout)));
  dessin.style.setProperty('--rc-rang', rang);
  // Le groupe porte la place, son enfant l'animation : elle remplacerait sinon le déplacement
  return svg('g', { transform: `translate(${x} ${y})` }, dessin);
}

// D'un bord à l'autre de deux systèmes voisins : le trait n'en traverse aucun
function lien(a, b) {
  const distance = Math.hypot(b.x - a.x, b.y - a.y), ux = (b.x - a.x) / distance, uy = (b.y - a.y) / distance;
  const depart = a.rayon + ECART_ORBITE, arrivee = b.rayon + ECART_ORBITE;
  return svg('line', {
    class: 'rc-constellation', x1: arrondi(a.x + ux * depart), y1: arrondi(a.y + uy * depart),
    x2: arrondi(b.x - ux * arrivee), y2: arrondi(b.y - uy * arrivee),
  });
}

export function dessinerProjets({ bilan: { modeles, projets }, ecriture }) {
  const { textes } = ecriture;
  if (!projets) return [noeud('p', 'rc-absent', textes.projetsInconnus)];
  const max = Math.max(...projets.map(p => p.cout ?? 0));
  const depart = (LARGEUR - (projets.length - 1) * PAS) / 2;
  const places = projets.map((projet, rang) => ({
    projet, rang, x: depart + rang * PAS, y: HAUTEURS[rang],
    rayon: arrondi(Math.max(RAYON_MIN, max ? Math.sqrt((projet.cout ?? 0) / max) * RAYON_MAX : 0)),
  }));
  const ciel = svg('svg', {
    class: 'rc-projets', viewBox: `0 0 ${LARGEUR} ${HAUTEUR}`, role: 'img', 'aria-label': textes.projetsAria,
  },
  ...poussieres(LARGEUR, HAUTEUR, 100),
  ...places.slice(1).map((place, i) => lien(places[i], place)),
  ...places.map(place => systeme(place, ecriture)));
  animerALArrivee(ciel);
  // Dans l'ordre de la carte et de l'orbite, « autres » à la fin
  const presents = new Set(projets.flatMap(p => p.parts.map(part => part.modele)));
  const legende = [...modeles.map(m => m.modele), null].filter(modele => presents.has(modele))
    .map(modele => noeud('span', 'rc-puce', pastille(modele), ecriture.modele(modele)));
  // Le plus gros projet d'abord : sur un petit écran, le ciel s'ouvre à gauche
  const pied = noeud('div', 'rc-pied-carte', noeud('div', 'rc-puces', ...legende),
    noeud('p', 'rc-legende', textes.projetsLegende));
  return [cadreDefilant(ciel, { fin: 0, largeur: LARGEUR }), pied];
}
