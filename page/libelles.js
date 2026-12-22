// Libellés affichés à partir des codes des tables exportées : seul endroit qui fabrique ces phrases.
// Module ESM pur (sans DOM ni window) importé directement par la page et par libelles.test.mjs.
// La langue (libelles.langue, code de LANGUES) et ses formats (libelles.formats) sont réglés par la page.
// Ajouter une langue : une entrée dans PHRASES (mêmes clés que fr), une dans LANGUES et chaque clé dans DICO.
// Repli : une table ancienne (champ statut, libellés français) s’affiche telle quelle.

export const PHRASES = {
  fr: {
    types: {
      cacheRead: 'Lecture du cache',
      cacheWrite: 'Écriture en cache',
      output: 'Sortie (réponses + réflexion)',
      input: 'Entrée neuve',
    },
    tranches: {
      '0-50k': 'moins de 50k',
      '50-100k': '50k à 100k',
      '100-150k': '100k à 150k',
      '150-250k': '150k à 250k',
      '250k+': 'plus de 250k',
    },
    causes: {
      compactage: 'après un compactage (résumé écrit)',
      pause: 'après une pause (cache expiré)',
      modele: 'changement de modèle',
      outils: 'consignes ou outils changés',
      autre: 'autre cause',
    },
    fils: {
      principal: 'conversation principale',
      sousAgent: 'sous-agents',
    },
    dont: h => `, dont ${h} pts hors de ce PC`,
    fourchette: (min, max, incertaine) => {
      const prefixe = incertaine ? 'incertain : ' : '';
      return ` ; plafond ${prefixe}entre ${min} et ${max ?? '?'}`;
    },
    atteint: n => `atteint${n}`,
    plein: n => `atteint (relevé à 100 %${n})`,
    depasse: (enCours, pct, n) => {
      const etat = enCours ? 'en cours' : 'pas atteint';
      return `${etat} (projection à ${pct} % dépassée${n})`;
    },
    projete: (pct, n) => `projeté (${pct} %${n})`,
    enCours: (pct, n) => (pct == null ? 'en cours' : `en cours (${pct} %${n})`),
    pasAtteint: (pct, projete100, n) => {
      if (pct == null) return 'pas atteint';
      const proj = projete100 ? ', 100 % projeté' : '';
      return `pas atteint (fini à ${pct} %${proj}${n})`;
    },
    reset: note => `reset utilisé (${note})`,
    inconnu: etat => `état inconnu (${etat})`,
    coupee: (premier, depuis) => (
      ` ; coupée par reset hebdo le ${premier} UTC (segment retenu : depuis le ${depuis})`
    ),
    coupeeFable: (premier, depuis) => (
      ` ; coupée par reset Fable le ${premier} UTC (segment retenu : depuis le ${depuis})`
    ),
    indicatif: (de, a) => ` ; plafond indicatif : mêle deux forfaits (${de} → ${a})`,
    promo: m => (m == null ? 'plafond indicatif : promo partielle' : `promo ×${m}`),
    ajout: texte => ` ; ${texte}`,
    date: iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)} ${iso.slice(11, 16)}`,
    cinqAtteint: 'atteint',
    cinqProjete: pct => `projeté (${pct} %)`,
    // Vue Antigravity (#130). resume : morceaux [texte, en gras] ; moment : 0 = nuit, 6 h chacun ; pluriels sur n
    antigravity: {
      resume: ({ debut, fin, unJour, n, total, avant, modele }) => [
        ...(modele ? [[modele, true], [unJour ? ', le ' : ', du ']] : [[unJour ? 'Le ' : 'Du ']]),
        [debut, true], ...(unJour ? [] : [[' au '], [fin, true]]), [' : '], [total, true],
        ...(avant === null ? [['.']] : [
          [', contre '], [avant, true], [unJour ? ' la veille.' : ` les ${n} jours d'avant.`],
        ]),
      ],
      parMillion: montant => `${montant} par million`,
      parSession: montant => `${montant} par session`,
      tousModeles: montant => `tous modèles : ${montant}`,
      sousAgents: (n, texte) => (n ? `${texte} avec sous-agents` : 'aucune avec sous-agents'),
      joursActifs: (n, texte, total) => `${texte} jour${n > 1 ? 's' : ''} actif${n > 1 ? 's' : ''} sur ${total}`,
      heures: (debut, fin) => `${debut} h à ${fin} h`,
      jourMoyen: jour => `Un ${jour} moyen`,
      tranches: (enJetons, fuseau) => (
        `${enJetons ? 'Jetons' : 'Coût'} des réponses par tranche de deux heures (fuseau ${fuseau}).`
      ),
      charge: (moment, part) => {
        const nom = ['la nuit', 'le matin', 'l\'après-midi', 'le soir'][moment];
        return `Moment le plus chargé : ${nom}, ${part} de la période.`;
      },
      jetonsCompactages: texte => ` (${texte} jetons)`,
    },
  },
  en: {
    types: {
      cacheRead: 'Cache read',
      cacheWrite: 'Cache write',
      output: 'Output (replies + reasoning)',
      input: 'Fresh input',
    },
    tranches: {
      '0-50k': 'under 50k',
      '50-100k': '50k to 100k',
      '100-150k': '100k to 150k',
      '150-250k': '150k to 250k',
      '250k+': 'over 250k',
    },
    causes: {
      compactage: 'after a compaction (summary written)',
      pause: 'after a pause (cache expired)',
      modele: 'model change',
      outils: 'instructions or tools changed',
      autre: 'other cause',
    },
    fils: {
      principal: 'main conversation',
      sousAgent: 'subagents',
    },
    dont: h => `, of which ${h} pts off this PC`,
    fourchette: (min, max, incertaine) => {
      const prefixe = incertaine ? 'uncertain: ' : '';
      return `; cap ${prefixe}between ${min} and ${max ?? '?'}`;
    },
    atteint: n => `reached${n}`,
    plein: n => `reached (100 % reading${n})`,
    depasse: (enCours, pct, n) => {
      const etat = enCours ? 'in progress' : 'not reached';
      return `${etat} (projection of ${pct} % exceeded${n})`;
    },
    projete: (pct, n) => `projected (${pct} %${n})`,
    enCours: (pct, n) => (pct == null ? 'in progress' : `in progress (${pct} %${n})`),
    pasAtteint: (pct, projete100, n) => {
      if (pct == null) return 'not reached';
      const proj = projete100 ? ', 100 % projected' : '';
      return `not reached (ended at ${pct} %${proj}${n})`;
    },
    reset: note => `reset used (${note})`,
    inconnu: etat => `unknown state (${etat})`,
    coupee: (premier, depuis) => (
      `; cut by weekly reset on ${premier} UTC (segment kept: from ${depuis})`
    ),
    coupeeFable: (premier, depuis) => (
      `; cut by Fable reset on ${premier} UTC (segment kept: from ${depuis})`
    ),
    indicatif: (de, a) => `; indicative cap: mixes two plans (${de} → ${a})`,
    promo: m => (m == null ? 'indicative cap: partial promo' : `promo ×${m}`),
    ajout: texte => `; ${texte}`,
    date: iso => `${iso.slice(5, 7)}/${iso.slice(8, 10)} ${iso.slice(11, 16)}`,
    cinqAtteint: 'reached',
    cinqProjete: pct => `projected (${pct} %)`,
    antigravity: {
      resume: ({ debut, fin, unJour, n, total, avant, modele }) => [
        ...(modele ? [[modele, true], [unJour ? ', on ' : ', from ']] : [[unJour ? 'On ' : 'From ']]),
        [debut, true], ...(unJour ? [] : [[' to '], [fin, true]]), [': '], [total, true],
        ...(avant === null ? [['.']] : [
          [', against '], [avant, true], [unJour ? ' the day before.' : ` over the previous ${n} days.`],
        ]),
      ],
      parMillion: montant => `${montant} per million`,
      parSession: montant => `${montant} per session`,
      tousModeles: montant => `all models: ${montant}`,
      sousAgents: (n, texte) => (n ? `${texte} with subagents` : 'none with subagents'),
      joursActifs: (n, texte, total) => `${texte} active day${n > 1 ? 's' : ''} out of ${total}`,
      heures: (debut, fin) => `${debut}:00–${fin}:00`,
      jourMoyen: jour => `Average ${jour}`,
      tranches: (enJetons, fuseau) => (
        `${enJetons ? 'Tokens' : 'Cost'} of the replies in two-hour slots (time zone ${fuseau}).`
      ),
      charge: (moment, part) => {
        const nom = ['night', 'morning', 'afternoon', 'evening'][moment];
        return `Busiest time: ${nom}, ${part} of the period.`;
      },
      jetonsCompactages: texte => ` (${texte} tokens)`,
    },
  },
};

export const TRANCHES = Object.keys(PHRASES.fr.tranches);
export const GROS = ['150-250k', '250k+'];
export const CAUSES = Object.keys(PHRASES.fr.causes);
export const FILS = Object.keys(PHRASES.fr.fils);
export const ETATS = ['atteint', 'plein', 'depasse', 'projete', 'enCours', 'pasAtteint', 'reset'];

// Les valeurs peuvent être relues en texte (« true », « 12.5 », « » ou « null ») selon l’origine des données.
const vrai = v => v === true || v === 'true';
const vide = v => v == null || v === '' || v === 'null';
const langueCourante = () => PHRASES[libelles.langue];
const dec = n => String(n).replace('.', libelles.formats.decimal);
const montant = n => libelles.formats.monnaie(Math.round(n));

// Une table (types, tranches) se lit par son code ; un libellé d’une langue connue remonte à ce code.
const codeDe = (table, v) => {
  const cles = Object.keys(PHRASES.fr[table]);
  if (cles.includes(v)) return v;
  return cles.find(k => Object.values(PHRASES).some(p => p[table][k] === v)) ?? v;
};
const libDe = (table, v) => {
  const dict = langueCourante()[table];
  const code = codeDe(table, v);
  return Object.hasOwn(dict, code) ? dict[code] : v;
};

// Note commune : points hors de ce PC, puis fourchette du plafond s’il y en a une.
function note(r) {
  if (vide(r.horsEstime)) return '';
  const phrases = langueCourante();
  let texte = phrases.dont(dec(r.horsEstime));
  if (!vide(r.fourchetteMin)) {
    const borneMax = vide(r.fourchetteMax) ? null : montant(r.fourchetteMax);
    texte += phrases.fourchette(montant(r.fourchetteMin), borneMax, vrai(r.fourchetteIncertaine));
  }
  return texte;
}

function base(r) {
  const n = note(r);
  const p = langueCourante();
  const pct = vide(r.pct) ? null : r.pct;
  switch (r.etat) {
    case 'atteint': return p.atteint(n);
    case 'plein': return p.plein(n);
    case 'depasse': return p.depasse(vrai(r.enCours), r.pct, n);
    case 'projete': return p.projete(r.pct, n);
    case 'enCours': return p.enCours(pct, n);
    case 'pasAtteint': return p.pasAtteint(pct, vrai(r.projete100), n);
    case 'reset': return p.reset(r.resetNote);
    default: return p.inconnu(r.etat);
  }
}

// Promotion d'une ligne (champ promo de l'export) : « pure » porte son multiplicateur, « mixte » n'en a pas un seul
const promo = r => (vide(r.promo) ? '' : langueCourante().promo(vide(r.multiplicateur) ? null : dec(r.multiplicateur)));
const ajoutPromo = r => (vide(r.promo) ? '' : langueCourante().ajout(promo(r)));

export const libelles = {
  langue: 'fr',
  formats: undefined, // { decimal, monnaie } de la langue : réglé par la page (table LANGUES)
  CODES: Object.keys(PHRASES), // codes de langue connus de ce module (comparés à LANGUES par un test)
  PHRASES,
  vide, // champ d’export vide, même arrivé en texte (« null », « »)
  TRANCHES,
  GROS, // au-delà de 150k de contexte
  type: v => libDe('types', v),
  codeType: v => codeDe('types', v),
  tranche: v => libDe('tranches', v),
  codeTranche: v => codeDe('tranches', v),
  CAUSES, // même liste que CAUSES de lib/agregats.mjs (vérifié par un test)
  cause: v => libDe('causes', v),
  FILS, // même liste que FILS de lib/agregats.mjs (vérifié par un test)
  fil: v => libDe('fils', v),
  statutHebdo(r) {
    if (r.etat === undefined) return r.statut ?? '';
    const p = langueCourante();
    let texte = base(r);
    if (!vide(r.coupeeDepuis)) texte += p.coupee(p.date(r.coupeePremier), p.date(r.coupeeDepuis));
    if (!vide(r.indicatifA)) texte += p.indicatif(r.indicatifDe, r.indicatifA);
    return texte + ajoutPromo(r);
  },
  statutFable(r) {
    if (r.etat === undefined) return r.statut ?? '';
    const p = langueCourante();
    let texte = base(r);
    if (!vide(r.coupeeDepuis)) texte += p.coupeeFable(p.date(r.coupeePremier), p.date(r.coupeeDepuis));
    return texte + ajoutPromo(r);
  },
  estResetFable: r => r?.type === 'fable',
  estResetComplet: r => r?.type === 'all',
  statut5h(r) {
    if (r.etat === undefined) return r.statut ?? '';
    const p = langueCourante();
    return (r.etat === 'atteint' ? p.cinqAtteint : p.cinqProjete(r.pct)) + ajoutPromo(r);
  },
  promo,
  promoMixte: r => r?.promo === 'mixte',
  ETATS,
  atteint(r) {
    if (r.etat === undefined) return String(r.statut ?? '').startsWith('atteint');
    return r.etat === 'atteint' || r.etat === 'plein';
  },
};
