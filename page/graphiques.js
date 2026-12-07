// Graphiques D3 et tableaux de conso-tokens (9 graphiques + 2 tableaux).
// Utilise globalThis.d3 (vendor/d3.v7.min.js) et les variables CSS --cc-serie-0..7 directement dans SVG.
import { libelles } from './libelles.js';
import { LANGUES, tr, jourSemaine } from './dico.js';
import { dansPeriode } from './donnees.js';

const JOUR_MS = 86_400_000;
const NB_SERIES = 8;

// Ordre connu des séries (couleurs stables) ; les modèles hors de cette liste sont triés par coût décroissant.
const ORDRE_SERIES = [
  ['opus55', 'Opus 5.5'],
  ['opus48', 'Opus 4.8'],
  ['sonnet', 'Sonnet'],
  ['haiku', 'Haiku'],
];

export const couleurSerie = i => `var(--cc-serie-${i % NB_SERIES})`;

export function nomSerie(cle) {
  const connu = ORDRE_SERIES.find(s => s[0] === cle);
  if (connu) return connu[1];
  return cle
    .replace(/^m_/, '')
    .replace(/([0-9])-([0-9])/g, '$1.$2')
    .replace(/_/g, ' ')
    .replace(/^./, x => x.toUpperCase());
}

// Rend [clé, nom, indiceCouleur]. La couleur suit le rang dans l’ordre complet (séries vides comprises)
// afin de rester stable quel que soit l’unité ou l’apparition d’un nouveau modèle.
export function seriesSemaines(rows, enJetons) {
  const usd = new Map();
  const jet = new Map();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (('j' + k) in r) {
        usd.set(k, (usd.get(k) ?? 0) + (Number(r[k]) || 0));
        jet.set(k, (jet.get(k) ?? 0) + (Number(r['j' + k]) || 0));
      }
    }
  }
  const rang = c => {
    const i = ORDRE_SERIES.findIndex(s => s[0] === c);
    return i < 0 ? Infinity : i;
  };
  const ordre = [...usd.keys()].sort((a, b) => (
    rang(a) - rang(b)
    || usd.get(b) - usd.get(a)
    || jet.get(b) - jet.get(a)
    || (a < b ? -1 : 1)
  ));
  const vu = enJetons ? jet : usd;
  return ordre.map((c, i) => [c, nomSerie(c), i]).filter(([c]) => vu.get(c) > 0);
}

// Associe un nom de modèle affiché (« Opus 5.5 », « Sonnet 5.5 », « Opus 4.6 ») à sa couleur de série.
export function couleurModele(nom, series) {
  const cible = String(nom ?? '').toLowerCase();
  for (const [, lib, ci] of series) {
    if (lib.toLowerCase() === cible) return couleurSerie(ci);
  }
  for (const [, lib, ci] of series) {
    if (cible.startsWith(lib.toLowerCase())) return couleurSerie(ci);
  }
  const iOrdre = ORDRE_SERIES.findIndex(([, lib]) => cible.startsWith(lib.toLowerCase()));
  if (iOrdre >= 0) return couleurSerie(iOrdre);
  return couleurSerie(0);
}

const silence = r => r.silence === true || r.silence === 'true';

export function horsPC(r, ctx) {
  if (libelles.vide(r.horsEstime) || libelles.vide(r.pctFin)) return '';
  return `≈ ${ctx.dec(r.horsEstime)} ${tr('tip.pts')} ${tr('tip.sur')} ${r.pctFin} %`;
}

// Largeur minimale par barre pour les graphes larges avec défilement horizontal.
const largeurGraphe = (el, n, parBarre, m) => Math.max(
  el.clientWidth || 600,
  Math.ceil(m.l + m.r + n * parBarre),
);

// Cadre de défilement horizontal ouvert sur la fin (plus récent) + axe vertical cloné fixe à gauche.
function creerDefilement(el, W, m, H) {
  const d3 = globalThis.d3;
  const box = document.createElement('div');
  box.className = 'cc-defil';
  el.append(box);
  const large = W > (el.clientWidth || 600);
  if (large) {
    box.addEventListener('scroll', () => {
      const tipEl = el.querySelector('.cc-tip');
      if (tipEl) tipEl.hidden = true;
    }, { passive: true });
    requestAnimationFrame(() => {
      box.scrollLeft = box.scrollWidth;
      const axe = box.querySelector('svg > g');
      if (!axe) return;
      const calque = d3.select(el).insert('svg', '.cc-tip')
        .attr('class', 'cc-axe-fixe')
        .attr('width', m.l + 4)
        .attr('height', H)
        .attr('viewBox', `0 0 ${m.l + 4} ${H}`)
        .attr('aria-hidden', 'true');
      calque.node().append(axe.cloneNode(true));
    });
  }
  const echelle = () => {
    const svgEl = box.querySelector('svg');
    return svgEl ? svgEl.getBoundingClientRect().width / W || 1 : 1;
  };
  return {
    box,
    largeur: large ? W : '100%',
    x: v => v * echelle() - box.scrollLeft,
    y: v => v * echelle(),
  };
}

function creerInfobulle(el, ctx) {
  let tipEl = el.querySelector('.cc-tip');
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'cc-tip';
    tipEl.hidden = true;
    el.append(tipEl);
  }
  return {
    show(entete, lignes, x, y) {
      tipEl.replaceChildren();
      const head = document.createElement('div');
      head.className = 'cc-tip-head';
      head.textContent = entete;
      tipEl.append(head);
      const sep = LANGUES[ctx.langue].sep;
      for (const [couleur, nom, val] of lignes) {
        const ligne = document.createElement('div');
        if (couleur) {
          const puce = document.createElement('i');
          puce.style.background = couleur;
          ligne.append(puce);
        }
        ligne.append(document.createTextNode(nom ? `${nom}${sep}${val}` : val));
        tipEl.append(ligne);
      }
      tipEl.hidden = false;
      const w = tipEl.offsetWidth;
      const W = el.clientWidth;
      tipEl.style.left = Math.max(0, Math.min(W - w, x - w / 2)) + 'px';
      tipEl.style.top = Math.max(0, y - tipEl.offsetHeight - 8) + 'px';
    },
    hide() {
      tipEl.hidden = true;
    },
  };
}

function stylerAxe(g, axe) {
  g.call(axe).attr('font-size', null).attr('font-family', null);
  g.selectAll('text')
    .attr('fill', 'var(--color-fg-muted)')
    .style('font-size', 'var(--cds-font-size-caption)');
  g.selectAll('.domain').attr('stroke', 'var(--cds-chart-axis)');
  g.selectAll('.tick line').attr('stroke', 'var(--cds-chart-grid)');
}

// Tronque un libellé SVG au pixel près avec « … » pour éviter qu’un chemin très long n’écrase les barres.
export function tronquerTexte(texte, largMax, mesurer) {
  const brut = String(texte ?? '');
  if (!brut) return { texte: '', tronque: false };
  if (largMax <= 0) return { texte: '…', tronque: true };
  if (mesurer(brut) <= largMax) return { texte: brut, tronque: false };
  const chars = Array.from(brut);
  let bas = 0;
  let haut = chars.length;
  while (bas < haut) {
    const mil = Math.ceil((bas + haut) / 2);
    if (mesurer(chars.slice(0, mil).join('') + '…') <= largMax) bas = mil;
    else haut = mil - 1;
  }
  return { texte: chars.slice(0, bas).join('') + '…', tronque: true };
}

// Barres horizontales : une ligne par élément, libellé à gauche (ou au-dessus sur petit écran), valeur au bout.
function dessinerBarresHorizontales(el, rows, cle, val, fmt, couleur, { tronquerLibelle = false } = {}) {
  const d3 = globalThis.d3;
  el.replaceChildren();
  el.classList.remove('dash-skeleton');
  const W = el.clientWidth || 320;
  const hauteurLigne = 28;
  const svg = d3.select(el).append('svg').attr('width', '100%');
  const lab = svg.append('g').selectAll('text').data(rows).join('text')
    .text(d => d[cle])
    .attr('y', (d, i) => i * hauteurLigne + 18)
    .attr('fill', 'var(--color-fg)')
    .style('font-size', 'var(--cds-font-size-caption)');
  let gauche = 0;
  lab.each(function () { gauche = Math.max(gauche, this.getComputedTextLength()); });

  const vals = svg.append('g').selectAll('text').data(rows).join('text')
    .text(d => fmt(d[val]))
    .attr('fill', 'var(--color-fg-muted)')
    .style('font-size', 'var(--cds-font-size-caption)');
  let droite = 0;
  vals.each(function () { droite = Math.max(droite, this.getComputedTextLength()); });

  // Plafonne la colonne libellés (ex. chemins longs) avec « … » + <title> au lieu d’empiler toute la carte.
  const largDispo = W - droite - 10;
  const maxGauche = tronquerLibelle && largDispo >= 180
    ? Math.max(96, Math.floor(largDispo * 0.42))
    : null;
  if (maxGauche !== null && gauche > maxGauche) {
    gauche = 0;
    lab.each(function (d) {
      const complet = String(d[cle] ?? '');
      const noeud = d3.select(this);
      const res = tronquerTexte(complet, maxGauche, s => noeud.text(s).node().getComputedTextLength());
      noeud.text(res.texte).classed('cc-lib-tronque', res.tronque);
      gauche = Math.max(gauche, this.getComputedTextLength());
      if (res.tronque) noeud.insert('title', () => this.firstChild).text(complet);
    });
  }

  // Si les libellés laissent moins de 80 px aux barres, ils passent au-dessus au lieu d’être tronqués.
  const dessus = gauche + 10 + droite + 80 > W;
  gauche = dessus ? 0 : gauche + 10;
  const nbLignes = rows.map(() => 1);
  if (dessus) {
    lab.each(function (d, i) {
      if (this.getComputedTextLength() <= W) return;
      const t = d3.select(this).text(null);
      const mes = t.append('tspan');
      const larg = s => mes.text(s).node().getComputedTextLength();
      const lignes = [''];
      for (const mot of String(d[cle]).split(' ')) {
        const k = lignes.length - 1;
        const essai = lignes[k] ? lignes[k] + ' ' + mot : mot;
        if (larg(essai) <= W) { lignes[k] = essai; continue; }
        if (lignes[k]) lignes.push('');
        for (const c of mot) {
          const j = lignes.length - 1;
          if (lignes[j] && larg(lignes[j] + c) > W) lignes.push(c);
          else lignes[j] += c;
        }
      }
      mes.remove();
      lignes.forEach((l, j) => t.append('tspan').attr('x', 0).attr('dy', j ? 14 : null).text(l));
      nbLignes[i] = lignes.length;
    });
  }

  const debut = [0];
  rows.forEach((d, i) => debut.push(debut[i] + (dessus ? 44 + (nbLignes[i] - 1) * 14 : hauteurLigne)));
  const yBarre = i => debut[i] + (dessus ? 22 + (nbLignes[i] - 1) * 14 : 6);
  svg.attr('viewBox', `0 0 ${W} ${debut[rows.length] + 4}`);
  lab.attr('y', (d, i) => debut[i] + (dessus ? 14 : 18));

  const x = d3.scaleLinear([0, d3.max(rows, d => d[val]) || 1], [0, Math.max(10, W - gauche - droite - 10)]);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', gauche)
    .attr('y', (d, i) => yBarre(i))
    .attr('width', d => Math.max(1, x(d[val])))
    .attr('height', 16)
    .attr('rx', 4)
    .attr('fill', typeof couleur === 'function' ? couleur : () => couleur);
  vals.attr('x', d => gauche + x(d[val]) + 6).attr('y', (d, i) => yBarre(i) + 12);
}

export function dessinerLegendeSemaines(el, ctx) {
  const g = ctx.table('semaines');
  const liste = g.status === 'ok' ? seriesSemaines(g.data, ctx.enJetons()) : [];
  el.replaceChildren(...liste.map(([, nom, ci]) => {
    const s = document.createElement('span');
    const p = document.createElement('i');
    p.style.background = couleurSerie(ci);
    s.append(p, nom);
    return s;
  }));
}

// 1. Semaines : barres empilées par modèle.
export function dessinerSemaines(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('semaines');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  el.replaceChildren();
  el.classList.remove('dash-skeleton');

  const rows = g.data.map(r => ({ ...r, usd: Number(r.cout), cout: Number(r[ctx.champ()]) }));
  const m = { t: 22, r: 32, b: 26, l: 50 };
  const W = largeurGraphe(el, rows.length, 30, m);
  const H = 240;
  const enCours = r => new Date(r.debut + 'T12:00:00Z').getTime() + 7 * JOUR_MS > Date.now();
  const SERIES = seriesSemaines(g.data, ctx.enJetons());
  const pile = d3.stack()
    .keys(SERIES.map(s => ctx.serie(s[0])))
    .value((d, k) => Number(d[k]) || 0)(rows);
  const x = d3.scaleBand(rows.map(r => r.debut), [m.l, W - m.r]).padding(0.25);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.cout) * 1.1 || 1], [H - m.b, m.t]).nice();
  const defil = creerDefilement(el, W, m, H);
  const svg = d3.select(defil.box).append('svg').attr('width', defil.largeur).attr('viewBox', `0 0 ${W} ${H}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${m.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((W - m.l) / 60)));
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${H - m.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d, i) => (i % pas ? '' : ctx.jourCourt(d))),
  );

  svg.append('g').selectAll('g').data(pile).join('g')
    .attr('fill', (d, i) => couleurSerie(SERIES[i][2]))
    .selectAll('rect').data(d => d).join('rect')
    .attr('x', d => x(d.data.debut))
    .attr('width', x.bandwidth())
    .attr('y', d => y(d[1]))
    .attr('height', d => Math.max(0, y(d[0]) - y(d[1])))
    .attr('fill-opacity', d => (enCours(d.data) ? 0.45 : 1));

  const der = rows[rows.length - 1];
  svg.append('g').selectAll('text').data(rows.filter(r => r.manque && !enCours(r))).join('text')
    .text(tr('bar.incomplete'))
    .attr('x', r => x(r.debut) + x.bandwidth() / 2)
    .attr('y', r => y(r.cout) - 6)
    .attr('text-anchor', 'middle')
    .attr('fill', 'var(--color-warn)')
    .style('font-size', 'var(--cds-font-size-caption)');
  if (der && enCours(der)) {
    svg.append('text').text(tr('en.cours'))
      .attr('x', x(der.debut) + x.bandwidth() / 2)
      .attr('y', y(der.cout) - 6)
      .attr('text-anchor', 'middle')
      .attr('fill', 'var(--color-fg-muted)')
      .style('font-size', 'var(--cds-font-size-caption)');
  }

  const tip = creerInfobulle(el, ctx);
  const sep = LANGUES[ctx.langue].sep;
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.debut))
    .attr('width', x.bandwidth())
    .attr('y', m.t)
    .attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const debutFen = ctx.resetDu(r.debut);
      const finFen = new Date(debutFen.getTime() + 7 * JOUR_MS);
      const entete = `${tr('mot.du')} ${ctx.jourLong(ctx.jourParis(debutFen))} ${ctx.heureParis(debutFen)} `
        + `${tr('mot.au')} ${ctx.jourLong(ctx.jourParis(finFen))} ${ctx.heureParis(finFen)} ${tr('paris')}`;
      const seriesActives = SERIES
        .filter(([c]) => Number(r[ctx.serie(c)]) > 0)
        .map(([c, n, ci]) => [couleurSerie(ci), n, ctx.fmt(Number(r[ctx.serie(c)]))]);
      const lignes = [
        [null, tr('tip.total'), ctx.fmt(r.cout)],
        ...seriesActives,
      ];
      if (ctx.enJetons()) lignes.push([null, tr('tip.cout'), ctx.usd(r.usd)]);
      lignes.push([null, tr('tip.reponses'), ctx.int(r.appels)]);
      if (r.manque) lignes.push([null, null, `${tr('tip.incomplete')}${sep}${r.manque}`]);
      tip.show(entete, lignes, defil.x(x(r.debut) + x.bandwidth() / 2), defil.y(y(r.cout)));
    })
    .on('pointerleave', () => tip.hide());
}

// 2. Jours : barres + traits de remise à zéro du cycle et resets hebdo déclarés.
export function dessinerJours(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('jours');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  el.replaceChildren();
  el.classList.remove('dash-skeleton');

  const rows = g.data.map(r => ({ ...r, cout: Number(r.cout), v: Number(r[ctx.champ()]) }));
  const m = { t: 12, r: 8, b: 26, l: 50 };
  const W = largeurGraphe(el, rows.length, 7, m);
  const H = 240;
  const x = d3.scaleBand(rows.map(r => r.jour), [m.l, W - m.r]).padding(0.2);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.v) * 1.05 || 1], [H - m.b, m.t]).nice();
  const defil = creerDefilement(el, W, m, H);
  const svg = d3.select(defil.box).append('svg').attr('width', defil.largeur).attr('viewBox', `0 0 ${W} ${H}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${m.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();

  const remiseDe = j => ctx.resetsDuJourParis(j)[0] ?? null;
  const nbRemises = rows.filter(r => remiseDe(r.jour)).length;
  const pas = Math.max(1, Math.ceil(nbRemises / Math.max(1, Math.floor((W - m.l) / 70))));
  let n = 0;
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${H - m.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8)
      .tickFormat(d => (remiseDe(d) && n++ % pas === 0 ? ctx.jourCourt(d) : '')),
  );

  const remises = rows.filter(r => remiseDe(r.jour)).map(r => ({ jour: r.jour, t: remiseDe(r.jour) }));
  const posReset = o => x(o.jour) + x.step() * ctx.heureParisDec(o.t) / 24;
  svg.append('g').selectAll('line').data(remises).join('line')
    .attr('x1', posReset).attr('x2', posReset)
    .attr('y1', m.t).attr('y2', H - m.b)
    .attr('stroke', 'var(--cds-chart-reference)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '4 3');

  // Resets précis déclarés (table « resets ») : trait plein à l’heure de Paris.
  const rs = ctx.table('resets');
  const precis = rs.status === 'ok'
    ? rs.data.filter(p => p.quand).map(p => ({ t: new Date(Date.parse(p.quand + ':00Z')), note: p.note || '' }))
    : [];
  const precisDe = j => precis.filter(p => ctx.jourParis(p.t) === j);
  const dessines = rows.flatMap(r => precisDe(r.jour).map(p => ({ jour: r.jour, t: p.t })));
  svg.append('g').selectAll('line').data(dessines).join('line')
    .attr('x1', posReset).attr('x2', posReset)
    .attr('y1', m.t).attr('y2', H - m.b)
    .attr('stroke', 'var(--color-fg)')
    .attr('stroke-width', 1.5);
  document.querySelectorAll('#legJours .cc-reset-precis').forEach(node => {
    node.hidden = !dessines.length;
  });

  // Jours sans journaux (trous déclarés) : bande pleine hauteur.
  svg.append('g').selectAll('rect').data(rows.filter(r => r.manque)).join('rect')
    .attr('x', r => x(r.jour) - x.step() * 0.1)
    .attr('width', x.step())
    .attr('y', m.t)
    .attr('height', H - m.t - m.b)
    .attr('fill', 'var(--color-warn)')
    .attr('fill-opacity', 0.25);

  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.jour))
    .attr('width', x.bandwidth())
    .attr('y', r => y(r.v))
    .attr('height', r => Math.max(0, y(0) - y(r.v)))
    .attr('rx', 2)
    .attr('fill', couleurSerie(0));

  const tip = creerInfobulle(el, ctx);
  const sep = LANGUES[ctx.langue].sep;
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.jour) - x.step() * 0.1)
    .attr('width', x.step())
    .attr('y', m.t)
    .attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const rem = remiseDe(r.jour);
      const noteRem = rem ? ` (${tr('remise')} ${tr('mot.a')} ${ctx.heureParis(rem)})` : '';
      const notesPrecis = precisDe(r.jour).map(p => {
        const paren = p.note ? ` (${p.note})` : '';
        return ` ; ${tr('reset.decl')} ${tr('mot.a')} ${ctx.heureTexte(p.t)}${paren}`;
      }).join('');
      const lignes = [
        [null, tr('tip.cout'), ctx.usd(r.cout)],
        [null, tr('tip.reponses'), ctx.int(r.appels)],
        [null, tr('tip.jetons'), ctx.compact(r.jetons)],
      ];
      if (r.manque) lignes.push([null, null, `${tr('tip.incomplet')}${sep}${r.manque}`]);
      tip.show(
        ctx.jourLong(r.jour) + noteRem + notesPrecis,
        lignes,
        defil.x(x(r.jour) + x.bandwidth() / 2),
        defil.y(y(r.v)),
      );
    })
    .on('pointerleave', () => tip.hide());
}

// 3. Types de jetons : part du volume contre part du coût.
export function dessinerTypes(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('types');
  el.replaceChildren();
  if (g.status !== 'ok') return;
  el.classList.remove('dash-skeleton');

  const somme = new Map();
  for (const r of dansPeriode(g.data, ctx.periode)) {
    const code = libelles.codeType(r.type);
    const t = somme.get(code) ?? { code, jetons: 0, cout: 0 };
    t.jetons += Number(r.jetons);
    t.cout += Number(r.cout);
    somme.set(code, t);
  }
  const rows = [...somme.values()];
  const tj = d3.sum(rows, r => r.jetons) || 1;
  const tc = d3.sum(rows, r => r.cout) || 1;
  const sep = LANGUES[ctx.langue].sep;

  for (const r of rows) {
    const bloc = document.createElement('div');
    bloc.className = 'cc-split-row';
    const titre = document.createElement('div');
    titre.textContent = `${libelles.type(r.code)}${sep}${ctx.compact(r.jetons)} `
      + `${tr('mot.jetons')}, ${ctx.usd(r.cout)}`;
    bloc.append(titre);
    const bars = document.createElement('div');
    bars.className = 'cc-split-bars';
    const paires = [
      [tr('mot.jetons'), r.jetons / tj, couleurSerie(4)],
      [tr('mot.cout'), r.cout / tc, couleurSerie(0)],
    ];
    for (const [nom, part, coul] of paires) {
      const lib = document.createElement('span');
      lib.textContent = nom;
      const piste = document.createElement('div');
      piste.className = 'cc-bar-track';
      const barre = document.createElement('div');
      barre.className = 'cc-bar';
      barre.style.width = Math.max(0.5, part * 100) + '%';
      barre.style.background = coul;
      piste.append(barre);
      const val = document.createElement('span');
      val.textContent = ctx.pct(part);
      val.className = 'cc-num';
      bars.append(lib, piste, val);
    }
    bloc.append(bars);
    el.append(bloc);
  }
}

// 4. Taille du contexte à chaque appel.
export function dessinerContexte(el, ctx) {
  const g = ctx.table('contexte');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  const somme = new Map(libelles.TRANCHES.map(t => [t, 0]));
  for (const r of dansPeriode(g.data, ctx.periode)) {
    const c = libelles.codeTranche(r.tranche);
    if (somme.has(c)) somme.set(c, somme.get(c) + Number(r.appels));
  }
  const rows = [...somme].map(([code, appels]) => ({ code, libelle: libelles.tranche(code), appels }));
  const couleurTranche = d => (
    libelles.GROS.includes(d.code) ? 'var(--cds-chart-status-critical)' : couleurSerie(0)
  );
  dessinerBarresHorizontales(el, rows, 'libelle', 'appels', ctx.int, couleurTranche);
}

const trierParUnite = (rows, champ) => rows
  .map(r => ({ ...r, v: Number(r[champ]) }))
  .sort((a, b) => b.v - a.v);

// 5. Par dossier de travail.
export function dessinerProjets(el, ctx) {
  const g = ctx.table('projets');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  const somme = new Map();
  for (const r of dansPeriode(g.data, ctx.periode)) {
    const t = somme.get(r.projet) ?? { projet: r.projet, cout: 0, jetons: 0 };
    t.cout += Number(r.cout);
    t.jetons += Number(r.jetons);
    somme.set(r.projet, t);
  }
  const rows = trierParUnite([...somme.values()], ctx.champ());
  dessinerBarresHorizontales(el, rows, 'projet', 'v', ctx.fmt, couleurSerie(0), { tronquerLibelle: true });
}

// 6. Par modèle.
export function dessinerModeles(el, ctx) {
  const g = ctx.table('modeles');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  const sem = ctx.table('semaines');
  const series = sem.status === 'ok' ? seriesSemaines(sem.data, ctx.enJetons()) : [];
  const somme = new Map();
  for (const r of dansPeriode(g.data, ctx.periode)) {
    const t = somme.get(r.modele) ?? { modele: r.modele, cout: 0, jetons: 0 };
    t.cout += Number(r.cout);
    t.jetons += Number(r.jetons);
    somme.set(r.modele, t);
  }
  const rows = trierParUnite([...somme.values()], ctx.champ());
  dessinerBarresHorizontales(el, rows, 'modele', 'v', ctx.fmt, d => couleurModele(d.modele, series));
}

// Somme des reconstructions du cache par fil et par cause sur la période choisie.
export function calculerSommeReconstructions(ctx) {
  const g = ctx.table('reconstructions');
  if (g.status !== 'ok') return null;
  const somme = new Map(libelles.FILS.map(f => [
    f,
    new Map(['total', ...libelles.CAUSES].map(c => [c, { cout: 0, jetons: 0, nombre: 0 }])),
  ]));
  for (const r of dansPeriode(g.data, ctx.periode)) {
    const fil = libelles.vide(r.fil) ? 'principal' : r.fil;
    const t = somme.get(fil)?.get(r.cause);
    if (t) {
      t.cout += Number(r.cout);
      t.jetons += Number(r.jetons);
      t.nombre += Number(r.nombre);
    }
  }
  return somme;
}

// 7. Reconstructions du cache.
export function dessinerReconstructions(el, ctx) {
  const somme = calculerSommeReconstructions(ctx);
  if (!somme) { el.replaceChildren(); return; }
  const rows = libelles.FILS.flatMap(fil => libelles.CAUSES.map(c => {
    const entree = somme.get(fil).get(c);
    const nombre = entree.nombre;
    const motFois = nombre === 1 ? tr('rec.fois1') : tr('rec.fois');
    return {
      fil,
      cause: `${libelles.fil(fil)} · ${libelles.cause(c)} (${ctx.int(nombre)} ${motFois})`,
      v: entree[ctx.champ()],
    };
  }));
  const couleurFil = d => (d.fil === 'sousAgent' ? couleurSerie(4) : couleurSerie(0));
  dessinerBarresHorizontales(el, rows, 'cause', 'v', ctx.fmt, couleurFil);
}

export function formaterPartReconstructions(ctx) {
  const somme = calculerSommeReconstructions(ctx);
  if (!somme) return '—';
  const champ = ctx.champ();
  const sep = LANGUES[ctx.langue].sep;
  // Pertes = toutes les causes hors compactage (dont l’écriture du résumé reste inévitable).
  return libelles.FILS.map(fil => {
    const s = somme.get(fil);
    const tot = s.get('total')[champ];
    const perdu = libelles.CAUSES.filter(c => c !== 'compactage').reduce((n, c) => n + s.get(c)[champ], 0);
    const compact = s.get('compactage')[champ];
    if (!tot) return `${libelles.fil(fil)}${sep}—`;
    const partPerdue = `${ctx.fmt(perdu)} ${tr('rec.perdus')} (${ctx.pct(perdu / tot)} ${tr('rec.part')})`;
    const partCompact = compact ? ` + ${ctx.fmt(compact)} ${tr('rec.compact')}` : '';
    return `${libelles.fil(fil)}${sep}${partPerdue}${partCompact}`;
  }).join(' · ');
}

function couleurFondPointPlafond(r) {
  if (r.changement) return libelles.atteint(r) ? 'var(--color-fg-muted)' : 'var(--color-panel)';
  return libelles.atteint(r) ? 'var(--cc-accent)' : 'var(--color-panel)';
}

// 8. Plafond hebdo, semaine par semaine.
export function dessinerPlafond(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('plafondsHebdo');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  el.replaceChildren();
  el.classList.remove('dash-skeleton');

  const enJetons = ctx.enJetons();
  const num = v => (v == null ? null : Number(v));
  const fo = ctx.table('forfaits');
  const entrees = fo.status === 'ok' ? fo.data : [];
  const forfaitDe = s => entrees.reduce((f, e) => (e.semaine <= s ? e.forfait : f), '');
  const chg = new Set(
    entrees.filter(e => e.changement === true || e.changement === 'true').map(e => e.semaine),
  );

  const rows = g.data.map(r => {
    const consomme = enJetons ? num(r.consommeSortie) ?? 0 : Number(r.consomme);
    const plafond = num(enJetons ? r.sortie : r.plafond);
    return {
      ...r,
      usd: Number(r.consomme),
      consomme,
      plafond,
      forfait: forfaitDe(r.semaine),
      changement: chg.has(r.semaine),
    };
  });
  const aChangement = rows.some(r => r.changement);
  document.querySelectorAll('[data-forfait-legende]').forEach(s => { s.hidden = !aChangement; });

  const m = { t: 22, r: 8, b: 26, l: 50 };
  const W = largeurGraphe(el, rows.length, 44, m);
  const H = 240;
  const x = d3.scaleBand(rows.map(r => r.semaine), [m.l, W - m.r]).padding(0.3);
  const y = d3.scaleLinear([0, d3.max(rows, r => Math.max(r.consomme, r.plafond ?? 0)) * 1.15 || 1], [H - m.b, m.t])
    .nice();
  const defil = creerDefilement(el, W, m, H);
  const svg = d3.select(defil.box).append('svg').attr('width', defil.largeur).attr('viewBox', `0 0 ${W} ${H}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${m.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(W - m.l - m.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((W - m.l) / 60)));
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${H - m.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d, i) => (i % pas ? '' : ctx.jourCourt(d))),
  );

  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.semaine))
    .attr('width', x.bandwidth())
    .attr('y', r => y(r.consomme))
    .attr('height', r => Math.max(0, y(0) - y(r.consomme)))
    .attr('rx', 3)
    .attr('fill', 'var(--cc-accent)')
    .attr('fill-opacity', 0.38);

  svg.append('g').selectAll('line').data(rows.filter(r => r.changement)).join('line')
    .attr('x1', r => x(r.semaine)).attr('x2', r => x(r.semaine))
    .attr('y1', m.t).attr('y2', H - m.b)
    .attr('stroke', 'var(--color-fg-muted)')
    .attr('stroke-dasharray', '4 3');

  // Ligne du plafond : une suite par forfait en trait plein, pont pointillé lors d’un changement de forfait.
  const pts = rows.filter(r => r.plafond != null);
  const cx = r => x(r.semaine) + x.bandwidth() / 2;
  const cleForfait = f => String(f ?? '').toLowerCase();
  const suites = [];
  let suite = null;
  for (const r of rows) {
    if (r.changement) { suite = null; continue; }
    if (r.plafond == null) continue;
    const forfaitCle = cleForfait(r.forfait);
    if (!suite || suite.forfait !== forfaitCle) {
      suite = { forfait: forfaitCle, pts: [] };
      suites.push(suite);
    }
    suite.pts.push(r);
  }
  for (const s of suites) {
    svg.append('path').datum(s.pts)
      .attr('fill', 'none')
      .attr('stroke', 'var(--cc-accent)')
      .attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round')
      .attr('d', d3.line().x(cx).y(r => y(r.plafond)));
  }

  const ponts = [];
  let prec = null;
  let coupe = false;
  for (const r of rows) {
    if (r.changement) coupe = true;
    if (r.plafond == null) continue;
    if (prec && (coupe || prec.changement || cleForfait(prec.forfait) !== cleForfait(r.forfait))) {
      ponts.push([prec, r]);
    }
    prec = r;
    coupe = false;
  }
  svg.append('g').selectAll('path').data(ponts).join('path')
    .attr('fill', 'none')
    .attr('stroke', 'var(--color-fg-muted)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '4 3')
    .attr('d', ([a, b]) => `M${cx(a)},${y(a.plafond)}L${cx(b)},${y(b.plafond)}`);

  svg.append('g').selectAll('circle').data(pts).join('circle')
    .attr('cx', cx)
    .attr('cy', r => y(r.plafond))
    .attr('r', r => (r.changement ? 6 : 5))
    .attr('fill', couleurFondPointPlafond)
    .attr('stroke', r => (r.changement ? 'var(--color-fg-muted)' : 'var(--cc-accent)'))
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', r => (r.changement ? '5 3' : null));

  svg.append('g').selectAll('text').data(pts).join('text')
    .text(r => ctx.fmt(r.plafond))
    .attr('x', cx)
    .attr('y', r => y(r.plafond) - 10)
    .attr('text-anchor', 'middle')
    .attr('fill', r => (r.changement ? 'var(--color-fg-muted)' : 'var(--color-fg)'))
    .style('font-size', 'var(--cds-font-size-caption)');

  const tip = creerInfobulle(el, ctx);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.semaine))
    .attr('width', x.bandwidth())
    .attr('y', m.t)
    .attr('height', H - m.t - m.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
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
      tip.show(
        `${tr('tip.semaine')} ${jourSemaine(r.semaine, ctx.langue)}`,
        lignes,
        defil.x(cx(r)),
        defil.y(y(Math.max(r.consomme, r.plafond ?? 0))),
      );
    })
    .on('pointerleave', () => tip.hide());
}

// 9. Pentes : un point par intervalle entre deux relevés (plein si ≤ 12 h sans silence).
export function dessinerPentes(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('pentes');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  el.replaceChildren();
  el.classList.remove('dash-skeleton');

  const rows = g.data.map(r => ({
    ...r,
    t: new Date(r.fin + ':00Z'),
    plafond: Number(r.plafond),
    heures: Number(r.heures),
  }));
  const W = el.clientWidth || 400;
  const H = 200;
  const m = { t: 12, r: 12, b: 26, l: 50 };
  const x = d3.scaleUtc(d3.extent(rows, r => r.t), [m.l, W - m.r]);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.plafond) * 1.05 || 1], [H - m.b, m.t]).nice();
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${m.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(ctx.usd),
  );
  svg.select('.domain').remove();
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${H - m.b})`),
    d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 90))).tickSize(0).tickPadding(8)
      .tickFormat(d => d.toLocaleDateString(ctx.locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' })),
  );

  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 4.5)
    .attr('fill', r => (r.heures <= 12 && !silence(r) ? couleurSerie(0) : 'var(--color-panel)'))
    .attr('stroke', couleurSerie(0))
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', r => (silence(r) ? '2 2' : null));

  const tip = creerInfobulle(el, ctx);
  const formaterDateHeure = s => new Date(s + ':00Z').toLocaleString(ctx.locale(), {
    timeZone: 'Europe/Paris',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 12)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const k = el.clientWidth / W;
      const ecartTxt = `${r.ecart} ${tr('tip.points')} ${tr('tip.en')} ${ctx.int(Math.round(r.heures))} h`;
      const lignes = [
        [null, tr('tip.100'), ctx.usd(r.plafond)],
        [null, tr('tip.ecart'), ecartTxt],
      ];
      if (silence(r)) lignes.push([null, tr('tip.releves'), tr('tip.prudence')]);
      tip.show(`${formaterDateHeure(r.debut)} → ${formaterDateHeure(r.fin)}`, lignes, x(r.t) * k, y(r.plafond) * k);
    })
    .on('pointerleave', () => tip.hide());
}

// 10. Plafond 5 h : un point par fenêtre pleine ou relevée.
export function dessinerPlafond5h(el, ctx) {
  const d3 = globalThis.d3;
  const g = ctx.table('plafonds5h');
  if (g.status !== 'ok') { el.replaceChildren(); return; }
  el.replaceChildren();
  el.classList.remove('dash-skeleton');

  const rows = g.data.map(r => ({
    ...r,
    t: new Date(r.moment + ':00Z'),
    usd: Number(r.plafond),
    plafond: Number(ctx.enJetons() ? r.sortie : r.plafond),
  }));
  const W = el.clientWidth || 400;
  const H = 200;
  const m = { t: 12, r: 12, b: 26, l: 50 };
  const x = d3.scaleUtc(d3.extent(rows, r => r.t), [m.l, W - m.r]);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.plafond) * 1.1 || 1], [H - m.b, m.t]).nice();
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${W} ${H}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${m.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(W - m.l - m.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${H - m.b})`),
    d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 90))).tickSize(0).tickPadding(8)
      .tickFormat(d => d.toLocaleDateString(ctx.locale(), { day: 'numeric', month: 'short', timeZone: 'UTC' })),
  );

  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 4.5)
    .attr('fill', r => (libelles.atteint(r) ? couleurSerie(0) : 'var(--color-panel)'))
    .attr('stroke', couleurSerie(0))
    .attr('stroke-width', 2);

  const tip = creerInfobulle(el, ctx);
  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 12)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const k = el.clientWidth / W;
      const entete = r.t.toLocaleString(ctx.locale(), {
        timeZone: 'Europe/Paris',
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      });
      const lignes = [
        [null, '', libelles.statut5h(r)],
        [null, tr('tip.plafond'), ctx.usd(r.usd)],
        [null, tr('tip.jetons.sortie'), ctx.compact(Number(r.sortie))],
      ];
      tip.show(entete, lignes, x(r.t) * k, y(r.plafond) * k);
    })
    .on('pointerleave', () => tip.hide());
}

// Tableau 1 : plafond hebdo semaine par semaine.
export function dessinerTablePlafond(tb, ctx) {
  const g = ctx.table('plafondsHebdo');
  tb.replaceChildren();
  if (g.status !== 'ok') return;
  for (const r of g.data) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.semaine;
    const cellules = [
      [r.semaine],
      [libelles.statutHebdo(r)],
      [ctx.usd(Number(r.consomme)), 'cc-num'],
      [horsPC(r, ctx), 'cc-num'],
      [r.plafond == null ? '' : ctx.usd(Number(r.plafond)), 'cc-num'],
      [r.sortie == null ? '' : ctx.compact(Number(r.sortie)), 'cc-num cc-hide-narrow'],
    ];
    for (const [val, cls] of cellules) {
      const td = document.createElement('td');
      td.textContent = val;
      if (cls) td.className = cls;
      ligne.append(td);
    }
    tb.append(ligne);
  }
}

// Tableau 2 : 30 sessions les plus coûteuses (triables, pastille colorée par modèle).
export function dessinerTableSessions(tb, ctx) {
  const g = ctx.table('sessions');
  tb.replaceChildren();
  if (g.status !== 'ok') return;
  const sem = ctx.table('semaines');
  const series = sem.status === 'ok' ? seriesSemaines(sem.data, ctx.enJetons()) : [];

  const top = dansPeriode(g.data, ctx.periode, 'jourFin')
    .slice()
    .sort((a, b) => Number(b.cout) - Number(a.cout))
    .slice(0, 30);
  const champ = ctx.tri.champ === 'cout' ? ctx.champ() : ctx.tri.champ;
  const estNombre = ['appels', 'ctxMax', 'cout', 'jetons'].includes(champ);
  const comparer = (a, b) => (
    estNombre
      ? Number(a[champ] ?? 0) - Number(b[champ] ?? 0)
      : String(a[champ] ?? '').localeCompare(String(b[champ] ?? ''), ctx.locale())
  );
  top.sort((a, b) => comparer(a, b) * ctx.tri.sens);

  for (const r of top) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.session;
    const cellules = [
      [r.session, 'cc-mono'],
      [r.projet],
      [r.debut, 'cc-hide-narrow cc-muted-cell'],
      [r.modele, 'cc-hide-narrow', couleurModele(r.modele, series)],
      [ctx.int(r.appels), 'cc-num'],
      [ctx.compact(r.ctxMax), 'cc-num'],
      [ctx.usd(r.cout), 'cc-num cc-usd'],
      [r.jetons == null ? '' : ctx.compact(r.jetons), 'cc-num cc-jet'],
    ];
    for (const [val, cls, puceCouleur] of cellules) {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      if (puceCouleur) {
        const puce = document.createElement('span');
        puce.className = 'cc-modele-puce';
        puce.style.background = puceCouleur;
        puce.setAttribute('aria-hidden', 'true');
        td.append(puce, document.createTextNode(val));
      } else {
        td.textContent = val;
      }
      ligne.append(td);
    }
    tb.append(ligne);
  }
}
