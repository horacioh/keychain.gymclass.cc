import type { PagesFunction } from '@cloudflare/workers-types';
import type { Language } from '../../src/config/products';
import type { ReservationReceipt } from '../../src/config/reservation-receipt';
import { validateReservation } from '../../src/config/reservations';
import { canSendReservationEmail, sendAdminReservationEmail, sendReservationEmail } from '../lib/reservation-mail';
import { confirmationLink, createConfirmationToken, idempotencyKeyPattern, payloadHash, registerReservationAttempt, verifyTurnstile, VERIFICATION_TTL } from '../lib/reservation-security';
import { json, readJson, type Env } from '../lib/http';

interface StoredAttempt extends ReservationReceipt {
  language: Language;
  payload_hash: string;
  email_sent_at: string | null;
  verification_expires_at: number;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const input = await readJson(request, 16_384);
  const key = request.headers.get('Idempotency-Key');
  if (!key || !idempotencyKeyPattern.test(key) || !input || typeof input !== 'object' || Array.isArray(input)) {
    return json({ error: 'invalid' }, 400);
  }
  const body = input as Record<string, unknown>;
  const { RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret, TURNSTILE_SECRET_KEY: turnstileSecret } = env;
  if (!secret || !turnstileSecret || !canSendReservationEmail(env, request.url)) return json({ error: 'unavailable' }, 503);

  try {
    const now = Math.floor(Date.now() / 1000);
    const hash = await payloadHash(body);
    const readAttempt = () => db.prepare(`SELECT id, created_at, name, email, phone, notes, language, items, subtotal, shipping,
      payload_hash, email_sent_at, verification_expires_at
      FROM reservations WHERE idempotency_key = ?`).bind(key).first<StoredAttempt>();
    let attempt = await readAttempt();
    if (!attempt) {
      const result = validateReservation(body);
      if (result.error) return json({ error: result.error }, result.error === 'price_changed' ? 409 : 400);
      const token = body.turnstileToken;
      if (typeof token !== 'string' || !token || token.length > 2048) return json({ error: 'challenge' }, 400);
      if (!await registerReservationAttempt(request, db, secret, now)) return json({ error: 'rate_limit' }, 429);
      if (!await verifyTurnstile(request, turnstileSecret, token)) {
        attempt = await readAttempt();
        if (!attempt) return json({ error: 'challenge' }, 400);
      } else {
        const { language, name, email, phone, delivery, street, postalCode, city, notes, items, subtotal, shipping } = result.value;
        const created = await db.prepare(`
          INSERT INTO reservations (language, name, email, phone, delivery, street, postal_code, city, notes, items,
            subtotal, shipping, idempotency_key, payload_hash, verification_expires_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(idempotency_key) DO NOTHING
          RETURNING id, created_at, name, email, phone, notes, language, items, subtotal, shipping,
            payload_hash, email_sent_at, verification_expires_at
        `).bind(language, name, email, phone, delivery, street, postalCode, city, notes, JSON.stringify(items),
          subtotal, shipping, key, hash, now + VERIFICATION_TTL).first<StoredAttempt>();
        if (created) {
          waitUntil(sendAdminReservationEmail(env, result.value, created.id, request.url, key).catch(() => {
            console.error('[reservations] Could not send the admin notification.');
          }));
        }
        attempt = created ?? await readAttempt();
      }
    }
    if (!attempt) return json({ error: 'unavailable' }, 503);
    if (attempt.payload_hash !== hash) return json({ error: 'key_conflict' }, 409);
    if (!attempt.email_sent_at) {
      const token = await createConfirmationToken(key, attempt.verification_expires_at, secret);
      try {
        await sendReservationEmail(env, attempt.email, attempt.language, attempt, confirmationLink(request.url, attempt.language, token), key);
        await db.prepare(`UPDATE reservations SET email_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`).bind(attempt.id).run();
      } catch {
        if (!(await readAttempt())?.email_sent_at) throw new Error('Unable to deliver confirmation');
      }
    }
    const { id, created_at, name, email, phone, notes, items, subtotal, shipping } = attempt;
    return json({ ok: true, id, receipt: { id, created_at, name, email, phone, notes, items, subtotal, shipping } }, 201);
  } catch {
    console.error('[reservations] Could not process the reservation.');
    return json({ error: 'unavailable' }, 503);
  }
};
