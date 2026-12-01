import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { buildSync } from 'esbuild';
import { monacoAssets } from './monaco.js';

const root = path.resolve(import.meta.dirname, '..');
const resolve = createRequire(import.meta.url).resolve;
const src = (file: string) => path.join(root, 'src', file);
const read = (file: string) => fs.readFileSync(file, 'utf8');
const noMaps = (text: string) =>
  text
    .split('\n')
    .filter((line) => !line.startsWith('//# sourceMappingURL'))
    .join('\n');

const xtermDir = path.dirname(resolve('@xterm/xterm/package.json'));
const fitDir = path.dirname(resolve('@xterm/addon-fit/package.json'));
const font = fs.readFileSync(src('styles/fonts/jakarta.woff2')).toString('base64');

const monaco = monacoAssets();
const css = [
  monaco.css,
  read(path.join(xtermDir, 'css/xterm.css')),
  read(src('styles/style.css')).replace('%%JAKARTA%%', font),
  read(src('styles/md.css')),
  read(src('styles/api.css')),
  read(src('styles/markdown.css')),
  read(src('styles/editor.css')),
  read(src('styles/settings.css')),
  read(src('styles/branch.css')),
  read(src('styles/affect.css')),
  read(src('styles/fields.css')),
  read(src('styles/menus.css')),
  read(src('styles/terminal-look.css')),
  read(src('styles/data-table.css')),
  read(src('styles/agents.css')),
  read(src('styles/pull-requests.css')),
].join('\n');

const xterm =
  noMaps(read(path.join(xtermDir, 'lib/xterm.js'))) + '\n' + noMaps(read(path.join(fitDir, 'lib/addon-fit.js')));

const bundle = buildSync({
  entryPoints: [src('main.ts')],
  bundle: true,
  format: 'iife',
  platform: 'browser',
  target: 'es2022',
  charset: 'utf8',
  splitting: false,
  minify: false,
  write: false,
  logLevel: 'warning',
});
const [output] = bundle.outputFiles;
if (!output) throw new Error('esbuild produced no output');
const app = output.text;

const scripts: ReadonlyArray<readonly [string, string]> = [
  ['xterm', xterm],
  ['app', app],
];
for (const [name, text] of scripts) {
  if (text.toLowerCase().includes('</script')) throw new Error(name + ' contains </script');
}

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>LazyVtex</title>
<script type="application/json" id="claude-artifacts-manifest">{"permissions": ["full-access", "notifications", "menu-bar", "shortcuts"]}</script>
<style>
${css}
</style>
</head>
<body>
<div id="app"></div>
<footer id="status" class="statusbar" aria-label="Status"></footer>
<div id="quick-root"></div>
<div id="over"></div>
<div id="palette-root"></div>
<div id="menu-root"></div>
<div id="toast-root"></div>
<script type="text/plain" id="monaco-source" data-packed="gzip">${monaco.packed}</script>
<script>
${xterm}
</script>
<script>
${app}
</script>
</body>
</html>
`;

const outFile = process.env.LV_OUT || path.join(root, 'dist/index.html');
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, html);
console.log(
  'built ' + path.relative(root, outFile) + ' ·',
  html.length,
  'bytes,',
  html.split('\n').length - 1,
  'lines',
);
