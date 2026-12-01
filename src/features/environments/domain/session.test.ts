import { describe, expect, it } from 'vitest';
import { readSession } from './session.js';

const jwt = (exp: number): string => 'x.' + Buffer.from(JSON.stringify({ exp })).toString('base64url') + '.y';

describe('readSession', () => {
  it('reads the session, the workspace and the saved logins, the current token winning', () => {
    const tok = jwt(2000);
    const rs = readSession(
      JSON.stringify({ account: 'acme', login: 'd@a.com', token: tok }),
      JSON.stringify({ currentWorkspace: 'dev' }),
      JSON.stringify({ zeta: tok, acme: 'old', acme_refresh_token: 'r' }),
    );
    expect(rs.session.workspace).toBe('dev');
    expect(rs.accounts.map((a) => a.name)).toEqual(['acme', 'zeta']);
    expect(rs.accounts[0]?.hasRefresh).toBe(true);
    expect(rs.accounts[0]?.token).toBe(tok);
  });
  it('keeps every field of session.json that is a non-empty string', () => {
    const tok = jwt(3000);
    const rs = readSession(
      JSON.stringify({ account: 'acme', login: 'd@a.com', lastAccount: '', token: tok }),
      JSON.stringify({ currentWorkspace: 7 }),
      null,
    );
    expect(rs.session).toEqual({ account: 'acme', login: 'd@a.com', lastAccount: null, token: tok, workspace: null });
    expect(rs.accounts).toEqual([{ name: 'acme', token: tok, expiresAt: 3000, hasRefresh: false }]);
  });
  it('treats missing or broken files as no login', () => {
    const rs = readSession(null, '{not json', 'null');
    expect(rs.session).toEqual({ account: null, login: null, lastAccount: null, token: null, workspace: null });
    expect(rs.accounts).toEqual([]);
  });
  it('skips refresh tokens and values that are not strings in tokens.json', () => {
    const rs = readSession(
      null,
      null,
      JSON.stringify({ b: 'fake.token.b', a: 5, b_refresh_token: 'r', c_refresh_token: 'r' }),
    );
    expect(rs.accounts).toEqual([{ name: 'b', token: 'fake.token.b', expiresAt: null, hasRefresh: true }]);
  });
});
