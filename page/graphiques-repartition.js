// Graphiques de répartition : types de jetons, tranches de contexte, projets, modèles et reconstructions du cache.
import { libelles } from './libelles.js';
import { LANGUES, tr } from './dico.js';
import { dansPeriode } from './donnees.js';
import {
  ajouterConnu, calculerSommeReconstructions, couleurModele, couleurSerie, estSansTarif,
  libelleFois, modelesSansTarif, nombreOuNul, seriesCouleurs, texteJetons, texteValeur,
} from './graphiques-calcul.js';
import { dessinerBarresHorizontales } from './graphiques-socle.js';

const trierParUnite = (rows, champ) => rows
  .map(r => ({ ...r, v: nombreOuNul(r[champ]) }))
  .sort((a, b) => b.v - a.v);

// Part du volume et part du coût côte à côte : un type de jeton peut peser lourd dans l’un et peu dans l’autre
// (la lecture du cache, par exemple, coûte bien moins par jeton).
export function dessinerTypes(el, ctx) {
  const d3 = globalThis.d3;
  const tableTypes = ctx.table('types');
  el.replaceChildren();
  if (tableTypes.status !== 'ok') return;
  el.classList.remove('dash-skeleton');

  const somme = new Map();
  for (const r of dansPeriode(tableTypes.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const code = libelles.codeType(r.type);
    const cumul = somme.get(code) ?? { code, jetons: null, cout: null };
    cumul.jetons = ajouterConnu(cumul.jetons, r.jetons);
    cumul.cout = ajouterConnu(cumul.cout, r.cout);
    somme.set(code, cumul);
  }
  const rows = [...somme.values()];
  const horsTotal = r => libelles.HORS_TOTAL.includes(r.code);
  const totalJetons = d3.sum(rows, r => (horsTotal(r) ? 0 : r.jetons)) || 1;
  // Antigravity (#130) ne détaille pas le coût par type : la part du coût n'est alors pas dessinée
  const avecCout = rows.some(r => r.cout !== null);
  const totalCout = d3.sum(rows, r => r.cout) || 1;
  const sep = LANGUES[ctx.langue].sep;

  for (const r of rows) {
    const bloc = document.createElement('div');
    bloc.className = 'cc-split-row';
    const titre = document.createElement('div');
    const jetons = r.jetons === null ? texteJetons(null, ctx) : `${ctx.compact(r.jetons)} ${tr('mot.jetons')}`;
    titre.textContent = `${libelles.type(r.code)}${sep}${jetons}${avecCout ? `, ${ctx.usd(r.cout)}` : ''}`;
    bloc.append(titre);
    if (r.jetons === null || horsTotal(r)) {
      el.append(bloc);
      continue;
    }
    const bars = document.createElement('div');
    bars.className = 'cc-split-bars';
    const paires = [
      [tr('mot.jetons'), r.jetons / totalJetons, couleurSerie(4)],
    ];
    if (avecCout) paires.push([tr('mot.cout'), r.cout / totalCout, couleurSerie(0)]);
    for (const [nom, part, couleur] of paires) {
      const etiquette = document.createElement('span');
      etiquette.textContent = nom;
      const piste = document.createElement('div');
      piste.className = 'cc-bar-track';
      const barre = document.createElement('div');
      barre.className = 'cc-bar';
      // 0,5 % au minimum : une part presque nulle reste visible comme un trait.
      barre.style.width = Math.max(0.5, part * 100) + '%';
      barre.style.background = couleur;
      piste.append(barre);
      const valeur = document.createElement('span');
      valeur.textContent = ctx.pct(part);
      valeur.className = 'cc-num';
      bars.append(etiquette, piste, valeur);
    }
    bloc.append(bars);
    el.append(bloc);
  }
}

// Les tranches de gros contexte sont en couleur critique : ce sont elles que l’objectif de contexte veut limiter.
export function dessinerContexte(el, ctx) {
  const tableContexte = ctx.table('contexte');
  if (tableContexte.status !== 'ok') { el.replaceChildren(); return; }
  el.classList.remove('dash-skeleton');
  const lignes = dansPeriode(tableContexte.data, ctx.periode, 'jour', ctx.dernierJour());
  if (!lignes.length) { el.replaceChildren(); return; }
  const somme = new Map(libelles.TRANCHES.map(t => [t, 0]));
  for (const r of lignes) {
    const code = libelles.codeTranche(r.tranche);
    if (somme.has(code)) somme.set(code, somme.get(code) + Number(r.appels));
  }
  const rows = [...somme].map(([code, appels]) => ({ code, libelle: libelles.tranche(code), appels }));
  const couleurTranche = d => (
    libelles.GROS.includes(d.code) ? 'var(--cds-chart-status-critical)' : couleurSerie(0)
  );
  dessinerBarresHorizontales(el, rows, 'libelle', 'appels', ctx.int, couleurTranche);
}

// Libellés tronqués : un chemin de dossier peut être assez long pour écraser les barres.
export function dessinerProjets(el, ctx) {
  const tableProjets = ctx.table('projets');
  if (tableProjets.status !== 'ok') { el.replaceChildren(); return; }
  const somme = new Map();
  for (const r of dansPeriode(tableProjets.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const cumul = somme.get(r.projet) ?? { projet: r.projet, cout: null, jetons: null };
    cumul.cout = ajouterConnu(cumul.cout, r.cout);
    cumul.jetons = ajouterConnu(cumul.jetons, r.jetons);
    somme.set(r.projet, cumul);
  }
  const nomDossier = d => (ctx.nomDossier ? ctx.nomDossier(d) : String(d ?? ''));
  const rows = trierParUnite([...somme.values()], ctx.champ()).map(r => ({
    ...r,
    libelle: nomDossier(r.projet),
  }));
  const estActif = d => Boolean(ctx.filtreSessions?.projet) && ctx.filtreSessions.projet === d.projet;
  dessinerBarresHorizontales(el, rows, 'libelle', 'v', v => texteValeur(v, ctx), couleurSerie(0), {
    tronquerLibelle: true,
    estActif,
    surClic: d => ctx.choisirProjetSessions?.(d.projet),
  });
}

// Couleurs reprises du graphique des semaines, pour qu’un modèle ait la même couleur partout.
export function dessinerModeles(el, ctx) {
  const tableModeles = ctx.table('modeles');
  if (tableModeles.status !== 'ok') { el.replaceChildren(); return; }
  const series = seriesCouleurs(ctx);
  const sansTarif = modelesSansTarif(ctx);
  const somme = new Map();
  for (const r of dansPeriode(tableModeles.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const cumul = somme.get(r.modele) ?? { modele: r.modele, cout: null, jetons: null, mention: '' };
    cumul.cout = ajouterConnu(cumul.cout, r.cout);
    cumul.jetons = ajouterConnu(cumul.jetons, r.jetons);
    if (r.coutSuppose > 0) cumul.mention = ` · ${tr('prix.suppose')}`;
    if (estSansTarif(r) || sansTarif.has(r.modele)) cumul.mention = ` · ${tr('modele.sansTarif')}`;
    somme.set(r.modele, cumul);
  }
  const nomModele = m => (ctx.nomModele ? ctx.nomModele(m) : m);
  const rows = trierParUnite([...somme.values()], ctx.champ()).map(r => ({
    ...r,
    libelle: `${nomModele(r.modele)}${r.mention}`,
  }));
  const couleur = d => couleurModele(d.modele, series);
  dessinerBarresHorizontales(el, rows, 'libelle', 'v', v => texteValeur(v, ctx), couleur);
}

export function dessinerReconstructions(el, ctx) {
  const somme = calculerSommeReconstructions(ctx);
  if (!somme) { el.replaceChildren(); return; }
  el.classList.remove('dash-skeleton');
  const aDonnees = libelles.FILS.some(f => somme.get(f).get('total').nombre > 0);
  if (!aDonnees) { el.replaceChildren(); return; }
  const rows = libelles.FILS.flatMap(fil => libelles.CAUSES.map(c => {
    const entree = somme.get(fil).get(c);
    const nombre = entree.nombre;
    const motFois = libelleFois(nombre);
    return {
      fil,
      cause: `${libelles.fil(fil)} · ${libelles.cause(c)} (${ctx.int(nombre)} ${motFois})`,
      v: entree[ctx.champ()],
    };
  }));
  const couleurFil = d => (d.fil === 'sousAgent' ? couleurSerie(4) : couleurSerie(0));
  dessinerBarresHorizontales(el, rows, 'cause', 'v', ctx.fmt, couleurFil);
}
