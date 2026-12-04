const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'P',
  'BR',
  'DIV',
  'SPAN',
  'STRONG',
  'B',
  'EM',
  'I',
  'U',
  'S',
  'UL',
  'OL',
  'LI',
  'TABLE',
  'THEAD',
  'TBODY',
  'TFOOT',
  'TR',
  'TH',
  'TD',
  'BLOCKQUOTE',
  'HR',
  'PRE'
]);

const STRIP_COMPLETELY = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'NOSCRIPT']);

const escapeHtml = (str) =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export const plainTextToRichHtml = (text) => {
  if (!text) return '';
  const normalized = String(text).replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  return lines
    .map((line) => {
      const preservedSpaces = escapeHtml(line).replace(/ {2,}/g, (spaces) =>
        ` ${'&nbsp;'.repeat(spaces.length - 1)}`
      );
      return `<p>${preservedSpaces || '<br>'}</p>`;
    })
    .join('');
};

/**
 * Sanitizes rich HTML safely in the browser using DOMParser while preserving
 * headings, paragraphs, line breaks, spacing, bold/italic/underline, lists, and tables.
 */
export const sanitizePolicyHtml = (raw) => {
  if (!raw || typeof raw !== 'string') return '';
  const hasHtml = /<\/?[a-z][\s\S]*>/i.test(raw);
  if (!hasHtml) {
    return plainTextToRichHtml(raw);
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstChild;

  const cleanNode = (node) => {
    if (!node) return;
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.TEXT_NODE) continue;
      if (child.nodeType !== Node.ELEMENT_NODE) {
        child.remove();
        continue;
      }

      const tag = child.tagName.toUpperCase();
      if (STRIP_COMPLETELY.has(tag)) {
        child.remove();
        continue;
      }

      if (!ALLOWED_TAGS.has(tag)) {
        cleanNode(child);
        const frag = doc.createDocumentFragment();
        while (child.firstChild) frag.appendChild(child.firstChild);
        child.replaceWith(frag);
        continue;
      }

      // Remove event handlers & arbitrary styles except minimal table cell alignment if needed
      for (const attr of Array.from(child.attributes)) {
        const name = attr.name.toLowerCase();
        if (name === 'colspan' || name === 'rowspan') continue;
        child.removeAttribute(attr.name);
      }

      cleanNode(child);
    }
  };

  cleanNode(root);
  return root.innerHTML;
};
