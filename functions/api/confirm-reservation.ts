import type { PagesFunction, Response as WorkerResponse } from '@cloudflare/workers-types';
import { verifyEmailStatus } from '../../src/config/reservation-status';
import { checkConfirmationToken } from '../lib/reservation-security';
import type { Env } from '../lib/http';

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const token = url.searchParams.get('token');
  const home = url.searchParams.get('lang') === 'es' ? '/es/' : '/';
  const { RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret } = env;
  let result = 'invalid';
  if (token && secret) {
    const now = Math.floor(Date.now() / 1000);
    try {
      const claims = await checkConfirmationToken(token, secret, now);
      if (claims) {
        const from = 'sin_verificar';
        const next = verifyEmailStatus(from);
        const update = await db.prepare(`UPDATE reservations SET status = ?, verified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE idempotency_key = ? AND status = ? AND verification_expires_at = ? AND verification_expires_at > ?`)
          .bind(next, claims.key, from, claims.expires, now).run();
        if (update.meta.changes === 1) result = 'confirmed';
      }
    } catch {
      console.error('[reservation-confirmation] Could not verify the reservation.');
      result = 'unavailable';
    }
  }
  return new Response(null, {
    status: 303,
    headers: {
      Location: `${home}reservation/${result}/`,
      'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
    },
  }) as unknown as WorkerResponse;
};
