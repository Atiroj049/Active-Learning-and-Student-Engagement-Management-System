import { SignJWT, jwtVerify } from 'jose';
import type { Account, AccountSource } from './account-source.js';

export const SESSION_MINUTES = 30; // C4 Master SEC01

export class AuthService {
  private key: Uint8Array;

  constructor(private accounts: AccountSource, jwtSecret: string) {
    this.key = new TextEncoder().encode(jwtSecret);
  }

  async login(ref: string, password: string): Promise<{ account: Account; token: string } | null> {
    const account = await this.accounts.verify(ref, password);
    if (!account) return null;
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
