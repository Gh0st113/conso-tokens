// Tableaux HTML du tableau de bord : plafonds hebdo, plafonds Fable et 30 sessions les plus coûteuses.
import { libelles } from './libelles.js';
import { tr } from './dico.js';
import { semainesDansPeriode } from './donnees.js';
import {
  MAX_DOSSIER_SESSION, cellulesSession, estSansTarif, filtrerSessions,
  formaterCompteSessions, horsPC, modelesSansTarif, seriesSemaines,
} from './graphiques-calcul.js';

export { MAX_DOSSIER_SESSION };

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

// nomModele : la vue Antigravity (#130) affiche un nom lisible, la valeur du filtre reste le code du modèle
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
  synchroniserBoutonCsv('sessions', res.totalFiltre > 0);
}

// Les filtres s’appliquent avant la coupe aux 30 plus coûteuses ; le tri demandé réordonne ces <= 30 lignes.
export function dessinerTableSessions(corpsTableau, ctx) {
  const tableSessions = ctx.table('sessions');
  corpsTableau.replaceChildren();
  if (tableSessions.status !== 'ok') {
    synchroniserBoutonCsv('sessions', false);
    synchroniserRecherche(ctx.filtreSessions);
    return;
  }
  const tableSemaines = ctx.table('semaines');
  const series = tableSemaines.status === 'ok' ? seriesSemaines(tableSemaines.data, ctx.enJetons()) : [];
  const sansTarifSet = modelesSansTarif(ctx);
  const nomDossier = d => (ctx.nomDossier ? ctx.nomDossier(d) : String(d ?? ''));
  const filtre = {
    texte: String(ctx.filtreSessions?.texte ?? ''),
    projet: String(ctx.filtreSessions?.projet ?? ''),
    modele: String(ctx.filtreSessions?.modele ?? ''),
  };
  const res = filtrerSessions(tableSessions.data, {
    periode: ctx.periode,
    dernierJour: ctx.dernierJour(),
    filtre,
    tri: ctx.tri,
    champCout: ctx.champ(),
    locale: ctx.locale(),
    nomDossier,
  });
  synchroniserOutilsSessions(res, filtre, ctx, nomDossier);

  if (res.filtreActif && !res.affichees.length && tableSessions.data.length) {
    const ligne = document.createElement('tr');
    const td = document.createElement('td');
    td.setAttribute('colspan', '9');
    td.className = 'cc-muted cc-sessions-vide';
    td.textContent = tr('sessions.aucune');
    ligne.append(td);
    corpsTableau.append(ligne);
    return;
  }

  for (const r of res.affichees) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.session;
    const nonTarife = estSansTarif(r) || sansTarifSet.has(r.modele);
    const cellules = cellulesSession(r, ctx, series);
    cellules.forEach(([val, cls, puceCouleur, titre], indice) => {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      if (titre) td.title = titre;
      if (puceCouleur) {
        const puce = document.createElement('span');
        puce.className = 'cc-modele-puce';
        puce.style.background = puceCouleur;
        puce.setAttribute('aria-hidden', 'true');
        td.append(puce, document.createTextNode(val));
        if (nonTarife) {
          const pastille = document.createElement('span');
          pastille.className = 'cc-pastille cc-ko cc-sans-tarif';
          pastille.textContent = tr('modele.sansTarif');
          td.append(pastille);
        }
      } else if (indice === 0 && nonTarife) {
        td.append(document.createTextNode(val));
        const pastille = document.createElement('span');
        pastille.className = 'cc-pastille cc-ko cc-sans-tarif cc-only-narrow';
        pastille.textContent = tr('modele.sansTarif');
        td.append(pastille);
      } else {
        td.textContent = val;
      }
      ligne.append(td);
    });
    corpsTableau.append(ligne);
  }
}
