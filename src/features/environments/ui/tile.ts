import type { Env } from '../../../app/state.js';
import { COLORS } from '../../../app/state.js';
import { el } from '../../../ui/dom.js';

export const tileColor = (env: Pick<Env, 'color'>): string =>
  !env.color || env.color === '#f17eb8' || env.color === '#ff5c93' ? (COLORS[0] ?? '') : env.color;
export const tile = (env: Pick<Env, 'name' | 'color'>, size = ''): HTMLSpanElement =>
  el(
    'span',
    { class: 'tile ' + size, style: { background: tileColor(env) }, 'aria-hidden': 'true' },
    (env.name[0] || '?').toUpperCase(),
  );
