// Rétrospective annuelle (#192) : page à part, ouverte depuis le tableau de bord. Ce module tient l'état et assemble ;
// le calcul est dans recap-calcul.js, chaque dessin dans son module. Rien ici ne dépend de l'état du tableau de bord
// (contexte.js, app.js) : les deux pages ne partagent que des modules sans état.
import {
  NOMS_SOURCES, lireOutils, outilsAffiches, sourceLisible, sourcesPresentes, vueAntigravity,
} from './antigravity.js';
import { vueClaude } from './claude.js';
import { LANGUES } from './dico.js';
import { chargerLot, fuseauDonnees, jourParisMoment } from './donnees.js';
import { nommerDossier, numeroterDossiers } from './dossiers.js';
import { libelles } from './libelles.js';
import { noterModelesConnus } from './modeles.js';
import { anneeAOuvrir, anneesActives, lienRetrospective, lienTableau, lireDemande } from './navigation.js';
import { calculerBilan } from './recap-calcul.js';
import { dessinerCarte } from './recap-carte.js';
import { dessinerChiffres, dessinerRecords, dessinerSemaine } from './recap-chiffres.js';
import { creerEcriture } from './recap-ecriture.js';
import { documentAutonome, figer, telecharger } from './recap-export.js';
import { dessinerHorloge } from './recap-horloge.js';
import { brancherInfobulle } from './recap-infobulle.js';
import { dessinerOrbite } from './recap-orbite.js';
import { dessinerProjets } from './recap-projets.js';
import { dessinerSpectre } from './recap-spectre.js';
import { dessinerFond } from './recap-svg.js';
import { ecrireStockage, langueChoisie, lireStockage, nomsMasques, themeAffiche } from './stockage.js';
import { noeud } from './vue-outils.js';

const NUIT = 'dark', JOUR = 'light';
const VUES = { claude: vueClaude, antigravity: vueAntigravity };
// Un dessin par data-dessin de recap.html : ({ bilan, ecriture }) → éléments
const DESSINS = {
  fond: dessinerFond, orbite: dessinerOrbite, chiffres: dessinerChiffres, carte: dessinerCarte,
  records: dessinerRecords, horloge: dessinerHorloge, semaine: dessinerSemaine, spectre: dessinerSpectre,
  projets: dessinerProjets,
};

// La page s'ouvre dans le thème du tableau de bord. Le changer ici n'est pas gardé : celui du tableau ne bouge pas.
// phase : 'chargement', 'erreur', 'vide' (clés de recap-textes.js) ou 'pret'
const etat = {
  langue: langueChoisie(), theme: themeAffiche(), phase: 'chargement', sources: new Map(), annee: null, source: null,
  bilan: null,
};

const trouver = selecteur => document.querySelector(selecteur);
const sourcesDe = annee => [...etat.sources].filter(([, s]) => s.annees.includes(annee)).map(([id]) => id);
const toutesLesAnnees = () => [...new Set([...etat.sources.values()].flatMap(s => s.annees))].sort();

// Données propres à cette page (lib/recap.mjs). Absentes d'un export d'avant : ce qui en dépend s'affiche « inconnu »
async function chargerRecap() {
  try {
    const reponse = await fetch('export/_recap.json', { cache: 'no-store' });
    return reponse.ok ? await reponse.json() : {};
  } catch {
    return {};
  }
}

function installer(brutes, recap, demande) {
  const outils = lireOutils(lireStockage('cc-outils'));
  if (!sourceLisible(demande.source, brutes, outils)) { etat.phase = 'erreur'; return; }
  for (const id of outilsAffiches(outils, sourcesPresentes(brutes))) {
    const tables = { ...VUES[id](brutes), recap: recap[id] };
    etat.sources.set(id, {
      tables, annees: anneesActives(tables), numeros: numeroterDossiers({ source: id, tables, brutes }),
    });
  }
  const annees = toutesLesAnnees();
  if (!annees.length) { etat.phase = 'vide'; return; }
  // Page ouverte sans outil demandé (/recap) : le dernier affiché
  etat.source = demande.source ?? lireStockage('cc-source');
  const aujourdhui = jourParisMoment(new Date().toISOString(), fuseauDonnees(brutes));
  // Sans année demandée, celle de l'outil choisi : l'autre peut en avoir de plus récentes
  const siennes = etat.sources.get(etat.source)?.annees ?? [];
  const proposee = anneeAOuvrir(siennes.length ? siennes : annees, aujourdhui);
  etat.annee = annees.includes(demande.annee) ? demande.annee : proposee;
  // Aucun choix valable : l'outil montré en devient un, sinon changer d'année pourrait en changer
  if (!etat.sources.has(etat.source)) etat.source = sourceMontree();
  etat.phase = 'pret';
}

// L'outil voulu peut n'avoir rien cette année-là : on montre l'autre sans oublier le choix
function sourceMontree() {
  const presentes = sourcesDe(etat.annee);
  return presentes.includes(etat.source) ? etat.source : presentes[0];
}

function boutons(zone, choix, actif, choisir, redessiner = rendre) {
  zone.replaceChildren(...choix.map(([cle, nom]) => {
    const bouton = noeud('button', '', nom);
    bouton.setAttribute('type', 'button');
    bouton.setAttribute('aria-pressed', String(cle === actif));
    bouton.addEventListener('click', () => {
      choisir(cle);
      redessiner();
      // Le bouton cliqué vient d'être recréé : sans cela, le clavier perdrait sa place
      zone.querySelector('[aria-pressed="true"]')?.focus();
    });
    return bouton;
  }));
}

function rendreTheme({ textes }) {
  document.documentElement.dataset.theme = etat.theme;
  // Les couleurs suivent par le CSS : seuls ces boutons sont à refaire, le filtre de la carte reste intact
  boutons(trouver('[data-themes]'), [[NUIT, textes.themeNuit], [JOUR, textes.themeJour]], etat.theme,
    theme => { etat.theme = theme; }, () => rendreTheme({ textes }));
}

function rendreTextes({ textes }) {
  document.documentElement.lang = etat.langue;
  document.querySelectorAll('[data-texte]').forEach(el => { el.textContent = textes[el.dataset.texte]; });
  document.querySelectorAll('[data-aria]').forEach(el => el.setAttribute('aria-label', textes[el.dataset.aria]));
  const langues = Object.keys(LANGUES).map(code => [code, code.toUpperCase()]);
  boutons(trouver('[data-langues]'), langues, etat.langue, code => {
    etat.langue = code;
    ecrireStockage('cc-langue', code);
  });
}

function rendreChoix(source) {
  const annees = toutesLesAnnees(), outils = sourcesDe(etat.annee);
  const zoneAnnees = trouver('[data-annee]'), zoneOutils = trouver('[data-outils]');
  zoneAnnees.hidden = annees.length < 2;
  zoneAnnees.replaceChildren(...annees.toReversed().map(annee => noeud('option', '', annee)));
  zoneAnnees.value = etat.annee;
  zoneOutils.hidden = outils.length < 2;
  boutons(zoneOutils, outils.map(id => [id, NOMS_SOURCES[id]]), source, id => {
    etat.source = id;
    ecrireStockage('cc-source', id);
  });
  trouver('[data-retour]').href = lienTableau(source);
  // Recharger la page redonne la même année et le même outil
  history.replaceState(null, '', lienRetrospective({ annee: etat.annee, source }));
}

// masque : noms de dossiers remplacés par leur numéro, le même que sur le tableau de bord
function ecritureDe(source, masque) {
  const { numeros } = etat.sources.get(source);
  return creerEcriture(etat.langue, etat.bilan.fuseau, nom => (
    nommerDossier(nom, { source, langue: etat.langue, masque, numeros: () => numeros })
  ));
}

function rendreBilan(source) {
  const { tables } = etat.sources.get(source);
  noterModelesConnus(tables); // teintes par version : celles de tout l'historique de cet outil
  const bilan = etat.bilan = calculerBilan(tables, etat.annee);
  const ecriture = ecritureDe(source, nomsMasques()), { textes } = ecriture;
  const phrase = bilan.horaire
    ? textes.phrase(bilan.annee, textes.heure(bilan.horaire.pic)) : textes.phraseSansHeure(bilan.annee);
  const periode = [textes.periode(NOMS_SOURCES[source], ecriture.jour(bilan.du), ecriture.jour(bilan.au))];
  if (bilan.du > `${bilan.annee}-01-01`) periode.push(textes.avant(ecriture.jour(bilan.du)));
  if (bilan.sansPrix) periode.push(textes.sansPrix(ecriture.entier(bilan.sansPrix)));
  if (bilan.incompletes) periode.push(textes.incompletes(ecriture.entier(bilan.incompletes)));
  document.title = textes.titrePage(bilan.annee);
  document.documentElement.dataset.source = source;
  trouver('[data-phrase]').textContent = phrase;
  trouver('[data-periode]').replaceChildren(...periode.map(ligne => noeud('span', '', ligne)));
  trouver('[data-relais]').textContent = bilan.modeles
    .map(m => textes.depuis(ecriture.modele(m.modele), ecriture.jour(m.depuis))).join(' → ');
  trouver('[data-pied]').textContent = textes.piedLocal(bilan.fuseau);
  document.querySelectorAll('[data-dessin]').forEach(zone => {
    zone.replaceChildren(...DESSINS[zone.dataset.dessin]({ bilan, ecriture }));
  });
}

function rendre() {
  const pret = etat.phase === 'pret';
  libelles.langue = etat.langue; // lue par nomModele pour un modèle sans nom
  const ecriture = creerEcriture(etat.langue, 'UTC');
  rendreTheme(ecriture);
  rendreTextes(ecriture);
  trouver('[data-etat]').textContent = pret ? '' : ecriture.textes[etat.phase];
  trouver('[data-contenu]').hidden = !pret;
  trouver('[data-exporter]').hidden = !pret;
  if (!pret) return;
  const source = sourceMontree();
  rendreChoix(source);
  rendreBilan(source);
}

async function exporter() {
  trouver('[data-etat]').textContent = '';
  try {
    const reponse = await fetch('recap.css');
    if (!reponse.ok) throw new Error(`recap.css : ${reponse.status}`);
    const css = await reponse.text();
    // Lu après l'attente : la langue ou l'outil ont pu changer pendant le chargement
    const { lang, dataset } = document.documentElement;
    // Fichier fait pour être partagé : jamais de nom de dossier, même s'ils sont affichés ici
    const projets = dessinerProjets({ bilan: etat.bilan, ecriture: ecritureDe(dataset.source, true) });
    telecharger(`conso-tokens-${etat.annee}-${dataset.source}.html`, documentAutonome({
      titre: document.title, css, corps: figer(trouver('[data-contenu]'), { projets }),
      attributs: { lang, 'data-theme': dataset.theme, 'data-source': dataset.source },
    }));
  } catch (e) {
    console.error('export de la rétrospective', e);
    trouver('[data-etat]').textContent = creerEcriture(etat.langue, 'UTC').textes.exportRate;
  }
}

async function demarrer() {
  brancherInfobulle(trouver('[data-contenu]'), trouver('[data-bulle]'));
  trouver('[data-annee]').addEventListener('change', e => { etat.annee = e.target.value; rendre(); });
  trouver('[data-exporter]').addEventListener('click', exporter);
  const demande = lireDemande(location.search);
  if (demande.source) trouver('[data-retour]').href = lienTableau(demande.source);
  rendre();
  const [brutes, recap] = await Promise.all([chargerLot(), chargerRecap()]);
  installer(brutes, recap, demande);
  rendre();
}

demarrer();
