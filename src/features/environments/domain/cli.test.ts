import { describe, expect, it } from 'vitest';
import { parseApps, parseWorkspaces } from './cli.js';

describe('parseWorkspaces', () => {
  it('reads name, weight and production and skips the header and broken lines', () => {
    expect(
      parseWorkspaces(
        'Name  Weight  Production\n\x1b[32mmaster\x1b[0m  100  true\ndanielv 0 false\nbad line here now\n',
      ),
    ).toEqual([
      { name: 'master', weight: 100, production: true },
      { name: 'danielv', weight: 0, production: false },
    ]);
  });
  it('drops the star that marks the current workspace', () => {
    expect(
      parseWorkspaces(
        'Name         Weight  Production\nmaster   100  true\n\u001b[32m* devdaniel\u001b[39m  0  false\ndevdaniel2 0 false\n',
      ),
    ).toEqual([
      { name: 'master', weight: 100, production: true },
      { name: 'devdaniel', weight: 0, production: false },
      { name: 'devdaniel2', weight: 0, production: false },
    ]);
  });
  it('skips rows whose weight is not a number or whose production flag is not a boolean', () => {
    expect(parseWorkspaces('a 1x true\nb 1 yes\nc 2 false')).toEqual([{ name: 'c', weight: 2, production: false }]);
    expect(parseWorkspaces('')).toEqual([]);
  });
});
describe('parseApps', () => {
  it('sorts the apps into edition, installed and linked', () => {
    expect(
      parseApps(
        'Edition Apps in acme at workspace x\nvtex.store  2.1.0\n\nInstalled Apps in acme\nacme.theme   1.0.0\nApp Version\nLinked Apps in acme\nacme.dev 0.1.0\n',
      ),
    ).toEqual({
      edition: [{ name: 'vtex.store', version: '2.1.0' }],
      installed: [{ name: 'acme.theme', version: '1.0.0' }],
      linked: [{ name: 'acme.dev', version: '0.1.0' }],
    });
  });
  it('ignores app rows that come before any section heading', () => {
    expect(parseApps('acme.lost 1.0.0\n\x1b[1mLinked Apps\x1b[0m in acme\nacme.dev 0.1.0')).toEqual({
      edition: [],
      installed: [],
      linked: [{ name: 'acme.dev', version: '0.1.0' }],
    });
  });
});
