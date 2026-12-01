import { activeJob } from '../../app/selectors.js';
import type { JobLine } from '../../app/state.js';
import { MAX_DOM_LINES, S, curEnv } from '../../app/state.js';
import type { AnsiSegment } from '../../shared/ansi.js';
import { cleanLine } from '../../shared/ansi.js';
import type { Child } from '../../ui/dom.js';
import { $, el } from '../../ui/dom.js';

let logTimer: ReturnType<typeof setTimeout> | 0 = 0;
export function scheduleLog(): void {
  if (logTimer) return;
  logTimer = setTimeout(() => {
    logTimer = 0;
    flushLog();
  }, 60);
}
export function ansiSpan(x: AnsiSegment): Child {
  if (!(x.f || x.g || x.b || x.d || x.i || x.u)) return x.t;
  const st: Partial<CSSStyleDeclaration> = {};
  if (x.f) st.color = x.f;
  if (x.g) st.background = x.g;
  if (x.b) st.fontWeight = '700';
  if (x.d) st.opacity = '0.6';
  if (x.i) st.fontStyle = 'italic';
  if (x.u) st.textDecoration = 'underline';
  return el('span', { style: st }, x.t);
}
export const lineClass = (l: Pick<JobLine, 'k' | 't'>): string =>
  l.k === 'meta'
    ? 'meta'
    : l.k === 'where'
      ? 'dim'
      : /error/i.test(l.t)
        ? 'err'
        : /warn/i.test(l.t)
          ? 'warn'
          : /success/i.test(l.t)
            ? 'ok'
            : '';
export function flushLog(): void {
  const box = $('#log');
  if (!box) return;
  const env = curEnv(),
    job = env ? activeJob(env) : null;
  if (!job) {
    if (S.log.jobId !== 'none') {
      S.log = { jobId: 'none', upto: 0 };
      box.replaceChildren(
        el(
          'div',
          { class: 'dim' },
          'Every command you run shows up here, each one on its own line above.\n\nDangerous commands always ask for confirmation first.\nLong commands such as link keep running until you stop them.',
        ),
      );
    }
    return;
  }
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  const base = job.total - job.lines.length;
  if (S.log.jobId !== job.id) {
    S.log = { jobId: job.id, upto: Math.max(base, job.total - MAX_DOM_LINES) };
    box.replaceChildren();
  }
  const last = box.lastElementChild;
  const tail = last instanceof HTMLElement && last.dataset.tail ? last : null;
  if (tail) tail.remove();
  const frag = document.createDocumentFragment();
  for (let i = Math.max(S.log.upto, base); i < job.total; i++) {
    const l = job.lines[i - base];
    if (!l) continue;
    frag.append(l.s ? el('div', {}, l.s.map(ansiSpan)) : el('div', { class: lineClass(l) }, l.t || ' '));
  }
  S.log.upto = job.total;
  box.append(frag);
  while (box.childElementCount > MAX_DOM_LINES) box.firstElementChild?.remove();
  const pending = [cleanLine(job.partial[0]), cleanLine(job.partial[1])].filter(Boolean).join('\n');
  if (pending) box.append(el('div', { 'data-tail': '1' }, pending));
  if (atBottom || S.log.fresh !== job.id) {
    box.scrollTop = box.scrollHeight;
    S.log.fresh = job.id;
  }
}
