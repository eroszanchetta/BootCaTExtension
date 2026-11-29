import { engineById, unreadableLinkFeedback } from './search-engines/registry.js';
export { GOOGLE_LINK_MESSAGE } from './search-engines/google.js';
export function challengeMessage(engine) {
  const name = engineById(engine)?.name || 'The search engine';
  return `${name} is asking you to verify that you’re human. Open this tab and complete the check, or switch to a different search engine.`;
}
export function collectionLinkWarning(result) {
  if (!result?.unresolved) return '';
  const unreadable = unreadableLinkFeedback(result, true);
  if (unreadable) return unreadable;
  return 'Some links could not be added. Open the search tab to review them.';
}
export function collectionFailure(result) {
  if (result.challenge) return challengeMessage(result.engine);
  const unreadable = unreadableLinkFeedback(result);
  if (unreadable) return unreadable;
  return 'No results collected. Check the search tab.';
}

export function collectionSummary(result) {
  if (result?.status === 'no-results') return 'No results (marked manually).';
  const count = result?.added ?? result?.results?.length ?? result?.count ?? 0;
  const duplicates = result?.duplicates || 0;
  return `${count.toLocaleString()} URL${count === 1 ? '' : 's'} added to your project.${duplicates ? ` ${duplicates.toLocaleString()} already in your project.` : ''}`;
}
