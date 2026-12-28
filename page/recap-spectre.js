// Spectrogramme mensuel de la rétrospective : une raie optique droite par mois (surfaces fidèles aux coûts par modèle),
// entourée d'un halo vertical et coiffée d'un éclat ✦ relié en constellation. Un mois inconnu ou sans tarif reste un
// cercle vide marqué « inconnu ».
import { INCONNU } from './recap-calcul.js';
import { animerALArrivee, arrondi, cadreDefilant, eclatEtoile, poussieres, svg, teinte } from './recap-svg.js';

const LARGEUR = 860, HAUTEUR = 290, BASE = 242, HAUTEUR_MAX = 176;
const DEBUT = 68, PAS = 66, TRAINEE = 9, HALO_LARGEUR = 20, TAILLE_ECLAT = 6.5, RAYON_ETOILE = 3.2, RAYON_VIDE = 5;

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

// Modèle qui a coûté le plus ce mois-là : teinte du halo et de l'éclat
const principal = parts => parts.reduce((max, part) => (max && max.cout >= part.cout ? max : part), null);

const sommetDe = (cout, max) => BASE - (max ? cout / max * HAUTEUR_MAX : 0);

function raie(m, x, max, ecriture) {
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
      x: x - TRAINEE / 2, y: arrondi(y), width: TRAINEE, height: arrondi(hauteur), rx: 1.5,
      class: 'rc-part', fill: teinte(modele),
      'data-info': textes.partInfo(mois, ecriture.modele(modele), ecriture.usd(cout)),
    });
  });
  const fill = teinte(plus.modele);
  const voile = svg('rect', {
    x: x - HALO_LARGEUR / 2, y: arrondi(sommet), width: HALO_LARGEUR, height: arrondi(BASE - sommet),
    rx: HALO_LARGEUR / 2, class: 'rc-lueur rc-voile', fill,
  });
  return [
    svg('g', { class: 'rc-trainee' }, voile, ...trainee),
    svg('g', { class: 'rc-tete' },
      svg('circle', { ...place, r: 11, class: 'rc-lueur', fill }),
      eclatEtoile(x, sommet, TAILLE_ECLAT, { class: 'rc-eclat-mois', fill }),
      svg('circle', { ...place, r: RAYON_ETOILE, class: 'rc-etoile', fill, ...total }),
      svg('circle', { ...place, r: 1.3, class: 'rc-coeur-astre' }),
      texte(x, sommet - 16, ecriture.usd(m.cout), 'rc-total')),
  ];
}

function echelle(max, ecriture) {
  const paliers = max > 0 ? [0.25, 0.5, 0.75, 1] : [];
  return [
    ...paliers.flatMap(part => {
      const y = arrondi(BASE - part * HAUTEUR_MAX);
      return [
        svg('line', { x1: 24, y1: y, x2: LARGEUR - 24, y2: y, class: 'rc-echelle-ligne', 'aria-hidden': 'true' }),
        svg('text', { x: 24, y: arrondi(y - 4), class: 'rc-echelle-texte', 'aria-hidden': 'true' },
          ecriture.usd(max * part)),
      ];
    }),
    svg('line', { x1: 24, y1: BASE, x2: LARGEUR - 24, y2: BASE, class: 'rc-sol' }),
  ];
}

export function dessinerSpectre({ bilan, ecriture }) {
  const max = Math.max(...bilan.mois.map(m => m.cout ?? 0));
  const xDe = rang => DEBUT + rang * PAS;
  const colonnes = bilan.mois.map((m, rang) => {
    const x = xDe(rang), dessin = m.cout === null ? moisInconnu(m, x, ecriture) : raie(m, x, max, ecriture);
    const colonne = svg('g', { class: 'rc-comete' }, ...dessin,
      texte(x, BASE + 25, ecriture.moisCourt(m.mois), 'rc-mois'));
    colonne.style.setProperty('--rc-rang', rang);
    return colonne;
  });
  const sommets = bilan.mois.flatMap((m, rang) => (
    m.cout > 0 ? [`${xDe(rang)},${arrondi(sommetDe(m.cout, max))}`] : []
  ));
  const dessin = svg('svg', {
    class: 'rc-spectre', viewBox: `0 0 ${LARGEUR} ${HAUTEUR}`, role: 'img', 'aria-label': ecriture.textes.spectreAria,
  },
  ...poussieres(LARGEUR, BASE), ...echelle(max, ecriture),
  svg('polyline', { class: 'rc-constellation', points: sommets.join(' ') }), ...colonnes);
  animerALArrivee(dessin);
  const dernier = bilan.mois.findIndex(m => m.mois === bilan.au.slice(0, 7));
  return [cadreDefilant(dessin, { fin: xDe(dernier + 1), largeur: LARGEUR })];
}
