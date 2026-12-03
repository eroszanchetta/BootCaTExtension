import { dialogDecision } from './dialog-session.js';

export function setDialogAction(id, label, icon) {
  document.getElementById(`${id}-label`).textContent = label;
  const image = document.getElementById(`${id}-icon`);
  image.hidden = !icon;
  if (icon) image.src = `icons/${icon}`;
}

// One reusable modal keeps confirmations consistent and keyboard accessible.
// Native dialog handles the focus trap, Escape and focus restoration.
export async function confirmAction({ title, message, confirmLabel = 'Continue', confirmIcon, destructive = false }) {
  const dialog = document.getElementById('confirmation-dialog');
  if (dialog.open) return false;
  document.getElementById('confirmation-title').textContent = title;
  document.getElementById('confirmation-message').textContent = message;
  setDialogAction('confirmation-accept', confirmLabel, confirmIcon);
  document.getElementById('confirmation-accept').classList.toggle('danger', destructive);
  return dialogDecision(dialog, { focus: document.getElementById('confirmation-cancel') });
}
