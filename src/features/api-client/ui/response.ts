import { schedule } from '../../../app/scheduler.js';
import type { ApiResTab, ApiState, Env } from '../../../app/state.js';
import { highlight, langOf } from '../../../shared/highlight.js';
import { copyText } from '../../../ui/clipboard.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { ic } from '../../../ui/icons.js';
import { API_COLOR_LIMIT, API_DOM_LIMIT, apiCurl } from '../request.js';
import { apiSize, apiTone } from './format.js';

export function apiResponse(env: Env, a: ApiState): HTMLDivElement {
  const res = a.res;
  if (a.sending)
    return el(
      'div',
      { class: 'apires idle' },
      el('p', { class: 'row mute' }, el('span', { class: 'spin' }), 'Waiting for the answer…'),
    );
  if (!res)
    return el('div', { class: 'apires idle' }, el('p', { class: 'mute' }, 'Press Send and the answer shows up here.'));
  const tone = apiTone(res.status),
    headers = Object.entries(res.headers);
  const head = el(
    'div',
    { class: 'apireshead' },
    el(
      'span',
      { class: 'apistatus ' + tone },
      res.status ? res.status + (res.statusText ? ' ' + res.statusText : '') : 'Failed',
    ),
    el('span', { class: 'apimeta tiny mute' }, res.ms + ' ms', ' · ', apiSize(res.size)),
    el(
      'div',
      { class: 'seg', role: 'group', 'aria-label': 'Parts of the answer' },
      (
        [
          ['body', 'Body'],
          ['headers', 'Headers ' + headers.length],
        ] satisfies readonly (readonly [ApiResTab, string])[]
      ).map(([id, label]) =>
        el(
          'button',
          {
            class: a.resTab === id ? 'on' : '',
            'aria-pressed': a.resTab === id ? 'true' : 'false',
            onclick: () => {
              a.resTab = id;
              schedule();
            },
          },
          label,
        ),
      ),
    ),
    el('span', { class: 'grow' }),
    el(
      'button',
      { class: 'btn sm', disabled: !res.text, onclick: () => copyText(res.text, 'Body copied') },
      ic('copy', 12),
      'Copy body',
    ),
    el(
      'button',
      {
        class: 'btn sm',
        onclick: () => copyText(apiCurl(res.sent), 'cURL copied, with $VTEX_TOKEN in place of your token'),
      },
      ic('copy', 12),
      'Copy as cURL',
    ),
  );
  let out: Child;
  if (a.resTab === 'headers') {
    out = el(
      'div',
      { class: 'apiout', 'data-scroll': 'api-res-headers' },
      headers.length
        ? headers.map(([k, v]) => el('div', { class: 'apihrow' }, el('span', { class: 'mute' }, k), el('span', {}, v)))
        : el('span', { class: 'mute' }, 'No headers came back.'),
    );
  } else {
    const cut = res.text.length > API_DOM_LIMIT,
      shown = cut ? res.text.slice(0, API_DOM_LIMIT) : res.text;
    const pre = el('pre', { class: 'apiout', 'data-scroll': 'api-res-body' });
    if (!shown) pre.append(el('span', { class: 'mute' }, res.error ? '' : 'The answer has no body.'));
    else if (res.json && shown.length <= API_COLOR_LIMIT) {
      res.html ||= highlight(shown, langOf('answer.json'));
      pre.innerHTML = res.html;
    } else pre.textContent = shown;
    out = [
      res.error
        ? el('div', { class: 'hint red apierr', role: 'alert' }, 'The request could not be made: ' + res.error)
        : null,
      cut
        ? el(
            'div',
            { class: 'hint apierr' },
            'Showing the first ' +
              apiSize(API_DOM_LIMIT) +
              ' of ' +
              apiSize(res.text.length) +
              '. Copy body still copies all of it.',
          )
        : null,
      pre,
    ];
  }
  return el('div', { class: 'apires' }, head, out);
}
