import type { VtexAccount, VtexSession } from '../../../app/state.js';
import { isRecord } from '../../../shared/json.js';
import { jwtExpiry } from '../../../shared/token.js';

export interface SessionFiles {
  readonly session: VtexSession;
  readonly accounts: VtexAccount[];
}
export function readSession(
  sessionJson: string | null,
  workspaceJson: string | null,
  tokensJson: string | null,
): SessionFiles {
  const text = (o: unknown, k: string): string | null => {
    const v = isRecord(o) ? o[k] : undefined;
    return typeof v === 'string' && v ? v : null;
  };
  const parse = (t: string | null): unknown => {
    try {
      return t ? JSON.parse(t) : null;
    } catch {
      return null;
    }
  };
  const s = parse(sessionJson),
    w = parse(workspaceJson),
    t = parse(tokensJson);
  const session = {
    account: text(s, 'account'),
    login: text(s, 'login'),
    lastAccount: text(s, 'lastAccount'),
    token: text(s, 'token'),
    workspace: text(w, 'currentWorkspace'),
  };
  const accounts: VtexAccount[] = [];
  if (isRecord(t)) {
    for (const [key, value] of Object.entries(t)) {
      if (key.endsWith('_refresh_token') || typeof value !== 'string') continue;
      accounts.push({
        name: key,
        token: value,
        expiresAt: jwtExpiry(value),
        hasRefresh: key + '_refresh_token' in t,
      });
    }
  }
  if (session.account && session.token) {
    const saved = accounts.find((a) => a.name === session.account);
    if (saved) {
      saved.token = session.token;
      saved.expiresAt = jwtExpiry(session.token);
    } else
      accounts.push({
        name: session.account,
        token: session.token,
        expiresAt: jwtExpiry(session.token),
        hasRefresh: false,
      });
  }
  accounts.sort((a, b) => a.name.localeCompare(b.name));
  return { session, accounts };
}
