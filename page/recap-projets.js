// Projets de la rétrospective : une barre par dossier de travail, longue comme son coût et découpée par modèle, avec
// les mêmes teintes que le spectre des mois. En HTML et non en SVG : un nom long s'y coupe proprement.
import { animerALArrivee, pastille, teinte } from './recap-svg.js';
import { noeud } from './vue-outils.js';

function barre({ cout, parts }, nom, max, ecriture) {
  const el = noeud('span', 'rc-projet-barre', ...parts.map(part => {
    const morceau = noeud('i');
    morceau.style.width = `${part.cout / cout * 100}%`;
    morceau.style.setProperty('--rc-teinte', teinte(part.modele));
    morceau.setAttribute('data-info',
      ecriture.textes.partInfo(nom, ecriture.modele(part.modele), ecriture.usd(part.cout)));
    return morceau;
  }));
  el.style.width = `${cout / max * 100}%`;
  return el;
}

export function dessinerProjets({ bilan: { projets }, ecriture }) {
  const { textes } = ecriture;
  if (!projets) return [noeud('p', 'rc-absent', textes.projetsInconnus)];
  const max = Math.max(...projets.map(p => p.cout ?? 0));
  const lignes = projets.map((projet, rang) => {
    const nom = projet.projet === null
      ? textes.autresProjets(ecriture.entier(projet.nombre)) : ecriture.projet(projet.projet);
    const etiquette = noeud('span', 'rc-projet-nom', nom);
    etiquette.setAttribute('data-info',
      textes.projetInfo(nom, ecriture.usd(projet.cout), ecriture.reponses(projet.appels)));
    // Sans coût connu, ou à 0 $ : aucune barre, le montant le dit
    const piste = noeud('span', 'rc-projet-piste', ...(projet.cout ? [barre(projet, nom, max, ecriture)] : []));
    const ligne = noeud('li', projet.projet === null ? 'rc-projet-autres' : '', etiquette, piste,
      noeud('span', 'rc-nombre', ecriture.usd(projet.cout)));
    ligne.style.setProperty('--rc-rang', rang);
    return ligne;
  });
  const liste = noeud('ul', 'rc-projets', ...lignes);
  animerALArrivee(liste);
  const modeles = [...new Set(projets.flatMap(p => p.parts.map(part => part.modele)))];
  const legende = modeles.map(modele => noeud('span', 'rc-puce', pastille(modele), ecriture.modele(modele)));
  return [liste, noeud('div', 'rc-pied-carte', noeud('div', 'rc-puces', ...legende))];
}
