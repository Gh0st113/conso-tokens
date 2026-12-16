// Point d’entrée des graphiques et tableaux (ré-exporte les sous-modules spécialisés par rôle).
export {
  MAX_DOSSIER_SESSION,
  couleurSerie,
  nomSerie,
  seriesSemaines,
  filtrerSeriesActives,
  couleurModele,
  horsPC,
  tronquerTexte,
  libelleFois,
  causesPertes,
  forfaitLigne,
  suitesEtPontsPlafond,
  domaineYNuage,
  grouperNuageParJour,
  calculerSommeReconstructions,
  formaterPartReconstructions,
  estSansTarif,
  modelesSansTarif,
  serieEstSansTarif,
  construireAnonymatDossiers,
  filtrerSessions,
  formaterCompteSessions,
  cellulesSession,
  neutraliserFormuleCsv,
  celluleCsv,
  encoderCsv,
  construireCsvPlafond,
  construireCsvPlafondFable,
  construireCsvSessions,
} from './graphiques-calcul.js';
export { dessinerLegendeSemaines, dessinerSemaines, dessinerJours } from './graphiques-tendances.js';
export {
  dessinerTypes, dessinerContexte, dessinerProjets, dessinerModeles, dessinerReconstructions,
} from './graphiques-repartition.js';
export { dessinerPlafond, dessinerPlafondFable, dessinerPentes, dessinerPlafond5h } from './graphiques-plafonds.js';
export { dessinerTablePlafond, dessinerTablePlafondFable, dessinerTableSessions } from './tableaux.js';
