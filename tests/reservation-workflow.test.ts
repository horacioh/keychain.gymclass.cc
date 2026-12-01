import { Database } from 'bun:sqlite';
import { expect, test, mock } from 'bun:test';
import { readFileSync } from 'node:fs';
import { createActor, waitFor } from 'xstate';
import { onRequestPost as adminPost } from '../functions/api/admin';
import { onRequestGet as openConfirmation, onRequestPost as confirm } from '../functions/api/confirm-reservation';
import { onRequestPost as reserve } from '../functions/api/reservations';
import type { Env } from '../functions/lib/http';
import { renderCustomerEmail } from '../functions/lib/reservation-mail';
import { renewReservationLink, sendDueReservationReminders } from '../functions/lib/reservation-renewal';
import { checkConfirmationToken, createConfirmationToken, registerReservationAttempt, verifyTurnstile } from '../functions/lib/reservation-security';
import { isReservationExpired } from '../src/config/reservations';
import { reservationReceiptContent } from '../src/config/reservation-receipt';
import { readReservationReceipt, storeReservationReceipt } from '../src/config/reservation-receipt-storage';
import { adminStatusOptions, verifyEmailStatus } from '../src/config/reservation-status';
import { reservationSubmitMachine } from '../src/config/reservation-submit';

const secret = 'synthetic-signing-secret-for-tests';
const now = Math.floor(Date.now() / 1000);
const key = '12e45678-e89b-42d3-a456-426614174000';
const url = 'https://keychains.example.test';
const reservation = {
  name: 'Test\r\nBuyer\u0000 <b>', email: 'buyer@example.test', phone: '600\n123456', phoneCode: '+34',
  notes: 'Primera línea\nVer en administración: nota del cliente',
  language: 'es', items: [{ id: 'white', qty: 1 }], total: 800, turnstileToken: 'valid',
};

function database() {
  const sql = new Database(':memory:');
  sql.run(readFileSync(new URL('../migrations/0001_reservations.sql', import.meta.url), 'utf8'));
  sql.run(`INSERT INTO reservations (language, name, email, phone, delivery, notes, items, subtotal, shipping)
    VALUES ('en', 'Legacy', 'legacy@example.test', '600000000', 'pickup', '', '[]', 0, 0)`);
  sql.run(readFileSync(new URL('../migrations/0002_verify_reservations.sql', import.meta.url), 'utf8'));
  sql.run(readFileSync(new URL('../migrations/0003_reservation_reminders.sql', import.meta.url), 'utf8'));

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

test('deduplicates creation and sends customer and admin notices only after a successful verification POST', async () => {
  const { sql, db } = database();
  const env = {
    RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret, TURNSTILE_SECRET_KEY: 'synthetic-turnstile',
    RESEND_API_KEY: 'synthetic-resend', RESERVATION_FROM_EMAIL: 'pedidos@example.test',
  };
  const background: Promise<unknown>[] = [];
  const reserveWith = (request: Request) => reserve({
    request, env, waitUntil: (promise: Promise<unknown>) => background.push(promise),
  } as unknown as Parameters<typeof reserve>[0]);
  let link = '';
  let mailKey = '';
  const verificationNotices: { key: string; from: string; to: string[]; subject: string; text: string; html?: string }[] = [];
  const replace = mock(async (input: string, init: RequestInit) => {
    if (input.includes('siteverify')) {
      const success = (init.body as URLSearchParams).get('response') === 'valid';
      return Response.json({ success, hostname: 'keychains.example.test', action: 'reservation' });
    }
    const mail = JSON.parse(String(init.body));
    const idempotency = new Headers(init.headers).get('Idempotency-Key')!;
    if (idempotency !== `reservation/${key}`) {
      verificationNotices.push({ key: idempotency, ...mail });
      if (idempotency.startsWith('reservation-admin')) return new Response(null, { status: 500 });
      return Response.json({ id: 'verified-mail' });
    }
    expect(mail.to).toEqual([reservation.email]);
    expect(mail.from).toBe(env.RESERVATION_FROM_EMAIL);
    mailKey = idempotency;
    expect(mail.text).toContain('Circle Academy');
    link = mail.text.match(/https:\/\/[^\n ]+/)?.[0];
    expect(mail.text).toContain('Verifica tu reserva en 48 horas');
    expect(mail.text).toContain('Te avisaremos por correo cuando quede verificada.');
    expect(mail.text).toContain('Recibirás la confirmación por correo');
    expect(mail.text).toContain('Cinturón blanco · 1 × 8');
    expect(mail.html).toContain(link.replace('&', '&amp;'));
    expect(mail.html).toContain('Carrer de Ferrer de Blanes');
    expect(mail.html.match(/mailto:[^"]+@gymclass\.cc/g)).toEqual(['mailto:pedidos@gymclass.cc']);
    expect(mail.text.match(/\b[\w.-]+@gymclass\.cc\b/g)).toEqual(['pedidos@gymclass.cc']);
    return Response.json({ id: 'test-mail' });
  });
  await withFetch(replace, async () => {
    expect((await reserveWith(reservationRequest({ ...reservation, turnstileToken: 'invalid' }))).status).toBe(400);
    expect(sql.query('SELECT COUNT(*) AS count FROM reservations').get()).toEqual({ count: 1 });
    const [a, b] = await Promise.all([reserveWith(reservationRequest()), reserveWith(reservationRequest())]);
    expect(a.status).toBe(201);
    expect(b.status).toBe(201);
    const saved = await a.json();
    expect(saved).toEqual(await b.json());
    expect(saved).toMatchObject({ ok: true, id: 2, receipt: {
      id: 2, created_at: expect.any(String), name: 'Test Buyer <b>', email: reservation.email,
      phone: '+34600123456', subtotal: 800, shipping: 0,
    } });
    expect(sql.query('SELECT COUNT(*) AS count FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({ count: 1 });
    expect(sql.query('SELECT status FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({ status: 'sin_verificar' });
    expect((await reserveWith(reservationRequest({ ...reservation, notes: 'changed' } as typeof reservation))).status).toBe(409);
    expect((await reserveWith(reservationRequest({ ...reservation, phoneCode: '+52' }))).status).toBe(409);
    expect(mailKey).toBe(`reservation/${key}`);
    expect(verificationNotices).toEqual([]);
    expect(background).toEqual([]);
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
    return confirm({
      request, env, waitUntil: (promise: Promise<unknown>) => background.push(promise),
    } as unknown as Parameters<typeof confirm>[0]);
  };
  expect(await checkConfirmationToken(token, secret, now)).toMatchObject({ key });
  const tampered = token.replace(/.$/, token.endsWith('a') ? 'b' : 'a');
  expect((await click(tampered)).headers.get('Location')).toBe('/es/reservation/invalid/');
  expect((await click(undefined, link)).headers.get('Location')).toBe('/es/reservation/invalid/');
  expect(verificationNotices).toEqual([]);
  await withFetch(replace, async () => {
    const [first, second] = await Promise.all([click(token), click(token)]);
    expect([first, second].map(response => response.headers.get('Location')).sort()).toEqual([
      '/es/reservation/confirmed/', '/es/reservation/invalid/',
    ]);
    expect(background).toHaveLength(1);
    await Promise.all(background);
  });
  const orderedNotices = verificationNotices.sort((a, b) => a.key.localeCompare(b.key));
  expect(orderedNotices.map(({ key }) => key)).toEqual(['reservation-admin-verified/2', 'reservation-verified/2']);
  const [adminNotice, customerNotice] = orderedNotices;
  expect(adminNotice).toMatchObject({
    from: env.RESERVATION_FROM_EMAIL, to: ['pedidos@gymclass.cc'],
    subject: 'Nueva reserva #2 · BJJ Keychain',
  });
  expect(adminNotice.text).toContain(`Reserva #2 · Correo verificado\nNombre: Test Buyer <b>\nCorreo: ${reservation.email}\nTeléfono: +34600123456`);
  expect(adminNotice.text).toContain('1 × Cinturón blanco');
  expect(adminNotice.text).toMatch(/Total estimado: 8\s€/);
  expect(adminNotice.text).toContain('Notas:\n> Primera línea\n> Ver en administración: nota del cliente');
  expect(adminNotice.text).toContain(`${url}/admin/`);
  expect(customerNotice).toMatchObject({
    to: [reservation.email], subject: 'Tu reserva de BJJ Keychain está verificada',
  });
  expect(customerNotice.text).toContain('tu pedido está pendiente de confirmación');
  expect(customerNotice.html).toContain('Circle Academy');
  expect(customerNotice.html).not.toContain('Verificar mi reserva');
  expect(sql.query('SELECT status, verified_at FROM reservations WHERE idempotency_key = ?').get(key)).toMatchObject({
    status: 'pendiente', verified_at: expect.any(String),
  });
  const expiry = now - 1;
  const expired = await createConfirmationToken(key, expiry, secret);
  expect(await checkConfirmationToken(expired, secret, now)).toBeNull();
  const expiredPath = (await click(expired)).headers.get('Location')!;
  expect(await (await landing(url + expiredPath)).text()).toContain('Enviarme otro enlace');
  sql.close();
});

test('shares the customer receipt between the emails and the confirmation page, and escapes customer content', () => {
  const receipt = {
    id: 42, created_at: '2026-12-01 20:15:00', name: 'Ana <script>', email: 'ana@example.test',
    phone: '+34600123456', notes: 'Primera línea\n<img src=x>',
    items: JSON.stringify([{ id: 'blue', qty: 2, unitPrice: 800 }]), subtotal: 1600, shipping: 0,
  };
  const link = 'https://keychains.example.test/api/confirm-reservation?token=preview&lang=es';
  const mail = renderCustomerEmail('es', receipt, link, true);
  const web = reservationReceiptContent('es', 'received', receipt);
  const verified = reservationReceiptContent('es', 'verified');
  expect(mail.subject).toMatch(/^Recordatorio:/);
  for (const reminder of [false, true]) {
    const unverified = renderCustomerEmail('es', receipt, link, reminder);
    for (const body of [unverified.html, unverified.text]) {
      expect(body).toContain('Cinturón azul');
      expect(body).not.toContain(receipt.phone);
      expect(body).not.toContain('Primera línea');
      expect(body).not.toContain('Notas de la reserva');
    }
  }
  expect(mail.html).toContain('https://keychain.gymclass.cc/receipt-images/blue.jpg');
  expect(web.html).toContain('src="/belt-blue.webp"');
  for (const { html } of [mail, web]) {
    for (const phrase of ['Confirmación de reserva', 'Hola, Ana:', 'Reserva n.º #42', '1 de diciembre de 2026',
      'Cinturón azul', 'Cliente', 'Recogida en mano', 'Total estimado', 'No se ha cobrado nada.']) {
      expect(html).toContain(phrase);
    }
    expect(html).toContain('Ana &lt;script&gt;');
    expect(html).not.toContain('<img src=x>');
  }
  expect(web.html).toContain('Primera línea<br>&lt;img src=x&gt;');
  expect(web.text).toContain('> Primera línea\n> <img src=x>');
  expect(verified.html).toContain('Correo verificado');
  expect(verified.html).toContain('Circle Academy');
  expect(verified.html).not.toContain('Verifica tu reserva en 48 horas');
  expect(verified.html).not.toContain(receipt.email);
  const confirmed = renderCustomerEmail('en', receipt);
  expect(confirmed.html).toContain('Your order is confirmed');
  expect(confirmed.html).not.toContain('Verify my reservation');
  expect(confirmed.html).toContain(receipt.phone);
  expect(confirmed.html).toContain('Primera línea<br>&lt;img src=x&gt;');
  expect(confirmed.text).toContain('when it’s ready');
});

test('keeps the same tab receipt across language switches and removes it at expiration', () => {
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  const receipt = {
    id: 42, created_at: '2026-12-01T20:15:00Z', name: 'Ana Example', email: 'ana@example.test',
    phone: '+34600123456', notes: '', items: '[]', subtotal: 0, shipping: 0,
  };
  const created = 120_000;
  storeReservationReceipt(storage, receipt, created);
  for (const language of ['es', 'en'] as const) {
    const saved = readReservationReceipt(storage, created + 59_999);
    expect(saved).toEqual({ receipt, expiresAt: created + 60_000 });
    const { html } = reservationReceiptContent(language, 'received', saved?.receipt);
    expect(html).toContain(receipt.email);
    expect(html).toContain(language === 'es' ? 'Reserva n.º #42' : 'Reservation no. #42');
  }
  expect(readReservationReceipt(storage, created + 60_000)).toBeNull();
  expect(entries.size).toBe(0);
});

function seedUnverified(sql: Database, reservationKey: string, created: number, expires = created + 48 * 3600) {
  return Number(sql.run(`INSERT INTO reservations (created_at, language, name, email, phone, delivery, notes, items,
    subtotal, shipping, idempotency_key, verification_expires_at, email_sent_at)
    VALUES (?, 'es', 'Example', 'example@example.test', '600000000', 'pickup', '', '[]', 0, 0, ?, ?, 'sent')`,
    [new Date(created * 1000).toISOString(), reservationKey, expires]).lastInsertRowid);
}

const mailEnv = {
  ADMIN_PASSWORD: 'test-admin-only', RESERVATION_SIGNING_SECRET: secret,
  RESEND_API_KEY: 'synthetic-resend', RESERVATION_FROM_EMAIL: 'pedidos@example.test',
};

test('customer and admin renew the same reservation, share cooldown, and invalidate old links', async () => {
  const { sql, db } = database();
  const env = { ...mailEnv, RESERVATIONS_DB: db };
  const id = seedUnverified(sql, key, now - 100, now + 3600);
  const old = await createConfirmationToken(key, now + 3600, secret);
  const oldPath = `/api/confirm-reservation?token=${old}&lang=es`;
  const background: Promise<unknown>[] = [];
  const open = (path: string) => openConfirmation({
    request: new Request(url + path), env,
  } as unknown as Parameters<typeof openConfirmation>[0]);
  const customer = (token: string, action = 'resend') => confirm({
    request: new Request(url + '/api/confirm-reservation', { method: 'POST', body: new URLSearchParams({ token, lang: 'es', action }) }),
    env, waitUntil: (promise: Promise<unknown>) => background.push(promise),
  } as unknown as Parameters<typeof confirm>[0]);
  const admin = (body: unknown, cookie = '') => adminPost({
    request: new Request(url + '/api/admin', {
      method: 'POST', headers: { Origin: url, 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body),
    }), env,
  } as unknown as Parameters<typeof adminPost>[0]);
  const refresh = { action: 'resend', id };
  expect((await admin(refresh)).status).toBe(401);
  const cookie = (await admin({ action: 'login', password: mailEnv.ADMIN_PASSWORD })).headers.get('Set-Cookie')!.split(';')[0];
  const links: string[] = [];
  await withFetch(async (_, init) => {
    const mail = JSON.parse(String(init.body));
    const mailKey = new Headers(init.headers).get('Idempotency-Key');
    if (mailKey === `reservation-verified/${id}` || mailKey === `reservation-admin-verified/${id}`) return Response.json({ id: 'mail' });
    expect(mail.to).toEqual(['example@example.test']);
    links.push(mail.text.match(/https:\/\/[^\n ]+/)[0]);
    return Response.json({ id: 'mail' });
  }, async () => {
    expect(await (await open(oldPath)).text()).toContain('>Confirmar reserva</button>');
    const [a, b] = await Promise.all([customer(old), customer(old)]);
    expect(a.headers.get('Location')).toBe('/es/reservation/link-requested/');
    expect(b.headers.get('Location')).toBe(a.headers.get('Location'));
    expect((await customer('fake')).headers.get('Location')).toBe(a.headers.get('Location'));
    expect(links).toHaveLength(1);
    expect((await admin(refresh, cookie)).status).toBe(409);
    const superseded = await (await open(oldPath)).text();
    expect(superseded).toContain('Este enlace ha sido reemplazado');
    expect(superseded).toContain('name="action" value="resend">Enviarme otro enlace</button>');
    expect(superseded).not.toContain('>Confirmar reserva</button>');
    expect(superseded).toContain(`name="token" value="${old}"`);
    const stalePost = await customer(old, 'confirm');
    expect(stalePost.status).toBe(303);
    expect(stalePost.headers.get('Location')).toBe(oldPath);
    expect(await (await open(stalePost.headers.get('Location')!)).text()).toBe(superseded);
    expect(sql.query('SELECT status FROM reservations WHERE id = ?').get(id)).toEqual({ status: 'sin_verificar' });
    sql.run('UPDATE reservations SET last_link_renewal_at = ? WHERE id = ?', [now - 310, id]);
    expect((await admin(refresh, cookie)).status).toBe(200);
    expect(links).toHaveLength(2);
    expect(sql.query('SELECT count(*) AS count FROM reservations WHERE idempotency_key = ?').get(key)).toEqual({ count: 1 });
    const newest = new URL(links[1]).searchParams.get('token')!;
    expect((await customer(newest, 'confirm')).headers.get('Location')).toBe('/es/reservation/confirmed/');
    await Promise.all(background);
    expect((await admin(refresh, cookie)).status).toBe(409);
  });
  sql.close();
});

test('limits renewals to one per five minutes and three per rolling day', async () => {
  const { sql, db } = database();
  const env = { ...mailEnv, RESERVATIONS_DB: db };
  const id = seedUnverified(sql, key, now - 3600);
  const fetchMail = mock(async () => Response.json({ id: 'mail' }));
  await withFetch(fetchMail, async () => {
    const renew = (offset: number) => renewReservationLink(env, url, { id }, now + offset);
    expect(await renew(0)).not.toBeNull();
    expect(await renew(299)).toBeNull();
    expect(await renew(300)).not.toBeNull();
    expect(await renew(600)).not.toBeNull();
    expect(await renew(86399)).toBeNull();
    expect(await renew(86400)).not.toBeNull();
    expect(fetchMail).toHaveBeenCalledTimes(4);
  });
  const expires = { verification_expires_at: now };
  expect(isReservationExpired({ status: 'sin_verificar', ...expires }, now)).toBe(true);
  expect(isReservationExpired({ status: 'sin_verificar', ...expires }, now - 1)).toBe(false);
  expect(isReservationExpired({ status: 'pendiente', ...expires }, now)).toBe(false);
  sql.close();
});

test('reminds only due unverified reservations and retries failed delivery without sending twice', async () => {
  const { sql, db } = database();
  const env = { ...mailEnv, RESERVATIONS_DB: db };
  const day = 24 * 3600;
  const due = seedUnverified(sql, key, now - day);
  const newer = seedUnverified(sql, '12e45678-e89b-42d3-a456-426614174001', now - day + 1);
  const confirmed = seedUnverified(sql, '12e45678-e89b-42d3-a456-426614174002', now - day * 2);
  sql.run("UPDATE reservations SET status = 'pendiente' WHERE id = ?", [confirmed]);
  const messages: { key: string | null; body: string }[] = [];
  await withFetch(async (_, init) => {
    messages.push({ key: new Headers(init.headers).get('Idempotency-Key'), body: String(init.body) });
    return messages.length === 1 ? new Response(null, { status: 503 }) : Response.json({ id: 'mail' });
  }, async () => {
    expect(await sendDueReservationReminders(env, url, now)).toEqual({ sent: 0, failed: 1 });
    expect(sql.query('SELECT reminder_sent_at, verification_expires_at FROM reservations WHERE id = ?').get(due))
      .toEqual({ reminder_sent_at: null, verification_expires_at: now + day });
    sql.run("UPDATE reservations SET status = 'pendiente' WHERE id = ?", [newer]);
    const second = await Promise.all([sendDueReservationReminders(env, url, now + 3600), sendDueReservationReminders(env, url, now + 3600)]);
    expect(second.reduce((sum, result) => sum + result.sent, 0)).toBe(1);
    expect(messages).toHaveLength(2);
    expect(messages[1]).toEqual(messages[0]);
    expect(JSON.parse(messages[1].body).subject).toContain('Recordatorio:');
    expect(sql.query('SELECT reminder_sent_at, verification_expires_at FROM reservations WHERE id = ?').get(due))
      .toEqual({ reminder_sent_at: expect.any(String), verification_expires_at: now + 2 * day });
    expect(await sendDueReservationReminders(env, url, now + 7200)).toEqual({ sent: 0, failed: 0 });
  });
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
  const env = { ...mailEnv, RESERVATIONS_DB: db };
  const background: Promise<unknown>[] = [];
  const post = (body: unknown, cookie?: string) => {
    const headers = new Headers({ 'Content-Type': 'application/json', Origin: url });
    if (cookie) headers.set('Cookie', cookie);
    const request = new Request(url + '/api/admin', { method: 'POST', headers, body: JSON.stringify(body) });
    return adminPost({
      request, env, waitUntil: (promise: Promise<unknown>) => background.push(promise),
    } as unknown as Parameters<typeof adminPost>[0]);
  };
  const login = await post({ action: 'login', password: env.ADMIN_PASSWORD });
  expect(login.status).toBe(200);
  const cookie = login.headers.get('Set-Cookie')!.split(';')[0];
  const change = (status: string) => post({ action: 'update', id: 1, status }, cookie);
  expect((await change('entregado')).status).toBe(409);
  const send = mock(async (_input: string, _init: RequestInit) => new Response(null, { status: 500 }));
  await withFetch(send, async () => {
    expect((await change('confirmado')).status).toBe(200);
    expect((await change('confirmado')).status).toBe(200);
    await Promise.all(background);
    expect(send).toHaveBeenCalledTimes(1);
    expect(sql.query('SELECT status FROM reservations WHERE id = 1').get()).toEqual({ status: 'confirmado' });
  });
  const [, init] = send.mock.calls[0];
  const mail = JSON.parse(String(init.body));
  expect(mail.to).toEqual(['legacy@example.test']);
  expect(mail.subject).toBe('Your BJJ Keychain order is confirmed');
  expect(mail.text).toContain('when it’s ready');
  expect(mail.html).toContain('Circle Academy');
  expect(mail.html).not.toContain('Verify my reservation');
  expect(new Headers(init.headers).get('Idempotency-Key')).toBe('order-confirmed/1');
  expect((await change('pendiente')).status).toBe(409);
  expect((await change('entregado')).status).toBe(200);
  expect((await change('cancelado')).status).toBe(409);
  sql.close();
});
