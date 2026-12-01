export interface KnownLanguage {
  readonly id: string;
  readonly extensions?: readonly string[];
  readonly filenames?: readonly string[];
  readonly aliases?: readonly string[];
  readonly firstLine?: string;
}

export const PLAIN_TEXT = 'plaintext';

const EXACT_NAMES: Readonly<Record<string, string>> = {
  dockerfile: 'dockerfile',
  '.gitignore': 'ini',
  '.gitattributes': 'ini',
  '.gitconfig': 'ini',
  '.editorconfig': 'ini',
  '.vtexignore': 'ini',
  '.npmrc': 'ini',
  '.npmignore': 'ini',
  '.dockerignore': 'ini',
  '.eslintignore': 'ini',
  '.prettierignore': 'ini',
  '.bashrc': 'shell',
  '.bash_profile': 'shell',
  '.bash_aliases': 'shell',
  '.profile': 'shell',
  '.zshrc': 'shell',
  '.zshenv': 'shell',
  '.zprofile': 'shell',
  '.babelrc': 'json',
  '.eslintrc': 'json',
  '.prettierrc': 'json',
};
const EXTENSIONS: Readonly<Record<string, string>> = {
  json: 'json',
  jsonc: 'json',
  jsonl: 'json',
  json5: 'json',
  webmanifest: 'json',
  map: 'json',
  graphql: 'graphql',
  gql: 'graphql',
  liquid: 'liquid',
  tsx: 'typescript',
  jsx: 'javascript',
  svg: 'xml',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'markdown',
  toml: 'ini',
};
const SHEBANGS: readonly (readonly [pattern: RegExp, id: string])[] = [
  [/\b(deno|ts-node|tsx|bun)\b/, 'typescript'],
  [/\bnode(js)?\b/, 'javascript'],
  [/\b(ba|z|da|k|fi)?sh\b/, 'shell'],
  [/\bpython[0-9.]*\b/, 'python'],
  [/\bruby\b/, 'ruby'],
  [/\bperl\b/, 'perl'],
  [/\bphp\b/, 'php'],
];
const NAMES: Readonly<Record<string, string>> = {
  plaintext: 'Plain Text',
  json: 'JSON',
  dotenv: 'Environment',
  ini: 'Ini',
  shell: 'Shell',
  typescript: 'TypeScript',
  javascript: 'JavaScript',
  markdown: 'Markdown',
  xml: 'XML',
  graphql: 'GraphQL',
  liquid: 'Liquid',
  dockerfile: 'Dockerfile',
  css: 'CSS',
  html: 'HTML',
  yaml: 'YAML',
};

export const OWN_LANGUAGES: readonly { readonly id: string; readonly name: string }[] = Object.entries(NAMES)
  .map(([id, name]) => ({ id, name }))
  .sort((a, b) => a.name.localeCompare(b.name));
const lower = (list: readonly string[] | undefined): string[] => (list ?? []).map((x) => x.toLowerCase());
const fromShebang = (firstLine: string): string | null =>
  firstLine.startsWith('#!') ? (SHEBANGS.find(([pattern]) => pattern.test(firstLine))?.[1] ?? null) : null;
export function languageOf(fileName: string, firstLine: string, known: readonly KnownLanguage[]): string {
  const name = fileName.slice(fileName.lastIndexOf('/') + 1).toLowerCase();
  const exact = EXACT_NAMES[name];
  if (exact) return exact;
  if (name === '.env' || name.startsWith('.env.')) return 'dotenv';
  const dot = name.lastIndexOf('.'),
    ext = dot > 0 ? name.slice(dot + 1) : '';
  const mapped = EXTENSIONS[ext];
  if (mapped) return mapped;
  const listed = known.find(
    (l) => lower(l.filenames).includes(name) || (ext && lower(l.extensions).includes('.' + ext)),
  );
  if (listed) return listed.id;
  return (ext ? null : fromShebang(firstLine)) ?? PLAIN_TEXT;
}
export function languageName(id: string, fileName: string, known: readonly KnownLanguage[]): string {
  if (id === 'json') return fileName.toLowerCase().endsWith('.jsonc') ? 'JSON with Comments' : 'JSON';
  return known.find((l) => l.id === id)?.aliases?.[0] ?? NAMES[id] ?? id;
}
