import { isRecord, parseJson } from '../../../shared/json.js';
import { quoteArg } from '../../../shared/shell.js';
import type {
  FileDelta,
  FileScan,
  Prompt,
  ScanDelta,
  ScanEvent,
  ScanRequest,
  SessionScan,
  SubMeta,
  SubResult,
  TokenGroup,
  Tokens,
  ToolCall,
} from '../types.js';
import { NO_TOKENS, addTokens, cutText } from './format.js';

export const MAX_SUBS = 24;
export const MAX_EVENTS = 80;
const MAX_PROMPTS = 12;
const INPUT_CUT = 240;
const LABEL_CUT = 90;
const SAFE_ID = /^[A-Za-z0-9_-]+$/;

const SCAN_AWK = String.raw`
function stamp(line,   s, p) {
  if (match(line, /"uuid":"[0-9a-f-]*","timestamp":"[^"]*"/)) {
    s = substr(line, RSTART, RLENGTH)
    p = index(s, "\"timestamp\":\"")
    return substr(s, p + 13, length(s) - p - 13)
  }
  if (match(line, /"timestamp":"[0-9][0-9][0-9][0-9]-[^"]*"/)) return substr(line, RSTART + 13, RLENGTH - 14)
  return ""
}
function num(text, key,   p) {
  p = index(text, "\"" key "\":")
  if (!p) return 0
  return substr(text, p + length(key) + 3, 16) + 0
}
function keep(row) {
  n++
  ev[n] = row
  if (n > cap) delete ev[n - cap]
}
function commit() {
  if (!open) return
  if (!groups) { fid = gid; f1 = g1; f2 = g2; f3 = g3; f4 = g4 }
  else { mids++; s1 += g1; s2 += g2; s3 += g3; s4 += g4 }
  groups++
  open = 0
}
function assistant(line, at,   mid, m, u, rest, p, q, id, name, snip) {
  mid = ""
  if (match(line, /"id":"msg_[A-Za-z0-9_]*"/)) mid = substr(line, RSTART + 6, RLENGTH - 7)
  if (match(line, /"model":"[^"]*"/)) {
    m = substr(line, RSTART + 9, RLENGTH - 10)
    if (m !~ /^</) model = m
  }
  u = index(line, "\"usage\":{")
  if (u) {
    rest = substr(line, u, 700)
    if (!(open && mid != "" && mid == gid)) commit()
    gid = mid
    open = 1
    g1 = num(rest, "input_tokens")
    g2 = num(rest, "output_tokens")
    g3 = num(rest, "cache_read_input_tokens")
    g4 = num(rest, "cache_creation_input_tokens")
  }
  rest = line
  while ((p = index(rest, "\"type\":\"tool_use\",\"id\":\"")) > 0) {
    rest = substr(rest, p + 24)
    q = index(rest, "\"")
    id = substr(rest, 1, q - 1)
    rest = substr(rest, q)
    if (substr(rest, 1, 10) != "\",\"name\":\"") continue
    rest = substr(rest, 11)
    q = index(rest, "\"")
    name = substr(rest, 1, q - 1)
    rest = substr(rest, q)
    snip = substr(rest, 1, 10) == "\",\"input\":" ? substr(rest, 11, cut) : ""
    gsub(/\t/, " ", snip)
    cnt[name]++
    keep("U\t" at "\t" id "\t" name "\t" snip)
  }
}
function user(line, at,   err, rest, p, q, id, aid, st, snip) {
  if (index(line, "\"type\":\"tool_result\"")) {
    err = index(line, "\"is_error\":true") ? "err" : "ok"
    rest = line
    while ((p = index(rest, "\"tool_use_id\":\"")) > 0) {
      rest = substr(rest, p + 15)
      q = index(rest, "\"")
      id = substr(rest, 1, q - 1)
      rest = substr(rest, q)
      keep("R\t" at "\t" id "\t" err)
    }
    p = index(line, "\"toolUseResult\":{")
    if (p) {
      rest = substr(line, p)
      if (match(rest, /"agentId":"[A-Za-z0-9_-]*"/)) {
        aid = substr(rest, RSTART + 11, RLENGTH - 12)
        st = ""
        if (match(rest, /"status":"[A-Za-z_-]*"/)) st = substr(rest, RSTART + 10, RLENGTH - 11)
        done[++dn] = "A\t" at "\t" aid "\t" st "\t" err
      }
    }
    return
  }
  if (index(line, "\"isMeta\":true")) return
  p = index(line, "\"role\":\"user\",\"content\":\"")
  if (!p) return
  snip = substr(line, p + 25, 90)
  gsub(/\t/, " ", snip)
  if (substr(snip, 1, 1) != "<") keep("P\t" at "\t" snip)
}
function seen(line,   at) {
  at = stamp(line)
  if (at == "") return at
  if (first == "") first = at
  last = at
  return at
}
function take(line) {
  bytes += length(line) + 1
  if (index(line, "\"type\":\"assistant\"") && index(line, "\"role\":\"assistant\"")) assistant(line, seen(line))
  else if (index(line, "\"type\":\"user\"") && index(line, "\"role\":\"user\"")) user(line, seen(line))
}
{
  if (NR > 1) take(held)
  held = $0
}
END {
  printf "@file\t%s\t%.0f\t%s\t%s\t%s\n", label, from + bytes, first, last, model
  if (open && groups) printf "G\tL\t%s\t%.0f\t%.0f\t%.0f\t%.0f\n", gid, g1, g2, g3, g4
  if (open && !groups) { fid = gid; f1 = g1; f2 = g2; f3 = g3; f4 = g4; groups = 1 }
  if (groups) printf "G\tF\t%s\t%.0f\t%.0f\t%.0f\t%.0f\n", fid, f1, f2, f3, f4
  if (mids) printf "G\tS\t\t%.0f\t%.0f\t%.0f\t%.0f\n", s1, s2, s3, s4
  for (k in cnt) printf "N\t%s\t%d\n", k, cnt[k]
  for (i = 1; i <= dn; i++) print done[i]
  for (i = (n > cap ? n - cap + 1 : 1); i <= n; i++) print ev[i]
}`;

const SCAN_BODY = `scan() {
  [ -f "$1" ] || return 0
  from=$(off "$2")
  if [ "$3" -lt "$from" ]; then
    from=0
    printf '@reset\\t%s\\n' "$2"
  fi
  [ "$3" -eq "$from" ] && return 0
  { /usr/bin/tail -c "+$((from + 1))" "$1"; printf '@@\\n'; } | /usr/bin/awk -v label="$2" -v from="$from" -v cap=${MAX_EVENTS} -v cut=${INPUT_CUT} '${SCAN_AWK}'
}
printf '@scan\\t%s\\n' "$S"
[ -f "$S.jsonl" ] && scan "$S.jsonl" main "$(($(/usr/bin/wc -c < "$S.jsonl")))"
cd "$S/subagents" 2>/dev/null || exit 0
list=$(/bin/ls -t | /usr/bin/grep '^agent-[A-Za-z0-9_-]*[.]jsonl$')
[ -n "$list" ] || exit 0
printf '@subs\\t%s\\n' "$(printf '%s\\n' "$list" | /usr/bin/grep -c .)"
printf '%s\\n' "$list" | /usr/bin/head -n ${MAX_SUBS} | /usr/bin/xargs /usr/bin/wc -c | while read -r size f; do
  [ "$f" = total ] && continue
  a=\${f#agent-}
  a=\${a%.jsonl}
  if ! settled "$a" || [ "$size" -ne "$(off "$a")" ]; then
    printf '@meta\\t%s\\t%s\\n' "$a" "$(/usr/bin/head -c 1500 "agent-$a.meta.json" 2>/dev/null | /usr/bin/tr -d '\\n\\t')"
  fi
  scan "$f" "$a" "$size"
done`;

export function scanScript(req: ScanRequest): string {
  const offsets = Object.entries(req.offsets)
    .filter(([label, at]) => SAFE_ID.test(label) && Number.isSafeInteger(at) && at > 0)
    .map(([label, at]) => '    ' + label + ') echo ' + at + ' ;;');
  const settled = req.settled.filter((id) => SAFE_ID.test(id));
  return [
    'cd ' + quoteArg(req.dir) + ' 2>/dev/null || exit 0',
    'export LC_ALL=C',
    'S=' + quoteArg(SAFE_ID.test(req.session) ? req.session : 'none'),
    'off() {',
    '  case "$1" in',
    ...offsets,
    '    *) echo 0 ;;',
    '  esac',
    '}',
    'settled() {',
    '  case "$1" in',
    ...(settled.length ? ['    ' + settled.join('|') + ') return 0 ;;'] : []),
    '    *) return 1 ;;',
    '  esac',
    '}',
    SCAN_BODY,
  ].join('\n');
}

const when = (iso: string | undefined): number | null => {
  const at = iso ? Date.parse(iso) : Number.NaN;
  return Number.isFinite(at) ? at : null;
};
const count = (text: string | undefined): number => {
  const n = Number(text);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};
const tokensOf = (cells: readonly string[], from: number): Tokens => ({
  input: count(cells[from]),
  output: count(cells[from + 1]),
  cacheRead: count(cells[from + 2]),
  cacheWrite: count(cells[from + 3]),
});
const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const quoted = (raw: string): string => /^(?:[^"\\]|\\.)*/.exec(raw)?.[0] ?? '';
export function parseMeta(raw: string): SubMeta {
  const parsed = parseJson(raw),
    o = parsed.ok && isRecord(parsed.value) ? parsed.value : {};
  return {
    type: text(o.agentType),
    task: text(o.description).replace(/\s+/g, ' ').trim(),
    model: text(o.model) || text(o.pickedEffortModel),
    callId: text(o.toolUseId),
    finished: o.finished === true,
  };
}
interface FileDraft {
  label: string;
  offset: number;
  firstAt: number | null;
  lastAt: number | null;
  model: string;
  first: TokenGroup | null;
  middle: Tokens | null;
  last: TokenGroup | null;
  tools: Record<string, number>;
  events: ScanEvent[];
  results: Record<string, SubResult>;
}
function readRow(file: FileDraft, cells: readonly string[]): void {
  const [kind, a = '', b = '', c = ''] = cells;
  if (kind === 'G') {
    const group: TokenGroup = { id: b, tokens: tokensOf(cells, 3) };
    if (a === 'F') file.first = group;
    else if (a === 'L') file.last = group;
    else if (a === 'S') file.middle = group.tokens;
  } else if (kind === 'N') {
    if (a) file.tools[a] = (file.tools[a] ?? 0) + count(b);
  } else if (kind === 'A') {
    if (b) file.results[b] = { at: when(a) ?? 0, status: c, failed: cells[4] === 'err' };
  } else if (kind === 'U') {
    if (b) file.events.push({ kind: 'call', at: when(a) ?? 0, id: b, tool: c, input: cells.slice(4).join('\t') });
  } else if (kind === 'R') {
    if (b) file.events.push({ kind: 'result', at: when(a) ?? 0, id: b, failed: c === 'err' });
  } else if (kind === 'P') {
    file.events.push({ kind: 'prompt', at: when(a) ?? 0, text: cutText(quoted(cells.slice(2).join('\t')), LABEL_CUT) });
  }
}
export function parseScan(out: string | null | undefined): ScanDelta {
  const files: FileDraft[] = [],
    metas: Record<string, SubMeta> = {},
    resets: string[] = [];
  let session = '',
    subs: number | null = null,
    file: FileDraft | null = null;
  for (const line of String(out || '').split('\n')) {
    if (!line) continue;
    const cells = line.split('\t'),
      [head, a = '', b = ''] = cells;
    if (head === '@scan') session = a;
    else if (head === '@subs') subs = count(a);
    else if (head === '@reset') resets.push(a);
    else if (head === '@meta') {
      if (SAFE_ID.test(a) && b) metas[a] = parseMeta(cells.slice(2).join('\t'));
    } else if (head === '@file') {
      file = {
        label: a,
        offset: count(b),
        firstAt: when(cells[3]),
        lastAt: when(cells[4]),
        model: cells[5] ?? '',
        first: null,
        middle: null,
        last: null,
        tools: {},
        events: [],
        results: {},
      };
      if (SAFE_ID.test(a)) files.push(file);
    } else if (file) readRow(file, cells);
  }
  return { session, subs, metas, files, resets };
}

export const EMPTY_FILE: FileScan = {
  offset: 0,
  firstAt: null,
  lastAt: null,
  model: '',
  sum: NO_TOKENS,
  pending: null,
  tools: {},
  calls: [],
  prompts: [],
};
export const EMPTY_SCAN: SessionScan = { main: EMPTY_FILE, subs: {}, metas: {}, results: {}, subCount: 0 };

const LABEL_KEYS = [
  'description',
  'command',
  'file_path',
  'notebook_path',
  'path',
  'pattern',
  'query',
  'url',
  'prompt',
  'subject',
  'skill',
];
const PATH_KEYS = new Set(['file_path', 'notebook_path', 'path']);
const tailOfPath = (path: string): string => path.split('/').filter(Boolean).slice(-2).join('/');
export function callLabel(input: string): string {
  for (const key of LABEL_KEYS) {
    const hit = new RegExp('"' + key + '":"((?:[^"\\\\]|\\\\.)*)').exec(input);
    if (!hit || !hit[1]) continue;
    const value = cutText(hit[1], LABEL_CUT);
    if (value) return PATH_KEYS.has(key) ? tailOfPath(value) : value;
  }
  const any = /":"((?:[^"\\]|\\.)*)/.exec(input);
  return any && any[1] ? cutText(any[1], LABEL_CUT) : '';
}
function mergeTokens(file: FileScan, delta: FileDelta): Pick<FileScan, 'sum' | 'pending'> {
  let sum = file.sum,
    pending = file.pending;
  const settle = (): void => {
    if (pending) sum = addTokens(sum, pending.tokens);
    pending = null;
  };
  if (delta.first) {
    if (!(pending && pending.id && pending.id === delta.first.id)) settle();
    pending = delta.first;
  }
  if (delta.middle) sum = addTokens(sum, delta.middle);
  if (delta.last) {
    settle();
    pending = delta.last;
  }
  return { sum, pending };
}
function mergeEvents(file: FileScan, events: readonly ScanEvent[]): Pick<FileScan, 'calls' | 'prompts'> {
  const calls: ToolCall[] = [...file.calls],
    prompts: Prompt[] = [...file.prompts];
  for (const ev of events) {
    if (ev.kind === 'prompt') prompts.push({ at: ev.at, text: ev.text });
    else if (ev.kind === 'call') {
      if (calls.some((c) => c.id === ev.id)) continue;
      calls.push({
        id: ev.id,
        tool: ev.tool,
        label: callLabel(ev.input),
        at: ev.at,
        status: 'pending',
        endedAt: null,
      });
    } else {
      const at = calls.findIndex((c) => c.id === ev.id),
        call = calls[at];
      if (call) calls[at] = { ...call, status: ev.failed ? 'error' : 'ok', endedAt: ev.at || call.at };
    }
  }
  return { calls: calls.slice(-MAX_EVENTS), prompts: prompts.slice(-MAX_PROMPTS) };
}
function mergeFile(file: FileScan, delta: FileDelta): FileScan {
  const tools: Record<string, number> = { ...file.tools };
  for (const [name, n] of Object.entries(delta.tools)) tools[name] = (tools[name] ?? 0) + n;
  return {
    offset: delta.offset,
    firstAt: file.firstAt ?? delta.firstAt,
    lastAt: delta.lastAt ?? file.lastAt,
    model: delta.model || file.model,
    tools,
    ...mergeTokens(file, delta),
    ...mergeEvents(file, delta.events),
  };
}
export function applyScan(prev: SessionScan, delta: ScanDelta): SessionScan {
  let main = delta.resets.includes('main') ? EMPTY_FILE : prev.main;
  const subs: Record<string, FileScan> = { ...prev.subs },
    results: Record<string, SubResult> = { ...prev.results };
  for (const label of delta.resets) if (label !== 'main') delete subs[label];
  for (const file of delta.files) {
    if (file.label === 'main') {
      main = mergeFile(main, file);
      Object.assign(results, file.results);
    } else subs[file.label] = mergeFile(subs[file.label] ?? EMPTY_FILE, file);
  }
  return {
    main,
    subs,
    metas: { ...prev.metas, ...delta.metas },
    results,
    subCount: delta.subs ?? prev.subCount,
  };
}
export function offsetsOf(scan: SessionScan): Record<string, number> {
  const offsets: Record<string, number> = { main: scan.main.offset };
  for (const [id, file] of Object.entries(scan.subs)) offsets[id] = file.offset;
  return offsets;
}
export const QUIET_MS = 600_000;
export function settledOf(scan: SessionScan, now: number): string[] {
  return Object.entries(scan.subs)
    .filter(([id, file]) => scan.metas[id]?.finished || (file.lastAt !== null && now - file.lastAt > QUIET_MS))
    .map(([id]) => id);
}
const sameMeta = (a: SubMeta | undefined, b: SubMeta): boolean =>
  !!a &&
  a.type === b.type &&
  a.task === b.task &&
  a.model === b.model &&
  a.callId === b.callId &&
  a.finished === b.finished;
export const changed = (prev: SessionScan, delta: ScanDelta): boolean =>
  delta.files.length > 0 ||
  delta.resets.length > 0 ||
  (delta.subs !== null && delta.subs !== prev.subCount) ||
  Object.entries(delta.metas).some(([id, meta]) => !sameMeta(prev.metas[id], meta));
