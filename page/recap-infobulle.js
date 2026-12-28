// Une seule infobulle pour toute la rétrospective : elle écrit le data-info de l'élément survolé ou touché.
const ECART = 14, BORD = 8;

export function brancherInfobulle(zone, bulle) {
  const cacher = () => { bulle.hidden = true; };
  const suivre = evenement => {
    const cible = evenement.target.closest('[data-info]');
    if (!cible) { cacher(); return; }
    bulle.textContent = cible.dataset.info;
    bulle.hidden = false;
    const droite = document.documentElement.clientWidth - bulle.offsetWidth - BORD;
    bulle.style.left = `${Math.max(BORD, Math.min(evenement.clientX + ECART, droite))}px`;
    bulle.style.top = `${Math.max(BORD, evenement.clientY - bulle.offsetHeight - ECART)}px`;
  };
  zone.addEventListener('pointermove', suivre);
  zone.addEventListener('pointerdown', suivre);
  zone.addEventListener('pointerleave', cacher);
  zone.addEventListener('pointercancel', cacher);
  // Au doigt, faire défiler laisserait la bulle loin de son étoile. capture : la carte défile aussi dans son cadre
  addEventListener('scroll', cacher, { capture: true, passive: true });
}
