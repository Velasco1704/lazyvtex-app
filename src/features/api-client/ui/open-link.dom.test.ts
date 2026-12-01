import { afterEach, describe, expect, it, vi } from 'vitest';
import { setDesktop } from '../../../platform/desktop.js';
import { fakeDesktop } from '../../../platform/fake-desktop.js';
import type { ToastShown } from '../../../ui/toast.js';
import { onToast } from '../../../ui/toast.js';
import { openLink } from './open-link.js';

const withBridge = (openExternal: (url: string) => Promise<unknown>): void => {
  setDesktop(
    fakeDesktop({
      shell: {
        openExternal,
        openPath: async () => undefined,
        showItemInFolder: async () => undefined,
        trashItem: async () => undefined,
      },
    }),
  );
};
const toasts: ToastShown[] = [];

afterEach(() => {
  setDesktop(null);
  onToast(null);
  toasts.length = 0;
});

describe('openLink', () => {
  it('opens the link through the desktop bridge', () => {
    const open = vi.fn(async () => undefined);
    withBridge(open);
    openLink('https://example.test/guide');
    expect(open).toHaveBeenCalledWith('https://example.test/guide');
  });
  it('says so when the bridge cannot open it', async () => {
    onToast((shown) => toasts.push(shown));
    withBridge(() => Promise.reject(new Error('refused')));
    openLink('https://example.test/guide');
    await vi.waitFor(() => expect(toasts).toEqual([{ text: 'Could not open the link', err: true }]));
  });
  it('does nothing without a desktop bridge', () => {
    onToast((shown) => toasts.push(shown));
    expect(() => openLink('https://example.test/guide')).not.toThrow();
    expect(toasts).toEqual([]);
  });
});
