import type { ILink, ITheme, Terminal as XTerm } from '@xterm/xterm';
import { schedule } from '../../app/scheduler.js';
import { activeSession } from '../../app/selectors.js';
import type { Env, TerminalBackend, TerminalSession } from '../../app/state.js';
import { S, curEnv } from '../../app/state.js';
import type { DesktopPty, NativeTerminal, Pty } from '../../platform/desktop.js';
import { bridge } from '../../platform/desktop.js';
import { win } from '../../platform/paths.js';
import { errorText } from '../../shared/error.js';
import { $ } from '../../ui/dom.js';
import { toast } from '../../ui/toast.js';
import { xtermFamily } from './domain/look.js';
import { needsReply } from './domain/prompt.js';
import { addImagePaths, addImages, clipImages, hasFiles, imageDir, openImagePath } from './images.js';
import { claudeLaunch, endSession, launchScript, noteOutput, setSessionState } from './lifecycle.js';
import { sendNativeLook, terminalLook } from './look.js';
import { nativeHost, nativeSync } from './native.js';
import { tailLines } from './tail.js';

const TERM_THEME: ITheme = {
  background: 'rgba(0,0,0,0)',
  foreground: '#d9dee4',
  cursor: '#c7eeff',
  cursorAccent: '#1d242b',
  selectionBackground: 'rgba(199,238,255,.28)',
  black: '#1d242b',
  red: '#ff8a94',
  green: '#4ade9a',
  yellow: '#fbbf24',
  blue: '#8fd0ff',
  magenta: '#c4b5fd',
  cyan: '#5eead4',
  white: '#d9dee4',
  brightBlack: '#7f8a97',
  brightRed: '#ffb3ba',
  brightGreen: '#86efac',
  brightYellow: '#fcd34d',
  brightBlue: '#c7eeff',
  brightMagenta: '#ddd6fe',
  brightCyan: '#99f6e4',
  brightWhite: '#fafafa',
};
const SCROLLBACK = 5000;
const isActive = (s: TerminalSession): boolean => {
  const env = curEnv();
  return !!env && activeSession(env) === s;
};
function ptyHost(): DesktopPty {
  const pty = bridge().pty;
  if (!pty) throw new Error('The desktop bridge has no pty');
  return pty;
}
export function xtermBackend(env: Env, s: TerminalSession): TerminalBackend {
  const look = terminalLook();
  const term = new Terminal({
    fontFamily: xtermFamily(look.font),
    fontSize: look.fontSize,
    fontWeight: look.thicker ? '500' : 'normal',
    lineHeight: 1.3,
    scrollback: SCROLLBACK,
    cursorBlink: true,
    allowTransparency: true,
    macOptionIsMeta: true,
    theme: TERM_THEME,
  });
  s.term = term;
  const fit = new FitAddon.FitAddon();
  s.fit = fit;
  term.loadAddon(fit);
  wireSession(env, s, term);
  return {
    open: (host) => term.open(host),
    start: () => startPty(env, s, term),
    fit: () => fit.fit(),
    focus: () => term.focus(),
    paste: (text) => term.paste(text),
    notice: (text) => term.write(text),
    tail: (n) => Promise.resolve(xtermTail(term, n)),
    kill: () => {
      if (!s.exited && s.pty) Promise.resolve(s.pty.kill()).catch(() => {});
    },
    dispose: () => term.dispose(),
  };
}
const NATIVE_COMMAND = '/bin/zsh -f -c \'eval "$LAZYVTEX_BOOT"\'';
export function nativeBackend(env: Env, s: TerminalSession): TerminalBackend {
  let t: NativeTerminal | null = null;
  const b: TerminalBackend = {
    open: () => {},
    start: () => {
      let made: NativeTerminal;
      sendNativeLook(true);
      try {
        made = nativeHost().create({
          cwd: S.home,
          command: NATIVE_COMMAND,
          env: { LAZYVTEX_BOOT: launchScript(env, s) },
          watch: s.kind === 'claude',
          imageDir: imageDir(),
        });
        t = made;
      } catch (e) {
        endSession(s, null, errorText(e));
        return;
      }
      s.native = made;
      made.ready.then(
        (r) => {
          if (r && r.cols) {
            s.cols = r.cols;
            s.rows = r.rows;
            schedule();
          }
          nativeSync(450);
        },
        (e: unknown) => {
          toast('Could not open the terminal: ' + errorText(e), true);
          endSession(s, null, errorText(e));
        },
      );
      made.on('size', (o) => {
        s.cols = o.cols;
        s.rows = o.rows;
        const n = $('#tsize');
        if (n && isActive(s)) n.textContent = o.cols + ' × ' + o.rows;
      });
      made.on('exit', (o) => endSession(s, o && typeof o.code === 'number' ? o.code : null));
      made.on('activity', (o) => noteOutput(s, { length: (o && o.delta) || 0 }));
      made.on('enter', () => {
        if (s.tray.length) {
          s.tray = [];
          schedule();
        }
      });
      made.on('focus', (o) => {
        s.focused = !!(o && o.focused);
      });
      made.on('bell', () => askedForYou(s));
      made.on('notify', () => askedForYou(s));
      made.on('progress', (o) => {
        if (s.kind === 'claude' && o && (o.state === 1 || o.state === 3)) {
          s.lastData = Date.now();
          setSessionState(s, 'working');
        }
      });
      made.on('openUrl', (o) => openTermLink(env, s, (o && o.url) || ''));
      made.on('images', (o) => addImagePaths(env, s, (o && o.items) || []));
      made.on('dropRejected', () => toast('Only images can be dropped here', true));
    },
    fit: () => nativeSync(),
    focus: () => {
      if (t) {
        nativeSync();
        Promise.resolve(t.focus()).catch(() => {});
      }
    },
    paste: (text) => {
      if (t) Promise.resolve(t.paste(text)).catch(() => {});
    },
    notice: () => {},
    tail: (n) => (t ? t.readText({ screen: n > s.rows }).then((text) => tailOf(text, n)) : Promise.resolve([])),
    kill: () => {},
    dispose: () => {
      if (t) Promise.resolve(t.close()).catch(() => {});
      t = null;
      s.native = null;
      nativeSync();
    },
  };
  return b;
}
function tailOf(text: string | null | undefined, n: number): string[] {
  const lines = String(text || '').split('\n');
  while (lines.length && !(lines[lines.length - 1] ?? '').trim()) lines.pop();
  return lines.slice(-n);
}
function askedForYou(s: TerminalSession): void {
  if (s.kind !== 'claude' || s.exited) return;
  tailLines(s, 16).then(
    (lines) => {
      if (!s.exited && needsReply(lines)) setSessionState(s, 'needs');
    },
    () => {},
  );
}
function openTermLink(env: Env, s: TerminalSession, url: string): void {
  const raw = url.replace(/^file:\/\//, '');
  if (/\.(png|jpe?g|gif|webp)$/i.test(raw)) {
    openImagePath(env, s, decodeURIComponent(raw));
    return;
  }
  if (!/^https?:\/\//i.test(url)) return;
  const shell = bridge().shell;
  if (shell.openExternal) shell.openExternal(url).catch(() => {});
}
function wireSession(env: Env, s: TerminalSession, t: XTerm): void {
  t.onData((d) => {
    s.lastKey = Date.now();
    if (s.tray.length && d.indexOf('\r') >= 0 && d.indexOf('\x1b[200~') < 0) {
      s.tray = [];
      schedule();
    }
    if (s.pty && !s.exited) Promise.resolve(s.pty.write(d)).catch(() => {});
  });
  t.onResize(({ cols, rows }) => {
    s.cols = cols;
    s.rows = rows;
    if (s.pty && !s.exited) Promise.resolve(s.pty.resize(cols, rows)).catch(() => {});
    const n = $('#tsize');
    if (n && isActive(s)) n.textContent = cols + ' × ' + rows;
  });
  t.attachCustomKeyEventHandler((ev) => !(ev.metaKey && ['k', 'j', 'b', 'p'].includes(ev.key.toLowerCase())));
  t.registerLinkProvider({
    provideLinks(y, done) {
      const line = t.buffer.active.getLine(y - 1);
      if (!line) return done(undefined);
      const text = line.translateToString(true),
        links: ILink[] = [],
        re = /(?:~\/|\.{1,2}\/|\/)?(?:[\w@.+\-]+\/)*[\w@.+\-]+\.(?:png|jpe?g|gif|webp)\b/gi;
      let m: RegExpExecArray | null;
      while ((m = re.exec(text))) {
        const found = m[0];
        links.push({
          range: { start: { x: m.index + 1, y }, end: { x: m.index + found.length, y } },
          text: found,
          activate: () => openImagePath(env, s, found),
        });
      }
      done(links.length ? links : undefined);
    },
  });
  s.host.addEventListener(
    'paste',
    (ev) => {
      const files = clipImages(ev.clipboardData);
      if (!files.length) return;
      ev.preventDefault();
      ev.stopPropagation();
      addImages(env, s, files);
    },
    true,
  );
  s.host.addEventListener('dragover', (ev) => {
    if (hasFiles(ev.dataTransfer)) {
      ev.preventDefault();
      if (s.host.parentElement) s.host.parentElement.classList.add('drop');
    }
  });
  s.host.addEventListener('dragleave', (ev) => {
    const to = ev.relatedTarget instanceof Node ? ev.relatedTarget : null;
    if (!s.host.contains(to) && s.host.parentElement) s.host.parentElement.classList.remove('drop');
  });
  s.host.addEventListener('drop', (ev) => {
    if (s.host.parentElement) s.host.parentElement.classList.remove('drop');
    if (!hasFiles(ev.dataTransfer)) return;
    ev.preventDefault();
    const files = clipImages(ev.dataTransfer);
    if (files.length) addImages(env, s, files);
    else toast('Only images can be dropped here', true);
  });
}
function startPty(env: Env, s: TerminalSession, term: XTerm): void {
  const opts = { cols: term.cols, rows: term.rows, cwd: win() ? s.cwd : S.home };
  let p: Pty;
  try {
    if (win()) p = ptyHost().spawn(undefined, undefined, opts);
    else {
      const script = launchScript(env, s);
      p =
        S.platform === 'darwin'
          ? ptyHost().spawn('/bin/zsh', ['-f', '-c', script], opts)
          : ptyHost().spawn('/bin/sh', ['-c', script], opts);
    }
  } catch (e) {
    endSession(s, null, errorText(e));
    return;
  }
  s.pty = p;
  p.onData((d) => {
    term.write(d);
    noteOutput(s, d);
  });
  p.onExit((ev) => endSession(s, ev ? ev.exitCode : null));
  p.onError((e) => endSession(s, null, errorText(e)));
  if (win() && s.kind === 'claude')
    setTimeout(() => {
      if (!s.exited) Promise.resolve(p.write(claudeLaunch(s).replace(/'/g, '"') + '\r')).catch(() => {});
    }, 900);
}
function xtermTail(term: XTerm, n: number): string[] {
  const b = term.buffer.active,
    end = b.baseY + b.cursorY,
    out: string[] = [];
  for (let i = Math.max(0, end - n); i <= Math.min(b.length - 1, end + 12); i++) {
    const l = b.getLine(i);
    if (l) out.push(l.translateToString(true));
  }
  return out;
}
