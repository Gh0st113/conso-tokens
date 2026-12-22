// Calculs de la vue Antigravity (#130) : étendue de la période, chiffres clés, modèles, jours, heures, types de jetons,
// dossiers et qualité des données, plus ses exports CSV. Purs : ni DOM ni D3.
// Partout, null veut dire « non fourni » (compteur) ou « inconnu » (coût), jamais 0.
import { tr } from './dico.js';
import { bornesPeriode, dansPeriode, sessionsDansPeriode } from './donnees.js';
import { JOUR_MS, ajouterConnu, encoderCsv, filtrerSessions } from './graphiques-calcul.js';
import { SANS_DOSSIER, comparerModeles } from './antigravity.js';

const instant = jour => Date.parse(jour + 'T12:00:00Z');
const jourPlus = (jour, delta) => new Date(instant(jour) + delta * JOUR_MS).toISOString().slice(0, 10);
const ecartJours = (debut, fin) => Math.round((instant(fin) - instant(debut)) / JOUR_MS);
// 0 = lundi
const jourSemaine = jour => (new Date(instant(jour)).getUTCDay() + 6) % 7;

// Une somme sans aucune réponse est un vrai 0 ; avec des réponses dont aucune n'a la valeur, elle est inconnue
const sommer = (lignes, champ) => (
  lignes.reduce((somme, r) => ajouterConnu(somme, r[champ]), lignes.length ? null : 0)
);
const rapport = (a, b) => (a === null || !b ? null : a / b);

// Jours affichés : la période demandée, sans les jours d'avant la première donnée ni d'après la dernière, qui
// passeraient pour des jours sans activité. null : rien à afficher.
export function etendue(ctx) {
  const premier = ctx.premierJour(), dernier = ctx.dernierJour();
  if (!premier || !dernier) return null;
  const [debutVoulu, finVoulue] = bornesPeriode(ctx.periode, dernier) ?? [premier, dernier];
  const debut = debutVoulu > premier ? debutVoulu : premier;
  const fin = finVoulue < dernier ? finVoulue : dernier;
  return debut > fin ? null : { debut, fin, n: ecartJours(debut, fin) + 1, entiere: debut === debutVoulu };
}

export const modeleFiltre = ctx => String(ctx.filtreSessions?.modele ?? '');
const duModele = (lignes, modele) => (modele ? lignes.filter(r => r.modele === modele) : lignes);

function lignesPeriode(ctx, nom) {
  const table = ctx.table(nom);
  return table.status === 'ok' ? dansPeriode(table.data, ctx.periode, 'jour', ctx.dernierJour()) : [];
}
function sessionsPeriode(ctx) {
  const table = ctx.table('sessions');
  return table.status === 'ok' ? sessionsDansPeriode(table.data, ctx.periode, ctx.dernierJour()) : [];
}
// L'unité que le bouton dollars / jetons n'affiche pas : montrée en second dans les infobulles
const autreChamp = ctx => (ctx.enJetons() ? 'cout' : 'jetons');

// « Du … au … », et la même durée juste avant, seulement si les données la couvrent en entier
export function calculerResume(ctx) {
  const e = etendue(ctx);
  if (!e || ctx.table('modeles').status !== 'ok') return null;
  const modele = modeleFiltre(ctx);
  const debutAvant = jourPlus(e.debut, -e.n);
  const totalEntre = (debut, fin) => sommer(
    duModele(ctx.table('modeles').data, modele).filter(r => r.jour >= debut && r.jour <= fin), ctx.champ(),
  );
  const comparable = e.entiere && debutAvant >= ctx.premierJour();
  return {
    ...e, modele, total: totalEntre(e.debut, e.fin),
    avant: comparable ? totalEntre(debutAvant, jourPlus(e.debut, -1)) : null,
  };
}

// Coût rapporté aux seules réponses et aux seuls jetons dont le prix est connu : sinon la moyenne serait trop basse
const chiffrees = lignes => lignes.filter(r => r.cout !== null);
const coutParMillion = lignes => (
  rapport(sommer(chiffrees(lignes), 'cout'), sommer(chiffrees(lignes), 'jetons') / 1e6)
);
// Dans l'unité affichée ; en jetons, les réponses sans prix comptent, celles sans compteur non
function parReponse(lignes, ctx) {
  if (ctx.enJetons()) {
    const comptees = lignes.filter(r => r.jetons !== null);
    return rapport(sommer(comptees, 'jetons'), sommer(comptees, 'appels'));
  }
  const connues = chiffrees(lignes);
  return rapport(sommer(connues, 'cout'), sommer(connues, 'appels') - sommer(connues, 'appelsSansTarif'));
}

// Contexte relu dans le cache, sur tout ce qui est envoyé au modèle ; lignes sans l'un des deux compteurs écartées
function partRelue(lignes) {
  const completes = lignes.filter(r => r.lectureCache !== null && r.entree !== null);
  const relu = sommer(completes, 'lectureCache');
  return rapport(relu, relu + sommer(completes, 'entree') + (sommer(completes, 'ecritureCache') ?? 0));
}

export function calculerChiffresCles(ctx) {
  const e = etendue(ctx);
  if (!e || ctx.table('modeles').status !== 'ok') return null;
  const modele = modeleFiltre(ctx);
  const toutes = lignesPeriode(ctx, 'modeles');
  const lignes = duModele(toutes, modele);
  const sessions = duModele(sessionsPeriode(ctx), modele);
  const total = sommer(lignes, ctx.champ());
  const joursActifs = new Set(lignes.filter(r => r.appels > 0).map(r => r.jour)).size;
  return {
    modele, cout: sommer(lignes, 'cout'), jetons: sommer(lignes, 'jetons'), appels: sommer(lignes, 'appels'),
    parMillion: coutParMillion(lignes),
    parReponse: parReponse(lignes, ctx),
    parReponseTous: parReponse(toutes, ctx),
    // Une session mêle plusieurs modèles : le total d'un seul modèle divisé par ses sessions ne voudrait rien dire
    parSession: modele ? null : rapport(total, sessions.length),
    sessionsLues: ctx.table('sessions').status === 'ok',
    sessions: sessions.length,
    sessionsAvecSousAgents: sessions.filter(r => r.sousAgents === null || r.sousAgents > 0).length,
    partRelue: partRelue(lignes),
    joursActifs, jours: e.n,
    parJourActif: rapport(total, joursActifs),
    partiel: lignes.some(r => r.appelsSansTarif > 0 || r.appelsIncomplets > 0),
  };
}

const TRANCHES_ETINCELLE = 30;

// Une entrée par modèle de la période, tous affichés même quand l'un d'eux est choisi
export function calculerModeles(ctx) {
  const e = etendue(ctx);
  if (!e) return [];
  const champ = ctx.champ(), choisi = modeleFiltre(ctx);
  const toutes = lignesPeriode(ctx, 'modeles');
  const total = sommer(toutes, champ);
  const parModele = Map.groupBy(toutes, r => r.modele);
  // Modèle choisi mais absent de la période : sa case reste, pour pouvoir le désélectionner
  if (choisi && !parModele.has(choisi)) parModele.set(choisi, []);
  const nbTranches = Math.min(e.n, TRANCHES_ETINCELLE);
  return [...parModele].sort((a, b) => comparerModeles(a[0], b[0])).map(([modele, lignes]) => {
    const etincelle = Array(nbTranches).fill(0);
    for (const r of lignes) etincelle[Math.floor(ecartJours(e.debut, r.jour) * nbTranches / e.n)] += r[champ] ?? 0;
    const valeur = sommer(lignes, champ);
    return {
      modele, valeur, etincelle, part: rapport(valeur, total),
      cout: sommer(lignes, 'cout'), jetons: sommer(lignes, 'jetons'), appels: sommer(lignes, 'appels'),
      sortie: sommer(lignes, 'sortie'), parReponse: parReponse(lignes, ctx),
      suppose: lignes.some(r => r.coutSuppose > 0), sansTarif: lignes.some(r => r.appelsSansTarif > 0),
    };
  });
}

// Un jour sans réponse a sa colonne vide : sans elle, l'axe rapprocherait deux dates éloignées
export function calculerJours(ctx) {
  const e = etendue(ctx);
  const lignes = duModele(lignesPeriode(ctx, 'modeles'), modeleFiltre(ctx));
  if (!e || !lignes.length) return { modeles: [], jours: [] };
  const parJour = Map.groupBy(lignes, r => r.jour);
  const jours = Array.from({ length: e.n }, (_, i) => {
    const jour = jourPlus(e.debut, i);
    const duJour = (parJour.get(jour) ?? []).toSorted((a, b) => comparerModeles(a.modele, b.modele));
    return {
      jour, total: sommer(duJour, ctx.champ()), autre: sommer(duJour, autreChamp(ctx)),
      appels: sommer(duJour, 'appels'),
      parts: duJour.map(r => ({ modele: r.modele, v: r[ctx.champ()] })),
    };
  });
  return { modeles: [...new Set(lignes.map(r => r.modele))].sort(comparerModeles), jours };
}

export const HEURES_PAR_TRANCHE = 2;
const NB_TRANCHES = 24 / HEURES_PAR_TRANCHE;
const TRANCHES_PAR_MOMENT = NB_TRANCHES / 4;
// Au-delà, une colonne par jour serait trop étroite pour être lue : une colonne par semaine
const MAX_COLONNES_JOURS = 120;
const colonneVide = () => Array.from({ length: NB_TRANCHES }, () => ({ v: 0, autre: 0, appels: 0 }));

function ajouterCase(cellule, r, champs, diviseur = 1) {
  const vierge = !cellule.appels;
  for (const [cle, champ] of Object.entries(champs)) {
    const valeur = r[champ] === null ? null : r[champ] / diviseur;
    cellule[cle] = ajouterConnu(vierge ? null : cellule[cle], valeur);
  }
  cellule.appels += r.appels / diviseur;
}

// Cases de deux heures : par date (ou par semaine) et en moyenne par jour de semaine. v null : coût inconnu ;
// autre : la même case dans l'autre unité.
export function calculerHeures(ctx) {
  const e = etendue(ctx);
  const lignes = duModele(lignesPeriode(ctx, 'heures'), modeleFiltre(ctx));
  if (!e || !lignes.length) return null;
  const champ = ctx.champ(), champs = { v: champ, autre: autreChamp(ctx) };
  const parSemaine = e.n > MAX_COLONNES_JOURS;
  const decalage = jourSemaine(e.debut); // première semaine entamée
  const rang = jour => {
    const n = ecartJours(e.debut, jour);
    return parSemaine ? Math.floor((n + decalage) / 7) : n;
  };
  const colonnes = Array.from({ length: rang(e.fin) + 1 }, (_, i) => {
    if (!parSemaine) return { debut: jourPlus(e.debut, i), fin: jourPlus(e.debut, i), cases: colonneVide() };
    const lundi = jourPlus(e.debut, i * 7 - decalage), dimanche = jourPlus(lundi, 6);
    return {
      debut: lundi < e.debut ? e.debut : lundi, fin: dimanche > e.fin ? e.fin : dimanche, cases: colonneVide(),
    };
  });
  const occurrences = Array(7).fill(0);
  for (let i = 0; i < e.n; i++) occurrences[(decalage + i) % 7]++;
  const semaine = Array.from({ length: 7 }, colonneVide);
  const moments = Array(4).fill(0);
  for (const r of lignes) {
    const tranche = Math.floor(r.heure / HEURES_PAR_TRANCHE), js = jourSemaine(r.jour);
    ajouterCase(colonnes[rang(r.jour)].cases[tranche], r, champs);
    ajouterCase(semaine[js][tranche], r, champs, occurrences[js]);
    moments[Math.floor(tranche / TRANCHES_PAR_MOMENT)] += r[champ] ?? 0;
  }
  const total = moments.reduce((a, b) => a + b, 0), plus = Math.max(...moments);
  return {
    parSemaine, colonnes, semaine,
    charge: total > 0 ? { moment: moments.indexOf(plus), part: plus / total } : null,
  };
}

// Réflexion hors du total : rien ne dit si la sortie la contient déjà
const TYPES = ['lectureCache', 'entree', 'ecritureCache', 'sortie', 'reflexion'];
export function calculerTypes(ctx, modele = modeleFiltre(ctx)) {
  const lignes = duModele(lignesPeriode(ctx, 'modeles'), modele);
  if (!lignes.length) return [];
  const total = sommer(lignes, 'jetons');
  return TYPES.map(code => {
    const jetons = sommer(lignes, code), horsTotal = code === 'reflexion';
    return { code, jetons, horsTotal, part: horsTotal ? null : rapport(jetons, total) };
  });
}

// Tous modèles confondus : la table des dossiers ne connaît pas le modèle
export function calculerDossiers(ctx) {
  const parProjet = Map.groupBy(lignesPeriode(ctx, 'projets'), r => r.projet);
  return [...parProjet].map(([projet, lignes]) => ({ projet, v: sommer(lignes, ctx.champ()) }))
    .sort((a, b) => (b.v ?? -1) - (a.v ?? -1));
}

// Ce qui est compté à part, supposé ou absent, tous modèles confondus
export function calculerQualite(ctx) {
  const jours = lignesPeriode(ctx, 'jours'), modeles = lignesPeriode(ctx, 'modeles');
  const compactages = lignesPeriode(ctx, 'compactages');
  const lu = nom => ctx.table(nom).status === 'ok';
  const nomsDe = champ => [...new Set(modeles.filter(r => r[champ] > 0).map(r => r.modele))].sort(comparerModeles);
  return {
    compactages: lu('compactages') ? sommer(compactages, 'appels') : null,
    jetonsCompactages: lu('compactages') ? sommer(compactages, 'jetons') : null,
    coutSuppose: lu('jours') ? sommer(jours, 'coutSuppose') : null, modelesSupposes: nomsDe('coutSuppose'),
    sansTarif: lu('jours') ? sommer(jours, 'appelsSansTarif') : null, modelesSansTarif: nomsDe('appelsSansTarif'),
    incomplets: lu('jours') ? sommer(jours, 'appelsIncomplets') : null,
    sansDossier: lu('sessions')
      ? sessionsPeriode(ctx).filter(r => r.projet === SANS_DOSSIER).length : null,
  };
}

// Date de début dans le fuseau des données, telle qu'elle est affichée
export function dateSession(r, ctx) {
  const debut = new Date(`${String(r.debut).replace(' ', 'T')}Z`);
  return Number.isNaN(debut.getTime()) ? String(r.debut ?? '') : ctx.dateHeureParis(debut, ctx.annees().length > 1);
}

export function lireSessions(ctx) {
  const table = ctx.table('sessions');
  if (table.status !== 'ok') return null;
  const { texte = '', projet = '', modele = '' } = ctx.filtreSessions ?? {};
  return filtrerSessions(table.data, {
    periode: ctx.periode, dernierJour: ctx.dernierJour(), filtre: { texte, projet, modele }, tri: ctx.tri,
    // Coût et jetons ont chacun leur colonne : c'est choisirUnite (app.js) qui passe le tri de l'une à l'autre
    champCout: 'cout', locale: ctx.locale(), nomDossier: ctx.nomDossier, nomModele: ctx.nomModele,
    // Ce qui est à l'écran, plus la date au format AAAA-MM-JJ ; jamais l'heure UTC du fichier, qui n'est pas affichée
    dateAffichee: r => `${dateSession(r, ctx)} ${r.jour ?? ''}`,
  });
}

// Ce qui rend le coût d'une session incertain : [texte, grave]
export function mentionsSession(r) {
  const mentions = [];
  if (r.cout === null && r.appelsSansTarif > 0) mentions.push([tr('modele.sansTarif'), true]);
  if (r.partiel) mentions.push([tr('cout.partiel'), true]);
  if (r.coutSuppose > 0) mentions.push([tr('prix.suppose'), false]);
  return mentions;
}

// Dans un tableur, une case vide se lirait comme un zéro : null est écrit en toutes lettres
const compteurCsv = v => (v == null ? tr('valeur.nonFournie') : Number(v));
const coutCsv = v => (v == null ? tr('valeur.inconnue') : Number(v));
const entetesJetons = () => [
  tr('csv.col.entree'), tr('csv.col.ecritureCache'), tr('csv.col.lectureCache'), tr('csv.col.sortie'),
  tr('csv.col.reflexion'),
];
const detailJetons = r => (
  [r.entree, r.ecritureCache, r.lectureCache, r.sortie, r.reflexion].map(compteurCsv)
);

export function construireCsvSessionsAntigravity(ctx) {
  const entetes = [
    tr('csv.col.session'), tr('dossier.anonyme'), tr('csv.col.debut'), tr('csv.col.modele'), tr('csv.col.tarif'),
    tr('tip.reponses'), tr('csv.col.sousAgents'), tr('csv.col.ctxMax'), tr('csv.col.cout'), tr('tip.jetons'),
    ...entetesJetons(),
  ];
  const lignes = (lireSessions(ctx)?.correspondantes ?? []).map(r => [
    r.session, ctx.nomDossier(r.projet), r.debut, ctx.nomModele(r.modele),
    mentionsSession(r).map(([texte]) => texte).join(' ; '),
    compteurCsv(r.appels), compteurCsv(r.sousAgents), compteurCsv(r.ctxMax), coutCsv(r.cout), compteurCsv(r.jetons),
    ...detailJetons(r),
  ]);
  return {
    nomFichier: tr('csv.fichier.sessions.antigravity'), contenu: encoderCsv(entetes, lignes), nbLignes: lignes.length,
  };
}

// Détail montré au survol des graphiques des jours et des heures, avec le même filtre de modèle
function construireCsvDetail(ctx, nomTable, nomFichier, avecHeure) {
  const entetes = [
    tr('csv.col.jour'), ...(avecHeure ? [tr('csv.col.heure')] : []), tr('csv.col.modele'), tr('tip.reponses'),
    tr('csv.col.cout'), tr('tip.jetons'), ...entetesJetons(),
  ];
  const lignes = duModele(lignesPeriode(ctx, nomTable), modeleFiltre(ctx)).map(r => [
    r.jour, ...(avecHeure ? [r.heure] : []), ctx.nomModele(r.modele), compteurCsv(r.appels), coutCsv(r.cout),
    compteurCsv(r.jetons), ...detailJetons(r),
  ]);
  return { nomFichier, contenu: encoderCsv(entetes, lignes), nbLignes: lignes.length };
}
export const construireCsvJours = ctx => (
  construireCsvDetail(ctx, 'modeles', tr('csv.fichier.jours.antigravity'), false)
);
export const construireCsvHeures = ctx => (
  construireCsvDetail(ctx, 'heures', tr('csv.fichier.heures.antigravity'), true)
);
