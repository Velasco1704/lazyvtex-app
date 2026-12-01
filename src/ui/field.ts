import type { Attrs, Child } from './dom.js';
import { el } from './dom.js';
import { ic } from './icons.js';
import { EASE, canAnimate, clock } from './motion.js';

export type FieldSize = 'sm' | 'md' | 'lg';
interface FieldOptions {
  readonly fid: string;
  readonly value: string;
  readonly label?: string;
  readonly name?: string;
  readonly hint?: Child;
  readonly error?: string | null | false;
  readonly optional?: boolean;
  readonly steady?: boolean;
  readonly placeholder?: string;
  readonly size?: FieldSize;
  readonly counter?: boolean;
  readonly maxLength?: number;
  readonly readOnly?: boolean;
  readonly disabled?: boolean;
  readonly mono?: boolean;
  readonly autofocus?: boolean;
  readonly class?: string;
  readonly style?: string;
  readonly inputClass?: string;
  readonly attrs?: Attrs;
  readonly oninput?: (value: string, ev: Event) => unknown;
  readonly onkeydown?: (ev: KeyboardEvent) => unknown;
}
export interface TextFieldOptions extends FieldOptions {
  readonly type?: string;
  readonly icon?: string;
  readonly clearable?: boolean;
}
export interface TextAreaOptions extends FieldOptions {
  readonly minRows?: number;
  readonly maxRows?: number;
}
interface Memory {
  error: string;
  at: number;
  revealed: boolean;
  height: string;
  scroll: number;
}
interface Rows {
  readonly least: number;
  readonly most: number;
  readonly memory: Memory;
  width: number;
}
interface Wait {
  readonly task: () => void;
  tries: number;
}
interface Parts {
  readonly control: HTMLInputElement | HTMLTextAreaElement;
  readonly memory: Memory;
  readonly lead?: Child;
  readonly tail?: Child;
  readonly area?: boolean;
  readonly drawn?: () => void;
}

const NUDGE_MS = 320;
const MESSAGE_MS = 260;
const REVEAL_MS = 260;
const SWAP_MS = 280;
const LATE_FRAMES = 3;
const NEVER = Number.NEGATIVE_INFINITY;
const NUDGE: Keyframe[] = [
  { transform: 'translateX(0)' },
  { transform: 'translateX(-3px)', offset: 0.3 },
  { transform: 'translateX(2px)', offset: 0.65 },
  { transform: 'translateX(0)' },
];
const MESSAGE: Keyframe[] = [
  { opacity: 0, transform: 'translateY(-3px)', filter: 'blur(2px)' },
  { opacity: 1, transform: 'translateY(0)', filter: 'blur(0)' },
];
const REVEAL: Keyframe[] = [
  { opacity: 0.4, filter: 'blur(4px)' },
  { opacity: 1, filter: 'blur(0)' },
];
const SWAP: Keyframe[] = [
  { opacity: 0, transform: 'scale(0.6)', filter: 'blur(2px)' },
  { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' },
];
const ICON_SIZE: Readonly<Record<FieldSize, number>> = { sm: 13, md: 15, lg: 16 };

const memories = new Map<string, Memory>();
const waiting = new Map<HTMLElement, Wait>();
const rowsOf = new WeakMap<HTMLTextAreaElement, Rows>();
let soon = false;
let framed = false;
let widths: ResizeObserver | null = null;

const quoted = (fid: string): string => fid.replace(/["\\]/g, '\\$&');
const drawn = (fid: string): HTMLElement | null =>
  document.querySelector<HTMLElement>('.fld-in[data-fid="' + quoted(fid) + '"]');
const idOf = (fid: string): string => 'fld-' + fid.replace(/[^\w-]/g, '-');
const shows = (v: Child): boolean => v != null && v !== false && v !== '';
const errorOf = (o: FieldOptions): string => o.error || '';
const limitOf = (o: FieldOptions): number | null => (o.counter && typeof o.maxLength === 'number' ? o.maxLength : null);
const tally = (length: number, limit: number): string =>
  length.toLocaleString('en-US') + '/' + limit.toLocaleString('en-US');

function recall(fid: string, error: string): Memory {
  const before = drawn(fid),
    kept = before ? memories.get(fid) : undefined,
    memory = kept ?? { error, at: NEVER, revealed: false, height: '', scroll: 0 };
  memory.scroll = before ? before.scrollTop : 0;
  if (memory.error !== error) {
    memory.error = error;
    memory.at = clock();
  }
  memories.set(fid, memory);
  return memory;
}
function forget(): void {
  for (const fid of [...memories.keys()]) if (!drawn(fid)) memories.delete(fid);
}
function flush(): void {
  for (const [root, wait] of [...waiting]) {
    if (root.isConnected) {
      waiting.delete(root);
      wait.task();
    } else if (++wait.tries > LATE_FRAMES) waiting.delete(root);
  }
  if (!waiting.size) {
    forget();
    return;
  }
  if (framed || typeof requestAnimationFrame !== 'function') return;
  framed = true;
  requestAnimationFrame(() => {
    framed = false;
    flush();
  });
}
function whenDrawn(root: HTMLElement, task: () => void): void {
  waiting.set(root, { task, tries: 0 });
  if (soon) return;
  soon = true;
  queueMicrotask(() => {
    soon = false;
    flush();
  });
}
function settle(root: HTMLElement): void {
  if (typeof requestAnimationFrame !== 'function') {
    root.removeAttribute('data-fresh');
    return;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => root.removeAttribute('data-fresh')));
}
function resume(node: Element | null, frames: Keyframe[], ms: number, since: number): void {
  const elapsed = clock() - since;
  if (!node || elapsed >= ms || !canAnimate(node)) return;
  node.animate(frames, { duration: ms, easing: EASE }).currentTime = elapsed;
}
function controlAttrs(o: FieldOptions, id: string): Attrs {
  const message = errorOf(o) || shows(o.hint),
    described = [message ? id + '-msg' : '', limitOf(o) == null ? '' : id + '-count'].filter(Boolean).join(' ');
  return {
    ...o.attrs,
    id,
    class: ['fld-in', o.mono ? 'mono' : '', o.inputClass ?? ''].filter(Boolean).join(' '),
    'data-fid': o.fid,
    'data-autofocus': o.autofocus ? '1' : null,
    placeholder: o.placeholder,
    maxlength: o.maxLength,
    readonly: o.readOnly ? '' : null,
    disabled: !!o.disabled,
    'aria-label': o.label ? null : o.name || o.placeholder || null,
    'aria-invalid': errorOf(o) ? 'true' : null,
    'aria-describedby': described || null,
  };
}
function frame(o: FieldOptions, parts: Parts): HTMLDivElement {
  const { control, memory } = parts,
    error = errorOf(o),
    id = control.id,
    limit = limitOf(o);
  const count = limit == null ? null : el('span', { class: 'fld-count', id: id + '-count' });
  const message =
    error || shows(o.hint) || count || o.steady
      ? el(
          'p',
          { class: 'fld-msg', id: id + '-msg', 'aria-live': error ? 'polite' : null },
          error || (shows(o.hint) ? o.hint : null),
        )
      : null;
  const box = el(
    'div',
    {
      class: 'fld-box' + (parts.area ? ' fld-area' : ''),
      onmousedown: (ev: MouseEvent) => {
        if (ev.target === control || (ev.target instanceof Element && ev.target.closest('button'))) return;
        ev.preventDefault();
        control.focus();
      },
    },
    parts.lead,
    control,
    parts.tail,
  );
  const root = el(
    'div',
    {
      class: 'fld' + (o.class ? ' ' + o.class : ''),
      style: o.style,
      'data-size': o.size ?? 'md',
      'data-fresh': '1',
      'data-invalid': error ? '1' : null,
      'data-readonly': o.readOnly ? '1' : null,
      'data-disabled': o.disabled ? '1' : null,
    },
    o.label
      ? el(
          'div',
          { class: 'fld-head' },
          el('label', { class: 'fld-label', for: id }, o.label),
          o.optional ? el('span', { class: 'fld-opt' }, 'Optional') : null,
        )
      : null,
    box,
    message ? el('div', { class: 'fld-foot' }, message, count) : null,
  );
  const sync = (): void => {
    const length = control.value.length;
    root.toggleAttribute('data-empty', !length);
    if (!count || limit == null) return;
    count.textContent = tally(length, limit);
    count.toggleAttribute('data-full', length === limit);
    count.toggleAttribute('data-over', length > limit);
  };
  control.addEventListener('input', sync, true);
  sync();
  whenDrawn(root, () => {
    resume(box, NUDGE, NUDGE_MS, error ? memory.at : NEVER);
    resume(message, MESSAGE, MESSAGE_MS, memory.at);
    parts.drawn?.();
  });
  settle(root);
  return root;
}
function listen(o: FieldOptions, before?: (ev: KeyboardEvent) => void): Attrs {
  return {
    oninput: (ev: Event) => {
      if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement)
        o.oninput?.(ev.target.value, ev);
    },
    onkeydown: (ev: KeyboardEvent) => {
      before?.(ev);
      o.onkeydown?.(ev);
    },
  };
}
function act(label: string, icon: Child, run: () => void, attrs: Attrs = {}): HTMLButtonElement {
  return el(
    'button',
    {
      type: 'button',
      class: 'fld-act',
      'aria-label': label,
      onmousedown: (ev: MouseEvent) => ev.preventDefault(),
      onclick: run,
      ...attrs,
    },
    icon,
  );
}
function empty(input: HTMLInputElement): void {
  input.focus();
  input.value = '';
  input.dispatchEvent(new Event('input', { bubbles: true }));
}
function caret(input: HTMLInputElement): readonly [number | null, number | null] {
  try {
    return [input.selectionStart, input.selectionEnd];
  } catch {
    return [null, null];
  }
}
function revealer(input: HTMLInputElement, memory: Memory, size: number): HTMLButtonElement {
  const face = (): HTMLSpanElement => ic(memory.revealed ? 'eyeoff' : 'eye', size);
  const button: HTMLButtonElement = act(
    memory.revealed ? 'Hide password' : 'Show password',
    face(),
    () => {
      const [start, end] = caret(input);
      memory.revealed = !memory.revealed;
      input.type = memory.revealed ? 'text' : 'password';
      if (start != null) {
        try {
          input.setSelectionRange(start, end);
        } catch {}
      }
      const next = face();
      button.replaceChildren(next);
      button.setAttribute('aria-label', memory.revealed ? 'Hide password' : 'Show password');
      button.setAttribute('aria-pressed', String(memory.revealed));
      resume(input, REVEAL, REVEAL_MS, clock());
      resume(next, SWAP, SWAP_MS, clock());
    },
    { 'aria-pressed': String(memory.revealed) },
  );
  return button;
}
export function textField(o: TextFieldOptions): HTMLDivElement {
  const memory = recall(o.fid, errorOf(o)),
    secret = o.type === 'password',
    size = ICON_SIZE[o.size ?? 'md'],
    clears = !!o.clearable && !o.disabled && !o.readOnly;
  const input: HTMLInputElement = el('input', {
    ...controlAttrs(o, idOf(o.fid)),
    type: secret && memory.revealed ? 'text' : o.type || 'text',
    ...listen(o, (ev) => {
      if (ev.key !== 'Escape' || !clears || !input.value) return;
      ev.preventDefault();
      empty(input);
    }),
  });
  input.value = o.value;
  const lead = o.icon ? ic(o.icon, size) : null;
  lead?.classList.add('fld-icon');
  return frame(o, {
    control: input,
    memory,
    lead,
    tail: [
      clears
        ? act('Clear', ic('close', size - 2), () => empty(input), { class: 'fld-act fld-clear', tabindex: '-1' })
        : null,
      secret && !o.disabled ? revealer(input, memory, size) : null,
    ],
  });
}
function fit(area: HTMLTextAreaElement): void {
  const rows = rowsOf.get(area),
    box = area.parentElement;
  if (!rows || !box || !area.isConnected) return;
  const look = getComputedStyle(area),
    line = parseFloat(look.lineHeight) || 18,
    pad = (parseFloat(look.paddingTop) || 0) + (parseFloat(look.paddingBottom) || 0),
    least = rows.least * line + pad,
    most = rows.most * line + pad;
  box.style.minHeight = box.offsetHeight + 'px';
  area.style.height = 'auto';
  const needed = area.scrollHeight,
    height = Math.round(Math.min(Math.max(needed, least), most)) + 'px';
  area.style.height = height;
  area.style.overflowY = needed > most + 1 ? 'auto' : 'hidden';
  box.style.minHeight = '';
  rows.memory.height = height;
  rows.width = area.clientWidth;
}
function watchWidth(area: HTMLTextAreaElement): void {
  if (typeof ResizeObserver !== 'function') return;
  widths ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      if (!(target instanceof HTMLTextAreaElement)) continue;
      if (!target.isConnected) {
        widths?.unobserve(target);
        continue;
      }
      if (rowsOf.get(target)?.width !== target.clientWidth) fit(target);
    }
  });
  widths.observe(area);
}
export function textArea(o: TextAreaOptions): HTMLDivElement {
  const memory = recall(o.fid, errorOf(o)),
    least = o.minRows ?? 3,
    most = Math.max(o.maxRows ?? 10, least);
  const area = el('textarea', {
    ...controlAttrs(o, idOf(o.fid)),
    rows: String(least),
    ...listen(o),
  });
  area.value = o.value;
  if (memory.height) area.style.height = memory.height;
  rowsOf.set(area, { least, most, memory, width: -1 });
  area.addEventListener('input', () => fit(area), true);
  return frame(o, {
    control: area,
    memory,
    area: true,
    drawn: () => {
      fit(area);
      area.scrollTop = memory.scroll;
      watchWidth(area);
    },
  });
}
