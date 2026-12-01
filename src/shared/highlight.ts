export type HighlightToken = readonly [cls: string, text: string];
export interface HighlightRules {
  readonly re: RegExp;
  readonly map: (m: RegExpExecArray) => readonly HighlightToken[];
}
export interface Lang {
  readonly name: string;
  readonly rules: HighlightRules | null;
}
const HTML_ESCAPES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };
const escHtml = (t: string): string => t.replace(/[&<>]/g, (c) => HTML_ESCAPES[c] ?? c);
const JS_WORDS =
  'import|export|from|default|const|let|var|function|return|if|else|for|while|do|switch|case|break|continue|new|class|extends|super|this|typeof|instanceof|in|of|async|await|try|catch|finally|throw|type|interface|enum|implements|as|readonly|public|private|protected|static|void|delete|yield';
const GQL_WORDS =
  'type|query|mutation|subscription|input|enum|interface|fragment|on|schema|scalar|directive|extend|implements|union';
const STR = '"(?:[^"\\\\\\n]|\\\\.?)*(?:"|(?=\\n)|(?![\\s\\S]))',
  STR1 = "'(?:[^'\\\\\\n]|\\\\.?)*(?:'|(?=\\n)|(?![\\s\\S]))",
  BLOCK = '\\/\\*[\\s\\S]*?(?:\\*\\/|(?![\\s\\S]))';
const json: HighlightRules = {
  re: new RegExp(
    '(\\/\\/[^\\n]*|' +
      BLOCK +
      ')|(' +
      STR +
      ')(\\s*:)?|(-?\\b\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?\\b)|\\b(true|false|null)\\b|([,:])',
    'g',
  ),
  map: (m) =>
    m[1]
      ? [['c', m[1]]]
      : m[2]
        ? m[3]
          ? [
              ['k', m[2]],
              ['p', m[3]],
            ]
          : [['s', m[2]]]
        : m[4]
          ? [['n', m[4]]]
          : m[5]
            ? [['l', m[5]]]
            : [['p', m[6] ?? '']],
};
const js: HighlightRules = {
  re: new RegExp(
    '(\\/\\/[^\\n]*|' +
      BLOCK +
      ')|(' +
      STR +
      '|' +
      STR1 +
      '|`(?:[^`\\\\]|\\\\[\\s\\S]?)*(?:`|(?![\\s\\S])))|\\b(' +
      JS_WORDS +
      ')\\b|\\b(true|false|null|undefined|NaN)\\b|\\b(\\d+(?:\\.\\d+)?)\\b',
    'g',
  ),
  map: (m) => [[m[1] ? 'c' : m[2] ? 's' : m[3] ? 'w' : m[4] ? 'l' : 'n', m[0]]],
};
const css: HighlightRules = {
  re: new RegExp(
    '(' +
      BLOCK +
      '|\\/\\/[^\\n]*)|(' +
      STR +
      '|' +
      STR1 +
      ')|(@[\\w-]+)|(?<![\\w-])([\\w-]+)(\\s*:)(?=[^{};]{0,2000}[;}])|(#[0-9a-fA-F]{3,8}\\b|-?\\b\\d+(?:\\.\\d+)?(?:px|rem|em|%|vh|vw|s|ms|deg|fr)?)',
    'g',
  ),
  map: (m) =>
    m[1]
      ? [['c', m[1]]]
      : m[2]
        ? [['s', m[2]]]
        : m[3]
          ? [['w', m[3]]]
          : m[4]
            ? [
                ['k', m[4]],
                ['p', m[5] ?? ''],
              ]
            : [['n', m[6] ?? '']],
};
const gql: HighlightRules = {
  re: new RegExp(
    '(#[^\\n]*)|("""[\\s\\S]*?(?:"""|(?![\\s\\S]))|' +
      STR +
      ')|\\b(' +
      GQL_WORDS +
      ')\\b|(@\\w+|\\$\\w+)|\\b(true|false|null)\\b|\\b(\\d+(?:\\.\\d+)?)\\b',
    'g',
  ),
  map: (m) => [[m[1] ? 'c' : m[2] ? 's' : m[3] ? 'w' : m[4] ? 'l' : m[5] ? 'l' : 'n', m[0]]],
};
const yaml: HighlightRules = {
  re: new RegExp(
    '(#[^\\n]*)|^([ \\t]*(?:-[ \\t]+)?)([\\w.\\-/@]+)(:)(?=\\s|$)|(' +
      STR +
      '|' +
      STR1 +
      ')|\\b(true|false|null|yes|no)\\b|\\b(\\d+(?:\\.\\d+)?)\\b',
    'gm',
  ),
  map: (m) =>
    m[1]
      ? [['c', m[1]]]
      : m[3]
        ? [
            ['', m[2] ?? ''],
            ['k', m[3]],
            ['p', m[4] ?? ''],
          ]
        : m[5]
          ? [['s', m[5]]]
          : m[6]
            ? [['l', m[6]]]
            : [['n', m[7] ?? '']],
};
const md: HighlightRules = {
  re: /^(#{1,6} [^\n]*)|(`[^`\n]+`)|(\[[^\][\n]*\]\([^)[\n]*\))/gm,
  map: (m) => [[m[1] ? 'k' : m[2] ? 's' : 'l', m[0]]],
};
const html: HighlightRules = {
  re: new RegExp('(<!--[\\s\\S]*?(?:-->|(?![\\s\\S])))|(<\\/?[A-Za-z][\\w:-]*|\\/?>)|(' + STR + '|' + STR1 + ')', 'g'),
  map: (m) => [[m[1] ? 'c' : m[2] ? 'w' : 's', m[0]]],
};
const LANGS: Readonly<Record<string, readonly [name: string, rules: HighlightRules]>> = {
  json: ['JSON', json],
  jsonc: ['JSON with Comments', json],
  js: ['JavaScript', js],
  jsx: ['JavaScript JSX', js],
  mjs: ['JavaScript', js],
  cjs: ['JavaScript', js],
  ts: ['TypeScript', js],
  tsx: ['TypeScript JSX', js],
  css: ['CSS', css],
  scss: ['SCSS', css],
  less: ['Less', css],
  graphql: ['GraphQL', gql],
  gql: ['GraphQL', gql],
  yml: ['YAML', yaml],
  yaml: ['YAML', yaml],
  md: ['Markdown', md],
  html: ['HTML', html],
  svg: ['SVG', html],
  xml: ['XML', html],
};
const ALIASES: Readonly<Record<string, string>> = {
  javascript: 'js',
  node: 'js',
  typescript: 'ts',
  markdown: 'md',
  json5: 'jsonc',
};
const langAt = (ext: string): Lang => {
  const key = ext.toLowerCase(),
    l = Object.hasOwn(LANGS, key) ? LANGS[key] : undefined;
  return l ? { name: l[0], rules: l[1] } : { name: 'Plain text', rules: null };
};
export function langOf(path: string | null | undefined): Lang {
  const m = /\.([A-Za-z0-9]+)$/.exec(path || '');
  return langAt(m ? (m[1] ?? '') : '');
}
export function langNamed(name: string | null | undefined): Lang {
  const key = String(name || '').toLowerCase();
  return langAt(Object.hasOwn(ALIASES, key) ? (ALIASES[key] ?? key) : key);
}
export function highlightTokens(text: string, lang: Lang | null | undefined): HighlightToken[] {
  const rules = lang && lang.rules,
    out: [string, string][] = [];
  const add = (cls: string, t: string): void => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && !cls && !last[0]) last[1] += t;
    else out.push([cls, t]);
  };
  if (!rules) {
    add('', text);
    return out;
  }
  const re = new RegExp(rules.re.source, rules.re.flags);
  let last = 0,
    m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (!m[0].length) {
      re.lastIndex++;
      continue;
    }
    add('', text.slice(last, m.index));
    for (const [cls, t] of rules.map(m)) add(cls, t);
    last = m.index + m[0].length;
  }
  add('', text.slice(last));
  return out;
}
export function highlight(text: string, lang: Lang | null | undefined): string {
  return highlightTokens(text, lang)
    .map(([cls, t]) => (cls ? '<span class="t' + cls + '">' + escHtml(t) + '</span>' : escHtml(t)))
    .join('');
}
