// Écriture des valeurs de la rétrospective dans une langue : nombres, dates, heures, durées. C'est ici, et nulle part
// ailleurs, qu'une valeur inconnue (null) devient le mot « inconnu ». Module sans DOM.
import { jourParisMoment } from './donnees.js';
import { LANGUES, jourCourt, moisCourt, moisLong } from './dico.js';
import { formateurCache, formatsDe } from './formats.js';
import { nomModele } from './modeles.js';
import { TEXTES } from './recap-textes.js';
import { siConnu } from './vue-outils.js';

const MINUTE_MS = 60_000;

// projet : écrit un nom de dossier, en clair ou masqué (dossiers.js)
export function creerEcriture(langue, fuseau, projet = nom => nom) {
  const textes = TEXTES[langue], formats = formatsDe(langue);
  const ouInconnu = ecrire => v => siConnu(v, ecrire, textes.inconnu);
  const pluriel = formateurCache(`pluriel:${langue}`, () => new Intl.PluralRules(langue));
  const estPluriel = n => pluriel.select(n) !== 'one';
  return {
    textes, projet,
    usd: ouInconnu(formats.usd),
    entier: ouInconnu(formats.entier),
    jetons: ouInconnu(formats.compact),
    pct: ouInconnu(formats.pct),
    reponses: n => textes.nombreReponses(formats.entier(n), estPluriel(n)),
    jour: jour => jourCourt(jour, langue),
    moisCourt: mois => moisCourt(mois, langue),
    moisLong: mois => moisLong(mois, langue),
    // Jour et heure d'horloge d'un instant (ms) dans le fuseau des données
    jourInstant: t => jourCourt(jourParisMoment(new Date(t).toISOString(), fuseau), langue),
    horaire: t => formateurCache(`horaire:${langue}:${fuseau}`, () => new Intl.DateTimeFormat(LANGUES[langue].locale, {
      timeZone: fuseau, hour: 'numeric', minute: '2-digit',
    })).format(t),
    duree: ouInconnu(ms => {
      if (ms < MINUTE_MS) return textes.dureeCourte;
      const minutes = Math.floor(ms / MINUTE_MS);
      return textes.duree(Math.floor(minutes / 60), String(minutes % 60).padStart(2, '0'));
    }),
    resumes: ouInconnu(n => textes.resumesValeur(formats.entier(n), estPluriel(n))),
    estPluriel,
    modele: modele => (modele === null ? textes.autres : nomModele(modele)),
  };
}
