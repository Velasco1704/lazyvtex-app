import { tildify } from '../shared/path.js';
import { el } from '../ui/dom.js';
import { textField } from '../ui/field.js';
import { toast } from '../ui/toast.js';
import { previewBox } from '../ui/widgets.js';
import { setDock, stacked } from './layout.js';
import { closeModal, openModal, renderModal } from './modal.js';
import { messageOf } from '../shared/error.js';
import type {
  Action,
  ArgPart,
  CheckField,
  ChoiceField,
  Env,
  FieldInput,
  FieldValue,
  FormModal,
  InputEnd,
  Job,
  JobRefresh,
  TextField,
} from './state.js';
import { S } from './state.js';

declare module './state.js' {
  interface TextField {
    readonly type: 'text';
    readonly label: string;
    readonly placeholder: string;
    readonly required: boolean;
    readonly value: string;
  }
  interface CheckField {
    readonly type: 'check';
    readonly label: string;
    readonly flag: string;
  }
  interface ChoiceField {
    readonly type: 'choice';
    readonly label: string;
    readonly options: readonly (readonly [name: string, value: string | null])[];
  }
  type Field = TextField | CheckField | ChoiceField;
  type FieldInput = string | boolean | number;
  type FieldValue = string | null;
  type ArgPart = string | null | undefined;
  interface Action {
    label: string;
    build: ((values: FieldValue[]) => readonly (ArgPart | readonly ArgPart[])[]) | null;
    fields: Field[];
    refresh: JobRefresh;
    preview?: string | null;
    submit?: (values: FieldValue[]) => unknown;
    effect?: () => unknown;
    show?: boolean;
    cwd?: string | null;
    kind?: string;
    key?: string | null;
    tagName?: string;
    onDone?: ((job: Job) => void) | null;
    autoYes?: RegExp | null;
    inputEnd?: InputEnd | null;
    warn?: string | null;
    confirm?: string | null;
    note?: string | null;
    danger?: boolean;
    runLabel?: string;
  }
  interface FormModal {
    env: Env;
    a: Action;
    values: FieldInput[];
  }
}

export interface JobRequest {
  readonly args: readonly string[];
  readonly cwd?: string | null;
  readonly kind?: string;
  readonly key?: string | null;
  readonly tagName?: string;
  readonly refresh?: JobRefresh;
  readonly onDone?: ((job: Job) => void) | null;
  readonly autoYes?: RegExp | null;
  readonly inputEnd?: InputEnd | null;
  readonly program?: 'vtex' | 'git';
  readonly quiet?: boolean;
}
export type JobRunner = (env: Env, request: JobRequest) => unknown;
export let startJob: JobRunner = () => {
  throw new Error('No job runner is registered');
};
export function setJobRunner(fn: JobRunner): void {
  startJob = fn;
}
export const F = {
  text: (label: string, placeholder = '', required = true, value = ''): TextField => ({
    type: 'text',
    label,
    placeholder,
    required,
    value,
  }),
  check: (label: string, flag: string): CheckField => ({ type: 'check', label, flag }),
  choice: (label: string, options: ChoiceField['options']): ChoiceField => ({ type: 'choice', label, options }),
};
export const act = (label: string, build: Action['build'], o: Partial<Action> = {}): Action => ({
  label,
  build,
  fields: [],
  refresh: {},
  ...o,
});
export const ALL: JobRefresh = { ws: true, apps: true },
  APPS: JobRefresh = { apps: true },
  WS: JobRefresh = { ws: true };
export const PROMPT_NOTE = 'The CLI asks for confirmation: answer with Yes / No in the Output panel.';
const optionValue = (f: ChoiceField, index: FieldInput | undefined): FieldValue => {
  const option = f.options[Number(index || 0)];
  return option ? option[1] : null;
};
const fieldValues = (a: Action, raw: readonly (FieldInput | undefined)[]): FieldValue[] =>
  a.fields.map((f, i) =>
    f.type === 'text'
      ? String(raw[i] || '').trim()
      : f.type === 'check'
        ? raw[i]
          ? f.flag
          : null
        : optionValue(f, raw[i]),
  );
export const initialValues = (a: Action): FieldInput[] =>
  a.fields.map((f) => (f.type === 'text' ? f.value || '' : f.type === 'check' ? false : 0));
const buildArgs = (a: Action, values: FieldValue[]): string[] =>
  a.build
    ? a
        .build(values)
        .flat()
        .filter((x: ArgPart): x is string => x != null && x !== '')
    : [];
export function previewOf(a: Action): string {
  if (a.preview != null) return a.preview;
  if (!a.build) return '';
  const values = a.fields.map((f) =>
    f.type === 'text'
      ? f.value || (f.required ? '{' + f.label.toLowerCase() + '}' : '')
      : f.type === 'check'
        ? null
        : optionValue(f, 0),
  );
  return 'vtex ' + buildArgs(a, values).join(' ');
}
function execAction(env: Env, a: Action, values: FieldValue[]): unknown {
  if (a.submit) return a.submit(values);
  if (a.effect) return a.effect();
  const args = buildArgs(a, values);
  if (a.show && stacked() && (S.config.dock !== 'output' || document.body.dataset.drawer === 'closed'))
    setDock('output', false);
  return startJob(env, {
    args,
    cwd: a.cwd,
    kind: a.kind,
    key: a.key,
    tagName: a.tagName,
    refresh: a.refresh,
    onDone: a.onDone,
    autoYes: a.autoYes,
    inputEnd: a.inputEnd,
  });
}
export function runAction(env: Env, a: Action): unknown {
  if (a.effect) return a.effect();
  if (a.fields.length || a.warn || a.confirm) return openModal({ type: 'form', env, a, values: initialValues(a) });
  return execAction(env, a, []);
}
export const actionLine = (env: Env, a: Action): HTMLButtonElement =>
  el(
    'button',
    { class: 'line', onclick: () => runAction(env, a) },
    el('span', { class: 'lab' + (a.danger ? ' red' : '') }, a.label),
    el('code', { class: 'cmd' }, previewOf(a)),
  );
export function formModal(m: FormModal): HTMLDivElement {
  const a = m.a,
    danger = !!a.warn;
  const shown = a.build ? document.createTextNode('') : null,
    preview = shown ? previewBox(shown) : null;
  const run = el(
    'button',
    {
      class: 'btn ' + (danger ? 'danger' : 'primary'),
      style: 'height:36px',
      'data-autofocus': danger ? null : a.fields.some((f) => f.type === 'text') ? null : '1',
      onclick: () => submit(),
    },
    a.runLabel || (danger ? 'Yes, run it' : a.confirm ? 'Confirm' : 'Run'),
  );
  const valid = () => a.fields.every((f, i) => f.type !== 'text' || !f.required || String(m.values[i] || '').trim());
  const sync = () => {
    if (shown) shown.textContent = 'vtex ' + buildArgs(a, fieldValues(a, m.values)).join(' ');
    run.disabled = !valid();
  };
  const submit = () => {
    if (!valid()) return;
    const values = fieldValues(a, m.values);
    closeModal();
    Promise.resolve(execAction(m.env, a, values)).catch((e: unknown) => toast(messageOf(e), true));
  };
  const fields = a.fields.map((f, i) => {
    if (f.type === 'text')
      return textField({
        fid: 'form:' + i,
        label: f.label,
        optional: !f.required,
        value: String(m.values[i] ?? ''),
        placeholder: f.placeholder,
        inputClass: 't',
        attrs: { spellcheck: 'false', autocapitalize: 'off' },
        oninput: (value) => {
          m.values[i] = value;
          sync();
        },
        onkeydown: (ev) => {
          if (ev.key === 'Enter') submit();
        },
      });
    if (f.type === 'check')
      return el(
        'label',
        { class: 'check' },
        el('input', {
          type: 'checkbox',
          checked: !!m.values[i],
          onchange: (ev: Event) => {
            if (ev.target instanceof HTMLInputElement) m.values[i] = ev.target.checked;
            sync();
          },
        }),
        el('span', { class: 'grow' }, f.label),
        el('code', { class: 'tiny soft' }, f.flag),
      );
    return el(
      'div',
      {
        class: 'f',
        style: 'display:flex;flex-direction:column;gap:6px;margin-top:14px',
        role: 'radiogroup',
        'aria-label': f.label,
      },
      el('span', { class: 'white b' }, f.label),
      el(
        'div',
        { class: 'row', style: 'flex-wrap:wrap' },
        f.options.map(([name], n) =>
          el(
            'button',
            {
              class: 'chipbtn' + (m.values[i] === n ? ' on' : ''),
              role: 'radio',
              'aria-checked': m.values[i] === n ? 'true' : 'false',
              onclick: () => {
                m.values[i] = n;
                renderModal();
              },
            },
            name,
          ),
        ),
      ),
    );
  });
  const dlg = el(
    'div',
    { class: 'dialog' + (danger ? ' danger' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': a.label },
    el('h2', {}, a.label.replace(/…$/, '')),
    a.warn ? el('p', { class: 'warnp' }, a.warn) : null,
    a.confirm ? el('p', { class: 'soft', style: 'line-height:19px' }, a.confirm) : null,
    a.note ? el('p', { class: 'small amber', style: 'margin-top:6px' }, a.note) : null,
    fields,
    preview,
    a.cwd
      ? el('p', { class: 'tiny mute', style: 'margin-top:8px' }, 'Runs in ', el('code', {}, tildify(a.cwd, S.home)))
      : null,
    el(
      'div',
      { class: 'dfoot' },
      el(
        'button',
        { class: 'btn solid', style: 'height:36px', 'data-autofocus': danger ? '1' : null, onclick: closeModal },
        'Cancel',
      ),
      run,
    ),
  );
  sync();
  return dlg;
}
