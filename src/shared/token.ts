import { isRecord } from './json.js';
import { span } from './time.js';

export type TokenState = 'unknown' | 'expired' | 'expiring' | 'valid';
export interface TokenStatus {
  readonly state: TokenState;
  readonly text: string;
}
export function jwtExpiry(token: string | null | undefined): number | null {
  try {
    const payload = String(token).split('.')[1];
    if (!payload) return null;
    const b64 = payload.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
    const json: unknown = JSON.parse(atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4)));
    return isRecord(json) && typeof json.exp === 'number' ? Math.floor(json.exp) : null;
  } catch {
    return null;
  }
}
export function tokenStatus(expiresAt: number | null | undefined, now: number): TokenStatus {
  if (expiresAt == null) return { state: 'unknown', text: 'unknown' };
  if (expiresAt <= now) return { state: 'expired', text: 'expired ' + span(now - expiresAt) + ' ago' };
  const left = expiresAt - now;
  return { state: left < 30 * 60 ? 'expiring' : 'valid', text: 'valid ' + span(left) };
}
export function mask(token: string | null | undefined): string {
  const chars = Array.from(String(token || ''));
  if (chars.length <= 12) return '•'.repeat(chars.length);
  return chars.slice(0, 6).join('') + '…' + chars.slice(-4).join('');
}
