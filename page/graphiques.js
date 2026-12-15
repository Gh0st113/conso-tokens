// Graphiques D3 et tableaux de conso-tokens (9 graphiques + 2 tableaux).
// Utilise globalThis.d3 (vendor/d3.v7.min.js) et les variables CSS --cc-serie-0..7 directement dans SVG.
import { libelles } from './libelles.js';
import { LANGUES, tr, jourSemaine, multiAnnees } from './dico.js';
import { dansPeriode, semainesDansPeriode, moisDansPeriode, momentsDansPeriode } from './donnees.js';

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

// Rend [clé, nom, indiceCouleur]. La couleur suit le rang dans l’ordre complet (`rowsCouleurs`, séries vides
// comprises) afin de rester stable quel que soit l’unité, la période ou le découpage Semaines / Mois.
export function seriesSemaines(rows, enJetons, rowsCouleurs = rows) {
  const usdOrdre = new Map();
  const jetOrdre = new Map();
  for (const r of rowsCouleurs) {
    for (const k of Object.keys(r)) {
      if (('j' + k) in r) {
        usdOrdre.set(k, (usdOrdre.get(k) ?? 0) + (Number(r[k]) || 0));
        jetOrdre.set(k, (jetOrdre.get(k) ?? 0) + (Number(r['j' + k]) || 0));
      }
    }
  }
  const vu = new Map();
  for (const r of rows) {
    for (const k of Object.keys(r)) {
      if (('j' + k) in r) {
        const cleVal = enJetons ? 'j' + k : k;
        vu.set(k, (vu.get(k) ?? 0) + (Number(r[cleVal]) || 0));
      }
    }
  }
  const rang = c => {
    const i = ORDRE_SERIES.findIndex(s => s[0] === c);
    return i < 0 ? Infinity : i;
  };
  const ordre = [...usdOrdre.keys()].sort((a, b) => (
    rang(a) - rang(b)
    || usdOrdre.get(b) - usdOrdre.get(a)
    || jetOrdre.get(b) - jetOrdre.get(a)
    || (a < b ? -1 : 1)
  ));
  return ordre.map((c, i) => [c, nomSerie(c), i]).filter(([c]) => (vu.get(c) ?? 0) > 0);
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

// Avec beaucoup de semaines ou de jours, chaque barre garde `parBarre` px : le graphique défile au lieu de
// réduire les barres à un trait illisible.
const largeurGraphe = (el, nbBarres, parBarre, marges) => Math.max(
  el.clientWidth || 600,
  Math.ceil(marges.l + marges.r + nbBarres * parBarre),
);

// Ouvert sur la fin parce que les données récentes intéressent le plus ; l’axe vertical est cloné à gauche
// pour que les valeurs restent lisibles pendant le défilement.
function creerDefilement(el, largeurSvg, marges, hauteurSvg) {
  const d3 = globalThis.d3;
  const cadre = document.createElement('div');
  cadre.className = 'cc-defil';
  el.append(cadre);
  const large = largeurSvg > (el.clientWidth || 600);
  if (large) {
    cadre.addEventListener('scroll', () => {
      const tipEl = el.querySelector('.cc-tip');
      if (tipEl) tipEl.hidden = true;
    }, { passive: true });
    requestAnimationFrame(() => {
      cadre.scrollLeft = cadre.scrollWidth;
      const axe = cadre.querySelector('svg > g');
      if (!axe) return;
      const calque = d3.select(el).insert('svg', '.cc-tip')
        .attr('class', 'cc-axe-fixe')
        .attr('width', marges.l + 4)
        .attr('height', hauteurSvg)
        .attr('viewBox', `0 0 ${marges.l + 4} ${hauteurSvg}`)
        .attr('aria-hidden', 'true');
      calque.node().append(axe.cloneNode(true));
    });
  }
  const echelle = () => {
    const svgEl = cadre.querySelector('svg');
    return svgEl ? svgEl.getBoundingClientRect().width / largeurSvg || 1 : 1;
  };
  return {
    cadre,
    largeur: large ? largeurSvg : '100%',
    x: v => v * echelle() - cadre.scrollLeft,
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
      const blocEntete = document.createElement('div');
      blocEntete.className = 'cc-tip-head';
      blocEntete.textContent = entete;
      tipEl.append(blocEntete);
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
      const largeurBulle = tipEl.offsetWidth;
      const largeurCarte = el.clientWidth;
      tipEl.style.left = Math.max(0, Math.min(largeurCarte - largeurBulle, x - largeurBulle / 2)) + 'px';
      tipEl.style.top = Math.max(0, y - tipEl.offsetHeight - 8) + 'px';
    },
    hide() {
      tipEl.hidden = true;
    },
  };
}

// D3 pose ses propres police et couleurs sur les axes : on les retire pour suivre le thème clair / sombre.
function stylerAxe(groupe, axe) {
  groupe.call(axe).attr('font-size', null).attr('font-family', null);
  groupe.selectAll('text')
    .attr('fill', 'var(--color-fg-muted)')
    .style('font-size', 'var(--cds-font-size-caption)');
  groupe.selectAll('.domain').attr('stroke', 'var(--cds-chart-axis)');
  groupe.selectAll('.tick line').attr('stroke', 'var(--cds-chart-grid)');
}

// Tronque un libellé au milieu (~40 % début + « … » + ~60 % fin) pour que deux chemins longs au même préfixe
// gardent leur fin distinctive tout en tenant dans `largMax` (en pixels SVG ou en nombre de caractères).
export function tronquerTexte(texte, largMax, mesurer) {
  const brut = String(texte ?? '');
  if (!brut) return { texte: '', tronque: false };
  if (largMax <= 0) return { texte: '…', tronque: true };
  if (mesurer(brut) <= largMax) return { texte: brut, tronque: false };
  const chars = Array.from(brut);
  const couperMilieu = gardes => {
    if (gardes <= 0) return '…';
    const debut = Math.round(gardes * 0.4);
    const fin = gardes - debut;
    return `${chars.slice(0, debut).join('')}…${chars.slice(chars.length - fin).join('')}`;
  };
  let bas = 0;
  let haut = Math.max(0, chars.length - 1);
  while (bas < haut) {
    const mil = Math.ceil((bas + haut) / 2);
    if (mesurer(couperMilieu(mil)) <= largMax) bas = mil;
    else haut = mil - 1;
  }
  return { texte: couperMilieu(bas), tronque: true };
}

// Barres horizontales : une ligne par élément, libellé à gauche (ou au-dessus sur petit écran), valeur au bout.
function dessinerBarresHorizontales(el, rows, cle, val, fmt, couleur, { tronquerLibelle = false } = {}) {
  const d3 = globalThis.d3;
  el.replaceChildren();
  el.classList.remove('dash-skeleton');
  if (!rows.length) return;
  const largeur = el.clientWidth || 320;
  const hauteurLigne = 28;
  const svg = d3.select(el).append('svg').attr('width', '100%');
  const etiquettes = svg.append('g').selectAll('text').data(rows).join('text')
    .text(d => d[cle])
    .attr('y', (d, i) => i * hauteurLigne + 18)
    .attr('fill', 'var(--color-fg)')
    .style('font-size', 'var(--cds-font-size-caption)');
  let gauche = 0;
  etiquettes.each(function () { gauche = Math.max(gauche, this.getComputedTextLength()); });

  const textesValeurs = svg.append('g').selectAll('text').data(rows).join('text')
    .text(d => fmt(d[val]))
    .attr('fill', 'var(--color-fg-muted)')
    .style('font-size', 'var(--cds-font-size-caption)');
  let droite = 0;
  textesValeurs.each(function () { droite = Math.max(droite, this.getComputedTextLength()); });

  // Plafonne la colonne libellés (ex. chemins longs) avec « … » + <title> au lieu d’empiler toute la carte.
  const largDispo = largeur - droite - 10;
  const maxGauche = tronquerLibelle && largDispo >= 180
    ? Math.max(96, Math.floor(largDispo * 0.42))
    : null;
  if (maxGauche !== null && gauche > maxGauche) {
    gauche = 0;
    etiquettes.each(function (d) {
      const complet = String(d[cle] ?? '');
      const noeud = d3.select(this);
      const coupe = tronquerTexte(complet, maxGauche, s => noeud.text(s).node().getComputedTextLength());
      noeud.text(coupe.texte).classed('cc-lib-tronque', coupe.tronque);
      gauche = Math.max(gauche, this.getComputedTextLength());
      if (coupe.tronque) noeud.insert('title', () => this.firstChild).text(complet);
    });
  }

  // Si les libellés laissent moins de 80 px aux barres, ils passent au-dessus au lieu d’être tronqués.
  const dessus = gauche + 10 + droite + 80 > largeur;
  gauche = dessus ? 0 : gauche + 10;
  const nbLignes = rows.map(() => 1);
  if (dessus) {
    etiquettes.each(function (d, i) {
      if (this.getComputedTextLength() <= largeur) return;
      const texteSvg = d3.select(this).text(null);
      // Un tspan temporaire sert à mesurer chaque essai de ligne avec la vraie police.
      const mesureur = texteSvg.append('tspan');
      const largeurTexte = s => mesureur.text(s).node().getComputedTextLength();
      const lignes = [''];
      for (const mot of String(d[cle]).split(' ')) {
        const rangDerniere = lignes.length - 1;
        const essai = lignes[rangDerniere] ? lignes[rangDerniere] + ' ' + mot : mot;
        if (largeurTexte(essai) <= largeur) { lignes[rangDerniere] = essai; continue; }
        if (lignes[rangDerniere]) lignes.push('');
        // Un mot plus large que la carte (chemin sans espace) est coupé caractère par caractère.
        for (const c of mot) {
          const rangCourante = lignes.length - 1;
          if (lignes[rangCourante] && largeurTexte(lignes[rangCourante] + c) > largeur) lignes.push(c);
          else lignes[rangCourante] += c;
        }
      }
      mesureur.remove();
      lignes.forEach((l, j) => texteSvg.append('tspan').attr('x', 0).attr('dy', j ? 14 : null).text(l));
      nbLignes[i] = lignes.length;
    });
  }

  const debut = [0];
  rows.forEach((d, i) => debut.push(debut[i] + (dessus ? 44 + (nbLignes[i] - 1) * 14 : hauteurLigne)));
  const yBarre = i => debut[i] + (dessus ? 22 + (nbLignes[i] - 1) * 14 : 6);
  svg.attr('viewBox', `0 0 ${largeur} ${debut[rows.length] + 4}`);
  etiquettes.attr('y', (d, i) => debut[i] + (dessus ? 14 : 18));

  const x = d3.scaleLinear(
    [0, d3.max(rows, d => d[val]) || 1],
    [0, Math.max(10, largeur - gauche - droite - 10)],
  );
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', gauche)
    .attr('y', (d, i) => yBarre(i))
    .attr('width', d => Math.max(1, x(d[val])))
    .attr('height', 16)
    .attr('rx', 4)
    .attr('fill', typeof couleur === 'function' ? couleur : () => couleur);
  textesValeurs.attr('x', d => gauche + x(d[val]) + 6).attr('y', (d, i) => yBarre(i) + 12);
}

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
  const liste = ok ? seriesSemaines(lignes, ctx.enJetons(), refCouleurs) : [];
  el.replaceChildren(...liste.map(([, nom, ci]) => {
    const s = document.createElement('span');
    const p = document.createElement('i');
    p.style.background = couleurSerie(ci);
    s.append(p, nom);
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
      const seriesActives = SERIES
        .filter(([c]) => Number(r[ctx.serie(c)]) > 0)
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

// Trois sortes de traits : la remise à zéro calculée d’après le cycle (pointillé gris), les resets hebdo déclarés à la
// main (plein) et les resets Fable déclarés à la main (pointillé accent).
export function dessinerJours(el, ctx) {
  const d3 = globalThis.d3;
  const tableJours = ctx.table('jours');
  el.replaceChildren();
  if (tableJours.status !== 'ok') return;
  el.classList.remove('dash-skeleton');
  const brutes = dansPeriode(tableJours.data, ctx.periode, 'jour', ctx.dernierJour());
  if (!brutes.length) {
    // Les deux légendes de reset (hebdo et Fable) : sans jour affiché, aucun trait n'est dessiné (relecture DSH)
    globalThis.document?.querySelectorAll('#legJours .cc-reset-precis, #legJours .cc-reset-fable').forEach(node => {
      node.hidden = true;
    });
    return;
  }

  const rows = brutes.map(r => ({ ...r, cout: Number(r.cout), v: Number(r[ctx.champ()]) }));
  const marges = { t: 12, r: 8, b: 26, l: 50 };
  const largeur = largeurGraphe(el, rows.length, 7, marges);
  const hauteur = 240;
  const x = d3.scaleBand(rows.map(r => r.jour), [marges.l, largeur - marges.r]).padding(0.2);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.v) * 1.05 || 1], [hauteur - marges.b, marges.t]).nice();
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
        fable: libelles.estResetFable(p),
        note: p.note || '',
      }))
    : [];
  const precisDe = j => precis.filter(p => ctx.jourParis(p.t) === j);
  const dessinesHebdo = rows.flatMap(r => precisDe(r.jour).filter(p => !p.fable).map(p => ({ jour: r.jour, t: p.t })));
  const dessinesFable = rows.flatMap(r => precisDe(r.jour).filter(p => p.fable).map(p => ({ jour: r.jour, t: p.t })));
  svg.append('g').selectAll('line').data(dessinesHebdo).join('line')
    .attr('x1', posReset).attr('x2', posReset)
    .attr('y1', marges.t).attr('y2', hauteur - marges.b)
    .attr('stroke', 'var(--color-fg)')
    .attr('stroke-width', 1.5);
  svg.append('g').selectAll('line').data(dessinesFable).join('line')
    .attr('x1', posReset).attr('x2', posReset)
    .attr('y1', marges.t).attr('y2', hauteur - marges.b)
    .attr('stroke', 'var(--cc-accent)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '6 3');
  // Chaque légende de reset déclaré n’apparaît que s’il y a au moins un trait de ce type à expliquer.
  globalThis.document?.querySelectorAll('#legJours .cc-reset-precis').forEach(node => {
    node.hidden = !dessinesHebdo.length;
  });
  globalThis.document?.querySelectorAll('#legJours .cc-reset-fable').forEach(node => {
    node.hidden = !dessinesFable.length;
  });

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
    .attr('y', r => y(r.v))
    .attr('height', r => Math.max(0, y(0) - y(r.v)))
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
        const lib = p.fable ? tr('reset.fable.decl') : tr('reset.decl');
        return ` ; ${lib} ${tr('mot.a')} ${ctx.heureTexte(p.t)}${paren}`;
      }).join('');
      const lignes = [
        [null, tr('tip.cout'), ctx.usd(r.cout)],
        [null, tr('tip.reponses'), ctx.int(r.appels)],
        [null, tr('tip.jetons'), ctx.compact(r.jetons)],
      ];
      if (r.manque) lignes.push([null, null, `${tr('tip.incomplet')}${sep}${r.manque}`]);
      infobulle.show(
        ctx.jourLong(r.jour, multi) + noteRem + notesPrecis,
        lignes,
        defil.x(x(r.jour) + x.bandwidth() / 2),
        defil.y(y(r.v)),
      );
    })
    .on('pointerleave', () => infobulle.hide());
}

// Part du volume et part du coût côte à côte : un type de jeton peut peser lourd dans l’un et peu dans l’autre
// (la lecture du cache, par exemple, coûte bien moins par jeton).
export function dessinerTypes(el, ctx) {
  const d3 = globalThis.d3;
  const tableTypes = ctx.table('types');
  el.replaceChildren();
  if (tableTypes.status !== 'ok') return;
  el.classList.remove('dash-skeleton');

  const somme = new Map();
  for (const r of dansPeriode(tableTypes.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const code = libelles.codeType(r.type);
    const cumul = somme.get(code) ?? { code, jetons: 0, cout: 0 };
    cumul.jetons += Number(r.jetons);
    cumul.cout += Number(r.cout);
    somme.set(code, cumul);
  }
  const rows = [...somme.values()];
  const totalJetons = d3.sum(rows, r => r.jetons) || 1;
  const totalCout = d3.sum(rows, r => r.cout) || 1;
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
      [tr('mot.jetons'), r.jetons / totalJetons, couleurSerie(4)],
      [tr('mot.cout'), r.cout / totalCout, couleurSerie(0)],
    ];
    for (const [nom, part, couleur] of paires) {
      const etiquette = document.createElement('span');
      etiquette.textContent = nom;
      const piste = document.createElement('div');
      piste.className = 'cc-bar-track';
      const barre = document.createElement('div');
      barre.className = 'cc-bar';
      // 0,5 % au minimum : une part presque nulle reste visible comme un trait.
      barre.style.width = Math.max(0.5, part * 100) + '%';
      barre.style.background = couleur;
      piste.append(barre);
      const valeur = document.createElement('span');
      valeur.textContent = ctx.pct(part);
      valeur.className = 'cc-num';
      bars.append(etiquette, piste, valeur);
    }
    bloc.append(bars);
    el.append(bloc);
  }
}

// Les tranches de gros contexte sont en couleur critique : ce sont elles que l’objectif de contexte veut limiter.
export function dessinerContexte(el, ctx) {
  const tableContexte = ctx.table('contexte');
  if (tableContexte.status !== 'ok') { el.replaceChildren(); return; }
  el.classList.remove('dash-skeleton');
  const lignes = dansPeriode(tableContexte.data, ctx.periode, 'jour', ctx.dernierJour());
  if (!lignes.length) { el.replaceChildren(); return; }
  const somme = new Map(libelles.TRANCHES.map(t => [t, 0]));
  for (const r of lignes) {
    const code = libelles.codeTranche(r.tranche);
    if (somme.has(code)) somme.set(code, somme.get(code) + Number(r.appels));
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

// Libellés tronqués : un chemin de dossier peut être assez long pour écraser les barres.
export function dessinerProjets(el, ctx) {
  const tableProjets = ctx.table('projets');
  if (tableProjets.status !== 'ok') { el.replaceChildren(); return; }
  const somme = new Map();
  for (const r of dansPeriode(tableProjets.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const cumul = somme.get(r.projet) ?? { projet: r.projet, cout: 0, jetons: 0 };
    cumul.cout += Number(r.cout);
    cumul.jetons += Number(r.jetons);
    somme.set(r.projet, cumul);
  }
  const rows = trierParUnite([...somme.values()], ctx.champ());
  dessinerBarresHorizontales(el, rows, 'projet', 'v', ctx.fmt, couleurSerie(0), { tronquerLibelle: true });
}

// Couleurs reprises du graphique des semaines, pour qu’un modèle ait la même couleur partout.
export function dessinerModeles(el, ctx) {
  const tableModeles = ctx.table('modeles');
  if (tableModeles.status !== 'ok') { el.replaceChildren(); return; }
  const tableSemaines = ctx.table('semaines');
  const series = tableSemaines.status === 'ok' ? seriesSemaines(tableSemaines.data, ctx.enJetons()) : [];
  const somme = new Map();
  for (const r of dansPeriode(tableModeles.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const cumul = somme.get(r.modele) ?? { modele: r.modele, cout: 0, jetons: 0 };
    cumul.cout += Number(r.cout);
    cumul.jetons += Number(r.jetons);
    somme.set(r.modele, cumul);
  }
  const rows = trierParUnite([...somme.values()], ctx.champ());
  dessinerBarresHorizontales(el, rows, 'modele', 'v', ctx.fmt, d => couleurModele(d.modele, series));
}

// Somme des reconstructions du cache par fil et par cause sur la période choisie.
export function calculerSommeReconstructions(ctx) {
  const tableReconstructions = ctx.table('reconstructions');
  if (tableReconstructions.status !== 'ok') return null;
  const somme = new Map(libelles.FILS.map(f => [
    f,
    new Map(['total', ...libelles.CAUSES].map(c => [c, { cout: 0, jetons: 0, nombre: 0 }])),
  ]));
  for (const r of dansPeriode(tableReconstructions.data, ctx.periode, 'jour', ctx.dernierJour())) {
    const fil = libelles.vide(r.fil) ? 'principal' : r.fil;
    const cumul = somme.get(fil)?.get(r.cause);
    if (cumul) {
      cumul.cout += Number(r.cout);
      cumul.jetons += Number(r.jetons);
      cumul.nombre += Number(r.nombre);
    }
  }
  return somme;
}

export function dessinerReconstructions(el, ctx) {
  const somme = calculerSommeReconstructions(ctx);
  if (!somme) { el.replaceChildren(); return; }
  el.classList.remove('dash-skeleton');
  const aDonnees = libelles.FILS.some(f => somme.get(f).get('total').nombre > 0);
  if (!aDonnees) { el.replaceChildren(); return; }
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
    const sommesFil = somme.get(fil);
    const total = sommesFil.get('total')[champ];
    const perdu = libelles.CAUSES
      .filter(c => c !== 'compactage')
      .reduce((n, c) => n + sommesFil.get(c)[champ], 0);
    const compact = sommesFil.get('compactage')[champ];
    if (!total) return `${libelles.fil(fil)}${sep}—`;
    const partPerdue = `${ctx.fmt(perdu)} ${tr('rec.perdus')} (${ctx.pct(perdu / total)} ${tr('rec.part')})`;
    const partCompact = compact ? ` + ${ctx.fmt(compact)} ${tr('rec.compact')}` : '';
    return `${libelles.fil(fil)}${sep}${partPerdue}${partCompact}`;
  }).join(' · ');
}

function couleurFondPointPlafond(r) {
  if (r.changement) return libelles.atteint(r) ? 'var(--color-fg-muted)' : 'var(--color-panel)';
  return libelles.atteint(r) ? 'var(--cc-accent)' : 'var(--color-panel)';
}

// Une semaine de changement de forfait mélange deux plafonds : sa valeur n’est qu’indicative (point pointillé)
// et la ligne du plafond y est coupée.
export function dessinerPlafond(el, ctx) {
  const d3 = globalThis.d3;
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
  // Garde null tel quel : Number(null) vaudrait 0 et dessinerait un plafond à zéro.
  const nombreOuNul = v => (v == null ? null : Number(v));
  const tableForfaits = ctx.table('forfaits');
  const entrees = tableForfaits.status === 'ok' ? tableForfaits.data : [];
  const forfaitDe = s => entrees.reduce((f, e) => (e.semaine <= s ? e.forfait : f), '');
  const semainesChangement = new Set(
    entrees.filter(e => e.changement === true || e.changement === 'true').map(e => e.semaine),
  );

  const rows = brutes.map(r => {
    const consomme = enJetons ? nombreOuNul(r.consommeSortie) ?? 0 : Number(r.consomme);
    const plafond = nombreOuNul(enJetons ? r.sortie : r.plafond);
    return {
      ...r,
      usd: Number(r.consomme),
      consomme,
      plafond,
      forfait: forfaitDe(r.semaine),
      changement: semainesChangement.has(r.semaine),
    };
  });
  const aChangement = rows.some(r => r.changement);
  globalThis.document?.querySelectorAll('[data-forfait-legende]').forEach(s => { s.hidden = !aChangement; });

  const marges = { t: 22, r: 8, b: 26, l: 50 };
  const largeur = largeurGraphe(el, rows.length, 44, marges);
  const hauteur = 240;
  const x = d3.scaleBand(rows.map(r => r.semaine), [marges.l, largeur - marges.r]).padding(0.3);
  const yMax = d3.max(rows, r => Math.max(r.consomme, r.plafond ?? 0)) * 1.15 || 1;
  const y = d3.scaleLinear([0, yMax], [hauteur - marges.b, marges.t]).nice();
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur)
    .attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(5).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const multi = multiAnnees(rows.map(r => r.semaine));
  const largTick = multi ? 86 : 60;
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((largeur - marges.l) / largTick)));
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).tickSize(0).tickPadding(8).tickFormat((d, i) => (i % pas ? '' : ctx.jourCourt(d, multi))),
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
    .attr('y1', marges.t).attr('y2', hauteur - marges.b)
    .attr('stroke', 'var(--color-fg-muted)')
    .attr('stroke-dasharray', '4 3');

  // Ligne du plafond : une suite par forfait en trait plein, pont pointillé lors d’un changement de forfait.
  const pointsPlafond = rows.filter(r => r.plafond != null);
  const centreX = r => x(r.semaine) + x.bandwidth() / 2;
  // Comparaison sans casse : « Max » et « max » désignent le même forfait.
  const cleForfait = f => String(f ?? '').toLowerCase();
  const suites = [];
  let suite = null;
  for (const r of rows) {
    if (r.changement) { suite = null; continue; }
    if (r.plafond == null) continue;
    const forfaitCle = cleForfait(r.forfait);
    if (!suite || suite.forfait !== forfaitCle) {
      suite = { forfait: forfaitCle, points: [] };
      suites.push(suite);
    }
    suite.points.push(r);
  }
  for (const s of suites) {
    svg.append('path').datum(s.points)
      .attr('fill', 'none')
      .attr('stroke', 'var(--cc-accent)')
      .attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round')
      .attr('d', d3.line().x(centreX).y(r => y(r.plafond)));
  }

  const ponts = [];
  let precedent = null;
  let coupe = false;
  for (const r of rows) {
    if (r.changement) coupe = true;
    if (r.plafond == null) continue;
    if (precedent && (coupe || precedent.changement || cleForfait(precedent.forfait) !== cleForfait(r.forfait))) {
      ponts.push([precedent, r]);
    }
    precedent = r;
    coupe = false;
  }
  svg.append('g').selectAll('path').data(ponts).join('path')
    .attr('fill', 'none')
    .attr('stroke', 'var(--color-fg-muted)')
    .attr('stroke-width', 1.5)
    .attr('stroke-dasharray', '4 3')
    .attr('d', ([a, b]) => `M${centreX(a)},${y(a.plafond)}L${centreX(b)},${y(b.plafond)}`);

  svg.append('g').selectAll('circle').data(pointsPlafond).join('circle')
    .attr('cx', centreX)
    .attr('cy', r => y(r.plafond))
    .attr('r', r => (r.changement ? 6 : 5))
    .attr('fill', couleurFondPointPlafond)
    .attr('stroke', r => (r.changement ? 'var(--color-fg-muted)' : 'var(--cc-accent)'))
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', r => (r.changement ? '5 3' : null));

  svg.append('g').selectAll('text').data(pointsPlafond).join('text')
    .text(r => ctx.fmt(r.plafond))
    .attr('x', centreX)
    .attr('y', r => y(r.plafond) - 10)
    .attr('text-anchor', 'middle')
    .attr('fill', r => (r.changement ? 'var(--color-fg-muted)' : 'var(--color-fg)'))
    .style('font-size', 'var(--cds-font-size-caption)');

  const infobulle = creerInfobulle(el, ctx);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.semaine))
    .attr('width', x.bandwidth())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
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
      infobulle.show(
        `${tr('tip.semaine')} ${jourSemaine(r.semaine, ctx.langue, multi)}`,
        lignes,
        defil.x(centreX(r)),
        defil.y(y(Math.max(r.consomme, r.plafond ?? 0))),
      );
    })
    .on('pointerleave', () => infobulle.hide());
}

function etendueUtc(rows) {
  const [min, max] = globalThis.d3.extent(rows, r => r.t);
  if (min.getTime() < max.getTime()) return [min, max];
  return [new Date(min.getTime() - 12 * 36e5), new Date(max.getTime() + 12 * 36e5)];
}

// Un point par intervalle entre deux relevés ; plein seulement si l’intervalle fait au plus 12 h sans silence,
// car une pente mesurée sur plus long ou à travers un silence est moins sûre.
export function dessinerPentes(el, ctx) {
  const d3 = globalThis.d3;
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
  const largeur = el.clientWidth || 400;
  const hauteur = 200;
  const marges = { t: 12, r: 12, b: 26, l: 50 };
  const x = d3.scaleUtc(etendueUtc(rows), [marges.l, largeur - marges.r]);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.plafond) * 1.05 || 1], [hauteur - marges.b, marges.t]).nice();
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.usd),
  );
  svg.select('.domain').remove();
  const largTick = multi ? 115 : 90;
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).ticks(Math.max(2, Math.floor(largeur / largTick))).tickSize(0).tickPadding(8)
      .tickFormat(d => ctx.dateCourteUTC(d, multi)),
  );

  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 4.5)
    .attr('fill', r => (r.heures <= 12 && !silence(r) ? couleurSerie(0) : 'var(--color-panel)'))
    .attr('stroke', couleurSerie(0))
    .attr('stroke-width', 2)
    .attr('stroke-dasharray', r => (silence(r) ? '2 2' : null));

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
      const ecartTxt = `${r.ecart} ${tr('tip.points')} ${tr('tip.en')} ${ctx.int(Math.round(r.heures))} h`;
      const lignes = [
        [null, tr('tip.100'), ctx.usd(r.plafond)],
        [null, tr('tip.ecart'), ecartTxt],
      ];
      if (silence(r)) lignes.push([null, tr('tip.releves'), tr('tip.prudence')]);
      const multiTip = multi || ctx.jourParis(r.tDebut).slice(0, 4) !== ctx.jourParis(r.t).slice(0, 4);
      infobulle.show(
        `${ctx.dateHeureParis(r.tDebut, multiTip)} → ${ctx.dateHeureParis(r.t, multiTip)}`,
        lignes,
        x(r.t) * echelle,
        y(r.plafond) * echelle,
      );
    })
    .on('pointerleave', () => infobulle.hide());
}

export function dessinerPlafond5h(el, ctx) {
  const d3 = globalThis.d3;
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
  const largeur = el.clientWidth || 400;
  const hauteur = 200;
  const marges = { t: 12, r: 12, b: 26, l: 50 };
  const x = d3.scaleUtc(etendueUtc(rows), [marges.l, largeur - marges.r]);
  const y = d3.scaleLinear([0, d3.max(rows, r => r.plafond) * 1.1 || 1], [hauteur - marges.b, marges.t]).nice();
  const svg = d3.select(el).append('svg').attr('width', '100%').attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  const largTick = multi ? 115 : 90;
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    d3.axisBottom(x).ticks(Math.max(2, Math.floor(largeur / largTick))).tickSize(0).tickPadding(8)
      .tickFormat(d => ctx.dateCourteUTC(d, multi)),
  );

  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 4.5)
    .attr('fill', r => (libelles.atteint(r) ? couleurSerie(0) : 'var(--color-panel)'))
    .attr('stroke', couleurSerie(0))
    .attr('stroke-width', 2);

  const infobulle = creerInfobulle(el, ctx);
  svg.append('g').selectAll('circle').data(rows).join('circle')
    .attr('cx', r => x(r.t))
    .attr('cy', r => y(r.plafond))
    .attr('r', 12)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const echelle = el.clientWidth / largeur;
      const entete = ctx.dateHeureParis(r.t, multi);
      const lignes = [
        [null, '', libelles.statut5h(r)],
        [null, tr('tip.plafond'), ctx.usd(r.usd)],
        [null, tr('tip.jetons.sortie'), ctx.compact(Number(r.sortie))],
      ];
      infobulle.show(entete, lignes, x(r.t) * echelle, y(r.plafond) * echelle);
    })
    .on('pointerleave', () => infobulle.hide());
}

export function dessinerTablePlafond(corpsTableau, ctx) {
  const tablePlafonds = ctx.table('plafondsHebdo');
  corpsTableau.replaceChildren();
  if (tablePlafonds.status !== 'ok') return;
  const lignes = semainesDansPeriode(tablePlafonds.data, ctx.periode, 'semaine', ctx.dernierJour());
  for (const r of lignes) {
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
    corpsTableau.append(ligne);
  }
}

// Fenêtres Fable de la période choisie (#68), comme #plafond : filtre franc sur la date d'ouverture de la fenêtre
const fenetresFableDansPeriode = (tableFable, ctx) =>
  semainesDansPeriode(tableFable.data, ctx.periode, 'semaine', ctx.dernierJour());

// Plafond hebdo Fable : la carte entière reste masquée tant qu’aucune fenêtre Fable n’est remontée par les sources.
// Une période sans fenêtre Fable laisse la carte visible mais vide : la masquer ferait croire à l'absence de données.
export function dessinerPlafondFable(el, ctx) {
  const d3 = globalThis.d3;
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
  const fenetres = fenetresFableDansPeriode(tableFable, ctx);
  if (!fenetres.length) return;

  const enJetons = ctx.enJetons();
  const nombreOuNul = v => (v == null ? null : Number(v));
  const rows = fenetres.map((r, i) => {
    const consomme = enJetons ? nombreOuNul(r.consommeSortie) ?? 0 : Number(r.consomme);
    const plafond = nombreOuNul(enJetons ? r.sortie : r.plafond);
    return {
      ...r,
      cleBande: r.debutFenetre || `${r.semaine}-${i}`,
      usd: Number(r.consomme),
      consomme,
      plafond,
    };
  });
  const parCle = new Map(rows.map(r => [r.cleBande, r]));

  const marges = { t: 22, r: 8, b: 26, l: 50 };
  const largeur = largeurGraphe(el, rows.length, 44, marges);
  const hauteur = 200;
  const x = d3.scaleBand(rows.map(r => r.cleBande), [marges.l, largeur - marges.r]).padding(0.3);
  const yMax = d3.max(rows, r => Math.max(r.consomme, r.plafond ?? 0)) * 1.15 || 1;
  const y = d3.scaleLinear([0, yMax], [hauteur - marges.b, marges.t]).nice();
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur)
    .attr('viewBox', `0 0 ${largeur} ${hauteur}`);

  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.fmt),
  );
  svg.select('.domain').remove();
  // Année sur l'axe et dans l'infobulle dès que la plage affichée couvre deux années civiles (#68)
  const multi = multiAnnees(rows.map(r => r.semaine));
  const largTick = multi ? 86 : 60;
  const pas = Math.ceil(rows.length / Math.max(1, Math.floor((largeur - marges.l) / largTick)));
  const jourDeCle = cle => parCle.get(cle)?.semaine ?? cle.slice(0, 10);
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

  const pointsPlafond = rows.filter(r => r.plafond != null);
  const centreX = r => x(r.cleBande) + x.bandwidth() / 2;
  if (pointsPlafond.length > 1) {
    svg.append('path').datum(pointsPlafond)
      .attr('fill', 'none')
      .attr('stroke', 'var(--cc-accent)')
      .attr('stroke-width', 2)
      .attr('stroke-linejoin', 'round')
      .attr('stroke-linecap', 'round')
      .attr('d', d3.line().x(centreX).y(r => y(r.plafond)));
  }

  svg.append('g').selectAll('circle').data(pointsPlafond).join('circle')
    .attr('cx', centreX)
    .attr('cy', r => y(r.plafond))
    .attr('r', 5)
    .attr('fill', r => (libelles.atteint(r) ? 'var(--cc-accent)' : 'var(--color-panel)'))
    .attr('stroke', 'var(--cc-accent)')
    .attr('stroke-width', 2);

  svg.append('g').selectAll('text').data(pointsPlafond).join('text')
    .text(r => ctx.fmt(r.plafond))
    .attr('x', centreX)
    .attr('y', r => y(r.plafond) - 10)
    .attr('text-anchor', 'middle')
    .attr('fill', 'var(--color-fg)')
    .style('font-size', 'var(--cds-font-size-caption)');

  const infobulle = creerInfobulle(el, ctx);
  svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', r => x(r.cleBande))
    .attr('width', x.bandwidth())
    .attr('y', marges.t)
    .attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, r) => {
      const lignes = [[null, tr('tip.100.fable'), libelles.statutFable(r)]];
      lignes.push([null, enJetons ? tr('tip.consomme.sortie') : tr('tip.consomme'), ctx.fmt(r.consomme)]);
      if (enJetons) lignes.push([null, tr('tip.consomme.usd'), ctx.usd(r.usd)]);
      const libPlafond = tr('tip.plafond') + (enJetons ? tr('tip.sortie') : '');
      const valPlafond = r.plafond == null ? `${tr('tip.au.moins')} ${ctx.fmt(r.consomme)}` : ctx.fmt(r.plafond);
      lignes.push([null, libPlafond, valPlafond]);
      infobulle.show(
        `${tr('tip.fenetre.fable')} ${jourSemaine(r.semaine, ctx.langue, multi)}`,
        lignes,
        defil.x(centreX(r)),
        defil.y(y(Math.max(r.consomme, r.plafond ?? 0))),
      );
    })
    .on('pointerleave', () => infobulle.hide());
}

export function dessinerTablePlafondFable(corpsTableau, ctx) {
  const tableFable = ctx.table('plafondsFable');
  corpsTableau.replaceChildren();
  if (tableFable.status !== 'ok' || !tableFable.data.length) return;
  for (const r of fenetresFableDansPeriode(tableFable, ctx)) {
    const ligne = document.createElement('tr');
    ligne.dataset.key = r.debutFenetre || r.semaine;
    const cellules = [
      [r.semaine],
      [libelles.statutFable(r)],
      [ctx.usd(Number(r.consomme)), 'cc-num'],
      [r.plafond == null ? '' : ctx.usd(Number(r.plafond)), 'cc-num'],
      [r.sortie == null ? '' : ctx.compact(Number(r.sortie)), 'cc-num cc-hide-narrow'],
    ];
    for (const [val, cls] of cellules) {
      const td = document.createElement('td');
      td.textContent = val;
      if (cls) td.className = cls;
      ligne.append(td);
    }
    corpsTableau.append(ligne);
  }
}

// Plafond en caractères de la colonne Dossier de #sessions : tient sur une seule ligne sans pousser les chiffres.
export const MAX_DOSSIER_SESSION = 38;
const longueurChars = s => Array.from(s).length;

// Les 30 sessions les plus coûteuses sont choisies avant le tri demandé : trier par nom ou par date réordonne
// ces 30 sans en faire entrer d’autres.
export function dessinerTableSessions(corpsTableau, ctx) {
  const tableSessions = ctx.table('sessions');
  corpsTableau.replaceChildren();
  if (tableSessions.status !== 'ok') return;
  const tableSemaines = ctx.table('semaines');
  const series = tableSemaines.status === 'ok' ? seriesSemaines(tableSemaines.data, ctx.enJetons()) : [];

  const top = dansPeriode(tableSessions.data, ctx.periode, 'jourFin', ctx.dernierJour())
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
    const dossier = String(r.projet ?? '');
    const coupeDossier = tronquerTexte(dossier, MAX_DOSSIER_SESSION, longueurChars);
    const clsDossier = coupeDossier.tronque ? 'cc-dossier cc-lib-tronque' : 'cc-dossier';
    const titreDossier = coupeDossier.tronque ? dossier : '';
    const cellules = [
      [r.session, 'cc-mono'],
      [coupeDossier.texte, clsDossier, null, titreDossier],
      [r.debut, 'cc-hide-narrow cc-muted-cell'],
      [r.modele, 'cc-hide-narrow', couleurModele(r.modele, series)],
      [ctx.int(r.appels), 'cc-num'],
      [ctx.compact(r.ctxMax), 'cc-num'],
      [ctx.usd(r.cout), 'cc-num cc-usd'],
      [r.jetons == null ? '' : ctx.compact(r.jetons), 'cc-num cc-jet'],
    ];
    for (const [val, cls, puceCouleur, titre] of cellules) {
      const td = document.createElement('td');
      if (cls) td.className = cls;
      if (titre) td.title = titre;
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
    corpsTableau.append(ligne);
  }
}
