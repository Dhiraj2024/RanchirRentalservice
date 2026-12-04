const DANGEROUS_BLOCKS = /<(script|style|iframe|object|embed|svg|form|noscript)[^>]*>[\s\S]*?<\/\1>/gi;
const DANGEROUS_SELF_CLOSING = /<(script|style|iframe|object|embed|svg|meta|link|base)[^>]*\/?>/gi;
const EVENT_HANDLERS = /\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi;
const UNSAFE_PROTOCOLS = /(href|src|action)\s*=\s*(?:"\s*(?:javascript|data:text\/html|vbscript):[^"]*"|'\s*(?:javascript|data:text\/html|vbscript):[^']*')/gi;

/**
 * Sanitizes rich-text HTML from the admin policy editor while preserving
 * headings, paragraphs, line breaks, spacing, lists, bold/italic/underline, and tables.
 */
export const sanitizeRichHtml = (input) => {
  if (typeof input !== 'string') return '';
  return input
    .replace(DANGEROUS_BLOCKS, '')
    .replace(DANGEROUS_SELF_CLOSING, '')
    .replace(EVENT_HANDLERS, '')
    .replace(UNSAFE_PROTOCOLS, '');
};
