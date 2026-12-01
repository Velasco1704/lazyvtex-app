import { describe, expect, it, vi } from 'vitest';
import type { LinkOpener } from './markdown.js';
import { apiMd } from './markdown.js';

const render = (text: string, open: LinkOpener): HTMLElement => {
  const host = document.createElement('div');
  for (const n of apiMd(text, open)) if (n) host.append(n);
  return host;
};

describe('apiMd links', () => {
  it('hands an http(s) link to the opener it was given instead of navigating', () => {
    const open = vi.fn<LinkOpener>();
    const link = render('Read [the guide](https://example.test/guide).', open).querySelector('a');
    expect(link?.getAttribute('href')).toBe('https://example.test/guide');
    expect(link?.title).toBe('Opens https://example.test/guide in your browser');
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true });
    link?.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(open).toHaveBeenCalledTimes(1);
    expect(open).toHaveBeenCalledWith('https://example.test/guide');
  });
  it('passes the opener down to links inside bold and italic text', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('**see [bold](https://example.test/b)** and *[it](https://example.test/i)*', open);
    for (const a of host.querySelectorAll('a')) a.click();
    expect(open.mock.calls).toEqual([['https://example.test/b'], ['https://example.test/i']]);
  });
  it('shows an unsafe link as plain text', () => {
    const open = vi.fn<LinkOpener>();
    const host = render('[x](javascript:alert(1)) and [y](data:text/html,z)', open);
    expect(host.querySelector('a')).toBe(null);
    expect(host.textContent).toContain('x');
    expect(open).not.toHaveBeenCalled();
  });
});
