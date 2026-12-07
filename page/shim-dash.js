// Couche de compatibilité locale remplaçant claude.ai Dashboard (dash.data, calc, draw, onData, colors).
// Chemins relatifs (export/…, api/update) pour fonctionner aussi derrière un sous-chemin statique.
(() => {
  // Liste de repli si export/_tables.json manque (inclut resets et forfaits, absents des attributs data-source)
  const TABLES_DEFAUT = [
    'contexte', 'forfaits', 'jours', 'modeles', 'pentes', 'plafonds5h', 'plafondsHebdo',
    'projets', 'reconstructions', 'reglages', 'resets', 'semaines', 'sessions', 'types',
  ];
  const NOM_TABLE = /^[a-zA-Z0-9_-]+$/;
  const COULEURS = Object.freeze([
    '#3b82f6', '#8b5cf6', '#10b981', '#e5a00d', '#e85595', '#16a34a', '#f97316', '#06b6d4',
  ]);

  const brutes = new Map();
  const calculs = new Map();
  const resultatsCalc = new Map();
  const dessins = new Map();
  const ecouteurs = [];
  let charge = false;

  const etatDe = nom => {
    if (resultatsCalc.has(nom)) return resultatsCalc.get(nom);
    if (brutes.has(nom)) return brutes.get(nom);
    return { status: charge ? 'error' : 'loading', data: [] };
  };

  function recalculer() {
    resultatsCalc.clear();
    // Plusieurs passes : un calcul peut dépendre d'un autre déclaré après lui ('loading' tant que non calculé)
    const etatPasse = nom => {
      if (resultatsCalc.has(nom)) return resultatsCalc.get(nom);
      if (calculs.has(nom)) return { status: 'loading', data: [] };
      return etatDe(nom);
    };
    const restants = [...calculs.values()];
    for (let passe = 0; passe < restants.length; passe++) {
      let progres = false;
      for (const c of restants) {
        if (resultatsCalc.has(c.nom)) continue;
        const entrees = c.inputs.map(etatPasse);
        if (entrees.some(e => e.status === 'loading')) continue;
        if (entrees.some(e => e.status !== 'ok')) {
          resultatsCalc.set(c.nom, { status: 'error', data: [] });
          progres = true;
          continue;
        }
        try {
          const res = c.fn(...entrees.map(e => e.data));
          resultatsCalc.set(c.nom, { status: 'ok', data: Array.isArray(res) ? res : [] });
        } catch {
          resultatsCalc.set(c.nom, { status: 'error', data: [] });
        }
        progres = true;
      }
      if (!progres) break;
    }
    if (charge) {
      for (const c of restants) {
        if (!resultatsCalc.has(c.nom)) resultatsCalc.set(c.nom, { status: 'error', data: [] });
      }
    }
  }

  function dessinerUn(nom) {
    const fn = dessins.get(nom);
    if (!fn || typeof document === 'undefined') return;
    for (const el of document.querySelectorAll('[data-draw]')) {
      if (el.dataset.draw === nom) fn(el);
    }
  }

  function toutRedessiner() {
    for (const nom of dessins.keys()) dessinerUn(nom);
  }

  function etatSourcesDOM(valeur) {
    if (typeof document === 'undefined') return;
    for (const el of document.querySelectorAll('[data-source]')) {
      if (valeur) el.dataset.dashSourceState = valeur;
      else delete el.dataset.dashSourceState;
    }
  }

  async function lireJson(url) {
    const r = await fetch(url, { cache: 'no-store' });
    const gen = r.headers ? r.headers.get('X-Conso-Gen') : null;
    if (!r.ok) return { ok: false, gen, data: [] };
    const data = await r.json();
    return { ok: Array.isArray(data), gen, data: Array.isArray(data) ? data : [] };
  }

  async function chargerLot(tentative = 0) {
    let noms = TABLES_DEFAUT;
    let genRef = null;
    try {
      const man = await lireJson('export/_tables.json');
      genRef = man.gen;
      if (man.ok && man.data.length) {
        const valides = man.data.filter(n => typeof n === 'string' && NOM_TABLE.test(n));
        if (valides.length) noms = valides;
      }
    } catch {
      // Repli silencieux sur TABLES_DEFAUT si _tables.json est absent ou illisible
    }

    const reponses = await Promise.all(noms.map(async nom => {
      try {
        const res = await lireJson(`export/${nom}.json`);
        return { nom, ...res };
      } catch {
        return { nom, ok: false, gen: null, data: [] };
      }
    }));

    // Si une mise à jour s'est glissée entre deux GET, la génération change : relancer une fois pour un lot cohérent
    const genObservees = new Set([genRef, ...reponses.map(r => r.gen)].filter(Boolean));
    if (genObservees.size > 1 && tentative < 1) return chargerLot(tentative + 1);
    return reponses;
  }

  async function chargerDonnees({ rechargement = false } = {}) {
    if (rechargement) etatSourcesDOM('refreshing');
    const reponses = await chargerLot(0);
    brutes.clear();
    for (const r of reponses) {
      brutes.set(r.nom, r.ok ? { status: 'ok', data: r.data } : { status: 'error', data: [] });
    }
    charge = true;
    recalculer();
    etatSourcesDOM(null);
    toutRedessiner();
    for (const cb of ecouteurs) cb();
  }

  const dash = {
    colors: COULEURS,
    data: nom => etatDe(nom),
    calc(nom, { inputs = [], fn }) {
      calculs.set(nom, { nom, inputs, fn });
      if (charge) recalculer();
    },
    draw(nom, fn) {
      if (typeof fn === 'function') {
        dessins.set(nom, fn);
        dessinerUn(nom);
      } else {
        dessinerUn(nom);
      }
    },
    onData(cb) {
      if (typeof cb !== 'function') return;
      ecouteurs.push(cb);
      if (charge) cb();
    },
    recharger: () => chargerDonnees({ rechargement: true }),
  };
  globalThis.dash = dash;

  function brancherBoutonMaj() {
    // Masqué par construction en mode statique : seul /local-api.js du serveur local pose ce drapeau
    if (globalThis.__CONSO_LOCAL_API__ !== true || typeof document === 'undefined') return;
    const bloc = document.querySelector('.cc-maj');
    const bouton = bloc?.querySelector('[data-maj]');
    if (!bloc || !bouton) return;
    const detail = bloc.querySelector('[data-maj-detail]');
    const montrerEtat = (etat, texteDetail = '', detailsControles = []) => {
      for (const s of bloc.querySelectorAll('[data-maj-etat]')) s.hidden = s.dataset.majEtat !== etat;
      if (!detail) return;
      detail.replaceChildren();
      if (!texteDetail && !detailsControles.length) {
        detail.hidden = true;
        return;
      }
      if (texteDetail) detail.append(document.createTextNode(texteDetail));
      if (detailsControles.length) {
        const d = document.createElement('details');
        d.className = 'cc-maj-controles';
        const sum = document.createElement('summary');
        sum.textContent = corpsControlesResume || `${detailsControles.length} point(s)`;
        const ul = document.createElement('ul');
        for (const ligne of detailsControles) {
          const li = document.createElement('li');
          li.textContent = ligne;
          ul.append(li);
        }
        d.append(sum, ul);
        detail.append(d);
      }
      detail.hidden = false;
    };
    let corpsControlesResume = '';
    bloc.hidden = false;
    let enCours = false;
    bouton.addEventListener('click', async () => {
      if (enCours) return;
      enCours = true;
      bouton.disabled = true;
      corpsControlesResume = '';
      montrerEtat('enCours');
      try {
        const r = await fetch('api/update', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: '{}',
          cache: 'no-store',
        });
        let corps = {};
        try { corps = await r.json(); } catch {}
        if (r.ok && corps.ok) {
          await chargerDonnees({ rechargement: true });
          const locale = globalThis.CC?.locale ? globalThis.CC.locale() : undefined;
          const heure = new Date().toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
          const liste = Array.isArray(corps.controlesDetails) ? corps.controlesDetails : [];
          if (liste.length) {
            corpsControlesResume = corps.controles || '';
            montrerEtat('ok', `${heure} · `, liste);
          } else {
            const avert = corps.controles && corps.controles !== 'OK' ? ` · ${corps.controles}` : '';
            montrerEtat('ok', `${heure}${avert}`);
          }
        } else if (r.status === 409) {
          montrerEtat('occupe');
        } else {
          montrerEtat('erreur', corps.message || `HTTP ${r.status}`);
        }
      } catch (e) {
        montrerEtat('erreur', e?.message || 'erreur réseau');
      } finally {
        enCours = false;
        bouton.disabled = false;
      }
    });
  }

  function demarrer() {
    brancherBoutonMaj();
    chargerDonnees({ rechargement: false });
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      let derniereLargeur = window.innerWidth;
      let minuteur = null;
      window.addEventListener('resize', () => {
        if (window.innerWidth === derniereLargeur) return;
        derniereLargeur = window.innerWidth;
        clearTimeout(minuteur);
        minuteur = setTimeout(() => { if (charge) toutRedessiner(); }, 150);
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', demarrer, { once: true });
    else demarrer();
  }
})();
