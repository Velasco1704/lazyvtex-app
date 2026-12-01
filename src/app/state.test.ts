import { beforeEach, describe, expect, it } from 'vitest';
import { bindHost, runtimeOf } from '../platform/host.js';
import type { Env } from './state.js';
import { S, curEnv, rt, tx } from './state.js';

const env = (id: string): Env => ({ id, name: id, color: '#c7eeff', home: null, folder: null });

beforeEach(() => {
  S.config.envs = [];
  S.config.selected = null;
  S.rt = {};
});

describe('rt', () => {
  it('creates the runtime of an environment once and then reuses it', () => {
    const a = env('a');
    const first = rt(a);
    expect(first.session).toEqual({});
    expect(first.jobs).toEqual([]);
    expect(first.workspaces).toBe(null);
    expect(first.relType).toBe('patch');
    first.stale = true;
    expect(rt({ id: 'a' })).toBe(first);
    expect(rt(env('b'))).not.toBe(first);
    expect(Object.keys(S.rt)).toEqual(['a', 'b']);
  });
  it('is the runtime the platform host reads once bound', () => {
    bindHost(S, rt);
    const a = env('a');
    rt(a).session = { account: 'acme', token: 'fake.token.value' };
    expect(runtimeOf(a).session.account).toBe('acme');
  });
});
describe('tx', () => {
  it('creates the terminal runtime inside rt once and then reuses it', () => {
    const a = env('a');
    const x = tx(a);
    expect(x).toEqual({ sessions: [], active: null, images: [], showImages: false, selImage: null });
    expect(rt(a).tx).toBe(x);
    expect(tx(a)).toBe(x);
  });
});
describe('curEnv', () => {
  it('returns the selected environment, else the first, else null', () => {
    expect(curEnv()).toBe(null);
    const a = env('a'),
      b = env('b');
    S.config.envs = [a, b];
    expect(curEnv()).toBe(a);
    S.config.selected = 'b';
    expect(curEnv()).toBe(b);
    S.config.selected = 'gone';
    expect(curEnv()).toBe(a);
  });
});
