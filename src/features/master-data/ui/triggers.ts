import { schedule } from '../../../app/scheduler.js';
import type { Env, MdEntityState, TriggerForm } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { emptyBox } from '../../../ui/widgets.js';
import { clone, must } from '../domain/json.js';
import { METHODS, UNITS, blankTrigger, triggerForm, triggerSummary } from '../domain/triggers.js';
import { mdSchema } from '../state.js';
import { mdApplyTrigger, mdDraft, mdSaveTriggers, mdTriggerMode } from '../triggers.js';
import type { MdOption } from './controls.js';
import { mdArea, mdCheck, mdInput, mdLabel, mdSelect } from './controls.js';

export function mdTriggersView(env: Env, acr: string, es: MdEntityState): HTMLDivElement {
  const sc = mdSchema(es);
  if (!sc) return emptyBox('Triggers live inside a schema. Create a schema first, in Schemas.');
  const d = must(mdDraft(es)),
    tr = es.trig;
  const edit = (i: number): void => {
    const base = i < 0 ? blankTrigger(d.list.map((x) => x && x.name)) : (clone(d.list[i]) ?? {});
    es.trig = { i, base, form: triggerForm(base), raw: false, rawText: '', errors: [] };
    schedule();
  };
  const top = el(
    'div',
    { class: 'row', style: 'gap:8px' },
    el(
      'span',
      { class: 'small mute grow' },
      'Triggers of the schema ',
      el('code', {}, sc.name),
      '. They run after a document of ' + acr + ' is created or updated and its condition matches.',
    ),
    el('button', { class: 'btn', disabled: !!tr, onclick: () => edit(-1) }, ic('plus', 13), 'New trigger'),
  );
  const cards = d.list.length
    ? el(
        'div',
        { class: 'box' },
        d.list.map((t, i) =>
          el(
            'div',
            { class: 'wrow mdtrow' + (tr && tr.i === i ? ' on' : '') },
            el(
              'label',
              { class: 'mdswitch', title: t?.active ? 'Active. Click to turn it off' : 'Off. Click to turn it on' },
              el('input', {
                type: 'checkbox',
                checked: !!t?.active,
                'aria-label': 'Trigger ' + t?.name + ' active',
                onchange: (ev: Event) => {
                  if (t == null) return schedule();
                  if (ev.target instanceof HTMLInputElement) t.active = ev.target.checked;
                  d.dirty = true;
                  schedule();
                },
              }),
              el('span', { class: 'tiny ' + (t?.active ? 'green' : 'mute') }, t?.active ? 'on' : 'off'),
            ),
            el(
              'div',
              { class: 'col grow', style: 'gap:2px;min-width:0' },
              el(
                'span',
                { class: 'row', style: 'gap:8px;min-width:0' },
                el('code', { class: 'white ell' }, t?.name || '(no name)'),
                el('span', { class: 'tag' }, (t?.action && t.action.type) || 'none'),
              ),
              el(
                'span',
                { class: 'tiny mute ell' },
                (t?.condition ? 'when ' + t.condition : 'on every change') + ' → ' + triggerSummary(t),
              ),
            ),
            el('button', { class: 'btn sm', disabled: !!tr, onclick: () => edit(i) }, ic('pen', 12), 'Edit'),
            el(
              'button',
              {
                class: 'btn sm danger',
                disabled: !!tr,
                'aria-label': 'Remove the trigger ' + t?.name,
                onclick: () => {
                  d.list.splice(i, 1);
                  d.dirty = true;
                  schedule();
                },
              },
              ic('trash', 12),
              'Remove',
            ),
          ),
        ),
      )
    : tr
      ? null
      : emptyBox(
          'This schema has no triggers. A trigger can call a URL, send an email or save another document when a document changes.',
        );
  const save = d.dirty
    ? el(
        'div',
        { class: 'hint row mddirty', role: 'status' },
        el(
          'span',
          { class: 'grow' },
          'You changed the triggers of ',
          el('code', {}, sc.name),
          '. Nothing is sent to VTEX until you save.',
        ),
        el(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              es.draft = null;
              es.trig = null;
              schedule();
            },
          },
          'Discard',
        ),
        el(
          'button',
          { class: 'btn sm primary', disabled: !!tr, onclick: () => mdSaveTriggers(env, acr) },
          'Save triggers…',
        ),
      )
    : null;
  return el('div', { class: 'col', style: 'gap:12px' }, top, save, cards, tr ? mdTriggerEditor(es) : null);
}
function mdTriggerEditor(es: MdEntityState): HTMLDivElement {
  const tr = must(es.trig),
    f = tr.form,
    set =
      <K extends keyof TriggerForm>(k: K) =>
      (v: TriggerForm[K]): void => {
        f[k] = v;
      };
  const units = UNITS.map((u): MdOption => [u, u.replace('add', '').toLowerCase()]);
  const action =
    f.type === 'http'
      ? [
          el(
            'div',
            { class: 'mdgrid' },
            mdLabel('Method', mdSelect('mdtmethod', f.method, METHODS, set('method'), 'Method')),
            mdLabel(
              'Address',
              mdInput('mdturi', f.uri, set('uri'), { mono: true, placeholder: 'https://example.com/hook' }),
            ),
          ),
          mdLabel('Headers (JSON)', mdArea('mdtheaders', f.headers, set('headers'), 3, 'Headers as JSON')),
          mdLabel(
            'Body (JSON)',
            mdArea('mdtbody', f.body, set('body'), 5, 'Body as JSON'),
            'Use {!field} to insert a value of the document, for example {!id}.',
          ),
        ]
      : f.type === 'save'
        ? [
            mdLabel(
              'Entity',
              mdInput('mdtentity', f.dataEntity, set('dataEntity'), {
                mono: true,
                placeholder: 'acronym of the entity that receives the document',
              }),
            ),
            mdLabel(
              'Document (JSON)',
              mdArea('mdtjson', f.json, set('json'), 6, 'Document as JSON'),
              'Use {!field} to copy a value of the document that fired the trigger.',
            ),
          ]
        : [
            f.type === 't-email'
              ? mdLabel(
                  'Template',
                  mdInput('mdttemplate', f.template, set('template'), {
                    mono: true,
                    placeholder: 'name of the template in Message Center',
                  }),
                )
              : null,
            el(
              'div',
              { class: 'mdgrid' },
              mdLabel(
                'Provider',
                mdInput('mdtprovider', f.provider, set('provider'), { mono: true, placeholder: 'default' }),
              ),
              mdLabel('Subject', mdInput('mdtsubject', f.subject, set('subject'), { placeholder: 'New review' })),
            ),
            el(
              'div',
              { class: 'mdgrid' },
              mdLabel('To', mdInput('mdtto', f.to, set('to'), { placeholder: 'one@store.com, two@store.com' })),
              mdLabel('Bcc', mdInput('mdtbcc', f.bcc, set('bcc'))),
              mdLabel('Reply to', mdInput('mdtreply', f.replyTo, set('replyTo'))),
            ),
            f.type === 'email'
              ? mdLabel(
                  'Message',
                  mdArea('mdtbody', f.body, set('body'), 5, 'Message'),
                  'Use {!field} to insert a value of the document.',
                )
              : mdLabel(
                  'Template data (JSON)',
                  mdArea('mdtbody', f.body, set('body'), 5, 'Template data as JSON'),
                  'Each key becomes a variable of the template.',
                ),
          ];
  const form = [
    el(
      'div',
      { class: 'mdgrid' },
      mdLabel(
        'Name',
        mdInput('mdtname', f.name, set('name'), { mono: true, placeholder: 'notify-moderator' }),
        'Letters, numbers, "-" and "_"',
      ),
      el('div', { class: 'mdf' }, el('span', { class: 'mdl' }, 'State'), mdCheck('Active', f.active, set('active'))),
    ),
    mdLabel(
      'Condition',
      mdInput('mdtcond', f.condition, set('condition'), { mono: true, placeholder: 'approved=false' }),
      'Same syntax as a search filter, without _where. Empty runs it on every change.',
    ),
    el(
      'div',
      { class: 'mdf' },
      el('span', { class: 'mdl' }, 'Action'),
      el(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'Action type' },
        (
          [
            ['http', 'Call a URL'],
            ['email', 'Send an email'],
            ['t-email', 'Send a template'],
            ['save', 'Save a document'],
          ] as const
        ).map(([id, label]) =>
          el(
            'button',
            {
              class: f.type === id ? 'on' : '',
              'aria-pressed': f.type === id ? 'true' : 'false',
              onclick: () => {
                f.type = id;
                schedule();
              },
            },
            label,
          ),
        ),
      ),
    ),
    action,
    el(
      'div',
      { class: 'mdgrid' },
      el(
        'div',
        { class: 'mdf' },
        el('span', { class: 'mdl' }, 'Retries'),
        mdCheck('Retry when it fails', f.retry, set('retry')),
        f.retry
          ? el(
              'div',
              { class: 'row', style: 'gap:6px' },
              mdInput('mdtretryn', f.retryTimes, set('retryTimes'), { label: 'How many retries' }),
              el('span', { class: 'tiny mute nowrap' }, 'times, every'),
              mdInput('mdtretryd', f.retryAmount, set('retryAmount'), { label: 'Wait between retries' }),
              mdSelect('mdtretryu', f.retryUnit, units, set('retryUnit'), 'Unit of the wait'),
            )
          : null,
      ),
      el(
        'div',
        { class: 'mdf' },
        el('span', { class: 'mdl' }, 'Schedule'),
        mdCheck('Run later instead of right away', f.runAt, set('runAt')),
        f.runAt
          ? el(
              'div',
              { class: 'row', style: 'gap:6px' },
              mdInput('mdtrund', f.runDate, set('runDate'), {
                mono: true,
                label: 'Start',
                placeholder: 'now or {!createdIn}',
              }),
              el('span', { class: 'tiny mute nowrap' }, 'plus'),
              mdInput('mdtruna', f.runAmount, set('runAmount'), { label: 'Offset' }),
              mdSelect('mdtrunu', f.runUnit, units, set('runUnit'), 'Unit of the offset'),
            )
          : null,
      ),
      mdLabel(
        'Weight (A/B)',
        mdInput('mdtweight', f.weight, set('weight'), { placeholder: 'empty, or 0 to 100' }),
        'Only counts when two or more triggers have a weight.',
      ),
    ),
  ];
  return el(
    'div',
    { class: 'mdcard' },
    el(
      'div',
      { class: 'row', style: 'gap:8px' },
      el('h3', { class: 'grow' }, tr.i < 0 ? 'New trigger' : 'Edit the trigger'),
      el(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'How to edit' },
        el(
          'button',
          {
            class: tr.raw ? '' : 'on',
            'aria-pressed': tr.raw ? 'false' : 'true',
            onclick: () => mdTriggerMode(es, false),
          },
          'Form',
        ),
        el(
          'button',
          {
            class: tr.raw ? 'on' : '',
            'aria-pressed': tr.raw ? 'true' : 'false',
            onclick: () => mdTriggerMode(es, true),
          },
          'JSON',
        ),
      ),
    ),
    tr.raw
      ? mdArea(
          'mdtraw',
          tr.rawText,
          (v) => {
            tr.rawText = v;
          },
          16,
          'Trigger as JSON',
        )
      : form,
    tr.errors.length
      ? el(
          'ul',
          { class: 'small red mderrs', role: 'alert' },
          tr.errors.map((e) => el('li', {}, e)),
        )
      : null,
    el(
      'div',
      { class: 'row', style: 'gap:8px;justify-content:flex-end' },
      el(
        'button',
        {
          class: 'btn',
          onclick: () => {
            es.trig = null;
            schedule();
          },
        },
        'Cancel',
      ),
      el('button', { class: 'btn primary', onclick: () => mdApplyTrigger(es) }, tr.i < 0 ? 'Add trigger' : 'Apply'),
    ),
  );
}
