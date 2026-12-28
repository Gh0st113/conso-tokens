// Choix gardés dans ce navigateur (localStorage), communs au tableau de bord et à la rétrospective. Sans stockage
// (navigation privée stricte, test sous Node), la page marche avec ses valeurs par défaut.
import { LANGUES, LANGUE_PAR_DEFAUT } from './dico.js';

export function lireStockage(cle) {
  if (typeof document === 'undefined') return null;
  try { return localStorage.getItem(cle); } catch { return null; }
}

export function ecrireStockage(cle, valeur) {
  if (typeof document === 'undefined') return;
  try { localStorage.setItem(cle, valeur); } catch {}
}

export function effacerStockage(cle) {
  if (typeof document === 'undefined') return;
  try { localStorage.removeItem(cle); } catch {}
}

// Un choix enregistré l’emporte sur la langue du navigateur ; une valeur inconnue (ancienne version, langue
// retirée) est ignorée plutôt que de casser la page.
export function langueChoisie() {
  const duNavigateur = (globalThis.navigator?.language || '').toLowerCase().split('-')[0];
  return [lireStockage('cc-langue'), duNavigateur].find(code => code && Object.hasOwn(LANGUES, code))
    ?? LANGUE_PAR_DEFAUT;
}
