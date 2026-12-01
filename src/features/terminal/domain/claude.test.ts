import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  PRELOAD,
  SCRUB_CLAUDE_ENV,
  claudeCommand,
  claudeProjectDir,
  historyScript,
  parseHistory,
  termScript,
} from './claude.js';

const runHistory = (dir: string): string => execFileSync('/bin/sh', ['-c', historyScript(dir)], { encoding: 'utf8' });

describe('claudeCommand', () => {
  it('always keeps vtex deploy away from the agent', () => {
    expect(claudeCommand()).toBe("claude --disallowedTools 'Bash(vtex deploy *)' 'Bash(vtex deploy)'");
  });
  it('continues the last conversation', () => {
    expect(claudeCommand({ resume: true }).startsWith('claude --continue --disallowedTools')).toBe(true);
  });
  it('names a new conversation with its session id', () => {
    expect(claudeCommand({ sessionId: '11111111-2222-4333-8444-555555555555' })).toBe(
      "claude --disallowedTools 'Bash(vtex deploy *)' 'Bash(vtex deploy)' --session-id 11111111-2222-4333-8444-555555555555",
    );
  });
  it('resumes a conversation by id, which wins over the session id', () => {
    expect(claudeCommand({ resumeId: '11111111-2222-4333-8444-555555555555', sessionId: 'x' })).toBe(
      "claude --disallowedTools 'Bash(vtex deploy *)' 'Bash(vtex deploy)' --resume 11111111-2222-4333-8444-555555555555",
    );
  });
});

describe('claudeProjectDir', () => {
  it('is the folder Claude Code keeps the conversations of a working folder in', () => {
    expect(claudeProjectDir('/Users/d/', '/Volumes/SSD T7/work/retail.v2')).toBe(
      '/Users/d/.claude/projects/-Volumes-SSD-T7-work-retail-v2',
    );
  });
});

describe('historyScript and parseHistory, run under /bin/sh', () => {
  let dir = '';
  const a = '11111111-2222-4333-8444-555555555555',
    b = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    c = 'cccccccc-bbbb-4ccc-8ddd-eeeeeeeeeeee',
    d = 'dddddddd-bbbb-4ccc-8ddd-eeeeeeeeeeee';
  const line = (o: unknown): string => JSON.stringify(o);
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'lv-hist-'));
    writeFileSync(
      join(dir, a + '.jsonl'),
      [
        line({ type: 'user', message: { role: 'user', content: 'Caveat: generated' } }),
        line({ type: 'user', message: { role: 'user', content: 'Fix the "minicart" \\ total' } }),
        line({ type: 'ai-title', aiTitle: 'Old title', sessionId: a }),
        line({ type: 'ai-title', aiTitle: 'Minicart "total" fix', sessionId: a }),
      ].join('\n') + '\n',
    );
    writeFileSync(
      join(dir, b + '.jsonl'),
      line({ type: 'user', message: { role: 'user', content: 'Revisa   el header\ncon cuidado ' + 'x'.repeat(400) } }) +
        '\n',
    );
    writeFileSync(
      join(dir, c + '.jsonl'),
      [
        line({ type: 'custom-title', customTitle: 'My own name', sessionId: c }),
        line({ type: 'ai-title', aiTitle: 'AI name', sessionId: c }),
      ].join('\n') + '\n',
    );
    writeFileSync(join(dir, d + '.jsonl'), line({ type: 'file-history-snapshot' }) + '\n');
    writeFileSync(join(dir, 'notes.txt'), 'not a conversation');
    utimesSync(join(dir, a + '.jsonl'), 1000, 1000);
    utimesSync(join(dir, b + '.jsonl'), 3000, 3000);
    utimesSync(join(dir, c + '.jsonl'), 2000, 2000);
  });
  afterAll(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
  });

  it('lists the newest first and leaves out empty conversations and other files', () => {
    const items = parseHistory(runHistory(dir));
    expect(items.map((i) => i.id)).toEqual([b, c, a]);
    expect(items.map((i) => i.at)).toEqual([3000000, 2000000, 1000000]);
  });
  it('names each conversation', () => {
    const items = parseHistory(runHistory(dir));
    expect(items[1]?.title).toBe('My own name');
    expect(items[2]?.title).toBe('Minicart "total" fix');
    const first = items[0]?.title ?? '';
    expect(first.startsWith('Revisa el header con cuidado xxx')).toBe(true);
    expect(first.length).toBeLessThanOrEqual(140);
  });
  it('gives an empty list for a folder that does not exist', () => {
    expect(parseHistory(runHistory(join(dir, 'missing')))).toEqual([]);
  });
});

describe('parseHistory', () => {
  const id = '11111111-2222-4333-8444-555555555555';
  it('drops a cut escape at the end of a title', () => {
    expect(parseHistory('@@\t' + id + '\t5\n"type":"ai-title","aiTitle":"Half \\u00"')).toEqual([
      { id, at: 5000, title: 'Half' },
    ]);
    expect(parseHistory('@@\t' + id + '\t5\n"role":"user","content":"ends with \\')).toEqual([
      { id, at: 5000, title: 'ends with' },
    ]);
  });
  it('keeps a title that is not valid JSON as it was written', () => {
    expect(parseHistory('@@\t' + id + '\t1\n"type":"custom-title","customTitle":"bad \\x escape"')).toEqual([
      { id, at: 1000, title: 'bad \\x escape' },
    ]);
  });
  it('ignores lines before the first conversation, ids that are not uuids and empty output', () => {
    expect(parseHistory('"role":"user","content":"orphan\n@@\tnot-a-uuid\t1\n"role":"user","content":"x')).toEqual([]);
    expect(parseHistory(null)).toEqual([]);
    expect(parseHistory('')).toEqual([]);
  });
  it('reads a missing time as zero', () => {
    expect(parseHistory('@@\t' + id + '\n"role":"user","content":"hello')).toEqual([{ id, at: 0, title: 'hello' }]);
  });
});

describe('termScript', () => {
  it('exports the environment and starts the command in the folder, then a login shell', () => {
    const sc = termScript({
      cwd: "/Volumes/SSD T7/it's/app",
      shell: '/bin/zsh',
      path: '/opt/homebrew/bin:/usr/bin',
      preload: '/Users/a b/.lazyvtex/term/preload.cjs',
      vtexHome: '/Users/a b/.lazyvtex/envs/qa',
      command: claudeCommand(),
    }).split('\n');
    expect(sc[1]).toBe('export PATH=/opt/homebrew/bin:/usr/bin":$HOME/.local/bin:$HOME/.claude/local"');
    expect(sc[2]).toBe(
      'export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require \\"/Users/a b/.lazyvtex/term/preload.cjs\\""',
    );
    expect(sc[3]).toBe("export LAZYVTEX_VTEX_HOME='/Users/a b/.lazyvtex/envs/qa'");
    expect(sc[4]).toBe('export LAZYVTEX_SHELL=/bin/zsh');
    expect(sc[5]).toBe("export LAZYVTEX_DIR='/Volumes/SSD T7/it'\\''s/app'");
    expect(sc[6]).toBe(SCRUB_CLAUDE_ENV);
    expect(sc[7]).toMatch(
      /^exec "\$LAZYVTEX_SHELL" -lc 'cd -- "\$LAZYVTEX_DIR" 2>\/dev\/null \|\| echo "LazyVtex: could not open .*"; trap : INT; claude --disallowedTools .*; trap - INT; exec "\$LAZYVTEX_SHELL" -i'$/,
    );
    expect(sc.length).toBe(8);
  });
  it('without options uses the default shell and no login of its own', () => {
    const bare = termScript({});
    expect(bare.includes('unset LAZYVTEX_VTEX_HOME')).toBe(true);
    expect(bare.includes('export LAZYVTEX_SHELL="${SHELL:-/bin/sh}"')).toBe(true);
    expect(bare.includes('NODE_OPTIONS')).toBe(false);
    expect(bare.includes('PATH=')).toBe(false);
    expect(bare.endsWith('exec "$LAZYVTEX_SHELL" -lc \'exec "$LAZYVTEX_SHELL" -i\'')).toBe(true);
  });
  it('starts Claude Code without the variables of a Claude Code that opened the app, so it saves its conversation', () => {
    const home = mkdtempSync(join(tmpdir(), 'lv-scrub-'));
    try {
      const out = execFileSync('/bin/sh', ['-c', termScript({ shell: '/bin/sh', command: '/usr/bin/env; exit 0' })], {
        encoding: 'utf8',
        env: {
          PATH: '/usr/bin:/bin',
          HOME: home,
          KEEP_ME: 'yes',
          CLAUDECODE: '1',
          CLAUDE_CODE_CHILD_SESSION: '1',
          CLAUDE_CODE_SESSION_ID: 'parent',
          CLAUDE_PID: '42',
          ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
        },
      });
      const names = out.split('\n').map((line) => line.split('=')[0]);
      expect(names).toContain('KEEP_ME');
      expect(names.filter((n) => /^(CLAUDECODE|CLAUDE_|ANTHROPIC_)/.test(n ?? ''))).toEqual([]);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
  it('sets no trap for fish', () => {
    expect(termScript({ shell: '/opt/homebrew/bin/fish', command: 'claude' }).includes('trap')).toBe(false);
  });
  it('escapes the characters of the preload path that the shell would read', () => {
    expect(termScript({ preload: '/a"b$c`d\\e.cjs' }).split('\n')[1]).toBe(
      'export NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require \\"/a\\\\\\"b\\\\\\$c\\\\\\`d\\\\\\\\e.cjs\\""',
    );
  });
});

describe('PRELOAD', () => {
  it('is a script that parses', () => {
    expect(() => new Function(PRELOAD)).not.toThrow();
  });
  it('keeps its exact bytes', () => {
    expect(PRELOAD.length).toBe(1383);
    expect(createHash('sha256').update(PRELOAD).digest('hex')).toBe(
      'ddb292ec5e92264925d03bead917cc2cb7d5ac8ecfa5dd10a20c36cf844c2f98',
    );
  });
});
