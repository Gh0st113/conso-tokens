// Passage du tableau de bord à la rétrospective et retour : l'adresse porte l'outil et l'année, la langue est gardée
// dans le navigateur (stockage.js). Adresses relatives : les mêmes sur le serveur local et en hébergement statique.
import { SOURCES } from './antigravity.js';

export const lienRetrospective = ({ annee, source }) => `recap.html?${new URLSearchParams({ year: annee, source })}`;
export const lienTableau = source => `index.html?${new URLSearchParams({ source })}`;

// Ce que demande l'adresse (« ?year=2026&source=antigravity ») ; une valeur inconnue est ignorée
export function lireDemande(recherche = '') {
  const parametres = new URLSearchParams(recherche);
  const annee = parametres.get('year'), source = parametres.get('source');
  return {
    annee: /^\d{4}$/.test(annee ?? '') ? annee : null,
    source: SOURCES.includes(source) ? source : null,
  };
}

// Une fois lue, la demande quitte l'adresse : sinon recharger la page annulerait un choix fait depuis
export function oublierDemande() {
  const { pathname, search, hash } = globalThis.location ?? {};
  if (search) globalThis.history?.replaceState(null, '', pathname + hash);
}

// Années où cette source a au moins une réponse
export const anneesActives = ({ modeles }) => (modeles?.status === 'ok'
  ? [...new Set(modeles.data.filter(r => r.appels > 0).map(r => r.jour.slice(0, 4)))].sort() : []);

// Année à ouvrir : la plus récente, sauf en janvier, où l'année écoulée dit plus qu'une année de quelques jours
export function anneeAOuvrir(annees, aujourdhui) {
  const ecoulee = String(Number(aujourdhui.slice(0, 4)) - 1);
  if (aujourdhui.slice(5, 7) === '01' && annees.includes(ecoulee)) return ecoulee;
  return [...annees].sort().at(-1) ?? null;
}
