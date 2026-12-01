import { beforeEach, describe, expect, it } from 'vitest';
import { S } from '../state.js';
import { fakeEnv, resetState } from './fake-state.js';
import { required, requiredEnv } from './required.js';

beforeEach(() => {
  resetState([fakeEnv('main'), fakeEnv('store')]);
  document.body.innerHTML = '<div id="app"></div>';
});

describe('required', () => {
  it('returns the element the shell needs', () => {
    expect(required('#app').id).toBe('app');
  });
  it('names the element the page is missing', () => {
    expect(() => required('#over')).toThrow('The page has no #over');
  });
});

describe('requiredEnv', () => {
  it('returns the selected environment, or the first one', () => {
    S.config.selected = 'store';
    expect(requiredEnv().id).toBe('store');
    S.config.selected = 'gone';
    expect(requiredEnv().id).toBe('main');
  });
  it('fails when there is no environment at all', () => {
    S.config.envs = [];
    expect(() => requiredEnv()).toThrow('No environment is selected');
  });
});
