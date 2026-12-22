// Calculs et formateurs purs des graphiques et tableaux (aucun accès DOM ni D3).
// Testables directement sous Node sans simulation de page.
import { libelles } from './libelles.js';
import { LANGUES, tr } from './dico.js';
import { dansPeriode, semainesDansPeriode } from './donnees.js';

export const JOUR_MS = 86_400_000;
const NB_SERIES = 8;

// Plafond en caractères de la colonne Dossier de #sessions : tient sur une seule ligne sans pousser les chiffres.
export const MAX_DOSSIER_SESSION = 38;

// Ordre connu des séries (couleurs stables) ; ajouter une nouvelle série dédiée à la fin préserve les couleurs
// historiques, et les modèles hors de cette liste viennent ensuite par coût décroissant.
const ORDRE_SERIES = [
  ['opus55', 'Opus 5.5'],
  ['opus48', 'Opus 4.8'],
  ['sonnet', 'Sonnet'],
  ['haiku', 'Haiku'],
  ['opus56', 'Opus 5.6'],
];

export const couleurSerie = i => `var(--cc-serie-${i % NB_SERIES})`;

// Garde null tel quel : Number(null) vaudrait 0 et dessinerait un plafond à zéro.
export const nombreOuNul = v => (v == null ? null : Number(v));

// Somme où null veut dire « inconnu » : elle le reste tant qu'aucune valeur n'est connue, au lieu de devenir un faux 0
export const ajouterConnu = (somme, valeur) => (valeur == null ? somme : (somme ?? 0) + Number(valeur));

// Seules les tables d'Antigravity portent des null (#130) : compteur « non fourni », coût « inconnu », jamais 0
export const texteJetons = (v, ctx) => (v == null ? tr('valeur.nonFournie') : ctx.compact(v));
export const texteCout = (v, ctx) => (v == null ? tr('valeur.inconnue') : ctx.usd(v));
export function texteValeur(v, ctx) {
  if (v != null) return ctx.fmt(v);
  return ctx.enJetons() ? tr('valeur.nonFournie') : tr('valeur.inconnue');
}

const formateurModele = ctx => m => (ctx.nomModele ? ctx.nomModele(m) : String(m ?? ''));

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

// Séries qui donnent sa couleur à chaque modèle : celles des semaines, ou l'ordre des modèles d'Antigravity (#130),
// qui n'a pas de table des semaines.
export function seriesCouleurs(ctx) {
  const semaines = ctx.table('semaines');
  if (semaines?.status === 'ok') return seriesSemaines(semaines.data, ctx.enJetons());
  const ordre = ctx.table('ordreModeles');
  return ordre?.status === 'ok' ? ordre.data.map(({ modele }, i) => [modele, String(modele ?? ''), i]) : [];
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

// Ce qui rend le coût d'une session incertain : [texte, grave]. Pour Claude Code, seul « sans tarif » existe.
export function mentionsTarif(r, sansTarif) {
  const mentions = [];
  if (estSansTarif(r) || sansTarif.has(r.modele)) mentions.push([tr('modele.sansTarif'), true]);
  if (r.partiel) mentions.push([tr('cout.partiel'), true]);
  if (r.coutSuppose > 0) mentions.push([tr('prix.suppose'), false]);
  return mentions;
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

function comparerBinaire(a, b) {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

function lignesTable(tables, nom) {
  const entree = tables?.[nom];
  if (Array.isArray(entree)) return entree;
  if (entree && entree.status === 'ok' && Array.isArray(entree.data)) return entree.data;
  return [];
}

// Pseudonymisation déterministe sur le jeu complet (`projets`, puis repli sur `sessions` pour tout dossier
// absent de `projets`) afin que « Dossier 1 » désigne toujours le même dossier quand on change de période.
export function construireAnonymatDossiers(tables) {
  const totaux = new Map();
  const ajouter = (nomBrut, cout, jetons) => {
    if (nomBrut == null || String(nomBrut) === '') return;
    const nom = String(nomBrut);
    const cumul = totaux.get(nom) ?? { cout: 0, jetons: 0 };
    cumul.cout += Number(cout) || 0;
    cumul.jetons += Number(jetons) || 0;
    totaux.set(nom, cumul);
  };
  for (const r of lignesTable(tables, 'projets')) ajouter(r?.projet, r?.cout, r?.jetons);
  const vusDansProjets = new Set(totaux.keys());
  for (const r of lignesTable(tables, 'sessions')) {
    const nom = r?.projet == null ? '' : String(r.projet);
    if (nom && !vusDansProjets.has(nom)) ajouter(nom, r?.cout, r?.jetons);
  }
  const tries = [...totaux.entries()].sort((a, b) => (
    (b[1].cout - a[1].cout)
    || (b[1].jetons - a[1].jetons)
    || comparerBinaire(a[0], b[0])
  ));
  const rangs = new Map();
  tries.forEach(([nom], i) => { rangs.set(nom, i + 1); });
  return rangs;
}

// Filtre par période puis texte/dossier/modèle AVANT la coupe aux 30 sessions les plus coûteuses,
// puis applique le tri courant (sur `correspondantes` au complet pour le CSV, et sur le top 30 pour le tableau).
export function filtrerSessions(lignes, {
  periode,
  dernierJour,
  filtre = {},
  tri = { champ: 'cout', sens: -1 },
  champCout = 'cout',
  locale = LANGUES[libelles.langue]?.locale,
  nomDossier = x => String(x ?? ''),
  nomModele = x => String(x ?? ''),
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
  const comparerProjet = (a, b) => nomDossier(a).localeCompare(nomDossier(b), locale, { numeric: true });
  const comparerModele = (a, b) => nomModele(a).localeCompare(nomModele(b), locale);
  const projets = [...ensembleProjets].sort(comparerProjet);
  const modeles = [...ensembleModeles].sort(comparerModele);

  const correspondantes = dansLaPeriode.filter(r => {
    if (projet && String(r.projet ?? '') !== projet) return false;
    if (modele && String(r.modele ?? '') !== modele) return false;
    if (texte) {
      const champs = [r.session, nomDossier(r.projet), nomModele(r.modele), r.debut];
      if (!champs.some(v => String(v ?? '').toLowerCase().includes(texte))) return false;
    }
    return true;
  });

  const parCout = correspondantes
    .slice()
    .sort((a, b) => (Number(b.cout) || 0) - (Number(a.cout) || 0) || (Number(b.jetons) || 0) - (Number(a.jetons) || 0));

  const champBrut = tri?.champ ?? 'cout';
  const sens = tri?.sens ?? -1;
  const champ = champBrut === 'cout' ? champCout : champBrut;
  const estNombre = ['appels', 'sousAgents', 'ctxMax', 'cout', 'jetons'].includes(champ);
  const comparer = (a, b) => {
    if (estNombre) return Number(a[champ] ?? 0) - Number(b[champ] ?? 0);
    if (champ === 'projet') {
      return nomDossier(a.projet).localeCompare(nomDossier(b.projet), locale, { numeric: true });
    }
    if (champ === 'modele') return comparerModele(a.modele, b.modele);
    return String(a[champ] ?? '').localeCompare(String(b[champ] ?? ''), locale);
  };
  const toutesTriees = parCout.slice().sort((a, b) => comparer(a, b) * sens);
  const affichees = parCout.slice(0, 30).sort((a, b) => comparer(a, b) * sens);

  return {
    affichees,
    correspondantes: toutesTriees,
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

// 0 ou absent : aucun sous-agent ; null d'Antigravity : des sous-agents dont les jetons ne sont pas fournis
function jetonsSousAgents(r, ctx) {
  if (ctx.source === 'antigravity' && r.sousAgents === null) return null;
  return Number(r.sousAgents ?? 0);
}

// Cellules d’une ligne du tableau #sessions : une colonne par unité (cc-usd / cc-jet), masquée en CSS selon l’unité.
export function cellulesSession(r, ctx, series) {
  const dossier = ctx.nomDossier ? ctx.nomDossier(r.projet) : String(r.projet ?? '');
  const coupeDossier = tronquerTexte(dossier, MAX_DOSSIER_SESSION, longueurChars);
  const clsDossier = coupeDossier.tronque ? 'cc-dossier cc-lib-tronque' : 'cc-dossier';
  const titreDossier = coupeDossier.tronque ? dossier : '';
  const sousAgents = jetonsSousAgents(r, ctx);
  // Une ancienne table de Claude Code peut ne pas avoir de jetons : case vide, comme avant
  const jetonsAbsents = ctx.source === 'antigravity' ? tr('valeur.nonFournie') : '';
  return [
    [r.session, 'cc-mono'],
    [coupeDossier.texte, clsDossier, null, titreDossier],
    [r.debut, 'cc-hide-narrow cc-muted-cell'],
    [formateurModele(ctx)(r.modele), 'cc-hide-narrow', couleurModele(r.modele, series)],
    [ctx.int(r.appels), 'cc-num'],
    [sousAgents === 0 ? '—' : texteJetons(sousAgents, ctx), 'cc-num cc-hide-narrow'],
    [texteJetons(r.ctxMax, ctx), 'cc-num'],
    [texteCout(r.cout, ctx), 'cc-num cc-usd'],
    [r.jetons == null ? jetonsAbsents : ctx.compact(r.jetons), 'cc-num cc-jet'],
  ];
}

const MOTIF_FORMULE_CSV = /^[\s\u00A0]*[=+\-@\t\r]/;

// Neutralise l’injection de formules tableur (Excel / LibreOffice / Sheets) sur toute chaîne de caractères,
// tout en gardant les vrais nombres finis (y compris négatifs) exploitables dans un tableur.
export function neutraliserFormuleCsv(texte) {
  if (texte == null) return '';
  if (typeof texte === 'number') return Number.isFinite(texte) ? String(texte) : '';
  const brut = String(texte);
  return MOTIF_FORMULE_CSV.test(brut) ? `'${brut}` : brut;
}

export function celluleCsv(valeur) {
  if (valeur == null) return '';
  if (typeof valeur === 'number') return Number.isFinite(valeur) ? String(valeur) : '';
  const texte = neutraliserFormuleCsv(String(valeur));
  if (/[,;"\n\r]/.test(texte)) return `"${texte.replace(/"/g, '""')}"`;
  return texte;
}

export function encoderCsv(entetes, lignes) {
  return [entetes, ...lignes].map(ligne => ligne.map(celluleCsv).join(',')).join('\r\n');
}

function nombreCsv(valeur) {
  if (libelles.vide(valeur) || typeof valeur === 'boolean') return '';
  const n = Number(valeur);
  return Number.isFinite(n) ? n : '';
}

function avecLangueCtx(ctx, fn) {
  const cible = ctx?.langue;
  if (!cible || cible === libelles.langue || !Object.hasOwn(LANGUES, cible)) return fn();
  const langueAvant = libelles.langue;
  const formatsAvant = libelles.formats;
  libelles.langue = cible;
  libelles.formats = LANGUES[cible];
  try {
    return fn();
  } finally {
    libelles.langue = langueAvant;
    libelles.formats = formatsAvant;
  }
}

export function construireCsvPlafond(ctx) {
  return avecLangueCtx(ctx, () => {
    const nomFichier = tr('csv.fichier.plafond');
    const entetes = [
      tr('csv.col.semaine'),
      tr('tip.forfait'),
      tr('tip.100'),
      tr('csv.col.consomme'),
      tr('csv.col.horsPC'),
      tr('csv.col.pctFin'),
      tr('csv.col.plafond'),
      tr('csv.col.plafondSortie'),
    ];
    const table = ctx.table?.('plafondsHebdo');
    const brutes = table?.status === 'ok'
      ? semainesDansPeriode(table.data, ctx.periode, 'semaine', ctx.dernierJour?.())
      : [];
    const lignes = brutes.map(r => [
      r.semaine ?? '',
      forfaitLigne(r),
      libelles.statutHebdo(r),
      nombreCsv(r.consomme),
      nombreCsv(r.horsEstime),
      nombreCsv(r.pctFin),
      nombreCsv(r.plafond),
      nombreCsv(r.sortie),
    ]);
    return { nomFichier, contenu: encoderCsv(entetes, lignes), nbLignes: lignes.length };
  });
}

export function construireCsvPlafondFable(ctx) {
  return avecLangueCtx(ctx, () => {
    const nomFichier = tr('csv.fichier.fable');
    const entetes = [
      tr('csv.col.fenetre'),
      tr('tip.100.fable'),
      tr('csv.col.consomme'),
      tr('csv.col.plafond'),
      tr('csv.col.plafondSortie'),
    ];
    const table = ctx.table?.('plafondsFable');
    const brutes = table?.status === 'ok'
      ? semainesDansPeriode(table.data, ctx.periode, 'semaine', ctx.dernierJour?.())
      : [];
    const lignes = brutes.map(r => [
      r.semaine ?? '',
      libelles.statutFable(r),
      nombreCsv(r.consomme),
      nombreCsv(r.plafond),
      nombreCsv(r.sortie),
    ]);
    return { nomFichier, contenu: encoderCsv(entetes, lignes), nbLignes: lignes.length };
  });
}

export function construireCsvSessions(ctx) {
  return avecLangueCtx(ctx, () => {
    const antigravity = ctx.source === 'antigravity';
    const nomFichier = antigravity ? tr('csv.fichier.sessions.antigravity') : tr('csv.fichier.sessions');
    const entetes = [
      tr('csv.col.session'),
      tr('dossier.anonyme'),
      tr('csv.col.debut'),
      tr('csv.col.modele'),
      tr('csv.col.tarif'),
      tr('csv.col.appels'),
      tr('csv.col.sousAgents'),
      tr('csv.col.ctxMax'),
      tr('csv.col.cout'),
      tr('tip.jetons'),
    ];
    const table = ctx.table?.('sessions');
    const sansTarifSet = modelesSansTarif(ctx);
    const nomDossier = d => (ctx.nomDossier ? ctx.nomDossier(d) : String(d ?? ''));
    const nomModele = formateurModele(ctx);
    // Un null d'Antigravity est écrit en toutes lettres : une case vide se lirait comme un zéro dans un tableur
    const compteur = v => (antigravity && v === null ? tr('valeur.nonFournie') : nombreCsv(v));
    const cout = v => (antigravity && v === null ? tr('valeur.inconnue') : nombreCsv(v));
    const filtre = {
      texte: String(ctx.filtreSessions?.texte ?? ''),
      projet: String(ctx.filtreSessions?.projet ?? ''),
      modele: String(ctx.filtreSessions?.modele ?? ''),
    };
    const brutes = table?.status === 'ok'
      ? filtrerSessions(table.data, {
        periode: ctx.periode,
        dernierJour: ctx.dernierJour?.(),
        filtre,
        tri: ctx.tri,
        champCout: ctx.champ ? ctx.champ() : 'cout',
        locale: ctx.locale ? ctx.locale() : LANGUES[libelles.langue]?.locale,
        nomDossier,
        nomModele,
      }).correspondantes
      : [];
    const lignes = brutes.map(r => [
      r.session ?? '',
      nomDossier(r.projet),
      r.debut ?? '',
      nomModele(r.modele),
      mentionsTarif(r, sansTarifSet).map(([texte]) => texte).join(' ; '),
      nombreCsv(r.appels),
      compteur(jetonsSousAgents(r, ctx)),
      compteur(r.ctxMax),
      cout(r.cout),
      compteur(r.jetons),
    ]);
    return { nomFichier, contenu: encoderCsv(entetes, lignes), nbLignes: lignes.length };
  });
}
