// Graphiques de tendances : consommation par semaine / mois (et sa légende) et par jour.
import { libelles } from './libelles.js';
import { LANGUES, tr, multiAnnees } from './dico.js';
import { dansPeriode, semainesDansPeriode, moisDansPeriode } from './donnees.js';
import {
  JOUR_MS, couleurModele, couleurSerie, estSansTarif, filtrerSeriesActives,
  modelesSansTarif, nombreOuNul, serieEstSansTarif, seriesSemaines, texteCout, texteJetons,
} from './graphiques-calcul.js';
import { creerDefilement, creerInfobulle, largeurGraphe, stylerAxe } from './graphiques-socle.js';

function lignesTendances(ctx) {
  const estMois = ctx.grain === 'mois';
  const tableActive = ctx.table(estMois ? 'mois' : 'semaines');
  if (tableActive.status !== 'ok') return { estMois, ok: false, lignes: [], refCouleurs: [] };
  const dernier = ctx.dernierJour();
  const lignes = estMois
    ? moisDansPeriode(tableActive.data, ctx.periode, dernier)
    : semainesDansPeriode(tableActive.data, ctx.periode, 'debut', dernier);
  const tableSem = ctx.table('semaines');
  const refCouleurs = tableSem.status === 'ok' && tableSem.data.length ? tableSem.data : tableActive.data;
  return { estMois, ok: true, lignes, refCouleurs };
}

export function dessinerLegendeSemaines(el, ctx) {
  const { ok, lignes, refCouleurs } = lignesTendances(ctx);
  const sansTarif = modelesSansTarif(ctx);
  const liste = ok ? seriesSemaines(lignes, ctx.enJetons(), refCouleurs) : [];
  const entrees = liste.map(([cle, nom, ci]) => ({
    cle,
    nom,
    couleur: couleurSerie(ci),
    sansTarif: serieEstSansTarif(cle, nom, sansTarif),
  }));
  // En vue dollars, un modèle sans tarif vaut 0 $ et n’apparaît pas dans `seriesSemaines` : on le garde en légende
  // dès qu’il a été consommé sur la période active afin que le manque de tarif reste explicite.
  if (ok && sansTarif.size) {
    const dejaVues = new Set(entrees.map(e => e.cle));
    for (const [cle, nom, ci] of seriesSemaines(lignes, true, refCouleurs)) {
      if (dejaVues.has(cle) || !serieEstSansTarif(cle, nom, sansTarif)) continue;
      dejaVues.add(cle);
      entrees.push({ cle, nom, couleur: couleurSerie(ci), sansTarif: true });
    }
    const tableModeles = ctx.table?.('modeles');
    if (tableModeles?.status === 'ok') {
      const refSeries = seriesSemaines(refCouleurs, true, refCouleurs);
      for (const r of dansPeriode(tableModeles.data, ctx.periode, 'jour', ctx.dernierJour())) {
        if (!r.modele || (!estSansTarif(r) && !sansTarif.has(r.modele))) continue;
        const seul = new Set([r.modele]);
        if (entrees.some(e => serieEstSansTarif(e.cle, e.nom, seul))) continue;
        entrees.push({
          cle: null,
          nom: r.modele,
          couleur: couleurModele(r.modele, refSeries),
          sansTarif: true,
        });
      }
    }
  }
  el.replaceChildren(...entrees.map(({ nom, couleur, sansTarif: nonTarife }) => {
    const s = document.createElement('span');
    const p = document.createElement('i');
    p.style.background = couleur;
    s.append(p, nom);
    if (nonTarife) {
      const badge = document.createElement('b');
      badge.className = 'cc-pastille cc-ko cc-sans-tarif';
      badge.textContent = tr('modele.sansTarif');
      s.append(badge);
    }
    return s;
  }));
}

// La semaine ou le mois en cours est dessiné en transparence : son total n’est pas encore définitif.
export function dessinerSemaines(el, ctx) {
  const d3 = globalThis.d3;
  const { estMois, ok, lignes: brutes, refCouleurs } = lignesTendances(ctx);
  el.replaceChildren();
  if (!ok) return;
  el.classList.remove('dash-skeleton');
  if (!brutes.length) return;

  const cleDe = r => (estMois ? r.mois : r.debut);
  const rows = brutes.map(r => ({ ...r, cle: cleDe(r), usd: Number(r.cout), cout: Number(r[ctx.champ()]) }));
  const marges = { t: 22, r: 32, b: 26, l: 50 };
  const parBarre = estMois ? 42 : 30;
  const largeur = largeurGraphe(el, rows.length, parBarre, marges);
  const hauteur = 240;
  const maintenant = Date.now();
  const moisActuel = ctx.jourParis(new Date(maintenant)).slice(0, 7);
  const enCours = estMois
    ? r => r.mois === moisActuel
    : r => ctx.resetDu(r.debut).getTime() + 7 * JOUR_MS > maintenant;
  const SERIES = seriesSemaines(brutes, ctx.enJetons(), refCouleurs);
  const pile = d3.stack()
    .keys(SERIES.map(s => ctx.serie(s[0])))
    .value((d, k) => Number(d[k]) || 0)(rows);
  const x = d3.scaleBand(rows.map(r => r.cle), [marges.l, largeur - marges.r]).padding(0.25);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.cout) * 1.1 || 1], [hauteur - marges.b, marges.t]).nice();
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur)
    .attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const multi = multiAnnees(rows.map(r => r.cle));
  let largTick = 60;
  if (estMois) largTick = multi ? 72 : 52;
  else if (multi) largTick = 86;
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((largeur - marges.l) / largTick)));
  const formaterTick = d => (estMois ? ctx.moisCourt(d, multi) : ctx.jourCourt(d, multi));
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d, i) => (i % pas ? '' : formaterTick(d))),
  );

  svg.append('g').selectAll('g').data(pile).join('g')
    .attr('fill', (d, i) => couleurSerie(SERIES[i][2]))
    .selectAll('rect').data(d => d).join('rect')
    .attr('x', d => x(d.data.cle))
    .attr('width', x.bandwidth())
    .attr('y', d => y(d[1]))
    .attr('height', d => Math.max(0, y(d[0]) - y(d[1])))
    .attr('fill-opacity', d => (enCours(d.data) ? 0.45 : 1));

  const derniere = rows[rows.length - 1];
  const motBarreIncomp = estMois ? tr('bar.incomplet') : tr('bar.incomplete');
  svg.append('g').selectAll('text').data(rows.filter(r => r.manque && !enCours(r))).join('text')
    .text(motBarreIncomp)
    .attr('x', r => x(r.cle) + x.bandwidth() / 2)
    .attr('y', r => y(r.cout) - 6)
    .attr('text-anchor', 'middle')
    .attr('fill', 'var(--color-warn)')
    .style('font-size', 'var(--cds-font-size-caption)');
  if (derniere && enCours(derniere)) {
    svg.append('text').text(tr('en.cours'))
      .attr('x', x(derniere.cle) + x.bandwidth() / 2)
      .attr('y', y(derniere.cout) - 6)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--color-fg-muted)')
      .style('font-size', 'var(--cds-font-size-caption)');
  }

  const infobulle = creerInfobulle(el, ctx);
  const sep = LANGUES[ctx.langue].sep;
  const motTipIncomp = estMois ? tr('tip.incomplet') : tr('tip.incomplete');
  // Zones transparentes sur toute la hauteur : l’infobulle répond même au-dessus d’une barre basse.
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.cle))
    .attr('width', x.bandwidth())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      let entete;
      if (estMois) {
        entete = ctx.moisLong(r.mois);
      } else {
        const debutFen = ctx.resetDu(r.debut);
        const finFen = new Date(debutFen.getTime() + 7 * JOUR_MS);
        const jDeb = ctx.jourParis(debutFen);
        const jFin = ctx.jourParis(finFen);
        const multiTip = multi || multiAnnees([jDeb, jFin]);
        const fuseau = ctx.fuseau ? ctx.fuseau() : 'Europe/Paris';
        entete = `${tr('mot.du')} ${ctx.jourLong(jDeb, multiTip)} ${ctx.heureParis(debutFen)} `
          + `${tr('mot.au')} ${ctx.jourLong(jFin, multiTip)} ${ctx.heureParis(finFen)} (${fuseau})`;
      }
      const seriesActives = filtrerSeriesActives(SERIES, r, ctx.serie)
        .map(([c, n, ci]) => [couleurSerie(ci), n, ctx.fmt(Number(r[ctx.serie(c)]))]);
      const lignes = [
        [null, tr('tip.total'), ctx.fmt(r.cout)],
        ...seriesActives,
      ];
      if (ctx.enJetons()) lignes.push([null, tr('tip.cout'), ctx.usd(r.usd)]);
      lignes.push([null, tr('tip.reponses'), ctx.int(r.appels)]);
      if (r.manque) lignes.push([null, null, `${motTipIncomp}${sep}${r.manque}`]);
      infobulle.show(entete, lignes, defil.x(x(r.cle) + x.bandwidth() / 2), defil.y(y(r.cout)));
    })
    .on('pointerleave', () => infobulle.hide());
}

// Traits des resets déclarés à la main, un style et une légende par type (la remise à zéro calculée d’après le cycle
// reste en pointillé gris)
const RESET_HEBDO = {
  legende: 'cc-reset-precis', couleur: 'var(--color-fg)', pointille: null, libelle: () => tr('reset.decl'),
};
const RESET_FABLE = {
  legende: 'cc-reset-fable', couleur: 'var(--cc-accent)', pointille: '6 3', libelle: () => tr('reset.fable.decl'),
};
const RESET_COMPLET = {
  legende: 'cc-reset-complet', couleur: 'var(--cc-accent)', pointille: null, libelle: () => tr('reset.complet.decl'),
};
const STYLES_RESET = [RESET_HEBDO, RESET_FABLE, RESET_COMPLET];
function styleReset(r) {
  if (libelles.estResetComplet(r)) return RESET_COMPLET;
  return libelles.estResetFable(r) ? RESET_FABLE : RESET_HEBDO;
}

export function dessinerJours(el, ctx) {
  const d3 = globalThis.d3;
  const tableJours = ctx.table('jours');
  el.replaceChildren();
  if (tableJours.status !== 'ok') return;
  el.classList.remove('dash-skeleton');
  const brutes = dansPeriode(tableJours.data, ctx.periode, 'jour', ctx.dernierJour());
  if (!brutes.length) {
    // Légendes des resets déclarés : sans jour affiché, aucun trait n'est dessiné (relecture DSH)
    const legendes = STYLES_RESET.map(s => `#legJours .${s.legende}`).join(', ');
    globalThis.document?.querySelectorAll(legendes).forEach(node => {
      node.hidden = true;
    });
    return;
  }

  const rows = brutes.map(r => ({ ...r, cout: nombreOuNul(r.cout), v: nombreOuNul(r[ctx.champ()]) }));
  const marges = { t: 12, r: 8, b: 26, l: 50 };
  const largeur = largeurGraphe(el, rows.length, 7, marges);
  const hauteur = 240;
  const x = d3.scaleBand(rows.map(r => r.jour), [marges.l, largeur - marges.r]).padding(0.2);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.v) * 1.05 || 1], [hauteur - marges.b, marges.t]).nice();
  const haut = r => y(r.v ?? 0); // valeur inconnue : pas de barre, sinon l'échelle rend NaN
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur)
    .attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();

  // L’axe des jours n’étiquette que les jours de remise à zéro (un sur `pas` si la place manque) : une date par
  // jour serait illisible sur des mois d’historique. Si une fenêtre courte n’en croise aucune, repli sur `pasJours`.
  const multi = multiAnnees(rows.map(r => r.jour));
  const largTick = multi ? 95 : 70;
  const maxTicks = Math.max(1, Math.floor((largeur - marges.l) / largTick));
  const remiseDe = j => ctx.resetsDuJourParis(j)[0] ?? null;
  const nbRemises = rows.filter(r => remiseDe(r.jour)).length;
  const pas = Math.max(1, Math.ceil(nbRemises / maxTicks));
  const pasJours = Math.max(1, Math.ceil(rows.length / maxTicks));
  let rangRemise = 0;
  const formaterJour = (d, i) => {
    if (nbRemises > 0) return remiseDe(d) && rangRemise++ % pas === 0 ? ctx.jourCourt(d, multi) : '';
    return i % pasJours === 0 ? ctx.jourCourt(d, multi) : '';
  };
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat(formaterJour),
  );

  const remises = rows.filter(r => remiseDe(r.jour)).map(r => ({ jour: r.jour, t: remiseDe(r.jour) }));
  // Le trait tombe à l’heure exacte dans la bande du jour, pas au début de la bande.
  const posReset = o => x(o.jour) + x.step() * ctx.heureParisDec(o.t) / 24;
  svg.append('g').selectAll('line').data(remises).join('line')
    .attr('x1', posReset).attr('x2', posReset)
    .attr('y1', marges.t).attr('y2', hauteur - marges.b)
    .attr('stroke', 'var(--cds-chart-reference)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '4 3');

  // Heure de Paris, comme l’axe des jours : un reset déclaré à 23 h UTC tombe le lendemain à Paris.
  const tableResets = ctx.table('resets');
  const precis = tableResets.status === 'ok'
    ? tableResets.data
      .filter(p => p.quand)
      .map(p => ({
        t: new Date(Date.parse(p.quand + ':00Z')),
        style: styleReset(p),
        note: p.note || '',
      }))
    : [];
  const precisDe = j => precis.filter(p => ctx.jourParis(p.t) === j);
  const dessines = rows.flatMap(r => precisDe(r.jour).map(p => ({ jour: r.jour, t: p.t, style: p.style })));
  for (const style of STYLES_RESET) {
    const traits = dessines.filter(p => p.style === style);
    svg.append('g').selectAll('line').data(traits).join('line')
      .attr('x1', posReset).attr('x2', posReset)
      .attr('y1', marges.t).attr('y2', hauteur - marges.b)
      .attr('stroke', style.couleur)
      .attr('stroke-width', 1.5)
      .attr('stroke-dasharray', style.pointille);
    // Chaque légende de reset déclaré n’apparaît que s’il y a au moins un trait de ce type à expliquer.
    globalThis.document?.querySelectorAll(`#legJours .${style.legende}`).forEach(node => {
      node.hidden = !traits.length;
    });
  }

  // Jours sans journaux : bande pleine hauteur, pour qu’une barre basse n’y passe pas pour un jour calme.
  svg.append('g').selectAll('rect').data(rows.filter(r => r.manque)).join('rect')
    .attr('x', r => x(r.jour) - x.step() * 0.1)
    .attr('width', x.step())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'var(--color-warn)')
    .attr('fill-opacity', 0.25);

  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.jour))
    .attr('width', x.bandwidth())
    .attr('y', haut)
    .attr('height', r => Math.max(0, y(0) - haut(r)))
    .attr('rx', 2)
    .attr('fill', couleurSerie(0));

  const infobulle = creerInfobulle(el, ctx);
  const sep = LANGUES[ctx.langue].sep;
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.jour) - x.step() * 0.1)
    .attr('width', x.step())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const remise = remiseDe(r.jour);
      const noteRem = remise ? ` (${tr('remise')} ${tr('mot.a')} ${ctx.heureParis(remise)})` : '';
      const notesPrecis = precisDe(r.jour).map(p => {
        const paren = p.note ? ` (${p.note})` : '';
        const lib = p.style.libelle();
        return ` ; ${lib} ${tr('mot.a')} ${ctx.heureTexte(p.t)}${paren}`;
      }).join('');
      const lignes = [
        [null, tr('tip.cout'), texteCout(r.cout, ctx)],
        [null, tr('tip.reponses'), ctx.int(r.appels)],
        [null, tr('tip.jetons'), texteJetons(r.jetons, ctx)],
      ];
      if (r.manque) lignes.push([null, null, `${tr('tip.incomplet')}${sep}${r.manque}`]);
      infobulle.show(
        ctx.jourLong(r.jour, multi) + noteRem + notesPrecis,
        lignes,
        defil.x(x(r.jour) + x.bandwidth() / 2),
        defil.y(haut(r)),
      );
    })
    .on('pointerleave', () => infobulle.hide());
}
