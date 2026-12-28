// Cartes de la rétrospective : chiffres d'ouverture, records, rythme de la semaine. HTML seul, aucun calcul de total.
import { noeud } from './vue-outils.js';

// Le symbole n'est qu'un ornement : le titre dit déjà tout
function ornement(signe) {
  const el = noeud('span', 'rc-symbole', signe);
  el.setAttribute('aria-hidden', 'true');
  return el;
}
const carte = ({ titre, valeur, note, symbole, ton = 'neutre' }) => noeud('div', `rc-carte-chiffre rc-ton-${ton}`,
  ...(symbole ? [ornement(symbole)] : []), noeud('h3', '', titre),
  noeud('p', 'rc-valeur', valeur), noeud('p', 'rc-note-carte', note ?? ''));

export function dessinerChiffres({ bilan, ecriture }) {
  const { total } = bilan, { textes } = ecriture;
  return [
    { titre: textes.reponses, valeur: ecriture.entier(total.appels), ton: 'ciel' },
    {
      titre: textes.joursActifs, ton: 'lune', valeur: ecriture.entier(bilan.joursActifs),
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
      titre: textes.activite, symbole: '◉', ton: 'ciel', valeur: ecriture.duree(activite?.duree ?? null),
      note: activite && textes.activiteNote(
        ecriture.jourInstant(activite.debut), ecriture.horaire(activite.debut), ecriture.horaire(activite.fin),
      ),
    },
    {
      titre: textes.serie, symbole: '✦', ton: 'lune',
      valeur: textes.serieValeur(ecriture.entier(serie.nombre), ecriture.estPluriel(serie.nombre)),
      note: serie.nombre > 1
        ? textes.serieNote(ecriture.jour(serie.du), ecriture.jour(serie.au)) : textes.serieAucune,
    },
    {
      titre: textes.record, symbole: '✺', ton: 'braise', valeur: ecriture.usd(record?.cout ?? null),
      note: record && textes.recordNote(ecriture.jour(record.jour), ecriture.reponses(record.appels)),
    },
    {
      titre: textes.resumes, symbole: '≡', ton: 'aurore', valeur: ecriture.resumes(compactages),
      note: sessions === null ? '' : textes.resumesNote(ecriture.entier(sessions), ecriture.estPluriel(sessions)),
    },
  ].map(carte);
}

// Remplit les barres au moment où la carte arrive à l'écran. Avant, et sans cette API, elles sont déjà pleines : aucune
// proportion ne dépend de l'animation.
function animerALArrivee(liste) {
  if (!globalThis.IntersectionObserver) return;
  const veille = new IntersectionObserver(([entree]) => {
    if (!entree.isIntersecting) return;
    liste.classList.add('rc-arrivee');
    veille.disconnect();
  });
  veille.observe(liste);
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
