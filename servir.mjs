// Démarre le serveur HTTP local du tableau de bord sur 127.0.0.1 (100 % hors ligne, bouton Actualiser intégré).
// Usage : node servir.mjs [--port <n>] [--no-open] [--update-timeout <s>]
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { DELAI_MAJ_DEFAUT } from './lib/reglages.mjs';
import { creerServeur, executerMajParDefaut, lireOptionsServeur, PORT_DEFAUT } from './lib/serveur.mjs';

const AIDE = `Usage : conso-tokens serve [--port <n>] [--no-open] [--update-timeout <s>]

  --port <n>            port TCP sur 127.0.0.1 (défaut : ${PORT_DEFAUT}, 0 = port libre choisi par le système)
  --no-open             n’ouvre pas le navigateur automatiquement (ancien nom : --sans-ouvrir)
  --update-timeout <s>  délai max par étape d’Actualiser (5–3600 s ; défaut : config ou ${DELAI_MAJ_DEFAUT} s)
  --help, -h            affiche cette aide`;

function ouvrirNavigateur(url) {
  let cmd;
  let args;
  if (process.platform === 'win32') { cmd = 'cmd.exe'; args = ['/c', 'start', '', url]; }
  else if (process.platform === 'darwin') { cmd = 'open'; args = [url]; }
  else { cmd = 'xdg-open'; args = [url]; }
  try {
    const fils = spawn(cmd, args, { detached: true, stdio: 'ignore' });
    fils.on('error', () => {});
    fils.unref();
  } catch {
    // Ouverture non bloquante : l'URL reste affichée dans la console
  }
}

async function main(argv) {
  let opts;
  try { opts = lireOptionsServeur(argv); }
  catch (e) {
    console.error(`conso-tokens serve : ${e.message}\n\n${AIDE}`);
    process.exit(2);
  }
  if (opts.aide) {
    console.log(AIDE);
    return;
  }

  const { DONNEES, DELAI_MAJ_S, ici } = await import('./lib/config.mjs');
  const delaiMs = (opts.delaiMajS ?? DELAI_MAJ_S) * 1000;
  const { demarrer, arreter } = creerServeur({
    dossierPage: join(ici, 'page'),
    dossierDonnees: DONNEES,
    executerMaj: optsMaj => executerMajParDefaut(ici, { delaiMs, ...optsMaj }),
    port: opts.port,
  });

  let info;
  try { info = await demarrer(); }
  catch (e) {
    if (e.code === 'EADDRINUSE') {
      console.error(`conso-tokens serve : le port ${opts.port} est déjà utilisé (essayer --port <autre>).`);
    } else {
      console.error(`conso-tokens serve : démarrage impossible (${e.message})`);
    }
    process.exit(1);
  }

  console.log(`Tableau de bord : ${info.url}`);
  console.log(`Données servies : ${join(DONNEES, 'export')}`);
  console.log('Arrêt           : Ctrl+C');
  if (!opts.sansOuvrir) ouvrirNavigateur(info.url);

  let enArret = false;
  const stopper = async () => {
    if (enArret) process.exit(130);
    enArret = true;
    await arreter();
    process.exit(0);
  };
  process.on('SIGINT', stopper);
  process.on('SIGTERM', stopper);
}

await main(process.argv.slice(2));
