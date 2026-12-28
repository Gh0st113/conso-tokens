// Nombres écrits dans la langue de la page : dollars, entiers, jetons abrégés, parts. Partagé par le tableau de bord
// et la rétrospective. Module sans DOM ni état de page, testable directement sous Node.
import { LANGUES } from './dico.js';

const cacheFormateurs = new Map();

// Créer un formateur Intl coûte cher : un seul par clé
export function formateurCache(cle, fabrique) {
  let f = cacheFormateurs.get(cle);
  if (!f) {
    f = fabrique();
    cacheFormateurs.set(cle, f);
  }
  return f;
}

export function formatsDe(langue) {
  const nombre = (nom, options) => formateurCache(
    `${nom}:${langue}`, () => new Intl.NumberFormat(LANGUES[langue].locale, options),
  );
  const dollars = options => ({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', ...options });
  return {
    // Sous 10 $, au centime : un arrondi au dollar afficherait 0 pour un petit coût connu
    usd(v) {
      if (!(v > 0 && v < 10) || Number.isInteger(v)) {
        return nombre('usd', dollars({ maximumFractionDigits: 0 })).format(v);
      }
      const format = nombre('usdFin', dollars());
      return v < 0.005 ? `< ${format.format(0.01)}` : format.format(v);
    },
    compact: v => nombre('compact', { notation: 'compact', maximumFractionDigits: 1 }).format(v),
    entier: v => nombre('int').format(v),
    // Une part connue et non nulle ne s'affiche jamais 0 : « < 1 % »
    pct(v) {
      const format = nombre('pct', { style: 'percent', maximumFractionDigits: 0 });
      return v > 0 && v < 0.005 ? `< ${format.format(0.01)}` : format.format(v);
    },
  };
}
