import type { FileType } from '../types.js';

const FT = (label: string, color: string): FileType => ({ label, color });
const FILE_EXT: Readonly<Record<string, FileType>> = {
  tsx: FT('TSX', '#5ed3f3'),
  jsx: FT('JSX', '#5ed3f3'),
  ts: FT('TS', '#4f9dff'),
  mts: FT('TS', '#4f9dff'),
  cts: FT('TS', '#4f9dff'),
  js: FT('JS', '#f7d74a'),
  mjs: FT('JS', '#f7d74a'),
  cjs: FT('JS', '#f7d74a'),
  json: FT('{}', '#f2c14e'),
  jsonc: FT('{}', '#f2c14e'),
  json5: FT('{}', '#f2c14e'),
  css: FT('#', '#c4a3ff'),
  scss: FT('#', '#f472b6'),
  sass: FT('#', '#f472b6'),
  less: FT('#', '#a78bfa'),
  md: FT('M↓', '#9fb4c7'),
  mdx: FT('M↓', '#9fb4c7'),
  graphql: FT('GQ', '#e535ab'),
  gql: FT('GQ', '#e535ab'),
  yml: FT('YML', '#f28b82'),
  yaml: FT('YML', '#f28b82'),
  toml: FT('TML', '#f28b82'),
  xml: FT('XML', '#ff8a5c'),
  html: FT('<>', '#ff8a5c'),
  svg: FT('SVG', '#ffb347'),
  png: FT('IMG', '#4ade9a'),
  jpg: FT('IMG', '#4ade9a'),
  jpeg: FT('IMG', '#4ade9a'),
  gif: FT('IMG', '#4ade9a'),
  webp: FT('IMG', '#4ade9a'),
  ico: FT('IMG', '#4ade9a'),
  woff: FT('FNT', '#9aa4b2'),
  woff2: FT('FNT', '#9aa4b2'),
  ttf: FT('FNT', '#9aa4b2'),
  otf: FT('FNT', '#9aa4b2'),
  sh: FT('$', '#86efac'),
  zsh: FT('$', '#86efac'),
  bash: FT('$', '#86efac'),
  lock: FT('LCK', '#7f8a97'),
  log: FT('LOG', '#7f8a97'),
  txt: FT('TXT', '#9aa4b2'),
  env: FT('ENV', '#fbbf24'),
  py: FT('PY', '#60a5fa'),
  go: FT('GO', '#5ed3f3'),
  rs: FT('RS', '#f4a261'),
  swift: FT('SW', '#fb923c'),
  java: FT('JV', '#f28b82'),
};
const FILE_NAME: Readonly<Record<string, FileType>> = {
  'manifest.json': FT('VT', '#f71963'),
  '.vtexignore': FT('VT', '#f71963'),
  'package.json': FT('npm', '#e5534b'),
  'package-lock.json': FT('LCK', '#7f8a97'),
  'yarn.lock': FT('LCK', '#7f8a97'),
  'pnpm-lock.yaml': FT('LCK', '#7f8a97'),
  dockerfile: FT('DK', '#4f9dff'),
  license: FT('LIC', '#9aa4b2'),
  'license.md': FT('LIC', '#9aa4b2'),
  'readme.md': FT('i', '#7dd3fc'),
};
const FOLDER_TINT: Readonly<Record<string, string>> = {
  react: '#5ed3f3',
  components: '#5ed3f3',
  hooks: '#5ed3f3',
  node: '#4ade9a',
  store: '#f71963',
  blocks: '#f71963',
  '.vtex': '#f71963',
  styles: '#c4a3ff',
  css: '#c4a3ff',
  messages: '#fbbf24',
  graphql: '#e535ab',
  queries: '#e535ab',
  mutations: '#e535ab',
  admin: '#fb923c',
  masterdata: '#60a5fa',
  pixel: '#f472b6',
  docs: '#9fb4c7',
  assets: '#4ade9a',
  public: '#4ade9a',
  images: '#4ade9a',
  '.vscode': '#4f9dff',
  '.github': '#d9dee4',
  typings: '#4f9dff',
  test: '#86efac',
  tests: '#86efac',
  __tests__: '#86efac',
  utils: '#9fb4c7',
};
const own = <T>(table: Readonly<Record<string, T>>, key: string): T | undefined =>
  Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
export const folderTint = (name: string): string | undefined => own(FOLDER_TINT, name.toLowerCase());
export function fileType(name: string): FileType {
  const low = name.toLowerCase(),
    dot = low.lastIndexOf('.');
  const byName = own(FILE_NAME, low);
  if (byName) return byName;
  const byExt = dot > 0 ? own(FILE_EXT, low.slice(dot + 1)) : undefined;
  if (byExt) return byExt;
  if (low.startsWith('.')) return FT('cfg', '#7f8a97');
  return FT('', '#9aa4b2');
}
