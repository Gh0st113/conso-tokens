// Spectre de la rétrospective : une comète par mois, qui monte de l'horizon. Sa hauteur suit le coût, sa traînée est
// découpée par modèle. Un mois sans réponse aux relevés incomplets, ou sans aucun prix connu, reste un cercle vide
// marqué « inconnu », comme un jour inconnu de la carte.
import { INCONNU } from './recap-calcul.js';
import { animerALArrivee, arrondi, cadreDefilant, poussieres, svg, teinte } from './recap-svg.js';

const LARGEUR = 840, HAUTEUR = 300, BASE = 250, HAUTEUR_MAX = 176;
const DEBUT = 61, PAS = 66, TRAINEE = 10, VOILE = 44, RAYON_ETOILE = 7, RAYON_VIDE = 5;

const texte = (x, y, contenu, classe) => svg('text', { x, y: arrondi(y), class: classe }, contenu);

function moisInconnu(m, x, ecriture) {
  const { textes } = ecriture, mois = ecriture.moisLong(m.mois);
  const info = m.etat === INCONNU
    ? textes.moisInconnu(mois) : textes.partInfo(mois, textes.cout, ecriture.usd(null));
  return [
    svg('circle', { cx: x, cy: BASE - 14, r: RAYON_VIDE, class: 'rc-astre-inconnu', 'data-info': info }),
    texte(x, BASE - 28, textes.inconnu, 'rc-mois'),
  ];
}

// Modèle qui a coûté le plus ce mois-là : la couleur de l'étoile, comme sur la carte
const principal = parts => parts.reduce((max, part) => (max && max.cout >= part.cout ? max : part), null);

// Lueur de la comète : fine à l'horizon, large sous l'étoile. Décorative : la traînée garde, elle, une largeur
// constante, pour que la surface de chaque modèle reste fidèle à son coût.
const voile = (x, sommet, fill) => svg('polygon', {
  points: [[-3, BASE], [-VOILE / 2, sommet], [VOILE / 2, sommet], [3, BASE]]
    .map(([ecart, y]) => `${x + ecart},${arrondi(y)}`).join(' '),
  class: 'rc-lueur rc-voile', fill,
});

const sommetDe = (cout, max) => BASE - (max ? cout / max * HAUTEUR_MAX : 0);

function comete(m, x, max, ecriture) {
  const { textes } = ecriture, mois = ecriture.moisLong(m.mois), sommet = sommetDe(m.cout, max);
  const place = { cx: x, cy: arrondi(sommet) }, plus = principal(m.parts);
  const total = { 'data-info': textes.partInfo(mois, textes.cout, ecriture.usd(m.cout)) };
  // Mois observé sans aucun coût : un point sur l'horizon, comme un jour de repos
  if (!plus) {
    const point = svg('circle', { ...place, r: 2, class: 'rc-poussiere', ...total });
    return [point, texte(x, sommet - 12, ecriture.usd(m.cout), 'rc-total')];
  }
  let y = BASE;
  const trainee = m.parts.map(({ modele, cout }) => {
    const hauteur = cout / m.cout * (BASE - sommet);
    y -= hauteur;
    return svg('rect', {
      x: x - TRAINEE / 2, y: arrondi(y), width: TRAINEE, height: arrondi(hauteur),
      class: 'rc-part', fill: teinte(modele),
      'data-info': textes.partInfo(mois, ecriture.modele(modele), ecriture.usd(cout)),
    });
  });
  const fill = teinte(plus.modele);
  return [
    svg('g', { class: 'rc-trainee' }, voile(x, sommet, fill), ...trainee),
    svg('g', { class: 'rc-tete' },
      svg('circle', { ...place, r: RAYON_ETOILE * 2, class: 'rc-lueur', fill }),
      svg('circle', { ...place, r: RAYON_ETOILE, class: 'rc-etoile', fill, ...total }),
      texte(x, sommet - 20, ecriture.usd(m.cout), 'rc-total')),
  ];
}

// Halo de l'horizon, puis sa ligne
const horizon = () => [
  ...[[400, 30], [300, 18]].map(([rx, ry]) => svg('ellipse', { cx: LARGEUR / 2, cy: BASE, rx, ry, class: 'rc-aube' })),
  svg('line', { x1: 24, y1: BASE, x2: LARGEUR - 24, y2: BASE, class: 'rc-sol' }),
];

export function dessinerSpectre({ bilan, ecriture }) {
  const max = Math.max(...bilan.mois.map(m => m.cout ?? 0));
  const xDe = rang => DEBUT + rang * PAS;
  const colonnes = bilan.mois.map((m, rang) => {
    const x = xDe(rang), dessin = m.cout === null ? moisInconnu(m, x, ecriture) : comete(m, x, max, ecriture);
    const colonne = svg('g', { class: 'rc-comete' }, ...dessin,
      texte(x, BASE + 26, ecriture.moisCourt(m.mois), 'rc-mois'));
    colonne.style.setProperty('--rc-rang', rang);
    return colonne;
  });
  const sommets = bilan.mois.flatMap((m, rang) => (
    m.cout > 0 ? [`${xDe(rang)},${arrondi(sommetDe(m.cout, max))}`] : []
  ));
  const dessin = svg('svg', {
    class: 'rc-spectre', viewBox: `0 0 ${LARGEUR} ${HAUTEUR}`, role: 'img', 'aria-label': ecriture.textes.spectreAria,
  },
  ...poussieres(LARGEUR, BASE), ...horizon(),
  svg('polyline', { class: 'rc-constellation', points: sommets.join(' ') }), ...colonnes);
  animerALArrivee(dessin);
  const dernier = bilan.mois.findIndex(m => m.mois === bilan.au.slice(0, 7));
  return [cadreDefilant(dessin, { fin: xDe(dernier + 1), largeur: LARGEUR })];
}
