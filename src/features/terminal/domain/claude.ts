import type { HistoryItem } from '../../../app/state.js';
import { quoteArg } from '../../../shared/shell.js';
import type { ClaudeCommandOptions, TermScriptOptions } from '../types.js';

interface HistoryDraft {
  readonly id: string;
  readonly at: number;
  custom: string;
  ai: string;
  prompt: string;
}
export function claudeCommand(o: ClaudeCommandOptions = {}): string {
  return (
    'claude' +
    (o.resume ? ' --continue' : '') +
    ' --disallowedTools ' +
    quoteArg('Bash(vtex deploy *)') +
    ' ' +
    quoteArg('Bash(vtex deploy)') +
    (o.resumeId ? ' --resume ' + quoteArg(o.resumeId) : o.sessionId ? ' --session-id ' + quoteArg(o.sessionId) : '')
  );
}
export function claudeProjectDir(home: string, cwd: string): string {
  return String(home).replace(/\/+$/, '') + '/.claude/projects/' + String(cwd).replace(/[^A-Za-z0-9]/g, '-');
}
const HISTORY_LOOP = `/bin/ls -t | /usr/bin/grep '[.]jsonl$' | /usr/bin/head -n 60 | while IFS= read -r f; do
  printf '@@\t%s\t%s\n' "$(/usr/bin/basename "$f" .jsonl)" "$(/usr/bin/stat -c %Y "$f" 2>/dev/null || /usr/bin/stat -f %m "$f")"
  /usr/bin/grep -E -o '"type":"custom-title","[A-Za-z]+":"([^"\\\\]|\\\\.)*"' "$f" | /usr/bin/tail -n 1
  /usr/bin/grep -E -o '"type":"ai-title","[A-Za-z]+":"([^"\\\\]|\\\\.)*"' "$f" | /usr/bin/tail -n 1
  /usr/bin/grep -E -o '"role":"user","content":"([^"\\\\]|\\\\.){1,200}' "$f" | /usr/bin/grep -v -E 'content":"(<|Caveat)' | /usr/bin/head -n 1
done`;
export function historyScript(dir: string): string {
  return 'cd ' + quoteArg(dir) + ' 2>/dev/null || exit 0\n' + HISTORY_LOOP;
}
export function parseHistory(out: string | null | undefined): HistoryItem[] {
  const items: HistoryDraft[] = [];
  let cur: HistoryDraft | null = null;
  const str = (raw: string): string => {
    let s = raw;
    const tail = s.match(/\\+$/);
    if (tail && tail[0].length % 2) s = s.slice(0, -1);
    s = s.replace(/\\u[0-9a-fA-F]{0,3}$/, '');
    try {
      const v: unknown = JSON.parse('"' + s + '"');
      return typeof v === 'string' ? v : s;
    } catch {
      return s;
    }
  };
  for (const line of String(out || '').split('\n')) {
    if (line.startsWith('@@\t')) {
      const [, id, t] = line.split('\t');
      cur = { id: id ?? '', at: (Number(t) || 0) * 1000, custom: '', ai: '', prompt: '' };
      items.push(cur);
      continue;
    }
    if (!cur) continue;
    const m = line.match(/^"type":"(custom-title|ai-title)","[A-Za-z]+":"(.*)"$/);
    if (m) {
      if (m[1] === 'custom-title') cur.custom = str(m[2] ?? '');
      else cur.ai = str(m[2] ?? '');
      continue;
    }
    if (line.startsWith('"role":"user","content":"')) cur.prompt = str(line.slice(25));
  }
  return items
    .filter((i) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(i.id))
    .map((i) => ({
      id: i.id,
      at: i.at,
      title: (i.custom || i.ai || i.prompt).replace(/\s+/g, ' ').trim().slice(0, 140),
    }))
    .filter((i) => i.title);
}
export const SCRUB_CLAUDE_ENV =
  "unset $(/usr/bin/env | /usr/bin/awk -F= '/^(CLAUDECODE|CLAUDE_|ANTHROPIC_)[A-Za-z0-9_]*=/ { print $1 }') 2>/dev/null";
export function termScript(o: TermScriptOptions): string {
  const fish = /(^|\/)fish$/.test(o.shell || '');
  const lines = ['export TERM=xterm-256color COLORTERM=truecolor TERM_PROGRAM=LazyVtex'];
  if (o.path) lines.push('export PATH=' + quoteArg(o.path) + '":$HOME/.local/bin:$HOME/.claude/local"');
  if (o.preload)
    lines.push(
      'export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require \\"' +
        String(o.preload).replace(/(["\\$`])/g, '\\\\\\$1') +
        '\\""',
    );
  lines.push(o.vtexHome ? 'export LAZYVTEX_VTEX_HOME=' + quoteArg(o.vtexHome) : 'unset LAZYVTEX_VTEX_HOME');
  lines.push('export LAZYVTEX_SHELL=' + (o.shell ? quoteArg(o.shell) : '"${SHELL:-/bin/sh}"'));
  if (o.cwd) lines.push('export LAZYVTEX_DIR=' + quoteArg(o.cwd));
  const inner =
    (o.cwd
      ? 'cd -- "$LAZYVTEX_DIR" 2>/dev/null || echo "LazyVtex: could not open $LAZYVTEX_DIR, so this session starts in your home folder."; '
      : '') +
    (o.command ? (fish ? '' : 'trap : INT; ') + o.command + '; ' + (fish ? '' : 'trap - INT; ') : '') +
    'exec "$LAZYVTEX_SHELL" -i';
  lines.push(SCRUB_CLAUDE_ENV);
  lines.push('exec "$LAZYVTEX_SHELL" -lc ' + quoteArg(inner));
  return lines.join('\n');
}
export const PRELOAD = [
  "'use strict';",
  'try {',
  "  const fs = require('fs'), path = require('path');",
  "  const script = process.argv[1] || '';",
  '  let real = script; try { real = fs.realpathSync(script); } catch (e) {}',
  '  const named = (p) => {',
  "    if (path.basename(p).replace(/\\.(js|cmd)$/, '') === 'vtex') return true;",
  '    let dir = path.dirname(p);',
  '    for (let i = 0; i < 5; i++) {',
  "      try { if (JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).name === 'vtex') return true; } catch (e) {}",
  '      const up = path.dirname(dir); if (up === dir) break; dir = up;',
  '    }',
  '    return false;',
  '  };',
  '  if (script && (named(script) || named(real))) {',
  "    if (process.env.CLAUDECODE && process.argv[2] === 'deploy') {",
  "      console.error('LazyVtex: vtex deploy is not something an agent runs here. Run it yourself, or use the Deploy button in LazyVtex.');",
  '      process.exit(1);',
  '    }',
  '    const home = process.env.LAZYVTEX_VTEX_HOME;',
  '    if (home) {',
  "      const own = require('os').homedir();",
  "      if (!process.env.GIT_CONFIG_GLOBAL && fs.existsSync(path.join(own, '.gitconfig'))) process.env.GIT_CONFIG_GLOBAL = path.join(own, '.gitconfig');",
  "      if (process.platform !== 'win32' && !process.env.XDG_DATA_HOME) process.env.XDG_DATA_HOME = path.join(own, '.local', 'share');",
  '      process.env.HOME = home;',
  "      if (process.platform === 'win32') process.env.USERPROFILE = home;",
  '    }',
  '  }',
  '} catch (e) {}',
  '',
].join('\n');
