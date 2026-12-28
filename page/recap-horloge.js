// Horloge de la rétrospective : un rayon par heure, minuit en haut, le quart de nuit (0 h – 6 h) sur fond teinté.
import { noeud } from './vue-outils.js';
import { FIN_NUIT } from './recap-calcul.js';
import { arrondi, svg } from './recap-svg.js';

const CENTRE = 200, RAYON_DEBUT = 38, RAYON_FIN = 144, RAYON_VIDE = RAYON_DEBUT + 2, RAYON_PETIT = RAYON_DEBUT + 6;
const HEURES_REPERES = [0, 6, 12, 18];

function point(heure, rayon) {
  const angle = (heure / 24) * 2 * Math.PI - Math.PI / 2;
  return { x: arrondi(CENTRE + rayon * Math.cos(angle)), y: arrondi(CENTRE + rayon * Math.sin(angle)) };
}

function segment(heure, rayon, classe) {
  const debut = point(heure, RAYON_DEBUT), fin = point(heure, rayon);
  return svg('line', { x1: debut.x, y1: debut.y, x2: fin.x, y2: fin.y, class: classe });
}

function etiquette(heure, rayon, texte, classe) {
  const { x, y } = point(heure, rayon), ecart = x - CENTRE;
  let ancre = 'middle';
  if (Math.abs(ecart) > rayon / 4) ancre = ecart > 0 ? 'start' : 'end';
  return svg('text', { x, y: y + 4, 'text-anchor': ancre, class: classe }, texte);
}

function classeHeure(heure, pic) {
  if (heure === pic) return 'rc-heure rc-pic';
  return heure < FIN_NUIT ? 'rc-heure rc-heure-nuit' : 'rc-heure';
}

function rayonDe(appels, max) {
  if (!appels) return RAYON_VIDE;
  return Math.max(RAYON_PETIT, RAYON_DEBUT + (appels / max) * (RAYON_FIN - RAYON_DEBUT));
}

function secteurNuit() {
  const debut = point(0, RAYON_FIN), fin = point(FIN_NUIT, RAYON_FIN);
  return svg('path', {
    class: 'rc-nuit',
    d: `M${CENTRE} ${CENTRE}L${debut.x} ${debut.y}A${RAYON_FIN} ${RAYON_FIN} 0 0 1 ${fin.x} ${fin.y}Z`,
  });
}

export function dessinerHorloge({ bilan: { horaire }, ecriture }) {
  const { textes } = ecriture;
  if (!horaire) return [noeud('p', 'rc-absent', textes.horaireInconnu)];
  const { heures, pic, nuit } = horaire;
  const rayons = heures.map((appels, h) => svg('g', {
    class: classeHeure(h, pic),
    'data-info': textes.heureInfo(textes.heure(h), textes.heure(h + 1), ecriture.reponses(appels)),
  },
  // Zone de survol plus large que le trait
  segment(h, RAYON_FIN, 'rc-zone'), segment(h, rayonDe(appels, heures[pic]), 'rc-rayon')));
  const reperes = HEURES_REPERES.filter(h => h !== pic)
    .map(h => etiquette(h, RAYON_FIN + 18, textes.heure(h), 'rc-repere'));
  const picEcrit = `${textes.heure(pic)} · ${ecriture.entier(heures[pic])}`;
  return [
    svg('svg', {
      class: 'rc-horloge', viewBox: '-56 0 512 400', role: 'img', 'aria-label': textes.horlogeAria(textes.heure(pic)),
    },
    ...[68, 106, RAYON_FIN].map(r => svg('circle', { cx: CENTRE, cy: CENTRE, r, class: 'rc-anneau' })),
    secteurNuit(), ...rayons, ...reperes, etiquette(pic, RAYON_FIN + 18, picEcrit, 'rc-repere-pic')),
    noeud('p', 'rc-quart', nuit ? textes.nuit(ecriture.pct(nuit)) : textes.nuitCalme),
  ];
}
