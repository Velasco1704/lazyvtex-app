import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setRender } from '../../app/scheduler.js';
import { resetState } from '../../app/shell/fake-state.js';
import { S } from '../../app/state.js';
import type { TerminalLookOptions } from '../../platform/desktop.js';
import { setDesktop } from '../../platform/desktop.js';
import { fakeDesktop } from '../../platform/fake-desktop.js';
import { NO_GHOSTTY } from './domain/look.js';
import { forgetNativeLook, ghosttyLook, sendNativeLook, setTerminalLook } from './look.js';
import { registerTerminal } from './register.js';

const m = vi.hoisted(() => ({ saveConfig: vi.fn() }));
vi.mock('../../app/config.js', () => ({ saveConfig: m.saveConfig }));

const FOUND = {
  found: true,
  theme: 'nord',
  font: 'Fira Code',
  fontSize: 14,
  background: '#2e3440',
  missingTheme: '',
};
let sent: TerminalLookOptions[];
let answer: unknown;
let hostSays: ((answer: unknown) => void) | null;
const settle = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};
const panel = (): string => document.documentElement.style.getPropertyValue('--term-bg');
function nativeHost(): void {
  setDesktop(
    fakeDesktop({
      native: true,
      terminal: {
        create: () => {
          throw new Error('No terminal is opened here');
        },
        setOccluders: () => Promise.resolve(),
        configure: (look) => {
          sent.push(look);
          return Promise.resolve(answer);
        },
        watchLook: (changed) => {
          hostSays = changed;
          return Promise.resolve();
        },
      },
    }),
  );
}

beforeEach(() => {
  resetState();
  setRender(() => {});
  forgetNativeLook();
  m.saveConfig.mockClear();
  sent = [];
  answer = true;
  hostSays = null;
  nativeHost();
});

describe('the look sent to the native terminals', () => {
  it('carries the switch of the Ghostty look, on by default', () => {
    sendNativeLook();
    expect(sent).toEqual([{ font: '', fontSize: 13, thicker: true, inherit: true }]);
  });
  it('is sent once while nothing changes, and again when it is asked again', () => {
    sendNativeLook();
    sendNativeLook();
    expect(sent).toHaveLength(1);
    sendNativeLook(true);
    expect(sent).toHaveLength(2);
  });
  it('is sent again when the window gets the focus', () => {
    registerTerminal();
    sendNativeLook();
    window.dispatchEvent(new Event('focus'));
    expect(sent).toHaveLength(2);
  });
  it('is not sent where there is no native terminal', () => {
    setDesktop(fakeDesktop());
    registerTerminal();
    sendNativeLook(true);
    window.dispatchEvent(new Event('focus'));
    expect(sent).toEqual([]);
    expect(ghosttyLook(() => {})).toEqual(NO_GHOSTTY);
  });
  it('sends the switch when it is turned off and saves it', () => {
    setTerminalLook({ inherit: false });
    expect(sent.at(-1)).toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
    expect(S.config.terminal).toEqual({ font: '', fontSize: 13, thicker: true, inherit: false });
    expect(m.saveConfig).toHaveBeenCalledTimes(1);
  });
});
describe('what the host found of Ghostty', () => {
  it('is asked once and told when it arrives', async () => {
    answer = FOUND;
    const told = vi.fn();
    expect(ghosttyLook(told)).toEqual(NO_GHOSTTY);
    expect(sent).toHaveLength(1);
    await settle();
    expect(told).toHaveBeenCalledTimes(1);
    expect(ghosttyLook(told)).toEqual(FOUND);
    expect(sent).toHaveLength(1);
  });
  it('is not told again while the answer is the same', async () => {
    answer = FOUND;
    const told = vi.fn();
    ghosttyLook(told);
    await settle();
    sendNativeLook(true);
    await settle();
    expect(told).toHaveBeenCalledTimes(1);
    answer = { ...FOUND, theme: 'dracula' };
    sendNativeLook(true);
    await settle();
    expect(told).toHaveBeenCalledTimes(2);
    expect(ghosttyLook(told).theme).toBe('dracula');
  });
  it('finds nothing in the answer of a host that only says yes', async () => {
    const told = vi.fn();
    ghosttyLook(told);
    await settle();
    expect(told).not.toHaveBeenCalled();
    expect(ghosttyLook(told)).toEqual(NO_GHOSTTY);
    expect(panel()).toBe('');
  });
  it('gives the panel around the terminal the background of the theme', async () => {
    answer = FOUND;
    sendNativeLook();
    await settle();
    expect(panel()).toBe('#2e3440');
  });
  it('takes the colour away when the look is switched off, and gives it back', async () => {
    answer = FOUND;
    sendNativeLook();
    await settle();
    setTerminalLook({ inherit: false });
    expect(panel()).toBe('');
    await settle();
    expect(panel()).toBe('');
    setTerminalLook({ inherit: true });
    await settle();
    expect(panel()).toBe('#2e3440');
  });
  it('takes the colour away when the configuration is gone', async () => {
    answer = FOUND;
    sendNativeLook();
    await settle();
    answer = { found: false };
    sendNativeLook(true);
    await settle();
    expect(panel()).toBe('');
  });
  it('follows the host when it reads the configuration again by itself', async () => {
    const told = vi.fn();
    ghosttyLook(told);
    await settle();
    expect(hostSays).not.toBe(null);
    hostSays?.(FOUND);
    expect(panel()).toBe('#2e3440');
    expect(told).toHaveBeenCalledTimes(1);
    expect(ghosttyLook(told)).toEqual(FOUND);
    expect(sent).toHaveLength(1);
    sendNativeLook(true);
    hostSays?.({ ...FOUND, background: '#000000' });
    expect(panel()).toBe('#000000');
  });
});
