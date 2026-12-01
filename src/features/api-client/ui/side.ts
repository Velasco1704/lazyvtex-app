import { schedule } from '../../../app/scheduler.js';
import type { ApiListedOperation, ApiState, ApiView, Env } from '../../../app/state.js';
import { ago } from '../../../shared/time.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { API_PINNED, apiLib, apiLoadIndex, apiLoadSpec, apiRefresh } from '../library.js';
import { apiNew, apiPathOf, apiPick, apiRestore } from '../request.js';
import { apiBadge, apiHit, apiSize, apiTerms, apiTone } from './format.js';

export function apiSide(env: Env, a: ApiState): HTMLDivElement {
  const terms = apiTerms(a.filter),
    cols = a.view === 'collections',
    busy = apiLib.state === 'loading';
  const head = el(
    'div',
    { class: 'apishead' },
    el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'Collections or history' },
      (
        [
          ['collections', 'Collections'],
          ['history', 'History' + (a.history.length ? ' ' + a.history.length : '')],
        ] satisfies readonly (readonly [ApiView, string])[]
      ).map(([id, label]) =>
        el(
          'button',
          {
            class: a.view === id ? 'on' : '',
            'aria-pressed': a.view === id ? 'true' : 'false',
            onclick: () => {
              a.view = id;
              schedule();
            },
          },
          label,
        ),
      ),
    ),
    el('span', { class: 'grow' }),
    cols
      ? el(
          'button',
          {
            class: 'iconbtn xs',
            disabled: busy,
            'aria-label': 'Download the list of APIs again',
            'data-tip': 'Download the list of APIs again',
            onclick: () => apiRefresh(),
          },
          busy ? el('span', { class: 'spin' }) : ic('refresh', 13),
        )
      : a.history.length
        ? el(
            'button',
            {
              class: 'iconbtn xs',
              'aria-label': 'Clear the history',
              'data-tip': 'Clear the history',
              onclick: () => {
                a.history = [];
                schedule();
              },
            },
            ic('trash', 13),
          )
        : null,
  );
  const fresh = el(
    'button',
    { class: 'btn sm block' + (a.req.source ? '' : ' solid'), onclick: () => apiNew(env) },
    ic('plus', 12),
    'New request',
  );
  const filter = el(
    'label',
    { class: 'field' },
    ic('search', 13),
    el('span', { class: 'sr' }, cols ? 'Filter APIs and requests' : 'Filter the history'),
    el('input', {
      type: 'search',
      placeholder: cols ? 'Filter APIs and requests…' : 'Filter the history…',
      value: a.filter,
      'data-fid': 'api-filter',
      spellcheck: 'false',
      oninput: (ev: Event) => {
        if (ev.target instanceof HTMLInputElement) a.filter = ev.target.value;
        schedule();
      },
    }),
  );
  return el(
    'div',
    { class: 'apiside' },
    head,
    fresh,
    filter,
    el(
      'div',
      { class: 'apilist', 'data-scroll': 'api-' + a.view },
      cols ? apiCollections(env, a, terms) : apiHistory(env, a, terms),
    ),
  );
}
function apiCollections(env: Env, a: ApiState, terms: readonly string[]): Child {
  if (!apiLib.index) {
    return apiLib.state === 'error'
      ? el(
          'div',
          { class: 'hint red' },
          'Could not get the list of VTEX APIs: ' + apiLib.error + ' ',
          el('button', { class: 'btn sm', style: 'margin-top:8px', onclick: () => apiLoadIndex(true) }, 'Try again'),
        )
      : el('p', { class: 'row mute apiwait' }, el('span', { class: 'spin' }), 'Getting the list of VTEX APIs…');
  }
  const out: HTMLElement[] = [],
    src = a.req.source;
  for (const c of apiLib.index) {
    const sp = apiLib.specs[c.name],
      ops = sp && sp.ops ? sp.ops : null,
      named = !terms.length || apiHit(c.title.toLowerCase(), terms),
      hits = terms.length && ops ? ops.filter((o) => apiHit(o.text, terms)) : [];
    if (!named && !hits.length) continue;
    const wanted = a.open[c.name] == null ? c.name === API_PINNED : a.open[c.name],
      open = hits.length ? true : wanted,
      shown = !open || !ops ? [] : hits.length ? hits : ops;
    out.push(
      el(
        'button',
        {
          class: 'apicoll',
          'aria-expanded': open ? 'true' : 'false',
          title: c.title + ' · ' + apiSize(c.size),
          onclick: () => {
            a.open[c.name] = !open;
            if (!open && (!sp || sp.state === 'error')) apiLoadSpec(c.name, false);
            schedule();
          },
        },
        ic(open ? 'chev' : 'right', 12),
        el('span', { class: 'grow ell' }, c.title),
        sp && sp.state === 'loading'
          ? el('span', { class: 'spin' })
          : ops
            ? el('span', { class: 'tiny mute' }, hits.length ? hits.length + '/' + ops.length : ops.length)
            : null,
      ),
    );
    if (open && sp && sp.state === 'error')
      out.push(
        el(
          'div',
          { class: 'hint red' },
          'Could not download ' + c.title + ': ' + sp.error + ' ',
          el(
            'button',
            { class: 'btn sm', style: 'margin-top:8px', onclick: () => apiLoadSpec(c.name, false) },
            'Try again',
          ),
        ),
      );
    if (open && sp && sp.state === 'loading' && !ops)
      out.push(el('p', { class: 'row mute apiwait' }, 'Downloading ' + apiSize(c.size) + '…'));
    const groups = new Map<string, ApiListedOperation[]>();
    for (const o of shown) {
      const group = groups.get(o.tag);
      if (group) group.push(o);
      else groups.set(o.tag, [o]);
    }
    for (const [tag, list] of groups) {
      out.push(el('div', { class: 'apitagname ell' }, tag));
      for (const o of list)
        out.push(
          el(
            'button',
            {
              class: 'apiop' + (src && src.name === c.name && src.id === o.id ? ' on' : ''),
              title: o.method + ' ' + o.path,
              onclick: () => apiPick(env, c, o),
            },
            apiBadge(o.method),
            el('span', { class: 'grow ell' + (o.deprecated ? ' dep' : '') }, o.summary),
          ),
        );
    }
    if (open && ops && !ops.length) out.push(el('p', { class: 'mute apiwait' }, 'This document lists no requests.'));
  }
  return out.length
    ? out
    : el(
        'p',
        { class: 'mute apiwait' },
        'Nothing matches “' + a.filter.trim() + '”. Requests are searched only in the APIs you have opened.',
      );
}
function apiHistory(env: Env, a: ApiState, terms: readonly string[]): Child {
  if (!a.history.length)
    return el(
      'p',
      { class: 'mute apiwait' },
      'Every request you send from this environment shows up here until you close the app.',
    );
  const list = a.history.filter((h) => apiHit((h.method + ' ' + h.url).toLowerCase(), terms));
  if (!list.length) return el('p', { class: 'mute apiwait' }, 'No request matches “' + a.filter.trim() + '”.');
  return list.map((h) =>
    el(
      'button',
      { class: 'apihist', title: h.method + ' ' + h.url, onclick: () => apiRestore(env, h) },
      apiBadge(h.method),
      el(
        'span',
        { class: 'grow col' },
        el('span', { class: 'ell mono tiny' }, apiPathOf(h.url)),
        el('span', { class: 'ell tiny mute' }, ago(h.at) + ' · ' + h.ms + ' ms' + (h.error ? ' · ' + h.error : '')),
      ),
      el('span', { class: 'st mono tiny ' + apiTone(h.status) }, h.status ? String(h.status) : 'failed'),
    ),
  );
}
