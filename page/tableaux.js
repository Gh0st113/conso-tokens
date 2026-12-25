// Tableaux des plafonds, et outils du tableau des sessions : filtres, compte affiché, boutons CSV.
import { libelles } from './libelles.js';
import { multiAnnees, tr } from './dico.js';
import { semainesDansPeriode } from './donnees.js';
import { formaterCompteSessions, horsPC, nombreOuNul } from './graphiques-calcul.js';
import { lignesResetsSemaine } from './graphiques-tendances.js';
import { noeud, sortieEcrite } from './vue-outils.js';

function remplirLigne(ligne, cellules) {
  for (const [val, cls] of cellules) {
    const td = document.createElement('td');
    td.textContent = val;
    if (cls) td.className = cls;
    ligne.append(td);
  }
}

export function synchroniserBoutonCsv(cible, actif) {
  const doc = globalThis.document;
  if (!doc?.querySelectorAll) return;
  for (const btn of doc.querySelectorAll(`[data-csv="${cible}"]`)) {
    btn.disabled = !actif;
  }
}

// Semaines dont le détail est ouvert : gardées quand le tableau est redessiné (unité, tri, largeur, langue)
const semainesOuvertes = new Set();
const SANS_VALEUR = '—';
const TRI_PLAFOND_DEFAUT = { champ: 'semaine', sens: -1 };

// Trier par état, c'est trier par % atteint ; « non mesurable » et « sans relevé » n'en ont pas
function pctEtat(r) {
  if (libelles.atteint(r)) return 100;
  return r.etat === 'depasse' ? null : nombreOuNul(r.pct);
}
const consommePlafond = (r, ctx) => nombreOuNul(ctx.enJetons() ? r.consommeSortie : r.consomme);
const valeurDuPlafond = (r, ctx) => nombreOuNul(ctx.enJetons() ? r.sortie : r.plafond);
const VALEURS_TRI_PLAFOND = {
  semaine: r => r.semaine, etat: pctEtat, consomme: consommePlafond, plafond: valeurDuPlafond,
  horsPC: r => nombreOuNul(r.horsEstime),
};

// Une valeur inconnue reste en bas dans les deux sens ; à égalité, la semaine la plus récente d'abord
export function trierPlafonds(lignes, { champ, sens }, ctx) {
  const lire = VALEURS_TRI_PLAFOND[champ] ?? VALEURS_TRI_PLAFOND.semaine;
  const recente = (a, b) => (a.semaine < b.semaine ? 1 : -1);
  return [...lignes].sort((a, b) => {
    const va = lire(a, ctx), vb = lire(b, ctx);
    if (va === vb) return recente(a, b);
    if (va === null) return 1;
    if (vb === null) return -1;
    return (va < vb ? -1 : 1) * sens;
  });
}

const instantUtc = iso => new Date(`${iso}:00Z`);
const fourchettePlafond = (r, ecrire) => (libelles.vide(r.fourchetteMin) ? '' : libelles.plage(
  ecrire(Number(r.fourchetteMin)), libelles.vide(r.fourchetteMax) ? null : ecrire(Number(r.fourchetteMax)),
));

// Ce que la ligne ne montre pas : [nom, valeur], sans les champs vides
function detailsPlafond(r, ctx, multi) {
  const enJetons = ctx.enJetons(), sortie = nombreOuNul(r.sortie), plafond = nombreOuNul(r.plafond);
  const borne = nombreOuNul(enJetons ? r.borneBasseSortie : r.borneBasse);
  const consommeSortie = nombreOuNul(r.consommeSortie), credits = nombreOuNul(r.coutCredits);
  const siVu = (v, formater) => (v === null ? '' : formater(v));
  // Crédits dans les deux unités : le consommé juste au-dessus est tantôt en dollars, tantôt en jetons
  const creditsSortie = siVu(nombreOuNul(r.sortieCredits), v => ` (${sortieEcrite(v, ctx)})`);
  const details = lignesResetsSemaine(r.semaine, ctx, multi).map(([, nom, valeur]) => [nom, valeur]);
  if (!libelles.vide(r.coupeeDepuis)) {
    details.push([tr('detail.segment'), ctx.dateHeureParis(instantUtc(r.coupeeDepuis), multi)]);
  }
  const fourchette = fourchettePlafond(r, ctx.usd);
  details.push(
    // La pastille abrège : ici, pourquoi « non mesurable » et le % lu. Un reset sans heure est déjà dit plus haut.
    [tr('tip.100'), r.etat === 'reset' ? '' : libelles.etatSeul(r)],
    [tr('detail.fourchette'), libelles.incertaine(r) ? `${fourchette} (${tr('detail.incertaine')})` : fourchette],
    [tr('tip.plafond'), plafond === null && borne !== null ? `${tr('tip.au.moins')} ${ctx.fmt(borne)}` : ''],
    enJetons ? [tr('detail.plafondUsd'), siVu(plafond, ctx.usd)]
      : [tr('detail.plafondSortie'), siVu(sortie, ctx.compact)],
    enJetons ? [tr('tip.consomme.usd'), ctx.usd(Number(r.consomme))]
      : [tr('tip.consomme.sortie'), siVu(consommeSortie, ctx.compact)],
    [tr('tip.credits'), credits > 0 ? ctx.usd(credits) + creditsSortie : ''],
    [tr('tip.horsPC'), horsPC(r, ctx)],
    [tr('tip.forfait'), libelles.vide(r.forfait) ? '' : r.forfait],
    [tr('tip.promo'), libelles.promo(r)],
    [tr('detail.indicatif'), libelles.vide(r.indicatifA) ? '' : `${r.indicatifDe} → ${r.indicatifA}`],
  );
  return details.filter(([, valeur]) => valeur);
}

// Consommé (barre) et plafond (trait), à la même échelle pour toutes les lignes affichées
function barrePlafond(consomme, plafond, max) {
  const part = v => `${Math.min(1, v / max) * 100}%`;
  const barre = noeud('i', 'cc-plafond-conso');
  barre.style.width = part(consomme ?? 0);
  const piste = noeud('div', 'cc-plafond-piste', barre);
  if (plafond !== null) {
    const trait = noeud('i', 'cc-plafond-trait');
    trait.style.left = part(plafond);
    piste.append(trait);
  }
  return piste;
}

const cellule = (classe, ...enfants) => noeud('td', classe, ...enfants);
const petit = texte => noeud('small', 'cc-plafond-note', texte);

function lignesPlafond(r, ctx, { max, multi, surligner }) {
  const etat = libelles.etatHebdo(r), consomme = consommePlafond(r, ctx), plafond = valeurDuPlafond(r, ctx);
  const bouton = noeud('button', 'cc-plafond-ouvrir', ctx.jourCourt(r.semaine, multi));
  const id = `detail-plafond-${r.semaine}`;
  bouton.setAttribute('type', 'button');
  bouton.setAttribute('aria-controls', id);
  const reset = libelles.vide(r.coupeePremier) ? []
    : [petit(libelles.resetLe(ctx.jourCourt(ctx.jourParis(instantUtc(r.coupeePremier)), multi)))];
  // Connue en dollars seulement : en jetons, même conversion que le plafond, qui vient de la même mesure
  const convertir = v => (ctx.enJetons() ? Math.round(v * plafond / Number(r.plafond)) : v);
  const ecrite = plafond && Number(r.plafond) ? fourchettePlafond(r, v => ctx.fmt(convertir(v))) : '';
  // Deux bornes écrites comme le plafond ne diraient rien de plus que lui
  const fourchette = ecrite === libelles.plage(ctx.fmt(plafond), ctx.fmt(plafond)) ? '' : ecrite;
  const hors = nombreOuNul(r.horsEstime);
  const ligne = noeud('tr', 'cc-plafond-ligne',
    cellule('', bouton, ...(etat.enCours ? [petit(tr('en.cours'))] : [])),
    cellule('', noeud('span', `cc-pastille cc-${etat.ton}`, etat.texte), ...reset),
    cellule('cc-plafond-large', barrePlafond(consomme, plafond, max)),
    cellule('cc-num', consomme === null ? SANS_VALEUR : ctx.fmt(consomme)),
    cellule('cc-num', noeud('b', '', plafond === null ? SANS_VALEUR : ctx.fmt(plafond)),
      ...(fourchette ? [petit(fourchette)] : [])),
    cellule('cc-num cc-hide-narrow', hors === null ? SANS_VALEUR : `≈ ${ctx.dec(hors)} ${tr('tip.pts')}`));
  ligne.dataset.key = r.semaine;

  const contenu = noeud('td', '', noeud('dl', 'cc-plafond-detail', ...detailsPlafond(r, ctx, multi)
    .map(([nom, valeur]) => noeud('div', '', noeud('dt', '', nom), noeud('dd', '', valeur)))));
  contenu.colSpan = 6;
  const detail = noeud('tr', 'cc-plafond-suite', contenu);
  detail.id = id;

  const montrer = ouvert => {
    detail.hidden = !ouvert;
    bouton.setAttribute('aria-expanded', String(ouvert));
  };
  montrer(semainesOuvertes.has(r.semaine));
  // Le clic du bouton (souris, Entrée, Espace) remonte jusqu'ici : un seul écouteur pour toute la ligne
  ligne.addEventListener('click', ev => {
    // Texte sélectionné à la souris pour le copier : ce n'est pas un clic. detail vaut 0 au clavier, où une sélection
    // faite ailleurs dans la page ne doit rien bloquer.
    if (ev.detail && String(globalThis.getSelection?.() ?? '')) return;
    if (!semainesOuvertes.delete(r.semaine)) semainesOuvertes.add(r.semaine);
    montrer(semainesOuvertes.has(r.semaine));
  });
  for (const type of ['pointerenter', 'focusin']) ligne.addEventListener(type, () => surligner(r.semaine, true));
  for (const type of ['pointerleave', 'focusout']) ligne.addEventListener(type, () => surligner(r.semaine, false));
  return [ligne, detail];
}

export function dessinerTablePlafond(corpsTableau, ctx) {
  const tablePlafonds = ctx.table('plafondsHebdo');
  corpsTableau.replaceChildren();
  if (tablePlafonds.status !== 'ok') {
    synchroniserBoutonCsv('plafond', false);
    return;
  }
  const lignes = semainesDansPeriode(tablePlafonds.data, ctx.periode, 'semaine', ctx.dernierJour());
  synchroniserBoutonCsv('plafond', lignes.length > 0);
  const max = Math.max(...lignes.flatMap(r => [consommePlafond(r, ctx) ?? 0, valeurDuPlafond(r, ctx) ?? 0])) || 1;
  const multi = multiAnnees(lignes.map(r => r.semaine));
  // Même semaine sur le graphique au-dessus ; cherchée au survol, car il peut avoir été redessiné entre-temps
  const surligner = (semaine, actif) => {
    for (const zone of corpsTableau.closest?.('.cc-card')?.querySelectorAll('[data-semaine]') ?? []) {
      zone.classList.toggle('cc-semaine-survolee', actif && zone.dataset.semaine === semaine);
    }
  };
  for (const r of trierPlafonds(lignes, ctx.triPlafond ?? TRI_PLAFOND_DEFAUT, ctx)) {
    corpsTableau.append(...lignesPlafond(r, ctx, { max, multi, surligner }));
  }
}

export function dessinerTablePlafondFable(corpsTableau, ctx) {
  const tableFable = ctx.table('plafondsFable');
  corpsTableau.replaceChildren();
  if (tableFable.status !== 'ok' || !tableFable.data.length) {
    synchroniserBoutonCsv('plafondFable', false);
    return;
  }
  const fenetres = semainesDansPeriode(tableFable.data, ctx.periode, 'semaine', ctx.dernierJour());
  synchroniserBoutonCsv('plafondFable', fenetres.length > 0);
  const multi = multiAnnees(fenetres.map(r => r.semaine));
  for (const r of fenetres) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.debutFenetre || r.semaine;
    remplirLigne(ligne, [
      [r.semaine],
      [libelles.statutFable(r, iso => ctx.dateHeureParis(instantUtc(iso), multi))],
      [ctx.usd(Number(r.consomme)), 'cc-num'],
      [r.plafond == null ? '' : ctx.usd(Number(r.plafond)), 'cc-num'],
      [r.sortie == null ? '' : ctx.compact(Number(r.sortie)), 'cc-num cc-hide-narrow'],
    ]);
    corpsTableau.append(ligne);
  }
}

function remplirSelectFiltre(sel, libelleTous, valeurs, valeurCourante, {
  formater = v => v,
  cleOption = v => v,
} = {}) {
  const optTous = document.createElement('option');
  optTous.value = '';
  optTous.textContent = libelleTous;
  const options = valeurs.map(v => {
    const opt = document.createElement('option');
    opt.value = cleOption(v);
    opt.textContent = formater(v);
    return opt;
  });
  sel.replaceChildren(optTous, ...options);
  sel.value = valeurCourante ? cleOption(valeurCourante) : '';
  if (valeurCourante) sel.dataset.actif = 'true';
  else delete sel.dataset.actif;
}

// À appeler aussi quand la table est illisible : « Masquer dossiers » efface le texte cherché, qui peut être un nom
export function synchroniserRecherche(filtre) {
  for (const input of globalThis.document?.querySelectorAll?.('[data-sessions-recherche]') ?? []) {
    const texte = filtre?.texte ?? '';
    if (input.value !== texte) input.value = texte;
  }
}

// nomModele : nom lisible, alors que la valeur du filtre reste le code du modèle
export function synchroniserOutilsSessions(res, filtre, ctx, nomDossier, nomModele = m => m) {
  const doc = globalThis.document;
  if (!doc?.querySelectorAll) return;
  const cleDossier = d => (ctx.cleDossier ? ctx.cleDossier(d) : String(d ?? ''));
  for (const sel of doc.querySelectorAll('[data-sessions-projet]')) {
    remplirSelectFiltre(sel, tr('sessions.projet.tous'), res.projets, filtre.projet, {
      formater: nomDossier,
      cleOption: cleDossier,
    });
  }
  for (const sel of doc.querySelectorAll('[data-sessions-modele]')) {
    remplirSelectFiltre(sel, tr('sessions.modele.tous'), res.modeles, filtre.modele, {
      formater: nomModele,
    });
  }
  synchroniserRecherche(filtre);
  const compte = formaterCompteSessions(res, ctx);
  for (const el of doc.querySelectorAll('[data-sessions-compte]')) {
    el.textContent = compte;
  }
  for (const btn of doc.querySelectorAll('[data-sessions-reset]')) {
    btn.hidden = !res.filtreActif;
  }
}
