const ALLOWED_TAGS = new Set([
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'div',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'ul',
  'ol',
  'li',
  'table',
  'thead',
  'tbody',
  'tfoot',
  'tr',
  'th',
  'td',
  'blockquote',
  'hr',
  'pre'
]);

const STRIP_CONTENT_TAGS = new Set([
  'script',
  'style',
  'iframe',
  'object',
  'embed',
  'svg',
  'math',
  'form',
  'noscript',
  'template',
  'textarea'
]);

const VOID_TAGS = new Set(['br', 'hr']);

const escapeText = (text) =>
  text.replace(/&(?!(?:amp|lt|gt|quot|#39|nbsp|#\d+|#x[0-9a-f]+);)/gi, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Token-based strict allowlist HTML sanitizer for policy rich-text content.
 * Discards all scripts, dangerous container blocks, event attributes, and inline styles,
 * keeping only safe structural tags and colspan/rowspan integer attributes on table cells.
 */
export const sanitizeRichHtml = (input) => {
  if (typeof input !== 'string') return '';

  let output = '';
  let skipTag = null;
  const tagRegex = /<\/?([a-zA-Z0-9:-]+)(?:\s+([^>]*))?>/g;
  let lastIndex = 0;
  let match;

  while ((match = tagRegex.exec(input)) !== null) {
    if (!skipTag && match.index > lastIndex) {
      output += escapeText(input.slice(lastIndex, match.index));
    }
    lastIndex = tagRegex.lastIndex;

    const rawTag = match[0];
    const isClosing = rawTag.startsWith('</');
    const tagName = match[1].toLowerCase();
    const attrString = match[2] || '';

    if (skipTag) {
      if (isClosing && tagName === skipTag) {
        skipTag = null;
      }
      continue;
    }

    if (STRIP_CONTENT_TAGS.has(tagName)) {
      if (!isClosing && !rawTag.endsWith('/>')) {
        const hasClosing = input.toLowerCase().indexOf(`</${tagName}`, lastIndex) !== -1;
        if (hasClosing) {
          skipTag = tagName;
        }
      }
      continue;
    }

    if (!ALLOWED_TAGS.has(tagName)) {
      continue;
    }

    if (isClosing) {
      if (!VOID_TAGS.has(tagName)) {
        output += `</${tagName}>`;
      }
      continue;
    }

    let safeAttrs = '';
    if ((tagName === 'td' || tagName === 'th') && attrString) {
      const colspan = attrString.match(/\bcolspan\s*=\s*["']?(\d{1,2})["']?/i);
      const rowspan = attrString.match(/\browspan\s*=\s*["']?(\d{1,2})["']?/i);
      if (colspan) safeAttrs += ` colspan="${colspan[1]}"`;
      if (rowspan) safeAttrs += ` rowspan="${rowspan[1]}"`;
    }

    output += `<${tagName}${safeAttrs}>`;
  }

  if (!skipTag && lastIndex < input.length) {
    output += escapeText(input.slice(lastIndex));
  }

  return output;
};
