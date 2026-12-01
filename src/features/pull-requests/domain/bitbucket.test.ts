import { describe, expect, it } from 'vitest';
import type { PrDraft } from '../types.js';
import {
  BB_TOKEN_SCOPES,
  BB_TOKEN_URL,
  bb,
  bbHeaders,
  bbProblem,
  bbUnsent,
  parseBbCreated,
  parseBbList,
  parseBbStatuses,
} from './bitbucket.js';

const draft = (extra: Partial<PrDraft> = {}): PrDraft => ({
  title: 'Add zoom',
  body: 'Shows the zoom on the gallery',
  base: 'main',
  head: 'feature/zoom',
  draft: false,
  ...extra,
});
const one = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: 7,
  title: 'Add zoom to the PDP gallery',
  state: 'OPEN',
  draft: false,
  links: { html: { href: 'https://bitbucket.org/acme/store-theme/pull-requests/7' } },
  source: { branch: { name: 'feature/zoom' } },
  destination: { branch: { name: 'main' } },
  author: { display_name: 'Ana Dev', nickname: 'ana' },
  participants: [],
  ...extra,
});
const list = (...values: unknown[]): string => JSON.stringify({ values });

describe('the requests to Bitbucket', () => {
  it('always go to api.bitbucket.org over https', () => {
    const urls = [
      bb.user().url,
      bb.list('acme', 'store-theme', 'main').url,
      bb.statuses('acme', 'store-theme', 7).url,
      bb.create('acme', 'store-theme', draft()).url,
    ];
    for (const url of urls) expect(new URL(url).origin, url).toBe('https://api.bitbucket.org');
  });
  it('checks a credential with the account it belongs to', () => {
    expect(bb.user()).toEqual({ method: 'GET', url: 'https://api.bitbucket.org/2.0/user' });
  });
  it('asks for the pull requests of the branch in every state, the newest first, with who reviewed', () => {
    const call = bb.list('acme', 'store-theme', 'feature/zoom'),
      url = new URL(call.url);
    expect(call.method).toBe('GET');
    expect(url.pathname).toBe('/2.0/repositories/acme/store-theme/pullrequests');
    expect(url.searchParams.get('q')).toBe('source.branch.name="feature/zoom"');
    expect(url.searchParams.getAll('state')).toEqual(['OPEN', 'MERGED', 'DECLINED']);
    expect(url.searchParams.get('sort')).toBe('-created_on');
    expect(url.searchParams.get('fields')).toBe('+values.participants');
    expect(call.url).toContain('q=source.branch.name%3D%22feature%2Fzoom%22&state=OPEN&state=MERGED&state=DECLINED');
  });
  it('keeps a branch with a quote inside the filter', () => {
    const q = new URL(bb.list('acme', 'store-theme', 'fix/"x"\\y&state=ALL').url).searchParams.get('q');
    expect(q).toBe('source.branch.name="fix/\\"x\\"\\\\y&state=ALL"');
  });
  it('asks for the build statuses of a pull request', () => {
    expect(bb.statuses('acme', 'store-theme', 7)).toEqual({
      method: 'GET',
      url: 'https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests/7/statuses?pagelen=50',
    });
  });
  it('creates with the title, the description and both branches, and draft only when asked', () => {
    const call = bb.create('acme', 'store-theme', draft());
    expect([call.method, call.url]).toEqual([
      'POST',
      'https://api.bitbucket.org/2.0/repositories/acme/store-theme/pullrequests',
    ]);
    expect(JSON.parse(call.body || '')).toEqual({
      title: 'Add zoom',
      description: 'Shows the zoom on the gallery',
      source: { branch: { name: 'feature/zoom' } },
      destination: { branch: { name: 'main' } },
    });
    expect(JSON.parse(bb.create('acme', 'store-theme', draft({ draft: true })).body || '').draft).toBe(true);
  });
  it('links to where an API token is created and names the scopes it needs', () => {
    expect(BB_TOKEN_URL).toBe('https://id.atlassian.com/manage-profile/security/api-tokens');
    expect(BB_TOKEN_SCOPES).toEqual([
      'read:pullrequest:bitbucket',
      'write:pullrequest:bitbucket',
      'read:repository:bitbucket',
      'read:user:bitbucket',
    ]);
  });
});

describe('what the native app accepts', () => {
  const PRINTABLE = /^[\x21-\x7e]+$/;
  it('gets every address in printable ASCII, whatever the branch is called', () => {
    for (const branch of ['feature/menú principal', 'fix/ñandú café', 'release/日本語', 'a b\tc', 'weird"quote\\']) {
      const url = bb.list('acme', 'store-theme', branch).url;
      expect(url, branch).toMatch(PRINTABLE);
      expect(new URL(url).searchParams.get('q'), branch).toBe(
        'source.branch.name="' + branch.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"',
      );
    }
    expect(bb.list('acme', 'store-theme', 'feature/menú principal').url).toContain(
      'q=source.branch.name%3D%22feature%2Fmen%C3%BA%20principal%22',
    );
    expect(bb.statuses('acme', 'store-theme', 7).url).toMatch(PRINTABLE);
    expect(bb.create('acme', 'store-theme', draft({ head: 'feature/menú principal' })).url).toMatch(PRINTABLE);
  });
  it('keeps a branch with accents as it is in the body of a new pull request', () => {
    const body = JSON.parse(bb.create('acme', 'store-theme', draft({ head: 'feature/menú principal' })).body || '');
    expect(body.source.branch.name).toBe('feature/menú principal');
  });
  it('never gets a header the native app sets or refuses', () => {
    const refused = ['host', 'authorization', 'proxy-authorization', 'cookie'];
    for (const call of [bb.user(), bb.list('acme', 'store-theme', 'main'), bb.create('acme', 'store-theme', draft())]) {
      const names = Object.keys(bbHeaders(call)).map((k) => k.toLowerCase());
      expect(names.filter((name) => refused.includes(name))).toEqual([]);
      for (const [name, value] of Object.entries(bbHeaders(call))) expect(name + value).toMatch(/^[\x20-\x7e]+$/);
    }
    expect(bbHeaders(bb.user())).toEqual({ Accept: 'application/json' });
    expect(bbHeaders(bb.create('acme', 'store-theme', draft()))).toEqual({
      Accept: 'application/json',
      'Content-Type': 'application/json',
    });
  });
});

describe('bbUnsent', () => {
  it('gives the reason the native app wrote when it refused the request', () => {
    expect(
      bbUnsent('Only https://api.bitbucket.org can be asked with this secret\n', 'The request could not be made'),
    ).toEqual({
      ok: false,
      error:
        'The app did not send the request to Bitbucket: Only https://api.bitbucket.org can be asked with this secret',
    });
    expect(bbUnsent('\n  No credential is saved for bitbucket  \nmore\n', null)).toEqual({
      ok: false,
      error: 'The app did not send the request to Bitbucket: No credential is saved for bitbucket',
    });
  });
  it('gives the reason of curl when the request left and did not arrive', () => {
    expect(
      bbUnsent('curl: (6) Could not resolve host: api.bitbucket.org\n', 'Could not resolve host: api.bitbucket.org'),
    ).toEqual({ ok: false, error: 'Could not reach Bitbucket: Could not resolve host: api.bitbucket.org' });
  });
  it('still says something when nothing was written', () => {
    expect(bbUnsent('', 'The request could not be made')).toEqual({
      ok: false,
      error: 'Could not reach Bitbucket: The request could not be made',
    });
    expect(bbUnsent('', null)).toEqual({
      ok: false,
      error: 'Could not reach Bitbucket: the request could not be made',
    });
  });
  it('keeps the reason to one line of a readable length', () => {
    const out = bbUnsent('x'.repeat(900) + '\n', null);
    expect(out.ok ? '' : out.error.length).toBeLessThan(300);
  });
});

describe('parseBbList', () => {
  it('reads the newest pull request into the one model of the block', () => {
    expect(parseBbList(list(one(), one({ id: 3 })))).toEqual({
      ok: true,
      value: {
        number: 7,
        title: 'Add zoom to the PDP gallery',
        state: 'open',
        url: 'https://bitbucket.org/acme/store-theme/pull-requests/7',
        base: 'main',
        head: 'feature/zoom',
        author: 'Ana Dev',
        review: null,
        checks: [],
      },
    });
  });
  it('answers no pull request for an empty list', () => {
    expect(parseBbList(list())).toEqual({ ok: true, value: null });
  });
  it('tells draft, merged and declined apart', () => {
    const state = (extra: Record<string, unknown>): unknown => {
      const read = parseBbList(list(one(extra)));
      return read.ok && read.value ? read.value.state : read;
    };
    expect(state({ draft: true })).toBe('draft');
    expect(state({ state: 'MERGED' })).toBe('merged');
    expect(state({ state: 'DECLINED' })).toBe('closed');
    expect(state({ state: 'SUPERSEDED' })).toBe('closed');
  });
  it('reads the review from the participants', () => {
    const review = (...participants: unknown[]): unknown => {
      const read = parseBbList(list(one({ participants })));
      return read.ok && read.value ? read.value.review : read;
    };
    const reviewer = (state: string | null, approved = false): unknown => ({ role: 'REVIEWER', state, approved });
    expect(review()).toBe(null);
    expect(review({ role: 'PARTICIPANT', state: null, approved: false })).toBe(null);
    expect(review(reviewer(null))).toBe('required');
    expect(review(reviewer('approved', true))).toBe('approved');
    expect(review(reviewer(null, true))).toBe('approved');
    expect(review(reviewer('approved', true), reviewer('changes_requested'))).toBe('changes');
  });
  it('refuses an answer it cannot read, and a link that is not https', () => {
    const unreadable = { ok: false, error: 'Bitbucket sent an answer that could not be read' };
    expect(parseBbList('<html>')).toEqual(unreadable);
    expect(parseBbList('{}')).toEqual(unreadable);
    expect(parseBbList(list(one({ links: { html: { href: 'javascript:alert(1)' } } })))).toEqual(unreadable);
  });
});

describe('parseBbStatuses', () => {
  it('reads each build with its state and its link', () => {
    const body = JSON.stringify({
      values: [
        {
          name: 'Pipeline #41',
          key: 'p41',
          state: 'SUCCESSFUL',
          url: 'https://bitbucket.org/acme/store-theme/pipelines/41',
        },
        { name: '', key: 'sonar', state: 'FAILED', url: 'http://ci.acme.test/1' },
        { name: 'e2e', state: 'INPROGRESS' },
        { name: 'deploy', state: 'STOPPED' },
      ],
    });
    expect(parseBbStatuses(body)).toEqual([
      { name: 'Pipeline #41', state: 'passed', url: 'https://bitbucket.org/acme/store-theme/pipelines/41' },
      { name: 'sonar', state: 'failed', url: null },
      { name: 'e2e', state: 'running', url: null },
      { name: 'deploy', state: 'failed', url: null },
    ]);
    expect(parseBbStatuses('nope')).toEqual([]);
  });
});

describe('parseBbCreated and bbProblem', () => {
  it('reads the number and the address of the new pull request', () => {
    expect(
      parseBbCreated(
        JSON.stringify(
          one({ id: 8, links: { html: { href: 'https://bitbucket.org/acme/store-theme/pull-requests/8' } } }),
        ),
      ),
    ).toEqual({
      ok: true,
      value: { number: 8, url: 'https://bitbucket.org/acme/store-theme/pull-requests/8' },
    });
    expect(parseBbCreated('{}')).toEqual({ ok: false, error: 'Bitbucket sent an answer that could not be read' });
  });
  it('says why Bitbucket refused, with what it wrote', () => {
    expect(bbProblem(401, '')).toEqual({
      ok: false,
      error: 'Bitbucket refused the saved email and API token (401)',
      auth: true,
    });
    expect(
      bbProblem(403, '{"error":{"message":"Your credentials lack one or more required privilege scopes."}}'),
    ).toEqual({
      ok: false,
      error:
        'Bitbucket refused the saved email and API token (403): Your credentials lack one or more required privilege scopes.',
      auth: true,
    });
    expect(bbProblem(404, '{"error":{"message":"Repository acme/x not found"}}')).toEqual({
      ok: false,
      error: 'Bitbucket did not find it (404): Repository acme/x not found',
    });
    expect(bbProblem(400, '{"error":{"message":"There are no changes to be pulled"}}')).toEqual({
      ok: false,
      error: 'Bitbucket answered 400: There are no changes to be pulled',
    });
    expect(bbProblem(500, '<html>')).toEqual({ ok: false, error: 'Bitbucket answered 500' });
  });
});
