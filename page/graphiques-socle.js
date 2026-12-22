// Socle SVG / DOM partagé par tous les graphiques : défilement avec axe fixe, infobulle, style d’axes,
// barres horizontales, étendue UTC et état vide / erreur.
import { LANGUES, tr } from './dico.js';
import { tronquerTexte } from './graphiques-calcul.js';

// Avec beaucoup de semaines ou de jours, chaque barre garde `parBarre` px : le graphique défile au lieu de
// réduire les barres à un trait illisible. Avec `padding > 0` (ex. #plafond), le pas est calé sur un nombre
// entier de barres visibles pour qu’en fin de défilement aucune étiquette centrée ne chevauche .cc-axe-fixe.
export function largeurGraphe(el, nbBarres, parBarre, marges, padding = 0) {
  const largeurCadre = el.clientWidth || 600;
  const dispo = largeurCadre - marges.l - marges.r;
  if (padding > 0 && dispo >= parBarre * (1 + padding) && nbBarres * parBarre > dispo) {
    const k = Math.max(1, Math.floor(dispo / parBarre - padding));
    const step = dispo / (k + padding);
    return Math.max(largeurCadre, Math.round(marges.l + marges.r + (nbBarres + padding) * step));
  }
  return Math.max(largeurCadre, Math.ceil(marges.l + marges.r + nbBarres * parBarre));
}

export function etendueUtc(rows) {
  const [min, max] = globalThis.d3.extent(rows, r => r.t);
  if (min.getTime() < max.getTime()) return [min, max];
  return [new Date(min.getTime() - 12 * 36e5), new Date(max.getTime() + 12 * 36e5)];
}

export function marquerAbsence(el, absent, enErreur = false) {
  if (!absent) {
    delete el.dataset.absent;
    delete el.dataset.erreur;
    return;
  }
  el.classList.remove('dash-skeleton');
  if (enErreur) {
    el.dataset.erreur = '1';
    el.dataset.absent = tr('etat.erreur');
  } else {
    delete el.dataset.erreur;
    el.dataset.absent = tr('etat.absent');
  }
}

// Ouvert sur la fin parce que les données récentes intéressent le plus ; l’axe vertical est cloné à gauche
// pour que les valeurs restent lisibles pendant le défilement.
export function creerDefilement(el, largeurSvg, marges, hauteurSvg) {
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
      // Les chiffres d’un axisLeft décalé de marges.l finissent à marges.l - 9 : 49 px masque la barre cachée sans
      // déborder sur la première étiquette visible.
      const largeurAxe = Math.max(0, marges.l - 1);
      const calque = d3.select(el).insert('svg', '.cc-tip')
        .attr('class', 'cc-axe-fixe')
        .attr('width', largeurAxe)
        .attr('height', hauteurSvg)
        .attr('viewBox', `0 0 ${largeurAxe} ${hauteurSvg}`)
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

export function creerInfobulle(el, ctx) {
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
export function stylerAxe(groupe, axe) {
  groupe.call(axe).attr('font-size', null).attr('font-family', null);
  groupe.selectAll('text')
    .attr('fill', 'var(--color-fg-muted)')
    .style('font-size', 'var(--cds-font-size-caption)');
  groupe.selectAll('.domain').attr('stroke', 'var(--cds-chart-axis)');
  groupe.selectAll('.tick line').attr('stroke', 'var(--cds-chart-grid)');
}

// Barres horizontales : une ligne par élément, libellé à gauche (ou au-dessus sur petit écran), valeur au bout.
export function dessinerBarresHorizontales(
  el, rows, cle, val, fmt, couleur,
  { tronquerLibelle = false, surClic = null, estActif = null } = {},
) {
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
  // Valeur inconnue (null) : aucune barre, pas même le trait minimal d'un petit montant ; l'échelle rendrait NaN
  const longueur = d => x(d[val] ?? 0);
  const barres = svg.append('g').selectAll('rect').data(rows).join('rect')
    .attr('x', gauche)
    .attr('y', (d, i) => yBarre(i))
    .attr('width', d => (d[val] === null ? 0 : Math.max(1, longueur(d))))
    .attr('height', 16)
    .attr('rx', 4)
    .attr('fill', typeof couleur === 'function' ? couleur : () => couleur);
  textesValeurs.attr('x', d => gauche + longueur(d) + 6).attr('y', (d, i) => yBarre(i) + 12);

  if (surClic) {
    const actifDe = d => typeof estActif === 'function' && Boolean(estActif(d));
    const unActif = rows.some(actifDe);
    const classeBarre = d => {
      if (actifDe(d)) return 'cc-barre-cliquable cc-barre-active';
      if (unActif) return 'cc-barre-cliquable cc-barre-attenuee';
      return 'cc-barre-cliquable';
    };
    etiquettes
      .classed('cc-barre-cliquable', true)
      .classed('cc-barre-active', actifDe)
      .classed('cc-barre-attenuee', d => unActif && !actifDe(d))
      .on('click', (ev, d) => surClic(d));
    barres
      .attr('class', classeBarre)
      .attr('tabindex', '0')
      .attr('role', 'button')
      .attr('aria-pressed', d => String(actifDe(d)))
      .attr('aria-label', d => `${d[cle]} (${fmt(d[val])})`)
      .on('click', (ev, d) => surClic(d))
      .on('keydown', (ev, d) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          surClic(d);
        }
      });
  }
}
