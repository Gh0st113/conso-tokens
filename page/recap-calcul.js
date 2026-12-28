// Rétrospective (#192) : tables d'une source → bilan d'une année. Aucun affichage, aucun texte, aucune couleur : les
// dessins reçoivent ce bilan et ne recalculent rien. Une source à la fois, jamais les deux additionnées.
// null veut dire « inconnu », jamais 0. Module sans DOM, testable directement sous Node.
import { ajouterJoursISO, fuseauDonnees, jourParisMoment, sessionsDansPeriode } from './donnees.js';
import { ajouterConnu } from './graphiques-calcul.js';

const MODELES_NOMMES = 3;
// Quart de nuit : de 0 h à 6 h
export const FIN_NUIT = 6;
// État d'un jour ou d'un mois ; inconnu : hors des relevés, ou trou déclaré dans les journaux
export const ACTIF = 'actif', REPOS = 'repos', INCONNU = 'inconnu';

const lignesDe = table => (table?.status === 'ok' ? table.data : []);
const deLAnnee = (lignes, annee) => lignes.filter(r => r.jour.startsWith(`${annee}-`));
const indexJour = jour => (new Date(`${jour}T12:00:00Z`).getUTCDay() + 6) % 7; // 0 : lundi

// Années où cette source a au moins une réponse
export const anneesActives = tables => (
  [...new Set(lignesDe(tables.modeles).filter(r => r.appels > 0).map(r => r.jour.slice(0, 4)))].sort()
);

const vide = () => ({ appels: 0, cout: null, jetons: null, lectureCache: null });
function ajouter(somme, ligne) {
  somme.appels += ligne.appels;
  for (const champ of ['cout', 'jetons', 'lectureCache']) somme[champ] = ajouterConnu(somme[champ], ligne[champ]);
}

// Sommes par clé, dans l'ordre d'arrivée
function regrouper(lignes, cleDe) {
  const groupes = new Map();
  for (const ligne of lignes) {
    const cle = cleDe(ligne);
    if (!groupes.has(cle)) groupes.set(cle, vide());
    ajouter(groupes.get(cle), ligne);
  }
  return groupes;
}

// Du plus cher au moins cher ; coût inconnu en dernier, départagé par les réponses
const parCout = ([, a], [, b]) => (b.cout ?? -1) - (a.cout ?? -1) || b.appels - a.appels;

// Indice du plus grand nombre, le premier à égalité ; null si tout vaut 0
function indiceMax(nombres) {
  const max = Math.max(...nombres);
  return max > 0 ? nombres.indexOf(max) : null;
}

// Les modèles les plus chers de l'année, dans l'ordre où ils sont apparus
function modelesPrincipaux(lignes) {
  const nommes = [...regrouper(lignes, r => r.modele)].sort(parCout).slice(0, MODELES_NOMMES);
  return nommes.map(([modele, somme]) => ({
    modele, cout: somme.cout, depuis: lignes.filter(r => r.modele === modele).map(r => r.jour).sort()[0],
  })).sort((a, b) => a.depuis.localeCompare(b.depuis));
}

// Première et dernière date observées, tous relevés confondus. La lecture des journaux compte : les jours sans réponse
// qui la précèdent sont du repos, pas de l'inconnu.
function observation(tables) {
  const jours = lignesDe(tables.modeles).map(r => r.jour).sort();
  const lecture = jourParisMoment(lignesDe(tables.reglages)[0]?.genereLe, fuseauDonnees(tables));
  return { du: jours[0], au: [jours.at(-1), lecture].sort().at(-1) };
}

function calendrier(tables, lignes, annee) {
  const { du, au } = observation(tables);
  const trous = new Set(lignesDe(tables.jours).filter(r => r.manque).map(r => r.jour));
  const parJour = Map.groupBy(lignes, r => r.jour);
  const jours = [];
  for (let jour = `${annee}-01-01`; jour <= `${annee}-12-31`; jour = ajouterJoursISO(jour, 1)) {
    const modeles = [...regrouper(parJour.get(jour) ?? [], r => r.modele)].sort(parCout);
    if (modeles.length) {
      const somme = vide();
      for (const [, v] of modeles) ajouter(somme, v);
      jours.push({ jour, etat: ACTIF, appels: somme.appels, cout: somme.cout, modele: modeles[0][0] });
    } else {
      const connu = jour >= du && jour <= au && !trous.has(jour);
      const valeur = connu ? 0 : null;
      jours.push({ jour, etat: connu ? REPOS : INCONNU, appels: valeur, cout: valeur, modele: null });
    }
  }
  return jours;
}

// Plus longue suite de jours actifs ; la première à égalité
function plusLongueSerie(jours) {
  let record = null, courante = null;
  for (const { jour, etat } of jours) {
    if (etat !== ACTIF) { courante = null; continue; }
    courante = { nombre: (courante?.nombre ?? 0) + 1, du: courante?.du ?? jour, au: jour };
    if (courante.nombre > (record?.nombre ?? 0)) record = courante;
  }
  return record;
}

// Une ligne par mois : son état, son total et les parts des modèles nommés, le reste réuni sous modele: null
function spectre(jours, lignes, noms) {
  const parMois = Map.groupBy(lignes, r => r.jour.slice(0, 7));
  return [...Map.groupBy(jours, j => j.jour.slice(0, 7))].map(([mois, sesJours]) => {
    const duMois = parMois.get(mois) ?? [];
    if (!duMois.length) {
      const etat = sesJours.every(j => j.etat === INCONNU) ? INCONNU : REPOS;
      return { mois, etat, cout: etat === REPOS ? 0 : null, parts: [] };
    }
    const total = vide();
    duMois.forEach(r => ajouter(total, r));
    const sommes = regrouper(duMois, r => (noms.includes(r.modele) ? r.modele : null));
    const parts = [...noms, null].filter(m => sommes.get(m)?.cout > 0)
      .map(m => ({ modele: m, cout: sommes.get(m).cout }));
    return { mois, etat: ACTIF, cout: total.cout, parts };
  });
}

// Réponses par heure d'horloge ; null si l'export n'a pas cette table
function rythmeHoraire(tables, annee) {
  if (tables.heures?.status !== 'ok') return null;
  const heures = Array(24).fill(0);
  for (const r of deLAnnee(tables.heures.data, annee)) heures[r.heure] += r.appels;
  const total = heures.reduce((s, n) => s + n, 0);
  if (!total) return null;
  return { heures, pic: indiceMax(heures), nuit: heures.slice(0, FIN_NUIT).reduce((s, n) => s + n, 0) / total };
}

function rythmeHebdo(jours) {
  const appels = Array(7).fill(0);
  for (const j of jours) appels[indexJour(j.jour)] += j.appels ?? 0;
  return { appels, pic: indiceMax(appels) };
}

function plusLongueActivite(ligne) {
  if (!ligne?.activiteDebut) return null;
  const debut = Date.parse(ligne.activiteDebut), fin = Date.parse(ligne.activiteFin);
  return { debut, fin, duree: fin - debut };
}

// tables : sortie de vueClaude ou de vueAntigravity. null si la source n'a aucune réponse cette année-là.
export function calculerBilan(tables, annee) {
  const lignes = deLAnnee(lignesDe(tables.modeles), annee).filter(r => r.appels > 0);
  if (!lignes.length) return null;
  const jours = calendrier(tables, lignes, annee);
  const observes = jours.filter(j => j.etat !== INCONNU), actifs = jours.filter(j => j.etat === ACTIF);
  const total = vide();
  lignes.forEach(r => ajouter(total, r));
  const modeles = modelesPrincipaux(lignes);
  const propre = lignesDe(tables.annees).find(r => r.annee === annee);
  return {
    annee, du: observes[0].jour, au: observes.at(-1).jour, fuseau: fuseauDonnees(tables),
    total, sansPrix: lignes.reduce((n, r) => n + (r.appelsSansTarif ?? 0), 0),
    joursActifs: actifs.length, joursObserves: observes.length,
    sessions: tables.sessions?.status === 'ok' ? sessionsDansPeriode(tables.sessions.data, annee).length : null,
    modeles, autres: new Set(lignes.map(r => r.modele)).size > modeles.length, jours,
    serie: plusLongueSerie(jours),
    record: actifs.filter(j => j.cout !== null).reduce((max, j) => (max && max.cout >= j.cout ? max : j), null),
    activite: plusLongueActivite(propre), compactages: propre?.compactages ?? null,
    horaire: rythmeHoraire(tables, annee), hebdo: rythmeHebdo(jours),
    mois: spectre(jours, lignes, modeles.map(m => m.modele)),
  };
}
