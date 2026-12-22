// Vue Antigravity (#130) : choix de la source, présentation de ses tables aux dessins communs et tuiles propres.
// Ses chiffres ne sont jamais additionnés avec ceux de Claude Code : une seule source est dans `etat.tables` à la fois.
// Module sans DOM à l'import, testable directement sous Node.
import { libelles } from './libelles.js';
import { tr } from './dico.js';
import { dansPeriode, jourIsoValide } from './donnees.js';
import { ajouterConnu, texteCout, texteJetons } from './graphiques-calcul.js';

export const SOURCES = Object.freeze(['claude', 'antigravity']);
export const SOURCE_DEFAUT = 'claude';
const SUFFIXE = '_antigravity';
const TABLES = ['jours', 'projets', 'modeles', 'sessions', 'compactages'];
const JOUR_MS = 86_400_000;

// Même texte que SANS_DOSSIER de lib/sources/antigravity-dossiers.mjs (vérifié par un test)
export const SANS_DOSSIER = 'Antigravity (sans dossier)';

export const antigravityPresente = brutes => TABLES.every(nom => Object.hasOwn(brutes ?? {}, nom + SUFFIXE));

// Source réellement affichable : le choix mémorisé peut viser une source éteinte depuis
export const sourceAffichable = (voulue, brutes) => (
  voulue === 'antigravity' && antigravityPresente(brutes) ? 'antigravity' : SOURCE_DEFAUT
);

// Vue Claude : les tables d'Antigravity en sortent, pour que rien (jours, années, erreurs) ne puisse en dépendre
export const tablesClaude = brutes => Object.fromEntries(
  Object.entries(brutes ?? {}).filter(([nom]) => !nom.endsWith(SUFFIXE)),
);

// Vrai si la source qui sera affichée a au moins une table lisible, sans compter celles de l'autre
export function sourceLisible(voulue, brutes) {
  const estAntigravity = sourceAffichable(voulue, brutes) === 'antigravity';
  return Object.entries(brutes ?? {})
    .some(([nom, table]) => nom.endsWith(SUFFIXE) === estAntigravity && table?.status === 'ok');
}

// Un jour sans réponse n'a pas de ligne dans l'export : sans lui, l'axe des jours rapprocherait deux dates éloignées
function completerJours(lignes) {
  const parJour = new Map(lignes.filter(r => jourIsoValide(r?.jour)).map(r => [r.jour, r]));
  const jours = [...parJour.keys()].sort();
  if (!jours.length) return [];
  const midi = jour => Date.parse(jour + 'T12:00:00Z');
  const completes = [];
  for (let t = midi(jours[0]); t <= midi(jours.at(-1)); t += JOUR_MS) {
    const jour = new Date(t).toISOString().slice(0, 10);
    completes.push(parJour.get(jour) ?? { jour, cout: 0, appels: 0, jetons: 0 });
  }
  return completes;
}

// Compteur → code de type. La réflexion reste à part : rien ne dit si la sortie la contient déjà
const TYPES = [
  ['lectureCache', 'cacheRead'], ['ecritureCache', 'cacheWrite'], ['sortie', 'outputOnly'], ['entree', 'input'],
  ['reflexion', 'reasoning'],
];
// Coût null : l'export ne détaille pas le coût par type
const detaillerTypes = lignes => lignes.flatMap(r => TYPES.map(([champ, code]) => (
  { jour: r.jour, type: code, jetons: r[champ] ?? null, cout: null }
)));

// Une ligne par modèle, du plus cher au moins cher sur tout l'historique : l'ordre donne la couleur
function ordonnerModeles(lignes) {
  const couts = new Map();
  for (const r of lignes) couts.set(r.modele, (couts.get(r.modele) ?? 0) + (Number(r.cout) || 0));
  return [...couts].sort((a, b) => b[1] - a[1]).map(([modele]) => ({ modele }));
}

const estPartiel = r => r.cout != null && (r.appelsSansTarif > 0 || r.appelsIncomplets > 0);

// Tables de l'export → tables aux noms et colonnes que lisent les dessins communs. Une table en erreur le reste.
export function vueAntigravity(brutes) {
  const deriver = (nom, fn = lignes => lignes) => {
    const table = brutes?.[nom + SUFFIXE];
    return table?.status === 'ok' ? { status: 'ok', data: fn(table.data) } : { status: 'error', data: [] };
  };
  return {
    // Fuseau calendaire, commun aux deux sources
    ...(brutes?.reglages ? { reglages: brutes.reglages } : {}),
    jours: deriver('jours', completerJours),
    types: deriver('jours', detaillerTypes),
    projets: deriver('projets'),
    modeles: deriver('modeles', lignes => lignes.map(r => ({ ...r, sansTarif: r.appelsSansTarif > 0 }))),
    ordreModeles: deriver('modeles', ordonnerModeles),
    sessions: deriver('sessions', lignes => lignes.map(r => ({ ...r, partiel: estPartiel(r) }))),
    compactages: deriver('compactages'),
  };
}

const MOTIF_SLUG = /^[a-z0-9.]+(?:-[a-z0-9.]+)*$/;
const SIGLES = new Set(['gpt', 'oss', 'glm']);

// « gemini-4-carbon » → « Gemini 4 Carbon », « claude-opus-5-5 » → « Claude Opus 5.5 ». Aucune liste de modèles : un
// nouveau s'affiche bien sans mise à jour, et un nom d'une autre forme reste tel quel.
export function nomModele(slug) {
  if (slug == null || slug === '') return tr('modele.inconnu');
  const brut = String(slug);
  if (!MOTIF_SLUG.test(brut)) return brut;
  // Deux petits nombres à la suite sont une version ; une date (8 chiffres) reste à part
  const avecVersion = brut.replace(/(?<=(?:^|-)\d{1,2})-(?=\d{1,2}(?:-|$))/g, '.');
  return avecVersion.split('-')
    .map(mot => (SIGLES.has(mot) ? mot.toUpperCase() : mot.replace(/^./, c => c.toUpperCase())))
    .join(' ');
}

// Chiffres clés de la période. Un total null veut dire « inconnu » : aucune réponse de la période ne le fournit.
// Sans réponse du tout, le total est un vrai 0.
export function calculerSyntheseAntigravity(lireTable, periode, dernierJour) {
  const lignes = nom => {
    const table = lireTable(nom);
    return table.status === 'ok' ? dansPeriode(table.data, periode, 'jour', dernierJour) : [];
  };
  const sommer = (rows, champ) => (
    rows.reduce((somme, r) => ajouterConnu(somme, r[champ]), rows.length ? null : 0)
  );
  const jours = lignes('jours').filter(r => r.appels > 0);
  const modeles = lignes('modeles');
  const gemini = modeles.filter(r => String(r.modele ?? '').startsWith('gemini'));
  const part = champ => {
    const total = sommer(modeles, champ);
    const deGemini = sommer(gemini, champ); // 0 sans modèle Gemini, null si leur valeur est inconnue
    return total && deGemini !== null ? deGemini / total : null;
  };
  const nomsDe = champ => [...new Set(modeles.filter(r => r[champ] > 0).map(r => r.modele))];
  const compactages = lignes('compactages');
  return {
    disponible: lireTable('jours').status === 'ok',
    cout: sommer(jours, 'cout'),
    jetons: sommer(jours, 'jetons'),
    appels: sommer(jours, 'appels'),
    partGeminiCout: part('cout'),
    partGeminiJetons: part('jetons'),
    coutSuppose: sommer(jours, 'coutSuppose') ?? 0,
    modelesSupposes: nomsDe('coutSuppose'),
    appelsSansTarif: sommer(jours, 'appelsSansTarif') ?? 0,
    modelesSansTarif: nomsDe('appelsSansTarif'),
    appelsIncomplets: sommer(jours, 'appelsIncomplets') ?? 0,
    compactagesDisponibles: lireTable('compactages').status === 'ok',
    compactages: sommer(compactages, 'appels'),
    jetonsCompactages: sommer(compactages, 'jetons'),
  };
}

const synthese = ctx => calculerSyntheseAntigravity(ctx.table, ctx.periode, ctx.dernierJour());

// Ce qui rend le coût de la période incertain, en phrases courtes ; rien à dire : liste vide
export function reservesCout(s, ctx) {
  const phrases = libelles.PHRASES[ctx.langue];
  const noms = modeles => modeles.map(nomModele).join(', ');
  const reserves = [];
  if (s.coutSuppose > 0) reserves.push(phrases.prixSuppose(ctx.usd(s.coutSuppose), noms(s.modelesSupposes)));
  if (s.appelsSansTarif > 0) {
    reserves.push(phrases.sansTarif(s.appelsSansTarif, ctx.int(s.appelsSansTarif), noms(s.modelesSansTarif)));
  }
  if (s.appelsIncomplets > 0) reserves.push(phrases.incompletes(s.appelsIncomplets, ctx.int(s.appelsIncomplets)));
  return reserves;
}

// Dessins de cette vue seule ; app.js y ajoute les dessins communs aux deux sources
export const DESSINS_ANTIGRAVITY = {
  tCout: (el, ctx) => {
    const s = synthese(ctx);
    const valeur = ctx.enJetons() ? texteJetons(s.jetons, ctx) : texteCout(s.cout, ctx);
    el.textContent = s.disponible ? valeur : '—';
  },
  tAppels: (el, ctx) => {
    const s = synthese(ctx);
    el.textContent = s.disponible ? ctx.int(s.appels) : '—';
  },
  tGemini: (el, ctx) => {
    const s = synthese(ctx);
    const part = ctx.enJetons() ? s.partGeminiJetons : s.partGeminiCout;
    el.textContent = part === null ? '—' : ctx.pct(part);
  },
  tCompactages: (el, ctx) => {
    const s = synthese(ctx);
    el.textContent = s.compactagesDisponibles ? ctx.int(s.compactages) : '—';
  },
  jetonsCompactages: (el, ctx) => {
    const s = synthese(ctx);
    el.textContent = s.compactagesDisponibles ? texteJetons(s.jetonsCompactages, ctx) : '—';
  },
  reservesCout: (el, ctx) => {
    const reserves = reservesCout(synthese(ctx), ctx);
    el.hidden = !reserves.length;
    el.replaceChildren(...reserves.map(phrase => {
      const ligne = document.createElement('span');
      ligne.textContent = phrase;
      return ligne;
    }));
  },
};
