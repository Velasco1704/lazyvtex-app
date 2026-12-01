import { loggedIn } from '../../../app/selectors.js';
import type { Env } from '../../../app/state.js';
import { rt } from '../../../app/state.js';
import { canHttp } from '../../../platform/http.js';
import { el } from '../../../ui/dom.js';
import { emptyBox } from '../../../ui/widgets.js';
import { apiLib, apiLoadIndex } from '../library.js';
import { apiBlank, apiState } from '../request.js';
import { apiBuilder } from './builder.js';
import { apiResponse } from './response.js';
import { apiSide } from './side.js';

export function paneApi(env: Env): HTMLDivElement[] {
  if (!canHttp())
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'The API client is not available here'),
        el('p', {}, 'Requests are made with curl by the desktop app, on macOS or Linux.'),
      ),
    ];
  if (!loggedIn(env))
    return [
      emptyBox(
        el('p', { class: 'white b' }, 'Log in to use the API client'),
        el(
          'p',
          {},
          'Requests to VTEX are made with the login of this environment, and it is not logged in to any account.',
        ),
      ),
    ];
  const a = apiState(env),
    account = rt(env).session.account;
  if (a.account !== account) {
    a.account = account;
    a.req = apiBlank(env);
    a.res = null;
    a.notice = null;
  }
  if (apiLib.state === 'idle') apiLoadIndex(false);
  return [
    el(
      'div',
      { class: 'apic' },
      apiSide(env, a),
      el('div', { class: 'apimain' }, apiBuilder(env, a), apiResponse(env, a)),
    ),
  ];
}
