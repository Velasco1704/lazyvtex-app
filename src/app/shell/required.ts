import { $ } from '../../ui/dom.js';
import type { Env } from '../state.js';
import { curEnv } from '../state.js';

export function required(sel: string): HTMLElement {
  const node = $(sel);
  if (!node) throw new Error('The page has no ' + sel);
  return node;
}
export function requiredEnv(): Env {
  const env = curEnv();
  if (!env) throw new Error('No environment is selected');
  return env;
}
