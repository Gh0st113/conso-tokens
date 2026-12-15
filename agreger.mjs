// Agrège les compteurs de jetons des journaux Claude Code (~/.claude/projects/**/*.jsonl) dans donnees.json.
// Usage : node agreger.mjs [--output fichier.json] [--logs dossier]... [--quota-log quota-log.jsonl]
//   --output (ancien nom : --sortie) : défaut donnees.json dans le dossier des données (lib/config.mjs)
//   --logs (ancien nom : --journaux) : dossier « projects » de plus, au format Claude Code (ex. copie venue d'un autre
//     PC), répétable
//   --quota-log (ancien nom : --journal-quota) : journal du mod sonar ailleurs qu'à ~/.claude/sonar/quota-log.jsonl
//     (son option quotaLogPath)
// L'archive (archive-appels.json, dans le dossier des données) garde les compteurs de chaque réponse déjà vue : Claude
// Code efface les journaux non modifiés depuis cleanupPeriodDays jours (30 par défaut).
import { existsSync, realpathSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { avecVerrouAgregation, ecrireAtomique } from './lib/ecriture.mjs';
import { chargerTarifs } from './lib/tarifs.mjs';
import {
  racinesCowork, lister, lireArchive, ecrireArchive, lireJournaux, choisirFichierReleves, lireRelevesManuels,
  relevesDeLAppli, lireSonar,
} from './lib/lecture.mjs';
import { agreger } from './lib/agregats.mjs';

const OPTIONS = new Map([
  ['--output', 'sortie'], ['--sortie', 'sortie'],
  ['--logs', 'journaux'], ['--journaux', 'journaux'],
  ['--quota-log', 'journalQuota'], ['--journal-quota', 'journalQuota'],
]);

function lireOptions(argv) {
  const options = { journaux: [] }, formes = new Map();
  for (let i = 0; i < argv.length; i++) {
    const nom = argv[i], cle = OPTIONS.get(nom);
    if (!cle) throw new Error(`option inconnue « ${nom} »`);
    const valeur = argv[++i];
    if (!valeur || valeur.startsWith('-')) throw new Error(`${nom} attend une valeur`);
    const precedente = formes.get(cle);
    if (precedente && (cle !== 'journaux' || precedente !== nom))
      throw new Error(`${nom} et ${precedente} : une seule forme de l'option est acceptée`);
    formes.set(cle, nom);
    if (cle === 'journaux') {
      if (!statSync(valeur, { throwIfNoEntry: false })?.isDirectory())
        throw new Error(`${nom} : dossier introuvable : ${valeur}`);
      options.journaux.push(resolve(valeur));
    } else {
      options[cle] = valeur;
    }
  }
  return options;
}

async function agregerSousVerrou({ racine, cowork, sortie, journalQuota, enPlus, fichierArchive }, {
  DONNEES, BASE, MODE, TARIFS_ECRITS, TARIFS_LIVRES, REMISE_A_ZERO, RESETS, RESETS_PRECIS, CACHE, nomProjet,
}) {
  const fichierReleves = choisirFichierReleves(DONNEES);
  const { tarifs, paliers } = chargerTarifs([TARIFS_ECRITS, TARIFS_LIVRES]);
  const archive = lireArchive(fichierArchive);
  // Paquet npm, premier passage : l'archive d'un clone éventuel n'est pas reprise d'elle-même
  if (archive.nouvelle && MODE === 'paquet') {
    console.log(`Info : nouvelle archive des compteurs créée dans ${DONNEES}. Si vous aviez un clone de conso-tokens, `
      + `copiez son config.local.json dans ${BASE} et, si ses données étaient dans son dossier data/ ou donnees/ `
      + `(défaut) ou à un chemin relatif (dataDir), copiez aussi ce dossier de données dans ${DONNEES}, et son `
      + `tarifs.json s'il a été mis à jour, AVANT le prochain passage, pour garder son historique.`);
  }
  const dejaArchives = archive.appels.size;

  let cheminsIllisibles = 0;
  const signaler = (chemin, erreur) => {
    cheminsIllisibles++;
    console.error(`ATTENTION : ${basename(chemin)} illisible, ignoré (${erreur.code ?? erreur.name})`);
  };
  const fichiers = [
    ...(existsSync(racine) ? lister(racine, signaler) : []).map(f => ({ f, racine, cowork: false })),
    ...enPlus.flatMap(r => lister(r, signaler).map(f => ({ f, racine: r, cowork: false }))),
    ...cowork.flatMap(r => lister(r, signaler).map(f => ({ f, racine: r, cowork: true }))),
  ];
  const { lignes, illisibles } = await lireJournaux(fichiers, archive, nomProjet, signaler);
  ecrireArchive(fichierArchive, archive);

  const sonar = lireSonar(journalQuota);
  const releves = [...lireRelevesManuels(fichierReleves), ...relevesDeLAppli(archive.releves), ...sonar];
  const { sansTarif, ...calcul } = agreger({
    appels: archive.appels.values(), limites: archive.limites.values(), compactages: archive.compactages.values(),
    formes: archive.formes.values(), releves, tarifs, paliers,
    cycle: REMISE_A_ZERO, resets: RESETS, resetsPrecis: RESETS_PRECIS, cache: CACHE, nomProjet,
  });
  ecrireAtomique(sortie, JSON.stringify({
    genereLe: new Date().toISOString(), lignesUsage: lignes, illisibles, reponsesUniques: archive.appels.size,
    reset: { jour: REMISE_A_ZERO.jour, heureUTC: REMISE_A_ZERO.heureUTC, fuseau: 'UTC' }, tarifs, paliers,
    ...calcul,
  }, null, 1));

  console.log(`${archive.appels.size} réponses uniques (${lignes} lignes « usage », ${illisibles} illisibles), `
    + `${calcul.sessions.length} sessions, ${sonar.length} relevés sonar -> ${sortie}`);
  console.log(`archive : ${dejaArchives} réponses déjà connues, ${archive.appels.size - dejaArchives} nouvelles `
    + `-> ${fichierArchive}`);
  if (cheminsIllisibles) console.error(`ATTENTION : ${cheminsIllisibles} journal(aux) ou dossier(s) illisible(s)`);
  if (sansTarif.length) {
    console.log(`ATTENTION : modèle(s) sans tarif, comptés à 0 $ : ${sansTarif.join(', ')} `
      + '→ relancer node maj-tarifs.mjs, sinon les ajouter à INTEGRES (lib/tarifs.mjs)');
  }
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log('Usage : conso-tokens aggregate [--logs <dossier>]… [--output <fichier>] [--quota-log <fichier>]');
    return 0;
  }
  let options;
  try { options = lireOptions(argv); }
  catch (erreur) { console.error(`agrégation : ${erreur.message}`); return 2; }

  const racine = join(homedir(), '.claude', 'projects');
  const cowork = racinesCowork(homedir());
  const enPlus = [...new Set(options.journaux)].filter(r => r !== resolve(racine));
  if (!existsSync(racine) && !enPlus.length && !cowork.length) {
    console.error(`Aucun journal Claude Code dans ${racine} : lancer d'abord une session Claude Code, `
      + 'ou indiquer --logs <dossier>.');
    return 1;
  }
  try {
    // La configuration crée le dossier des données : ne l'importer qu'après avoir validé les arguments.
    const config = await import('./lib/config.mjs');
    const { DONNEES } = config;
    const sortie = resolve(options.sortie ?? join(DONNEES, 'donnees.json'));
    const journalQuota = options.journalQuota ?? join(homedir(), '.claude', 'sonar', 'quota-log.jsonl');
    const fichierArchive = join(DONNEES, 'archive-appels.json');
    const dansDonnees = realpathSync(dirname(sortie)) === realpathSync(DONNEES);
    if (dansDonnees && ['archive-appels.json', 'aggregate.lock'].includes(basename(sortie).toLowerCase()))
      throw new Error('--output ne peut pas viser le fichier de l’archive ou du verrou');
    if (statSync(sortie, { throwIfNoEntry: false })?.isDirectory())
      throw new Error(`--output doit désigner un fichier : ${sortie}`);
    await avecVerrouAgregation(DONNEES, () =>
      agregerSousVerrou({ racine, cowork, sortie, journalQuota, enPlus, fichierArchive }, config));
    return 0;
  } catch (erreur) {
    console.error(`agrégation : ${erreur.message}`);
    return 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
