import { remoteOf } from './hosts';
import type { ExecOptions, ExecResult, Repo, RepoFile } from './types';

const SEEDS: Record<string, Partial<Repo>> = {
  'store-theme': { changes: 3, ahead: 2, behind: 0, tag: 'v1.4.2', since: 4 },
  'checkout-ui': { changes: 0, ahead: 0, behind: 1, tag: 'v0.8.2', since: 0 },
  'reviews-api': { changes: 0, ahead: 0, behind: 0, tag: 'v2.0.3', since: 0 },
};

const SUBJECTS = (tag: string | null) => [
  'Add zoom to the PDP gallery',
  'Fix header overlap on mobile',
  'Minicart total with coupons',
  "Merge branch 'feature/footer'",
  'Release ' + (tag || 'v0.0.1'),
  'Update footer links',
  'Search suggestions',
  'Shipping bar copy',
  'First version',
];

const AUTHORS = ['Daniel Velasco', 'Daniel Velasco', 'Ana Dev', 'Luis Dev'];

const WHEN = [
  '2 hours ago',
  '5 hours ago',
  '1 day ago',
  '2 days ago',
  '3 days ago',
  '4 days ago',
  '6 days ago',
  '2 weeks ago',
  '3 months ago',
];

const TRACKED = [
  'manifest.json',
  'CHANGELOG.md',
  'store/blocks/header.jsonc',
  'store/blocks/footer.jsonc',
  'store/blocks/home.jsonc',
  'store/blocks/pdp/product.jsonc',
  'store/blocks/pdp/zoom.jsonc',
  'store/routes.json',
  'styles/css/vtex.menu.css',
  'styles/css/vtex.flex-layout.css',
  'react/MinicartTotal.tsx',
  'react/Minicart.tsx',
  'messages/en.json',
  'messages/es.json',
];

const ok = (stdout: string, code = 0, stderr = ''): ExecResult => ({ stdout, stderr, code });

const patch = (path: string, body: string) =>
  'diff --git a/' + path + ' b/' + path + '\nindex 111..222 100644\n--- a/' + path + '\n+++ b/' + path + '\n' + body;

const repoAt = (root: string): Repo => {
  const seed = SEEDS[root.split('/').pop() as string] || {};
  const repo = ((window.__repos ||= {})[root] ||= {
    cur: 'main',
    changes: 0,
    ahead: 0,
    behind: 0,
    tag: null,
    since: 0,
    local: ['main', 'feature/header', 'fix/minicart'],
    remote: ['origin/main', 'origin/feature/header', 'origin/release/2.1'],
    ...seed,
  });
  if (!repo.pool) {
    repo.pool = [
      { xy: ' M', path: 'store/blocks/header.jsonc', num: [2, 1] },
      { xy: ' M', path: 'styles/css/vtex.menu.css', num: [1, 1] },
      { xy: '??', path: 'store/blocks/pdp/zoom.jsonc' },
      { xy: ' D', path: 'store/blocks/old-banner.jsonc', num: [0, 9] },
      { xy: 'R ', path: 'react/MinicartTotal.tsx', orig: 'react/Total.tsx', num: [0, 0] },
    ];
    const log = SUBJECTS(repo.tag).map((sub, i) => ({
      h: (i + 10).toString(16).repeat(4).slice(0, 7),
      s: sub,
      a: AUTHORS[i % 4],
      w: WHEN[i],
      merge: i === 3,
    }));
    if (repo.since) [log[4], log[repo.since]] = [log[repo.since], log[4]];
    else log.splice(0, 0, ...log.splice(4, 1));
    repo.log = log;
    repo.tagAt = log[repo.since].h;
  }
  return repo;
};

const porcelain = (dirty: RepoFile[]) =>
  dirty.map((f) => f.xy + ' ' + (f.orig ? f.orig + ' -> ' : '') + f.path + '\n').join('');

export function gitExec(cmd: string, o?: ExecOptions): ExecResult | null {
  const g = cmd.match(/^(?:\S*git) (.*)$/s);
  if (!g || cmd.startsWith('command')) return null;
  const c = g[1].replace(/^-c \S+ /, ''),
    root = ((o && o.cwd) || '').replace(/\/(store-theme|checkout-ui|reviews-api).*$/, '/$1');
  const repo = repoAt(root);
  const log = repo.log!;
  const dirty = repo.pool!.slice(0, repo.changes),
    full = (h: string) => h + '0'.repeat(33);
  if (c.startsWith('remote get-url origin')) {
    const url = remoteOf(root);
    return url ? ok(url + '\n') : ok('', 2, "error: No such remote 'origin'\n");
  }
  if (c.startsWith('log -1 --pretty=format:%s')) return ok(log[0].s + '\n');
  if (c.startsWith('rev-parse -q --verify REVERT_HEAD')) return ok('', repo.reverting ? 0 : 1);
  if (c.startsWith('rev-parse --short')) return ok(repo.tagAt + '\n');
  if (c.startsWith('rev-list --count')) return ok((c.includes('beta') ? 0 : repo.since) + '\n');
  if (c.startsWith('merge-base --is-ancestor'))
    return ok('', c.includes('beta') && repo.cur !== 'feature/header' ? 1 : 0);
  if (c.startsWith('branch -a --contains'))
    return ok(
      c.includes('beta')
        ? 'feature/header\norigin/feature/header\n'
        : 'main\norigin/main\norigin/HEAD\nfeature/header\norigin/release/2.1\n',
    );
  if (c.startsWith('for-each-ref') && c.includes('refs/tags'))
    return ok(
      repo.tag
        ? (root.endsWith('store-theme') ? 'v1.5.0-beta.0\t5 hours ago\n' : '') + repo.tag + '\t3 days ago\n'
        : '',
    );
  if (c.startsWith('diff --numstat'))
    return ok(
      dirty
        .filter((f) => f.num)
        .map((f) => f.num![0] + '\t' + f.num![1] + '\t' + f.path)
        .join('\n') + '\n',
    );
  if (c.startsWith('diff HEAD -- ')) {
    const f: Partial<RepoFile> = dirty.find((x) => c.includes(x.path)) || {};
    return ok(
      f.xy === ' D'
        ? patch(f.path as string, '@@ -1,3 +0,0 @@\n-{\n-  "banner": {}\n-}\n')
        : f.orig
          ? 'diff --git a/' +
            f.orig +
            ' b/' +
            f.path +
            '\nsimilarity index 100%\nrename from ' +
            f.orig +
            '\nrename to ' +
            f.path +
            '\n'
          : patch(
              f.path || 'x',
              '@@ -1,5 +1,6 @@\n {\n   "header": {\n-    "blocks": ["header-layout.desktop"]\n+    "blocks": ["header-layout.desktop", "header-layout.mobile"]\n+  },\n   "header-layout.desktop": {\n     "children": ["flex-layout.row#header-desktop"]\n',
            ),
    );
  }
  if (c.startsWith('log -n'))
    return ok(
      log
        .map((x, i) =>
          [
            full(x.h),
            x.h,
            x.merge ? 'p1 p2' : 'p1',
            x.a,
            x.w,
            [
              i === 0 ? 'HEAD -> ' + repo.cur : '',
              x.h === repo.tagAt && repo.tag ? 'tag: ' + repo.tag : '',
              i === repo.ahead ? 'origin/' + repo.cur : '',
            ]
              .filter(Boolean)
              .join(', '),
            x.s,
          ].join('\t'),
        )
        .join('\n') + '\n',
    );
  if (c.startsWith('show ')) {
    const x = log.find((y) => c.includes(y.h)) || { merge: false };
    return ok(
      x.merge
        ? ''
        : patch(
            'react/Minicart.tsx',
            '@@ -10,4 +10,5 @@ export const Minicart = () => {\n   const total = useTotal()\n-  return <Total value={total} />\n+  const coupon = useCoupon()\n+  return <Total value={total - coupon} />\n }\n',
          ) +
            patch(
              'messages/en.json',
              '@@ -1,3 +1,4 @@\n {\n+  "store/minicart.coupon": "Coupon",\n   "store/minicart.total": "Total"\n }\n',
            ),
    );
  }
  if (c.startsWith('ls-files')) return ok(TRACKED.join('\n') + '\n');
  if (c.startsWith('fetch'))
    return ok('', window.__offline ? 128 : 0, window.__offline ? 'fatal: unable to access' : '');
  if (c.startsWith('symbolic-ref')) return ok('origin/main\n');
  if (c.startsWith('branch --list')) return ok('main\n');
  if (c.startsWith('describe'))
    return repo.tag ? ok(repo.tag + '-' + repo.since + '-gabc1234\n') : ok('', 128, 'fatal: No names found');
  if (c.startsWith('status --porcelain --branch')) {
    const t = [repo.ahead ? 'ahead ' + repo.ahead : '', repo.behind ? 'behind ' + repo.behind : '']
      .filter(Boolean)
      .join(', ');
    return ok('## ' + repo.cur + '...origin/' + repo.cur + (t ? ' [' + t + ']' : '') + '\n' + porcelain(dirty));
  }
  if (c.startsWith('status --porcelain')) return ok(porcelain(dirty));
  if (c.startsWith('rev-parse --show-toplevel')) return ok(root + '\n');
  if (c.startsWith('branch --show-current')) return ok(repo.cur + '\n');
  if (c.startsWith('for-each-ref'))
    return ok(
      repo.local
        .map(
          (b, i) =>
            'refs/heads/' +
            b +
            '\t' +
            (i + 1) +
            ' days ago\torigin/' +
            b +
            '\t' +
            (b === 'feature/header' ? '[ahead 2]' : ''),
        )
        .concat(
          repo.remote.map((b) => 'refs/remotes/' + b + '\t3 weeks ago\t\t'),
          ['refs/remotes/origin/HEAD\tx\t\t'],
        )
        .join('\n') + '\n',
    );
  if (c.startsWith('worktree list'))
    return ok(
      'worktree ' +
        root +
        '\nHEAD abc\nbranch refs/heads/' +
        repo.cur +
        '\n\nworktree ' +
        root +
        '-worktrees/feat-a\nHEAD def\nbranch refs/heads/fix/minicart\n',
    );
  return ok('', 1);
}
