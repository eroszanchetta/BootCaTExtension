// Names and choices derive from packaged definitions, without UI/browser APIs.
import { ENGINES } from './search-engines/registry.js';
export const SEARCH_ENGINE_NAMES = Object.freeze(Object.fromEntries(ENGINES.map(engine => [engine.id, engine.name])));
export const INITIAL_SEARCH_ENGINE = 'ecosia';
export const LEGACY_SEARCH_ENGINE = 'google';
