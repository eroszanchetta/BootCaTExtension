import { normaliseText } from './text-utils.js';

export const extractPlainText = text => ({ text: normaliseText(text) });
