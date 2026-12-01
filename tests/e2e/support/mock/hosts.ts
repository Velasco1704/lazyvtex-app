import { files } from './fs';
import type {
  BitbucketMock,
  ExecOptions,
  ExecResult,
  GithubMock,
  Json,
  SecretRequestRecord,
  SecretsBridge,
  SecretValueRecord,
} from './types';

const ok = (stdout: string, code = 0, stderr = ''): ExecResult => ({ stdout, stderr, code });
const github = (): GithubMock => (window.__gh ||= { installed: true, account: 'acme-dev', prs: {}, calls: [] });
const bitbucket = (): BitbucketMock =>
  (window.__bb ||= { saved: null, accepts: 'made-up-api-token', prs: {}, statuses: {}, requests: [], saves: 0 });
const folderOf = (cwd: string | undefined): string => (cwd || '').replace(/\/+$/, '').split('/').pop() || '';

export function remoteOf(root: string): string | null {
  return (window.__remotes || {})[folderOf(root)] || null;
}
function words(cmd: string): string[] {
  const out: string[] = [];
  const re = /'((?:[^']|'\\'')*)'|(\S+)/g;
  for (let m = re.exec(cmd); m; m = re.exec(cmd)) out.push(m[1] !== undefined ? m[1].replace(/'\\''/g, "'") : m[2]);
  return out;
}
const flag = (args: string[], name: string): string => {
  const at = args.indexOf(name);
  return at < 0 ? '' : args[at + 1] || '';
};
export function ghExec(cmd: string, o?: ExecOptions): ExecResult | null {
  if (!cmd.startsWith('gh ')) return null;
  const gh = github();
  gh.calls.push({ cmd, cwd: o && o.cwd, env: Object.keys((o && o.env) || {}) });
  if (!gh.installed) return ok('', 127, 'zsh:1: command not found: gh\n');
  if (cmd.startsWith('gh auth status'))
    return gh.account
      ? ok(
          'github.com\n  ✓ Logged in to github.com account ' +
            gh.account +
            ' (keyring)\n  - Active account: true\n  - Git operations protocol: ssh\n  - Token: gho_************************************\n',
        )
      : ok('', 1, 'You are not logged into any GitHub hosts. To log in, run: gh auth login\n');
  if (!gh.account) return ok('', 4, 'To get started with GitHub CLI, please run:  gh auth login\n');
  const args = words(cmd);
  if (gh.fail) return ok('', 1, gh.fail + '\n');
  if (cmd.startsWith('gh pr view ')) {
    const pr = gh.prs[args[3]];
    return pr ? ok(JSON.stringify(pr) + '\n') : ok('', 1, 'no pull requests found for branch "' + args[3] + '"\n');
  }
  if (cmd.startsWith('gh pr create ')) {
    const head = flag(args, '--head'),
      repo = flag(args, '--repo'),
      number = 12 + Object.keys(gh.prs).length + 1,
      url = 'https://github.com/' + repo + '/pull/' + number;
    gh.prs[head] = {
      number,
      title: flag(args, '--title'),
      state: 'OPEN',
      isDraft: args.includes('--draft'),
      url,
      baseRefName: flag(args, '--base'),
      headRefName: head,
      author: { login: gh.account },
      reviewDecision: 'REVIEW_REQUIRED',
      mergeable: 'MERGEABLE',
      statusCheckRollup: [],
      body: String(files.get(flag(args, '--body-file')) ?? ''),
    };
    return ok(
      '\nCreating pull request for ' + head + ' into ' + flag(args, '--base') + ' in ' + repo + '\n\n' + url + '\n',
    );
  }
  return ok('', 1, 'unknown command in the mock: ' + cmd + '\n');
}
const reply = (status: number, body: unknown): ExecResult =>
  ok(
    'HTTP/2 ' +
      status +
      ' \r\ncontent-type: application/json; charset=utf-8\r\n\r\n' +
      JSON.stringify(body) +
      '\n@@LV ' +
      status +
      ' 0.051\n',
  );
const refuse = (reason: string): ExecResult => ok('', 2, reason + '\n');
let stored: SecretValueRecord | null = null;
function bitbucketApi(r: SecretRequestRecord, body: string | undefined, using: SecretValueRecord): ExecResult {
  const bb = bitbucket(),
    u = new URL(r.url),
    path = decodeURIComponent(u.pathname);
  if (using.secret !== bb.accepts)
    return reply(401, { type: 'error', error: { message: 'Token is invalid or expired' } });
  if (path === '/2.0/user') return reply(200, { display_name: 'Ana Dev', nickname: 'ana' });
  const m = /^\/2\.0\/repositories\/([^/]+)\/([^/]+)\/pullrequests(?:\/(\d+)\/statuses)?$/.exec(path);
  if (!m) return reply(404, { type: 'error', error: { message: 'Resource not found' } });
  const repo = m[1] + '/' + m[2],
    list = (bb.prs[repo] ||= []);
  if (m[3]) return reply(200, { values: bb.statuses[m[3]] || [] });
  if (r.method === 'GET') {
    const branch = (/^source\.branch\.name="(.*)"$/.exec(u.searchParams.get('q') || '') || [])[1];
    return reply(200, {
      values: list.filter((pr) => ((pr.source as Json).branch as Json).name === branch).reverse(),
    });
  }
  if (r.method === 'POST') {
    const sent = JSON.parse(body || '{}') as Json,
      id = 40 + list.length + 1,
      pr: Json = {
        id,
        title: sent.title,
        description: sent.description,
        state: 'OPEN',
        draft: sent.draft === true,
        links: { html: { href: 'https://bitbucket.org/' + repo + '/pull-requests/' + id } },
        source: sent.source,
        destination: sent.destination,
        author: { display_name: 'Ana Dev' },
        participants: [],
      };
    list.push(pr);
    return reply(201, pr);
  }
  return reply(405, { type: 'error', error: { message: 'Method not allowed' } });
}
export function secretsBridge(): SecretsBridge {
  const named = (name: string): void => {
    if (name !== 'bitbucket') throw new Error('Unknown secret ' + name);
  };
  return {
    status: async (name) => {
      named(name);
      const saved = bitbucket().saved;
      return { saved: !!saved, label: saved ? saved.label : '' };
    },
    save: async (name, value) => {
      named(name);
      const bb = bitbucket();
      stored = { label: value.label, secret: value.secret };
      bb.saved = { label: value.label };
      bb.saves++;
    },
    remove: async (name) => {
      named(name);
      stored = null;
      bitbucket().saved = null;
    },
    request: async (request) => {
      const bb = bitbucket(),
        record: SecretRequestRecord = {
          name: request.name,
          method: request.method,
          url: request.url,
          headers: { ...(request.headers || {}) },
          body: request.body ?? null,
          unsaved: request.unsaved ? request.unsaved.label : null,
        };
      bb.requests.push(record);
      if (request.name !== 'bitbucket') return refuse('Unknown secret ' + request.name);
      let u: URL;
      try {
        u = new URL(request.url);
      } catch {
        return refuse('That is not a full URL');
      }
      if (!/^[\x21-\x7e]+$/.test(request.url)) return refuse('The URL has a character that is not printable ASCII');
      if (u.protocol !== 'https:' || u.hostname !== 'api.bitbucket.org' || u.username || u.password || u.port)
        return refuse('Only https://api.bitbucket.org can be asked with this secret');
      if (!/^(GET|HEAD|POST|PUT|PATCH|DELETE)$/.test(request.method)) return refuse('Unknown method');
      if (Object.keys(request.headers || {}).some((k) => /^(host|authorization|proxy-authorization|cookie)$/i.test(k)))
        return refuse('That header is set by the app');
      const using = request.unsaved
        ? { ...request.unsaved }
        : bb.saved
          ? stored || { label: bb.saved.label, secret: bb.accepts }
          : null;
      if (!using) return refuse('No credential is saved for bitbucket');
      if (window.__offline) return ok('\n@@LV 000 0.000\n', 6, 'curl: (6) Could not resolve host: api.bitbucket.org\n');
      return bitbucketApi(record, request.body, using);
    },
  };
}
