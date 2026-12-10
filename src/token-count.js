const words = new Intl.Segmenter('und', { granularity: 'word' });
const chunkSize = 4096;

/** Count Unicode word-like segments, including numbers. Punctuation and spaces are skipped. */
export function countTokens(text) {
  // Segment bounded chunks where text has whitespace boundaries. Keep unbroken
  // runs intact so the segmenter can identify words in scripts such as Thai.
  const boundary = /[ \t\r\n]/g;
  let tokens = 0;
  for (let start = 0; start < text.length; ) {
    boundary.lastIndex = start + chunkSize;
    const match = boundary.exec(text);
    const end = match ? match.index + 1 : text.length;
    for (const segment of words.segment(text.slice(start, end))) {
      if (segment.isWordLike) tokens++;
    }
    start = end;
  }
  return tokens;
}

export function storedTokenCount(extraction) {
  const tokens = extraction.tokens;
  return Number.isSafeInteger(tokens) && tokens >= 0 ? tokens : null;
}
