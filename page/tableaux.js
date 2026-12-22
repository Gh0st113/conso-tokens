// Tableaux des plafonds, et outils du tableau des sessions : filtres, compte affiché, boutons CSV.
import { libelles } from './libelles.js';
import { tr } from './dico.js';
import { semainesDansPeriode } from './donnees.js';
import { formaterCompteSessions, horsPC } from './graphiques-calcul.js';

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

export function dessinerTablePlafond(corpsTableau, ctx) {
  const tablePlafonds = ctx.table('plafondsHebdo');
  corpsTableau.replaceChildren();
  if (tablePlafonds.status !== 'ok') {
    synchroniserBoutonCsv('plafond', false);
    return;
  }
  const lignes = semainesDansPeriode(tablePlafonds.data, ctx.periode, 'semaine', ctx.dernierJour());
  synchroniserBoutonCsv('plafond', lignes.length > 0);
  for (const r of lignes) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.semaine;
    remplirLigne(ligne, [
      [r.semaine],
      [libelles.statutHebdo(r)],
      [ctx.usd(Number(r.consomme)), 'cc-num'],
      [horsPC(r, ctx), 'cc-num cc-hide-narrow'],
      [r.plafond == null ? '' : ctx.usd(Number(r.plafond)), 'cc-num'],
      [r.sortie == null ? '' : ctx.compact(Number(r.sortie)), 'cc-num cc-hide-narrow'],
    ]);
    corpsTableau.append(ligne);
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
  for (const r of fenetres) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.debutFenetre || r.semaine;
    remplirLigne(ligne, [
      [r.semaine],
      [libelles.statutFable(r)],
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
