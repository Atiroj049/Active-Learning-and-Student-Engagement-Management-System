import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '../src/modules/access/password.js';

describe('verifyPassword', () => {
  it('accepts the right password and rejects a wrong one', () => {
    const stored = hashPassword('pass1234');
    expect(verifyPassword('pass1234', stored)).toBe(true);
    expect(verifyPassword('pass12345', stored)).toBe(false);
  });

  it('rejects any password when the stored hash is malformed', () => {
    expect(verifyPassword('anything', 'scrypt$aa$zz')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$aa$abcd')).toBe(false);
  });
});
