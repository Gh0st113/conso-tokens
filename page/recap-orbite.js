// Ouverture de la rétrospective : un astrolabe gradué, l'année au centre et ses modèles principaux en orbite. Du plus
// ancien (près du centre) au plus récent, chacun d'une taille qui suit son coût.
import { noeud } from './vue-outils.js';
import { arrondi, couronneGraduee, pastille, svg, teinte } from './recap-svg.js';

const CENTRE = 160, RAYON_CADRAN = 148, PREMIERE_ORBITE = 64, ECART_ORBITES = 31;
const RAYON_ASTRE = 33, RAYON_INTERNE = 27, RAYON_COURONNE = 43;
const RAYON_MIN = 7, RAYON_PLUS = 9;
// Position de départ de chaque planète, en degrés : bien écartées, pour qu'une page sans animation reste lisible
const DEPARTS = [215, 330, 98];

function planete({ modele, cout }, rang, coutMax, ecriture) {
  const orbite = PREMIERE_ORBITE + rang * ECART_ORBITES, angle = DEPARTS[rang] * Math.PI / 180;
  const place = { cx: arrondi(CENTRE + orbite * Math.cos(angle)), cy: arrondi(CENTRE + orbite * Math.sin(angle)) };
  const rayon = arrondi(RAYON_MIN + (coutMax ? Math.sqrt((cout ?? 0) / coutMax) : 0) * RAYON_PLUS);
  const classeOrbite = rang % 2 ? 'rc-anneau' : 'rc-orbite-pleine';
  return svg('g', {}, svg('circle', { cx: CENTRE, cy: CENTRE, r: orbite, class: classeOrbite }),
    svg('g', { class: `rc-revolution rc-revolution-${rang}` },
      svg('circle', { ...place, r: arrondi(rayon * 2), class: 'rc-lueur', fill: teinte(modele) }),
      svg('circle', {
        ...place, r: rayon, class: 'rc-planete', fill: teinte(modele),
        'data-info': `${ecriture.modele(modele)} · ${ecriture.usd(cout)}`,
      }),
      svg('circle', { ...place, r: arrondi(rayon * 0.36), class: 'rc-coeur-astre' })));
}

export function dessinerOrbite({ bilan, ecriture }) {
  const coutMax = Math.max(...bilan.modeles.map(m => m.cout ?? 0));
  const dessin = svg('svg', {
    class: 'rc-orbite', viewBox: `0 0 ${CENTRE * 2} ${CENTRE * 2}`, role: 'img',
    'aria-label': ecriture.textes.orbiteAria,
  },
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_CADRAN, class: 'rc-orbite-pleine' }),
  ...couronneGraduee({ cx: CENTRE, cy: CENTRE, rayon: RAYON_CADRAN, nombre: 72, majeur: 6, moyen: 3 }),
  svg('line', { x1: CENTRE, y1: 18, x2: CENTRE, y2: CENTRE * 2 - 18, class: 'rc-anneau' }),
  svg('line', { x1: 18, y1: CENTRE, x2: CENTRE * 2 - 18, y2: CENTRE, class: 'rc-anneau' }),
  ...bilan.modeles.map((m, rang) => planete(m, rang, coutMax, ecriture)),
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_COURONNE, class: 'rc-couronne' }),
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_ASTRE, class: 'rc-astre' }),
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_INTERNE, class: 'rc-anneau' }),
  svg('text', { x: CENTRE, y: CENTRE + 6, class: 'rc-astre-annee' }, bilan.annee));
  const legende = bilan.modeles.map(({ modele, cout }) => (
    noeud('li', '', pastille(modele), noeud('span', '', ecriture.modele(modele)), noeud('b', '', ecriture.usd(cout)))
  ));
  return [dessin, noeud('ul', 'rc-orbite-legende', ...legende)];
}
