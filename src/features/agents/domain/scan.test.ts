import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, mkdtempSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ScanDelta, SessionScan } from '../types.js';
import { totalTokens } from './format.js';
import {
  EMPTY_SCAN,
  MAX_EVENTS,
  MAX_SUBS,
  QUIET_MS,
  applyScan,
  callLabel,
  changed,
  offsetsOf,
  parseMeta,
  parseScan,
  scanScript,
  settledOf,
} from './scan.js';

const SESSION = '11111111-2222-4333-8444-555555555555';
const T0 = Date.parse('2026-12-01T10:00:00.000Z');
const iso = (seconds: number): string => new Date(T0 + seconds * 1000).toISOString();
let seq = 0;
const uuid = (): string => '00000000-0000-4000-8000-' + String(++seq).padStart(12, '0');
interface Use {
  readonly id: string;
  readonly name: string;
  readonly input: Record<string, unknown>;
}
const usage = (input: number, output: number, read: number, write: number): Record<string, unknown> => ({
  input_tokens: input,
  cache_creation_input_tokens: write,
  cache_read_input_tokens: read,
  output_tokens: output,
  output_tokens_details: { thinking_tokens: 0 },
  iterations: [
    { input_tokens: input, output_tokens: output, cache_read_input_tokens: read, cache_creation_input_tokens: write },
  ],
});
const assistant = (
  at: number,
  msg: string,
  tokens: readonly [number, number, number, number],
  uses: readonly Use[] = [],
  model = 'claude-fable-5-2',
): string =>
  JSON.stringify({
    parentUuid: uuid(),
    isSidechain: false,
    message: {
      model,
      id: msg,
      type: 'message',
      role: 'assistant',
      content: uses.length
        ? uses.map((u) => ({ type: 'tool_use', id: u.id, name: u.name, input: u.input, caller: { type: 'direct' } }))
        : [{ type: 'text', text: 'Working on it, "type":"tool_use","id":"fake" is only text' }],
      stop_reason: uses.length ? 'tool_use' : 'end_turn',
      usage: usage(...tokens),
    },
    requestId: 'req_1',
    type: 'assistant',
    uuid: uuid(),
    timestamp: iso(at),
    sessionId: SESSION,
  });
const result = (at: number, id: string, failed = false, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    parentUuid: uuid(),
    isSidechain: false,
    type: 'user',
    message: {
      role: 'user',
      content: [
        { tool_use_id: id, type: 'tool_result', content: 'output with a\ttab', ...(failed ? { is_error: true } : {}) },
      ],
    },
    uuid: uuid(),
    timestamp: iso(at),
    ...extra,
    sessionId: SESSION,
  });
const prompt = (at: number, text: string, extra: Record<string, unknown> = {}): string =>
  JSON.stringify({
    parentUuid: null,
    type: 'user',
    message: { role: 'user', content: text },
    uuid: uuid(),
    timestamp: iso(at),
    ...extra,
  });
const lines = (...rows: string[]): string => rows.map((row) => row + '\n').join('');

let home = '';
const project = (): string => join(home, 'project');
const mainFile = (): string => join(project(), SESSION + '.jsonl');
const subFile = (id: string, ext = 'jsonl'): string => join(project(), SESSION, 'subagents', 'agent-' + id + '.' + ext);
const run = (scan: SessionScan, now = T0 + 60_000): ScanDelta =>
  parseScan(
    execFileSync(
      '/bin/sh',
      ['-c', scanScript({ dir: project(), session: SESSION, offsets: offsetsOf(scan), settled: settledOf(scan, now) })],
      { encoding: 'utf8' },
    ),
  );
const read = (scan: SessionScan = EMPTY_SCAN): SessionScan => applyScan(scan, run(scan));

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lv-agents-'));
  mkdirSync(join(project(), SESSION, 'subagents'), { recursive: true });
  writeFileSync(
    mainFile(),
    lines(
      JSON.stringify({ type: 'file-history-snapshot', snapshot: { timestamp: '2020-01-01T00:00:00.000Z' } }),
      prompt(0, 'Fix the "minicart" total'),
      prompt(1, '<command-name>/clear</command-name>'),
      prompt(1, 'Caveat written by the app', { isMeta: true }),
      assistant(2, 'msg_a', [3, 10, 1000, 200]),
      assistant(
        3,
        'msg_a',
        [3, 50, 1000, 200],
        [{ id: 'toolu_read', name: 'Read', input: { file_path: '/Users/me/apps/store/react/Minicart.tsx' } }],
      ),
      result(4, 'toolu_read'),
      assistant(
        5,
        'msg_b',
        [4, 60, 2000, 0],
        [
          { id: 'toolu_bash', name: 'Bash', input: { command: 'npm test', description: 'Run the tests' } },
          {
            id: 'toolu_agent',
            name: 'Agent',
            input: {
              description: 'Map the checkout',
              subagent_type: 'Explore',
              prompt: 'Find where the total is added',
            },
          },
        ],
      ),
      result(6, 'toolu_bash', true),
      result(20, 'toolu_agent', false, {
        toolUseResult: { status: 'completed', prompt: 'Find', agentId: 'aaa111', totalTokens: 900 },
      }),
      assistant(
        21,
        'msg_c',
        [5, 70, 3000, 100],
        [{ id: 'toolu_bg', name: 'Agent', input: { description: 'Write the fix', subagent_type: 'general-purpose' } }],
      ),
      result(22, 'toolu_bg', false, { toolUseResult: { isAsync: true, status: 'async_launched', agentId: 'bbb222' } }),
    ),
  );
  writeFileSync(
    subFile('aaa111', 'meta.json'),
    JSON.stringify({
      agentType: 'Explore',
      description: 'Map the checkout',
      toolUseId: 'toolu_agent',
      model: 'claude-haiku-5-5',
      finished: true,
      spawnDepth: 1,
    }),
  );
  writeFileSync(
    subFile('aaa111'),
    lines(
      prompt(7, 'Find where the total is added', { isSidechain: true, agentId: 'aaa111' }),
      assistant(8, 'msg_s1', [2, 20, 0, 500], [{ id: 'toolu_grep', name: 'Grep', input: { pattern: 'total' } }], 'm'),
      result(9, 'toolu_grep'),
      assistant(19, 'msg_s2', [2, 30, 500, 10], [], 'claude-haiku-5-5'),
    ),
  );
  writeFileSync(
    subFile('bbb222', 'meta.json'),
    JSON.stringify({ agentType: 'general-purpose', description: 'Write the fix', toolUseId: 'toolu_bg', model: '' }),
  );
  writeFileSync(
    subFile('bbb222'),
    lines(
      assistant(
        23,
        'msg_w1',
        [1, 5, 10, 20],
        [{ id: 'toolu_edit', name: 'Edit', input: { file_path: '/a/b/c.ts', old_string: 'x'.repeat(900) } }],
      ),
    ),
  );
  utimesSync(subFile('aaa111'), 1000, 1000);
  utimesSync(subFile('bbb222'), 2000, 2000);
});
afterEach(() => {
  if (home) rmSync(home, { recursive: true, force: true });
});

describe('scanScript, run under /bin/sh against a folder like the one Claude Code writes', () => {
  it('reads the session and its sub-agents and remembers how far it got in each file', () => {
    const scan = read();
    expect(offsetsOf(scan)).toEqual({
      main: statSync(mainFile()).size,
      aaa111: statSync(subFile('aaa111')).size,
      bbb222: statSync(subFile('bbb222')).size,
    });
    expect(scan.subCount).toBe(2);
    expect([scan.main.firstAt, scan.main.lastAt]).toEqual([T0, T0 + 22_000]);
    expect([scan.main.model, scan.subs.aaa111?.model, scan.subs.bbb222?.model]).toEqual([
      'claude-fable-5-2',
      'claude-haiku-5-5',
      'claude-fable-5-2',
    ]);
  });
  it('counts the tokens of a message once, with its last numbers, however many lines it has', () => {
    const scan = read();
    expect(scan.main.sum).toEqual({ input: 7, output: 110, cacheRead: 3000, cacheWrite: 200 });
    expect(scan.main.pending).toEqual({
      id: 'msg_c',
      tokens: { input: 5, output: 70, cacheRead: 3000, cacheWrite: 100 },
    });
    expect(totalTokens(scan.subs.aaa111?.sum ?? scan.main.sum)).toBe(522);
    expect(scan.subs.aaa111?.pending?.tokens).toEqual({ input: 2, output: 30, cacheRead: 500, cacheWrite: 10 });
  });
  it('lists the tool calls with what they were for and how they ended', () => {
    const scan = read();
    expect(scan.main.calls.map((c) => [c.id, c.tool, c.label, c.status, c.at, c.endedAt])).toEqual([
      ['toolu_read', 'Read', 'react/Minicart.tsx', 'ok', T0 + 3000, T0 + 4000],
      ['toolu_bash', 'Bash', 'Run the tests', 'error', T0 + 5000, T0 + 6000],
      ['toolu_agent', 'Agent', 'Map the checkout', 'ok', T0 + 5000, T0 + 20_000],
      ['toolu_bg', 'Agent', 'Write the fix', 'ok', T0 + 21_000, T0 + 22_000],
    ]);
    expect(scan.main.tools).toEqual({ Read: 1, Bash: 1, Agent: 2 });
    expect(scan.subs.bbb222?.calls).toEqual([
      { id: 'toolu_edit', tool: 'Edit', label: 'b/c.ts', at: T0 + 23_000, status: 'pending', endedAt: null },
    ]);
  });
  it('keeps what you asked and leaves out commands and notes of the app', () => {
    expect(read().main.prompts).toEqual([{ at: T0, text: 'Fix the "minicart" total' }]);
    expect(read().subs.aaa111?.prompts).toEqual([{ at: T0 + 7000, text: 'Find where the total is added' }]);
  });
  it('reads what each sub-agent is and how the session saw it end', () => {
    const scan = read();
    expect(scan.metas).toEqual({
      aaa111: {
        type: 'Explore',
        task: 'Map the checkout',
        model: 'claude-haiku-5-5',
        callId: 'toolu_agent',
        finished: true,
      },
      bbb222: { type: 'general-purpose', task: 'Write the fix', model: '', callId: 'toolu_bg', finished: false },
    });
    expect(scan.results).toEqual({
      aaa111: { at: T0 + 20_000, status: 'completed', failed: false },
      bbb222: { at: T0 + 22_000, status: 'async_launched', failed: false },
    });
  });
  it('reads only what was added since the last time, and never a line that is still being written', () => {
    const first = read();
    expect(changed(first, run(first))).toBe(false);
    const half = assistant(31, 'msg_d', [9, 9, 9, 9]);
    appendFileSync(
      mainFile(),
      lines(assistant(30, 'msg_c', [5, 90, 3000, 100]), result(30, 'toolu_edit')) + half.slice(0, 300),
    );
    const delta = run(first),
      second = applyScan(first, delta);
    expect(delta.files.map((f) => f.label)).toEqual(['main']);
    expect(second.main.offset).toBe(statSync(mainFile()).size - 300);
    expect(second.main.sum).toEqual(first.main.sum);
    expect(second.main.pending?.tokens.output).toBe(90);
    expect(second.main.lastAt).toBe(T0 + 30_000);
    expect(second.main.calls.length).toBe(4);
    appendFileSync(mainFile(), half.slice(300) + '\n');
    const third = read(second);
    expect(third.main.offset).toBe(statSync(mainFile()).size);
    expect(third.main.sum).toEqual({ input: 12, output: 200, cacheRead: 6000, cacheWrite: 300 });
    expect(third.main.pending?.id).toBe('msg_d');
    expect(third.main.firstAt).toBe(T0);
  });
  it('reads again what a sub-agent is until it has finished, and its file when it grows', () => {
    const first = read();
    writeFileSync(
      subFile('bbb222', 'meta.json'),
      JSON.stringify({ agentType: 'general-purpose', description: 'Write the fix', finished: true }),
    );
    appendFileSync(subFile('bbb222'), lines(result(24, 'toolu_edit', true)));
    const delta = run(first),
      second = applyScan(first, delta);
    expect(Object.keys(delta.metas)).toEqual(['bbb222']);
    expect(second.metas.bbb222?.finished).toBe(true);
    expect(second.subs.bbb222?.calls[0]?.status).toBe('error');
    expect(changed(second, run(second))).toBe(false);
  });
  it('starts a file again when it got shorter than what was read', () => {
    const first = read();
    writeFileSync(subFile('bbb222'), lines(assistant(40, 'msg_new', [1, 1, 1, 1])));
    const delta = run(first),
      second = applyScan(first, delta);
    expect(delta.resets).toEqual(['bbb222']);
    expect(second.subs.bbb222?.calls).toEqual([]);
    expect(second.subs.bbb222?.pending?.id).toBe('msg_new');
    expect(second.subs.bbb222?.firstAt).toBe(T0 + 40_000);
  });
  it('keeps the latest calls of a long file and still counts every one', () => {
    const many = Array.from({ length: MAX_EVENTS + 15 }, (_, i) =>
      assistant(100 + i, 'msg_m' + i, [1, 1, 0, 0], [{ id: 'toolu_m' + i, name: 'Bash', input: { command: 'c' + i } }]),
    );
    writeFileSync(mainFile(), lines(...many));
    const scan = read();
    expect(scan.main.tools).toEqual({ Bash: MAX_EVENTS + 15 });
    expect(scan.main.calls.length).toBe(MAX_EVENTS);
    expect(scan.main.calls[0]?.label).toBe('c15');
    expect(totalTokens(scan.main.sum) + totalTokens(scan.main.pending?.tokens ?? scan.main.sum)).toBeGreaterThan(0);
    expect(scan.main.sum.input + (scan.main.pending?.tokens.input ?? 0)).toBe(MAX_EVENTS + 15);
  });
  it('looks at the most recent sub-agents only and says how many there are', () => {
    for (let i = 0; i < MAX_SUBS + 3; i++) {
      writeFileSync(subFile('old' + i), lines(assistant(50, 'msg_o' + i, [1, 1, 1, 1])));
      utimesSync(subFile('old' + i), 100 + i, 100 + i);
    }
    const scan = read();
    expect(scan.subCount).toBe(MAX_SUBS + 5);
    expect(Object.keys(scan.subs).length).toBe(MAX_SUBS);
    expect(Object.keys(scan.subs)).toContain('bbb222');
    expect(Object.keys(scan.subs)).not.toContain('old0');
  });
  it('answers with nothing for a folder, a session or sub-agents that do not exist', () => {
    const none = (dir: string, session: string): ScanDelta =>
      parseScan(
        execFileSync('/bin/sh', ['-c', scanScript({ dir, session, offsets: {}, settled: [] })], { encoding: 'utf8' }),
      );
    expect(changed(EMPTY_SCAN, none(join(home, 'missing'), SESSION))).toBe(false);
    expect(changed(EMPTY_SCAN, none(project(), 'aaaaaaaa-0000-4000-8000-000000000000'))).toBe(false);
    rmSync(join(project(), SESSION), { recursive: true, force: true });
    const alone = applyScan(EMPTY_SCAN, none(project(), SESSION));
    expect([alone.subCount, Object.keys(alone.subs), alone.main.calls.length]).toEqual([0, [], 4]);
  });
});

describe('scanScript', () => {
  it('quotes the folder and takes only ids and offsets it can trust', () => {
    const script = scanScript({
      dir: "/Users/it's me/.claude/projects/-a",
      session: SESSION,
      offsets: { main: 120, 'a"; rm -rf /': 5, abc: -4, ok_1: 77 },
      settled: ['ok_1', "x'y"],
    });
    expect(script.split('\n')[0]).toBe("cd '/Users/it'\\''s me/.claude/projects/-a' 2>/dev/null || exit 0");
    expect(script).toContain('    main) echo 120 ;;\n    ok_1) echo 77 ;;\n    *) echo 0 ;;');
    expect(script).toContain('    ok_1) return 0 ;;');
    expect(script).not.toContain('rm -rf');
    expect(script).not.toContain("x'y");
    expect(scanScript({ dir: '/p', session: '$(reboot)', offsets: {}, settled: [] })).toContain('\nS=none\n');
  });
  it('only reads: it has no command that writes, moves or removes', () => {
    const script = scanScript({ dir: '/p', session: SESSION, offsets: {}, settled: [] });
    const from = script.indexOf("'\nfunction stamp"),
      to = script.indexOf("}'\n", from),
      shell = script.slice(0, from) + script.slice(to + 2),
      program = script.slice(from + 1, to + 1);
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    expect(shell).not.toMatch(/(^|[\s;|&(])(rm|mv|cp|tee|touch|mkdir|chmod|ln|dd|sed -i)\s/m);
    expect(shell.replace(/2>\/dev\/null/g, '')).not.toContain('>');
    expect(program).not.toMatch(/system\(|getline|close\(|print[^\n]*>|\|\s*"/);
    expect(program).not.toContain("'");
  });
});

describe('parseScan and parseMeta', () => {
  it('ignores rows before a file, files with a name that is not an id, and empty output', () => {
    expect(parseScan('U\t' + iso(1) + '\tx\tBash\t{}\n@file\tbad name\t10\t\t\t\nN\tBash\t3\n').files).toEqual([]);
    expect(parseScan(null)).toEqual({ session: '', subs: null, metas: {}, files: [], resets: [] });
  });
  it('reads a description that is not JSON as an agent it knows nothing about', () => {
    expect(parseMeta('{"agentType":"Explore","descr')).toEqual({
      type: '',
      task: '',
      model: '',
      callId: '',
      finished: false,
    });
    expect(
      parseMeta('{"agentType":7,"description":" two\\n lines ","pickedEffortModel":"m","finished":"yes"}'),
    ).toEqual({ type: '', task: 'two lines', model: 'm', callId: '', finished: false });
  });
});

describe('callLabel', () => {
  it('prefers what the call says it is for, then its command, file or search', () => {
    expect(callLabel('{"command":"npm test","description":"Run the tests"}')).toBe('Run the tests');
    expect(callLabel('{"command":"git status --short"}')).toBe('git status --short');
    expect(callLabel('{"file_path":"/Users/me/apps/store/manifest.json","limit":5}')).toBe('store/manifest.json');
    expect(callLabel('{"pattern":"total\\\\(","glob":"*.ts"}')).toBe('total\\(');
  });
  it('reads an input that was cut, falls back to its first text and may have none', () => {
    expect(callLabel('{"url":"https://example.com/a/very/long/pa')).toBe('https://example.com/a/very/long/pa');
    expect(callLabel('{"todos":[{"content":"Write the test"')).toBe('Write the test');
    expect(callLabel('{"count":3}')).toBe('');
    expect(callLabel('')).toBe('');
  });
});

describe('settledOf', () => {
  it('names the sub-agents that finished or have been quiet for a long time', () => {
    const scan = read();
    expect(settledOf(scan, T0 + 60_000)).toEqual(['aaa111']);
    expect(settledOf(scan, T0 + 23_000 + QUIET_MS + 1).sort()).toEqual(['aaa111', 'bbb222']);
  });
});
