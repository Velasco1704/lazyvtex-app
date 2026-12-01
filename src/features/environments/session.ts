import type { Env, EnvRef } from '../../app/state.js';
import { nowSec, rt, sessionDir } from '../../app/state.js';
import { readText } from '../../platform/fs.js';
import { P } from '../../platform/paths.js';
import type { TokenStatus } from '../../shared/token.js';
import { jwtExpiry, tokenStatus } from '../../shared/token.js';
import { readSession } from './domain/session.js';

export async function loadSession(env: Env): Promise<boolean> {
  const dir = sessionDir(env);
  const [a, b, c] = await Promise.all([
    readText(P(dir, 'session.json')),
    readText(P(dir, 'workspace.json')),
    readText(P(dir, 'tokens.json')),
  ]);
  const { session, accounts } = readSession(a, b, c);
  const r = rt(env);
  const changed = r.session.account !== session.account || r.session.workspace !== session.workspace;
  r.session = session;
  r.accounts = accounts;
  return changed;
}
export function tokenLeft(env: EnvRef): number | null {
  const r = rt(env),
    acc = r.accounts.find((a) => a.name === r.session.account),
    exp = acc ? acc.expiresAt : jwtExpiry(r.session.token);
  return exp == null ? null : Math.max(0, Math.min(1, (exp - nowSec()) / 86400));
}
export function tokenOf(env: EnvRef): TokenStatus {
  const r = rt(env);
  const acc = r.accounts.find((a) => a.name === r.session.account);
  return tokenStatus(acc ? acc.expiresAt : jwtExpiry(r.session.token), nowSec());
}
