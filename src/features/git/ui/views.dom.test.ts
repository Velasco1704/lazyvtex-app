import { beforeEach, describe, expect, it } from 'vitest';
import { setRender } from '../../../app/scheduler.js';
import type { Env, GitFileChange, GitRepoStatus } from '../../../app/state.js';
import { S, rt } from '../../../app/state.js';
import type { Child } from '../../../ui/dom.js';
import { el } from '../../../ui/dom.js';
import { diffView } from './diff.js';
import { commitRefs, fileBadge, fileIcon, fileLabel, pathLabel } from './labels.js';
import { treeView } from './tree-view.js';

const env: Env = { id: 'e1', name: 'Acme', color: '#c7eeff', home: null, folder: null };
const html = (child: Child): HTMLElement => el('div', {}, child);
const change = (path: string, kind: GitFileChange['kind'], code: GitFileChange['code']): GitFileChange => ({
  path,
  orig: null,
  kind,
  xy: '',
  code,
});

beforeEach(() => {
  if (!('scrollIntoView' in HTMLElement.prototype))
    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', { value: () => undefined, configurable: true });
  S.rt = {};
  setRender(() => {});
  document.body.replaceChildren();
});

describe('labels', () => {
  it('names each kind of change in the badge title', () => {
    const badge = fileBadge(change('a.ts', 'conflict', '!'));
    expect([badge.className, badge.title, badge.textContent]).toStrictEqual([
      'fcode kconflict',
      'Conflict: fix it by hand',
      '!',
    ]);
    expect(fileBadge(change('a.ts', 'added', 'A')).title).toBe('New file, staged');
  });
  it('splits a path into a dimmed folder and the file name', () => {
    expect(html(pathLabel('src/a/b.ts')).innerHTML).toBe(
      '<span class="mute">src/a/</span><span class="white">b.ts</span>',
    );
    expect(html(pathLabel('b.ts')).innerHTML).toBe('<span class="white">b.ts</span>');
  });
  it('marks the matched letters of the file name only', () => {
    expect(html(fileLabel('src/minicart.tsx', ['mini'])).innerHTML).toBe(
      '<span class="mute">src/</span><span class="white"><b class="hit">mini</b>cart.tsx</span>',
    );
  });
  it('shows the first two refs of a commit and counts the rest', () => {
    const refs = commitRefs({ head: true, tags: ['v1.0.0', 'v1.0.1'], refs: ['main', 'origin/main'] }, 'main');
    expect(refs?.title).toBe('you are here · v1.0.0 · v1.0.1 · origin/main');
    expect([...(refs?.querySelectorAll('.badge') ?? [])].map((b) => [b.className, b.textContent])).toStrictEqual([
      ['badge cur', 'you are here'],
      ['badge tagb', 'v1.0.0'],
      ['badge more', '+2'],
    ]);
    expect(commitRefs({ head: false, tags: [], refs: [] }, 'main')).toBe(null);
  });
  it('colours the file icon by type', () => {
    const icon = fileIcon('Minicart.tsx');
    expect([icon.className, icon.getAttribute('style'), icon.textContent]).toStrictEqual([
      'ficon',
      '--c:#5ed3f3',
      'TSX',
    ]);
    expect(fileIcon('Makefile').className).toBe('ficon plain');
  });
});

describe('diffView', () => {
  it('says it is loading, failed or found nothing', () => {
    expect(html(diffView(undefined)).textContent).toBe('Reading the changes…');
    expect(html(diffView({ error: 'It failed' })).querySelector('p.red')?.textContent).toBe('It failed');
    expect(html(diffView({ files: [], cut: false }, 'The file was deleted.')).textContent).toBe(
      'The file was deleted.',
    );
    expect(html(diffView({ files: [], cut: false })).textContent).toBe('No text changed here.');
  });
  it('draws the lines with their numbers and names each file when there are several', () => {
    const view = html(
      diffView({
        files: [
          {
            path: 'a.ts',
            add: 1,
            del: 1,
            binary: false,
            lines: [
              { t: 'h', s: '@@ -1 +1 @@' },
              { t: '-', s: 'old', a: 1 },
              { t: '+', s: '', b: 1 },
            ],
          },
          { path: 'img.png', add: 0, del: 0, binary: true, lines: [] },
          { path: 'moved.ts', add: 0, del: 0, binary: false, lines: [] },
        ],
        cut: true,
      }),
    );
    expect([...view.querySelectorAll('.dfile code')].map((c) => c.textContent)).toStrictEqual([
      'a.ts',
      'img.png',
      'moved.ts',
    ]);
    const lines = [...view.querySelectorAll('.dl')];
    expect(
      lines.map((l) => [l.className, [...l.querySelectorAll('.ln')].map((n) => n.textContent).join(',')]),
    ).toStrictEqual([
      ['dl hunk', ','],
      ['dl del', '1,'],
      ['dl add', ',1'],
    ]);
    expect(lines.map((l) => l.querySelector('.tx')?.textContent)).toStrictEqual(['@@ -1 +1 @@', '−old', '+ ']);
    expect(view.textContent).toContain('Binary file: nothing to show as text.');
    expect(view.textContent).toContain('Only the name or the permissions changed.');
    expect(view.textContent).toContain('This is a long one: only the first 1,500 lines are shown.');
  });
});

describe('treeView', () => {
  const st: GitRepoStatus = { ok: true, root: '/r', files: [], num: {}, reverting: false };
  const files = [
    'react/components/Minicart.tsx',
    'react/components/Header.tsx',
    'react/index.ts',
    'docs/guide/intro.md',
    'manifest.json',
  ];
  const changed = new Map([
    ['react/components/Minicart.tsx', change('react/components/Minicart.tsx', 'modified', 'M')],
  ]);
  it('opens the folders that hold a change and compacts single folders', () => {
    const tree = treeView(env, { name: 'store' }, st, files, changed);
    document.body.append(tree);
    expect(tree.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe('Files of store');
    const rows = [...tree.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    expect(
      rows.map((r) => [r.dataset.fid, r.getAttribute('aria-level'), r.getAttribute('aria-expanded')]),
    ).toStrictEqual([
      ['ft:docs/guide', '1', 'false'],
      ['ft:react', '1', 'true'],
      ['ft:react/components', '2', 'true'],
      ['ft:react/components/Header.tsx', '3', null],
      ['ft:react/components/Minicart.tsx', '3', null],
      ['ft:react/index.ts', '2', null],
      ['ft:manifest.json', '1', null],
    ]);
    expect(rows[0]?.querySelector('.tname')?.textContent).toBe('docs/guide');
    expect(rows[0]?.querySelector('.tdot')).toBe(null);
    expect(rows[1]?.querySelector('.tdot')?.className).toBe('tdot kmodified');
    expect(rows[1]?.querySelector('.tcount')?.textContent).toBe('3');
    expect(rows[4]?.classList.contains('kmodified')).toBe(true);
    expect(tree.querySelector('.ftop')?.textContent).toContain('5 files · 1 change');
    expect(rt(env).gitTree?.['/r']).toStrictEqual(new Set(['react', 'react/components']));
  });
  it('tints and types entries named like built-in object members like any other entry', () => {
    rt(env).gitTree = { '/r': new Set(['react']) };
    const paths = ['constructor/a.ts', '__proto__/b.ts', 'react/constructor', 'react/__proto__', 'toString'];
    const tree = treeView(env, { name: 'store' }, st, paths, new Map());
    const style = (fid: string, sel: string): (string | null | undefined)[] => {
      const node = tree.querySelector(`[data-fid="ft:${fid}"] ${sel}`);
      return [node?.getAttribute('class'), node?.getAttribute('style')];
    };
    expect(['constructor', '__proto__', 'react'].map((fid) => style(fid, '.tfold'))).toStrictEqual([
      ['tfold', null],
      ['tfold', null],
      ['tfold', '--c:#5ed3f3'],
    ]);
    expect(['react/constructor', 'react/__proto__', 'toString'].map((fid) => style(fid, '.ficon'))).toStrictEqual([
      ['ficon plain', '--c:#9aa4b2'],
      ['ficon plain', '--c:#9aa4b2'],
      ['ficon plain', '--c:#9aa4b2'],
    ]);
  });
  it('collapses every folder and moves through the rows with the arrow keys', () => {
    const tree = treeView(env, { name: 'store' }, st, files, changed);
    document.body.append(tree);
    const collapse = tree.querySelector<HTMLButtonElement>('[aria-label="Collapse all folders"]');
    collapse?.click();
    expect(rt(env).gitTree?.['/r']?.size).toBe(0);
    const again = treeView(env, { name: 'store' }, st, files, changed);
    document.body.replaceChildren(again);
    const rows = [...again.querySelectorAll<HTMLElement>('[role="treeitem"]')];
    expect(rows.map((r) => r.dataset.fid)).toStrictEqual(['ft:docs/guide', 'ft:react', 'ft:manifest.json']);
    rows[0]?.focus();
    again
      .querySelector('[role="tree"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(rows[1]);
  });
});
