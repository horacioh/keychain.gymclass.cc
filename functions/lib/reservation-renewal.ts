import type { Language } from '../../src/config/products';
import type { ReservationReceipt } from '../../src/config/reservation-receipt';
import type { Env } from './http';
import { canSendReservationEmail, sendReservationEmail } from './reservation-mail';
import { confirmationLink, createConfirmationToken, VERIFICATION_TTL } from './reservation-security';

const COOLDOWN = 5 * 60;
const DAY = 24 * 60 * 60;
const REMINDER_BATCH_SIZE = 12;

type Target = { key: string } | { id: number };
type RenewalRow = ReservationReceipt & {
  idempotency_key: string;
  language: Language;
  verification_expires_at: number;
  reminder_link_expires_at: number | null;
};

export async function renewReservationLink(env: Env, origin: string, target: Target, now: number, reminder = false) {
  const { RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret } = env;
  if (!secret || !canSendReservationEmail(env, origin)) throw new Error('Reservation email not configured');

  const lookup = 'key' in target ? 'idempotency_key' : 'id';
  const value = 'key' in target ? target.key : target.id;
  const due = new Date((now - DAY) * 1000).toISOString();
  const eligible = reminder
    ? 'AND reminder_sent_at IS NULL AND created_at <= ?'
    : 'AND (resend_third_at IS NULL OR resend_third_at <= ?)';
  const row = await db.prepare(`SELECT id, idempotency_key, language, created_at, name, email, phone, notes, items, subtotal, shipping,
    verification_expires_at, reminder_link_expires_at
    FROM reservations WHERE ${lookup} = ? AND status = 'sin_verificar' AND idempotency_key IS NOT NULL`)
    .bind(value).first<RenewalRow>();
  if (!row) return null;

  const previous = row.verification_expires_at;
  const expires = reminder && row.reminder_link_expires_at && row.reminder_link_expires_at >= previous
    && row.reminder_link_expires_at > now
    ? row.reminder_link_expires_at : Math.max(now + VERIFICATION_TTL, previous + 1);
  const { meta } = await db.prepare(`UPDATE reservations SET verification_expires_at = ?, last_link_renewal_at = ?,
    ${reminder ? 'reminder_link_expires_at = ?'
      : 'resend_third_at = resend_second_at, resend_second_at = resend_newest_at, resend_newest_at = ?'}
    WHERE id = ? AND status = 'sin_verificar' AND verification_expires_at = ?
      AND (last_link_renewal_at IS NULL OR last_link_renewal_at <= ?) ${eligible}`)
    .bind(expires, now, reminder ? expires : now, row.id, previous, now - COOLDOWN, reminder ? due : now - DAY).run();
  if (!meta.changes) return null;

  try {
    const token = await createConfirmationToken(row.idempotency_key, expires, secret);
    const mailKey = reminder ? `${row.idempotency_key}/reminder` : `${row.idempotency_key}/renewal/${expires}`;
    await sendReservationEmail(env, row.email, row.language, row, confirmationLink(origin, row.language, token), mailKey, reminder);
  } catch (error) {
    await db.prepare(`UPDATE reservations SET verification_expires_at = ?
      WHERE id = ? AND status = 'sin_verificar' AND verification_expires_at = ? AND last_link_renewal_at = ?`)
      .bind(previous, row.id, expires, now).run();
    throw error;
  }

  await db.prepare(`UPDATE reservations SET
    email_sent_at = coalesce(email_sent_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    ${reminder ? ", reminder_sent_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')" : ''}
    WHERE id = ?`).bind(row.id).run();
  return { expires };
}

export async function sendDueReservationReminders(env: Env, origin: string, now: number) {
  const due = new Date((now - DAY) * 1000).toISOString();
  const { results } = await env.RESERVATIONS_DB.prepare(`SELECT id FROM reservations
    WHERE status = 'sin_verificar' AND reminder_sent_at IS NULL AND idempotency_key IS NOT NULL AND created_at <= ?
      AND (last_link_renewal_at IS NULL OR last_link_renewal_at <= ?)
    ORDER BY coalesce(last_link_renewal_at, 0), created_at, id LIMIT ?`)
    .bind(due, now - COOLDOWN, REMINDER_BATCH_SIZE).all<{ id: number }>();
  let sent = 0;
  let failed = 0;
  for (let index = 0; index < results.length; index += 5) {
    const deliveries = await Promise.allSettled(results.slice(index, index + 5)
      .map(({ id }) => renewReservationLink(env, origin, { id }, now, true)));
    for (const delivery of deliveries) {
      if (delivery.status === 'rejected') failed++;
      else if (delivery.value) sent++;
    }
  }
  return { sent, failed };
}
