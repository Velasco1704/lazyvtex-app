import { beforeEach, describe, expect, it } from 'vitest';
import type { JobRequest } from '../../../app/actions.js';
import { setJobRunner } from '../../../app/actions.js';
import type { Env } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import { paneTools } from './pane.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const jobs: JobRequest[] = [];
const texts = (sel: string): (string | null)[] => [...document.querySelectorAll(sel)].map((n) => n.textContent);

beforeEach(() => {
  jobs.length = 0;
  S.rt = {};
  S.home = '/Users/fake';
  S.vtex = '/usr/local/bin/vtex';
  S.vtexError = null;
  setJobRunner((_env, request) => jobs.push(request));
  rt(env).session = { account: 'acme', workspace: 'dev' };
  document.body.replaceChildren(...paneTools(env));
});

describe('paneTools', () => {
  it('draws one card per group of tools', () => {
    expect(document.querySelectorAll('.grid2 .card.tool')).toHaveLength(7);
    expect(texts('.card.tool h2')).toEqual([
      'Dependencies',
      'Edition',
      'A/B testing',
      'Logs',
      'Browse',
      'CLI plugins',
      'VTEX CLI',
    ]);
    expect(texts('.card.tool p')[6]).toBe('The vtex program itself: /usr/local/bin/vtex');
  });
  it('opens the store and the admin as links and the rest as buttons', () => {
    const links = [...document.querySelectorAll<HTMLAnchorElement>('.card.tool a.btn.solid.sm')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href'), a.target])).toEqual([
      ['Store', 'https://dev--acme.myvtex.com', '_blank'],
      ['Admin', 'https://dev--acme.myvtex.com/admin', '_blank'],
    ]);
    expect(document.querySelectorAll('.card.tool button.btn.solid.sm')).toHaveLength(20);
  });
  it('runs a tool that needs nothing else', () => {
    const list = [...document.querySelectorAll<HTMLButtonElement>('.card.tool button')].find(
      (b) => b.textContent === 'List',
    );
    list?.click();
    expect(jobs.map((j) => j.args)).toEqual([['deps', 'list']]);
  });
});
