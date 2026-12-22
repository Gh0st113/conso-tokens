// Dessins de la vue Antigravity (#130) : chiffres clés, cases des modèles, barres par jour, cartes des heures, types de
// jetons, dossiers, sessions et qualité des données. Les calculs sont dans vue-calcul.js.
import { libelles } from './libelles.js';
import { LANGUES, tr, multiAnnees } from './dico.js';
import { creerDefilement, creerInfobulle, largeurGraphe, stylerAxe } from './graphiques-socle.js';
import { synchroniserBoutonCsv, synchroniserOutilsSessions, synchroniserRecherche } from './tableaux.js';
import { elementModele } from './antigravity.js';
import {
  HEURES_PAR_TRANCHE, calculerChiffresCles, calculerDossiers, calculerHeures, calculerJours, calculerModeles,
  calculerQualite, calculerResume, calculerTypes, dateSession, lireSessions, mentionsSession, modeleFiltre,
} from './vue-calcul.js';

const siConnu = (v, formater, repli) => (v === null ? repli : formater(v));
const cout = (v, ctx) => siConnu(v, ctx.usd, tr('valeur.inconnue'));
const jetons = (v, ctx) => siConnu(v, ctx.compact, tr('valeur.nonFournie'));
const valeur = (v, ctx) => (ctx.enJetons() ? jetons(v, ctx) : cout(v, ctx));
// Seconde unité des infobulles, sous celle du bouton dollars / jetons
const ligneAutre = (v, ctx) => (ctx.enJetons()
  ? [null, tr('tip.cout'), cout(v, ctx)] : [null, tr('tip.jetons'), jetons(v, ctx)]);
// Au millième de dollar : une réponse coûte souvent moins d'un centime
const moyenne = (v, ctx) => (ctx.enJetons() ? jetons(v, ctx) : siConnu(v, ctx.usdMillieme, tr('valeur.inconnue')));
const phrases = ctx => libelles.PHRASES[ctx.langue].vue;

function noeud(balise, classe = '', ...enfants) {
  const el = document.createElement(balise);
  if (classe) el.className = classe;
  el.append(...enfants);
  return el;
}

// Case d'élément : décorative, le nom du modèle est toujours écrit à côté
function caseElement(modele, classe) {
  const { symbole, couleur } = elementModele(modele);
  const el = noeud('span', classe, symbole);
  el.style.setProperty('--cc-vue-c', couleur);
  el.setAttribute('aria-hidden', 'true');
  return el;
}

function pastille([texte, grave]) {
  return noeud('span', `cc-pastille ${grave ? 'cc-ko' : 'cc-info'} cc-sans-tarif`, texte);
}

// Redessiner détruit le bouton cliqué : le focus revient sur son remplaçant, pour continuer au clavier
function remplirBoutons(el, boutons) {
  const cle = el.contains(document.activeElement) ? document.activeElement.dataset.cle : undefined;
  el.replaceChildren(...boutons);
  if (cle !== undefined) boutons.find(b => b.dataset.cle === cle)?.focus({ preventScroll: true });
}

function dessinerResume(el, ctx) {
  const r = calculerResume(ctx);
  if (!r || r.total === undefined) { el.textContent = '—'; return; }
  const multi = multiAnnees([r.debut, r.fin]);
  const morceaux = phrases(ctx).resume({
    debut: ctx.jourCourt(r.debut, multi), fin: ctx.jourCourt(r.fin, multi), unJour: r.n === 1, n: ctx.int(r.n),
    total: valeur(r.total, ctx), avant: r.avant === null ? null : valeur(r.avant, ctx),
    modele: r.modele ? ctx.nomModele(r.modele) : null,
  });
  el.replaceChildren(...morceaux.map(([texte, gras]) => (gras ? noeud('b', '', texte) : texte)));
}

// Chiffres clés : un seul panneau, le premier en grand
function dessinerChiffresCles(el, ctx) {
  const s = calculerChiffresCles(ctx);
  el.classList.remove('dash-skeleton');
  if (!s) { el.replaceChildren(); return; }
  const p = phrases(ctx), enJetons = ctx.enJetons();
  // Sans valeur, pas de phrase : « inconnu par million » ou « total partiel » d'un total inconnu ne diraient rien
  const parMillion = s.parMillion === null ? '' : p.parMillion(ctx.usd(s.parMillion));
  const partiel = s.partiel && s.cout !== null ? tr('vue.partiel') : '';
  let sousReponse = s.parReponse === null ? '' : tr('vue.sansSession');
  if (s.modele && s.parReponseTous !== null) sousReponse = p.tousModeles(moyenne(s.parReponseTous, ctx));
  else if (s.appels && s.sessions && s.parSession !== null) sousReponse = p.parSession(valeur(s.parSession, ctx));
  const sousSessions = p.sousAgents(s.sessionsAvecSousAgents, ctx.int(s.sessionsAvecSousAgents));
  const blocs = [
    enJetons
      ? [tr('vue.jetonsConsommes'), jetons(s.jetons, ctx), tr('vue.jetonsConsommes.sous')]
      : [tr('vue.equivalent'), cout(s.cout, ctx), tr('vue.equivalent.sous') + partiel],
    [tr('tip.reponses'), ctx.int(s.appels), s.modele ? ctx.nomModele(s.modele) : tr('vue.sousAgentsCompris')],
    // Avec un modèle choisi, ses autres sessions (où il n'est pas le principal) ne sont pas comptées : le titre le dit
    [s.modele ? tr('vue.sessionsPrincipal') : tr('vue.sessions'), s.sessionsLues ? ctx.int(s.sessions) : '—',
      s.sessionsLues ? sousSessions : ''],
    enJetons ? [tr('vue.equivalent'), cout(s.cout, ctx), parMillion + partiel]
      : [tr('tip.jetons'), jetons(s.jetons, ctx), parMillion],
    [enJetons ? tr('vue.jetonsParReponse') : tr('vue.parReponse'),
      s.appels ? moyenne(s.parReponse, ctx) : '—', sousReponse],
    [tr('vue.relu'), s.appels ? siConnu(s.partRelue, ctx.pctFin, tr('valeur.nonFournie')) : '—',
      s.partRelue === null ? '' : tr('vue.relu.sous')],
    [tr('vue.parJour'), s.joursActifs ? valeur(s.parJourActif, ctx) : '—',
      p.joursActifs(s.joursActifs, ctx.int(s.joursActifs), ctx.int(s.jours))],
  ];
  el.replaceChildren(...blocs.map(([titre, chiffre, sous], i) => noeud(
    'div', i ? 'cc-vue-cle' : 'cc-vue-cle cc-vue-grand',
    noeud('span', '', titre), noeud('strong', 'cc-vue-chiffre', chiffre), noeud('span', '', sous),
  )));
}

function dessinerEtincelle(valeurs) {
  const d3 = globalThis.d3;
  const pas = 100 / valeurs.length, max = Math.max(...valeurs) || 1;
  const svg = d3.create('svg').attr('viewBox', '0 0 100 34').attr('preserveAspectRatio', 'none')
    .attr('aria-hidden', 'true');
  svg.append('line').attr('x2', 100).attr('y1', 33.5).attr('y2', 33.5).attr('stroke', 'var(--color-border-line)');
  svg.selectAll('rect').data(valeurs).join('rect')
    .attr('x', (v, i) => i * pas + pas * 0.15).attr('width', pas * 0.7)
    .attr('y', v => 33 - v / max * 31).attr('height', v => v / max * 31)
    .attr('fill', 'var(--cc-vue-c)');
  return svg.node();
}

function carteModele(m, ctx) {
  const choisi = modeleFiltre(ctx);
  const bouton = noeud('button', choisi && choisi !== m.modele ? 'cc-vue-element cc-vue-efface' : 'cc-vue-element');
  bouton.setAttribute('type', 'button');
  bouton.dataset.cle = m.modele;
  bouton.setAttribute('aria-pressed', String(choisi === m.modele));
  bouton.style.setProperty('--cc-vue-c', elementModele(m.modele).couleur);
  bouton.addEventListener('click', () => ctx.choisirModele?.(m.modele));
  const part = noeud(
    'span', 'cc-vue-part', noeud('b', '', siConnu(m.part, ctx.pctFin, '—')),
    ctx.enJetons() ? tr('vue.desJetons') : tr('vue.duCout'),
  );
  // Une réserve sur le prix reste près du coût : sur la part en dollars, ou sur la ligne « Coût » en jetons.
  // Jamais sous le nom : les cartes voisines gardent leurs lignes alignées.
  const reserves = [];
  if (m.sansTarif) reserves.push(pastille([tr('modele.sansTarif'), true]));
  else if (m.suppose) reserves.push(pastille([tr('prix.suppose'), false]));
  if (!ctx.enJetons()) part.append(...reserves);
  const autre = ctx.enJetons()
    ? [tr('tip.cout'), cout(m.cout, ctx), reserves] : [tr('tip.jetons'), jetons(m.jetons, ctx)];
  const faits = [
    [tr('tip.reponses'), ctx.int(m.appels)], autre, [tr('vue.sortie'), jetons(m.sortie, ctx)],
    [tr('vue.parReponseCourt'), m.appels ? moyenne(m.parReponse, ctx) : '—'],
  ];
  bouton.append(
    noeud('span', 'cc-vue-tete', caseElement(m.modele, 'cc-vue-case'), part),
    noeud('span', 'cc-vue-valeur', noeud('span', 'cc-vue-nom', ctx.nomModele(m.modele)),
      noeud('span', 'cc-vue-chiffre', valeur(m.valeur, ctx))),
    dessinerEtincelle(m.etincelle),
    // Un bouton n'accepte que du texte : des spans, et non une liste de définitions
    noeud('span', 'cc-vue-faits', ...faits.map(([titre, v, mentions = []]) => noeud(
      'span', '', noeud('span', '', `${titre} `, ...mentions), noeud('span', '', v),
    ))),
  );
  return bouton;
}

function dessinerModeles(el, ctx) {
  el.classList.remove('dash-skeleton');
  remplirBoutons(el, calculerModeles(ctx).map(m => carteModele(m, ctx)));
}

function dessinerToutAfficher(el, ctx) {
  el.hidden = !ctx.filtreSessions.modele && !ctx.filtreSessions.projet;
}

// Rappelle le modèle choisi dans les cartes qu'il filtre, loin de sa case
function dessinerRappel(el, ctx) {
  const modele = modeleFiltre(ctx);
  el.hidden = !modele;
  el.replaceChildren(...(modele ? [caseElement(modele, 'cc-vue-puce'), ctx.nomModele(modele)] : []));
}

function dessinerLegende(el, ctx) {
  el.replaceChildren(...calculerJours(ctx).modeles.map(modele => {
    const puce = noeud('i');
    puce.style.background = elementModele(modele).couleur;
    return noeud('span', '', puce, ctx.nomModele(modele));
  }));
}

// Segments d'une barre empilée, de bas en haut : 2 px entre deux modèles, coins arrondis au sommet seulement
function segments(jour, y, x, largeur) {
  let cumul = 0;
  const visibles = jour.parts.filter(p => p.v > 0);
  return visibles.map(({ modele, v }, i) => {
    const bas = y(cumul), hautPlein = y(cumul += v), dernier = i === visibles.length - 1;
    const haut = hautPlein + (dernier ? 0 : Math.min(2, (bas - hautPlein) / 2));
    const r = dernier ? Math.min(3, bas - haut, largeur / 2) : 0;
    const droite = x + largeur;
    return {
      couleur: elementModele(modele).couleur,
      trace: `M${x} ${bas}V${haut + r}Q${x} ${haut} ${x + r} ${haut}H${droite - r}`
        + `Q${droite} ${haut} ${droite} ${haut + r}V${bas}Z`,
    };
  });
}

function dessinerJours(el, ctx) {
  const d3 = globalThis.d3;
  el.replaceChildren();
  el.classList.remove('dash-skeleton');
  const { jours } = calculerJours(ctx);
  synchroniserBoutonCsv('vueJours', jours.length > 0);
  if (!jours.length) return;
  const multi = multiAnnees(jours.map(j => j.jour));
  // À droite, la moitié de la dernière date, plus longue avec l'année
  const marges = { t: 12, r: multi ? 42 : 22, b: 26, l: 54 }, hauteur = 250;
  const largeur = largeurGraphe(el, jours.length, 7, marges);
  const x = d3.scaleBand(jours.map(j => j.jour), [marges.l, largeur - marges.r]);
  const y = d3.scaleLinear([0, d3.max(jours, j => j.total) || 1], [hauteur - marges.b, marges.t]).nice(4);
  const largeurBarre = Math.min(24, x.step() * 0.66);
  const gauche = jour => x(jour) + (x.step() - largeurBarre) / 2;
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur).attr('viewBox', `0 0 ${largeur} ${hauteur}`);
  stylerAxe(
    svg.append('g').attr('transform', `translate(${marges.l},0)`),
    d3.axisLeft(y).ticks(4).tickSize(-(largeur - marges.l - marges.r)).tickFormat(ctx.formatAxe(y.ticks(4))),
  );
  svg.select('.domain').remove();
  const pas = Math.ceil(jours.length / Math.max(1, Math.floor((largeur - marges.l) / (multi ? 110 : 90))));
  stylerAxe(
    svg.append('g').attr('transform', `translate(0,${hauteur - marges.b})`),
    // Compté depuis la fin : le dernier jour a toujours sa date
    d3.axisBottom(x).tickSize(0).tickPadding(8)
      .tickFormat((jour, i) => ((jours.length - 1 - i) % pas ? '' : ctx.jourCourt(jour, multi))),
  );
  svg.append('g').selectAll('path')
    .data(jours.flatMap(j => segments(j, y, gauche(j.jour), largeurBarre))).join('path')
    .attr('d', s => s.trace).attr('fill', s => s.couleur);
  // Valeur inconnue : contour en pointillé au-dessus du connu, pour ne pas passer pour un jour sans réponse
  svg.append('g').selectAll('rect').data(jours.filter(j => j.parts.some(p => p.v === null))).join('rect')
    .attr('class', 'cc-vue-inconnu').attr('fill', 'none').attr('rx', 2)
    .attr('x', j => gauche(j.jour)).attr('width', largeurBarre)
    .attr('y', j => y(j.total ?? 0) - 11).attr('height', 9);

  const infobulle = creerInfobulle(el, ctx);
  svg.append('g').selectAll('rect').data(jours).join('rect')
    .attr('x', j => x(j.jour)).attr('width', x.step())
    .attr('y', marges.t).attr('height', hauteur - marges.t - marges.b)
    .attr('fill', 'transparent')
    .on('pointermove', (ev, j) => infobulle.show(ctx.jourLong(j.jour, multi), [
      [null, tr('tip.total'), valeur(j.total, ctx)],
      ...j.parts.map(p => [elementModele(p.modele).couleur, ctx.nomModele(p.modele), valeur(p.v, ctx)]),
      ligneAutre(j.autre, ctx),
      [null, tr('tip.reponses'), ctx.int(j.appels)],
    ], defil.x(x(j.jour) + x.step() / 2), defil.y(y(j.total ?? 0))))
    .on('pointerleave', () => infobulle.hide());
}

const nomsMoments = () => [tr('vue.nuit'), tr('vue.matin'), tr('vue.apresMidi'), tr('vue.soir')];
const nomsJours = () => [
  tr('jour.lundi'), tr('jour.mardi'), tr('jour.mercredi'), tr('jour.jeudi'), tr('jour.vendredi'), tr('jour.samedi'),
  tr('jour.dimanche'),
];

const CASE_H = 20, CREUX = 7; // hauteur d'une tranche ; vide entre deux moments de la journée
const hautTranche = i => i * CASE_H + Math.floor(i / 3) * CREUX;

// Carte de chaleur : colonnes = [{ cases, titre }], 12 tranches de haut en bas réunies par moment de la journée
function dessinerGrille(el, ctx, { colonnes, avecMoments, parColonne, etiquettes, decimales }) {
  const d3 = globalThis.d3;
  const marges = { t: 0, r: 0, b: 22, l: avecMoments ? 86 : 0 };
  const hauteur = hautTranche(12) + marges.b;
  const largeur = largeurGraphe(el, colonnes.length, parColonne, marges);
  const pas = (largeur - marges.l) / colonnes.length, ecart = pas > 14 ? 1.5 : 0.75;
  const defil = creerDefilement(el, largeur, marges, hauteur);
  const svg = d3.select(defil.cadre).append('svg')
    .attr('width', defil.largeur).attr('viewBox', `0 0 ${largeur} ${hauteur}`).attr('class', 'cc-vue-grille');
  // Premier groupe : gardé à gauche par creerDefilement quand la carte défile
  const axe = svg.append('g');
  if (avecMoments) {
    nomsMoments().forEach((nom, i) => {
      axe.append('text').attr('class', 'cc-vue-fort').attr('y', hautTranche(i * 3) + 26).text(nom);
      axe.append('text').attr('y', hautTranche(i * 3) + 42).text(phrases(ctx).heures(i * 6, i * 6 + 6));
    });
  }
  const cases = colonnes.flatMap((c, i) => c.cases.map((x, rangee) => ({ ...x, i, rangee, titre: c.titre })));
  const max = Math.max(...cases.map(c => c.v ?? 0)) || 1;
  const infobulle = creerInfobulle(el, ctx);
  // Racine carrée : sans elle, une seule heure très chargée effacerait toutes les autres. 14 % au moins : visible.
  const teinte = c => (c.v > 0
    ? `color-mix(in oklab, var(--cc-accent) ${Math.round(14 + 86 * Math.sqrt(c.v / max))}%, var(--cc-vue-vide))`
    : 'var(--cc-vue-vide)');
  svg.append('g').selectAll('rect').data(cases).join('rect')
    .attr('x', c => marges.l + c.i * pas + ecart).attr('width', pas - 2 * ecart)
    .attr('y', c => hautTranche(c.rangee) + 1.5).attr('height', CASE_H - 3).attr('rx', Math.min(3, pas / 4))
    // Des réponses, mais un coût inconnu : contour, pour ne pas passer pour une heure calme
    .classed('cc-vue-inconnu', c => c.v === null)
    .style('fill', teinte)
    .on('pointermove', (ev, c) => {
      const debut = c.rangee * HEURES_PAR_TRANCHE;
      const lignes = [[null, null, c.appels ? valeur(c.v, ctx) : tr('vue.rien')]];
      const reponses = decimales ? ctx.dec(+c.appels.toFixed(1)) : ctx.int(c.appels);
      if (c.appels) lignes.push(ligneAutre(c.autre, ctx), [null, tr('tip.reponses'), reponses]);
      infobulle.show(`${c.titre}, ${phrases(ctx).heures(debut, debut + HEURES_PAR_TRANCHE)}`, lignes,
        defil.x(marges.l + (c.i + 0.5) * pas), defil.y(hautTranche(c.rangee)));
    })
    .on('pointerleave', () => infobulle.hide());
  svg.append('g').selectAll('text').data(etiquettes(largeur - marges.l)).join('text')
    .attr('x', e => marges.l + (e.fin ? e.i + 1 : e.i + 0.5) * pas).attr('y', hauteur - 3)
    .attr('text-anchor', e => (e.fin ? 'end' : 'middle')).text(e => e.texte);
}

const preparerZone = el => { el.replaceChildren(); el.classList.remove('dash-skeleton'); };

function dessinerHeures(el, ctx) {
  preparerZone(el);
  const h = calculerHeures(ctx);
  synchroniserBoutonCsv('vueHeures', Boolean(h));
  if (!h) return;
  const n = h.colonnes.length, multi = multiAnnees(h.colonnes.flatMap(c => [c.debut, c.fin]));
  const titre = c => (h.parSemaine
    ? LANGUES[ctx.langue].plagePhrase(ctx.jourCourt(c.debut, multi), ctx.jourCourt(c.fin, multi))
    : ctx.jourLong(c.debut, multi));
  dessinerGrille(el, ctx, {
    colonnes: h.colonnes.map(c => ({ cases: c.cases, titre: titre(c) })), avecMoments: true, parColonne: 6,
    etiquettes: largeur => {
      const pas = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(largeur / (multi ? 110 : 84)))));
      const etroite = largeur / n < 60;
      return h.colonnes.map((c, i) => ({ i, texte: ctx.jourCourt(c.debut, multi), fin: etroite && i === n - 1 }))
        // La première date déborderait sur les noms des moments
        .filter(({ i, fin }) => (n - 1 - i) % pas === 0 && (fin || (i + 0.5) * largeur / n > 28));
    },
  });
}

function dessinerSemaineType(el, ctx) {
  preparerZone(el);
  const h = calculerHeures(ctx);
  if (!h) return;
  const jours = nomsJours();
  // Sous 760 px, la carte passe sous l'autre et ne partage plus ses noms de moments (theme.css)
  const seule = Boolean(globalThis.matchMedia?.('(max-width: 760px)').matches);
  dessinerGrille(el, ctx, {
    colonnes: h.semaine.map((cases, i) => ({ cases, titre: phrases(ctx).jourMoyen(jours[i]) })),
    avecMoments: seule, parColonne: 20, decimales: true,
    etiquettes: () => jours.map((jour, i) => ({ i, texte: jour.slice(0, 3) })),
  });
}

function dessinerResumeHeures(el, ctx) {
  if (ctx.table('heures').status === 'absente') { el.textContent = tr('vue.heuresAbsentes'); return; }
  const h = calculerHeures(ctx);
  const debut = phrases(ctx).tranches(ctx.enJetons(), ctx.fuseau());
  const suite = h?.charge
    ? ` ${phrases(ctx).charge(h.charge.moment, ctx.pctFin(h.charge.part))}` : '';
  el.textContent = debut + suite;
}

function dessinerGrainHeures(el, ctx) {
  el.textContent = calculerHeures(ctx)?.parSemaine ? tr('vue.parSemaine') : tr('vue.jourParJour');
}

// Du plus foncé au plus clair ; la réflexion, hors total, n'a pas de segment
const OPACITES = { lectureCache: 100, entree: 60, ecritureCache: 45, sortie: 32 };
const teinteType = code => (
  `color-mix(in oklab, var(--cc-accent) ${OPACITES[code] ?? 0}%, var(--color-panel))`
);
const nomType = code => ({
  lectureCache: tr('vue.genre.relu'), entree: tr('vue.genre.entree'), ecritureCache: tr('vue.genre.ecriture'),
  sortie: tr('vue.sortie'), reflexion: tr('vue.genre.reflexion'),
}[code]);

function dessinerTypes(el, ctx) {
  preparerZone(el);
  const types = calculerTypes(ctx);
  if (!types.length) return;
  const segmentsBarre = types.filter(t => t.part > 0).map((t, i) => {
    const segment = noeud('i', '', i ? '' : ctx.pctFin(t.part));
    segment.style.flexGrow = t.part;
    segment.style.background = teinteType(t.code);
    return segment;
  });
  const barre = noeud('div', 'cc-vue-barre', ...segmentsBarre);
  barre.setAttribute('aria-hidden', 'true'); // mêmes chiffres dans la liste
  const connus = types.filter(t => t.jetons !== null), absents = types.filter(t => t.jetons === null);
  const lignes = [...connus, ...absents].map(t => {
    const puce = noeud('i');
    if (t.jetons === null) {
      return noeud('div', 'cc-vue-absent', puce, noeud('span', '', nomType(t.code)),
        noeud('span', '', tr('valeur.nonFournie')));
    }
    puce.style.background = teinteType(t.code);
    return noeud('div', '', puce, noeud('span', '', nomType(t.code)), noeud('b', '', ctx.compact(t.jetons)),
      noeud('em', '', t.horsTotal ? tr('vue.horsTotal') : ctx.pctFin(t.part ?? 0)));
  });
  el.append(barre, noeud('div', 'cc-vue-types', ...lignes));
}

function dessinerDossiers(el, ctx) {
  el.classList.remove('dash-skeleton');
  const dossiers = calculerDossiers(ctx), max = dossiers[0]?.v || 1;
  const choisi = ctx.filtreSessions.projet;
  remplirBoutons(el, dossiers.map(d => {
    const barre = noeud('i');
    barre.style.width = `${(d.v ?? 0) / max * 100}%`;
    const bouton = noeud('button', choisi && choisi !== d.projet ? 'cc-vue-efface' : '',
      noeud('span', '', ctx.nomDossier(d.projet)), noeud('b', '', valeur(d.v, ctx)), noeud('u', '', barre));
    bouton.setAttribute('type', 'button');
    // Clé opaque en mode anonyme : le vrai nom n'est jamais écrit dans la page
    bouton.dataset.cle = ctx.cleDossier(d.projet);
    bouton.setAttribute('aria-pressed', String(choisi === d.projet));
    bouton.addEventListener('click', () => ctx.choisirProjetSessions?.(d.projet));
    return bouton;
  }));
}

function texteSousAgents(r, ctx) {
  if (r.sousAgents === 0) return tr('vue.aucun');
  return siConnu(r.partSousAgents, ctx.pctFin, tr('valeur.nonFournie'));
}

function ligneSession(r, ctx, max) {
  const titre = noeud('b', '', ctx.nomDossier(r.projet));
  const qui = noeud('div', 'cc-vue-qui', caseElement(r.modele, 'cc-vue-puce cc-vue-puce-grande'), noeud(
    'div', '', noeud('span', 'cc-vue-dossier', titre, ...mentionsSession(r).map(pastille)),
    noeud('small', '', `${ctx.nomModele(r.modele)} · ${dateSession(r, ctx)} · ${r.session}`),
  ));
  // La colonne de l'unité affichée est en gras, avec sa jauge ; sur petit écran, elle reste seule (theme.css)
  const mesure = (champ, texte) => {
    if (champ !== ctx.champ()) return noeud('td', 'cc-num cc-vue-large', texte);
    const cellule = noeud('td', 'cc-num', noeud('b', '', texte));
    if (r[champ] !== null) {
      const barre = noeud('i');
      barre.style.width = `${r[champ] / max * 100}%`;
      cellule.append(noeud('span', 'cc-vue-jauge', barre));
    }
    return cellule;
  };
  const large = texte => noeud('td', 'cc-num cc-vue-large', texte);
  return noeud('tr', '', noeud('td', '', qui), large(ctx.int(r.appels)), large(jetons(r.ctxMax, ctx)),
    large(texteSousAgents(r, ctx)), mesure('jetons', jetons(r.jetons, ctx)), mesure('cout', cout(r.cout, ctx)));
}

function dessinerSessions(corps, ctx) {
  const res = lireSessions(ctx);
  corps.replaceChildren();
  const cadre = corps.closest('[data-vue-bulle]');
  const infobulle = cadre ? creerInfobulle(cadre, ctx) : null;
  // Avant tout retour : la ligne survolée vient de disparaître sans prévenir
  infobulle?.hide();
  synchroniserBoutonCsv('vueSessions', Boolean(res?.totalFiltre));
  if (!res) { synchroniserRecherche(ctx.filtreSessions); return; }
  synchroniserOutilsSessions(res, ctx.filtreSessions, ctx, ctx.nomDossier, ctx.nomModele);
  if (!res.affichees.length) {
    const vide = noeud('td', 'cc-muted cc-sessions-vide', tr('sessions.aucune'));
    vide.setAttribute('colspan', '6');
    corps.append(noeud('tr', '', vide));
    return;
  }
  const max = Math.max(...res.affichees.map(r => r[ctx.champ()] ?? 0)) || 1;
  corps.append(...res.affichees.map(r => {
    const ligne = ligneSession(r, ctx, max);
    ligne.dataset.key = r.session;
    ligne.addEventListener('pointermove', ev => {
      const zone = cadre.getBoundingClientRect();
      infobulle.show(ctx.nomModele(r.modele), [
        [null, tr('vue.genre.relu'), jetons(r.lectureCache, ctx)], [null, tr('vue.genre.entree'), jetons(r.entree, ctx)],
        [null, tr('vue.genre.ecriture'), jetons(r.ecritureCache, ctx)],
        [null, tr('vue.sortie'), jetons(r.sortie, ctx)],
      ], ev.clientX - zone.left, ev.clientY - zone.top);
    });
    ligne.addEventListener('pointerleave', () => infobulle.hide());
    return ligne;
  }));
}

// Antigravity ne fournit aujourd'hui ni l'un ni l'autre : une seule ligne, tant que c'est le cas
function faitsAbsents(ecriture, reflexion, ctx) {
  if (ecriture === null && reflexion === null) return [[tr('vue.q.absents'), tr('valeur.nonFournie')]];
  return [[tr('vue.genre.ecriture'), jetons(ecriture, ctx)], [tr('vue.genre.reflexion'), jetons(reflexion, ctx)]];
}

function dessinerQualite(el, ctx) {
  const q = calculerQualite(ctx), p = phrases(ctx);
  const nombre = v => siConnu(v, ctx.int, '—');
  const noms = modeles => (modeles.length ? ` (${modeles.map(ctx.nomModele).join(', ')})` : '');
  const types = Object.fromEntries(calculerTypes(ctx, '').map(t => [t.code, t.jetons]));
  const jetonsCompactages = q.compactages ? p.jetonsCompactages(jetons(q.jetonsCompactages, ctx)) : '';
  const faits = [
    [tr('vue.q.compactages') + jetonsCompactages, nombre(q.compactages)],
    [tr('vue.q.suppose') + noms(q.modelesSupposes), siConnu(q.coutSuppose, ctx.usd, '—'), q.coutSuppose > 0],
    [tr('vue.q.sansTarif') + noms(q.modelesSansTarif), nombre(q.sansTarif), q.sansTarif > 0],
    [tr('vue.q.incomplets'), nombre(q.incomplets), q.incomplets > 0],
    [tr('vue.q.sansDossier'), nombre(q.sansDossier)],
    ...faitsAbsents(types.ecritureCache ?? null, types.reflexion ?? null, ctx),
  ];
  el.replaceChildren(...faits.map(([titre, v, alerte]) => noeud(
    'div', alerte ? 'cc-vue-alerte' : '', noeud('dt', '', titre), noeud('dd', '', v),
  )));
}

// Dessins de cette vue, par emplacement (data-draw) ; ceux de la vue Claude sont dans app.js
export const DESSINS_VUE = {
  vueResume: dessinerResume,
  vueCles: dessinerChiffresCles,
  vueModeles: dessinerModeles,
  vueTout: dessinerToutAfficher,
  vueRappel: dessinerRappel,
  vueLegende: dessinerLegende,
  vueJours: dessinerJours,
  vueHeures: dessinerHeures,
  vueSemaine: dessinerSemaineType,
  vueResumeHeures: dessinerResumeHeures,
  vueGrainHeures: dessinerGrainHeures,
  vueTypes: dessinerTypes,
  vueDossiers: dessinerDossiers,
  vueSessions: dessinerSessions,
  vueQualite: dessinerQualite,
};
