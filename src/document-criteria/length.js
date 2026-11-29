// Corpus selection bounds, independent of technical extraction limits.
export const hasLengthWarning = e => ['short', 'long'].includes(e?.lengthCheck?.outcome) && !e.lengthCheck.accepted;
export function lengthMessage(e) {
  const check = e?.lengthCheck;
  if (!check || check.outcome === 'pass') return '';
  return `${check.outcome === 'short' ? 'Too short' : 'Too long'}: ${e.characters.toLocaleString()} characters (${check.outcome === 'short' ? 'minimum ' + check.minimumCharacters.toLocaleString() : 'maximum ' + check.maximumCharacters.toLocaleString()}).${check.accepted ? ' Included manually.' : ''}`;
}

export function assessLength(extraction, options, inclusionBeforeCheck) {
  const { minimumCharacters = null, maximumCharacters = null } = options;
  const outcome = minimumCharacters !== null && extraction.characters < minimumCharacters ? 'short'
    : maximumCharacters !== null && extraction.characters > maximumCharacters ? 'long' : 'pass';
  return { minimumCharacters, maximumCharacters, outcome,
    accepted: extraction.inclusionOverride === true || !!extraction.lengthCheck?.accepted, inclusionBeforeCheck };
}
export const acceptLengthCheck = check => ({ ...check, accepted: true });
