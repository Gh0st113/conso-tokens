// Rails méridiens de la rétrospective (chiffres d'ouverture et quatre phénomènes) et rythme de la semaine.
import { animerALArrivee, svg } from './recap-svg.js';
import { noeud } from './vue-outils.js';

// Mini-signatures géométriques des quatre phénomènes : purement décoratives, le titre et la valeur disent déjà tout
const GLYPHES = {
  activite: () => [
    svg('path', { d: 'M4 17A18 18 0 0 1 40 17', class: 'rc-glyphe-trait' }),
    svg('circle', { cx: 40, cy: 17, r: 3, class: 'rc-glyphe-plein' }),
  ],
  serie: () => [
    svg('polyline', { points: '3,16 12,9 22,14 32,5 42,10', class: 'rc-glyphe-trait' }),
    ...[[3, 16], [12, 9], [22, 14], [32, 5], [42, 10]].map(([cx, cy]) => (
      svg('circle', { cx, cy, r: 2.1, class: 'rc-glyphe-plein' })
    )),
  ],
  record: () => [
    svg('circle', { cx: 24, cy: 10, r: 9, class: 'rc-glyphe-fin' }),
    svg('circle', { cx: 24, cy: 10, r: 5.2, class: 'rc-glyphe-trait' }),
    svg('circle', { cx: 24, cy: 10, r: 2.4, class: 'rc-glyphe-plein' }),
  ],
  resumes: () => [6, 11, 16].map((y, i) => (
    svg('line', { x1: 6 + i * 7, y1: y, x2: 42, y2: y, class: i ? 'rc-glyphe-fin' : 'rc-glyphe-trait' })
  )),
};

function enteteRail(repere, glyphe) {
  const droite = glyphe
    ? svg('svg', { viewBox: '0 0 46 20', class: 'rc-rail-glyphe', 'aria-hidden': 'true' }, ...GLYPHES[glyphe]())
    : noeud('span', '', '✦');
  const el = noeud('div', 'rc-rail-entete', noeud('span', '', repere), droite);
  el.setAttribute('aria-hidden', 'true');
  return el;
}

// Seulement pour une vraie proportion : une barre pleine sous un total ne voudrait rien dire
function jaugeRail(part) {
  const piste = noeud('div', 'rc-rail-jauge');
  piste.setAttribute('aria-hidden', 'true');
  if (part > 0) {
    const barre = noeud('i');
    barre.style.width = `${Math.min(100, Math.round(part * 1000) / 10)}%`;
    piste.append(barre);
  }
  return piste;
}

function colonne({ repere, titre, valeur, note, glyphe, part, ton = 'neutre' }) {
  return noeud('div', `rc-carte-chiffre rc-ton-${ton}`,
    enteteRail(repere, glyphe),
    noeud('h3', '', titre),
    noeud('p', 'rc-valeur', valeur),
    noeud('p', 'rc-note-carte', note ?? ''),
    ...(typeof part === 'number' ? [jaugeRail(part)] : []));
}

export function dessinerChiffres({ bilan, ecriture }) {
  const { total } = bilan, { textes } = ecriture;
  const partJours = bilan.joursActifs / bilan.joursObserves;
  return [
    { repere: '01', titre: textes.reponses, valeur: ecriture.entier(total.appels), ton: 'ciel' },
    {
      repere: '02', titre: textes.joursActifs, ton: 'lune', valeur: ecriture.entier(bilan.joursActifs),
      note: textes.joursObserves(ecriture.entier(bilan.joursObserves)), part: partJours,
    },
    {
      repere: '03', titre: textes.jetons, valeur: ecriture.jetons(total.jetons), ton: 'aurore',
      note: bilan.partRelue === null ? '' : textes.jetonsRelus(ecriture.pct(bilan.partRelue)),
      part: bilan.partRelue,
    },
    { repere: '04', titre: textes.cout, valeur: ecriture.usd(total.cout), note: textes.coutNote, ton: 'braise' },
  ].map(colonne);
}

export function dessinerRecords({ bilan, ecriture }) {
  const { activite, serie, record, compactages, sessions } = bilan, { textes } = ecriture;
  return [
    {
      repere: 'R1', glyphe: 'activite', titre: textes.activite, ton: 'ciel',
      valeur: ecriture.duree(activite?.duree ?? null),
      note: activite && textes.activiteNote(
        ecriture.jourInstant(activite.debut), ecriture.horaire(activite.debut), ecriture.horaire(activite.fin),
      ),
    },
    {
      repere: 'R2', glyphe: 'serie', titre: textes.serie, ton: 'lune',
      valeur: textes.serieValeur(ecriture.entier(serie.nombre), ecriture.estPluriel(serie.nombre)),
      note: serie.nombre > 1
        ? textes.serieNote(ecriture.jour(serie.du), ecriture.jour(serie.au)) : textes.serieAucune,
    },
    {
      repere: 'R3', glyphe: 'record', titre: textes.record, ton: 'braise', valeur: ecriture.usd(record?.cout ?? null),
      note: record && textes.recordNote(ecriture.jour(record.jour), ecriture.reponses(record.appels)),
    },
    {
      repere: 'R4', glyphe: 'resumes', titre: textes.resumes, ton: 'aurore', valeur: ecriture.resumes(compactages),
      note: sessions === null ? '' : textes.resumesNote(ecriture.entier(sessions), ecriture.estPluriel(sessions)),
    },
  ].map(colonne);
}

export function dessinerSemaine({ bilan: { hebdo }, ecriture }) {
  const { textes } = ecriture, max = hebdo.appels[hebdo.pic];
  const lignes = hebdo.appels.map((appels, i) => {
    const piste = noeud('span', 'rc-piste');
    // Ni barre ni étoile sans réponse, ou si ce jour est inconnu : le nombre le dit
    if (appels) {
      const barre = noeud('i');
      barre.style.width = `${(appels / max) * 100}%`;
      barre.style.setProperty('--rc-rang', i);
      piste.append(barre);
    }
    return noeud('li', i === hebdo.pic ? 'rc-pic' : '', noeud('span', 'rc-jour-nom', textes.jours[i]),
      piste, noeud('span', 'rc-nombre', ecriture.entier(appels)));
  });
  const liste = noeud('ul', 'rc-semaine', ...lignes);
  animerALArrivee(liste);
  return [noeud('p', 'rc-note-section', textes.semaineNote(textes.jours[hebdo.pic])), liste];
}
