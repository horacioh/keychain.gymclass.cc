import type { D1Database, Request } from '@cloudflare/workers-types';

const SESSION_SECONDS = 60 * 60 * 8;
const LOGIN_WINDOW = 15 * 60;
const COOKIE = 'keychain-admin';
const encode = (text: string) => new TextEncoder().encode(text);
const hex = (bytes: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
const hash = async (text: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode(text)));
const now = () => Math.floor(Date.now() / 1000);

export async function passwordMatches(provided: string, expected: string) {
  const [a, b] = await Promise.all([hash(provided), hash(expected)]);
  let diff = 0;
  for (let index = 0; index < a.length; index++) diff |= a[index] ^ b[index];
  return diff === 0;
}

async function passwordTag(token: string, password: string) {
  const key = await crypto.subtle.importKey('raw', encode(token), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, encode(password)));
}

function tokenFrom(request: Request) {
  const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)keychain-admin=([a-f0-9]{64})(?:;|$)/)?.[1];
  return token ?? null;
}

function cookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE}=${value}; Path=/api/admin; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

export async function isAuthenticated(request: Request, db: D1Database, password: string) {
  const token = tokenFrom(request);
  if (!token) return false;
  const session = await db.prepare('SELECT password_tag FROM admin_sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(hex(await hash(token)), now()).first<{ password_tag: string }>();
  return session?.password_tag === await passwordTag(token, password);
}

export async function createSession(request: Request, db: D1Database, password: string) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const timestamp = now();
  await db.batch([
    db.prepare('DELETE FROM admin_sessions WHERE expires_at <= ?').bind(timestamp),
    db.prepare('INSERT INTO admin_sessions (token_hash, password_tag, expires_at) VALUES (?, ?, ?)')
      .bind(hex(await hash(token)), await passwordTag(token, password), timestamp + SESSION_SECONDS),
  ]);
  return cookie(request, token, SESSION_SECONDS);
}

export async function endSession(request: Request, db: D1Database) {
  const token = tokenFrom(request);
  if (token) await db.prepare('DELETE FROM admin_sessions WHERE token_hash = ?').bind(hex(await hash(token))).run();
  return cookie(request, '', 0);
}

export async function registerLoginAttempt(request: Request, db: D1Database) {
  const client = hex(await hash(request.headers.get('CF-Connecting-IP') ?? 'local'));
  const timestamp = now();
  const cutoff = timestamp - LOGIN_WINDOW;
  const batch = await db.batch<{ attempts: number }>([
    db.prepare('DELETE FROM admin_login_attempts WHERE window_start <= ?').bind(cutoff),
    db.prepare(`INSERT INTO admin_login_attempts (client, window_start, attempts) VALUES (?, ?, 1)
      ON CONFLICT (client) DO UPDATE SET attempts = min(attempts + 1, 11)
      RETURNING attempts`).bind(client, timestamp),
  ]);
  return { client, allowed: (batch[1].results[0]?.attempts ?? 11) <= 10 };
}
