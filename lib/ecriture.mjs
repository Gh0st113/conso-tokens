import { closeSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

// Le fichier temporaire est sur le même volume pour que le remplacement ne laisse jamais un JSON partiel.
export function ecrireAtomique(chemin, texte) {
  const temporaire = `${chemin}.${randomUUID()}.tmp`;
  const fd = openSync(temporaire, 'wx');
  try {
    try { writeFileSync(fd, texte); }
    finally { closeSync(fd); }
    renameSync(temporaire, chemin);
  } finally {
    rmSync(temporaire, { force: true });
  }
}

export async function avecVerrouAgregation(dossier, travail) {
  const chemin = join(dossier, 'aggregate.lock');
  let fd;
  try { fd = openSync(chemin, 'wx', 0o600); }
  catch (erreur) {
    if (erreur.code !== 'EEXIST') throw erreur;
    // Même un verrou abandonné n'est supprimé que par l'opérateur : le PID peut avoir été réutilisé.
    throw new Error(`agrégation déjà en cours ou interrompue : verrou ${chemin}. `
      + "Ne retirer ce verrou qu'après avoir vérifié qu'aucune agrégation n'est en cours.");
  }
  try {
    try { writeFileSync(fd, JSON.stringify({ pid: process.pid, debut: new Date().toISOString() })); }
    finally { closeSync(fd); }
    return await travail();
  } finally {
    rmSync(chemin, { force: true });
  }
}
