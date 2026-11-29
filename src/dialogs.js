import { dialogDecision } from './dialog-session.js';
// One reusable modal keeps confirmations consistent and keyboard accessible.
// Native dialog handles the focus trap, Escape and focus restoration.
export async function confirmAction({ title, message, confirmLabel = 'Continue', destructive = false }) {
  const dialog = document.getElementById('confirmation-dialog');
  if (dialog.open) return false;
  document.getElementById('confirmation-title').textContent = title;
  document.getElementById('confirmation-message').textContent = message;
  const accept = document.getElementById('confirmation-accept');
  accept.textContent = confirmLabel; accept.classList.toggle('danger', destructive);
  return dialogDecision(dialog, { focus: document.getElementById('confirmation-cancel') });
}
