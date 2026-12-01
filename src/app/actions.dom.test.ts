import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JobRequest } from './actions.js';
import { F, act, formModal, runAction, setJobRunner } from './actions.js';
import { setModalRenderer } from './modal.js';
import type { Env } from './state.js';
import { S } from './state.js';

const env: Env = { id: 'main', name: 'main', color: '#c7eeff', home: null, folder: null };
const runner = vi.fn((target: Env, request: JobRequest) => ({ target, request }));
const button = (label: string): HTMLButtonElement => {
  const found = [...document.querySelectorAll('button')].find((b) => b.textContent === label);
  if (!found) throw new Error('No button ' + label);
  return found;
};

beforeEach(() => {
  runner.mockClear();
  S.modal = null;
  document.body.replaceChildren();
  setJobRunner(runner);
  setModalRenderer(() => {
    document.body.replaceChildren(S.modal && S.modal.type === 'form' ? formModal(S.modal) : '');
  });
});

describe('runAction', () => {
  const remove = () =>
    act('Delete workspace…', () => ['workspace', 'delete', 'feature-x'], { confirm: 'This removes it for everyone.' });

  it('asks first and runs a confirmed action exactly once', () => {
    runAction(env, remove());
    expect(runner).not.toHaveBeenCalled();
    expect(document.querySelector('[role="dialog"]')?.getAttribute('aria-label')).toBe('Delete workspace…');
    expect(document.body.textContent).toContain('This removes it for everyone.');
    button('Confirm').click();
    expect(runner).toHaveBeenCalledTimes(1);
    expect(runner.mock.calls[0]?.[0]).toBe(env);
    expect(runner.mock.calls[0]?.[1].args).toEqual(['workspace', 'delete', 'feature-x']);
    expect(S.modal).toBe(null);
    expect(document.querySelector('[role="dialog"]')).toBe(null);
  });
  it('runs nothing when the confirmation is cancelled', () => {
    runAction(env, remove());
    button('Cancel').click();
    expect(runner).not.toHaveBeenCalled();
    expect(S.modal).toBe(null);
  });
  it('hands the job the moment its command stops reading replies', () => {
    const inputEnd = { line: /info: Done/, question: /Sure\?/ };
    runAction(
      env,
      act('Release', () => ['release'], { inputEnd }),
    );
    expect(runner.mock.calls[0]?.[1].inputEnd).toBe(inputEnd);
    runAction(
      env,
      act('Link', () => ['link']),
    );
    expect(runner.mock.calls[1]?.[1].inputEnd).toBe(undefined);
  });
  it('runs an action without confirmation, fields or warning straight away', () => {
    runAction(
      env,
      act('List apps', () => ['list']),
    );
    expect(runner).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).toBe(null);
  });
});

describe('formModal', () => {
  const preview = (): Element | null => document.querySelector('[role="dialog"] .preview');
  const type = (text: string): void => {
    const input = document.querySelector('[role="dialog"] input.t');
    if (!(input instanceof HTMLInputElement)) throw new Error('The form has no text field');
    input.value = text;
    input.dispatchEvent(new Event('input'));
  };

  it('keeps the $ marker in front of the command while the fields change', () => {
    runAction(
      env,
      act('Create workspace…', (v) => ['workspace', 'create', v[0], v[1]], {
        fields: [F.text('Name', 'feature-x'), F.check('Production', '--production')],
      }),
    );
    expect(preview()?.querySelector('i')?.textContent).toBe('$ ');
    expect(preview()?.textContent).toBe('$ vtex workspace create');
    type('feature-x');
    expect(preview()?.textContent).toBe('$ vtex workspace create feature-x');
    const check = document.querySelector('[role="dialog"] input[type="checkbox"]');
    if (check instanceof HTMLInputElement) check.click();
    expect(preview()?.textContent).toBe('$ vtex workspace create feature-x --production');
    expect(preview()?.childNodes).toHaveLength(2);
    button('Run').click();
    expect(runner.mock.calls[0]?.[1].args).toEqual(['workspace', 'create', 'feature-x', '--production']);
  });
  it('shows no command for an action that runs no command', () => {
    runAction(env, act('Forget the login…', null, { confirm: 'You will log in again.' }));
    expect(document.querySelector('[role="dialog"]')?.textContent).toContain('You will log in again.');
    expect(preview()).toBe(null);
  });
});
