import { contactEmail } from '../../src/config/contact';
import { formatPrice, products, type Language } from '../../src/config/products';
import { receiptCopy, receiptOrigin, receiptResponsive, reservationReceiptContent, escapeReceiptHtml,
  type ReceiptStage, type ReceiptSummary, type ReservationReceipt } from '../../src/config/reservation-receipt';
import type { Item } from '../../src/config/reservations';
import { isLoopback } from './reservation-security';
import type { Env } from './http';

export function renderCustomerEmail(language: Language, order: ReceiptSummary & Partial<Pick<ReservationReceipt, 'phone' | 'notes'>>, link?: string, reminder = false) {
  const t = receiptCopy[language];
  const subject = link ? (reminder ? t.reminder : t.subject) : t.confirmedSubject;
  const receipt = link ? { ...order, phone: undefined, notes: undefined } : order;
  return renderReceiptEmail(language, subject, link ? 'received' : 'confirmed', receipt, link);
}

function renderReceiptEmail(language: Language, subject: string, stage: ReceiptStage,
  receipt: Parameters<typeof reservationReceiptContent>[2], link?: string) {
  const { html, text } = reservationReceiptContent(language, stage, receipt, link, receiptOrigin);
  return { subject, text, html: `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeReceiptHtml(subject)}</title><style>${receiptResponsive}</style></head>
<body style="margin:0;background:#f7f5f0">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#f7f5f0"><tr><td style="padding:20px 12px">
${html}
</td></tr></table></body></html>` };
}

export function canSendReservationEmail(env: Env, url: string) {
  return env.RESEND_API_KEY ? !!env.RESERVATION_FROM_EMAIL : isLoopback(new URL(url).hostname);
}

export async function sendReservationEmail(env: Env, recipient: string, language: Language, order: ReceiptSummary, link: string, key: string, reminder = false) {
  if (!canSendReservationEmail(env, link)) throw new Error('Reservation email not configured');
  if (!env.RESEND_API_KEY) {
    console.info(`[reservations:local] Confirmation link: ${link}`);
    return;
  }
  const { subject, text, html } = renderCustomerEmail(language, order, link, reminder);
  return sendEmail(env, recipient, subject, text, `reservation/${key}`, html);
}

export async function sendOrderConfirmedEmail(env: Env, recipient: string, language: Language, order: ReservationReceipt) {
  if (!env.RESEND_API_KEY) return;
  if (!env.RESERVATION_FROM_EMAIL) throw new Error('Reservation email not configured');
  const { subject, text, html } = renderCustomerEmail(language, order);
  return sendEmail(env, recipient, subject, text, `order-confirmed/${order.id}`, html);
}

export async function sendReservationVerifiedEmail(env: Env, order: ReservationReceipt & { language: Language }) {
  if (!env.RESEND_API_KEY) return;
  const { language } = order;
  const { subject, text, html } = renderReceiptEmail(language, receiptCopy[language].verifiedSubject, 'verified', order);
  return sendEmail(env, order.email, subject, text, `reservation-verified/${order.id}`, html);
}

export async function sendAdminReservationEmail(env: Env, reservation: ReservationReceipt, url: string) {
  if (!env.RESEND_API_KEY) return;
  const { id, name, email, phone, items, subtotal, shipping, notes } = reservation;
  const lines = (JSON.parse(items) as Item[]).map(({ id, qty }) => `${qty} × ${products.find(product => product.id === id)?.name.es ?? id}`);
  return sendEmail(env, env.ADMIN_NOTIFY_EMAIL?.trim() || contactEmail, `Nueva reserva #${id} · BJJ Keychain`, [
    `Reserva #${id} · Correo verificado`,
    `Nombre: ${name}`,
    `Correo: ${email}`,
    `Teléfono: ${phone}`,
    '', ...lines, '', `Total estimado: ${formatPrice(subtotal + shipping, 'es')}`,
    ...(notes ? ['', 'Notas:', ...notes.split(/\r\n|[\r\n\u2028\u2029]/u).map(line => `> ${line}`)] : []),
    '', `Ver en administración: ${new URL('/admin/', url).href}`,
  ].join('\n'), `reservation-admin-verified/${id}`);
}

async function sendEmail(env: Env, recipient: string, subject: string, text: string, idempotencyKey: string, html?: string) {
  if (!env.RESERVATION_FROM_EMAIL) throw new Error('Reservation email not configured');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ from: env.RESERVATION_FROM_EMAIL, to: [recipient], subject, text, html }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) {
    console.error(`[reservation-mail] Resend rejected email (HTTP ${response.status}).`);
    throw new Error('Reservation email unavailable');
  }
}
