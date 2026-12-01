import { describe, expect, it } from 'vitest';
import { imageInProject } from './md-image.js';

describe('imageInProject', () => {
  it('resolves a relative image path against the folder of the Markdown file', () => {
    expect(imageInProject('README.md', 'docs/shot.png')).toBe('docs/shot.png');
    expect(imageInProject('docs/guide/README.md', './img/a.PNG')).toBe('docs/guide/img/a.PNG');
    expect(imageInProject('docs/guide/README.md', '../logo.svg')).toBe('docs/logo.svg');
    expect(imageInProject('docs/README.md', 'my%20shot.jpg?raw=true#top')).toBe('docs/my shot.jpg');
  });
  it('refuses a path that leaves the project, an absolute path and anything with a scheme', () => {
    expect(
      [
        '../secret.png',
        'a/../../secret.png',
        '..%2Fsecret.png',
        '/etc/shot.png',
        '//host/shot.png',
        '\\\\host\\shot.png',
        'a\\..\\..\\b.png',
        '~/shot.png',
        'file:///etc/shot.png',
        'https://remote.test/a.png',
        'data:image/png;base64,AAAA',
        'C:/x.png',
        '%2e%2e/secret.png',
        'shot.png%00.md',
        '',
      ].map((src) => imageInProject('README.md', src)),
    ).toEqual(Array.from({ length: 15 }, () => null));
  });
  it('refuses a file that is not an image', () => {
    expect(imageInProject('README.md', 'notes.md')).toBe(null);
    expect(imageInProject('README.md', 'script.js')).toBe(null);
    expect(imageInProject('README.md', 'folder/')).toBe(null);
  });
});
