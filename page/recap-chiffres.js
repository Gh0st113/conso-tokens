// Cartes de la rétrospective : chiffres d'ouverture, records, rythme de la semaine. HTML seul, aucun calcul de total.
import { noeud } from './vue-outils.js';

const carte = ({ titre, valeur, note, ton = 'neutre' }) => noeud('div', `rc-carte-chiffre rc-ton-${ton}`,
  noeud('h3', '', titre), noeud('p', 'rc-valeur', valeur), noeud('p', 'rc-note-carte', note ?? ''));

export function dessinerChiffres({ bilan, ecriture }) {
  const { total } = bilan, { textes } = ecriture;
  return [
    { titre: textes.reponses, valeur: ecriture.entier(total.appels), ton: 'ciel' },
    {
      titre: textes.joursActifs, valeur: ecriture.entier(bilan.joursActifs),
      note: textes.joursObserves(ecriture.entier(bilan.joursObserves)),
    },
    {
      titre: textes.jetons, valeur: ecriture.jetons(total.jetons), ton: 'aurore',
      note: bilan.partRelue === null ? '' : textes.jetonsRelus(ecriture.pct(bilan.partRelue)),
    },
    { titre: textes.cout, valeur: ecriture.usd(total.cout), note: textes.coutNote, ton: 'braise' },
  ].map(carte);
}

export function dessinerRecords({ bilan, ecriture }) {
  const { activite, serie, record, compactages, sessions } = bilan, { textes } = ecriture;
  return [
    {
      titre: textes.activite, ton: 'ciel', valeur: activite ? ecriture.duree(activite.duree) : textes.inconnu,
      note: activite && textes.activiteNote(
        ecriture.jourInstant(activite.debut), ecriture.horaire(activite.debut), ecriture.horaire(activite.fin),
      ),
    },
    {
      titre: textes.serie, valeur: textes.serieValeur(ecriture.entier(serie.nombre), ecriture.estPluriel(serie.nombre)),
      note: serie.nombre > 1
        ? textes.serieNote(ecriture.jour(serie.du), ecriture.jour(serie.au)) : textes.serieAucune,
    },
    {
      titre: textes.record, ton: 'braise', valeur: ecriture.usd(record?.cout ?? null),
      note: record && textes.recordNote(ecriture.jour(record.jour), ecriture.reponses(record.appels)),
    },
    {
      titre: textes.resumes, ton: 'aurore',
      valeur: compactages === null
        ? textes.inconnu : textes.resumesValeur(ecriture.entier(compactages), ecriture.estPluriel(compactages)),
      note: sessions === null ? '' : textes.resumesNote(ecriture.entier(sessions), ecriture.estPluriel(sessions)),
    },
  ].map(carte);
}

export function dessinerSemaine({ bilan: { hebdo }, ecriture }) {
  const { textes } = ecriture, max = hebdo.appels[hebdo.pic];
  const lignes = hebdo.appels.map((appels, i) => {
    const barre = noeud('i');
    barre.style.width = `${(appels / max) * 100}%`;
    return noeud('li', i === hebdo.pic ? 'rc-pic' : '', noeud('span', 'rc-jour-nom', textes.jours[i]),
      noeud('span', 'rc-piste', barre), noeud('span', 'rc-nombre', ecriture.entier(appels)));
  });
  return [
    noeud('p', 'rc-note-section', textes.semaineNote(textes.jours[hebdo.pic])),
    noeud('ul', 'rc-semaine', ...lignes),
  ];
}
