import { schedule } from '../../../app/scheduler.js';
import type { ApiParamIn, ApiRow, ApiState, Env } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { parseJson } from '../../../shared/json.js';
import type { Child } from '../../../ui/dom.js';
import { el, fill } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { apiMd } from '../../../ui/markdown.js';
import { toast } from '../../../ui/toast.js';
import { API_METHODS, apiBuild, apiRow, apiSend, apiSyncPath } from '../request.js';
import type { ApiTabSpec } from '../types.js';
import { apiBadge } from './format.js';
import { openLink } from './open-link.js';

export function apiBuilder(env: Env, a: ApiState): HTMLDivElement {
  const q = a.req,
    s = rt(env).session;
  const preview = el('code', { class: 'ell' }),
    auto = el('div', { class: 'apiauto' }),
    bodyNote = el('span', { class: 'tiny' });
  const sync = () => {
    const b = apiBuild(env, a);
    preview.textContent = b.url;
    preview.title = b.url;
    let host = '';
    try {
      host = new URL(b.url).hostname;
    } catch {
      host = '';
    }
    fill(
      auto,
      ic('lock', 12),
      b.vtex
        ? [
            el('code', {}, 'VtexIdclientAutCookie:'),
            el('span', { class: 'mute' }, "(this environment's login)"),
            el('span', { class: 'tiny mute grow' }, 'added on its own for ' + (s.account || 'this account')),
          ]
        : el(
            'span',
            { class: 'amber' },
            'Your VTEX login is not sent to ' + (host || 'this address') + ', only to VTEX hosts over https.',
          ),
    );
    const text = q.body.trim(),
      parsed = text ? parseJson(text) : null;
    bodyNote.textContent = !text || !parsed ? 'No body' : parsed.ok ? 'Valid JSON' : 'Not valid JSON: ' + parsed.error;
    bodyNote.className = 'tiny ' + (!text || !parsed ? 'mute' : parsed.ok ? 'green' : 'amber');
  };
  const edited = (redraw: boolean): void => {
    const was = a.notice;
    a.notice = null;
    if (redraw || was) schedule();
    else sync();
  };
  const enter = (ev: KeyboardEvent): void => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      apiSend(env);
    }
  };
  const select = el(
    'select',
    {
      class: 'apimeth m-' + q.method.toLowerCase(),
      'aria-label': 'Method',
      'data-fid': 'api-method',
      onchange: (ev: Event) => {
        if (ev.target instanceof HTMLSelectElement) q.method = ev.target.value;
        edited(true);
      },
    },
    API_METHODS.map((m) => el('option', { value: m }, m)),
  );
  select.value = q.method;
  const address = el('input', {
    class: 'mono',
    type: 'text',
    value: q.url,
    placeholder: 'https://account.vtexcommercestable.com.br/api/…',
    spellcheck: 'false',
    autocapitalize: 'off',
    autocomplete: 'off',
    'aria-label': 'URL',
    'data-fid': 'api-url',
    oninput: (ev: Event) => {
      if (ev.target instanceof HTMLInputElement) q.url = ev.target.value;
      edited(apiSyncPath(a));
    },
    onkeydown: enter,
  });
  const bar = el(
    'div',
    { class: 'apiurl' },
    el('div', { class: 'field grow' }, select, address),
    el(
      'button',
      { class: 'btn primary', disabled: a.sending, onclick: () => apiSend(env) },
      a.sending ? el('span', { class: 'spin' }) : ic('send', 13),
      a.sending ? 'Sending…' : 'Send',
    ),
  );
  const rowView = (r: ApiRow): HTMLDivElement =>
    el(
      'div',
      {
        class: 'apirow' + (r.on ? '' : ' off'),
        'data-kind': r.kind,
        'data-name': r.name,
        title: r.description || null,
      },
      r.kind === 'path'
        ? el('span', {})
        : el('input', {
            type: 'checkbox',
            checked: r.on,
            'aria-label': 'Send ' + (r.name || 'this row'),
            onchange: (ev: Event) => {
              if (ev.target instanceof HTMLInputElement) r.on = ev.target.checked;
              edited(true);
            },
          }),
      el('input', {
        class: 'k mono',
        type: 'text',
        value: r.name,
        readonly: r.kind === 'path',
        placeholder: 'name',
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
        'aria-label': 'Name',
        'data-fid': 'api-r' + r.id + 'k',
        oninput: (ev: Event) => {
          if (ev.target instanceof HTMLInputElement) r.name = ev.target.value;
          edited(false);
        },
        onkeydown: enter,
      }),
      el('input', {
        class: 'v mono',
        type: 'text',
        value: r.value,
        placeholder: r.required ? 'needed' : 'value',
        spellcheck: 'false',
        autocapitalize: 'off',
        autocomplete: 'off',
        'aria-label': 'Value of ' + (r.name || 'this row'),
        'data-fid': 'api-r' + r.id + 'v',
        oninput: (ev: Event) => {
          if (ev.target instanceof HTMLInputElement) r.value = ev.target.value;
          const turnOn = !r.on && r.value !== '';
          if (turnOn) r.on = true;
          edited(turnOn);
        },
        onkeydown: enter,
      }),
      r.required ? el('span', { class: 'req', title: 'Required', 'aria-label': 'Required' }, '*') : el('span', {}),
      r.kind === 'path'
        ? el('span', {})
        : el(
            'button',
            {
              class: 'iconbtn xs',
              'aria-label': 'Remove ' + (r.name || 'this row'),
              onclick: () => {
                q.rows = q.rows.filter((x) => x !== r);
                edited(true);
              },
            },
            ic('close', 12),
          ),
    );
  const add = (kind: ApiParamIn, label: string): HTMLButtonElement =>
    el(
      'button',
      {
        class: 'btn sm apiadd',
        onclick: () => {
          q.rows.push(apiRow(a, kind, '', ''));
          edited(true);
        },
      },
      ic('plus', 12),
      label,
    );
  const of = (kind: ApiParamIn): ApiRow[] => q.rows.filter((r) => r.kind === kind),
    count = (kinds: readonly ApiParamIn[]): number | string => {
      const rows = q.rows.filter((r) => kinds.includes(r.kind));
      return rows.length ? rows.filter((r) => r.on && r.name.trim()).length : '';
    };
  const cap = (text: string): HTMLDivElement => el('div', { class: 'apicap' }, text);
  const specs: readonly (ApiTabSpec | null)[] = [
    ['query', 'Query', count(['path', 'query'])],
    ['headers', 'Headers', count(['header'])],
    ['body', 'Body', q.body.trim() ? '●' : ''],
    q.docs ? ['docs', 'Docs', ''] : null,
  ];
  const tabs = specs.filter((t): t is ApiTabSpec => !!t);
  const tab = tabs.some((t) => t[0] === a.tab) ? a.tab : 'query';
  let content: Child = null;
  if (tab === 'query') {
    content = [
      of('path').length ? [cap('Path variables'), of('path').map(rowView)] : null,
      cap('Query parameters'),
      of('query').map(rowView),
      add('query', 'Add parameter'),
    ];
  } else if (tab === 'headers') {
    content = [auto, of('header').map(rowView), add('header', 'Add header')];
  } else if (tab === 'body') {
    const noBody = q.method === 'GET' || q.method === 'HEAD';
    content = [
      el(
        'div',
        { class: 'row apibodybar' },
        bodyNote,
        el('span', { class: 'grow' }),
        noBody ? el('span', { class: 'tiny amber' }, 'A ' + q.method + ' request is sent without a body.') : null,
        el(
          'button',
          {
            class: 'btn sm',
            onclick: () => {
              const p = parseJson(q.body);
              if (p.ok) {
                q.body = JSON.stringify(p.value, null, 2);
                schedule();
              } else toast('The body is not valid JSON, so it cannot be formatted', true);
            },
          },
          'Format JSON',
        ),
      ),
      el(
        'textarea',
        {
          class: 'apibody',
          spellcheck: 'false',
          autocapitalize: 'off',
          placeholder: '{ }',
          'aria-label': 'Body',
          'data-fid': 'api-body',
          oninput: (ev: Event) => {
            if (ev.target instanceof HTMLTextAreaElement) q.body = ev.target.value;
            edited(false);
          },
        },
        q.body,
      ),
    ];
  } else if (q.docs) {
    content = el(
      'div',
      { class: 'apidocs' },
      el(
        'p',
        { class: 'white b' },
        q.docs.summary,
        q.docs.deprecated ? [' ', el('span', { class: 'tag prod' }, 'deprecated')] : null,
      ),
      el('p', {}, el('code', {}, q.docs.line)),
      q.docs.description ? el('div', { class: 'apimd' }, apiMd(q.docs.description, openLink)) : null,
      q.docs.params.length ? el('h4', { class: 'apiparh' }, 'Parameters') : null,
      q.docs.params.map((p) =>
        el(
          'div',
          { class: 'apipar' },
          el(
            'div',
            { class: 'row', style: 'gap:8px' },
            el('code', { class: 'white' }, p.name),
            el('span', { class: 'tag' }, p.where),
          ),
          el('div', { class: 'apimd' }, apiMd(p.description, openLink)),
        ),
      ),
    );
  }
  sync();
  if (a.focusUrl) {
    a.focusUrl = false;
    queueMicrotask(() => {
      address.focus();
      address.setSelectionRange(address.value.length, address.value.length);
    });
  }
  return el(
    'div',
    { class: 'apireq' },
    el(
      'div',
      { class: 'apititle' },
      apiBadge(q.method),
      el('span', { class: 'white b ell' }, q.title),
      el('span', { class: 'tiny mute ell grow' }, q.source ? q.source.title : 'not tied to an API document'),
      q.docs && q.docs.deprecated ? el('span', { class: 'tag prod' }, 'deprecated') : null,
    ),
    bar,
    el('div', { class: 'apiprev' }, el('span', { class: 'tiny mute' }, 'Sends to'), preview),
    a.notice ? el('div', { class: 'hint red apinotice', role: 'alert' }, a.notice) : null,
    el(
      'div',
      { class: 'apitabs' },
      el(
        'div',
        { class: 'seg', role: 'group', 'aria-label': 'Parts of the request' },
        tabs.map(([id, label, n]) =>
          el(
            'button',
            {
              class: tab === id ? 'on' : '',
              'aria-pressed': tab === id ? 'true' : 'false',
              onclick: () => {
                a.tab = id;
                schedule();
              },
            },
            label,
            n !== '' ? el('span', { class: 'n' }, ' ' + n) : null,
          ),
        ),
      ),
    ),
    el('div', { class: 'apitab' + (tab === 'body' ? ' apifill' : ''), 'data-scroll': 'api-tab-' + tab }, content),
  );
}
