// Contrôleur principal de la page conso-tokens : état (langue, unité, période, thème, tri),
// chargement des données, rendu des tuiles/graphiques/tableaux, bouton Actualiser, ResizeObserver et scrollspy.
import { libelles } from './libelles.js';
import { LANGUES, LANGUE_PAR_DEFAUT, DICO, tr } from './dico.js';
import { chargerLot, calculerDerives, lancerMaj } from './donnees.js';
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
  dessinerPentes,
  dessinerPlafond5h,
  dessinerTablePlafond,
  dessinerTableSessions,
} from './graphiques.js';

const JOUR_MS = 86_400_000;
const PERIODES = ['7', '30', 'tout'];

const etat = {
  langue: LANGUE_PAR_DEFAUT,
  unite: 'usd',
  periode: '30',
  tri: { champ: 'cout', sens: -1 },
  tables: {},
  charge: false,
};

function lireStockage(cle) {
  try { return localStorage.getItem(cle); } catch { return null; }
}

function ecrireStockage(cle, valeur) {
  try { localStorage.setItem(cle, valeur); } catch {}
}

// Initialisation des préférences (navigateur + localStorage).
const codeNav = (navigator.language || '').toLowerCase().split('-')[0];
if (Object.hasOwn(LANGUES, codeNav)) etat.langue = codeNav;
const langueSauvee = lireStockage('cc-langue');
if (langueSauvee && Object.hasOwn(LANGUES, langueSauvee)) etat.langue = langueSauvee;
if (lireStockage('cc-unite') === 'jetons') etat.unite = 'jetons';
const periodeSauvee = lireStockage('cc-periode');
if (periodeSauvee && PERIODES.includes(periodeSauvee)) etat.periode = periodeSauvee;

libelles.langue = etat.langue;
libelles.formats = LANGUES[etat.langue];

// Contexte partagé passé aux fonctions de dessin.
const ctx = {
  get langue() { return etat.langue; },
  get periode() { return etat.periode; },
  get tri() { return etat.tri; },
  table(nom) {
    if (Object.hasOwn(etat.tables, nom)) return etat.tables[nom];
    return { status: etat.charge ? 'error' : 'loading', data: [] };
  },
  enJetons: () => etat.unite === 'jetons',
  champ: () => (etat.unite === 'jetons' ? 'jetons' : 'cout'),
  serie: c => (etat.unite === 'jetons' ? 'j' + c : c),
  locale: () => LANGUES[etat.langue].locale,
  usd: v => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    style: 'currency',
    currency: 'USD',
    currencyDisplay: 'narrowSymbol',
    maximumFractionDigits: 0,
  }).format(v),
  compact: v => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(v),
  int: v => new Intl.NumberFormat(LANGUES[etat.langue].locale).format(v),
  dec: s => String(s).replace('.', LANGUES[etat.langue].decimal),
  pct: v => new Intl.NumberFormat(LANGUES[etat.langue].locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(v),
  fmt: v => (etat.unite === 'jetons' ? ctx.compact(v) : ctx.usd(v)),
  jourCourt: s => new Date(s + 'T12:00:00Z').toLocaleDateString(LANGUES[etat.langue].locale, {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }),
  jourLong: s => new Date(s + 'T12:00:00Z').toLocaleDateString(LANGUES[etat.langue].locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }),
  cycle() {
    const g = ctx.table('reglages');
    const r = g.status === 'ok' && g.data.length ? g.data[0] : null;
    if (r && r.jourNum !== '' && r.jourNum != null) {
      const jourNum = Number(r.jourNum);
      const heureOk = typeof r.heureUTC === 'string' && /^[0-9]{1,2}:[0-9]{2}$/.test(r.heureUTC);
      if (Number.isInteger(jourNum) && jourNum >= 0 && jourNum <= 6 && heureOk) {
        return { jourNum, heureUTC: r.heureUTC, repli: false };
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
    const [h, m] = ctx.cycle().heureUTC.split(':');
    return LANGUES[etat.langue].heureUTC(h, m);
  },
  resetDu: jour => new Date(Date.parse(jour + 'T' + ctx.cycle().heureUTC + ':00Z')),
  jourParis: d => d.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }),
  heureParis: d => d.toLocaleTimeString(LANGUES[etat.langue].locale, {
    timeZone: 'Europe/Paris',
    hour: 'numeric',
    minute: '2-digit',
  }),
  heureTexte: d => LANGUES[etat.langue].heureInfo(ctx.heureParis(d)),
  heureParisDec(d) {
    const parties = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Paris',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(d);
    const p = Object.fromEntries(parties.map(x => [x.type, +x.value]));
    return p.hour + p.minute / 60;
  },
  resetsDuJourParis(jour) {
    const c = ctx.cycle();
    const out = [];
    for (const k of [-1, 0, 1]) {
      const jourDecale = new Date(Date.parse(jour + 'T12:00:00Z') + k * JOUR_MS).toISOString().slice(0, 10);
      const t = ctx.resetDu(jourDecale);
      if (t.getUTCDay() === c.jourNum && ctx.jourParis(t) === jour) out.push(t);
    }
    return out;
  },
  prochainReset() {
    const maintenant = Date.now();
    for (let k = 0; k <= 7; k++) {
      const jour = new Date(maintenant + k * JOUR_MS).toISOString().slice(0, 10);
      const t = ctx.resetDu(jour);
      if (t.getUTCDay() === ctx.cycle().jourNum && t > maintenant) return t;
    }
    return null;
  },
  objectifContexte() {
    const g = ctx.table('reglages');
    const v = g.status === 'ok' && g.data.length ? Number(g.data[0].partMaxContexte) : NaN;
    return v > 0 && v <= 1 ? v : 0.5;
  },
  ctxLigne() {
    const g = ctx.table('ctxPeriodes');
    return g.status === 'ok' ? g.data.find(r => r.periode === etat.periode) : null;
  },
};

function dessinTexte(src, champFn, formater) {
  return el => {
    const g = ctx.table(src);
    const champ = champFn();
    el.textContent = g.status === 'ok' && g.data.length ? formater(g.data[0][champ]) : '—';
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
    const r = ctx.ctxLigne();
    el.textContent = r && r.appels ? ctx.pct(r.part) : '—';
  },
  ctxObj: el => {
    const r = ctx.ctxLigne();
    let etatObj = '';
    if (r && r.appels) etatObj = r.part < ctx.objectifContexte() ? 'ok' : 'ko';
    el.parentElement?.querySelectorAll('[data-obj]').forEach(s => {
      s.hidden = s.dataset.obj !== etatObj;
    });
  },
  prochain: el => {
    const r = ctx.prochainReset();
    el.textContent = r
      ? `${ctx.jourLong(ctx.jourParis(r))} ${tr('mot.a')} ${ctx.heureParis(r)} ${tr('prochain.heure')}`
      : '—';
  },
  cycleJour: el => { el.textContent = ctx.jourNom(); },
  heureReset: el => { el.textContent = ctx.heureUTCTexte(); },
  cycleRepli: () => {
    const g = ctx.table('reglages');
    const manque = g.status === 'ok' ? !g.data.length : g.status !== 'loading';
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
  chPentes: el => dessinerPentes(el, ctx),
  chPlafond5h: el => dessinerPlafond5h(el, ctx),
  tabPlafond: tb => dessinerTablePlafond(tb, ctx),
  tabSessions: tb => dessinerTableSessions(tb, ctx),
};

const DESSINS_PERIODE = [
  'chTypes', 'chProjets', 'chModeles', 'chContexte',
  'ctxPart', 'ctxObj', 'chReconstr', 'recPart', 'tabSessions',
];

const DESSINS_GRAPHIQUES = [
  'chSemaines', 'chJours', 'chContexte', 'chProjets',
  'chModeles', 'chReconstr', 'chPlafond', 'chPentes', 'chPlafond5h',
];

// Une table absente (404 en hébergement statique) ou un dessin en erreur laisse un graphique vide : on y écrit
// « Aucune donnée » au lieu de garder le squelette, qui ferait croire à un chargement sans fin.
const DESSINS_AVEC_ABSENCE = new Set([...DESSINS_GRAPHIQUES, 'chTypes']);

function marquerAbsence(el, absent) {
  if (!absent) {
    delete el.dataset.absent;
    return;
  }
  el.classList.remove('dash-skeleton');
  el.dataset.absent = tr('etat.absent');
}

function dessinerUn(nom) {
  const fn = DESSINS[nom];
  if (!fn) return;
  const avecAbsence = DESSINS_AVEC_ABSENCE.has(nom) && etat.charge;
  for (const el of document.querySelectorAll(`[data-draw="${nom}"]`)) {
    try {
      fn(el);
    } catch (e) {
      console.error(nom, e);
      // Un dessin à moitié fait trompe plus qu'un graphique vide
      if (avecAbsence) el.replaceChildren();
    }
    if (avecAbsence) marquerAbsence(el, !el.hasChildNodes());
  }
}

function dessinerListe(noms) {
  for (const nom of noms) dessinerUn(nom);
}

function toutRedessiner() {
  for (const nom of Object.keys(DESSINS)) dessinerUn(nom);
}

// Gestion des classes bilingues / unité et des aria-label traduits.
const racine = document.querySelector('.cc');
const frAria = new WeakMap();

function appliquerLibelles() {
  if (!racine) return;
  for (const code of Object.keys(LANGUES)) {
    racine.classList.toggle(`cc-lang-${code}`, code === etat.langue);
  }
  racine.classList.toggle('cc-jetons', ctx.enJetons());
  document.documentElement.lang = etat.langue;
  document.querySelectorAll('[data-t-aria]').forEach(el => {
    if (!frAria.has(el)) frAria.set(el, el.getAttribute('aria-label'));
    el.setAttribute('aria-label', DICO[el.dataset.tAria]?.[etat.langue] ?? frAria.get(el));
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

function appliquerLangue(code) {
  etat.langue = code;
  libelles.langue = code;
  libelles.formats = LANGUES[code];
  document.querySelectorAll('[data-langue]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.langue === code));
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

function choisirPeriode(periode) {
  etat.periode = periode;
  ecrireStockage('cc-periode', periode);
  document.querySelectorAll('[data-periode]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.periode === periode));
  });
  document.querySelectorAll('[data-per]').forEach(el => {
    el.hidden = el.dataset.per !== periode;
  });
  if (etat.charge) dessinerListe(DESSINS_PERIODE);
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

// Tri du tableau des sessions.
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

async function chargerDonnees({ rechargement = false } = {}) {
  if (rechargement) etatSourcesDOM('refreshing');
  try {
    const brutes = await chargerLot();
    etat.tables = { ...brutes, ...calculerDerives(brutes) };
  } catch (e) {
    // Rechargement : garder les tables déjà affichées et laisser le bouton Actualiser montrer l'erreur.
    // Premier chargement : sans tables, chaque graphique affiche « Aucune donnée » au lieu d'un squelette figé.
    if (rechargement) throw e;
    console.error('chargement des tables', e);
    etat.tables = {};
  } finally {
    etatSourcesDOM(null);
  }
  etat.charge = true;
  toutRedessiner();
}

// Carte de mise à jour locale (barre latérale) : visible uniquement si <meta name="conso-local-api" content="1">.
let rafraichirDetailsMaj = null;

function brancherBoutonMaj() {
  const metaApi = document.head?.querySelector('meta[name="conso-local-api"][content="1"]');
  if (!metaApi) return;
  const bloc = document.querySelector('.cc-maj');
  const bouton = bloc?.querySelector('[data-maj]');
  if (!bloc || !bouton) return;
  const prog = bloc.querySelector('[data-maj-prog]');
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
      const heure = dateFin.toLocaleTimeString(ctx.locale(), { hour: '2-digit', minute: '2-digit' });
      const meta = document.createElement('div');
      meta.className = 'cc-maj-meta';
      const dureeTxt = Number.isFinite(dureeMs) ? ` · ${ctx.dec((dureeMs / 1000).toFixed(1))} s` : '';
      meta.textContent = `${heure}${dureeTxt}`;
      detail.append(meta);

      if (controlesDetails.length) {
        const detailsEl = document.createElement('details');
        detailsEl.className = 'cc-maj-controles';
        const sum = document.createElement('summary');
        const lib = controles || `${controlesDetails.length}`;
        sum.textContent = `${tr('maj.controles')}${sep}${lib}`;
        const ul = document.createElement('ul');
        for (const ligne of controlesDetails) {
          const li = document.createElement('li');
          li.textContent = ligne;
          ul.append(li);
        }
        detailsEl.append(sum, ul);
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
      const msg = document.createElement('div');
      msg.className = 'cc-maj-err-msg';
      const prefixe = dernierResultat.etape ? `${dernierResultat.etape}${sep}` : '';
      msg.textContent = `${prefixe}${dernierResultat.message}`;
      detail.append(msg);
      detail.hidden = false;
      return;
    }
    detail.hidden = true;
  };
  rafraichirDetailsMaj = afficherDetail;

  bloc.hidden = false;
  let enCours = false;
  bouton.addEventListener('click', async () => {
    if (enCours) return;
    enCours = true;
    bouton.disabled = true;
    bouton.dataset.chargement = 'true';
    if (prog) prog.hidden = false;
    dernierResultat = null;
    afficherDetail();
    afficherEtat('enCours');
    const debutMs = Date.now();
    if (chronoEl) chronoEl.textContent = '0 s';
    const chronoId = setInterval(() => {
      if (chronoEl) chronoEl.textContent = `${Math.floor((Date.now() - debutMs) / 1000)} s`;
    }, 1000);

    try {
      const res = await lancerMaj();
      if (res.ok) {
        await chargerDonnees({ rechargement: true });
        dernierResultat = {
          issue: 'ok',
          dateFin: new Date(),
          dureeMs: Number.isFinite(Number(res.corps.dureeMs)) ? Number(res.corps.dureeMs) : Date.now() - debutMs,
          controles: res.corps.controles || 'OK',
          controlesDetails: Array.isArray(res.corps.controlesDetails) ? res.corps.controlesDetails : [],
        };
        afficherEtat('ok');
        afficherDetail();
      } else if (res.codeHttp === 409) {
        afficherEtat('occupe');
      } else {
        dernierResultat = {
          issue: 'erreur',
          etape: res.corps.etape || '',
          message: res.corps.message || `HTTP ${res.codeHttp}`,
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
      enCours = false;
      bouton.disabled = false;
      delete bouton.dataset.chargement;
      if (prog) prog.hidden = true;
    }
  });
}

// Redessin des graphiques sur changement de largeur (debounced 150 ms).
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
    const obs = new ResizeObserver(entrees => {
      const e = entrees[0];
      if (e) planifier(e.contentRect.width);
    });
    obs.observe(cible);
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
    for (const [k, lien] of parId) {
      const actif = k === id;
      lien.classList.toggle('cc-nav-actif', actif);
      if (actif) lien.setAttribute('aria-current', 'location');
      else lien.removeAttribute('aria-current');
    }
  };
  activer(sections[0].id);

  const visibles = new Set();
  const obs = new IntersectionObserver(entrees => {
    for (const e of entrees) {
      if (e.isIntersecting) visibles.add(e.target.id);
      else visibles.delete(e.target.id);
    }
    const premiere = sections.find(s => visibles.has(s.id));
    if (premiere) activer(premiere.id);
  }, { rootMargin: '-15% 0px -65% 0px', threshold: 0 });

  for (const s of sections) obs.observe(s);
}

function demarrer() {
  construireBoutonsLangues();
  document.querySelectorAll('[data-unite]').forEach(b => {
    b.addEventListener('click', () => choisirUnite(b.dataset.unite));
  });
  document.querySelectorAll('[data-periode]').forEach(b => {
    b.addEventListener('click', () => choisirPeriode(b.dataset.periode));
  });
  document.querySelectorAll('[data-theme-toggle]').forEach(b => {
    b.addEventListener('click', basculerTheme);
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
  choisirUnite(etat.unite);
  appliquerLangue(etat.langue);
  choisirPeriode(etat.periode);

  brancherBoutonMaj();
  brancherRedimensionnement();
  brancherScrollspy();
  chargerDonnees({ rechargement: false });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', demarrer, { once: true });
} else {
  demarrer();
}
