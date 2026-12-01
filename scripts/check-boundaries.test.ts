import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { BoundaryReport } from './check-boundaries.js';
import { checkBoundaries } from './check-boundaries.js';

const LEGAL: Readonly<Record<string, string>> = {
  'shared/text.ts': 'export const up = (s: string): string => s.toUpperCase();\n',
  'platform/fs.ts': "import { up } from '../shared/text.js';\nexport const read = (): string => up('x');\n",
  'ui/dom.ts': "import { up } from '../shared/text.js';\nexport const el = (): string => up('div');\n",
  'ui/toast.ts': "import { el } from './dom.js';\nexport const toast = (): string => el();\n",
  'app/state.ts': 'export const S = { n: 0 };\nexport interface Job {\n  readonly id: number;\n}\n',
  'features/jobs/state.ts':
    "export {};\ndeclare module '../../app/state.js' {\n  interface Job {\n    title: string;\n  }\n}\n",
  'app/events.ts': "import { S } from './state.js';\nexport function emit(): void {\n  S.n++;\n}\n",
  'features/jobs/index.ts': "export { run } from './service.js';\n",
  'features/jobs/service.ts':
    "import { emit } from '../../app/events.js';\nimport { read } from '../../platform/fs.js';\nimport { toast } from '../../ui/toast.js';\nexport const run = (): string => (emit(), read() + toast());\n",
  'features/jobs/service.test.ts': "import { run } from '../other/index.js';\nexport const t = run;\n",
  'features/env/index.ts': "export { open } from './ui/open.js';\n",
  'features/env/ui/open.ts': "import { run } from '../../jobs/index.js';\nexport const open = (): string => run();\n",
  'app/shell/render.ts':
    "import { open } from '../../features/env/index.js';\nexport const render = (): string => open();\n",
  'app/wiring.ts': "import { render } from './shell/render.js';\nexport const wire = (): string => render();\n",
  'main.ts': "import { wire } from './app/wiring.js';\nwire();\n",
};

const roots: string[] = [];
const check = (changes: Readonly<Record<string, string>> = {}): BoundaryReport => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lazyvtex-boundaries-'));
  roots.push(root);
  for (const [file, text] of Object.entries({ ...LEGAL, ...changes })) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), text);
  }
  return checkBoundaries(root);
};

afterEach(() => {
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});

describe('checkBoundaries', () => {
  it('passes a legal graph and counts its modules and imports, tests excluded', () => {
    expect(check()).toStrictEqual({ modules: 14, imports: 14, violations: [], cycles: [] });
  });
  it('rejects a JavaScript source file', () => {
    const report = check({
      'shared/old.js': 'export const old = 1;\n',
      'shared/older.mjs': 'export const older = 2;\n',
    });
    expect(report.modules).toBe(16);
    expect(report.violations).toStrictEqual([
      'src/shared/old.js is JavaScript: the source is TypeScript only',
      'src/shared/older.mjs is JavaScript: the source is TypeScript only',
    ]);
  });
  it('rejects an upward import', () => {
    const report = check({ 'shared/text.ts': "import { el } from '../ui/dom.js';\nexport const up = el;\n" });
    expect(report.violations).toStrictEqual(['src/shared/text → src/ui/dom: shared/ imports only shared/']);
  });
  it('rejects ui/ reaching into platform/, with no listed exception left', () => {
    const report = check({ 'ui/toast.ts': "import { read } from '../platform/fs.js';\nexport const toast = read;\n" });
    expect(report.violations).toStrictEqual(['src/ui/toast → src/platform/fs: ui/ imports only shared/ and ui/']);
  });
  it('rejects a deep import into another feature', () => {
    const report = check({
      'features/env/ui/open.ts': "import { run } from '../../jobs/service.js';\nexport const open = run;\n",
    });
    expect(report.violations).toStrictEqual([
      'src/features/env/ui/open → src/features/jobs/service: code outside features/jobs must import it through features/jobs/index',
    ]);
  });
  it('rejects the kernel importing a feature and a feature importing the composition', () => {
    const report = check({
      'app/events.ts': "import { run } from '../features/jobs/index.js';\nexport const emit = run;\n",
      'features/env/ui/open.ts': "import { wire } from '../../../app/wiring.js';\nexport const open = wire;\n",
    });
    expect(report.violations).toStrictEqual([
      'src/app/events → src/features/jobs/index: the app kernel imports no feature and no shell',
      'src/features/env/ui/open → src/app/wiring: features import no app/shell, app/boot, app/shortcuts, app/test-hooks or app/wiring',
    ]);
  });
  it('rejects a cycle between two features and prints its path and the imports behind it', () => {
    const report = check({
      'features/jobs/service.ts': "import { open } from '../env/index.js';\nexport const run = (): string => open();\n",
    });
    expect(report.violations).toStrictEqual([]);
    expect(report.cycles).toStrictEqual([
      'among 4 modules: src/features/env/index → src/features/env/ui/open → src/features/jobs/index → src/features/jobs/service → src/features/env/index',
      'between features/env, features/jobs: features/env → features/jobs → features/env (src/features/env/ui/open → src/features/jobs/index, src/features/jobs/service → src/features/env/index)',
    ]);
  });
  it('rejects a cycle between features even when no single module cycle exists', () => {
    const report = check({
      'features/jobs/size.ts': "import { open } from '../env/index.js';\nexport const size = (): string => open();\n",
    });
    expect(report.cycles).toStrictEqual([
      'between features/env, features/jobs: features/env → features/jobs → features/env (src/features/env/ui/open → src/features/jobs/index, src/features/jobs/size → src/features/env/index)',
    ]);
  });
  it('rejects a cycle inside a feature, a cycle in the kernel and a module that imports itself', () => {
    const report = check({
      'features/jobs/service.ts': "import { b } from './b.js';\nexport const run = (): string => b();\n",
      'features/jobs/b.ts': "import { run } from './service.js';\nexport const b = (): string => run();\n",
      'app/events.ts': "import { S } from './state.js';\nexport const emit = (): number => S.n;\n",
      'app/state.ts': "import { emit } from './events.js';\nexport const S = { n: 0, emit };\n",
      'shared/text.ts': "import { up as self } from './text.js';\nexport const up = self;\n",
    });
    expect(report.cycles).toStrictEqual([
      'among 2 modules: src/app/events → src/app/state → src/app/events',
      'among 2 modules: src/features/jobs/b → src/features/jobs/service → src/features/jobs/b',
      'among 1 module: src/shared/text → src/shared/text',
    ]);
  });
  it('counts a type-only import in a cycle like any other import', () => {
    const report = check({
      'features/jobs/service.ts':
        "import type { Kind } from './kind.js';\nexport const run = (): string => 'x';\nexport type Of = Kind;\n",
      'features/jobs/kind.ts': "import { run } from './service.js';\nexport type Kind = ReturnType<typeof run>;\n",
    });
    expect(report.cycles).toStrictEqual([
      'among 2 modules: src/features/jobs/kind → src/features/jobs/service → src/features/jobs/kind',
    ]);
  });
  it('accepts state slices that augment app/state from a feature, the shell and the kernel', () => {
    const report = check({
      'app/shell/state.ts':
        "export {};\ndeclare module '../state.js' {\n  interface Job {\n    shown: boolean;\n  }\n}\n",
      'app/events.ts':
        "import { S } from './state.js';\ndeclare module './state.js' {\n  interface Job {\n    at: number;\n  }\n}\nexport function emit(): void {\n  S.n++;\n}\n",
      'shared/text.ts':
        "declare module 'some-package' {\n  interface Extra {\n    x: number;\n  }\n}\nexport const up = (s: string): string => s.toUpperCase();\n",
    });
    expect(report).toStrictEqual({ modules: 15, imports: 15, violations: [], cycles: [] });
  });
  it('rejects a slice outside a state.ts and an augmentation of anything but app/state', () => {
    const report = check({
      'features/jobs/types.ts':
        "export {};\ndeclare module '../../app/state.js' {\n  interface Job {\n    kind: string;\n  }\n}\n",
      'features/env/state.ts':
        "export {};\ndeclare module '../jobs/service.js' {\n  interface Extra {\n    x: number;\n  }\n}\n",
      'app/events.ts':
        "import { S } from './state.js';\ndeclare module '../features/jobs/index.js' {\n  interface Extra {\n    y: number;\n  }\n}\nexport const emit = (): number => S.n;\n",
      'platform/fs.ts':
        "declare module './gone.js' {\n  interface Extra {\n    z: number;\n  }\n}\nexport const read = (): string => 'x';\n",
    });
    expect(report.violations).toStrictEqual([
      'src/app/events augments src/features/jobs/index: only app/state may be augmented',
      'src/features/env/state augments src/features/jobs/service: only app/state may be augmented',
      'src/features/jobs/types augments src/app/state: outside the kernel, a state slice is declared in a module named state.ts',
      'src/platform/fs augments ./gone.js, which does not exist',
      'src/app/events → src/features/jobs/index: the app kernel imports no feature and no shell',
      'src/features/env/state → src/features/jobs/service: code outside features/jobs must import it through features/jobs/index',
    ]);
  });
  it('rejects the kernel importing a slice, even for types, and sees the cycle the augmentation closes', () => {
    const report = check({
      'app/state.ts':
        "import type {} from '../features/jobs/state.js';\nexport const S = { n: 0 };\nexport interface Job {\n  readonly id: number;\n}\n",
    });
    expect(report.violations).toStrictEqual([
      'src/app/state → src/features/jobs/state: code outside features/jobs must import it through features/jobs/index',
    ]);
    expect(report.cycles).toStrictEqual([
      'among 2 modules: src/app/state → src/features/jobs/state → src/app/state',
      'between app/events, app/state, features/jobs: app/events → app/state → features/jobs → app/events (src/app/events → src/app/state, src/app/state → src/features/jobs/state, src/features/jobs/service → src/app/events)',
    ]);
  });
  it('checks a declaration file like any module: an upward import and a forbidden augmentation', () => {
    const report = check({
      'shared/types.d.ts': "import type { el } from '../ui/dom.js';\nexport type El = typeof el;\n",
      'features/jobs/kinds.d.ts':
        "export {};\ndeclare module '../../app/state.js' {\n  interface Job {\n    kind: string;\n  }\n}\n",
      'platform/extra.d.ts': "declare module './fs.js' {\n  interface Extra {\n    x: number;\n  }\n}\nexport {};\n",
    });
    expect(report.modules).toBe(17);
    expect(report.violations).toStrictEqual([
      'src/features/jobs/kinds.d augments src/app/state: outside the kernel, a state slice is declared in a module named state.ts',
      'src/platform/extra.d augments src/platform/fs: only app/state may be augmented',
      'src/shared/types.d → src/ui/dom: shared/ imports only shared/',
    ]);
  });
  it('follows a dynamic import written as a template literal with nothing to substitute', () => {
    const report = check({
      'shared/text.ts':
        'export const up = (s: string): string => s.toUpperCase();\nexport const later = (): Promise<unknown> => import(`../ui/dom.js`);\n',
    });
    expect(report.violations).toStrictEqual(['src/shared/text → src/ui/dom: shared/ imports only shared/']);
  });
  it('rejects a dynamic import whose specifier is computed, since nothing can check where it goes', () => {
    const report = check({
      'shared/text.ts':
        "const name = 'dom';\nconst where = '../ui/dom.js';\nconst pick = (): string => where;\nexport const up = (s: string): string => s.toUpperCase();\nexport const a = (): Promise<unknown> => import(`../ui/${name}.js`);\nexport const b = (): Promise<unknown> => import(where);\nexport const c = (): Promise<unknown> => import('../ui/' + 'dom.js');\nexport const d = (): Promise<unknown> => import(pick());\n",
    });
    expect(report.violations).toStrictEqual([
      'src/shared/text has a dynamic import with a computed specifier, which cannot be checked: import(`../ui/${name}.js`)',
      'src/shared/text has a dynamic import with a computed specifier, which cannot be checked: import(where)',
      "src/shared/text has a dynamic import with a computed specifier, which cannot be checked: import('../ui/' + 'dom.js')",
      'src/shared/text has a dynamic import with a computed specifier, which cannot be checked: import(pick())',
    ]);
    expect(report.imports).toBe(14);
  });
  it('still passes legal declaration files and dynamic imports of a literal', () => {
    const report = check({
      'features/jobs/globals.d.ts':
        "import type { Job } from '../../app/state.js';\ndeclare global {\n  const lastJob: Job;\n}\n",
      'features/jobs/kinds.d.ts': 'export interface Kind {\n  readonly name: string;\n}\n',
      'features/jobs/size.ts':
        "import type { Kind } from './kinds.js';\nexport const size = (k: Kind): number => k.name.length;\n",
      'features/env/ui/open.ts':
        "import { run } from '../../jobs/index.js';\nexport const open = (): string => run();\nexport const later = (): Promise<unknown> => import('../../jobs/index.js');\nexport const again = (): Promise<unknown> => import(`../../jobs/index.js`);\n",
    });
    expect(report).toStrictEqual({ modules: 17, imports: 16, violations: [], cycles: [] });
  });
  it('reports a missing module, a re-export from another feature and a file outside the layers', () => {
    const report = check({
      'features/env/index.ts': "export { open } from './ui/open.js';\nexport { run } from '../jobs/index.js';\n",
      'platform/fs.ts': "import { gone } from './gone.js';\nexport const read = gone;\n",
      'tools/x.ts': 'export const x = 1;\n',
    });
    expect(report.violations).toStrictEqual([
      'src/features/env/index re-exports src/features/jobs/index from another feature',
      'src/platform/fs imports ./gone.js, which does not exist',
      'src/tools/x is outside the known layers',
    ]);
  });
});
