// Rétrospective (#192) : tables d'une source → bilan d'une année. Aucun affichage, aucun texte, aucune couleur : les
// dessins reçoivent ce bilan et ne recalculent rien. Une source à la fois, jamais les deux additionnées.
// null veut dire « inconnu », jamais 0. Module sans DOM, testable directement sous Node.
import {
  ajouterJoursISO, dansPeriode, fuseauDonnees, jourParisMoment, rangSemaine, sessionsDansPeriode,
} from './donnees.js';
import { sommer, sommerCout } from './graphiques-calcul.js';
import { MODELE_INCONNU } from './modeles.js';

const MODELES_NOMMES = 3, PROJETS_NOMMES = 5;
const TOTAUX = ['appels', 'cout', 'jetons', 'lectureCache'];
// Quart de nuit : de 0 h à 6 h
export const FIN_NUIT = 6;
// État d'un jour ou d'un mois ; inconnu : hors des relevés, ou trou déclaré dans les journaux
export const ACTIF = 'actif', REPOS = 'repos', INCONNU = 'inconnu';

const lignesDe = table => (table?.status === 'ok' ? table.data : []);

// Du plus cher au moins cher ; coût inconnu en dernier, départagé par les réponses
const totauxPar = (champ, lignes) => [...Map.groupBy(lignes, r => r[champ])]
  .map(([cle, siennes]) => ({
    [champ]: cle, cout: sommerCout(siennes), appels: sommer(siennes, 'appels'), lignes: siennes,
  }))
  .sort((a, b) => (b.cout ?? -1) - (a.cout ?? -1) || b.appels - a.appels);

// Indice du plus grand nombre, le premier à égalité ; null si tout vaut 0
function indiceMax(nombres) {
  const max = Math.max(...nombres);
  return max > 0 ? nombres.indexOf(max) : null;
}

// Les modèles les plus chers de l'année, dans l'ordre où ils sont apparus
function modelesPrincipaux(lignes) {
  return totauxPar('modele', lignes).slice(0, MODELES_NOMMES).map(({ modele, cout, lignes: siennes }) => ({
    modele, cout, depuis: siennes.map(r => r.jour).sort()[0],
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
    const duJour = parJour.get(jour);
    if (duJour) {
      const { modele } = totauxPar('modele', duJour)[0];
      jours.push({ jour, etat: ACTIF, appels: sommer(duJour, 'appels'), cout: sommerCout(duJour), modele });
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

// Coût de chaque modèle nommé, le reste réuni sous modele: null ; ni 0 ni coût inconnu, qui n'ont rien à montrer
function partsParModele(lignes, noms) {
  const groupes = Map.groupBy(lignes, r => (noms.includes(r.modele) ? r.modele : null));
  return [...noms, null].map(modele => ({ modele, cout: sommer(groupes.get(modele) ?? [], 'cout') }))
    .filter(part => part.cout > 0);
}

// Une ligne par mois : son état, son total et ses parts par modèle. Sans réponse, un seul jour inconnu suffit à rendre
// le mois inconnu : 0 $ serait une affirmation fausse.
function spectre(jours, lignes, noms) {
  const parMois = Map.groupBy(lignes, r => r.jour.slice(0, 7));
  return [...Map.groupBy(jours, j => j.jour.slice(0, 7))].map(([mois, sesJours]) => {
    const duMois = parMois.get(mois) ?? [];
    if (!duMois.length) {
      const etat = sesJours.some(j => j.etat === INCONNU) ? INCONNU : REPOS;
      return { mois, etat, cout: etat === REPOS ? 0 : null, parts: [] };
    }
    return { mois, etat: ACTIF, cout: sommerCout(duMois), parts: partsParModele(duMois, noms) };
  });
}

// Les projets les plus chers, puis tous les autres réunis sous projet: null ; null si l'export n'a pas ces données
function projetsPrincipaux(projetsModeles, annee, noms) {
  // null désigne déjà « les autres modèles »
  const lignes = (projetsModeles ?? []).filter(r => r.annee === annee && r.appels > 0)
    .map(r => ({ ...r, modele: r.modele ?? MODELE_INCONNU }));
  if (!lignes.length) return null;
  const classes = totauxPar('projet', lignes);
  // Un seul projet de trop : le nommer prend la même place que « autres »
  const nombre = classes.length === PROJETS_NOMMES + 1 ? classes.length : PROJETS_NOMMES;
  const reste = classes.slice(nombre), groupes = classes.slice(0, nombre).map(p => ({ ...p, nombre: 1 }));
  if (reste.length) {
    const [autres] = totauxPar('projet', reste.flatMap(p => p.lignes).map(r => ({ ...r, projet: null })));
    groupes.push({ ...autres, nombre: reste.length });
  }
  return groupes.map(({ lignes: siennes, ...groupe }) => ({ ...groupe, parts: partsParModele(siennes, noms) }));
}

// Réponses par heure d'horloge ; null si l'export n'a pas cette table
function rythmeHoraire(tables, annee) {
  if (tables.heures?.status !== 'ok') return null;
  const heures = Array(24).fill(0);
  for (const r of dansPeriode(tables.heures.data, annee)) heures[r.heure] += r.appels;
  const total = heures.reduce((s, n) => s + n, 0);
  if (!total) return null;
  return { heures, pic: indiceMax(heures), nuit: heures.slice(0, FIN_NUIT).reduce((s, n) => s + n, 0) / total };
}

// Réponses par jour de la semaine ; null pour un jour de la semaine jamais observé
function rythmeHebdo(jours) {
  const parRang = Map.groupBy(jours, j => rangSemaine(j.jour));
  const appels = Array.from({ length: 7 }, (_, rang) => sommer(parRang.get(rang), 'appels'));
  return { appels, pic: indiceMax(appels) };
}

function lireActivite(ligne) {
  if (!ligne?.activiteDebut) return null;
  const debut = Date.parse(ligne.activiteDebut), fin = Date.parse(ligne.activiteFin);
  return { debut, fin, duree: fin - debut };
}

// tables : sortie de vueClaude ou de vueAntigravity, plus « recap », l'entrée de cette source dans _recap.json. null si
// la source n'a aucune réponse cette année-là.
export function calculerBilan(tables, annee) {
  const lignes = dansPeriode(lignesDe(tables.modeles), annee).filter(r => r.appels > 0);
  if (!lignes.length) return null;
  const jours = calendrier(tables, lignes, annee);
  const observes = jours.filter(j => j.etat !== INCONNU), actifs = jours.filter(j => j.etat === ACTIF);
  const total = Object.fromEntries(TOTAUX.map(champ => [champ, sommer(lignes, champ)]));
  const modeles = modelesPrincipaux(lignes), noms = modeles.map(m => m.modele);
  const { annees = [], projetsModeles } = tables.recap ?? {}, propre = annees.find(r => r.annee === annee);
  return {
    annee, du: observes[0].jour, au: observes.at(-1).jour, fuseau: fuseauDonnees(tables),
    total, partRelue: total.lectureCache === null || !total.jetons ? null : total.lectureCache / total.jetons,
    sansPrix: sommer(lignes, 'appelsSansTarif'), incompletes: sommer(lignes, 'appelsIncomplets'),
    joursActifs: actifs.length, joursObserves: observes.length,
    sessions: tables.sessions?.status === 'ok' ? sessionsDansPeriode(tables.sessions.data, annee).length : null,
    modeles, autres: new Set(lignes.map(r => r.modele)).size > modeles.length, jours,
    serie: plusLongueSerie(jours),
    record: actifs.filter(j => j.cout > 0).reduce((max, j) => (max && max.cout >= j.cout ? max : j), null),
    activite: lireActivite(propre), compactages: propre?.compactages ?? null,
    horaire: rythmeHoraire(tables, annee), hebdo: rythmeHebdo(jours),
    mois: spectre(jours, lignes, noms), projets: projetsPrincipaux(projetsModeles, annee, noms),
  };
}
