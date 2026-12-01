import type { languages } from 'monaco-editor';

export interface Grammar {
  readonly id: string;
  readonly extensions: readonly string[];
  readonly aliases: readonly string[];
  readonly tokens: languages.IMonarchLanguage;
  readonly configuration: languages.LanguageConfiguration;
}

export const JSON_GRAMMAR: Grammar = {
  id: 'json',
  extensions: ['.json', '.jsonc', '.jsonl', '.json5', '.webmanifest', '.map'],
  aliases: ['JSON', 'json'],
  tokens: {
    tokenPostfix: '.json',
    brackets: [
      { open: '{', close: '}', token: 'delimiter.bracket' },
      { open: '[', close: ']', token: 'delimiter.array' },
    ],
    tokenizer: {
      root: [
        [/"(?:[^"\\]|\\.)*"(?=\s*:)/, 'string.key'],
        [/"/, 'string', '@string'],
        [/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/, 'number'],
        [/\b(?:true|false|null)\b/, 'keyword'],
        [/[{}[\]]/, '@brackets'],
        [/[,:]/, 'delimiter'],
        [/\/\/.*$/, 'comment'],
        [/\/\*/, 'comment', '@comment'],
        [/\s+/, 'white'],
      ],
      string: [
        [/[^\\"]+/, 'string'],
        [/\\./, 'string.escape'],
        [/"/, 'string', '@pop'],
      ],
      comment: [
        [/[^/*]+/, 'comment'],
        [/\*\//, 'comment', '@pop'],
        [/[/*]/, 'comment'],
      ],
    },
  },
  configuration: {
    comments: { lineComment: '//', blockComment: ['/*', '*/'] },
    brackets: [
      ['{', '}'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}', notIn: ['string'] },
      { open: '[', close: ']', notIn: ['string'] },
      { open: '"', close: '"', notIn: ['string', 'comment'] },
    ],
    surroundingPairs: [
      { open: '{', close: '}' },
      { open: '[', close: ']' },
      { open: '"', close: '"' },
    ],
  },
};
export const DOTENV_GRAMMAR: Grammar = {
  id: 'dotenv',
  extensions: ['.env'],
  aliases: ['Environment', 'dotenv'],
  tokens: {
    tokenPostfix: '.env',
    tokenizer: {
      root: [
        [/^\s*#.*$/, 'comment'],
        [/^\s*(?:export\s+)?[A-Za-z_][\w.]*(?=\s*=)/, 'variable'],
        [/=/, 'delimiter', '@value'],
      ],
      value: [
        [/"(?:[^"\\]|\\.)*"/, 'string'],
        [/'[^']*'/, 'string'],
        [/\s#.*$/, 'comment', '@pop'],
        [/[^\s"'#]+/, 'string'],
        [/$/, '', '@pop'],
        [/\s+/, 'white'],
      ],
    },
  },
  configuration: {
    comments: { lineComment: '#' },
    autoClosingPairs: [
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  },
};
export const GRAMMARS: readonly Grammar[] = [JSON_GRAMMAR, DOTENV_GRAMMAR];
