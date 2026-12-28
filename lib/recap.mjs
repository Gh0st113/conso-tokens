// Tout ce que la rétrospective annuelle (page/recap.html, #192) ajoute aux données : calcul, tables et contrôles, pour
// chaque source à part. Le reste du projet ne dépend jamais de ce module : sans lui, ou sans le champ « recap » de
// donnees.json, l'export et le tableau de bord sont les mêmes. Pur : aucun accès disque.
import { MINUTE_MS, iso, jourParis } from './temps.mjs';

// Au-delà, deux réponses n'appartiennent plus à la même activité
export const PAUSE_MAX_MS = 15 * MINUTE_MS;

// Fichier du dossier export/, hors du manifeste _tables.json : le tableau de bord ne le charge pas
export const FICHIER_RECAP = '_recap.json';

// Plus longue suite d'instants (ms) sans pause de plus de PAUSE_MAX_MS ; null si aucune ne dure (réponses isolées)
function plusLongueActivite(instants) {
  const tries = [...instants].sort((a, b) => a - b);
  let record = null, debut = tries[0];
  tries.forEach((fin, i) => {
    if (i > 0 && fin - tries[i - 1] > PAUSE_MAX_MS) debut = fin;
    if (fin - debut > (record ? record.fin - record.debut : 0)) record = { debut, fin };
  });
  return record;
}

// Plus longue activité et nombre de résumés de conversation de chaque année : les autres tables n'ont pas l'heure de
// chaque réponse. Un sous-agent tourne tout seul : il ne prolonge pas une activité, mais son année a bien une ligne.
// Une activité à cheval sur le 1er janvier est coupée là.
export function resumerAnnees({ reponses, compactages = [], fuseau = 'Europe/Paris' }) {
  const annees = new Map();
  const anneeDe = ts => {
    const annee = jourParis(ts, fuseau).slice(0, 4);
    if (!annees.has(annee)) annees.set(annee, { instants: [], compactages: 0 });
    return annees.get(annee);
  };
  for (const { ts, sousAgent } of reponses) {
    const annee = anneeDe(ts);
    if (!sousAgent) annee.instants.push(Date.parse(ts));
  }
  for (const { ts } of compactages) anneeDe(ts).compactages++;
  return [...annees].sort(([a], [b]) => Number(a) - Number(b)).map(([annee, v]) => {
    const activite = plusLongueActivite(v.instants);
    return {
      annee, activiteDebut: activite && iso(activite.debut), activiteFin: activite && iso(activite.fin),
      compactages: v.compactages,
    };
  });
}

// Champ « recap » des données d'une source. reponses : déjà chiffrées, { ts, sousAgent, projet, modele, … } ;
// compactages : ceux des conversations principales ; cumuler(groupes, identite, reponse) : l'addition de cette source,
// pour ne pas en écrire une seconde ici.
export function agregerRecap({ reponses, compactages, fuseau, cumuler }) {
  const projetsModeles = new Map(); // coût de chaque dossier par modèle : la table « projets » ne connaît pas le modèle
  for (const r of reponses) {
    const annee = jourParis(r.ts, fuseau).slice(0, 4);
    cumuler(projetsModeles, { annee, projet: r.projet, modele: r.modele }, r);
  }
  return { annees: resumerAnnees({ reponses, compactages, fuseau }), projetsModeles: [...projetsModeles.values()] };
}

// Au millionième de dollar, comme les tables par modèle. Un modèle sans tarif a un coût inconnu (null), pas gratuit.
const r6 = n => (n === null ? null : Math.round(n * 1e6) / 1e6);
function lignesProjets({ projetsModeles }, sansTarif, jetonsDe) {
  return projetsModeles.map(v => {
    const sansPrix = sansTarif.includes(v.modele);
    return {
      annee: v.annee, projet: v.projet, modele: v.modele, cout: sansPrix ? null : r6(v.cout), appels: v.appels,
      jetons: jetonsDe(v), appelsSansTarif: v.appelsSansTarif ?? (sansPrix ? v.appels : 0),
      appelsIncomplets: v.appelsIncomplets ?? 0,
    };
  });
}

// Une ligne par année qui a des réponses, et une activité rangée dans son année
function anomaliesAnnees(annees, modeles, fuseau) {
  const anomalies = [], presentes = new Set(annees.map(r => r.annee));
  if (presentes.size !== annees.length) anomalies.push('une année y est deux fois');
  for (const annee of new Set(modeles.filter(r => r.appels > 0).map(r => r.jour.slice(0, 4)))) {
    if (!presentes.has(annee)) anomalies.push(`aucune ligne pour ${annee}`);
  }
  for (const { annee, activiteDebut, activiteFin } of annees) {
    if (activiteDebut === null && activiteFin === null) continue;
    const dansAnnee = [activiteDebut, activiteFin].every(t => Boolean(t) && jourParis(t, fuseau).startsWith(annee));
    if (!dansAnnee || !(Date.parse(activiteFin) > Date.parse(activiteDebut))) {
      anomalies.push(`${annee}, activité de ${activiteDebut} à ${activiteFin}`);
    }
  }
  return anomalies;
}

// Chaque année, un dossier et un modèle ont les mêmes chiffres que dans les tables par jour. Le coût se compare par
// modèle seulement : « projets » l'arrondit au centime. Ni nom de dossier ni ligne citée : le rapport peut être collé
// dans une issue publique.
function anomaliesProjets(lignes, { projets, modeles }) {
  const cleDe = (r, champ) => JSON.stringify([r.annee ?? r.jour.slice(0, 4), r[champ]]);
  const identites = new Set(lignes.map(r => JSON.stringify([r.annee, r.projet, r.modele])));
  const anomalies = identites.size === lignes.length ? [] : ['un même dossier, modèle et année y est deux fois'];
  const croiser = (champ, parJour, mesures) => {
    const lus = Map.groupBy(lignes, r => cleDe(r, champ)), attendus = Map.groupBy(parJour, r => cleDe(r, champ));
    const cles = [...new Set([...lus.keys(), ...attendus.keys()])];
    for (const mesure of mesures) {
      const total = groupe => (groupe ?? []).reduce((somme, r) => somme + (r[mesure] ?? 0), 0);
      const faux = cles.filter(cle => {
        const a = lus.get(cle), b = attendus.get(cle);
        const marge = mesure === 'cout' ? ((a?.length ?? 0) + (b?.length ?? 0)) * 1e-6 : 0;
        return !(Math.abs(total(a) - total(b)) <= marge);
      });
      if (faux.length) anomalies.push(`${faux.length} ${champ}(s) sans les mêmes ${mesure} que par jour`);
    }
  };
  croiser('projet', projets, ['appels', 'jetons']);
  croiser('modele', modeles, ['appels', 'jetons', 'cout']);
  return anomalies;
}

// Contenu de FICHIER_RECAP, une entrée par source, et ses anomalies. sources : { id, donnees, projets, modeles }, les
// deux dernières étant les tables par jour déjà exportées. Une source sans champ « recap » (données d'une version
// précédente) est absente du résultat : la page affiche « inconnu », rien d'autre ne change.
export function construireRecap(sources, { jetonsDe, fuseau }) {
  const contenu = {}, anomalies = [];
  for (const { id, donnees, projets, modeles } of sources) {
    if (!donnees.recap) continue;
    const { annees } = donnees.recap, lignes = lignesProjets(donnees.recap, donnees.sansTarif ?? [], jetonsDe);
    contenu[id] = { annees, projetsModeles: lignes };
    const trouvees = [...anomaliesAnnees(annees, modeles, fuseau), ...anomaliesProjets(lignes, { projets, modeles })];
    anomalies.push(...trouvees.map(texte => `rétrospective, ${id} : ${texte}`));
  }
  return { contenu, anomalies };
}
