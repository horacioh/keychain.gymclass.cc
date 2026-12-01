import { academyPickup } from '../../src/config/academy';
import { formatPrice, products, type Language } from '../../src/config/products';
import type { ReservationInput } from '../../src/config/reservations';
import { isLoopback } from './reservation-security';
import type { Env } from './http';

const messages = {
  es: {
    subject: 'Verifica tu reserva de BJJ Keychain',
    reminder: 'Recordatorio: verifica tu reserva de BJJ Keychain',
    intro: 'Abre este enlace y pulsa «Confirmar reserva» para verificar tu dirección de correo:',
    note: 'El enlace caduca en 48 horas. No se ha cobrado nada. Si no solicitaste esta reserva, ignora este mensaje.',
  },
  en: {
    subject: 'Verify your BJJ Keychain reservation',
    reminder: 'Reminder: verify your BJJ Keychain reservation',
    intro: 'Open this link and select “Confirm reservation” to verify your email address:',
    note: 'The link expires in 48 hours. Nothing was charged. If you did not request this reservation, ignore this email.',
  },
};

export function canSendReservationEmail(env: Env, url: string) {
  return env.RESEND_API_KEY ? !!env.RESERVATION_FROM_EMAIL : isLoopback(new URL(url).hostname);
}

export async function sendReservationEmail(env: Env, recipient: string, language: Language, link: string, key: string, reminder = false) {
  if (!canSendReservationEmail(env, link)) throw new Error('Reservation email not configured');
  if (!env.RESEND_API_KEY) {
    console.info(`[reservations:local] Confirmation link: ${link}`);
    return;
  }
  const message = messages[language];
  return sendEmail(env, recipient, reminder ? message.reminder : message.subject,
    `${message.intro}\n\n${link}\n\n${academyPickup[language]}\n\n${message.note}`, `reservation/${key}`);
}

export async function sendAdminReservationEmail(env: Env, reservation: ReservationInput, id: number, url: string, key: string) {
  if (!env.RESEND_API_KEY) return;
  const { name, phone, items, subtotal } = reservation;
  const lines = items.map(({ id, qty }) => `${qty} × ${products.find(product => product.id === id)!.name.es}`);
  return sendEmail(env, env.ADMIN_NOTIFY_EMAIL?.trim() || 'reservas@gymclass.cc', `Nueva reserva #${id} · BJJ Keychain`, [
    `Reserva #${id} · Correo sin verificar`,
    `Nombre: ${name}`,
    `Teléfono: ${phone}`,
    '', ...lines, '', `Total estimado: ${formatPrice(subtotal, 'es')}`,
    '', `Ver en administración: ${new URL('/admin/', url).href}`,
  ].join('\n'), `reservation-admin/${key}`);
}

async function sendEmail(env: Env, recipient: string, subject: string, text: string, idempotencyKey: string) {
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ from: env.RESERVATION_FROM_EMAIL, to: [recipient], subject, text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('Reservation email unavailable');
}
