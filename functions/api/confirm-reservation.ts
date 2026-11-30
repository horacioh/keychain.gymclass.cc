import type { PagesFunction, Response as WorkerResponse } from '@cloudflare/workers-types';
import { verifyEmailStatus } from '../../src/config/reservation-status';
import { checkConfirmationToken } from '../lib/reservation-security';
import type { Env } from '../lib/http';

const privateHeaders = {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
};
const confirmationCopy = {
  en: {
    title: 'Confirm your reservation',
    description: 'Confirm your email address to send your reservation for review. Nothing will be charged.',
    button: 'Confirm reservation',
  },
  es: {
    title: 'Confirma tu reserva',
    description: 'Confirma tu correo electrónico para que pueda revisar tu reserva. No se hará ningún cargo.',
    button: 'Confirmar reserva',
  },
};

export const onRequestGet: PagesFunction<Env> = ({ request }) => {
  const url = new URL(request.url);
  const language = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
  const { title, description, button } = confirmationCopy[language];
  const candidate = url.searchParams.get('token') ?? '';
  const token = /^[a-f0-9.-]{1,128}$/.test(candidate) ? candidate : '';
  return new Response(`<!doctype html>
<html lang="${language}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <link rel="icon" href="/belt.svg">
  <title>${title} · BJJ Keychain</title>
  <style>
    body { margin: 0; font: 1rem/1.6 system-ui, sans-serif; background: #f4f2ec; color: #222019; }
    header { border-bottom: 1px solid #dedbd3; font-weight: 700; }
    header div, main { max-width: 68rem; margin: auto; padding-inline: 16px; }
    header div { display: flex; align-items: center; gap: 10px; min-height: 60px; }
    main { padding-block: clamp(70px, 15vh, 180px); }
    h1 { margin: 0; font-size: clamp(2.75rem, 5vw, 5rem); line-height: 1; letter-spacing: -.045em; }
    p { max-width: 43ch; }
    button { margin-top: 10px; padding: 12px 18px; border: 0; border-radius: 8px; background: #222019; color: white; font: inherit; font-weight: 700; cursor: pointer; }
  </style>
</head>
<body>
  <header><div><img src="/belt.svg" width="31" height="31" alt="">BJJ Keychain</div></header>
  <main>
    <h1>${title}</h1>
    <p>${description}</p>
    <form method="post" action="/api/confirm-reservation">
      <input type="hidden" name="token" value="${token}">
      <input type="hidden" name="lang" value="${language}">
      <button type="submit">${button}</button>
    </form>
  </main>
</body>
</html>`, {
    headers: {
      ...privateHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  }) as unknown as WorkerResponse;
};

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  const form = type === 'application/x-www-form-urlencoded' ? await request.formData().catch(() => null) : null;
  const token = form?.get('token');
  const home = form?.get('lang') === 'es' ? '/es/' : '/';
  const { RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret } = env;
  let result = 'invalid';
  if (typeof token === 'string' && token && secret) {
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
      ...privateHeaders,
      Location: `${home}reservation/${result}/`,
    },
  }) as unknown as WorkerResponse;
};
