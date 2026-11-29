// Native dialogs own focus trapping, Escape and restoration. Callers own busy
// and unsaved-change rules. One session removes temporary listeners on every
// exit, including a failed showModal, and starts with a fresh cancel decision.
export function dialogDecision(dialog, { focus, cleanup = () => {} } = {}) {
  dialog.returnValue = 'cancel';
  return new Promise((resolve, reject) => {
    function finish() { dialog.removeEventListener('close', closed); cleanup(); }
    function closed() { const accepted = dialog.returnValue === 'confirm'; finish(); resolve(accepted); }
    dialog.addEventListener('close', closed, { once: true });
    try { dialog.showModal(); focus?.focus(); }
    catch (error) { finish(); reject(error); }
  });
}
