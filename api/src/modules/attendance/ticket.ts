import { createHmac, timingSafeEqual } from 'node:crypto';

// CR-8 E-ticket: "P5T1.<activityId>.<studentRef>.<mac>". Static (no expiry) so students can save it as an image;
// one ticket per (activity, student), valid on every activity day. 128-bit HMAC keeps the QR small.
const PREFIX = 'P5T1';
const mac = (secret: string, body: string) => createHmac('sha256', `${secret}:eticket`).update(body).digest('base64url').slice(0, 22);

export function signTicket(secret: string, activityId: number, studentRef: string) {
  const body = `${PREFIX}.${activityId}.${studentRef}`;
  return `${body}.${mac(secret, body)}`;
}

export function verifyTicket(secret: string, token: unknown): { activityId: number; studentRef: string } | null {
  if (typeof token !== 'string' || token.length > 200) return null;
  const parts = token.trim().split('.');
  if (parts.length !== 4 || parts[0] !== PREFIX) return null;
  const given = Buffer.from(parts[3]);
  const expected = Buffer.from(mac(secret, parts.slice(0, 3).join('.')));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  return { activityId: Number(parts[1]), studentRef: parts[2] };
}
