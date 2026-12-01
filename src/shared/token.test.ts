import { describe, expect, it } from 'vitest';
import { jwtExpiry, mask, tokenStatus } from './token.js';

const tok = 'x.' + Buffer.from(JSON.stringify({ exp: 2000 })).toString('base64url') + '.y';

describe('token helpers', () => {
  it('reads the expiry of a JWT', () => {
    expect(jwtExpiry(tok)).toBe(2000);
  });
  it('describes how long a token lasts', () => {
    expect(tokenStatus(2000, 1000)).toEqual({ state: 'expiring', text: 'valid 16m' });
    expect(tokenStatus(1000, 2000).state).toBe('expired');
  });
  it('masks a long token', () => {
    expect(mask('abcdefghijklmnopqrstuvwxyz')).toBe('abcdef…wxyz');
  });
});
