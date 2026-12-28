// Carte stellaire de la rétrospective : un point par jour, une colonne par semaine, du lundi au dimanche. Les deux
// records y sont annotés, et des boutons isolent un modèle.
import { noeud } from './vue-outils.js';
import { rangSemaine } from './donnees.js';
import { ACTIF, INCONNU } from './recap-calcul.js';
import { arrondi, cadreDefilant, svg, teinte } from './recap-svg.js';

const GAUCHE = 50, HAUT = 34, PAS_X = 16.4, PAS_Y = 18.5, MARGE = 18, HAUTEUR = 224;
const RAYON_MIN = 2.3, RAYON_PLUS = 4.7, RAYON_REPOS = 1.7;
// Hauteur des deux lignes d'annotation, sous la carte
const LIGNES_NOTES = [186, 208];
// Chasse fixe : largeur d'un caractère à la taille des annotations (recap.css)
const LARGEUR_CARACTERE = 6.4, ECART_NOTE = 6;

// Deux annotations sur deux lignes : le trait de la plus basse ne doit pas barrer le texte de la plus haute.
// notes : [{ x, texte }] ; rend, pour chacune, sa ligne (0 ou 1) et son côté (1 : texte à droite du trait).
export function placerAnnotations(notes, largeur) {
  const bornes = ({ x, texte }, cote) => {
    const fin = x + cote * (ECART_NOTE + texte.length * LARGEUR_CARACTERE);
    return [Math.min(x, fin), Math.max(x, fin)];
  };
  const tient = (note, cote) => bornes(note, cote)[0] >= 0 && bornes(note, cote)[1] <= largeur;
  const coteLibre = note => (tient(note, 1) ? 1 : -1);
  if (notes.length < 2) return notes.map(note => ({ ligne: 0, cote: coteLibre(note) }));
  for (const haute of [0, 1]) {
    const basse = 1 - haute;
    for (const cote of [1, -1]) {
      const [debut, fin] = bornes(notes[haute], cote), { x } = notes[basse];
      // Même jour : les deux traits se confondent, au bord du texte et non dedans
      if (!tient(notes[haute], cote) || (x > debut && x < fin)) continue;
      const places = [];
      places[haute] = { ligne: 0, cote };
      places[basse] = { ligne: 1, cote: coteLibre(notes[basse]) };
      return places;
    }
  }
  return notes.map((note, ligne) => ({ ligne, cote: coteLibre(note) }));
}

function infoJour({ jour, etat, appels, cout, modele }, ecriture) {
  const { textes } = ecriture, date = ecriture.jour(jour);
  if (etat === ACTIF) {
    return textes.jourActif(date, ecriture.usd(cout), ecriture.reponses(appels), ecriture.modele(modele));
  }
  return etat === INCONNU ? textes.jourInconnu(date) : textes.jourRepos(date);
}

function dessinerJour(place, { bilan, ecriture, noms }) {
  const { jour, x, y } = place, attributs = { cx: arrondi(x), cy: arrondi(y) };
  const groupe = svg('g', { class: `rc-jour rc-${jour.etat}`, 'data-info': infoJour(jour, ecriture) });
  if (jour.etat !== ACTIF) {
    groupe.append(svg('circle', { ...attributs, r: RAYON_REPOS }));
    return groupe;
  }
  const nomme = noms.includes(jour.modele) ? jour.modele : null;
  const part = bilan.record ? Math.sqrt((jour.cout ?? 0) / bilan.record.cout) : 0;
  const rayon = arrondi(RAYON_MIN + part * RAYON_PLUS);
  groupe.setAttribute('data-modele', nomme ?? '');
  groupe.append(svg('circle', { ...attributs, r: arrondi(rayon * 1.8), class: 'rc-lueur', fill: teinte(nomme) }),
    svg('circle', { ...attributs, r: rayon, class: 'rc-etoile', fill: teinte(nomme) }));
  if (jour.jour === bilan.record?.jour) {
    groupe.append(svg('circle', { ...attributs, r: arrondi(rayon + 3.2), class: 'rc-halo' }));
  }
  return groupe;
}

// Les étoiles de la plus longue série, reliées jour après jour
function constellation({ bilan: { serie, jours }, placeDe }) {
  if (!(serie?.nombre > 1)) return [];
  const points = jours.filter(j => j.jour >= serie.du && j.jour <= serie.au).map(j => placeDe.get(j.jour));
  return [svg('polyline', {
    class: 'rc-constellation', points: points.map(({ x, y }) => `${arrondi(x)},${arrondi(y)}`).join(' '),
  })];
}

function annotations({ bilan, ecriture, placeDe, largeur }) {
  const { serie, record } = bilan, { textes } = ecriture, notes = [];
  if (serie?.nombre > 1) {
    // Le trait part du milieu de la série
    const suite = bilan.jours.filter(j => j.jour >= serie.du && j.jour <= serie.au);
    notes.push({
      ...placeDe.get(suite[Math.floor(suite.length / 2)].jour), classe: 'rc-note-serie',
      texte: textes.annotationSerie(ecriture.entier(serie.nombre), ecriture.jour(serie.du), ecriture.jour(serie.au)),
    });
  }
  if (record) {
    notes.push({
      ...placeDe.get(record.jour), classe: 'rc-note-record',
      texte: textes.annotationRecord(ecriture.jour(record.jour), ecriture.usd(record.cout)),
    });
  }
  return placerAnnotations(notes, largeur).map(({ ligne, cote }, i) => {
    const { x, y, texte, classe } = notes[i], bas = LIGNES_NOTES[ligne];
    return svg('g', { class: `rc-note ${classe}` },
      svg('line', { x1: arrondi(x), y1: arrondi(y), x2: arrondi(x), y2: bas }),
      svg('text', { x: arrondi(x + cote * ECART_NOTE), y: bas, 'text-anchor': cote > 0 ? 'start' : 'end' }, texte));
  });
}

function graduations(places, ecriture) {
  const jours = ecriture.textes.joursCourts.map((nom, i) => (
    svg('text', { x: 10, y: arrondi(HAUT + i * PAS_Y + 3.5) }, nom)
  ));
  const mois = places.filter(p => p.jour.jour.endsWith('-01')).map(p => (
    svg('text', { x: arrondi(p.x - 5), y: 16 }, ecriture.moisCourt(p.jour.jour.slice(0, 7)))
  ));
  return svg('g', { class: 'rc-axe' }, ...jours, ...mois);
}

// Un bouton par modèle nommé : il estompe les étoiles des autres
function filtre(carte, { bilan, ecriture, noms }) {
  const { textes } = ecriture;
  const choix = [[null, textes.tous], ...noms.map(m => [m, ecriture.modele(m)])];
  if (bilan.autres) choix.push(['', textes.autres]);
  const boutons = choix.map(([cle, nom]) => {
    const bouton = noeud('button', 'rc-puce', nom);
    bouton.setAttribute('type', 'button');
    bouton.setAttribute('aria-pressed', String(cle === null));
    if (cle === null) bouton.setAttribute('data-direct', '');
    else {
      const pastille = noeud('i');
      pastille.style.setProperty('--rc-teinte', teinte(cle || null));
      bouton.prepend(pastille);
    }
    bouton.addEventListener('click', () => {
      boutons.forEach(b => b.setAttribute('aria-pressed', String(b === bouton)));
      carte.querySelectorAll('.rc-actif').forEach(el => {
        el.classList.toggle('rc-estompe', cle !== null && el.dataset.modele !== cle);
      });
    });
    return bouton;
  });
  const groupe = noeud('div', 'rc-puces', ...boutons);
  groupe.setAttribute('role', 'group');
  groupe.setAttribute('aria-label', textes.filtre);
  return groupe;
}

export function dessinerCarte({ bilan, ecriture }) {
  const decalage = rangSemaine(bilan.jours[0].jour), noms = bilan.modeles.map(m => m.modele);
  const places = bilan.jours.map((jour, i) => ({
    jour, x: GAUCHE + Math.floor((i + decalage) / 7) * PAS_X, y: HAUT + ((i + decalage) % 7) * PAS_Y,
  }));
  const largeur = Math.round(places.at(-1).x + MARGE);
  const placeDe = new Map(places.map(p => [p.jour.jour, { x: p.x, y: p.y }]));
  const carte = svg('svg', {
    class: 'rc-carte', viewBox: `0 0 ${largeur} ${HAUTEUR}`, role: 'img',
    'aria-label': ecriture.textes.carteAria(ecriture.entier(bilan.joursActifs), ecriture.entier(bilan.joursObserves)),
  },
  graduations(places, ecriture),
  // Sous les étoiles : un trait ne doit pas en cacher une
  ...constellation({ bilan, placeDe }),
  ...annotations({ bilan, ecriture, placeDe, largeur }),
  ...places.map(place => dessinerJour(place, { bilan, ecriture, noms })));
  const cadre = cadreDefilant(carte, { fin: placeDe.get(bilan.au).x + 3 * PAS_X, largeur });
  const pied = noeud('div', 'rc-pied-carte', filtre(carte, { bilan, ecriture, noms }),
    noeud('p', 'rc-legende', ecriture.textes.carteLegende));
  return [cadre, pied];
}
