import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';

export interface MonacoAssets {
  readonly packed: string;
  readonly css: string;
}
const root = path.resolve(import.meta.dirname, '..');
const resolve = createRequire(import.meta.url).resolve;
const pkgFile = resolve('monaco-editor/package.json');
const pkgDir = path.dirname(pkgFile);
const version: string = JSON.parse(fs.readFileSync(pkgFile, 'utf8')).version;
const languages = (): string[] => {
  const base = path.join(pkgDir, 'esm/vs/basic-languages');
  return fs
    .readdirSync(base)
    .filter((id) => fs.existsSync(path.join(base, id, id + '.contribution.js')))
    .sort();
};
const bundle = (contents: string): { js: string; css: string } => {
  const out = buildSync({
    stdin: { contents, resolveDir: root, loader: 'js' },
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'es2022',
    charset: 'utf8',
    minify: true,
    write: false,
    outdir: path.join(root, 'dist'),
    loader: { '.ttf': 'dataurl' },
    legalComments: 'none',
    logLevel: 'warning',
  });
  const text = (ext: string): string => out.outputFiles.find((f) => f.path.endsWith(ext))?.text ?? '';
  return { js: text('.js'), css: text('.css') };
};
function build(): MonacoAssets {
  const editor = bundle(
    [
      "import * as monaco from 'monaco-editor/esm/vs/editor/edcore.main.js';",
      ...languages().map((id) => `import 'monaco-editor/esm/vs/basic-languages/${id}/${id}.contribution.js';`),
      'globalThis.__monacoApi = monaco;',
    ].join('\n'),
  );
  const worker = bundle("import 'monaco-editor/esm/vs/editor/editor.worker.js';");
  const script =
    'window.__lazyMonaco=function(){' +
    editor.js +
    ';return{api:globalThis.__monacoApi,worker:' +
    JSON.stringify(worker.js) +
    '}};';
  if (editor.css.toLowerCase().includes('</style')) throw new Error('monaco css contains </style');
  return { packed: zlib.gzipSync(script, { level: 9 }).toString('base64'), css: editor.css };
}
export function monacoAssets(): MonacoAssets {
  const cache = path.join(root, 'node_modules/.cache/lazyvtex/monaco-' + version + '-gzip.json');
  if (fs.existsSync(cache)) return JSON.parse(fs.readFileSync(cache, 'utf8'));
  const assets = build();
  fs.mkdirSync(path.dirname(cache), { recursive: true });
  fs.writeFileSync(cache, JSON.stringify(assets));
  return assets;
}
