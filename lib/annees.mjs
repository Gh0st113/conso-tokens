// Ce que la rétrospective annuelle (page/recap.html, #192) ne peut pas déduire des autres tables, qui n'ont pas l'heure
// de chaque réponse : la plus longue activité de l'année et le nombre de résumés de conversation. Commun aux deux
// sources, chacune appelée à part. Pur : aucun accès disque, aucun nom de dossier.
import { MINUTE_MS, iso, jourParis } from './temps.mjs';

// Au-delà, deux réponses n'appartiennent plus à la même activité
export const PAUSE_MAX_MS = 15 * MINUTE_MS;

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

// reponses : { ts, sousAgent } ; compactages : ceux des conversations principales. Un sous-agent tourne tout seul : il
// ne prolonge pas une activité, mais son année a bien une ligne. Une activité à cheval sur le 1er janvier est coupée
// là.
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
