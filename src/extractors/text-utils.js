// Text decoding/normalization shared by format extractors. No storage or browser API.
export function decodeResponse(bytes, contentType) {
  const warnings = [];
  const mime = contentType.split(';')[0].trim().toLowerCase();
  const html = ['text/html', 'application/xhtml+xml'].includes(mime);
  // WHATWG-compatible precedence: BOM, HTTP charset, HTML meta, UTF-8.
  let label = '';
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) label = 'utf-8';
  else if (bytes[0] === 0xff && bytes[1] === 0xfe) label = 'utf-16le';
  else if (bytes[0] === 0xfe && bytes[1] === 0xff) label = 'utf-16be';
  const http = contentType.match(/charset\s*=\s*["']?([^\s;"']+)/i)?.[1];
  if (!label && http) label = http;
  if (!label && html) {
    // Tags are ASCII in ordinary single-byte encodings. Ignore commented-out tags.
    const head = new TextDecoder('windows-1252').decode(bytes.subarray(0, 4096)).replace(/<!--[\s\S]*?-->/g, '');
    for (const tag of head.match(/<meta\b[^>]*>/gi) || []) {
      label = tag.match(/charset\s*=\s*["']?([^\s;"'/>]+)/i)?.[1] || '';
      if (label) break;
    }
  }
  if (!label) {
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); label = 'utf-8'; }
    catch { label = 'windows-1252'; warnings.push('No charset declared; guessed Windows-1252 because the bytes are not valid UTF-8. Check accented characters.'); }
  }
  let decoder;
  try { decoder = new TextDecoder(label); }
  catch { decoder = new TextDecoder('utf-8'); warnings.push(`Unsupported declared charset ${label}; used UTF-8. Check the preview.`); }
  const text = decoder.decode(bytes);
  if (text.includes('\ufffd')) warnings.push('Decoded text contains replacement characters. The source encoding may be incorrect.');
  return { text, encoding: decoder.encoding, warnings };
}

export function normaliseText(text) {
  // Do not lowercase, tokenize, stem, dehyphenate or alter spelling/punctuation.
  return text.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ')
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .split('\n').map(line => line.replace(/[\t ]+/g, ' ').trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

export function contentToText(root) {
  const blocks = new Set(['ADDRESS','ARTICLE','ASIDE','BLOCKQUOTE','CAPTION','DD','DETAILS','DIV','DL','DT','FIGCAPTION','FIGURE','FOOTER','H1','H2','H3','H4','H5','H6','HEADER','HR','LI','MAIN','OL','P','PRE','SECTION','TABLE','TR','UL']);
  const skip = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE','IFRAME','OBJECT','EMBED','SVG','MATH']);
  const parts = [];
  function walk(node) {
    if (node.nodeType === 3) { parts.push(node.nodeValue || ''); return; }
    if (node.nodeType !== 1) return;
    const tag = node.tagName.toUpperCase();
    if (skip.has(tag) || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(node.getAttribute('style') || '')) return;
    if (tag === 'BR') { parts.push('\n'); return; }
    if (blocks.has(tag)) parts.push('\n\n');
    if (tag === 'TD' || tag === 'TH') parts.push('\t');
    for (const child of node.childNodes) walk(child);
    if (tag === 'TD' || tag === 'TH') parts.push('\t');
    if (blocks.has(tag)) parts.push('\n\n');
  }
  walk(root);
  return normaliseText(parts.join(''));
}
