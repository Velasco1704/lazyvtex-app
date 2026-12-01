import { beforeEach, describe, expect, it, vi } from 'vitest';
import { F, act, setJobRunner } from '../actions.js';
import { openModal, setModalRenderer } from '../modal.js';
import { S } from '../state.js';
import { fakeEnv, resetState } from './fake-state.js';
import { renderModal } from './modals.js';

const env = fakeEnv('main');
const runner = vi.fn();

beforeEach(() => {
  resetState([env]);
  runner.mockClear();
  setJobRunner(runner);
  setModalRenderer(renderModal);
  document.body.innerHTML = '<div id="over"></div>';
});

describe('renderModal', () => {
  it('draws the dialog of the open modal over a backdrop and focuses its first field', () => {
    openModal({
      type: 'form',
      env,
      a: act('Create workspace…', (v) => ['workspace', 'use', v[0]], { fields: [F.text('Name', 'name')] }),
      values: [''],
    });
    const dialog = document.querySelector('#over .overlay .dialog');
    expect(dialog?.getAttribute('aria-label')).toBe('Create workspace…');
    expect(dialog?.querySelector('h2')?.textContent).toBe('Create workspace');
    expect(document.activeElement).toBe(dialog?.querySelector('input.t'));
  });
  it('focuses the button marked to receive the focus', () => {
    openModal({ type: 'form', env, a: act('Log out…', () => ['logout'], { warn: 'Logs out.' }), values: [] });
    expect(document.activeElement?.textContent).toBe('Cancel');
  });
  it('draws the dialog that asks before files with changes close, with the focus on Save', () => {
    openModal({ type: 'closeTabs', env, ids: [] });
    const dialog = document.querySelector('#over .overlay .dialog');
    expect(dialog?.getAttribute('aria-label')).toBe('Unsaved changes');
    expect(document.activeElement?.textContent).toBe('Save');
  });
  it('closes from the backdrop but not from inside the dialog', () => {
    openModal({ type: 'form', env, a: act('Log out…', () => ['logout'], { warn: 'Logs out.' }), values: [] });
    document.querySelector('#over .dialog')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(S.modal).not.toBe(null);
    document.querySelector('#over .overlay')?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    expect(S.modal).toBe(null);
    expect(document.querySelector('#over')?.childNodes.length).toBe(0);
    expect(runner).not.toHaveBeenCalled();
  });
  it('keeps the focus and the caret of a field across a redraw', () => {
    openModal({
      type: 'folder',
      env,
      onPick: null,
      path: '/Users/me/apps',
      entries: [],
      found: [],
      error: null,
      places: null,
    });
    const field = document.querySelector<HTMLInputElement>('#over [data-fid="folderpath"]');
    if (!field) throw new Error('no field');
    field.focus();
    field.setSelectionRange(2, 4);
    renderModal();
    const again = document.querySelector<HTMLInputElement>('#over [data-fid="folderpath"]');
    expect(again).not.toBe(field);
    expect(document.activeElement).toBe(again);
    expect([again?.selectionStart, again?.selectionEnd]).toEqual([2, 4]);
  });
  it('plays the entrance when a dialog appears and never when it is drawn again', () => {
    openModal({ type: 'form', env, a: act('Log out…', () => ['logout'], { warn: 'Logs out.' }), values: [] });
    expect(document.querySelector('#over .overlay')?.classList.contains('enter')).toBe(true);
    renderModal();
    expect(document.querySelector('#over .overlay')?.classList.contains('enter')).toBe(false);
  });
  it('focuses the first field again when the focused one is gone', () => {
    openModal({
      type: 'form',
      env,
      a: act('Create workspace…', (v) => ['workspace', 'use', v[0]], { fields: [F.text('Name', 'name')] }),
      values: ['feature'],
    });
    const field = document.querySelector<HTMLInputElement>('#over input.t');
    field?.focus();
    renderModal();
    const again = document.querySelector<HTMLInputElement>('#over input.t');
    expect(again).not.toBe(field);
    expect(document.activeElement).toBe(again);
  });
});
