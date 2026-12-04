import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  List,
  ListOrdered,
  Pilcrow,
  PlusSquare,
  Table,
  Underline
} from 'lucide-react';
import { plainTextToRichHtml, sanitizePolicyHtml } from '../../utils/sanitizeHtml.js';

export function RichTextEditor({ value = '', onChange, placeholder = 'Write policy content here...' }) {
  const editorRef = useRef(null);
  const lastHtmlRef = useRef('');
  const [tableOpen, setTableOpen] = useState(false);
  const [rows, setRows] = useState(3);
  const [cols, setCols] = useState(3);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    const normalized = value ? (/^\s*</.test(value) ? value : plainTextToRichHtml(value)) : '';
    if (normalized !== lastHtmlRef.current && normalized !== el.innerHTML) {
      el.innerHTML = normalized;
      lastHtmlRef.current = normalized;
    }
  }, [value]);

  const emitChange = () => {
    const el = editorRef.current;
    if (!el) return;
    const html = el.innerHTML;
    lastHtmlRef.current = html;
    onChange?.(html);
  };

  const exec = (cmd, arg = null) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, arg);
    emitChange();
  };

  const insertHtmlAtCursor = (html) => {
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      const range = sel.getRangeAt(0);
      range.deleteContents();
      const temp = document.createElement('div');
      temp.innerHTML = html;
      const frag = document.createDocumentFragment();
      let lastNode = null;
      while (temp.firstChild) {
        lastNode = frag.appendChild(temp.firstChild);
      }
      range.insertNode(frag);
      if (lastNode) {
        range.setStartAfter(lastNode);
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
      }
    } else if (editorRef.current) {
      editorRef.current.insertAdjacentHTML('beforeend', html);
    }
    emitChange();
  };

  const handleInsertTable = () => {
    const r = Math.min(20, Math.max(1, Number(rows) || 3));
    const c = Math.min(10, Math.max(1, Number(cols) || 3));
    const headerCells = Array.from({ length: c }, (_, i) => `<th>Heading ${i + 1}</th>`).join('');
    const bodyRows = Array.from({ length: Math.max(1, r - 1) }, () => {
      const tds = Array.from({ length: c }, () => '<td>Cell</td>').join('');
      return `<tr>${tds}</tr>`;
    }).join('');
    const html = `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table><p><br></p>`;
    insertHtmlAtCursor(html);
    setTableOpen(false);
  };

  const addTableRow = () => {
    const sel = window.getSelection();
    const node = sel?.anchorNode?.nodeType === 1 ? sel.anchorNode : sel?.anchorNode?.parentElement;
    const table = node?.closest?.('table');
    if (!table) return;
    const colCount = table.rows[0]?.cells?.length || 2;
    const tbody = table.tBodies[0] || table;
    const tr = tbody.insertRow();
    for (let i = 0; i < colCount; i += 1) {
      const td = tr.insertCell();
      td.innerHTML = 'Cell';
    }
    emitChange();
  };

  const handlePaste = (e) => {
    e.preventDefault();
    const htmlData = e.clipboardData?.getData('text/html') || '';
    const textData = e.clipboardData?.getData('text/plain') || '';

    const hasMeaningfulRichMarkup =
      htmlData && /<(h[1-6]|table|tr|td|th|ul|ol|li|strong|b|em|i|u)\b/i.test(htmlData);

    if (hasMeaningfulRichMarkup) {
      insertHtmlAtCursor(sanitizePolicyHtml(htmlData));
    } else if (textData) {
      insertHtmlAtCursor(plainTextToRichHtml(textData));
    }
  };

  const btnCls =
    'inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-100 active:bg-slate-200';

  return (
    <div className="rounded-xl border border-slate-300 overflow-hidden bg-white">
      <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border-b border-slate-200">
        <button type="button" onClick={() => exec('formatBlock', 'P')} className={btnCls} title="Paragraph">
          <Pilcrow className="w-3.5 h-3.5" /> P
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'H1')} className={btnCls} title="Heading 1">
          <Heading1 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'H2')} className={btnCls} title="Heading 2">
          <Heading2 className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('formatBlock', 'H3')} className={btnCls} title="Heading 3">
          <Heading3 className="w-3.5 h-3.5" />
        </button>

        <span className="h-5 w-px bg-slate-300 mx-0.5" />

        <button type="button" onClick={() => exec('bold')} className={btnCls} title="Bold">
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('italic')} className={btnCls} title="Italic">
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button type="button" onClick={() => exec('underline')} className={btnCls} title="Underline">
          <Underline className="w-3.5 h-3.5" />
        </button>

        <span className="h-5 w-px bg-slate-300 mx-0.5" />

        <button
          type="button"
          onClick={() => exec('insertUnorderedList')}
          className={btnCls}
          title="Bullet List"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => exec('insertOrderedList')}
          className={btnCls}
          title="Numbered List"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>

        <span className="h-5 w-px bg-slate-300 mx-0.5" />

        <button
          type="button"
          onClick={() => setTableOpen((prev) => !prev)}
          className={btnCls}
          title="Insert Table"
        >
          <Table className="w-3.5 h-3.5" /> Table
        </button>
        <button
          type="button"
          onClick={addTableRow}
          className={btnCls}
          title="Add Row to Selected Table"
        >
          <PlusSquare className="w-3.5 h-3.5" /> + Row
        </button>
      </div>

      {tableOpen && (
        <div className="flex flex-wrap items-center gap-2 px-3 py-2 bg-brand-50/70 border-b border-brand-200 text-xs">
          <span className="font-semibold text-slate-700">Table size:</span>
          <label className="inline-flex items-center gap-1">
            Rows
            <input
              type="number"
              min="2"
              max="20"
              value={rows}
              onChange={(e) => setRows(e.target.value)}
              className="w-14 px-2 py-1 rounded border border-slate-300 bg-white"
            />
          </label>
          <label className="inline-flex items-center gap-1">
            Cols
            <input
              type="number"
              min="1"
              max="10"
              value={cols}
              onChange={(e) => setCols(e.target.value)}
              className="w-14 px-2 py-1 rounded border border-slate-300 bg-white"
            />
          </label>
          <button
            type="button"
            onClick={handleInsertTable}
            className="px-3 py-1 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700"
          >
            Insert Table
          </button>
        </div>
      )}

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        onPaste={handlePaste}
        data-placeholder={placeholder}
        className="rich-policy-content min-h-[260px] max-h-[520px] overflow-y-auto p-4 text-sm focus:outline-none empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
      />
    </div>
  );
}
