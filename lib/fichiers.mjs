// Écriture atomique (fichier temporaire unique + renommage) et verrou exclusif du dossier de données.
import {
  mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

export const NOM_VERROU = '.agreger.lock';
// Garde-fou si un OS réattribue le PID d'un processus tué brutalement longtemps après
export const DUREE_MAX_VERROU_MS = 30 * 60 * 1000;
const ESSAIS_MAX_VERROU = 5;

let compteurTmp = 0;

// Écrit d'abord dans un fichier temporaire unique (PID + compteur) puis renomme : un lecteur concurrent ou une
// interruption en cours d'écriture ne laisse jamais un fichier tronqué.
export function ecrireAtomique(chemin, contenu) {
  const tmp = `${chemin}.${process.pid}.${compteurTmp++}.tmp`;
  try {
    writeFileSync(tmp, contenu);
    renameSync(tmp, chemin);
  } catch (e) {
    try {
      unlinkSync(tmp);
    } catch { /* nettoyage au mieux si le fichier temporaire n'a pas été créé */ }
    throw e;
  }
}

export function estProcessusVivant(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    // EPERM : le processus existe mais appartient à un autre utilisateur ; ESRCH : processus disparu
    return e.code === 'EPERM';
  }
}

function lireVerrou(cheminVerrou) {
  let brut = readFileSync(cheminVerrou, 'utf8');
  if (!brut.trim()) brut = readFileSync(cheminVerrou, 'utf8');
  try {
    return JSON.parse(brut);
  } catch {
    return null;
  }
}

function erreurVerrouOccupe(dossier, etat) {
  const detail = etat?.creeLe
    ? `PID ${etat.pid}, démarrée le ${etat.creeLe}`
    : `PID ${etat?.pid ?? 'inconnu'}`;
  const err = new Error(`une agrégation est déjà en cours dans ${dossier} (${detail}) : réessayer dans un instant`);
  err.code = 'EVERROU';
  return err;
}

// Pose un verrou exclusif (`wx`) dans dossier ; récupère un verrou périmé (PID mort, expiré ou corrompu) par renommage
// atomique avant suppression pour éviter qu'un second concurrent n'efface le verrou tout juste posé par le premier.
export function acquerirVerrou(dossier, { ageMaxMs = DUREE_MAX_VERROU_MS } = {}) {
  mkdirSync(dossier, { recursive: true });
  const cheminVerrou = join(dossier, NOM_VERROU);
  const jeton = `${process.pid}-${Date.now()}-${compteurTmp++}`;
  const contenu = JSON.stringify({ pid: process.pid, creeLe: new Date().toISOString(), jeton });

  for (let essai = 0; essai < ESSAIS_MAX_VERROU; essai++) {
    try {
      writeFileSync(cheminVerrou, contenu, { flag: 'wx' });
      let libere = false;
      return () => {
        if (libere) return;
        libere = true;
        try {
          const actuel = JSON.parse(readFileSync(cheminVerrou, 'utf8'));
          if (actuel?.jeton !== jeton) return;
        } catch {
          return;
        }
        try {
          unlinkSync(cheminVerrou);
        } catch { /* verrou déjà supprimé */ }
      };
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }

    let etat;
    try {
      etat = lireVerrou(cheminVerrou);
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }

    const pidValide = Number.isInteger(etat?.pid) && etat.pid > 0;
    const horodatage = Date.parse(etat?.creeLe);
    const expire = Number.isFinite(horodatage) && (Date.now() - horodatage) > ageMaxMs;
    if (pidValide && estProcessusVivant(etat.pid) && !expire) {
      throw erreurVerrouOccupe(dossier, etat);
    }

    const perime = `${cheminVerrou}.${process.pid}.${compteurTmp++}.perime`;
    try {
      renameSync(cheminVerrou, perime);
    } catch (e) {
      if (e.code === 'ENOENT') continue;
      throw e;
    }
    try {
      unlinkSync(perime);
    } catch { /* nettoyage au mieux du verrou périmé */ }
  }

  throw erreurVerrouOccupe(dossier, null);
}

export async function avecVerrou(dossier, fn, options) {
  const liberer = acquerirVerrou(dossier, options);
  try {
    return await fn();
  } finally {
    liberer();
  }
}
