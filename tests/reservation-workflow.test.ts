import { Database } from 'bun:sqlite';
import { expect, test, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createActor, waitFor } from 'xstate';
import { onRequestPost as adminPost } from '../functions/api/admin';
import { onRequestGet as openConfirmation, onRequestPost as confirm } from '../functions/api/confirm-reservation';
import { onRequestPost as reserve } from '../functions/api/reservations';
import type { Env } from '../functions/lib/http';
import { checkConfirmationToken, createConfirmationToken, registerReservationAttempt, verifyTurnstile } from '../functions/lib/reservation-security';
import { adminStatusOptions, verifyEmailStatus } from '../src/config/reservation-status';
import { reservationSubmitMachine } from '../src/config/reservation-submit';

const secret = 'synthetic-signing-secret-for-tests';
const now = Math.floor(Date.now() / 1000);
const key = '12e45678-e89b-42d3-a456-426614174000';
const url = 'https://keychains.example.test';
const reservation = {
  name: 'Test Buyer', email: 'buyer@example.test', phone: '600123456',
  language: 'es', delivery: 'pickup', items: [{ id: 'white', qty: 1 }], total: 900, turnstileToken: 'valid',
};

function database() {
  const sql = new Database(':memory:');
  sql.run(readFileSync(new URL('../migrations/0001_reservations.sql', import.meta.url), 'utf8'));
  sql.run(`INSERT INTO reservations (language, name, email, phone, delivery, notes, items, subtotal, shipping)
    VALUES ('en', 'Legacy', 'legacy@example.test', '600000000', 'pickup', '', '[]', 0, 0)`);
  sql.run(readFileSync(new URL('../migrations/0002_verify_reservations.sql', import.meta.url), 'utf8'));

  function prepare(query: string) {
    const statement = sql.query(query);
    return { bind: (...args: (string | number | null)[]) => ({
      first: async () => statement.get(...args),
      run: async () => ({ meta: statement.run(...args) }),
      all: async () => ({ results: statement.all(...args) }),
    }) };
  }
  const db = {
    prepare,
    batch: (queries: { all: () => unknown }[]) => Promise.all(queries.map(query => query.all())),
  } as unknown as Env['RESERVATIONS_DB'];
  return { sql, db };
}

async function withFetch<T>(replacement: (input: string, init: RequestInit) => Promise<Response>, run: () => Promise<T>) {
  const original = globalThis.fetch;
  globalThis.fetch = replacement as unknown as typeof fetch;
  try { return await run(); } finally { globalThis.fetch = original; }
}

function reservationRequest(body = reservation, idempotencyKey = key) {
  return new Request(url + '/api/reservations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey, 'CF-Connecting-IP': '192.0.2.1' },
    body: JSON.stringify(body),
  });
}

test('requires a valid challenge and persists one row for concurrent same-key submissions; sends a signed link', async () => {
  const { sql, db } = database();
  const env = {
    RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret, TURNSTILE_SECRET_KEY: 'synthetic-turnstile',
    RESEND_API_KEY: 'synthetic-resend', RESERVATION_FROM_EMAIL: 'reservas@example.test',
  };
  const reserveWith = (request: Request) => reserve({ request, env } as unknown as Parameters<typeof reserve>[0]);
  let link = '';
  let mailKey = '';
  const replace = mock(async (input: string, init: RequestInit) => {
    if (input.includes('siteverify')) {
      const success = (init.body as URLSearchParams).get('response') === 'valid';
      return Response.json({ success, hostname: 'keychains.example.test', action: 'reservation' });
    }
    const mail = JSON.parse(String(init.body));
    expect(mail.to).toEqual([reservation.email]);
    expect(mail.from).toBe(env.RESERVATION_FROM_EMAIL);
    mailKey = new Headers(init.headers).get('Idempotency-Key')!;
    link = mail.text.match(/https:\/\/[^\n ]+/)?.[0];
    return Response.json({ id: 'test-mail' });
  });
  await withFetch(replace, async () => {
    expect((await reserveWith(reservationRequest({ ...reservation, turnstileToken: 'invalid' }))).status).toBe(400);
    expect(sql.query('SELECT COUNT(*) AS count FROM reservations').get()).toEqual({ count: 1 });
    const [a, b] = await Promise.all([reserveWith(reservationRequest()), reserveWith(reservationRequest())]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    expect(await a.json()).toEqual(await b.json());
    expect(sql.query('SELECT COUNT(*) AS count FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({ count: 1 });
    expect(sql.query('SELECT status FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({ status: 'sin_verificar' });
    expect((await reserveWith(reservationRequest({ ...reservation, notes: 'changed' } as typeof reservation))).status).toBe(409);
    expect(mailKey).toBe(`reservation/${key}`);
  });
  expect(sql.query('SELECT status, verified_at FROM reservations WHERE id = 1').get()).toMatchObject({
    status: 'pendiente', verified_at: expect.any(String),
  });
  const landing = (href: string) => openConfirmation({ request: new Request(href), env } as unknown as Parameters<typeof openConfirmation>[0]);
  const linkUrl = new URL(link);
  const token = linkUrl.searchParams.get('token')!;
  const page = await landing(link);
  expect(page.status).toBe(200);
  expect(page.headers.get('Cache-Control')).toBe('private, no-store');
  expect(page.headers.get('Referrer-Policy')).toBe('no-referrer');
  const html = await page.text();
  expect(html).toContain('<form method="post" action="/api/confirm-reservation">');
  expect(html).toContain(`name="token" value="${token}"`);
  expect(html).toContain('>Confirmar reserva</button>');
  linkUrl.searchParams.set('lang', 'en');
  expect(await (await landing(linkUrl.href)).text()).toContain('>Confirm reservation</button>');
  expect(sql.query('SELECT status, verified_at FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({
    status: 'sin_verificar', verified_at: null,
  });

  const click = (value?: string, href = url + '/api/confirm-reservation') => {
    const body = new URLSearchParams({ lang: 'es' });
    if (value !== undefined) body.set('token', value);
    const request = new Request(href, { method: 'POST', body });
    return confirm({ request, env } as unknown as Parameters<typeof confirm>[0]);
  };
  expect(await checkConfirmationToken(token, secret, now)).toMatchObject({ key });
  const tampered = token.replace(/.$/, token.endsWith('a') ? 'b' : 'a');
  expect((await click(tampered)).headers.get('Location')).toBe('/es/reservation/invalid/');
  expect((await click(undefined, link)).headers.get('Location')).toBe('/es/reservation/invalid/');
  const [first, second] = await Promise.all([click(token), click(token)]);
  expect([first, second].map(response => response.headers.get('Location')).sort()).toEqual([
    '/es/reservation/confirmed/', '/es/reservation/invalid/',
  ]);
  expect(sql.query('SELECT status, verified_at FROM reservations WHERE idempotency_key = ?').get(key)).toMatchObject({
    status: 'pendiente', verified_at: expect.any(String),
  });
  const expiry = now - 1;
  const expired = await createConfirmationToken(key, expiry, secret);
  expect(await checkConfirmationToken(expired, secret, now)).toBeNull();
  expect((await click(expired)).headers.get('Location')).toBe('/es/reservation/invalid/');
  sql.close();
});

test('validates Turnstile hostname and action, and restricts the published test secret to loopback', async () => {
  let answer = { success: true, hostname: 'other.example.test', action: 'reservation' };
  await withFetch(async () => Response.json(answer), async () => {
    const request = new Request(url) as unknown as Parameters<typeof verifyTurnstile>[0];
    expect(await verifyTurnstile(request, 'synthetic-secret', 'token')).toBe(false);
    answer = { ...answer, hostname: 'keychains.example.test', action: 'not-reservation' };
    expect(await verifyTurnstile(request, 'synthetic-secret', 'token')).toBe(false);
    answer.action = 'reservation';
    expect(await verifyTurnstile(request, 'synthetic-secret', 'token')).toBe(true);
    expect(await verifyTurnstile(request, '1x0000000000000000000000000000000AA', 'token')).toBe(false);
  });
});

test('allows 60 attempts per IP per hour, blocks the next one, and resets without blocking another academy', async () => {
  const { db, sql } = database();
  const attempt = (ip: string, timestamp: number) => registerReservationAttempt(
    new Request(url, { headers: { 'CF-Connecting-IP': ip } }) as unknown as Parameters<typeof registerReservationAttempt>[0],
    db, secret, timestamp,
  );
  for (let index = 0; index < 60; index++) expect(await attempt('192.0.2.1', now)).toBe(true);
  expect(await attempt('192.0.2.1', now + 3599)).toBe(false);
  expect(await attempt('192.0.2.2', now + 3599)).toBe(true);
  expect(await attempt('192.0.2.1', now + 3600)).toBe(true);
  sql.close();
});

test('XState retries an interrupted submit with the same key and does not submit twice while pending', async () => {
  const createKey = mock((): typeof key => key);
  const submit = mock(async (_payload: Record<string, unknown>, _key: string) => {
    if (submit.mock.calls.length === 1) throw new Error('unavailable');
  });
  const actor = createActor(reservationSubmitMachine(submit, createKey)).start();
  expect(actor.getSnapshot().value).toBe('editing');
  actor.send({ type: 'SUBMIT', payload: { turnstileToken: 'one' } });
  expect(actor.getSnapshot().value).toBe('submitting');
  actor.send({ type: 'SUBMIT', payload: { turnstileToken: 'ignored' } });
  await waitFor(actor, state => state.matches('error'));
  actor.send({ type: 'SUBMIT', payload: { turnstileToken: 'fresh' } });
  await waitFor(actor, state => state.matches('awaitingEmail'));
  expect(submit.mock.calls).toEqual([[{ turnstileToken: 'one' }, key], [{ turnstileToken: 'fresh' }, key]]);
  expect(createKey).toHaveBeenCalledTimes(1);
});

test('enforces the same lifecycle on the admin API and UI', async () => {
  expect(adminStatusOptions('sin_verificar')).toEqual(['sin_verificar']);
  expect(verifyEmailStatus('sin_verificar')).toBe('pendiente');
  expect(adminStatusOptions('pendiente')).toEqual(['pendiente', 'confirmado', 'cancelado']);
  expect(adminStatusOptions('confirmado')).toEqual(['confirmado', 'entregado', 'cancelado']);
  expect(adminStatusOptions('entregado')).toEqual(['entregado']);
  const { db, sql } = database();
  const env = { RESERVATIONS_DB: db, ADMIN_PASSWORD: 'test-admin-only' };
  const post = (body: unknown, cookie?: string) => {
    const headers = new Headers({ 'Content-Type': 'application/json', Origin: url });
    if (cookie) headers.set('Cookie', cookie);
    const request = new Request(url + '/api/admin', { method: 'POST', headers, body: JSON.stringify(body) });
    return adminPost({ request, env } as unknown as Parameters<typeof adminPost>[0]);
  };
  const login = await post({ action: 'login', password: env.ADMIN_PASSWORD });
  expect(login.status).toBe(200);
  const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
  const change = (status: string) => post({ action: 'update', id: 1, status }, cookie);
  expect((await change('entregado')).status).toBe(409);
  expect((await change('confirmado')).status).toBe(200);
  expect((await change('pendiente')).status).toBe(409);
  expect((await change('entregado')).status).toBe(200);
  expect((await change('cancelado')).status).toBe(409);
  sql.close();
});
