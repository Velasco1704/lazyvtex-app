import { HOME, files, readJson } from './fs';
import type { ExecOptions, FakeProcess, Listener } from './types';

const sessionOf = (env: ExecOptions['env']) => ((env && env.HOME) || HOME) + '/.vtex/session/';

const WORKSPACES =
  'Name  Weight  Production\nmaster 100 true\ndanielv 0 false\nfeature-checkout 0 false\npdp-gallery 0 false\nabtest-pdp 50 true\ntask334 0 false\ntask338 0 false\ntask340 0 false\nblackfriday 0 false\ncyber-monday 0 false\ncheckout-v2 0 false\ndaniel2 0 false\ndanieltest 0 false\nfooter-links 0 false\nheader-fix 0 false\nhome-banners 0 false\nluisd 0 false\nanadev 0 false\nlogin-social 0 false\nminicart-coupon 0 false\nnewsletter 0 false\npdp-reviews 0 false\nplp-filters 0 false\nqa1 0 true\nqa2 0 false\nsearch-suggest 0 false\nseo-titles 0 false\nshipping-bar 0 false\nstage 0 true\nwishlist 0 false\n';

const INSTALLED =
  'Edition Apps in acme\nvtex.store 2.130.0\nvtex.admin-pages 4.62.0\nInstalled Apps in acme\nacme.custom-apps 0.0.22\nacme.store-theme 1.4.0\nacme.checkout-ui 0.8.2\nacme.masterdata-service 0.1.0\njumpdigital.orders-feed 1.0.42\nvtex.wish-list 1.18.2\nvtex.reviews-and-ratings 3.16.0\nvtex.store-locator 0.12.4\nLinked Apps in acme\n';

const LINKED =
  'Edition Apps in \u001b[34macme\u001b[39m at workspace \u001b[33mdanielv\u001b[39m\n\u001b[38;2;255;71;133mvtex\u001b[39m.store  \u001b[1m2.130.0\u001b[22m\n\nLinked Apps in acme at workspace danielv\n\u001b[32mYou have no linked apps\u001b[39m\n';

export function fakeProc(args: string[], opts: ExecOptions): FakeProcess {
  type Ended = Listener<[number | null, null]>;
  const h = {
    out: [] as Listener<[string]>[],
    err: [] as Listener<[string]>[],
    exit: [] as Ended[],
    close: [] as Ended[],
    error: [] as Ended[],
  };
  let dead = false;
  const timers: ReturnType<typeof setInterval>[] = [];
  const emit = (code: number | null) => {
    if (dead) return;
    dead = true;
    timers.forEach(clearInterval);
    h.exit.forEach((f) => f(code, null));
    h.close.forEach((f) => f(code, null));
  };
  const out = (t: string) => h.out.forEach((f) => f(t));
  const later = (fn: () => void, ms = 60) =>
    setTimeout(() => {
      if (!dead) fn();
    }, ms);
  const proc: FakeProcess = {
    pid: Promise.resolve(1),
    stdout: { on: (_, f) => h.out.push(f) },
    stderr: { on: (_, f) => h.err.push(f) },
    stdin: {
      write: async (d) => {
        if (proc._in) proc._in(d);
      },
      end: async () => {
        if (proc._end) proc._end();
      },
    },
    on: (ev, f) => h[ev].push(f),
    kill: async () => {
      later(() => emit(null), 30);
    },
  };
  const a = args.join(' '),
    sd = sessionOf(opts.env);
  const starred = (t: string) => {
    let cur = '';
    try {
      cur = readJson<{ currentWorkspace: string }>(sd + 'workspace.json').currentWorkspace;
    } catch {}
    return t
      .split('\n')
      .map((l) => (cur && l.split(' ')[0] === cur ? '\u001b[32m* ' + cur + '\u001b[39m' + l.slice(cur.length) : l))
      .join('\n');
  };
  const repoOf = () => (window.__repos || {})[opts.cwd as string];
  if (a === 'workspace list')
    later(() => {
      out(starred(WORKSPACES));
      emit(0);
    });
  else if (a === 'list')
    later(() => {
      out(INSTALLED);
      emit(0);
    });
  else if (a === 'link') {
    const app = (opts.cwd || '').split('/').pop();
    later(() =>
      out(
        '11:42:03.218 - info: Linking app acme.' +
          app +
          '\n11:42:03.640 - info: Sending 214 files\n11:42:07.915 - info: Build accepted for acme.' +
          app +
          ' at acme/danielv\n11:42:19.870 - warn: Block "flex-layout.row#hero" has no children\n11:42:22.004 - info: App linked successfully\n11:42:22.011 - info: Watching for changes…\n',
      ),
    );
  } else if (a === 'ls')
    later(() => {
      out(LINKED);
      emit(0);
    });
  else if (a.startsWith('workspace reset')) {
    if (args.includes('--yes')) later(() => emit(0), 60);
    else {
      later(() => out('? Are you sure you want to reset workspace ' + args[2] + ' on account acme? › (Y/n)'));
      proc._in = (d) => {
        if (d.trim() === 'y') {
          (window.__resets ||= []).push(args.slice(2));
          out(
            '\n✔ Are you sure you want to reset workspace ' +
              args[2] +
              ' on account acme? … yes\ninfo: Workspace ' +
              args[2] +
              ' was reset successfully using production=' +
              args.includes('--production') +
              '\n',
          );
          emit(0);
        } else emit(1);
      };
    }
  } else if (args[0] === 'release') {
    later(() => out('info: Old version: 1.4.2\ninfo: New version: 1.5.0\n? Are you sure? (y/N) '));
    const failed = () => {
      out("\nerror: Command 'vtex publish --verbose' exited with error code: 1\nerror: Failed to release \n");
      proc._end = undefined;
      emit(0);
    };
    const published = (d: string) => {
      proc._in = undefined;
      if (d.trim() !== 'y') return failed();
      const waits = { output: true, input: true };
      const finish = () => {
        if (waits.output || waits.input) return;
        out('info: Post release >  vtex publish --verbose\n');
        emit(0);
      };
      later(() => {
        out('\ninfo: Published acme.store-theme@1.5.0\n');
        waits.output = false;
        finish();
      });
      proc._end = () => {
        waits.input = false;
        finish();
      };
    };
    proc._end = () => emit(1);
    proc._in = (d) => {
      if (d.trim() !== 'y') {
        proc._in = undefined;
        out('\ninfo: Cancelled by user\n');
        proc._end = () => emit(0);
        return;
      }
      const mp = opts.cwd + '/manifest.json';
      const m = readJson<{ version: string; scripts?: { postreleasy?: string } }>(mp);
      m.version = '1.5.0';
      files.set(mp, JSON.stringify(m));
      const pushed =
        '\ninfo: Starting release...\ninfo: Pushed commit and tags >  git push && git push origin v1.5.0\n';
      if (!m.scripts?.postreleasy) {
        proc._in = undefined;
        proc._end = () => emit(0);
        later(() => out(pushed));
        return;
      }
      proc._in = published;
      proc._end = failed;
      later(() => out(pushed + '? Are you sure that you want to release version 1.5.0 of acme.store-theme? (y/N) '));
    };
  } else if (args[0] === 'switch' && opts.cwd) {
    const repo = repoOf();
    later(() => {
      if (!repo) {
        emit(1);
        return;
      }
      const name = args[args.length - 1].replace(/^origin\//, '');
      if (args[1] === '-c' || args[1] === '--track') repo.local.push(name);
      repo.cur = name;
      out("Switched to branch '" + name + "'\n");
      emit(0);
    });
  } else if (args[0] === 'add' || args[0] === 'fetch') later(() => emit(0));
  else if (args[0] === 'commit' || args[0] === 'restore')
    later(() => {
      const repo = repoOf(),
        paths = args.slice(args.indexOf('--') + 1);
      if (!repo) {
        emit(1);
        return;
      }
      const pool = repo.pool!;
      const before = pool.length;
      repo.pool = pool.filter((f, i) => i >= repo.changes || !paths.includes(f.path));
      repo.changes -= before - repo.pool.length;
      if (args[0] === 'commit') {
        const log = repo.log!;
        log.unshift({
          h: Math.random().toString(16).slice(2, 9),
          s: args[2].split('\n')[0],
          a: 'Daniel Velasco',
          w: 'just now',
        });
        repo.ahead++;
        repo.since++;
        out(
          '[' +
            repo.cur +
            ' ' +
            log[0].h +
            '] ' +
            args[2].split('\n')[0] +
            '\n ' +
            (before - repo.pool.length) +
            ' files changed\n',
        );
      }
      emit(0);
    });
  else if (args[0] === 'revert')
    later(() => {
      const repo = repoOf(),
        c = repo && repo.log!.find((x) => args[2].startsWith(x.h));
      if (!repo || !c) {
        emit(1);
        return;
      }
      const log = repo.log!;
      log.unshift({
        h: Math.random().toString(16).slice(2, 9),
        s: 'Revert "' + c.s + '"',
        a: 'Daniel Velasco',
        w: 'just now',
      });
      repo.ahead++;
      repo.since++;
      out(
        '[' + repo.cur + ' ' + log[0].h + '] Revert "' + c.s + '"\n 2 files changed, 2 insertions(+), 3 deletions(-)\n',
      );
      emit(0);
    });
  else if (args[0] === 'pull')
    later(() => {
      const repo = repoOf();
      if (repo) repo.behind = 0;
      out('Updating 1a2b3c4..5d6e7f8\nFast-forward\n src/Minicart.tsx | 4 ++--\n');
      emit(0);
    });
  else if (args[0] === 'push')
    later(() => {
      const repo = repoOf();
      if (repo) repo.ahead = 0;
      out('branch set up to track origin\n');
      emit(0);
    });
  else if (args[0] === 'stash')
    later(() => {
      const repo = repoOf();
      if (repo) repo.changes = 0;
      out('Saved working directory\n');
      emit(0);
    });
  else if (a.startsWith('workspace use'))
    later(() => {
      files.set(sd + 'workspace.json', JSON.stringify({ currentWorkspace: args[2] }));
      emit(0);
    });
  else if (args[0] === 'switch')
    later(() => {
      const s = readJson<{ account: string; token: string }>(sd + 'session.json');
      s.account = args[1];
      s.token = readJson<Record<string, string>>(sd + 'tokens.json')[args[1]];
      files.set(sd + 'session.json', JSON.stringify(s));
      if (args[2] === '-w') files.set(sd + 'workspace.json', JSON.stringify({ currentWorkspace: args[3] }));
      emit(0);
    });
  else
    later(() => {
      out('info: ok\n');
      emit(0);
    }, 120);
  return proc;
}
