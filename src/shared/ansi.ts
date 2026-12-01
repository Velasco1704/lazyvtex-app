export interface AnsiState {
  f?: string | null;
  g?: string | null;
  b?: boolean;
  d?: boolean;
  i?: boolean;
  u?: boolean;
}
export interface AnsiSegment {
  t: string;
  readonly f: string | null;
  readonly g: string | null;
  readonly b: boolean;
  readonly d: boolean;
  readonly i: boolean;
  readonly u: boolean;
}
export interface AnsiLine {
  readonly t: string;
  readonly s: AnsiSegment[] | null;
}
export interface CommandOutput {
  readonly out: string;
  readonly err: string;
}
export function stripAnsi(input: string): string {
  return String(input)
    .replace(/\u001b\[[ -?]*[@-~]/g, '')
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\?)/g, '')
    .replace(/\u001b./g, '');
}
export function cleanLine(raw: string): string {
  const stripped = stripAnsi(raw).replace(/[\r\n]+$/, '');
  const parts = stripped.split('\r');
  let segment = '';
  for (let i = parts.length - 1; i >= 0; i--) {
    const part = parts[i] ?? '';
    if (part.trim()) {
      segment = part;
      break;
    }
  }
  return segment
    .replace(/\t/g, '    ')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+$/, '');
}
const ANSI16: readonly string[] = [
  '#56616f',
  '#ff8a94',
  '#4ade9a',
  '#fbbf24',
  '#8fd0ff',
  '#c4b5fd',
  '#5eead4',
  '#d9dee4',
  '#7f8a97',
  '#ffb3ba',
  '#86efac',
  '#fcd34d',
  '#c7eeff',
  '#ddd6fe',
  '#99f6e4',
  '#fafafa',
];
function ansi256(n: number): string | undefined {
  if (n < 16) return ANSI16[n];
  if (n >= 232) {
    const v = 8 + (n - 232) * 10;
    return 'rgb(' + v + ',' + v + ',' + v + ')';
  }
  const c = n - 16,
    f = (x: number): number => (x ? 55 + x * 40 : 0);
  return 'rgb(' + f(Math.floor(c / 36)) + ',' + f(Math.floor(c / 6) % 6) + ',' + f(c % 6) + ')';
}
function applySgr(st: AnsiState, params: readonly number[]): void {
  const p = params.length ? params : [0];
  for (let i = 0; i < p.length; i++) {
    const n = p[i];
    if (n === undefined) continue;
    if (n === 0) {
      st.f = st.g = null;
      st.b = st.d = st.i = st.u = false;
    } else if (n === 1) st.b = true;
    else if (n === 2) st.d = true;
    else if (n === 3) st.i = true;
    else if (n === 4) st.u = true;
    else if (n === 22) st.b = st.d = false;
    else if (n === 23) st.i = false;
    else if (n === 24) st.u = false;
    else if (n >= 30 && n <= 37) st.f = ANSI16[n - 30];
    else if (n >= 90 && n <= 97) st.f = ANSI16[n - 82];
    else if (n === 39) st.f = null;
    else if (n >= 40 && n <= 47) st.g = ANSI16[n - 40];
    else if (n >= 100 && n <= 107) st.g = ANSI16[n - 92];
    else if (n === 49) st.g = null;
    else if (n === 38 || n === 48) {
      const mode = p[i + 1],
        first = p[i + 2],
        last = p[i + 4];
      let col: string | null | undefined = null;
      if (mode === 5 && first != null) {
        col = ansi256(Math.max(0, Math.min(255, first)));
        i += 2;
      } else if (mode === 2 && last != null) {
        col = 'rgb(' + [first, p[i + 3], last].map((v) => Math.max(0, Math.min(255, (v ?? 0) | 0))).join(',') + ')';
        i += 4;
      } else break;
      if (n === 38) st.f = col;
      else st.g = col;
    }
  }
}
export function ansiLine(raw: string, st: AnsiState): AnsiLine {
  const parts = String(raw)
      .replace(/[\r\n]+$/, '')
      .split('\r'),
    re = /\u001b\[([ -?]*)([@-~])|\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\?)|\u001b./g;
  let best: { text: string; segs: AnsiSegment[] } | null = null;
  for (const part of parts) {
    const segs: AnsiSegment[] = [];
    let last = 0,
      m: RegExpExecArray | null,
      text = '';
    const push = (t: string): void => {
      t = t.replace(/\t/g, '    ').replace(/[\u0000-\u001f\u007f]/g, '');
      if (!t) return;
      text += t;
      segs.push({ t, f: st.f || null, g: st.g || null, b: !!st.b, d: !!st.d, i: !!st.i, u: !!st.u });
    };
    re.lastIndex = 0;
    while ((m = re.exec(part))) {
      push(part.slice(last, m.index));
      last = m.index + m[0].length;
      const sgr = m[1];
      if (m[2] === 'm') applySgr(st, sgr ? sgr.split(';').map((x) => parseInt(x, 10) || 0) : []);
    }
    push(part.slice(last));
    if (text.trim()) best = { text, segs };
  }
  if (!best) return { t: '', s: null };
  const t = best.text.replace(/\s+$/, '');
  let drop = best.text.length - t.length;
  const segs = best.segs;
  while (drop > 0 && segs.length) {
    const l = segs[segs.length - 1];
    if (!l) break;
    if (l.t.length <= drop) {
      drop -= l.t.length;
      segs.pop();
    } else {
      l.t = l.t.slice(0, l.t.length - drop);
      drop = 0;
    }
  }
  const styled = segs.some((x) => x.f || x.g || x.b || x.d || x.i || x.u);
  return { t, s: styled ? segs : null };
}
export const firstError = (res: CommandOutput): string => {
  const lines = stripAnsi(res.err + '\n' + res.out)
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return (
    lines.find((l) => /error|not logged|expired|denied|ENOENT|not found/i.test(l)) || lines[0] || 'The command failed'
  );
};
