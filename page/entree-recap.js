// Lien du tableau de bord vers la rétrospective annuelle (#192), au-dessus des réglages. Caché tant qu'aucune
// réponse n'est lue ; il garde l'outil affiché.
import { jourParisMoment } from './donnees.js';
import { anneeAOuvrir, lienRetrospective } from './navigation.js';
import { anneesActives } from './recap-calcul.js';
import { noeud, phrases } from './vue-outils.js';

function ornement(classe, signe) {
  const el = noeud('span', classe, signe);
  el.setAttribute('aria-hidden', 'true');
  return el;
}

export function dessinerEntreeRecap(el, ctx, maintenant = new Date()) {
  const aujourdhui = jourParisMoment(maintenant.toISOString(), ctx.fuseau());
  const annee = anneeAOuvrir(anneesActives({ modeles: ctx.table('modeles') }), aujourdhui);
  el.hidden = annee === null;
  if (annee === null) return;
  el.href = lienRetrospective({ annee, source: ctx.source });
  el.replaceChildren(ornement('cc-recap-astre', '✦'), noeud('span', '', phrases(ctx).retrospective(annee)),
    ornement('cc-recap-fleche', '→'));
}
