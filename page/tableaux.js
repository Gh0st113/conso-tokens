// Tableaux HTML du tableau de bord : plafonds hebdo, plafonds Fable et 30 sessions les plus coûteuses.
import { libelles } from './libelles.js';
import { dansPeriode, semainesDansPeriode } from './donnees.js';
import { MAX_DOSSIER_SESSION, cellulesSession, horsPC, seriesSemaines } from './graphiques-calcul.js';

export { MAX_DOSSIER_SESSION };

function remplirLigne(ligne, cellules) {
  for (const [val, cls] of cellules) {
    const td = document.createElement('td');
    td.textContent = val;
    if (cls) td.className = cls;
    ligne.append(td);
  }
}

export function dessinerTablePlafond(corpsTableau, ctx) {
  const tablePlafonds = ctx.table('plafondsHebdo');
  corpsTableau.replaceChildren();
  if (tablePlafonds.status !== 'ok') return;
  const lignes = semainesDansPeriode(tablePlafonds.data, ctx.periode, 'semaine', ctx.dernierJour());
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
  if (tableFable.status !== 'ok' || !tableFable.data.length) return;
  const fenetres = semainesDansPeriode(tableFable.data, ctx.periode, 'semaine', ctx.dernierJour());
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

// Les 30 sessions les plus coûteuses sont choisies avant le tri demandé : trier par nom ou par date réordonne
// ces 30 sans en faire entrer d’autres.
export function dessinerTableSessions(corpsTableau, ctx) {
  const tableSessions = ctx.table('sessions');
  corpsTableau.replaceChildren();
  if (tableSessions.status !== 'ok') return;
  const tableSemaines = ctx.table('semaines');
  const series = tableSemaines.status === 'ok' ? seriesSemaines(tableSemaines.data, ctx.enJetons()) : [];

  const top = dansPeriode(tableSessions.data, ctx.periode, 'jourFin', ctx.dernierJour())
    .slice()
    .sort((a, b) => Number(b.cout) - Number(a.cout))
    .slice(0, 30);
  const champ = ctx.tri.champ === 'cout' ? ctx.champ() : ctx.tri.champ;
  const estNombre = ['appels', 'ctxMax', 'cout', 'jetons'].includes(champ);
  const comparer = (a, b) => (
    estNombre
      ? Number(a[champ] ?? 0) - Number(b[champ] ?? 0)
      : String(a[champ] ?? '').localeCompare(String(b[champ] ?? ''), ctx.locale())
  );
  top.sort((a, b) => comparer(a, b) * ctx.tri.sens);

  for (const r of top) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.session;
    for (const [val, cls, puceCouleur, titre] of cellulesSession(r, ctx, series)) {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      if (titre) td.title = titre;
      if (puceCouleur) {
        const puce = document.createElement('span');
        puce.className = 'cc-modele-puce';
        puce.style.background = puceCouleur;
        puce.setAttribute('aria-hidden', 'true');
        td.append(puce, document.createTextNode(val));
      } else {
        td.textContent = val;
      }
      ligne.append(td);
    }
    corpsTableau.append(ligne);
  }
}
