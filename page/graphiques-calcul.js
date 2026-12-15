// Calculs et formateurs purs des graphiques et tableaux (aucun accès DOM ni D3).
// Testables directement sous Node sans simulation de page.
import { libelles } from './libelles.js';
import { LANGUES, tr } from './dico.js';
import { dansPeriode } from './donnees.js';

export const JOUR_MS = 86_400_000;
const NB_SERIES = 8;

// Plafond en caractères de la colonne Dossier de #sessions : tient sur une seule ligne sans pousser les chiffres.
export const MAX_DOSSIER_SESSION = 38;

// Ordre connu des séries (couleurs stables) ; les modèles hors de cette liste sont triés par coût décroissant.
const ORDRE_SERIES = [
  ['opus55', 'Opus 5.5'],
  ['opus48', 'Opus 4.8'],
  ['sonnet', 'Sonnet'],
  ['haiku', 'Haiku'],
];

export const couleurSerie = i => `var(--cc-serie-${i % NB_SERIES})`;

// Garde null tel quel : Number(null) vaudrait 0 et dessinerait un plafond à zéro.
export const nombreOuNul = v => (v == null ? null : Number(v));

export const estSilence = r => r.silence === true || r.silence === 'true';

export const estSansTarif = r => r?.sansTarif === true || r?.sansTarif === 'true';

export const forfaitLigne = r => (libelles.vide(r?.forfait) ? '' : String(r.forfait));

export const libelleFois = nombre => (nombre === 1 ? tr('rec.fois1') : tr('rec.fois'));

export const causesPertes = (causes = libelles.CAUSES) => causes.filter(c => c !== 'compactage');

export function nomSerie(cle) {
  const connu = ORDRE_SERIES.find(s => s[0] === cle);
  if (connu) return connu[1];
  return cle
    .replace(/^m_/, '')
    .replace(/([0-9])-([0-9])/g, '$1.$2')
    .replace(/_/g, ' ')
    .replace(/^./, x => x.toUpperCase());
}

// Rend [clé, nom, indiceCouleur]. La couleur suit le rang dans l’ordre complet (`rowsCouleurs`, séries vides
// comprises) afin de rester stable quel que soit l’unité, la période ou le découpage Semaines / Mois.
export function seriesSemaines(rows, enJetons, rowsCouleurs = rows) {
  const usdOrdre = new Map();
  const jetOrdre = new Map();
  for (const r of rowsCouleurs) {
    for (const k of Object.keys(r)) {
      if (('j' + k) in r) {
        usdOrdre.set(k, (usdOrdre.get(k) ?? 0) + (Number(r[k]) || 0));
        jetOrdre.set(k, (jetOrdre.get(k) ?? 0) + (Number(r['j' + k]) || 0));
      }
    }
  }
  const vu = new Map();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (('j' + k) in r) {
        const cleVal = enJetons ? 'j' + k : k;
        vu.set(k, (vu.get(k) ?? 0) + (Number(r[cleVal]) || 0));
      }
    }
  }
  const rang = c => {
    const i = ORDRE_SERIES.findIndex(s => s[0] === c);
    return i < 0 ? Infinity : i;
  };
  const ordre = [...usdOrdre.keys()].sort((a, b) => (
    rang(a) - rang(b)
    || usdOrdre.get(b) - usdOrdre.get(a)
    || jetOrdre.get(b) - jetOrdre.get(a)
    || (a < b ? -1 : 1)
  ));
  return ordre.map((c, i) => [c, nomSerie(c), i]).filter(([c]) => (vu.get(c) ?? 0) > 0);
}

// Ne garde pour l’infobulle semaine / mois que les séries réellement consommées sur la ligne survolée.
export function filtrerSeriesActives(series, ligne, cleSerie = c => c) {
  return series.filter(([c]) => Number(ligne[cleSerie(c)]) > 0);
}

// Associe un nom de modèle affiché (« Opus 5.5 », « Sonnet 5.5 », « Opus 4.6 ») à sa couleur de série.
export function couleurModele(nom, series) {
  const cible = String(nom ?? '').toLowerCase();
  for (const [, lib, ci] of series) {
    if (lib.toLowerCase() === cible) return couleurSerie(ci);
  }
  for (const [, lib, ci] of series) {
    if (cible.startsWith(lib.toLowerCase())) return couleurSerie(ci);
  }
  const iOrdre = ORDRE_SERIES.findIndex(([, lib]) => cible.startsWith(lib.toLowerCase()));
  if (iOrdre >= 0) return couleurSerie(iOrdre);
  return couleurSerie(0);
}

export function horsPC(r, ctx) {
  if (libelles.vide(r.horsEstime) || libelles.vide(r.pctFin)) return '';
  return `≈ ${ctx.dec(r.horsEstime)} ${tr('tip.pts')} ${tr('tip.sur')} ${r.pctFin} %`;
}

// Tronque un libellé au milieu (~40 % début + « … » + ~60 % fin) pour que deux chemins longs au même préfixe
// gardent leur fin distinctive tout en tenant dans `largMax` (en pixels SVG ou en nombre de caractères).
export function tronquerTexte(texte, largMax, mesurer) {
  const brut = String(texte ?? '');
  if (!brut) return { texte: '', tronque: false };
  if (largMax <= 0) return { texte: '…', tronque: true };
  if (mesurer(brut) <= largMax) return { texte: brut, tronque: false };
  const chars = Array.from(brut);
  const couperMilieu = gardes => {
    if (gardes <= 0) return '…';
    const debut = Math.round(gardes * 0.4);
    const fin = gardes - debut;
    return `${chars.slice(0, debut).join('')}…${chars.slice(chars.length - fin).join('')}`;
  };
  let bas = 0;
  let haut = Math.max(0, chars.length - 1);
  while (bas < haut) {
    const mil = Math.ceil((bas + haut) / 2);
    if (mesurer(couperMilieu(mil)) <= largMax) bas = mil;
    else haut = mil - 1;
  }
  return { texte: couperMilieu(bas), tronque: true };
}

// Découpe la courbe du plafond en suites pleines (même forfait, comparaison sans casse) et ponts pointillés
// lors d’un changement de forfait.
export function suitesEtPontsPlafond(rows) {
  const cleForfait = f => String(f ?? '').toLowerCase();
  const suites = [];
  let suite = null;
  for (const r of rows) {
    if (r.changement) { suite = null; continue; }
    if (r.plafond == null) continue;
    const forfaitCle = cleForfait(r.forfait);
    if (!suite || suite.forfait !== forfaitCle) {
      suite = { forfait: forfaitCle, points: [] };
      suites.push(suite);
    }
    suite.points.push(r);
  }
  const ponts = [];
  let precedent = null;
  let coupe = false;
  for (const r of rows) {
    if (r.changement) coupe = true;
    if (r.plafond == null) continue;
    if (precedent && (coupe || precedent.changement || cleForfait(precedent.forfait) !== cleForfait(r.forfait))) {
      ponts.push([precedent, r]);
    }
    precedent = r;
    coupe = false;
  }
  return { suites, ponts };
}

// Recadre l’axe Y d’un nuage quand les valeurs restent groupées loin de zéro (> 45 % de vide sous le minimum),
// afin d’éviter d’écraser les points sur une ligne plate ; signale `brise: true` pour dessiner la coupure « // ».
export function domaineYNuage(valeurs, margeHaut = 1.08) {
  // Garde 0 pour qu’un point à zéro empêche la coupure d’axe au lieu de disparaître hors du cadre.
  const vals = valeurs.filter(v => Number.isFinite(v) && v >= 0);
  if (!vals.length) return { domaine: [0, 1], brise: false };
  let min = vals[0];
  let max = vals[0];
  for (const v of vals) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  if (max <= 0) return { domaine: [0, 1], brise: false };
  if (min > max * 0.45) {
    const etendue = Math.max(max - min, max * 0.08);
    const bas = Math.max(0, min - etendue * 0.35);
    const haut = max + etendue * 0.25;
    if (bas > 0) return { domaine: [bas, haut], brise: true };
  }
  return { domaine: [0, max * margeHaut || 1], brise: false };
}

function medianeTriee(valeurs) {
  const tries = [...valeurs].sort((a, b) => a - b);
  const milieu = Math.floor(tries.length / 2);
  return tries.length % 2 === 1 ? tries[milieu] : (tries[milieu - 1] + tries[milieu]) / 2;
}

function nombresFinis(groupe, lire) {
  const res = [];
  for (const r of groupe) {
    const brut = lire(r);
    if (libelles.vide(brut) || typeof brut === 'boolean') continue;
    const n = Number(brut);
    if (Number.isFinite(n)) res.push(n);
  }
  return res;
}

function bornesEtMediane(valeurs) {
  if (!valeurs.length) return { min: null, max: null, mediane: null };
  let min = valeurs[0];
  let max = valeurs[0];
  for (const v of valeurs) {
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return { min, max, mediane: medianeTriee(valeurs) };
}

// Regroupe les projections d’une même journée en moustache (min–max + médiane) quand le nuage est dense ou étroit,
// tout en gardant chaque limite atteinte (`pleins`) et chaque jour isolé (1 point) en point individuel.
export function grouperNuageParJour(rows, { estPlein, jourDe, actif }) {
  const pleins = [];
  const creux = [];
  for (const r of rows) {
    if (estPlein(r)) pleins.push(r);
    else creux.push(r);
  }
  if (!actif) return { pleins, creuxIndividuels: creux, moustaches: [] };

  const parJour = new Map();
  for (const r of creux) {
    const jour = jourDe(r);
    let groupe = parJour.get(jour);
    if (!groupe) {
      groupe = [];
      parJour.set(jour, groupe);
    }
    groupe.push(r);
  }

  const creuxIndividuels = [];
  const moustaches = [];
  for (const [jour, groupe] of parJour) {
    if (groupe.length === 1) {
      creuxIndividuels.push(groupe[0]);
      continue;
    }
    const temps = groupe
      .map(r => (r.t instanceof Date ? r.t.getTime() : new Date(r.t).getTime()))
      .filter(Number.isFinite);
    const plafonds = nombresFinis(groupe, r => r.plafond);
    if (!temps.length || !plafonds.length) continue;
    // Si la propriété `usd` existe (mode dollars ou jetons), ne jamais retomber sur `plafond` qui peut être en jetons.
    const usds = nombresFinis(groupe, r => ('usd' in r ? r.usd : r.plafond));
    const sorties = nombresFinis(groupe, r => r.sortie);
    const pcts = nombresFinis(groupe, r => r.pct);
    const statPlafond = bornesEtMediane(plafonds);
    const statUsd = bornesEtMediane(usds);
    const statSortie = bornesEtMediane(sorties);
    moustaches.push({
      jour,
      t: new Date(Math.round((Math.min(...temps) + Math.max(...temps)) / 2)),
      nb: groupe.length,
      min: statPlafond.min,
      max: statPlafond.max,
      mediane: statPlafond.mediane,
      minUsd: statUsd.min,
      maxUsd: statUsd.max,
      medUsd: statUsd.mediane,
      minSortie: statSortie.min,
      maxSortie: statSortie.max,
      medSortie: statSortie.mediane,
      medPct: pcts.length ? Math.round(medianeTriee(pcts)) : null,
    });
  }
  moustaches.sort((a, b) => a.t.getTime() - b.t.getTime());
  return { pleins, creuxIndividuels, moustaches };
}

// Somme des reconstructions du cache par fil et par cause sur la période choisie.
export function calculerSommeReconstructions(ctx) {
  const tableReconstructions = ctx.table('reconstructions');
  if (tableReconstructions.status !== 'ok') return null;
  const somme = new Map(libelles.FILS.map(f => [
    f,
    new Map(['total', ...libelles.CAUSES].map(c => [c, { cout: 0, jetons: 0, nombre: 0 }])),
  ]));
  for (const r of dansPeriode(tableReconstructions.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const fil = libelles.vide(r.fil) ? 'principal' : r.fil;
    const cumul = somme.get(fil)?.get(r.cause);
    if (cumul) {
      cumul.cout += Number(r.cout);
      cumul.jetons += Number(r.jetons);
      cumul.nombre += Number(r.nombre);
    }
  }
  return somme;
}

export function formaterPartReconstructions(ctx) {
  const somme = calculerSommeReconstructions(ctx);
  if (!somme) return '—';
  const champ = ctx.champ();
  const sep = LANGUES[ctx.langue].sep;
  const pertes = causesPertes();
  // Pertes = toutes les causes hors compactage (dont l’écriture du résumé reste inévitable).
  return libelles.FILS.map(fil => {
    const sommesFil = somme.get(fil);
    const total = sommesFil.get('total')[champ];
    const perdu = pertes.reduce((n, c) => n + sommesFil.get(c)[champ], 0);
    const compact = sommesFil.get('compactage')[champ];
    if (!total) return `${libelles.fil(fil)}${sep}—`;
    const partPerdue = `${ctx.fmt(perdu)} ${tr('rec.perdus')} (${ctx.pct(perdu / total)} ${tr('rec.part')})`;
    const partCompact = compact ? ` + ${ctx.fmt(compact)} ${tr('rec.compact')}` : '';
    return `${libelles.fil(fil)}${sep}${partPerdue}${partCompact}`;
  }).join(' · ');
}

const longueurChars = s => Array.from(s).length;

const cleAutoModele = modele => 'm_' + String(modele ?? '').toLowerCase()
  .replace(/(\d)\.(\d)/g, '$1-$2')
  .replace(/[^a-z0-9-]+/g, '_')
  .replace(/^_|_$/g, '');

// Modèles signalés sans tarif dans la table `modeles` ou `sessions` (coût compté à 0 $).
export function modelesSansTarif(ctx) {
  const ensemble = new Set();
  for (const nom of ['modeles', 'sessions']) {
    const table = ctx.table?.(nom);
    if (table?.status !== 'ok') continue;
    for (const r of table.data) {
      if (estSansTarif(r) && r.modele) ensemble.add(String(r.modele));
    }
  }
  return ensemble;
}

export function serieEstSansTarif(cle, nom, sansTarif) {
  if (!sansTarif || !sansTarif.size) return false;
  const nomBas = String(nom ?? '').toLowerCase();
  for (const modele of sansTarif) {
    const mBas = String(modele).toLowerCase();
    if (cle && cleAutoModele(modele) === cle) return true;
    if (mBas === nomBas || mBas.startsWith(nomBas + ' ')) return true;
  }
  return false;
}

// Filtre par période puis texte/dossier/modèle AVANT la coupe aux 30 sessions les plus coûteuses,
// puis applique le tri courant sur ces <= 30 lignes.
export function filtrerSessions(lignes, {
  periode,
  dernierJour,
  filtre = {},
  tri = { champ: 'cout', sens: -1 },
  champCout = 'cout',
  locale = LANGUES[libelles.langue]?.locale,
} = {}) {
  const dansLaPeriode = dansPeriode(lignes, periode, 'jourFin', dernierJour);
  const texte = String(filtre?.texte ?? '').trim().toLowerCase();
  const projet = String(filtre?.projet ?? '');
  const modele = String(filtre?.modele ?? '');
  const filtreActif = Boolean(texte || projet || modele);

  const ensembleProjets = new Set();
  const ensembleModeles = new Set();
  for (const r of dansLaPeriode) {
    if (r.projet != null && String(r.projet) !== '') ensembleProjets.add(String(r.projet));
    if (r.modele != null && String(r.modele) !== '') ensembleModeles.add(String(r.modele));
  }
  // Conserve la valeur sélectionnée même absente de la nouvelle période pour laisser voir 0 et effacer.
  if (projet) ensembleProjets.add(projet);
  if (modele) ensembleModeles.add(modele);
  const comparerTexte = (a, b) => a.localeCompare(b, locale);
  const projets = [...ensembleProjets].sort(comparerTexte);
  const modeles = [...ensembleModeles].sort(comparerTexte);

  const correspondantes = dansLaPeriode.filter(r => {
    if (projet && String(r.projet ?? '') !== projet) return false;
    if (modele && String(r.modele ?? '') !== modele) return false;
    if (texte) {
      const champs = [r.session, r.projet, r.modele, r.debut];
      if (!champs.some(v => String(v ?? '').toLowerCase().includes(texte))) return false;
    }
    return true;
  });

  const affichees = correspondantes
    .slice()
    .sort((a, b) => (Number(b.cout) || 0) - (Number(a.cout) || 0) || (Number(b.jetons) || 0) - (Number(a.jetons) || 0))
    .slice(0, 30);

  const champBrut = tri?.champ ?? 'cout';
  const sens = tri?.sens ?? -1;
  const champ = champBrut === 'cout' ? champCout : champBrut;
  const estNombre = ['appels', 'sousAgents', 'ctxMax', 'cout', 'jetons'].includes(champ);
  const comparer = (a, b) => (
    estNombre
      ? Number(a[champ] ?? 0) - Number(b[champ] ?? 0)
      : String(a[champ] ?? '').localeCompare(String(b[champ] ?? ''), locale)
  );
  affichees.sort((a, b) => comparer(a, b) * sens);

  return {
    affichees,
    totalFiltre: correspondantes.length,
    totalPeriode: dansLaPeriode.length,
    projets,
    modeles,
    filtreActif,
  };
}

export function formaterCompteSessions({ affichees, totalFiltre, totalPeriode, filtreActif }, ctx) {
  if (!totalPeriode) return '';
  const mot = totalPeriode <= 1 ? tr('sessions.compte.un') : tr('sessions.compte.pluriel');
  if (!filtreActif) {
    if (affichees.length < totalPeriode) return `${ctx.int(affichees.length)} / ${ctx.int(totalPeriode)} ${mot}`;
    return `${ctx.int(totalPeriode)} ${mot}`;
  }
  if (affichees.length < totalFiltre) {
    return `${ctx.int(affichees.length)} / ${ctx.int(totalFiltre)} (${ctx.int(totalPeriode)} ${mot})`;
  }
  return `${ctx.int(totalFiltre)} / ${ctx.int(totalPeriode)} ${mot}`;
}

// Cellules d’une ligne du tableau #sessions : une colonne par unité (cc-usd / cc-jet), masquée en CSS selon l’unité.
export function cellulesSession(r, ctx, series) {
  const dossier = String(r.projet ?? '');
  const coupeDossier = tronquerTexte(dossier, MAX_DOSSIER_SESSION, longueurChars);
  const clsDossier = coupeDossier.tronque ? 'cc-dossier cc-lib-tronque' : 'cc-dossier';
  const titreDossier = coupeDossier.tronque ? dossier : '';
  const sousAgents = Number(r.sousAgents ?? 0);
  return [
    [r.session, 'cc-mono'],
    [coupeDossier.texte, clsDossier, null, titreDossier],
    [r.debut, 'cc-hide-narrow cc-muted-cell'],
    [r.modele, 'cc-hide-narrow', couleurModele(r.modele, series)],
    [ctx.int(r.appels), 'cc-num'],
    [sousAgents > 0 ? ctx.compact(sousAgents) : '—', 'cc-num cc-hide-narrow'],
    [ctx.compact(r.ctxMax), 'cc-num'],
    [ctx.usd(r.cout), 'cc-num cc-usd'],
    [r.jetons == null ? '' : ctx.compact(r.jetons), 'cc-num cc-jet'],
  ];
}
