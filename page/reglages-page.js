// Menu « Réglages » de la page : panneau repliable, thème et version affichée. La langue et les noms de dossiers, dont
// dépendent les dessins, sont appliqués par app.js. Tout reste dans ce navigateur : config.local.json n'est pas touché.
import { ecrireStockage, effacerStockage } from './contexte.js';

const THEMES = ['light', 'dark'];

// Lu sur la page et non dans le stockage : si celui-ci est bloqué, le bouton enfoncé reste celui du thème affiché
export const themeChoisi = () => {
  const { theme } = document.documentElement.dataset;
  return THEMES.includes(theme) ? theme : 'auto';
};

export function synchroniserTheme() {
  const choisi = themeChoisi();
  document.querySelectorAll('[data-theme-choix]').forEach(b => {
    b.setAttribute('aria-pressed', String(b.dataset.themeChoix === choisi));
  });
}

// « auto » n'est pas un thème enregistré mais l'absence de choix : theme-init.js et theme.css suivent alors le système
export function choisirTheme(choix) {
  if (THEMES.includes(choix)) {
    document.documentElement.dataset.theme = choix;
    ecrireStockage('cc-theme', choix);
  } else {
    delete document.documentElement.dataset.theme;
    effacerStockage('cc-theme');
  }
  synchroniserTheme();
}

// Balise ajoutée par le serveur local ; absente en hébergement statique, où la ligne reste cachée
function afficherVersion() {
  const version = document.head?.querySelector('meta[name="conso-version"]')?.getAttribute('content');
  document.querySelectorAll('[data-version]').forEach(el => {
    el.hidden = !version;
    el.textContent = version ? `v${version}` : '';
  });
}

const ECART = 6, BORD = 8; // px entre le bouton et le panneau, et entre le panneau et les bords de la fenêtre

export function brancherReglages() {
  afficherVersion();
  synchroniserTheme();
  document.querySelectorAll('[data-theme-choix]').forEach(b => {
    b.addEventListener('click', () => choisirTheme(b.dataset.themeChoix));
  });
  const bouton = document.querySelector('[data-reglages-bouton]');
  const panneau = document.querySelector('[data-reglages]');
  if (!bouton || !panneau) return;

  // Le menu de gauche défile et rognerait un panneau posé dedans : il est fixe dans la fenêtre, au-dessus du bouton.
  // Sous 960 px, theme.css l'accroche sous l'en-tête et n'utilise pas cette mesure.
  const placer = () => {
    if (panneau.hidden) return;
    const { innerHeight } = window;
    const auDessus = innerHeight - bouton.getBoundingClientRect().top + ECART;
    const bas = Math.max(BORD, Math.min(auDessus, innerHeight - panneau.offsetHeight - BORD));
    panneau.style.setProperty('--reglages-bas', `${Math.round(bas)}px`);
  };
  const basculer = (ouvert, { rendreFocus = false } = {}) => {
    panneau.hidden = !ouvert;
    bouton.setAttribute('aria-expanded', String(ouvert));
    placer();
    if (rendreFocus) bouton.focus();
  };
  bouton.addEventListener('click', () => basculer(panneau.hidden));
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && !panneau.hidden) basculer(false, { rendreFocus: true });
  });
  document.addEventListener('click', ev => {
    if (!panneau.hidden && !panneau.contains(ev.target) && !bouton.contains(ev.target)) basculer(false);
  });
  // Sortie au clavier : le panneau couvrirait le lien du menu qui reçoit le focus
  panneau.addEventListener('focusout', ev => {
    const vers = ev.relatedTarget;
    if (vers && !panneau.contains(vers) && !bouton.contains(vers)) basculer(false);
  });
  window.addEventListener('resize', placer, { passive: true });
  // En capture : le défilement du menu de gauche ne remonte pas jusqu'à la fenêtre
  window.addEventListener('scroll', placer, { passive: true, capture: true });
}
