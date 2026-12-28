// Lien du tableau de bord vers la rétrospective annuelle (#192), en bas de la barre latérale. Caché tant qu'aucune
// réponse n'est lue ; il garde l'outil affiché.
import { jourParisMoment } from './donnees.js';
import { anneeAOuvrir, lienRetrospective } from './navigation.js';
import { anneesActives } from './recap-calcul.js';
import { phrases } from './vue-outils.js';

export function dessinerEntreeRecap(el, ctx, maintenant = new Date()) {
  const aujourdhui = jourParisMoment(maintenant.toISOString(), ctx.fuseau());
  const annee = anneeAOuvrir(anneesActives({ modeles: ctx.table('modeles') }), aujourdhui);
  el.hidden = annee === null;
  if (annee === null) return;
  el.href = lienRetrospective({ annee, source: ctx.source });
  el.textContent = phrases(ctx).retrospective(annee);
}
