// Horloge astronomique de la rétrospective : couronne graduée d'astrolabe, un rayon par heure, minuit en haut, quart
// de nuit (0 h – 6 h) teinté et balayage radar doux.
import { noeud } from './vue-outils.js';
import { FIN_NUIT } from './recap-calcul.js';
import { animerALArrivee, arrondi, couronneGraduee, svg } from './recap-svg.js';

const CENTRE = 200, RAYON_DEBUT = 38, RAYON_FIN = 142, RAYON_CADRAN = RAYON_FIN + 10;
const RAYON_VIDE = RAYON_DEBUT + 2, RAYON_PETIT = RAYON_DEBUT + 7;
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

function balayageRadar() {
  const avant = point(0, RAYON_FIN), arriere = point(-2.4, RAYON_FIN);
  const degrade = svg('defs', {}, svg('linearGradient', { id: 'rc-radar', x1: 0, y1: 1, x2: 1, y2: 0 },
    svg('stop', { offset: '0%', class: 'rc-radar-stop', 'stop-opacity': 0 }),
    svg('stop', { offset: '100%', class: 'rc-radar-stop', 'stop-opacity': 0.24 })));
  const y0 = CENTRE - RAYON_DEBUT, y1 = CENTRE - RAYON_FIN;
  const cone = svg('g', { class: 'rc-balai', 'aria-hidden': 'true' },
    svg('path', {
      d: `M${CENTRE} ${CENTRE}L${arriere.x} ${arriere.y}A${RAYON_FIN} ${RAYON_FIN} 0 0 1 ${avant.x} ${avant.y}Z`,
      fill: 'url(#rc-radar)',
    }),
    svg('line', { x1: CENTRE, y1: y0, x2: CENTRE, y2: y1, class: 'rc-balai-aiguille' }));
  return [degrade, cone];
}

export function dessinerHorloge({ bilan: { horaire }, ecriture }) {
  const { textes } = ecriture;
  if (!horaire) return [noeud('p', 'rc-absent', textes.horaireInconnu)];
  const { heures, pic, nuit } = horaire;
  const rayons = heures.map((appels, h) => {
    const r = rayonDe(appels, heures[pic]), trait = segment(h, r, 'rc-rayon');
    trait.style.setProperty('--rc-rang', h);
    const sommet = h === pic ? point(h, r) : null;
    return svg('g', {
      class: classeHeure(h, pic),
      'data-info': textes.heureInfo(textes.heure(h), textes.heure(h + 1), ecriture.reponses(appels)),
    },
    segment(h, RAYON_FIN, 'rc-zone'),
    trait,
    ...(sommet ? [
      svg('circle', { cx: sommet.x, cy: sommet.y, r: 8.5, class: 'rc-pic-halo' }),
      svg('circle', { cx: sommet.x, cy: sommet.y, r: 3, class: 'rc-pic-point' }),
    ] : []));
  });
  const reperes = HEURES_REPERES.filter(h => h !== pic)
    .map(h => etiquette(h, RAYON_CADRAN + 15, textes.heure(h), 'rc-repere'));
  const picEcrit = `${textes.heure(pic)} · ${ecriture.entier(heures[pic])}`;
  const horloge = svg('svg', {
    class: 'rc-horloge', viewBox: '-56 0 512 400', role: 'img', 'aria-label': textes.horlogeAria(textes.heure(pic)),
  },
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_CADRAN, class: 'rc-orbite-pleine' }),
  ...couronneGraduee({ cx: CENTRE, cy: CENTRE, rayon: RAYON_CADRAN, nombre: 96, majeur: 4 }),
  ...[68, 105, RAYON_FIN].map(r => svg('circle', { cx: CENTRE, cy: CENTRE, r, class: 'rc-anneau' })),
  secteurNuit(),
  ...balayageRadar(),
  ...rayons,
  svg('circle', { cx: CENTRE, cy: CENTRE, r: RAYON_DEBUT, class: 'rc-moyeu' }),
  svg('text', { x: CENTRE, y: CENTRE + 3.5, class: 'rc-moyeu-texte', 'aria-hidden': 'true' }, '24 H'),
  ...reperes,
  etiquette(pic, RAYON_CADRAN + 15, picEcrit, 'rc-repere-pic'));
  animerALArrivee(horloge);
  return [horloge, noeud('p', 'rc-quart', nuit ? textes.nuit(ecriture.pct(nuit)) : textes.nuitCalme)];
}
