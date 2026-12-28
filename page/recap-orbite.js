// Ouverture de la rétrospective : l'année au centre, ses modèles principaux en orbite. Du plus ancien (près du centre)
// au plus récent, chacun d'une taille qui suit son coût. Une révolution lente, sans effet sur la lecture.
import { noeud } from './vue-outils.js';
import { arrondi, svg, teinte } from './recap-svg.js';

// Dernière orbite + lueur de la plus grosse planète (31) : tout juste dans le cadre
const CENTRE = 160, PREMIERE_ORBITE = 66, ECART_ORBITES = 31, RAYON_ASTRE = 33, RAYON_COURONNE = 43;
const RAYON_MIN = 7, RAYON_PLUS = 11;
// Position de départ de chaque planète, en degrés : bien écartées, pour qu'une page sans animation reste lisible
const DEPARTS = [215, 330, 95];

function planete({ modele, cout }, rang, coutMax, ecriture) {
  const orbite = PREMIERE_ORBITE + rang * ECART_ORBITES, angle = DEPARTS[rang] * Math.PI / 180;
  const place = { cx: arrondi(CENTRE + orbite * Math.cos(angle)), cy: arrondi(CENTRE + orbite * Math.sin(angle)) };
  const rayon = arrondi(RAYON_MIN + (coutMax ? Math.sqrt((cout ?? 0) / coutMax) : 0) * RAYON_PLUS);
  return svg('g', {}, svg('circle', { cx: CENTRE, cy: CENTRE, r: orbite, class: 'rc-anneau' }),
    svg('g', { class: `rc-revolution rc-revolution-${rang}` },
      svg('circle', { ...place, r: arrondi(rayon * 1.7), class: 'rc-lueur', fill: teinte(modele) }),
      svg('circle', {
        ...place, r: rayon, class: 'rc-planete', fill: teinte(modele),
        'data-info': `${ecriture.modele(modele)} · ${ecriture.usd(cout)}`,
      })));
}

export function dessinerOrbite({ bilan, ecriture }) {
  const coutMax = Math.max(...bilan.modeles.map(m => m.cout ?? 0));
  const dessin = svg('svg', {
    class: 'rc-orbite', viewBox: `0 0 ${CENTRE * 2} ${CENTRE * 2}`, role: 'img',
    'aria-label': ecriture.textes.orbiteAria,
  },
  ...bilan.modeles.map((m, rang) => planete(m, rang, coutMax, ecriture)),
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_COURONNE, class: 'rc-couronne' }),
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_ASTRE, class: 'rc-astre' }),
  svg('text', { x: CENTRE, y: CENTRE + 7, class: 'rc-astre-annee' }, bilan.annee));
  const legende = bilan.modeles.map(({ modele, cout }) => {
    const pastille = noeud('i');
    pastille.style.setProperty('--rc-teinte', teinte(modele));
    return noeud('li', '', pastille, noeud('span', '', ecriture.modele(modele)), noeud('b', '', ecriture.usd(cout)));
  });
  return [dessin, noeud('ul', 'rc-orbite-legende', ...legende)];
}
