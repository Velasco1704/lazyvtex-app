import type { ModalOf } from '../../../app/state.js';
import { S } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { textArea } from '../../../ui/field.js';
import { ic } from '../../../ui/icons.js';
import { apiMd } from '../../../ui/markdown.js';
import type { ComposeAction } from '../domain/compose.js';
import { compose, spliceOf } from '../domain/compose.js';
import { openUrl, showBody } from '../service.js';

interface Tool {
  readonly action: ComposeAction;
  readonly label: string;
  readonly icon: string;
  readonly key?: string;
}
const GROUPS: readonly (readonly Tool[])[] = [
  [
    { action: 'heading', label: 'Heading', icon: 'heading' },
    { action: 'bold', label: 'Bold', icon: 'bold', key: 'B' },
    { action: 'italic', label: 'Italic', icon: 'italic', key: 'I' },
  ],
  [
    { action: 'quote', label: 'Quote', icon: 'quote' },
    { action: 'code', label: 'Code', icon: 'code' },
    { action: 'link', label: 'Link', icon: 'link', key: 'K' },
  ],
  [
    { action: 'bullet', label: 'Bulleted list', icon: 'listul' },
    { action: 'number', label: 'Numbered list', icon: 'listol' },
    { action: 'task', label: 'Task list', icon: 'listtask' },
  ],
];
const KEYED: Readonly<Record<string, ComposeAction>> = { b: 'bold', i: 'italic', k: 'link' };
const keyName = (key: string): string => (S.platform === 'darwin' ? '⌘' + key : 'Ctrl+' + key);

function typed(insert: string): boolean {
  if (typeof document.execCommand !== 'function') return false;
  try {
    return document.execCommand('insertText', false, insert);
  } catch {
    return false;
  }
}
export function formatArea(area: HTMLTextAreaElement, action: ComposeAction): void {
  const before = area.value,
    next = compose(before, area.selectionStart, area.selectionEnd, action),
    cut = spliceOf(before, next.text);
  area.focus();
  area.setSelectionRange(cut.from, cut.to);
  if (!typed(cut.insert)) {
    area.setRangeText(cut.insert, cut.from, cut.to, 'end');
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  if (area.value !== next.text) {
    area.value = next.text;
    area.dispatchEvent(new Event('input', { bubbles: true }));
  }
  area.setSelectionRange(next.selectionStart, next.selectionEnd);
}
function toolbar(area: HTMLTextAreaElement): HTMLDivElement {
  return el(
    'div',
    { class: 'mde-tools', role: 'toolbar', 'aria-label': 'Formatting' },
    GROUPS.map((group) =>
      el(
        'div',
        { class: 'mde-group' },
        group.map((tool) =>
          el(
            'button',
            {
              type: 'button',
              class: 'mde-tool',
              'aria-label': tool.label,
              'data-tip': tool.key ? tool.label + ' (' + keyName(tool.key) + ')' : tool.label,
              onmousedown: (ev: MouseEvent) => ev.preventDefault(),
              onclick: () => formatArea(area, tool.action),
            },
            ic(tool.icon, 15),
          ),
        ),
      ),
    ),
  );
}
function shortcut(ev: KeyboardEvent): void {
  if (!(ev.metaKey || ev.ctrlKey) || ev.altKey || ev.shiftKey) return;
  const action = KEYED[ev.key.toLowerCase()];
  if (!action || !(ev.target instanceof HTMLTextAreaElement)) return;
  ev.preventDefault();
  ev.stopPropagation();
  formatArea(ev.target, action);
}
function tab(m: ModalOf<'pullRequest'>, view: 'write' | 'preview', label: string): HTMLButtonElement {
  const on = m.view === view;
  return el(
    'button',
    {
      type: 'button',
      role: 'tab',
      class: on ? 'on' : '',
      'aria-selected': String(on),
      'aria-controls': view === 'write' ? 'fld-pr-body' : 'mde-preview',
      'data-fid': 'pr:' + view,
      onclick: () => showBody(m, view),
    },
    label,
  );
}
function preview(text: string): HTMLDivElement {
  return el(
    'div',
    { class: 'mde-preview apimd', id: 'mde-preview', role: 'tabpanel', 'aria-label': 'Preview', tabindex: '0' },
    text.trim() ? apiMd(text, openUrl) : el('p', { class: 'mde-empty' }, 'Nothing to preview'),
  );
}
export function descriptionEditor(m: ModalOf<'pullRequest'>): HTMLDivElement {
  const writing = m.view === 'write';
  const field = textArea({
    fid: 'pr:body',
    name: 'Description',
    value: m.body,
    placeholder: 'What changed and why. Markdown works here.',
    minRows: 8,
    maxRows: 16,
    attrs: { spellcheck: 'true', 'aria-hidden': writing ? null : 'true' },
    oninput: (value) => {
      m.body = value;
    },
    onkeydown: shortcut,
  });
  const area = field.querySelector('textarea');
  return el(
    'div',
    { class: 'mde-field' },
    el(
      'div',
      { class: 'fld-head' },
      el('label', { class: 'fld-label', for: 'fld-pr-body' }, 'Description'),
      el('span', { class: 'fld-opt' }, 'Optional'),
    ),
    el(
      'div',
      { class: 'mde', 'data-view': m.view },
      el(
        'div',
        { class: 'mde-head' },
        el(
          'div',
          { class: 'seg mde-tabs', role: 'tablist', 'aria-label': 'Description view' },
          tab(m, 'write', 'Write'),
          tab(m, 'preview', 'Preview'),
        ),
        writing && area ? toolbar(area) : null,
      ),
      el('div', { class: 'mde-body' }, field, writing ? null : preview(m.body)),
    ),
  );
}
