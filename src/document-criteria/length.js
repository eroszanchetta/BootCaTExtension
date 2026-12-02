// Length review thresholds, independent of technical extraction limits.
export const hasLengthWarning = e => ['short', 'long'].includes(e?.lengthCheck?.outcome);
export function lengthMessage(e) {
  const check = e?.lengthCheck;
  if (!check || check.outcome === 'pass') return '';
  return `${check.outcome === 'short' ? 'Too short' : 'Too long'}: ${e.characters.toLocaleString()} characters (${check.outcome === 'short' ? 'minimum ' + check.minimumCharacters.toLocaleString() : 'maximum ' + check.maximumCharacters.toLocaleString()}).`;
}

export function assessLength(extraction, options) {
  const { minimumCharacters = null, maximumCharacters = null } = options;
  const outcome = minimumCharacters !== null && extraction.characters < minimumCharacters ? 'short'
    : maximumCharacters !== null && extraction.characters > maximumCharacters ? 'long' : 'pass';
  return { minimumCharacters, maximumCharacters, outcome };
}
