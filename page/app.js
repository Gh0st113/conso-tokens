// Contrôleur principal de la page conso-tokens : état (langue, unité, période, thème, tri),
// chargement des données, rendu des tuiles/graphiques/tableaux, bouton Actualiser, ResizeObserver et scrollspy.
import { libelles } from './libelles.js';
import {
  LANGUES, LANGUE_PAR_DEFAUT, DICO, tr,
  jourCourt, jourLong, moisCourt, moisLong, dateCourteUTC, dateHeureParis,
} from './dico.js';
import {
  chargerLot, calculerDerives, lancerMaj,
  PERIODE_DEFAUT, periodeValide, dernierJourDonnees, anneesDonnees, fuseauDonnees,
} from './donnees.js';
import {
  dessinerLegendeSemaines,
  dessinerSemaines,
  dessinerJours,
  dessinerTypes,
  dessinerContexte,
  dessinerProjets,
  dessinerModeles,
  dessinerReconstructions,
  formaterPartReconstructions,
  dessinerPlafond,
  dessinerPlafondFable,
  dessinerPentes,
  dessinerPlafond5h,
  dessinerTablePlafond,
  dessinerTablePlafondFable,
  dessinerTableSessions,
} from './graphiques.js';

const JOUR_MS = 86_400_000;
const GRAINS = ['semaines', 'mois'];
const MOTIF_ANNEE = /^\d{4}$/;
const cacheFormateurs = new Map();

function formateurCache(cle, fabrique) {
  let f = cacheFormateurs.get(cle);
  if (!f) {
    f = fabrique();
    cacheFormateurs.set(cle, f);
  }
  return f;
}

const etat = {
  langue: LANGUE_PAR_DEFAUT,
  unite: 'usd',
  periode: PERIODE_DEFAUT,
  grain: 'semaines',
  annees: [],
  dernierJour: '',
  tri: { champ: 'cout', sens: -1 },
  tables: {},
  charge: false,
};

function lireStockage(cle) {
  if (typeof document === 'undefined') return null;
  try { return localStorage.getItem(cle); } catch { return null; }
}

function ecrireStockage(cle, valeur) {
  if (typeof document === 'undefined') return;
  try { localStorage.setItem(cle, valeur); } catch {}
}

// Un choix enregistré l’emporte sur la langue du navigateur ; une valeur inconnue (ancienne version, langue
// retirée) est ignorée plutôt que de casser la page.
const codeNav = (globalThis.navigator?.language || '').toLowerCase().split('-')[0];
if (Object.hasOwn(LANGUES, codeNav)) etat.langue = codeNav;
const langueSauvee = lireStockage('cc-langue');
if (langueSauvee && Object.hasOwn(LANGUES, langueSauvee)) etat.langue = langueSauvee;
if (lireStockage('cc-unite') === 'jetons') etat.unite = 'jetons';
const periodeSauvee = lireStockage('cc-periode');
if (periodeSauvee && periodeValide(periodeSauvee)) etat.periode = periodeSauvee;
const grainSauve = lireStockage('cc-grain');
if (grainSauve && GRAINS.includes(grainSauve)) etat.grain = grainSauve;

libelles.langue = etat.langue;
libelles.formats = LANGUES[etat.langue];

// Accesseurs plutôt que valeurs copiées : les fonctions de dessin lisent toujours la langue, l’unité et la période
// du moment, même quand elles sont rappelées plus tard (redimensionnement, infobulle).
const ctx = {
  get langue() { return etat.langue; },
  get periode() { return etat.periode; },
  get grain() { return etat.grain; },
  get tri() { return etat.tri; },
  dernierJour: () => etat.dernierJour,
  table(nom) {
    if (Object.hasOwn(etat.tables, nom)) return etat.tables[nom];
    return { status: etat.charge ? 'error' : 'loading', data: [] };
  },
  enJetons: () => etat.unite === 'jetons',
  champ: () => (etat.unite === 'jetons' ? 'jetons' : 'cout'),
  serie: c => (etat.unite === 'jetons' ? 'j' + c : c),
  locale: () => LANGUES[etat.langue].locale,
  usd: v => formateurCache(`usd:${etat.langue}`, () => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  })).format(v),
  compact: v => formateurCache(`compact:${etat.langue}`, () => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  })).format(v),
  int: v => formateurCache(`int:${etat.langue}`, () => new Intl.NumberFormat(LANGUES[etat.langue].locale)).format(v),
  dec: s => String(s).replace('.', LANGUES[etat.langue].decimal),
  pct: v => formateurCache(`pct:${etat.langue}`, () => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  })).format(v),
  fmt: v => (etat.unite === 'jetons' ? ctx.compact(v) : ctx.usd(v)),
  jourCourt: (s, avecAnnee = false) => jourCourt(s, etat.langue, avecAnnee),
  jourLong: (s, avecAnnee = false) => jourLong(s, etat.langue, avecAnnee),
  moisCourt: (m, avecAnnee = false) => moisCourt(m, etat.langue, avecAnnee),
  moisLong: m => moisLong(m, etat.langue),
  dateCourteUTC: (d, avecAnnee = false) => dateCourteUTC(d, etat.langue, avecAnnee),
  dateHeureParis: (d, avecAnnee = false) => dateHeureParis(d, etat.langue, avecAnnee, ctx.fuseau()),
  fuseau: () => fuseauDonnees(etat.tables),
  // Réglage absent ou invalide : repli sur le cycle par défaut (dimanche 10:00 UTC, comme lib/semaine.mjs)
  // plutôt que de laisser la page sans dates de cycle.
  cycle() {
    const tableReglages = ctx.table('reglages');
    const reglages = tableReglages.status === 'ok' && tableReglages.data.length ? tableReglages.data[0] : null;
    if (reglages && reglages.jourNum !== '' && reglages.jourNum != null) {
      const jourNum = Number(reglages.jourNum);
      const heureOk = typeof reglages.heureUTC === 'string' && /^[0-9]{1,2}:[0-9]{2}$/.test(reglages.heureUTC);
      if (Number.isInteger(jourNum) && jourNum >= 0 && jourNum <= 6 && heureOk) {
        return { jourNum, heureUTC: reglages.heureUTC, repli: false };
      }
    }
    return { jourNum: 0, heureUTC: '10:00', repli: true };
  },
  jourNom() {
    const jours = [
      tr('jour.dimanche'), tr('jour.lundi'), tr('jour.mardi'), tr('jour.mercredi'),
      tr('jour.jeudi'), tr('jour.vendredi'), tr('jour.samedi'),
    ];
    return jours[ctx.cycle().jourNum];
  },
  heureUTCTexte() {
    const [heures, minutes] = ctx.cycle().heureUTC.split(':');
    return LANGUES[etat.langue].heureUTC(heures, minutes);
  },
  resetDu: jour => new Date(Date.parse(jour + 'T' + ctx.cycle().heureUTC + ':00Z')),
  jourParis: d => formateurCache(`jour:${ctx.fuseau()}`, () => new Intl.DateTimeFormat('sv-SE', {
    timeZone: ctx.fuseau(),
  })).format(d),
  heureParis: d => formateurCache(
    `heure:${etat.langue}:${ctx.fuseau()}`,
    () => new Intl.DateTimeFormat(LANGUES[etat.langue].locale, {
      timeZone: ctx.fuseau(),
      hour: 'numeric',
      minute: '2-digit',
    }),
  ).format(d),
  heureTexte: d => LANGUES[etat.langue].heureInfo(ctx.heureParis(d)),
  // Heure locale en décimal (14,5 pour 14:30) ; hourCycle h23 évite « 24:00 » à minuit.
  heureParisDec(d) {
    const parties = formateurCache(`dec:${ctx.fuseau()}`, () => new Intl.DateTimeFormat('en-GB', {
      timeZone: ctx.fuseau(),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })).formatToParts(d);
    const champs = Object.fromEntries(parties.map(x => [x.type, +x.value]));
    return champs.hour + champs.minute / 60;
  },
  // Le reset est défini en UTC mais les jours sont ceux de Paris : tard le soir UTC, il tombe le lendemain à
  // Paris. D’où l’essai de la date UTC de la veille ; le lendemain est aussi essayé, par symétrie.
  resetsDuJourParis(jour) {
    const cycle = ctx.cycle();
    const resets = [];
    for (const k of [-1, 0, 1]) {
      const jourDecale = new Date(Date.parse(jour + 'T12:00:00Z') + k * JOUR_MS).toISOString().slice(0, 10);
      const instant = ctx.resetDu(jourDecale);
      if (instant.getUTCDay() === cycle.jourNum && ctx.jourParis(instant) === jour) resets.push(instant);
    }
    return resets;
  },
  prochainReset() {
    const maintenant = Date.now();
    for (let k = 0; k <= 7; k++) {
      const jour = new Date(maintenant + k * JOUR_MS).toISOString().slice(0, 10);
      const instant = ctx.resetDu(jour);
      if (instant.getUTCDay() === ctx.cycle().jourNum && instant > maintenant) return instant;
    }
    return null;
  },
  objectifContexte() {
    const tableReglages = ctx.table('reglages');
    const part = tableReglages.status === 'ok' && tableReglages.data.length
      ? Number(tableReglages.data[0].partMaxContexte)
      : NaN;
    return part > 0 && part <= 1 ? part : 0.5;
  },
  ctxLigne() {
    const tableCtxPeriodes = ctx.table('ctxPeriodes');
    return tableCtxPeriodes.status === 'ok' ? tableCtxPeriodes.data.find(r => r.periode === etat.periode) : null;
  },
};

// Tuile texte : la première ligne d’une table, avec un tiret tant qu’elle manque.
function dessinTexte(nomTable, choisirChamp, formater) {
  return el => {
    const table = ctx.table(nomTable);
    const champ = choisirChamp();
    el.textContent = table.status === 'ok' && table.data.length ? formater(table.data[0][champ]) : '—';
  };
}

const DESSINS = {
  semDebut: dessinTexte('semCourante', () => 'debut', ctx.jourLong),
  semCout: dessinTexte('semCourante', ctx.champ, ctx.fmt),
  semPrec: dessinTexte('semCourante', () => (ctx.enJetons() ? 'precJetons' : 'prec'), ctx.fmt),
  tCout: dessinTexte('totaux', ctx.champ, ctx.fmt),
  tAppels: dessinTexte('totaux', () => 'appels', ctx.int),
  tOpus: dessinTexte('partOpus', () => (ctx.enJetons() ? 'partJetons' : 'part'), ctx.pct),
  tGros: dessinTexte('grosContexte', () => 'part', ctx.pct),
  objCtx: el => { el.textContent = ctx.pct(ctx.objectifContexte()); },
  ctxPart: el => {
    const ligne = ctx.ctxLigne();
    el.textContent = ligne && ligne.appels ? ctx.pct(ligne.part) : '—';
  },
  ctxObj: el => {
    const ligne = ctx.ctxLigne();
    let etatObj = '';
    if (ligne && ligne.appels) etatObj = ligne.part < ctx.objectifContexte() ? 'ok' : 'ko';
    el.parentElement?.querySelectorAll('[data-obj]').forEach(s => {
      s.hidden = s.dataset.obj !== etatObj;
    });
  },
  prochain: el => {
    const reset = ctx.prochainReset();
    el.textContent = reset
      ? `${ctx.jourLong(ctx.jourParis(reset))} ${tr('mot.a')} ${ctx.heureParis(reset)} (${ctx.fuseau()})`
      : '—';
  },
  cycleJour: el => { el.textContent = ctx.jourNom(); },
  heureReset: el => { el.textContent = ctx.heureUTCTexte(); },
  cycleRepli: () => {
    const tableReglages = ctx.table('reglages');
    const manque = tableReglages.status === 'ok' ? !tableReglages.data.length : tableReglages.status !== 'loading';
    document.querySelectorAll('[data-repli]').forEach(p => { p.hidden = !manque; });
  },
  recPart: el => { el.textContent = formaterPartReconstructions(ctx); },
  legSemaines: el => dessinerLegendeSemaines(el, ctx),
  chSemaines: el => dessinerSemaines(el, ctx),
  chJours: el => dessinerJours(el, ctx),
  chTypes: el => dessinerTypes(el, ctx),
  chContexte: el => dessinerContexte(el, ctx),
  chProjets: el => dessinerProjets(el, ctx),
  chModeles: el => dessinerModeles(el, ctx),
  chReconstr: el => dessinerReconstructions(el, ctx),
  chPlafond: el => dessinerPlafond(el, ctx),
  chPlafondFable: el => dessinerPlafondFable(el, ctx),
  chPentes: el => dessinerPentes(el, ctx),
  chPlafond5h: el => dessinerPlafond5h(el, ctx),
  tabPlafond: tb => dessinerTablePlafond(tb, ctx),
  tabPlafondFable: tb => dessinerTablePlafondFable(tb, ctx),
  tabSessions: tb => dessinerTableSessions(tb, ctx),
};

const DESSINS_PERIODE = [
  'chPlafond', 'tabPlafond', 'chPlafondFable', 'tabPlafondFable', 'chPentes', 'chPlafond5h',
  'legSemaines', 'chSemaines', 'chJours',
  'chTypes', 'chProjets', 'chModeles', 'chContexte',
  'ctxPart', 'ctxObj', 'chReconstr', 'recPart', 'tabSessions',
];

const DESSINS_GRAPHIQUES = [
  'chSemaines', 'chJours', 'chContexte', 'chProjets',
  'chModeles', 'chReconstr', 'chPlafond', 'chPlafondFable', 'chPentes', 'chPlafond5h',
];

const TABLES_DESSINS = {
  chSemaines: () => (etat.grain === 'mois' ? 'mois' : 'semaines'),
  chJours: () => 'jours',
  chTypes: () => 'types',
  chContexte: () => 'contexte',
  chProjets: () => 'projets',
  chModeles: () => 'modeles',
  chReconstr: () => 'reconstructions',
  chPlafond: () => 'plafondsHebdo',
  chPlafondFable: () => 'plafondsFable',
  chPentes: () => 'pentes',
  chPlafond5h: () => 'plafonds5h',
};

// Une table absente (404 en hébergement statique) ou un dessin en erreur laisse un graphique vide : on y écrit
// un état explicite (erreur de chargement ou aucune donnée) au lieu de garder le squelette figé.
const DESSINS_AVEC_ABSENCE = new Set(Object.keys(TABLES_DESSINS));

function tableEnErreur(nom) {
  const nomTable = TABLES_DESSINS[nom]?.();
  return nomTable ? ctx.table(nomTable).status === 'error' : false;
}

function marquerAbsence(el, absent, enErreur = false) {
  if (!absent) {
    delete el.dataset.absent;
    delete el.dataset.erreur;
    return;
  }
  el.classList.remove('dash-skeleton');
  if (enErreur) {
    el.dataset.erreur = '1';
    el.dataset.absent = tr('etat.erreur');
  } else {
    delete el.dataset.erreur;
    el.dataset.absent = tr('etat.absent');
  }
}

function dessinerUn(nom) {
  const dessiner = DESSINS[nom];
  if (!dessiner) return;
  const avecAbsence = DESSINS_AVEC_ABSENCE.has(nom) && etat.charge;
  for (const el of document.querySelectorAll(`[data-draw="${nom}"]`)) {
    let erreurDessin = false;
    try {
      dessiner(el);
    } catch (e) {
      erreurDessin = true;
      console.error(nom, e);
      // Un dessin à moitié fait trompe plus qu'un graphique vide
      if (avecAbsence) el.replaceChildren();
    }
    if (avecAbsence) {
      const enErreur = erreurDessin || tableEnErreur(nom);
      marquerAbsence(el, !el.hasChildNodes(), enErreur);
    }
  }
}

function dessinerListe(noms) {
  for (const nom of noms) dessinerUn(nom);
}

function toutRedessiner() {
  for (const nom of Object.keys(DESSINS)) dessinerUn(nom);
}

// Les textes fixes portent toutes les langues et theme.css montre la bonne d’après les classes de `.cc`.
// Les aria-label n’ont qu’une valeur : on garde celle d’origine du HTML (français) comme repli si le DICO
// n’a pas la clé.
const ariaOrigine = new WeakMap();

function appliquerLibelles() {
  const racine = document.querySelector('.cc');
  if (racine) {
    for (const code of Object.keys(LANGUES)) {
      racine.classList.toggle(`cc-lang-${code}`, code === etat.langue);
    }
    racine.classList.toggle('cc-jetons', ctx.enJetons());
  }
  if (document.documentElement) document.documentElement.lang = etat.langue;
  document.querySelectorAll('[data-t-aria]').forEach(el => {
    if (!ariaOrigine.has(el)) ariaOrigine.set(el, el.getAttribute('aria-label'));
    el.setAttribute('aria-label', DICO[el.dataset.tAria]?.[etat.langue] ?? ariaOrigine.get(el));
  });
  document.querySelectorAll('[data-absent]').forEach(el => {
    el.dataset.absent = el.dataset.erreur === '1' ? tr('etat.erreur') : tr('etat.absent');
  });
}

function construireBoutonsLangues() {
  const conteneur = document.getElementById('langues');
  if (!conteneur || conteneur.querySelector('[data-langue]')) return;
  conteneur.replaceChildren(...Object.keys(LANGUES).map(code => {
    const bouton = document.createElement('button');
    bouton.setAttribute('type', 'button');
    bouton.dataset.langue = code;
    bouton.textContent = code.toUpperCase();
    bouton.setAttribute('aria-pressed', String(code === etat.langue));
    bouton.addEventListener('click', () => choisirLangue(code));
    return bouton;
  }));
}

function construireSelectAnnees() {
  const multi = etat.annees.length >= 2;
  document.querySelectorAll('[data-periode-annee]').forEach(sel => {
    sel.hidden = !multi;
    const neutre = document.createElement('option');
    neutre.value = '';
    neutre.disabled = true;
    neutre.textContent = tr('periode.annee');
    const options = etat.annees.map(an => {
      const opt = document.createElement('option');
      opt.value = an;
      opt.textContent = an;
      return opt;
    });
    sel.replaceChildren(neutre, ...options);
  });
}

function synchroniserControlesPeriode() {
  const periode = etat.periode;
  const estAnnee = MOTIF_ANNEE.test(periode);
  const clePer = estAnnee ? 'annee' : periode;
  document.querySelectorAll('[data-periode]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.periode === periode));
  });
  document.querySelectorAll('[data-periode-annee]').forEach(sel => {
    const anneeActive = estAnnee && etat.annees.includes(periode);
    sel.value = anneeActive ? periode : '';
    if (anneeActive) sel.dataset.actif = 'true';
    else delete sel.dataset.actif;
  });
  document.querySelectorAll('[data-per]').forEach(el => {
    el.hidden = el.dataset.per !== clePer;
  });
  if (estAnnee) {
    document.querySelectorAll('[data-per-annee]').forEach(el => {
      el.textContent = periode;
    });
  }
}

function appliquerLangue(code) {
  etat.langue = code;
  libelles.langue = code;
  libelles.formats = LANGUES[code];
  document.querySelectorAll('[data-langue]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.langue === code));
  });
  document.querySelectorAll('[data-periode-annee] option[value=""]').forEach(opt => {
    opt.textContent = tr('periode.annee');
  });
  appliquerLibelles();
  if (rafraichirDetailsMaj) rafraichirDetailsMaj();
  if (etat.charge) toutRedessiner();
}

function choisirLangue(code) {
  ecrireStockage('cc-langue', code);
  appliquerLangue(code);
}

function choisirUnite(unite) {
  etat.unite = unite;
  ecrireStockage('cc-unite', unite);
  document.querySelectorAll('[data-unite]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.unite === unite));
  });
  appliquerLibelles();
  if (rafraichirDetailsMaj) rafraichirDetailsMaj();
  if (etat.charge) toutRedessiner();
}

function choisirPeriode(periode, { sauver = true } = {}) {
  etat.periode = periode;
  if (sauver) ecrireStockage('cc-periode', periode);
  synchroniserControlesPeriode();
  if (etat.charge) dessinerListe(DESSINS_PERIODE);
}

function choisirGrain(grain, { sauver = true } = {}) {
  etat.grain = grain;
  if (sauver) ecrireStockage('cc-grain', grain);
  document.querySelectorAll('[data-grain]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.grain === grain));
  });
  document.querySelectorAll('[data-grain-texte]').forEach(el => {
    el.hidden = el.dataset.grainTexte !== grain;
  });
  if (etat.charge) dessinerListe(['legSemaines', 'chSemaines']);
}

// Thème clair / sombre persisté dans localStorage (cohérent avec theme-init.js).
function themeActuel() {
  const force = document.documentElement.dataset.theme;
  if (force === 'light' || force === 'dark') return force;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function synchroniserBoutonTheme() {
  const sombre = themeActuel() === 'dark';
  document.querySelectorAll('[data-theme-toggle]').forEach(b => {
    b.setAttribute('aria-pressed', String(sombre));
  });
}

function basculerTheme() {
  const suivant = themeActuel() === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = suivant;
  ecrireStockage('cc-theme', suivant);
  synchroniserBoutonTheme();
}

// Les colonnes dollars et jetons (une seule visible selon l’unité) partagent la clé de tri 'cout' :
// graphiques.js trie ensuite sur la bonne unité, et changer d’unité garde le tri en cours.
const cleTri = champ => (champ === 'jetons' ? 'cout' : champ);

function trierSessions(th) {
  const champ = cleTri(th.dataset.field);
  if (etat.tri.champ === champ) {
    etat.tri = { champ, sens: -etat.tri.sens };
  } else {
    etat.tri = { champ, sens: th.dataset.tri === 'asc' ? 1 : -1 };
  }
  document.querySelectorAll('th[data-tri]').forEach(t => {
    let ordre = 'none';
    if (cleTri(t.dataset.field) === etat.tri.champ) {
      ordre = etat.tri.sens > 0 ? 'ascending' : 'descending';
    }
    t.setAttribute('aria-sort', ordre);
  });
  if (etat.charge) dessinerUn('tabSessions');
}

function etatSourcesDOM(valeur) {
  for (const el of document.querySelectorAll('[data-draw]')) {
    if (valeur) el.dataset.dashSourceState = valeur;
    else delete el.dataset.dashSourceState;
  }
}

function synchroniserFuseau() {
  const fuseau = ctx.fuseau();
  document.querySelectorAll('[data-fuseau]').forEach(el => {
    el.textContent = fuseau;
  });
}

let seqChargement = 0;
let majEnCours = false;

function aErreurLot(brutes) {
  const entrees = Object.values(brutes ?? {});
  return !entrees.length || entrees.some(t => t?.status === 'error');
}

function synchroniserBanniereErreur(visible) {
  document.querySelectorAll('[data-erreur-lot]').forEach(el => {
    el.hidden = !visible;
  });
}

function synchroniserBoutonReessayer(desactive) {
  document.querySelectorAll('[data-reessayer]').forEach(b => {
    b.disabled = Boolean(desactive);
  });
}

function afficherEchecInitial() {
  etat.dernierJour = '';
  etat.annees = [];
  etat.tables = {};
  synchroniserBanniereErreur(true);
  synchroniserFuseau();
  construireSelectAnnees();
  synchroniserControlesPeriode();
  etat.charge = true;
  toutRedessiner();
}

async function chargerDonnees({ rechargement = false, chargerLotFn = chargerLot } = {}) {
  const monSeq = ++seqChargement;
  synchroniserBoutonReessayer(true);
  if (rechargement) etatSourcesDOM('refreshing');
  let erreurLot = false;
  try {
    const brutes = await chargerLotFn();
    if (monSeq !== seqChargement) return;
    erreurLot = aErreurLot(brutes);
    if (rechargement && erreurLot && !Object.values(brutes ?? {}).some(t => t?.status === 'ok')) {
      throw new Error(tr('etat.erreur'));
    }
    etat.dernierJour = dernierJourDonnees(brutes);
    etat.annees = anneesDonnees(brutes);
    etat.tables = { ...brutes, ...calculerDerives(brutes) };
  } catch (e) {
    if (monSeq !== seqChargement) return;
    // Rechargement avec données déjà affichées : garder les tables et laisser Actualiser montrer l'erreur.
    // Sans données encore affichées : sortir des squelettes et afficher la bannière avant de remonter l'erreur.
    if (rechargement) {
      if (!etat.charge) afficherEchecInitial();
      throw e;
    }
    console.error('chargement des tables', e);
    erreurLot = true;
    etat.dernierJour = '';
    etat.annees = [];
    etat.tables = {};
  } finally {
    if (monSeq === seqChargement) {
      etatSourcesDOM(null);
      synchroniserBoutonReessayer(majEnCours);
    }
  }
  if (monSeq !== seqChargement) return;
  synchroniserBanniereErreur(erreurLot);
  // Une année mémorisée qui n'existe plus (ou un jeu sur une seule année où le sélecteur est masqué) revient à 90 j.
  if (MOTIF_ANNEE.test(etat.periode) && (etat.annees.length < 2 || !etat.annees.includes(etat.periode))) {
    etat.periode = PERIODE_DEFAUT;
  }
  synchroniserFuseau();
  construireSelectAnnees();
  synchroniserControlesPeriode();
  etat.charge = true;
  toutRedessiner();
}

// Carte de mise à jour locale (barre latérale) : visible uniquement si <meta name="conso-local-api" content="1">.
let rafraichirDetailsMaj = null;

function brancherBoutonMaj({ lancerMajFn = lancerMaj, chargerLotFn = chargerLot } = {}) {
  const metaApi = document.head?.querySelector('meta[name="conso-local-api"][content="1"]');
  if (!metaApi) return;
  const bloc = document.querySelector('.cc-maj');
  const bouton = bloc?.querySelector('[data-maj]');
  if (!bloc || !bouton) return;
  const progression = bloc.querySelector('[data-maj-prog]');
  const zoneEtat = bloc.querySelector('[data-maj-zone]');
  const chronoEl = bloc.querySelector('[data-maj-chrono]');
  const detail = bloc.querySelector('[data-maj-detail]');
  let dernierResultat = null;

  const afficherEtat = codeEtat => {
    if (zoneEtat) zoneEtat.hidden = !codeEtat;
    for (const s of bloc.querySelectorAll('[data-maj-etat]')) {
      s.hidden = s.dataset.majEtat !== codeEtat;
    }
  };

  const afficherDetail = () => {
    if (!detail) return;
    detail.replaceChildren();
    if (!dernierResultat) {
      detail.hidden = true;
      return;
    }
    const sep = LANGUES[etat.langue].sep;
    if (dernierResultat.issue === 'ok') {
      const { dateFin, dureeMs, controles, controlesDetails } = dernierResultat;
      const heure = formateurCache(
        `heureMaj:${etat.langue}`,
        () => new Intl.DateTimeFormat(ctx.locale(), { hour: '2-digit', minute: '2-digit' }),
      ).format(dateFin);
      const meta = document.createElement('div');
      meta.className = 'cc-maj-meta';
      const dureeTxt = Number.isFinite(dureeMs) ? ` · ${ctx.dec((dureeMs / 1000).toFixed(1))} s` : '';
      meta.textContent = `${heure}${dureeTxt}`;
      detail.append(meta);

      if (controlesDetails.length) {
        const detailsEl = document.createElement('details');
        detailsEl.className = 'cc-maj-controles';
        const sommaire = document.createElement('summary');
        const nbControles = controles || `${controlesDetails.length}`;
        sommaire.textContent = `${tr('maj.controles')}${sep}${nbControles}`;
        const ul = document.createElement('ul');
        for (const ligne of controlesDetails) {
          const li = document.createElement('li');
          li.textContent = ligne;
          ul.append(li);
        }
        detailsEl.append(sommaire, ul);
        detail.append(detailsEl);
      } else {
        const pastille = document.createElement('span');
        const resume = controles || 'OK';
        const estOk = resume === 'OK';
        pastille.className = estOk ? 'cc-pastille cc-ok' : 'cc-pastille cc-ko';
        pastille.textContent = `${tr('maj.controles')}${sep}${resume}`;
        detail.append(pastille);
      }
      detail.hidden = false;
      return;
    }
    if (dernierResultat.issue === 'erreur') {
      const message = document.createElement('div');
      message.className = 'cc-maj-err-msg';
      const prefixe = dernierResultat.etape ? `${dernierResultat.etape}${sep}` : '';
      message.textContent = `${prefixe}${dernierResultat.message}`;
      detail.append(message);
      detail.hidden = false;
      return;
    }
    detail.hidden = true;
  };
  rafraichirDetailsMaj = afficherDetail;

  bloc.hidden = false;
  bouton.addEventListener('click', async () => {
    if (majEnCours) return;
    majEnCours = true;
    // Invalide tout chargement encore en vol (ex. démarrage) avant de lancer /api/update.
    const seqMaj = ++seqChargement;
    bouton.disabled = true;
    bouton.dataset.chargement = 'true';
    synchroniserBoutonReessayer(true);
    if (progression) progression.hidden = false;
    dernierResultat = null;
    afficherDetail();
    afficherEtat('enCours');
    const debutMs = Date.now();
    if (chronoEl) chronoEl.textContent = '0 s';
    const chronoId = setInterval(() => {
      if (chronoEl) chronoEl.textContent = `${Math.floor((Date.now() - debutMs) / 1000)} s`;
    }, 1000);

    try {
      const reponse = await lancerMajFn();
      if (reponse.ok) {
        await chargerDonnees({ rechargement: true, chargerLotFn });
        dernierResultat = {
          issue: 'ok',
          dateFin: new Date(),
          dureeMs: Number.isFinite(Number(reponse.corps.dureeMs))
            ? Number(reponse.corps.dureeMs)
            : Date.now() - debutMs,
          controles: reponse.corps.controles || 'OK',
          controlesDetails: Array.isArray(reponse.corps.controlesDetails) ? reponse.corps.controlesDetails : [],
        };
        afficherEtat('ok');
        afficherDetail();
      } else if (reponse.codeHttp === 409) {
        afficherEtat('occupe');
      } else {
        dernierResultat = {
          issue: 'erreur',
          etape: reponse.corps.etape || '',
          message: reponse.corps.message || `HTTP ${reponse.codeHttp}`,
        };
        afficherEtat('erreur');
        afficherDetail();
      }
    } catch (e) {
      dernierResultat = {
        issue: 'erreur',
        etape: '',
        message: e?.message || '',
      };
      afficherEtat('erreur');
      afficherDetail();
    } finally {
      clearInterval(chronoId);
      majEnCours = false;
      bouton.disabled = false;
      delete bouton.dataset.chargement;
      if (progression) progression.hidden = true;
      if (seqMaj === seqChargement) etatSourcesDOM(null);
      synchroniserBoutonReessayer(false);
    }
    // Si Actualiser a invalidé le chargement initial avant d'échouer, relancer un chargement pour sortir du squelette.
    if (!etat.charge) {
      await chargerDonnees({ rechargement: false, chargerLotFn });
    }
  });
}

// Un redimensionnement envoie des dizaines d’événements : on attend 150 ms de calme pour ne redessiner qu’une
// fois, et seulement si la largeur arrondie a changé (une variation de hauteur ne change rien aux graphiques).
function brancherRedimensionnement() {
  const cible = document.querySelector('.cc-contenu') ?? document.body;
  let derniereLargeur = Math.round(cible.getBoundingClientRect().width);
  let minuteur = null;
  const planifier = largeur => {
    const arrondie = Math.round(largeur);
    if (arrondie === derniereLargeur) return;
    derniereLargeur = arrondie;
    clearTimeout(minuteur);
    minuteur = setTimeout(() => {
      if (etat.charge) dessinerListe(DESSINS_GRAPHIQUES);
    }, 150);
  };
  if (typeof ResizeObserver === 'function') {
    const observateur = new ResizeObserver(entrees => {
      const entree = entrees[0];
      if (entree) planifier(entree.contentRect.width);
    });
    observateur.observe(cible);
  } else {
    window.addEventListener('resize', () => planifier(window.innerWidth));
  }
}

// Mise en évidence discrète de la section visible dans la barre latérale.
function brancherScrollspy() {
  if (typeof IntersectionObserver !== 'function') return;
  const liens = [...document.querySelectorAll('.cc-nav a[href^="#"]')];
  if (!liens.length) return;
  const parId = new Map(liens.map(a => [a.getAttribute('href').slice(1), a]));
  const sections = [...parId.keys()].map(id => document.getElementById(id)).filter(Boolean);
  if (!sections.length) return;

  const activer = id => {
    for (const [idSection, lien] of parId) {
      const actif = idSection === id;
      lien.classList.toggle('cc-nav-actif', actif);
      if (actif) lien.setAttribute('aria-current', 'location');
      else lien.removeAttribute('aria-current');
    }
  };
  activer(sections[0].id);

  const visibles = new Set();
  // La première section visible dans la bande -15 % / -65 % de la fenêtre est celle que l’on lit.
  const observateur = new IntersectionObserver(entrees => {
    for (const entree of entrees) {
      if (entree.isIntersecting) visibles.add(entree.target.id);
      else visibles.delete(entree.target.id);
    }
    const premiere = sections.find(s => visibles.has(s.id));
    if (premiere) activer(premiere.id);
  }, { rootMargin: '-15% 0px -65% 0px', threshold: 0 });

  for (const s of sections) observateur.observe(s);
}

function demarrer() {
  construireBoutonsLangues();
  document.querySelectorAll('[data-unite]').forEach(b => {
    b.addEventListener('click', () => choisirUnite(b.dataset.unite));
  });
  document.querySelectorAll('[data-periode]').forEach(b => {
    b.addEventListener('click', () => choisirPeriode(b.dataset.periode));
  });
  document.querySelectorAll('[data-periode-annee]').forEach(sel => {
    sel.addEventListener('change', () => {
      if (sel.value) choisirPeriode(sel.value);
    });
  });
  document.querySelectorAll('[data-grain]').forEach(b => {
    b.addEventListener('click', () => choisirGrain(b.dataset.grain));
  });
  document.querySelectorAll('[data-theme-toggle]').forEach(b => {
    b.addEventListener('click', basculerTheme);
  });
  document.querySelectorAll('[data-reessayer]').forEach(b => {
    b.addEventListener('click', () => {
      if (b.disabled || majEnCours) return;
      chargerDonnees({ rechargement: false });
    });
  });
  document.querySelectorAll('th[data-tri]').forEach(th => {
    th.addEventListener('click', () => trierSessions(th));
    th.addEventListener('keydown', ev => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        trierSessions(th);
      }
    });
  });

  synchroniserBoutonTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', synchroniserBoutonTheme);
  construireSelectAnnees();
  choisirUnite(etat.unite);
  choisirGrain(etat.grain, { sauver: false });
  appliquerLangue(etat.langue);
  choisirPeriode(etat.periode, { sauver: false });

  brancherBoutonMaj();
  brancherRedimensionnement();
  brancherScrollspy();
  chargerDonnees({ rechargement: false });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', demarrer, { once: true });
  } else {
    demarrer();
  }
}

export {
  etat, ctx, aErreurLot, marquerAbsence, dessinerUn, appliquerLibelles,
  chargerDonnees, brancherBoutonMaj,
};
