// ADR-05: every account source returns the same shape; P5 then issues its own JWT.
export const ROLES = ['student', 'organizer', 'recorder'] as const;
export type Role = (typeof ROLES)[number];

export type Account = { ref: string; displayName: string; role: Role };

export interface AccountSource {
  verify(ref: string, password: string): Promise<Account | null>;
}
