// Graphiques de plafonds et pentes : plafond hebdo, plafond hebdo Fable, nuage des pentes et plafond 5 h.
import { libelles } from './libelles.js';
import { tr, jourSemaine, multiAnnees } from './dico.js';
import { semainesDansPeriode, momentsDansPeriode } from './donnees.js';
import {
  couleurSerie, estSilence, forfaitLigne, horsPC, nombreOuNul, suitesEtPontsPlafond,
} from './graphiques-calcul.js';
import { creerDefilement, creerInfobulle, etendueUtc, largeurGraphe, stylerAxe } from './graphiques-socle.js';

function couleurFondPointPlafond(r) {
  if (r.changement) return libelles.atteint(r) ? 'var(--color-fg-muted)' : 'var(--color-panel)';
  return libelles.atteint(r) ? 'var(--cc-accent)' : 'var(--color-panel)';
}

// Socle commun aux plafonds hebdo (tous modèles et Fable) : barres de consommé, courbe / suites de plafond,
// cercles pleins ou creux, étiquettes chiffrées et infobulle sur toute la hauteur de bande.
function dessinerGraphePlafond(el, ctx, { rows, hauteur, nbTicksY, avecForfaits, contenuInfobulle }) {
  const d3 = globalThis.d3;
  const parCle = new Map(rows.map(r => [r.cleBande, r]));
  const marges = { t: 22, r: 8, b: 26, l: 50 };
  const largeur = largeurGraphe(el, rows.length, 44, marges);
  const x = d3.scaleBand(rows.map(r => r.cleBande), [marges.l, largeur - marges.r]).padding(0.3);
  const yMax = d3.max(rows, r => Math.max(r.consomme, r.plafond ?? 0)) * 1.15 || 1;
  const y = d3.scaleLinear([0, yMax], [hauteur - marges.b, marges.t]).nice();
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur)
    .attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(nbTicksY).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const multi = multiAnnees(rows.map(r => r.jour));
  const largTick = multi ? 86 : 60;
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((largeur - marges.l) / largTick)));
  const jourDeCle = cle => parCle.get(cle)?.jour ?? cle.slice(0, 10);
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8)
      .tickFormat((cle, i) => (i % pas ? '' : ctx.jourCourt(jourDeCle(cle), multi))),
  );

  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.cleBande))
    .attr('width', x.bandwidth())
    .attr('y', r => y(r.consomme))
    .attr('height', r => Math.max(0, y(0) - y(r.consomme)))
    .attr('rx', 3)
    .attr('fill', 'var(--cc-accent)')
    .attr('fill-opacity', 0.38);

  if (avecForfaits) {
    svg.append('g').selectAll('line').data(rows.filter(r => r.changement)).join('line')
      .attr('x1', r => x(r.cleBande)).attr('x2', r => x(r.cleBande))
      .attr('y1', marges.t).attr('y2', hauteur - marges.b)
      .attr('stroke', 'var(--color-fg-muted)')
      .attr('stroke-dasharray', '4 3');
  }

  const pointsPlafond = rows.filter(r => r.plafond != null);
  const centreX = r => x(r.cleBande) + x.bandwidth() / 2;
  const tracerSuite = points => {
    svg.append('path').datum(points)
      .attr('fill', 'none')
      .attr('stroke', 'var(--cc-accent)')
      .attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round')
      .attr('d', d3.line().x(centreX).y(r => y(r.plafond)));
  };

  if (avecForfaits) {
    // Ligne du plafond : une suite par forfait en trait plein, pont pointillé lors d’un changement de forfait.
    const { suites, ponts } = suitesEtPontsPlafond(rows);
    for (const s of suites) tracerSuite(s.points);
    svg.append('g').selectAll('path').data(ponts).join('path')
      .attr('fill', 'none')
      .attr('stroke', 'var(--color-fg-muted)')
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', '4 3')
      .attr('d', ([a, b]) => `M${centreX(a)},${y(a.plafond)}L${centreX(b)},${y(b.plafond)}`);
  } else if (pointsPlafond.length > 1) {
    tracerSuite(pointsPlafond);
  }

  const fondPoint = r => (libelles.atteint(r) ? 'var(--cc-accent)' : 'var(--color-panel)');
  const rayonPoint = r => (r.changement ? 6 : 5);
  const contourPoint = r => (r.changement ? 'var(--color-fg-muted)' : 'var(--cc-accent)');
  const couleurTexte = r => (r.changement ? 'var(--color-fg-muted)' : 'var(--color-fg)');

  const cercles = svg.append('g').selectAll('circle').data(pointsPlafond).join('circle')
    .attr('cx', centreX)
    .attr('cy', r => y(r.plafond))
    .attr('r', avecForfaits ? rayonPoint : 5)
    .attr('fill', avecForfaits ? couleurFondPointPlafond : fondPoint)
    .attr('stroke', avecForfaits ? contourPoint : 'var(--cc-accent)')
    .attr('stroke-width', 2);
  if (avecForfaits) cercles.attr('stroke-dasharray', r => (r.changement ? '5 3' : null));

  svg.append('g').selectAll('text').data(pointsPlafond).join('text')
    .text(r => ctx.fmt(r.plafond))
    .attr('x', centreX)
    .attr('y', r => y(r.plafond) - 10)
    .attr('text-anchor', 'middle')
    .attr('fill', avecForfaits ? couleurTexte : 'var(--color-fg)')
    .style('font-size', 'var(--cds-font-size-caption)');

  const infobulle = creerInfobulle(el, ctx);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.cleBande))
    .attr('width', x.bandwidth())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const { entete, lignes } = contenuInfobulle(r, multi);
      infobulle.show(
        entete,
        lignes,
        defil.x(centreX(r)),
        defil.y(y(Math.max(r.consomme, r.plafond ?? 0))),
      );
    })
    .on('pointerleave', () => infobulle.hide());
}

// Une semaine de changement de forfait mélange deux plafonds : sa valeur n’est qu’indicative (point pointillé)
// et la ligne du plafond y est coupée. Le forfait de chaque semaine est exporté dans plafondsHebdo.forfait.
export function dessinerPlafond(el, ctx) {
  const tablePlafonds = ctx.table('plafondsHebdo');
  el.replaceChildren();
  if (tablePlafonds.status !== 'ok') return;
  el.classList.remove('dash-skeleton');
  const brutes = semainesDansPeriode(tablePlafonds.data, ctx.periode, 'semaine', ctx.dernierJour());
  if (!brutes.length) {
    globalThis.document?.querySelectorAll('[data-forfait-legende]').forEach(s => { s.hidden = true; });
    return;
  }

  const enJetons = ctx.enJetons();
  const tableForfaits = ctx.table('forfaits');
  const entrees = tableForfaits.status === 'ok' ? tableForfaits.data : [];
  const semainesChangement = new Set(
    entrees.filter(e => e.changement === true || e.changement === 'true').map(e => e.semaine),
  );

  const rows = brutes.map(r => {
    const consomme = enJetons ? nombreOuNul(r.consommeSortie) ?? 0 : Number(r.consomme);
    const plafond = nombreOuNul(enJetons ? r.sortie : r.plafond);
    return {
      ...r,
      cleBande: r.semaine,
      jour: r.semaine,
      usd: Number(r.consomme),
      consomme,
      plafond,
      forfait: forfaitLigne(r),
      changement: semainesChangement.has(r.semaine) || !libelles.vide(r.indicatifDe),
    };
  });
  const aChangement = rows.some(r => r.changement);
  globalThis.document?.querySelectorAll('[data-forfait-legende]').forEach(s => { s.hidden = !aChangement; });

  dessinerGraphePlafond(el, ctx, {
    rows,
    hauteur: 240,
    nbTicksY: 5,
    avecForfaits: true,
    contenuInfobulle: (r, multi) => {
      const lignes = [[null, tr('tip.100'), libelles.statutHebdo(r)]];
      if (r.forfait) lignes.push([null, tr('tip.forfait'), r.forfait]);
      lignes.push([null, enJetons ? tr('tip.consomme.sortie') : tr('tip.consomme'), ctx.fmt(r.consomme)]);
      if (enJetons) lignes.push([null, tr('tip.consomme.usd'), ctx.usd(r.usd)]);
      const hors = horsPC(r, ctx);
      if (hors) lignes.push([null, tr('tip.horsPC'), hors]);
      const libPlafond = (r.changement ? tr('tip.plafond.indicatif') : tr('tip.plafond'))
        + (enJetons ? tr('tip.sortie') : '');
      const valPlafond = r.plafond == null ? `${tr('tip.au.moins')} ${ctx.fmt(r.consomme)}` : ctx.fmt(r.plafond);
      lignes.push([null, libPlafond, valPlafond]);
      return { entete: `${tr('tip.semaine')} ${jourSemaine(r.semaine, ctx.langue, multi)}`, lignes };
    },
  });
}

// Plafond hebdo Fable : la carte entière reste masquée tant qu’aucune fenêtre Fable n’est remontée par les sources.
// Une période sans fenêtre Fable laisse la carte visible mais vide : la masquer ferait croire à l'absence de données.
export function dessinerPlafondFable(el, ctx) {
  const tableFable = ctx.table('plafondsFable');
  const carte = globalThis.document?.getElementById('plafondFable');
  if (tableFable.status !== 'ok' || !tableFable.data.length) {
    el.replaceChildren();
    if (tableFable.status === 'ok') el.classList.remove('dash-skeleton');
    if (carte) carte.hidden = true;
    return;
  }
  if (carte) carte.hidden = false;
  el.replaceChildren();
  el.classList.remove('dash-skeleton');
  const fenetres = semainesDansPeriode(tableFable.data, ctx.periode, 'semaine', ctx.dernierJour());
  if (!fenetres.length) return;

  const enJetons = ctx.enJetons();
  const rows = fenetres.map((r, i) => {
    const consomme = enJetons ? nombreOuNul(r.consommeSortie) ?? 0 : Number(r.consomme);
    const plafond = nombreOuNul(enJetons ? r.sortie : r.plafond);
    return {
      ...r,
      cleBande: r.debutFenetre || `${r.semaine}-${i}`,
      jour: r.semaine,
      usd: Number(r.consomme),
      consomme,
      plafond,
    };
  });

  dessinerGraphePlafond(el, ctx, {
    rows,
    hauteur: 200,
    nbTicksY: 4,
    avecForfaits: false,
    contenuInfobulle: (r, multi) => {
      const lignes = [[null, tr('tip.100.fable'), libelles.statutFable(r)]];
      lignes.push([null, enJetons ? tr('tip.consomme.sortie') : tr('tip.consomme'), ctx.fmt(r.consomme)]);
      if (enJetons) lignes.push([null, tr('tip.consomme.usd'), ctx.usd(r.usd)]);
      const libPlafond = tr('tip.plafond') + (enJetons ? tr('tip.sortie') : '');
      const valPlafond = r.plafond == null ? `${tr('tip.au.moins')} ${ctx.fmt(r.consomme)}` : ctx.fmt(r.plafond);
      lignes.push([null, libPlafond, valPlafond]);
      return { entete: `${tr('tip.fenetre.fable')} ${jourSemaine(r.semaine, ctx.langue, multi)}`, lignes };
    },
  });
}

// Socle commun aux nuages temporels UTC (pentes entre relevés et fenêtres 5 h) : axes, points pleins/creux
// et cibles transparentes de 12 px pour survoler sans viser 4,5 px.
function dessinerNuageUtc(el, ctx, {
  rows, multi, margeY, formatY, estPlein, pointille = null, contenuInfobulle,
}) {
  const d3 = globalThis.d3;
  const largeur = el.clientWidth || 400;
  const hauteur = 200;
  const marges = { t: 12, r: 12, b: 26, l: 50 };
  const x = d3.scaleUtc(etendueUtc(rows), [marges.l, largeur - marges.r]);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.plafond) * margeY || 1], [hauteur - marges.b, marges.t]).nice();
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(largeur - marges.l - marges.r)).tickFormat(formatY),
  );
  svg.select('.domain').remove();
  const largTick = multi ? 115 : 90;
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).ticks(Math.max(2, Math.floor(largeur / largTick))).tickSize(0).tickPadding(8)
      .tickFormat(d => ctx.dateCourteUTC(d, multi)),
  );

  const cercles = svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 4.5)
    .attr('fill', r => (estPlein(r) ? couleurSerie(0) : 'var(--color-panel)'))
    .attr('stroke', couleurSerie(0))
    .attr('stroke-width', 2);
  if (pointille) cercles.attr('stroke-dasharray', pointille);

  const infobulle = creerInfobulle(el, ctx);
  // Cercles transparents plus grands que les points : la souris n’a pas à viser 4,5 px.
  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 12)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      // Le SVG est mis à l’échelle de la carte : on convertit les coordonnées du viewBox en pixels affichés.
      const echelle = el.clientWidth / largeur;
      const { entete, lignes } = contenuInfobulle(r);
      infobulle.show(entete, lignes, x(r.t) * echelle, y(r.plafond) * echelle);
    })
    .on('pointerleave', () => infobulle.hide());
}

// Un point par intervalle entre deux relevés ; plein seulement si l’intervalle fait au plus 12 h sans silence,
// car une pente mesurée sur plus long ou à travers un silence est moins sûre.
export function dessinerPentes(el, ctx) {
  const tablePentes = ctx.table('pentes');
  el.replaceChildren();
  if (tablePentes.status !== 'ok') return;
  el.classList.remove('dash-skeleton');
  const brutes = momentsDansPeriode(tablePentes.data, ctx.periode, 'fin', ctx.dernierJour(), ctx.fuseau?.());
  if (!brutes.length) return;

  const rows = brutes.map(r => ({
    ...r,
    tDebut: new Date(r.debut + ':00Z'),
    t: new Date(r.fin + ':00Z'),
    plafond: Number(r.plafond),
    heures: Number(r.heures),
  }));
  const multi = multiAnnees(rows.flatMap(r => [r.debut, r.fin, ctx.jourParis(r.tDebut), ctx.jourParis(r.t)]));

  dessinerNuageUtc(el, ctx, {
    rows,
    multi,
    margeY: 1.05,
    formatY: ctx.usd,
    estPlein: r => r.heures <= 12 && !estSilence(r),
    pointille: r => (estSilence(r) ? '2 2' : null),
    contenuInfobulle: r => {
      const ecartTxt = `${r.ecart} ${tr('tip.points')} ${tr('tip.en')} ${ctx.int(Math.round(r.heures))} h`;
      const lignes = [
        [null, tr('tip.100'), ctx.usd(r.plafond)],
        [null, tr('tip.ecart'), ecartTxt],
      ];
      if (estSilence(r)) lignes.push([null, tr('tip.releves'), tr('tip.prudence')]);
      const multiTip = multi || ctx.jourParis(r.tDebut).slice(0, 4) !== ctx.jourParis(r.t).slice(0, 4);
      return {
        entete: `${ctx.dateHeureParis(r.tDebut, multiTip)} → ${ctx.dateHeureParis(r.t, multiTip)}`,
        lignes,
      };
    },
  });
}

export function dessinerPlafond5h(el, ctx) {
  const tablePlafonds5h = ctx.table('plafonds5h');
  el.replaceChildren();
  if (tablePlafonds5h.status !== 'ok') return;
  el.classList.remove('dash-skeleton');
  const brutes = momentsDansPeriode(tablePlafonds5h.data, ctx.periode, 'moment', ctx.dernierJour(), ctx.fuseau?.());
  if (!brutes.length) return;

  const rows = brutes.map(r => ({
    ...r,
    t: new Date(r.moment + ':00Z'),
    usd: Number(r.plafond),
    plafond: Number(ctx.enJetons() ? r.sortie : r.plafond),
  }));
  const multi = multiAnnees(rows.flatMap(r => [r.moment, ctx.jourParis(r.t)]));

  dessinerNuageUtc(el, ctx, {
    rows,
    multi,
    margeY: 1.1,
    formatY: ctx.fmt,
    estPlein: r => libelles.atteint(r),
    contenuInfobulle: r => ({
      entete: ctx.dateHeureParis(r.t, multi),
      lignes: [
        [null, '', libelles.statut5h(r)],
        [null, tr('tip.plafond'), ctx.usd(r.usd)],
        [null, tr('tip.jetons.sortie'), ctx.compact(Number(r.sortie))],
      ],
    }),
  });
}
