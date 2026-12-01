import type { DirEntry, FileData, FsBridge } from './types';

export const HOME = '/Users/daniel';

export const files = new Map<string, FileData>();
export const dirs = new Set<string>(['/', '/Users', HOME]);

export const put = (p: string, text: FileData) => {
  files.set(p, text);
  let d = p;
  while ((d = d.replace(/\/[^/]+$/, '')) && d !== '') dirs.add(d);
};

export const readJson = <T>(p: string): T => JSON.parse(String(files.get(p)));

const links = new Map([
  [HOME + '/dev/ssd-projects', '/Volumes/SSD T7/vtex'],
  ['/Volumes/Macintosh HD', '/'],
]);

const real = (p: string) => {
  for (const [from, to] of links)
    if (p === from || p.startsWith(from + '/')) return (to === '/' ? '' : to) + p.slice(from.length) || '/';
  return p;
};

const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const tok = (exp: number) => 'x.' + b64({ exp }) + '.y';

export function seedFiles() {
  const now = Math.floor(Date.now() / 1000);
  put(
    HOME + '/.vtex/session/session.json',
    JSON.stringify({ account: 'acme', login: 'daniel@acme.com', token: tok(now + 80000) }),
  );
  put(HOME + '/.vtex/session/workspace.json', JSON.stringify({ currentWorkspace: 'danielv' }));
  put(
    HOME + '/.vtex/session/tokens.json',
    JSON.stringify({ acme: tok(now + 80000), storebeta: tok(now + 1000), outletshop: tok(now - 90000) }),
  );
  put(HOME + '/.gitconfig', 'x');
  put(
    HOME + '/dev/acme/store-theme/manifest.json',
    JSON.stringify({
      vendor: 'acme',
      name: 'store-theme',
      version: '1.4.2',
      builders: { store: '0.x', styles: '2.x' },
      scripts: { postreleasy: 'vtex publish --verbose' },
    }),
  );
  put(
    HOME + '/dev/acme/store-theme/CHANGELOG.md',
    '# Changelog\n\n## [Unreleased]\n\n### Fixed\n- Header overlaps the menu on mobile\n- Minicart total with coupons\n\n### Added\n- Zoom in the PDP gallery\n\n## [1.4.2] - 2026-10-01\n- x\n',
  );
  put(
    HOME + '/dev/acme/store-theme/store/blocks/header.jsonc',
    '{\n  "header": {\n    "blocks": ["header-layout.desktop", "header-layout.mobile"]\n  },\n  "header-layout.desktop": {\n    "children": ["flex-layout.row#header-desktop"]\n  }\n}\n',
  );
  put(HOME + '/dev/acme/store-theme/styles/css/vtex.menu.css', '.menuItem {\n  padding: 0 12px;\n}\n');
  put(
    HOME + '/dev/acme/store-theme/store/blocks/pdp/zoom.jsonc',
    '{\n  "product-images#zoom": {\n    "props": { "zoomMode": "in-place-click" }\n  }\n}\n',
  );
  put(HOME + '/dev/acme/store-theme/react/MinicartTotal.tsx', 'export const MinicartTotal = () => null\n');
  put(
    HOME + '/dev/acme/checkout-ui/CHANGELOG.md',
    '# Changelog\n\n## [Unreleased]\n\n## [0.8.2] - 2026-09-12\n### Fixed\n- x\n',
  );
  put(
    HOME + '/dev/acme/checkout-ui/manifest.json',
    JSON.stringify({
      vendor: 'acme',
      name: 'checkout-ui',
      version: '0.8.2',
      builders: { react: '3.x', 'checkout-ui-custom': '0.x' },
      dependencies: {
        'vtex.css-handles': '1.x',
        'vtex.checkout-resources': '0.x',
        'vtex.styleguide': '9.x',
        'vtex.order-manager': '0.x',
      },
      peerDependencies: { 'acme.custom-apps': '0.x', 'vtex.reviews-and-ratings': '4.x', 'vtex.shipping-bar': '1.x' },
    }),
  );
  put(
    HOME + '/dev/acme/reviews-api/manifest.json',
    JSON.stringify({
      vendor: 'acme',
      name: 'reviews-api',
      version: '2.1.0',
      builders: { node: '6.x', graphql: '1.x' },
    }),
  );
  put(
    '/Volumes/SSD T7/vtex/northwind/store-theme/manifest.json',
    JSON.stringify({ vendor: 'northwind', name: 'store-theme', version: '3.2.1', builders: { store: '0.x' } }),
  );
  put(
    '/Volumes/SSD T7/vtex/northwind/checkout/manifest.json',
    JSON.stringify({ vendor: 'northwind', name: 'checkout', version: '1.0.0', builders: { react: '3.x' } }),
  );
  put('/Volumes/SSD T7/photos/readme.txt', 'x');
  dirs.add(HOME + '/dev/acme/store-theme/.git');
  const theme = String(files.get(HOME + '/dev/acme/store-theme/manifest.json'));
  for (const [wt, gitdir] of [
    ['feat-a', HOME + '/dev/acme/store-theme/.git/worktrees/feat-a'],
    ['feat-b', '/elsewhere/link/acme/store-theme/.git/worktrees/feat-b'],
  ]) {
    put(HOME + '/dev/acme/store-theme-worktrees/' + wt + '/manifest.json', theme);
    put(HOME + '/dev/acme/store-theme-worktrees/' + wt + '/.git', 'gitdir: ' + gitdir + '\n');
    put(gitdir + '/HEAD', 'ref: refs/heads/feature/' + wt + '\n');
  }
  put(
    HOME + '/.lazyvtex/config.json',
    JSON.stringify({
      v: 1,
      bin: 'vtex',
      selected: 'main',
      releases: {},
      envs: [{ id: 'main', name: 'main', color: '#f17eb8', home: null, folder: HOME + '/dev/acme' }],
    }),
  );
  put(
    HOME + '/dev/acme/checkout-ui/screenshots/shipping-after.png',
    'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAGCAYAAAD68A/GAAAAFklEQVR42mP8z8Dwn4EIwDiqkL4KAbERBAHbHeJ5AAAAAElFTkSuQmCC',
  );
}

export const fsBridge: FsBridge = {
  readFile: async (p) => {
    p = real(p);
    if (!files.has(p)) throw new Error('ENOENT: ' + p);
    return files.get(p) as FileData;
  },
  writeFile: async (p, d) => {
    put(p, d);
  },
  stat: async (p) => {
    p = real(p);
    if (dirs.has(p)) return { isDirectory: true, isFile: false };
    if (files.has(p))
      return {
        isDirectory: false,
        isFile: true,
        size: (files.get(p) as FileData).length,
        mtimeMs: Date.now() - 60000,
      };
    throw new Error('ENOENT: ' + p);
  },
  exists: async (p) => files.has(p) || dirs.has(p),
  mkdir: async (p) => {
    let d = p;
    do {
      dirs.add(d);
    } while ((d = d.replace(/\/[^/]+$/, '')) && d !== '');
  },
  readdir: async (q) => {
    const p = real(q) === '/' ? '' : real(q);
    if (!dirs.has(p || '/')) throw new Error('ENOENT: ' + q);
    const names = new Map<string, boolean | 'link'>();
    for (const from of links.keys())
      if (from.startsWith(q + '/') && !from.slice(q.length + 1).includes('/'))
        names.set(from.slice(q.length + 1), 'link');
    for (const d of dirs)
      if (d.startsWith(p + '/') && !d.slice(p.length + 1).includes('/')) names.set(d.slice(p.length + 1), true);
    for (const f of files.keys())
      if (f.startsWith(p + '/') && !f.slice(p.length + 1).includes('/')) names.set(f.slice(p.length + 1), false);
    return [...names].map(([name, dir]): DirEntry => ({
      name,
      isFile: dir === false,
      isDirectory: dir === true,
      isSymbolicLink: dir === 'link',
    }));
  },
  copyFile: async (a, b) => {
    put(b, files.get(a) as FileData);
  },
  realpath: async (p) => p,
};
