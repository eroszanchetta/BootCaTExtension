const labels = {
  'browser-capture': 'Added from browser',
  'file-import': 'Imported file',
  'manual-text': 'Text supplied manually',
  'text-edit': 'Text edited manually',
  'length-override': 'Length warning accepted',
  'language-override': 'Language warning accepted',
  'language-recheck': 'Language rechecked',
  'inclusion-change': 'Inclusion changed manually',
};
export function manualActions(entry) {
  const actions = new Set(
    (Array.isArray(entry.doc?.manualInterventions) ? entry.doc.manualInterventions : []).filter(
      (value) => Object.hasOwn(labels, value),
    ),
  );
  for (let record = entry.record; record; record = record.previousAttempt) {
    if (record.source === 'local-file') actions.add('file-import');
    else if (record.outcome === 'captured') actions.add('browser-capture');
  }
  if (entry.doc?.extraction?.recovery) actions.add('manual-text');
  else if (entry.doc?.editRevision > 0) actions.add('text-edit');
  if (entry.doc?.extraction?.languageCheck?.accepted) actions.add('language-override');
  return [...actions];
}
export function updateManualIndicator(indicator, entry) {
  if (!indicator) return;
  const actions = manualActions(entry),
    description = actions.map((value) => labels[value]).join('; ');
  indicator.hidden = !actions.length;
  indicator.title = description;
  indicator.setAttribute('aria-label', description);
}
export function createManualIndicator(entry) {
  const indicator = document.createElement('span');
  indicator.className = 'manual-intervention';
  indicator.setAttribute('role', 'img');
  indicator.setAttribute('tabindex', '0');
  const image = document.createElement('img');
  image.src = 'icons/manual_edit.svg';
  image.alt = '';
  image.width = 16;
  image.height = 16;
  image.setAttribute('aria-hidden', 'true');
  indicator.append(image);
  updateManualIndicator(indicator, entry);
  return indicator;
}
