import type { PagesFunction } from '@cloudflare/workers-types';
import type { ReservationReceipt } from '../../src/config/reservation-receipt';
import { flagPossibleDuplicates, type Reservation } from '../../src/config/reservations';
import { adminStatusOptions, statuses, type Status } from '../../src/config/reservation-status';
import { createSession, endSession, isAuthenticated, passwordMatches, registerLoginAttempt } from '../lib/admin';
import { json, readJson, sameOrigin, type Env } from '../lib/http';
import { sendOrderConfirmedEmail } from '../lib/reservation-mail';
import { renewReservationLink } from '../lib/reservation-renewal';

type ReservationRow = Omit<Reservation, 'items' | 'possible_duplicate'> & { items: string };

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const { ADMIN_PASSWORD: password, RESERVATIONS_DB: db } = env;
  if (!password) return json({ error: 'unavailable' }, 503);
  try {
    if (!await isAuthenticated(request, db, password)) return json({ error: 'unauthorized' }, 401);
    const { results } = await db.prepare(`SELECT id, created_at, language, name, email, phone, delivery, street, postal_code, city,
      notes, items, subtotal, shipping, status, supplier_ordered, verified_at, verification_expires_at
      FROM reservations ORDER BY created_at DESC, id DESC`).all<ReservationRow>();
    return json({ reservations: flagPossibleDuplicates(results.map(row => ({ ...row, items: JSON.parse(row.items) as Reservation['items'] }))) });
  } catch {
    console.error('[admin] Could not load reservations.');
    return json({ error: 'unavailable' }, 503);
  }
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  if (!sameOrigin(request)) return json({ error: 'forbidden' }, 403);
  const { ADMIN_PASSWORD: password, RESERVATIONS_DB: db } = env;
  if (!password) return json({ error: 'unavailable' }, 503);
  const input = await readJson(request, 2048);
  if (!input || typeof input !== 'object') return json({ error: 'invalid' }, 400);
  const data = input as Record<string, unknown>;
  try {
    if (data.action === 'login') {
      if (typeof data.password !== 'string' || !data.password || data.password.length > 512) return json({ error: 'invalid' }, 400);
      const { client, allowed } = await registerLoginAttempt(request, db);
      if (!allowed) return json({ error: 'too_many_attempts' }, 429);
      if (!await passwordMatches(data.password, password)) return json({ error: 'unauthorized' }, 401);
      const cookie = await createSession(request, db, password);
      await db.prepare('DELETE FROM admin_login_attempts WHERE client = ?').bind(client).run();
      return json({ ok: true }, 200, { 'Set-Cookie': cookie });
    }
    if (data.action === 'logout') return json({ ok: true }, 200, { 'Set-Cookie': await endSession(request, db) });
    if (!await isAuthenticated(request, db, password)) return json({ error: 'unauthorized' }, 401);
    const { id, status, supplierOrdered } = data;
    if (typeof id !== 'number' || !Number.isSafeInteger(id) || id < 1) return json({ error: 'invalid' }, 400);
    if (data.action === 'resend') {
      const renewed = await renewReservationLink(env, new URL(request.url).origin, { id }, Math.floor(Date.now() / 1000));
      return renewed ? json({ ok: true, expires: renewed.expires }) : json({ error: 'resend_not_available' }, 409);
    }
    if (data.action !== 'update' || (status === undefined && supplierOrdered === undefined)
      || (status !== undefined && (typeof status !== 'string' || !Object.hasOwn(statuses, status)))
      || (supplierOrdered !== undefined && typeof supplierOrdered !== 'boolean')) {
      return json({ error: 'invalid' }, 400);
    }
    const row = await db.prepare('SELECT status FROM reservations WHERE id = ?').bind(id).first<{ status: Status }>();
    if (!row) return json({ error: 'not_found' }, 404);
    if (row.status === 'sin_verificar' || (status !== undefined && !adminStatusOptions(row.status).includes(status as Status))) {
      return json({ error: 'invalid_transition' }, 409);
    }
    const updated = await db.prepare(`UPDATE reservations SET status = coalesce(?, status),
      supplier_ordered = coalesce(?, supplier_ordered) WHERE id = ? AND status = ?
      RETURNING id, created_at, name, email, phone, notes, language, items, subtotal, shipping`)
      .bind(status ?? null, supplierOrdered === undefined ? null : Number(supplierOrdered), id, row.status)
      .first<ReservationReceipt & Pick<ReservationRow, 'language'>>();
    if (!updated) return json({ error: 'stale_status' }, 409);
    if (status === 'confirmado' && row.status !== 'confirmado') {
      waitUntil(sendOrderConfirmedEmail(env, updated.email, updated.language, updated).catch(() => {
        console.error('[admin] Could not send the order confirmation email.');
      }));
    }
    return json({ ok: true });
  } catch {
    console.error('[admin] Could not complete request.');
    return json({ error: 'unavailable' }, 503);
  }
};
