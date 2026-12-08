// Durées et dates. Le cycle hebdo du forfait est en UTC (semaine.mjs) ; les jours calendaires sont en heure de Paris.
export const MINUTE_MS = 60e3;
export const HEURE_MS = 36e5;
export const JOUR_MS = 864e5;
export const SEMAINE_MS = 7 * JOUR_MS;

export const iso = ms => new Date(ms).toISOString();
// Jour UTC (AAAA-MM-JJ) d'un instant
export const jourUTC = ms => iso(ms).slice(0, 10);
// Midi UTC d'un jour AAAA-MM-JJ : avancer de 24 h en 24 h depuis midi ne change jamais de date
export const midi = jour => Date.parse(jour + 'T12:00:00Z');
// Jour calendaire de Paris (AAAA-MM-JJ) d'un instant (millisecondes, texte ISO ou Date)
export const jourParis = t => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' });

const heureMinuteParis = new Intl.DateTimeFormat('en-GB',
  { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
// Prochain instant (ms) strictement après base où il est h:min à Paris, cherché minute par minute sur 24 h ; null sinon
export function parisVersUtc(base, h, min) {
  for (let k = 1; k <= 24 * 60; k++) {
    const t = new Date(Math.floor(base / MINUTE_MS) * MINUTE_MS + k * MINUTE_MS);
    const p = Object.fromEntries(heureMinuteParis.formatToParts(t).map(x => [x.type, x.value]));
    if (t.getTime() > base && +p.hour === h && +p.minute === min) return t.getTime();
  }
  return null;
}

// Instant UTC (> base, dans les 14 jours) où la date et l'heure locales à Paris valent (mois 1..12, jour 1..31, h:min).
// Gère le passage CET/CEST et le changement d'année fin décembre → début janvier ; null si la date est invalide.
export function dateHeureParisVersUtc(base, mois, jour, h, min) {
  const anneeBase = +jourParis(base).slice(0, 4);
  const mm = String(mois).padStart(2, '0');
  const jj = String(jour).padStart(2, '0');
  for (const annee of [anneeBase, anneeBase + 1]) {
    const cibleJour = `${annee}-${mm}-${jj}`;
    const midiUtc = Date.parse(`${cibleJour}T12:00:00Z`);
    if (!Number.isFinite(midiUtc) || iso(midiUtc).slice(0, 10) !== cibleJour) continue;
    const refUtc = Date.UTC(annee, mois - 1, jour, h, min);
    // Paris est à UTC+1 ou UTC+2 : balayer [-3 h, +1 h] autour de refUtc couvre hiver, été et changement d'heure
    for (let deltaMin = -180; deltaMin <= 60; deltaMin++) {
      const ms = refUtc + deltaMin * MINUTE_MS;
      if (ms <= base || ms - base > 14 * JOUR_MS) continue;
      if (jourParis(ms) !== cibleJour) continue;
      const p = Object.fromEntries(heureMinuteParis.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
      if (+p.hour === h && +p.minute === min) return ms;
    }
  }
  return null;
}
