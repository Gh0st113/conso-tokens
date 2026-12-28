// Projets de la rétrospective : jusqu'à six orbites planétaires concentriques (270° pour le dossier le plus cher,
// départ à midi dans le sens horaire), chacune découpée selon la part de chaque modèle, accompagnées de leur fiche.
import { animerALArrivee, arrondi, cadreDefilant, pastille, poussieres, svg, teinte } from './recap-svg.js';
import { noeud } from './vue-outils.js';

const LARGEUR = 1040, HAUTEUR = 376, CX = 356, CY = 190;
const RAYON_EXT = 156, PAS_ORBITE = 21, TOUR_MAX = 0.75;
const NOM_MAX = 22, DETAIL_MAX = 70;

const abreger = nom => (nom.length > NOM_MAX ? `${nom.slice(0, NOM_MAX - 1)}…` : nom);

// Arc circulaire centré en (CX, CY), de `debut` à `fin` (en parts de tour complet, 0 = midi)
function cheminArc(rayon, debut, fin) {
  const point = part => {
    const angle = (part - 0.25) * 2 * Math.PI;
    return `${(CX + rayon * Math.cos(angle)).toFixed(2)} ${(CY + rayon * Math.sin(angle)).toFixed(2)}`;
  };
  const grand = fin - debut > 0.5 ? 1 : 0;
  return `M${point(debut)}A${arrondi(rayon)} ${arrondi(rayon)} 0 ${grand} 1 ${point(fin)}`;
}

function arcsModeles(projet, rayon, amplitude, nom, ecriture) {
  let debut = 0;
  return projet.parts.map(part => {
    const etendue = (part.cout / projet.cout) * amplitude;
    const ecart = projet.parts.length > 1 ? Math.min(0.004, etendue * 0.12) : 0;
    const el = svg('path', {
      d: cheminArc(rayon, debut + ecart / 2, debut + etendue - ecart / 2),
      class: 'rc-arc', stroke: teinte(part.modele),
      'data-info': ecriture.textes.partInfo(nom, ecriture.modele(part.modele), ecriture.usd(part.cout)),
    });
    debut += etendue;
    return el;
  });
}

// Du modèle le plus cher au moins cher. Un modèle qui ne tient pas est omis en entier : un montant coupé serait faux.
function detailFiche(projet, ecriture) {
  let detail = ecriture.reponses(projet.appels);
  for (const { modele, cout } of projet.parts.toSorted((a, b) => b.cout - a.cout)) {
    const suite = `${detail} · ${ecriture.modele(modele)} ${ecriture.usd(cout)}`;
    if (suite.length > DETAIL_MAX) return `${detail} · …`;
    detail = suite;
  }
  return detail;
}

function orbiteProjet({ projet, rang, totalProjets, max }, ecriture) {
  const { textes } = ecriture;
  const nom = projet.projet === null
    ? textes.autresProjets(ecriture.entier(projet.nombre)) : ecriture.projet(projet.projet);
  const rayon = RAYON_EXT - rang * PAS_ORBITE;
  const info = textes.projetInfo(nom, ecriture.usd(projet.cout), ecriture.reponses(projet.appels));
  const piste = svg('path', {
    d: cheminArc(rayon, 0, TOUR_MAX),
    class: projet.cout === null ? 'rc-astre-inconnu rc-orbite-inconnue' : 'rc-orbite-piste',
  });
  const amplitude = projet.cout > 0 && max > 0 ? Math.max(0.015, (projet.cout / max) * TOUR_MAX) : 0;
  const segments = amplitude > 0 ? arcsModeles(projet, rayon, amplitude, nom, ecriture) : [];
  const yFiche = arrondi(CY - ((totalProjets - 1) * 48) / 2 + rang * 48);
  const groupe = svg('g', { class: 'rc-systeme', 'data-info': info },
    piste,
    ...segments,
    svg('line', { x1: CX - 182, y1: CY - rayon, x2: CX - 7, y2: CY - rayon, class: 'rc-repere-orbite' }),
    svg('text', { x: CX - 188, y: CY - rayon + 4, class: 'rc-orbite-etiquette' }, abreger(nom)),
    svg('text', { x: 566, y: yFiche, class: 'rc-fiche-nom' }, abreger(nom)),
    svg('text', { x: 1016, y: yFiche, class: 'rc-fiche-cout' }, ecriture.usd(projet.cout)),
    svg('text', { x: 566, y: arrondi(yFiche + 16), class: 'rc-fiche-detail' }, detailFiche(projet, ecriture)));
  groupe.style.setProperty('--rc-rang', rang);
  return groupe;
}

export function dessinerProjets({ bilan: { modeles, projets }, ecriture }) {
  const { textes } = ecriture;
  if (!projets) return [noeud('p', 'rc-absent', textes.projetsInconnus)];
  const max = Math.max(...projets.map(p => p.cout ?? 0));
  const ciel = svg('svg', {
    class: 'rc-projets', viewBox: `0 0 ${LARGEUR} ${HAUTEUR}`, role: 'img', 'aria-label': textes.projetsAria,
  },
  ...poussieres(LARGEUR, HAUTEUR, 100),
  svg('line', { x1: CX - 172, y1: CY, x2: CX + 172, y2: CY, class: 'rc-anneau' }),
  svg('line', { x1: CX, y1: CY - 172, x2: CX, y2: CY + 172, class: 'rc-anneau' }),
  svg('circle', { cx: CX, cy: CY, r: 22, class: 'rc-moyeu' }),
  svg('circle', { cx: CX, cy: CY, r: 3.5, class: 'rc-glyphe-plein rc-ton-ciel' }),
  ...projets.map((projet, rang) => orbiteProjet({ projet, rang, totalProjets: projets.length, max }, ecriture)));
  animerALArrivee(ciel);
  // Dans l'ordre de la carte et de l'orbite, « autres » à la fin
  const presents = new Set(projets.flatMap(p => p.parts.map(part => part.modele)));
  const legende = [...modeles.map(m => m.modele), null].filter(modele => presents.has(modele))
    .map(modele => noeud('span', 'rc-puce', pastille(modele), ecriture.modele(modele)));
  const pied = noeud('div', 'rc-pied-carte', noeud('div', 'rc-puces', ...legende),
    noeud('p', 'rc-legende', textes.projetsLegende));
  return [cadreDefilant(ciel, { fin: 0, largeur: LARGEUR }), pied];
}
