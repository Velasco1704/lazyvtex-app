import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.resolve(import.meta.dirname, '..');
const folders = ['src', 'scripts', 'tests', '.github'];
const skipped = new Set(['node_modules', 'dist', 'build', 'shots', 'test-results', 'playwright-report']);
const scriptExtensions = new Set(['.ts', '.tsx', '.mts', '.cts', '.js', '.mjs', '.cjs']);
const yamlExtensions = new Set(['.yml', '.yaml']);
const checkedExtensions = new Set([...scriptExtensions, ...yamlExtensions, '.css']);

const walk = (dir: string): string[] => {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return skipped.has(entry.name) ? [] : walk(full);
    return entry.isFile() && checkedExtensions.has(path.extname(entry.name)) ? [full] : [];
  });
};

const scriptKind = (file: string): ts.ScriptKind => {
  const ext = path.extname(file);
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.ts' || ext === '.mts' || ext === '.cts') return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
};

const scriptComments = (file: string, text: string): number[] => {
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, scriptKind(file));
  const starts = new Set<number>();
  const visit = (node: ts.Node) => {
    for (const range of ts.getLeadingCommentRanges(text, node.pos) ?? []) starts.add(range.pos);
    for (const range of ts.getTrailingCommentRanges(text, node.end) ?? []) starts.add(range.pos);
    for (const child of node.getChildren(source)) visit(child);
  };
  visit(source);
  return [...starts].map((pos) => source.getLineAndCharacterOfPosition(pos).line + 1);
};

const cssComments = (text: string): number[] => {
  const lines: number[] = [];
  let line = 1;
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line++;
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "'") quote = c;
    else if (c === '/' && text[i + 1] === '*') {
      lines.push(line);
      const end = text.indexOf('*/', i + 2);
      const stop = end < 0 ? text.length : end + 2;
      for (let j = i; j < stop; j++) if (text[j] === '\n') line++;
      i = stop - 1;
    }
  }
  return lines;
};

const yamlComments = (text: string): number[] => {
  const lines: number[] = [];
  text.split('\n').forEach((row, index) => {
    let quote: string | null = null;
    for (let i = 0; i < row.length; i++) {
      const c = row[i];
      const before = i === 0 ? ' ' : (row[i - 1] ?? ' ');
      if (quote) {
        if (quote === '"' && c === '\\') i++;
        else if (c === quote && quote === "'" && row[i + 1] === "'") i++;
        else if (c === quote) quote = null;
      } else if ((c === '"' || c === "'") && /[\s:[{,-]/.test(before)) quote = c;
      else if (c === '#' && /\s/.test(before)) {
        lines.push(index + 1);
        break;
      }
    }
  });
  return lines;
};

export function commentLines(file: string, text: string): number[] {
  const ext = path.extname(file);
  const lines =
    ext === '.css' ? cssComments(text) : yamlExtensions.has(ext) ? yamlComments(text) : scriptComments(file, text);
  return [...new Set(lines)].sort((a, b) => a - b);
}

const invoked = process.argv[1];
if (invoked !== undefined && path.resolve(invoked) === fileURLToPath(import.meta.url)) {
  const rootConfigs = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && scriptExtensions.has(path.extname(entry.name)))
    .map((entry) => path.join(root, entry.name));
  const files = [...folders.flatMap((folder) => walk(path.join(root, folder))), ...rootConfigs].sort();
  const found: string[] = [];
  for (const file of files) {
    for (const line of commentLines(file, fs.readFileSync(file, 'utf8'))) {
      found.push(path.relative(root, file) + ':' + line);
    }
  }
  if (found.length) {
    console.error('Comments are not allowed in this repository. Remove them from:');
    for (const where of found) console.error('  ' + where);
    process.exit(1);
  }
  console.log('no comments in ' + files.length + ' files');
}
