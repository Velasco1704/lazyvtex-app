import { describe, expect, it } from 'vitest';
import { parseManifest } from './manifest.js';

describe('parseManifest', () => {
  it('reads builders and sees vtex publish in the post-release script', () => {
    const mf = parseManifest(
      JSON.stringify({
        vendor: 'acme',
        name: 'theme',
        version: '1.2.3',
        builders: { store: '0.x', styles: '2.x' },
        scripts: { postreleasy: 'vtex publish --verbose' },
      }),
    );
    expect(mf?.autoPublish).toBe(true);
    expect(mf?.builders).toEqual(['store', 'styles']);
  });
  it('needs a vendor and a name', () => {
    expect(parseManifest('{"name":"x"}')).toBe(null);
  });
  it('lists dependencies and peer dependencies whose range is a string', () => {
    const m = parseManifest(
      JSON.stringify({
        vendor: 'a',
        name: 'b',
        version: '1.0.0',
        dependencies: { 'vtex.store': '2.x', 'vtex.css-handles': '1.x', bad: 3 },
        peerDependencies: { 'vtex.reviews': '0.x' },
      }),
    );
    expect(m?.deps).toEqual([
      { name: 'vtex.store', range: '2.x' },
      { name: 'vtex.css-handles', range: '1.x' },
    ]);
    expect(m?.peers).toEqual([{ name: 'vtex.reviews', range: '0.x' }]);
    expect(parseManifest('{"vendor":"a","name":"b"}')?.deps).toEqual([]);
  });
  it('fills defaults and prefers postrelease over postreleasy', () => {
    expect(
      parseManifest(
        JSON.stringify({ vendor: 'a', name: 'b', scripts: { postrelease: 'echo done', postreleasy: 'vtex publish' } }),
      ),
    ).toEqual({
      vendor: 'a',
      name: 'b',
      version: '0.0.0',
      title: '',
      builders: [],
      autoPublish: false,
      postScript: 'echo done',
      deps: [],
      peers: [],
    });
  });
  it('returns null for text that is not a JSON object', () => {
    expect(parseManifest('{')).toBe(null);
    expect(parseManifest('null')).toBe(null);
    expect(parseManifest('"acme"')).toBe(null);
  });
});
