import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export interface BoundaryReport {
  readonly modules: number;
  readonly imports: number;
  readonly violations: readonly string[];
  readonly cycles: readonly string[];
}

type Layer = 'shared' | 'platform' | 'ui' | 'feature' | 'kernel' | 'composition' | 'entry';

const extensions = ['.ts', '.js', '.mjs', '.cjs'];
const composition = ['app/boot', 'app/shortcuts', 'app/test-hooks', 'app/wiring'];
const entry = 'main';
const kernelState = 'app/state';

const walk = (dir: string): string[] =>
  fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((item) => {
      const full = path.join(dir, item.name);
      if (item.isDirectory()) return walk(full);
      const ext = path.extname(item.name);
      return extensions.includes(ext) && !item.name.endsWith('.test.ts') ? [full] : [];
    });

const featureOf = (id: string): string | null => (id.startsWith('features/') ? (id.split('/')[1] ?? null) : null);
const unitOf = (id: string): string => {
  const feature = featureOf(id);
  return feature ? 'features/' + feature : id;
};

const layerOf = (id: string): Layer | null => {
  if (id === entry) return 'entry';
  const top = id.split('/')[0];
  if (top === 'shared' || top === 'platform' || top === 'ui') return top;
  if (top === 'features') return 'feature';
  if (top === 'app') return id.startsWith('app/shell/') || composition.includes(id) ? 'composition' : 'kernel';
  return null;
};

const ruleFor = (from: string, to: string): string | null => {
  const a = layerOf(from),
    b = layerOf(to);
  if (a === null || b === null) return null;
  if (b === 'entry') return 'nothing may import ' + entry;
  const fa = featureOf(from),
    fb = featureOf(to);
  if (b === 'feature' && fa !== fb && !to.endsWith('/index')) {
    return 'code outside features/' + fb + ' must import it through features/' + fb + '/index';
  }
  switch (a) {
    case 'shared':
      return b === 'shared' ? null : 'shared/ imports only shared/';
    case 'platform':
      return b === 'shared' || b === 'platform' ? null : 'platform/ imports only shared/ and platform/';
    case 'ui':
      return b === 'shared' || b === 'ui' ? null : 'ui/ imports only shared/ and ui/';
    case 'kernel':
      return ['shared', 'platform', 'ui', 'kernel'].includes(b)
        ? null
        : 'the app kernel imports no feature and no shell';
    case 'feature':
      return ['shared', 'platform', 'ui', 'kernel', 'feature'].includes(b)
        ? null
        : 'features import no app/shell, app/boot, app/shortcuts, app/test-hooks or app/wiring';
    default:
      return null;
  }
};

interface Specifier {
  readonly text: string;
  readonly augments: boolean;
  readonly computed: boolean;
}

const specifiersOf = (source: ts.SourceFile): Specifier[] => {
  const found: Specifier[] = [];
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      found.push({ text: node.moduleSpecifier.text, augments: false, computed: false });
    } else if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
      const argument = node.arguments[0];
      if (argument && ts.isStringLiteralLike(argument)) {
        found.push({ text: argument.text, augments: false, computed: false });
      } else {
        found.push({ text: argument ? argument.getText(source) : '', augments: false, computed: true });
      }
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      found.push({ text: node.argument.literal.text, augments: false, computed: false });
    } else if (ts.isModuleDeclaration(node) && ts.isStringLiteral(node.name)) {
      found.push({ text: node.name.text, augments: true, computed: false });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
};

const augmentationRule = (from: string, to: string): string | null => {
  if (to !== kernelState) return 'only ' + kernelState + ' may be augmented';
  if (layerOf(from) === 'kernel' || from.endsWith('/state')) return null;
  return 'outside the kernel, a state slice is declared in a module named state.ts';
};

const stronglyConnected = (nodes: readonly string[], next: (node: string) => readonly string[]): string[][] => {
  let index = 0;
  const order = new Map<string, number>(),
    low = new Map<string, number>(),
    stack: string[] = [],
    onStack = new Set<string>(),
    out: string[][] = [];
  const lowOf = (node: string): number => low.get(node) ?? Infinity;
  const connect = (node: string): void => {
    order.set(node, index);
    low.set(node, index);
    index++;
    stack.push(node);
    onStack.add(node);
    for (const to of next(node)) {
      if (!order.has(to)) {
        connect(to);
        low.set(node, Math.min(lowOf(node), lowOf(to)));
      } else if (onStack.has(to)) low.set(node, Math.min(lowOf(node), order.get(to) ?? Infinity));
    }
    if (low.get(node) !== order.get(node)) return;
    const group: string[] = [];
    for (let member = stack.pop(); member !== undefined; member = stack.pop()) {
      onStack.delete(member);
      group.push(member);
      if (member === node) break;
    }
    if (group.length > 1 || next(node).includes(node)) out.push(group.sort());
  };
  for (const node of nodes) if (!order.has(node)) connect(node);
  return out.sort((a, b) => ((a[0] ?? '') < (b[0] ?? '') ? -1 : 1));
};

const cyclePath = (group: readonly string[], next: (node: string) => readonly string[]): string[] => {
  const members = new Set(group);
  const start = group[0];
  if (start === undefined) return [];
  const previous = new Map<string, string>();
  const queue = [start];
  for (let at = queue.shift(); at !== undefined; at = queue.shift()) {
    for (const to of next(at)) {
      if (!members.has(to)) continue;
      if (to === start) {
        const route = [at];
        for (let back = previous.get(at); back !== undefined; back = previous.get(back)) route.unshift(back);
        return [...route, start];
      }
      if (!previous.has(to) && to !== start) {
        previous.set(to, at);
        queue.push(to);
      }
    }
  }
  return [...group, start];
};

export function checkBoundaries(srcDir: string): BoundaryReport {
  const idOf = (file: string): string => {
    const rel = path.relative(srcDir, file).split(path.sep).join('/');
    return rel.slice(0, rel.length - path.extname(rel).length);
  };
  const files = walk(srcDir);
  const ids = new Map(files.map((file) => [idOf(file), file]));
  const resolve = (file: string, text: string): string => {
    const base = path.resolve(path.dirname(file), text);
    const stripped = extensions.includes(path.extname(base)) ? base.slice(0, -path.extname(base).length) : base;
    const target = idOf(stripped + '.js');
    return ids.has(target) || !ids.has(target + '.d') ? target : target + '.d';
  };
  const edges = new Map<string, string[]>();
  const violations: string[] = [];

  for (const [id, file] of ids) {
    if (layerOf(id) === null) violations.push('src/' + id + ' is outside the known layers');
    if (path.extname(file) !== '.ts') {
      violations.push('src/' + id + path.extname(file) + ' is JavaScript: the source is TypeScript only');
    }
    const source = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.ES2022, true);
    const targets: string[] = [];
    for (const specifier of specifiersOf(source)) {
      if (specifier.computed) {
        violations.push(
          'src/' +
            id +
            ' has a dynamic import with a computed specifier, which cannot be checked: import(' +
            specifier.text +
            ')',
        );
        continue;
      }
      if (!specifier.text.startsWith('.')) continue;
      const target = resolve(file, specifier.text);
      const verb = specifier.augments ? ' augments ' : ' imports ';
      if (!ids.has(target)) {
        violations.push('src/' + id + verb + specifier.text + ', which does not exist');
        continue;
      }
      const reason = specifier.augments ? augmentationRule(id, target) : null;
      if (reason) violations.push('src/' + id + verb + 'src/' + target + ': ' + reason);
      targets.push(target);
    }
    for (const statement of source.statements) {
      if (!ts.isExportDeclaration(statement) || !featureOf(id) || !id.endsWith('/index')) continue;
      if (!statement.moduleSpecifier || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
      const target = resolve(file, statement.moduleSpecifier.text);
      if (ids.has(target) && featureOf(target) !== featureOf(id)) {
        violations.push('src/' + id + ' re-exports src/' + target + ' from another feature');
      }
    }
    edges.set(id, [...new Set(targets)]);
  }

  for (const [from, targets] of edges) {
    for (const to of targets) {
      const reason = ruleFor(from, to);
      if (reason) violations.push('src/' + from + ' → src/' + to + ': ' + reason);
    }
  }

  const nextOf = (id: string): readonly string[] => edges.get(id) ?? [];
  const cycles: string[] = [];
  for (const group of stronglyConnected([...ids.keys()].sort(), nextOf)) {
    const route = cyclePath(group, nextOf).map((id) => 'src/' + id);
    cycles.push('among ' + group.length + (group.length === 1 ? ' module: ' : ' modules: ') + route.join(' → '));
  }

  const units = [...new Set([...ids.keys()].map(unitOf))].sort();
  const unitEdges = new Map<string, string[]>(units.map((unit) => [unit, []]));
  const witness = new Map<string, string>();
  for (const [from, targets] of edges) {
    for (const to of targets) {
      const a = unitOf(from),
        b = unitOf(to);
      if (a === b) continue;
      const list = unitEdges.get(a);
      if (list && !list.includes(b)) list.push(b);
      if (!witness.has(a + ' ' + b)) witness.set(a + ' ' + b, 'src/' + from + ' → src/' + to);
    }
  }
  const unitNext = (unit: string): readonly string[] => unitEdges.get(unit) ?? [];
  for (const group of stronglyConnected(units, unitNext)) {
    if (!group.some((unit) => featureOf(unit + '/index'))) continue;
    const route = cyclePath(group, unitNext);
    const proof = route.slice(1).map((unit, i) => witness.get(route[i] + ' ' + unit) ?? '?');
    cycles.push('between ' + group.join(', ') + ': ' + route.join(' → ') + ' (' + proof.join(', ') + ')');
  }

  return {
    modules: ids.size,
    imports: [...edges.values()].reduce((n, list) => n + list.length, 0),
    violations,
    cycles,
  };
}

const invoked = process.argv[1];
if (invoked !== undefined && path.resolve(invoked) === fileURLToPath(import.meta.url)) {
  const report = checkBoundaries(path.resolve(import.meta.dirname, '..', 'src'));
  for (const violation of report.violations) console.error('violation: ' + violation);
  for (const cycle of report.cycles) console.error('cycle: ' + cycle);
  const summary =
    'boundaries: ' +
    report.modules +
    ' modules, ' +
    report.imports +
    ' imports, ' +
    (report.violations.length || 'no') +
    ' violations, ' +
    (report.cycles.length || 'no') +
    ' cycles';
  if (report.violations.length || report.cycles.length) {
    console.error(summary);
    process.exit(1);
  }
  console.log(summary);
}
