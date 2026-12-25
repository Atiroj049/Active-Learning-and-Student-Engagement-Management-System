import { SignJWT, jwtVerify } from 'jose';
import type { Account, AccountSource } from './account-source.js';

export const SESSION_MINUTES = 30; // C4 Master SEC01
export const LOGIN_TRIES = 5;
export const LOGIN_WAIT_MINUTES = 5; // openapi.yaml, 429 LOGIN_RATE_LIMITED

export class AuthService {
  private key: Uint8Array;
  // shortcut: kept in memory, so a restart clears it; move it to the database if more than one API process runs
  private tries = new Map<string, { count: number; until: number }>();

  constructor(private accounts: AccountSource, jwtSecret: string) {
    this.key = new TextEncoder().encode(jwtSecret);
  }

  // Same answer for a ref that does not exist, so it does not tell which accounts are real (P5-CFR04.02)
  async login(ref: string, password: string): Promise<{ account: Account; token: string } | 'wait' | null> {
    const now = Date.now();
    for (const [k, t] of this.tries) if (t.until <= now) this.tries.delete(k);
    const count = this.tries.get(ref)?.count ?? 0;
    if (count >= LOGIN_TRIES) return 'wait';
    // counted before the check, so tries sent at the same moment cannot slip past the limit
    this.tries.set(ref, { count: count + 1, until: now + LOGIN_WAIT_MINUTES * 60_000 });
    const account = await this.accounts.verify(ref, password);
    if (!account) return null;
    this.tries.delete(ref);
    const token = await new SignJWT({ displayName: account.displayName, role: account.role })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(account.ref)
      .setIssuedAt()
      .setExpirationTime(`${SESSION_MINUTES}m`)
      .sign(this.key);
    return { account, token };
  }

  async verify(token: string): Promise<Account | null> {
    try {
      const { payload } = await jwtVerify(token, this.key, { algorithms: ['HS256'] });
      return { ref: payload.sub!, displayName: payload.displayName as string, role: payload.role as Account['role'] };
    } catch {
      return null;
    }
  }
}
