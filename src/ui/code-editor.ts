import { highlight, langOf } from '../shared/highlight.js';
import { el } from './dom.js';

export interface CodeProblem {
  readonly line: number;
}
export interface CodeEditorOptions<B extends CodeProblem> {
  readonly label?: string | null;
  readonly check?: (text: string) => B | null | undefined;
  readonly status?: (problem: B | null | undefined, text: string) => void;
  readonly caret?: (line: number, col: number) => void;
}
export type CodeEditor = HTMLDivElement & { goTo(index: number): void };
export function mdCode<B extends CodeProblem>(
  fid: string,
  text: string | null | undefined,
  set: (text: string) => void,
  o: CodeEditorOptions<B> = {},
): CodeEditor {
  const lang = langOf('schema.json'),
    LH = 19,
    PAD = 12;
  const hl = el('pre', { class: 'chl', 'aria-hidden': 'true' }),
    gut = el('pre', { class: 'cgut', 'aria-hidden': 'true' }),
    band = el('div', { class: 'cband mdbad', 'aria-hidden': 'true', style: 'display:none' });
  const ta = el('textarea', {
    class: 'code',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    wrap: 'off',
    'data-fid': fid,
    'aria-label': o.label || null,
  });
  const box = el(
    'div',
    { class: 'cedit mdcode', 'data-scroll': fid },
    el('div', { class: 'cgrid' }, band, gut, el('div', { class: 'cwrap' }, hl, ta)),
  );
  let count = 0;
  const paint = () => {
    const v = ta.value;
    hl.innerHTML = highlight(v, v.length > 300000 ? null : lang) + '\n';
    const n = v.split('\n').length;
    if (n !== count) {
      count = n;
      let t = '';
      for (let i = 1; i <= n; i++) t += i + '\n';
      gut.textContent = t;
    }
    const bad = o.check ? o.check(v) : null;
    band.style.display = bad ? '' : 'none';
    if (bad) band.style.top = PAD + (bad.line - 1) * LH + 'px';
    if (o.status) o.status(bad, v);
  };
  const reveal = () => {
    const at = ta.selectionStart,
      before = ta.value.slice(0, at),
      line = before.split('\n').length,
      col = at - before.lastIndexOf('\n'),
      top = PAD + (line - 1) * LH,
      x = 58 + (col - 1) * 7.5;
    if (top < box.scrollTop + 4) box.scrollTop = Math.max(0, top - LH * 2);
    else if (top + LH > box.scrollTop + box.clientHeight - 4) box.scrollTop = top + LH * 3 - box.clientHeight;
    if (x < box.scrollLeft + 70) box.scrollLeft = Math.max(0, x - 120);
    else if (x > box.scrollLeft + box.clientWidth - 24) box.scrollLeft = x + 120 - box.clientWidth;
    if (o.caret) o.caret(line, col);
  };
  const changed = () => {
    set(ta.value);
    paint();
    reveal();
  };
  ta.value = text || '';
  ta.addEventListener('input', changed);
  ta.addEventListener('keyup', reveal);
  ta.addEventListener('click', reveal);
  ta.addEventListener('keydown', (ev: KeyboardEvent) => {
    if (ev.key === 'Tab' && !ev.shiftKey && !ev.metaKey && !ev.ctrlKey && !ev.altKey) {
      ev.preventDefault();
      ta.setRangeText('  ', ta.selectionStart, ta.selectionEnd, 'end');
      changed();
    }
  });
  ta.addEventListener('scroll', () => {
    ta.scrollTop = 0;
    ta.scrollLeft = 0;
  });
  const editor = Object.assign(box, {
    goTo: (index: number): void => {
      ta.focus();
      ta.setSelectionRange(index, index);
      reveal();
    },
  });
  paint();
  return editor;
}
