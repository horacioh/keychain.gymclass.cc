import type { D1Database, Request } from '@cloudflare/workers-types';
import type { Language } from '../../src/config/products';

export const RESERVATION_WINDOW = 60 * 60;
export const VERIFICATION_TTL = 48 * 60 * 60;
const MAX_ATTEMPTS = 60;
const TEST_SECRET = '1x0000000000000000000000000000000AA';
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
export const idempotencyKeyPattern = new RegExp(`^${UUID}$`);
const tokenPattern = new RegExp(`^(${UUID})\\.(\\d{10,12})\\.([a-f0-9]{64})$`);
const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');

export function isLoopback(hostname: string) {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]';
}

async function signingKey(secret: string) {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function payloadHash(body: Record<string, unknown>) {
  const items = Array.isArray(body.items)
    ? body.items.map(item => [item?.id, item?.qty]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))) : body.items;
  const values = ['language', 'name', 'email', 'phone', 'delivery', 'street', 'postalCode', 'city', 'notes', 'total'].map(field => body[field]);
  if (Object.hasOwn(body, 'phoneCode')) values.push(body.phoneCode);
  return hex(await crypto.subtle.digest('SHA-256', encoder.encode(JSON.stringify([...values, items]))));
}

export async function createConfirmationToken(key: string, expires: number, secret: string) {
  const value = `${key}.${expires}`;
  const signature = await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(`reservation:${value}`));
  return `${value}.${hex(signature)}`;
}

export async function checkConfirmationToken(token: string, secret: string, now: number) {
  const claims = await verifyConfirmationSignature(token, secret);
  return claims && claims.expires > now ? claims : null;
}

export async function verifyConfirmationSignature(token: string, secret: string) {
  const match = tokenPattern.exec(token);
  if (!match) return null;
  const [, key, expiry, signature] = match;
  const expires = Number(expiry);
  const bytes = Uint8Array.from(signature.match(/../g)!, b => Number.parseInt(b, 16));
  const valid = await crypto.subtle.verify('HMAC', await signingKey(secret), bytes, encoder.encode(`reservation:${key}.${expiry}`));
  return valid ? { key, expires } : null;
}

export async function registerReservationAttempt(request: Request, db: D1Database, secret: string, now: number) {
  const ip = request.headers.get('CF-Connecting-IP') ?? 'unknown';
  const client = hex(await crypto.subtle.sign('HMAC', await signingKey(secret), encoder.encode(`rate:${ip}`)));
  const result = await db.batch<{ attempts: number }>([
    db.prepare('DELETE FROM reservation_rate_limits WHERE window_start <= ?').bind(now - RESERVATION_WINDOW),
    db.prepare(`INSERT INTO reservation_rate_limits (client, window_start, attempts) VALUES (?, ?, 1)
      ON CONFLICT (client) DO UPDATE SET attempts = attempts + 1
      WHERE attempts < ?
      RETURNING attempts`).bind(client, now, MAX_ATTEMPTS),
  ]);
  return !!result[1].results.length;
}

export async function verifyTurnstile(request: Request, secret: string, token: string) {
  const hostname = new URL(request.url).hostname;
  if (secret === TEST_SECRET && !isLoopback(hostname)) return false;
  const body = new URLSearchParams({ secret, response: token });
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) body.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body, signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error('Turnstile unavailable');
  const result = await response.json() as { success?: boolean; hostname?: string; action?: string };
  return result.success === true && (
    (secret === TEST_SECRET && isLoopback(hostname)) || (result.hostname === hostname && result.action === 'reservation')
  );
}

export function confirmationLink(url: string, language: Language, token: string) {
  const link = new URL('/api/confirm-reservation', url);
  link.searchParams.set('lang', language);
  link.searchParams.set('token', token);
  return link.toString();
}
