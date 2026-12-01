import type {
  DesktopBridge,
  Listener,
  NativeRegistry,
  NativeTerminalRecord,
  Occluder,
  PtyOptions,
  PtyRecord,
} from './types';

const CLAUDE_DONE =
  '\r\n\r\n\x1b[32m●\x1b[0m \x1b[1mWrite\x1b[0m(screenshots/shipping-after.png)\r\n  └  Saved the screenshot\r\n\r\n\x1b[33mBash command\x1b[0m\r\n  vtex link\r\n\r\nDo you want to proceed?\r\n\x1b[36m❯ 1. Yes\x1b[0m\r\n  2. No\r\n';

export function fakePty(file: string, args: string[], opts: PtyOptions): PtyRecord {
  const on = {
      data: [] as Listener<[string]>[],
      exit: [] as Listener<[{ exitCode: number }]>[],
      error: [] as Listener<[unknown]>[],
    },
    script = (args && args[args.length - 1]) || '',
    claude = /claude --/.test(script);
  const emit = (d: string) => {
    if (!p.killed || /logout/.test(d)) on.data.forEach((f) => f(d));
  };
  const p: PtyRecord = {
    file,
    args,
    opts,
    script,
    written: '',
    sizes: [[opts.cols, opts.rows]],
    killed: false,
    pid: Promise.resolve(4242),
    onData: (f) => on.data.push(f),
    onExit: (f) => on.exit.push(f),
    onError: (f) => on.error.push(f),
    write: async (d) => {
      p.written += d;
      if (p.killed) return;
      const text = d.replace(/\x1b\[20[01]~/g, '');
      if (text === '\r') {
        if (!claude) {
          const line = p.line || '';
          p.line = '';
          if (line.trim() === 'exit') {
            emit('\r\nlogout\r\n');
            p.killed = true;
            on.exit.forEach((f) => f({ exitCode: 0 }));
            return;
          }
          emit('\r\n' + (line.trim() ? 'zsh: ran ' + line.trim() + '\r\n' : '') + '\x1b[36m~/dev/acme\x1b[0m $ ');
          return;
        }
        let n = 0;
        const spin = setInterval(() => {
          emit('\r\x1b[2K\x1b[36m✻ Working… (' + ++n + 's · esc to interrupt)\x1b[0m' + ' '.repeat(40));
          if (n >= (window.__ptyWork || 8)) {
            clearInterval(spin);
            emit(CLAUDE_DONE);
          }
        }, 300);
        return;
      }
      p.line = (p.line || '') + text;
      emit(text);
    },
    resize: async (c, r) => {
      p.sizes.push([c, r]);
    },
    kill: async () => {
      if (p.killed) return;
      p.killed = true;
      on.exit.forEach((f) => f({ exitCode: 0 }));
    },
  };
  (window.__pty ||= []).push(p);
  setTimeout(
    () =>
      emit(
        claude
          ? '\x1b[1mClaude Code\x1b[0m  ' + (opts.cwd || '') + '\r\n\r\n> '
          : '\x1b[36m' + (opts.cwd || '~') + '\x1b[0m $ ',
      ),
    60,
  );
  return p;
}

export function nativeTerminal(): NonNullable<DesktopBridge['terminal']> {
  const nt: NativeRegistry = (window.__nt = { made: [], occluders: [], looks: [], ghostty: null, tellLook: null });
  return {
    setOccluders: async (r: Occluder[]) => {
      nt.occluders.push(r);
    },
    configure: async (look) => {
      nt.looks.push(look);
      return nt.ghostty ?? true;
    },
    watchLook: async (changed) => {
      nt.tellLook = changed;
    },
    fonts: async () => ['Menlo', 'Fira Code', 'JetBrains Mono'],
    create: (o) => {
      const ev: Record<string, Listener<[unknown]>[]> = {},
        t: NativeTerminalRecord = {
          id: 'n' + (nt.made.length + 1),
          opts: o,
          rects: [],
          hidden: 0,
          focused: 0,
          pasted: [],
          typed: [],
          text: '',
          closed: false,
          emit: (name, payload) => (ev[name] || []).forEach((f) => f(payload)),
        };
      nt.made.push(t);
      return {
        id: t.id,
        ready: Promise.resolve({ cols: 90, rows: 30 }),
        on: (name, f) => {
          (ev[name] ||= []).push(f);
        },
        setRect: async (r) => {
          t.rects.push(r);
        },
        hide: async () => {
          t.hidden++;
        },
        show: async () => {},
        focus: async () => {
          t.focused++;
        },
        blur: async () => {},
        text: async (s) => {
          t.typed.push(s);
        },
        paste: async (s) => {
          t.pasted.push(s);
        },
        pressReturn: async () => {},
        readText: async () => t.text,
        close: async () => {
          t.closed = true;
        },
      };
    },
  };
}
