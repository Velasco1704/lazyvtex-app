import { describe, expect, it } from 'vitest';
import type { KnownLanguage } from './language.js';
import { languageName, languageOf } from './language.js';

const KNOWN: readonly KnownLanguage[] = [
  { id: 'typescript', extensions: ['.ts', '.tsx', '.cts', '.mts'], aliases: ['TypeScript', 'ts'] },
  { id: 'javascript', extensions: ['.js', '.es6', '.jsx', '.mjs', '.cjs'], aliases: ['JavaScript'] },
  { id: 'css', extensions: ['.css'], aliases: ['CSS', 'css'] },
  { id: 'dockerfile', extensions: ['.dockerfile'], filenames: ['Dockerfile'], aliases: ['Dockerfile'] },
  { id: 'python', extensions: ['.py', '.rpy'], aliases: ['Python', 'py'], firstLine: '^#!/.*\\bpython[0-9.-]*\\b' },
  { id: 'yaml', extensions: ['.yaml', '.yml'], aliases: ['YAML'] },
  { id: 'mdx', extensions: ['.mdx'], aliases: ['MDX'] },
  { id: 'xml', extensions: ['.xml', '.xsd'], aliases: ['XML'] },
  { id: 'json', extensions: ['.json', '.jsonc'], aliases: ['JSON'] },
  { id: 'plaintext', extensions: ['.txt'], aliases: ['Plain Text'] },
];
const of = (name: string, firstLine = ''): string => languageOf(name, firstLine, KNOWN);

describe('languageOf', () => {
  it('starts with the exact name of the file', () => {
    expect(of('Dockerfile')).toBe('dockerfile');
    expect(of('.gitignore')).toBe('ini');
    expect(of('.editorconfig')).toBe('ini');
    expect(of('.vtexignore')).toBe('ini');
    expect(of('.zshrc')).toBe('shell');
    expect(of('.bash_profile')).toBe('shell');
  });
  it('reads .env and every .env.* as dotenv', () => {
    expect(of('.env')).toBe('dotenv');
    expect(of('.env.local')).toBe('dotenv');
    expect(of('.env.production')).toBe('dotenv');
    expect(of('env.ts')).toBe('typescript');
  });
  it('maps the extensions the table of the editor gets wrong or does not have', () => {
    expect(of('header.jsonc')).toBe('json');
    expect(of('manifest.json')).toBe('json');
    expect(of('events.jsonl')).toBe('json');
    expect(of('schema.graphql')).toBe('graphql');
    expect(of('query.gql')).toBe('graphql');
    expect(of('section.liquid')).toBe('liquid');
    expect(of('Minicart.tsx')).toBe('typescript');
    expect(of('Minicart.jsx')).toBe('javascript');
    expect(of('cart.svg')).toBe('xml');
    expect(of('page.mdx')).toBe('markdown');
    expect(of('Cargo.toml')).toBe('ini');
  });
  it('ignores the case of an extension', () => {
    expect(of('README.MD')).toBe('markdown');
    expect(of('STYLE.CSS')).toBe('css');
  });
  it('falls back to the table of the editor', () => {
    expect(of('deploy.yml')).toBe('yaml');
    expect(of('styles.css')).toBe('css');
    expect(of('main.py')).toBe('python');
    expect(of('api.dockerfile')).toBe('dockerfile');
  });
  it('reads the shebang of a file with no extension', () => {
    expect(of('build', '#!/usr/bin/env node')).toBe('javascript');
    expect(of('run', '#!/bin/bash')).toBe('shell');
    expect(of('run', '#!/usr/bin/env zsh')).toBe('shell');
    expect(of('tool', '#!/usr/bin/python3')).toBe('python');
    expect(of('task', '#!/usr/bin/env -S deno run')).toBe('typescript');
    expect(of('notes.txt', '#!/bin/bash')).toBe('plaintext');
  });
  it('is plain text when nothing matches', () => {
    expect(of('LICENSE')).toBe('plaintext');
    expect(of('data.unknown')).toBe('plaintext');
  });
});

describe('languageName', () => {
  it('names JSON with comments apart from JSON', () => {
    expect(languageName('json', 'header.jsonc', KNOWN)).toBe('JSON with Comments');
    expect(languageName('json', 'manifest.json', KNOWN)).toBe('JSON');
  });
  it('uses the name the editor gives the language, then a name of its own, then the id', () => {
    expect(languageName('typescript', 'a.ts', KNOWN)).toBe('TypeScript');
    expect(languageName('dotenv', '.env', [])).toBe('Environment');
    expect(languageName('plaintext', 'LICENSE', [])).toBe('Plain Text');
    expect(languageName('cobol', 'a.cob', [])).toBe('cobol');
  });
});
