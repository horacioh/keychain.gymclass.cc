import type { PagesFunction, Response as WorkerResponse } from '@cloudflare/workers-types';
import type { Language } from '../../src/config/products';
import type { ReservationReceipt } from '../../src/config/reservation-receipt';
import { verifyEmailStatus } from '../../src/config/reservation-status';
import { sendAdminReservationEmail, sendReservationVerifiedEmail } from '../lib/reservation-mail';
import { renewReservationLink } from '../lib/reservation-renewal';
import { verifyConfirmationSignature } from '../lib/reservation-security';
import type { Env } from '../lib/http';

const privateHeaders = {
  'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow',
};
const confirmationCopy = {
  en: {
    title: 'Confirm your reservation',
    description: 'Confirm your email address to send your reservation for review. Nothing will be charged.',
    button: 'Confirm reservation',
    expiredTitle: 'This link has expired',
    supersededTitle: 'This link has been replaced',
    expiredDescription: 'Request another link to verify the same reservation. You do not need to place a new one.',
    resend: 'Send me another link',
  },
  es: {
    title: 'Confirma tu reserva',
    description: 'Confirma tu correo electrónico para que pueda revisar tu reserva. No se hará ningún cargo.',
    button: 'Confirmar reserva',
    expiredTitle: 'El enlace ha caducado',
    supersededTitle: 'Este enlace ha sido reemplazado',
    expiredDescription: 'Pide otro enlace para verificar la misma reserva. No necesitas hacer una nueva.',
    resend: 'Enviarme otro enlace',
  },
};

async function isSuperseded(db: Env['RESERVATIONS_DB'], claims: { key: string; expires: number }) {
  return !!await db.prepare(`SELECT 1 FROM reservations WHERE idempotency_key = ?
    AND status = 'sin_verificar' AND verification_expires_at <> ?`).bind(claims.key, claims.expires).first();
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const language = url.searchParams.get('lang') === 'es' ? 'es' : 'en';
  const text = confirmationCopy[language];
  const candidate = url.searchParams.get('token') ?? '';
  const token = /^[a-f0-9.-]{1,128}$/.test(candidate) ? candidate : '';
  const secret = env.RESERVATION_SIGNING_SECRET;
  let renewalTitle: string | undefined;
  try {
    const claims = secret && token ? await verifyConfirmationSignature(token, secret) : null;
    if (claims) {
      if (claims.expires <= Math.floor(Date.now() / 1000)) renewalTitle = text.expiredTitle;
      else if (await isSuperseded(env.RESERVATIONS_DB, claims)) renewalTitle = text.supersededTitle;
    }
  } catch {
    console.error('[reservation-confirmation] Could not load the confirmation link.');
    return redirect(language === 'es' ? '/es/' : '/', 'unavailable');
  }
  const title = renewalTitle ?? text.title;
  const description = renewalTitle ? text.expiredDescription : text.description;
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
    button.secondary { background: transparent; border: 1px solid #817b70; color: inherit; }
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
      ${renewalTitle ? '' : `<button type="submit">${text.button}</button>`}
      <button type="submit" name="action" value="resend"${renewalTitle ? '' : ' class="secondary"'}>${text.resend}</button>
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

export const onRequestPost: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim();
  const form = type === 'application/x-www-form-urlencoded' ? await request.formData().catch(() => null) : null;
  const token = form?.get('token');
  const home = form?.get('lang') === 'es' ? '/es/' : '/';
  const { RESERVATIONS_DB: db, RESERVATION_SIGNING_SECRET: secret } = env;
  if (form?.get('action') === 'resend') {
    try {
      const claims = typeof token === 'string' && secret ? await verifyConfirmationSignature(token, secret) : null;
      if (claims) await renewReservationLink(env, new URL(request.url).origin, { key: claims.key }, Math.floor(Date.now() / 1000));
    } catch {
      console.error('[reservation-confirmation] Could not process a link renewal.');
    }
    return redirect(home, 'link-requested');
  }
  let result = 'invalid';
  if (typeof token === 'string' && token && secret) {
    const now = Math.floor(Date.now() / 1000);
    try {
      const claims = await verifyConfirmationSignature(token, secret);
      if (claims && claims.expires <= now) return redirectToLink(token, home);
      if (claims) {
        const from = 'sin_verificar';
        const next = verifyEmailStatus(from);
        const verified = await db.prepare(`UPDATE reservations SET status = ?, verified_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
          WHERE idempotency_key = ? AND status = ? AND verification_expires_at = ? AND verification_expires_at > ?
          RETURNING id, created_at, name, email, phone, notes, language, items, subtotal, shipping`)
          .bind(next, claims.key, from, claims.expires, now).first<ReservationReceipt & { language: Language }>();
        if (verified) {
          result = 'confirmed';
          waitUntil(Promise.all([
            sendReservationVerifiedEmail(env, verified).catch(() => {
              console.error('[reservation-confirmation] Could not send the verified reservation email.');
            }),
            sendAdminReservationEmail(env, verified, request.url).catch(() => {
              console.error('[reservation-confirmation] Could not send the admin notification.');
            }),
          ]));
        } else if (await isSuperseded(db, claims)) return redirectToLink(token, home);
      }
    } catch {
      console.error('[reservation-confirmation] Could not verify the reservation.');
      result = 'unavailable';
    }
  }
  return redirect(home, result);
};

function redirectToLink(token: string, home: string) {
  const query = new URLSearchParams({ token, lang: home === '/es/' ? 'es' : 'en' });
  return new Response(null, {
    status: 303,
    headers: { ...privateHeaders, Location: `/api/confirm-reservation?${query}` },
  }) as unknown as WorkerResponse;
}

function redirect(home: string, result: string) {
  return new Response(null, {
    status: 303,
    headers: {
      ...privateHeaders,
      Location: `${home}reservation/${result}/`,
    },
  }) as unknown as WorkerResponse;
}
