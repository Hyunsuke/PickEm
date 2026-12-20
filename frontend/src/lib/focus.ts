// Les boutons sont désactivés pendant un envoi (`disabled={busy}`) : le navigateur perd alors
// le focus, qui retombe sur <body>, et un lecteur d'écran repart du haut de la page sans lire
// l'erreur. Quand l'envoi se termine, on rend le focus au premier champ en erreur du formulaire
// (le lecteur lit son libellé et son message d'erreur), sinon au bouton qui l'avait.
// Appelée une fois, dans le layout.
export function keepFocusAfterSubmit() {
  let lost: HTMLElement | null = null;

  document.addEventListener('focusout', (event) => {
    const target = event.target as HTMLElement;
    // Désactivé = focus perdu à cause de l'envoi ; sinon l'utilisateur est allé ailleurs.
    lost = target.matches(':disabled') ? target : null;
  });

  new MutationObserver(() => {
    if (!lost || document.activeElement !== document.body) return;
    if (!lost.isConnected) return void (lost = null); // la page a changé
    const invalid = lost.closest('form')?.querySelector<HTMLElement>('[aria-invalid="true"]');
    const target = invalid ?? (lost.matches(':disabled') ? null : lost);
    if (target) {
      lost = null;
      target.focus();
    }
  }).observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['disabled', 'aria-invalid'],
  });
}
