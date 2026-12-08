// Chargement des tables exportées (chemins relatifs, sans cache), calculs dérivés et API locale de mise à jour.
// Module ESM pur hors fetch (sans DOM ni window), testable directement sous Node.
import { libelles } from './libelles.js';

const JOUR_MS = 86_400_000;
const NOM_TABLE = /^[a-zA-Z0-9_-]+$/;
const NOMS_INTERDITS = new Set(['__proto__', 'constructor', 'prototype']);

// Liste de repli si export/_tables.json manque (inclut resets et forfaits).
export const TABLES_DEFAUT = Object.freeze([
  'contexte', 'forfaits', 'jours', 'modeles', 'pentes', 'plafonds5h', 'plafondsFable', 'plafondsHebdo',
  'projets', 'reconstructions', 'reglages', 'resets', 'semaines', 'sessions', 'types',
]);

async function lireJson(url, fetchFn) {
  const reponse = await fetchFn(url, { cache: 'no-store' });
  const gen = reponse.headers ? reponse.headers.get('X-Conso-Gen') : null;
  if (!reponse.ok) return { ok: false, gen, data: [] };
  const data = await reponse.json();
  const valide = Array.isArray(data);
  return { ok: valide, gen, data: valide ? data : [] };
}

async function chargerLotInterne(fetchFn, tentative) {
  let noms = TABLES_DEFAUT;
  let genRef = null;
  try {
    const manifeste = await lireJson('export/_tables.json', fetchFn);
    genRef = manifeste.gen;
    if (manifeste.ok && manifeste.data.length) {
      const valides = manifeste.data.filter(
        n => typeof n === 'string' && NOM_TABLE.test(n) && !NOMS_INTERDITS.has(n),
      );
      if (valides.length) noms = [...new Set(valides)];
    }
  } catch {
    // Repli silencieux sur TABLES_DEFAUT si _tables.json est absent ou illisible.
  }

  const reponses = await Promise.all(noms.map(async nom => {
    try {
      const res = await lireJson(`export/${nom}.json`, fetchFn);
      return { nom, ...res };
    } catch {
      return { nom, ok: false, gen: null, data: [] };
    }
  }));

  // En cas de mise à jour glissée entre deux GET, la génération change : relancer une fois pour un lot cohérent.
  // Les null (mode statique sans X-Conso-Gen) sont ignorés pour ne pas relancer à tort.
  const genObservees = new Set([genRef, ...reponses.map(r => r.gen)].filter(Boolean));
  if (genObservees.size > 1 && tentative < 1) return chargerLotInterne(fetchFn, tentative + 1);

  const brutes = Object.create(null);
  for (const r of reponses) {
    brutes[r.nom] = r.ok ? { status: 'ok', data: r.data } : { status: 'error', data: [] };
  }
  return brutes;
}

export function chargerLot(fetchFn = fetch) {
  return chargerLotInterne(fetchFn, 0);
}

// Lignes dont le champ `jour` (AAAA-MM-JJ, heure de Paris) tombe dans la période choisie.
// Fin de période = max de `ref` (`jour` par défaut, `jourFin` pour les sessions).
export function dansPeriode(rows, periode, ref = 'jour') {
  if (periode === 'tout' || !rows.length) return rows;
  const dernier = rows.reduce((m, r) => {
    const val = String(r[ref] ?? '');
    return val > m ? val : m;
  }, '');
  const t = Date.parse(dernier + 'T12:00:00Z');
  if (!Number.isFinite(t)) return rows;
  const borne = new Date(t - (Number(periode) - 1) * JOUR_MS).toISOString().slice(0, 10);
  return rows.filter(r => r.jour >= borne);
}

function lireTable(brutes, nom) {
  const entree = brutes?.[nom];
  if (Array.isArray(entree)) return { ok: true, data: entree };
  if (entree && entree.status === 'ok' && Array.isArray(entree.data)) {
    return { ok: true, data: entree.data };
  }
  return { ok: false, data: [] };
}

function deriver(brutes, nom, fn) {
  const table = lireTable(brutes, nom);
  if (!table.ok) return { status: 'error', data: [] };
  // Une ligne malformée ne doit faire tomber que cette table dérivée, pas tout le chargement de la page
  try {
    return { status: 'ok', data: fn(table.data) };
  } catch (e) {
    console.error(`table dérivée de « ${nom} »`, e);
    return { status: 'error', data: [] };
  }
}

// Calcule les 5 tables dérivées (totaux, semCourante, partOpus, grosContexte, ctxPeriodes).
export function calculerDerives(brutes) {
  const totaux = deriver(brutes, 'semaines', semaines => [{
    cout: semaines.reduce((s, r) => s + Number(r.cout), 0),
    jetons: semaines.reduce((s, r) => s + Number(r.jetons), 0),
    appels: semaines.reduce((s, r) => s + Number(r.appels), 0),
  }]);

  const semCourante = deriver(brutes, 'semaines', semaines => {
    const n = semaines.length;
    if (!n) return [];
    const derniere = semaines[n - 1];
    const precedente = n > 1 ? semaines[n - 2] : null;
    return [{
      debut: derniere.debut,
      cout: Number(derniere.cout),
      prec: precedente ? Number(precedente.cout) : 0,
      jetons: Number(derniere.jetons),
      precJetons: precedente ? Number(precedente.jetons) : 0,
    }];
  });

  const partOpus = deriver(brutes, 'modeles', modeles => {
    const estOpus = r => String(r.modele ?? '').startsWith('Opus');
    const tot = modeles.reduce((s, r) => s + Number(r.cout), 0);
    const opus = modeles.filter(estOpus).reduce((s, r) => s + Number(r.cout), 0);
    const totJ = modeles.reduce((s, r) => s + Number(r.jetons), 0);
    const opusJ = modeles.filter(estOpus).reduce((s, r) => s + Number(r.jetons), 0);
    return [{ part: tot ? opus / tot : 0, partJetons: totJ ? opusJ / totJ : 0 }];
  });

  const grosContexte = deriver(brutes, 'contexte', contexte => {
    const tot = contexte.reduce((s, r) => s + Number(r.appels), 0);
    const gros = contexte
      .filter(r => libelles.GROS.includes(libelles.codeTranche(r.tranche)))
      .reduce((s, r) => s + Number(r.appels), 0);
    return [{ part: tot ? gros / tot : 0 }];
  });

  const ctxPeriodes = deriver(brutes, 'contexte', contexte => {
    const dernier = contexte.reduce((m, r) => {
      const val = String(r.jour);
      return val > m ? val : m;
    }, '');
    const t = Date.parse(dernier + 'T12:00:00Z');
    return [['7', 7], ['30', 30], ['tout', 0]].map(([periode, nbJours]) => {
      const borne = nbJours && Number.isFinite(t)
        ? new Date(t - (nbJours - 1) * JOUR_MS).toISOString().slice(0, 10)
        : '';
      const lignes = contexte.filter(r => String(r.jour) >= borne);
      const tot = lignes.reduce((s, r) => s + Number(r.appels), 0);
      const gros = lignes
        .filter(r => libelles.GROS.includes(libelles.codeTranche(r.tranche)))
        .reduce((s, r) => s + Number(r.appels), 0);
      return { periode, part: tot ? gros / tot : 0, appels: tot };
    });
  });

  return { totaux, semCourante, partOpus, grosContexte, ctxPeriodes };
}

export async function lancerMaj(fetchFn = fetch) {
  const reponse = await fetchFn('api/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
    cache: 'no-store',
  });
  let corps = {};
  try { corps = await reponse.json(); } catch {}
  return {
    ok: Boolean(reponse.ok && corps.ok),
    codeHttp: reponse.status,
    corps,
  };
}
