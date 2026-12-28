// Export de la rétrospective : une copie figée de ce qui est affiché, dans un seul fichier HTML sans script ni adresse
// extérieure. Les commandes en sont retirées et l'infobulle devient celle du navigateur.
import { ESPACE_SVG, svg } from './recap-svg.js';

const echapper = texte => texte.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

// Interdit tout chargement, même si une version future de la page en ajoutait un
const REGLES = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

// attributs : ceux de <html> qui portent la langue, le thème et la source ; css : recap.css ; corps : HTML déjà figé
export function documentAutonome({ titre, attributs, css, corps }) {
  const racine = Object.entries(attributs).map(([nom, valeur]) => ` ${nom}="${echapper(valeur)}"`).join('');
  return `<!doctype html>
<html${racine}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="${REGLES}">
<title>${echapper(titre)}</title>
<style>
${css.replace(/<\/style/gi, '<\\/style')}
</style>
</head>
<body>
${corps}
</body>
</html>
`;
}

// Copie du contenu, sans ce qui ne marche que dans la page (data-direct). remplacements : { data-dessin: éléments },
// pour un dessin qui ne doit pas sortir tel qu'il est affiché.
export function figer(contenu, remplacements = {}) {
  const copie = contenu.cloneNode(true);
  for (const zone of copie.querySelectorAll('[data-dessin]')) {
    const elements = remplacements[zone.dataset.dessin];
    if (elements) zone.replaceChildren(...elements);
  }
  copie.querySelectorAll('[data-direct]').forEach(el => el.remove());
  copie.querySelectorAll('.rc-estompe').forEach(el => el.classList.remove('rc-estompe'));
  // Les boutons du filtre servent aussi de légende : ils restent, sans action
  for (const bouton of copie.querySelectorAll('button')) {
    const etiquette = document.createElement('span');
    etiquette.className = bouton.className;
    etiquette.append(...bouton.childNodes);
    bouton.replaceWith(etiquette);
  }
  for (const el of copie.querySelectorAll('[data-info]')) {
    // <title> n'est une infobulle que dans un dessin SVG
    if (el.namespaceURI === ESPACE_SVG) el.prepend(svg('title', {}, el.dataset.info));
    else el.setAttribute('title', el.dataset.info);
    el.removeAttribute('data-info');
  }
  return copie.outerHTML;
}

export function telecharger(nom, texte) {
  const adresse = URL.createObjectURL(new Blob([texte], { type: 'text/html;charset=utf-8' }));
  const lien = document.createElement('a');
  lien.href = adresse;
  lien.download = nom;
  lien.click();
  // Le navigateur lit l'adresse après le clic : la libérer tout de suite annulerait le téléchargement
  setTimeout(() => URL.revokeObjectURL(adresse), 2000);
}
