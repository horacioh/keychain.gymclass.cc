import { academy } from '../../src/config/academy';
import { formatPrice, products, type Language } from '../../src/config/products';
import type { ReservationInput } from '../../src/config/reservations';
import { isLoopback } from './reservation-security';
import type { Env } from './http';

const messages = {
  es: {
    subject: 'Verifica tu reserva de BJJ Keychain',
    reminder: 'Recordatorio: verifica tu reserva de BJJ Keychain',
    confirmed: 'Tu pedido de BJJ Keychain está confirmado',
    thanks: '¡Gracias por reservar tus llaveros!',
    intro: 'Gracias por apoyar esta pequeña iniciativa y llevar un pedacito del tatami contigo.',
    confirmedIntro: 'Hemos confirmado tu pedido. ¡Gracias por formar parte de esta iniciativa!',
    summary: 'Tu pedido',
    total: 'Total estimado',
    next: '¿Y ahora qué?',
    verify: 'Verifica tu reserva en 48 horas',
    verifyText: 'Abre el enlace en las próximas 48 horas y pulsa «Confirmar reserva» para verificar tu correo.',
    button: 'Verificar mi reserva',
    update: 'Te confirmaremos el pedido por correo',
    updateText: 'Una vez verificado tu correo, revisaremos la disponibilidad y te enviaremos otro email cuando el pedido esté confirmado.',
    pickup: '¿Dónde recojo mis llaveros?',
    pickupPending: 'Una vez confirmado el pedido, podrás recoger tus llaveros en mano cuando estén listos.',
    pickupConfirmed: 'Podrás recoger tus llaveros en mano cuando estén listos.',
    contact: '¿Tienes alguna duda? Escríbenos a',
    or: 'o',
    noCharge: 'No se ha cobrado nada.',
    ignore: 'Si no solicitaste esta reserva, ignora este mensaje.',
  },
  en: {
    subject: 'Verify your BJJ Keychain reservation',
    reminder: 'Reminder: verify your BJJ Keychain reservation',
    confirmed: 'Your BJJ Keychain order is confirmed',
    thanks: 'Thanks for reserving your keychains!',
    intro: 'Thank you for supporting this little project and taking a piece of the mats with you.',
    confirmedIntro: 'We’ve confirmed your order. Thanks for being part of this project!',
    summary: 'Your order',
    total: 'Estimated total',
    next: 'What’s next?',
    verify: 'Verify your reservation within 48 hours',
    verifyText: 'Open the link within 48 hours and select “Confirm reservation” to verify your email.',
    button: 'Verify my reservation',
    update: 'We’ll confirm your order by email',
    updateText: 'Once you’ve verified your email, we’ll check availability and email you when your order is confirmed.',
    pickup: 'Where do I pick up my keychains?',
    pickupPending: 'Once your order is confirmed, you can pick up your keychains in person when they’re ready.',
    pickupConfirmed: 'You can pick up your keychains in person when they’re ready.',
    contact: 'Questions? Email us at',
    or: 'or',
    noCharge: 'Nothing was charged.',
    ignore: 'If you did not request this reservation, ignore this email.',
  },
};

const contacts = ['reservas@gymclass.cc', 'pedidos@gymclass.cc'];
type OrderSummary = { id: number; items: string; subtotal: number; shipping: number };

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export function renderCustomerEmail(language: Language, order: OrderSummary, link?: string, reminder = false) {
  const message = messages[language];
  const subject = link ? (reminder ? message.reminder : message.subject) : message.confirmed;
  const heading = link ? message.thanks : message.confirmed;
  const intro = link ? message.intro : message.confirmedIntro;
  const items = (JSON.parse(order.items) as ReservationInput['items']).flatMap(({ id, qty }) => {
    const product = products.find(product => product.id === id);
    return product ? [`${qty} × ${product.name[language]}`] : [];
  });
  const total = `${message.total}: ${formatPrice(order.subtotal + order.shipping, language)}`;
  const summary = `${message.summary} #${order.id}`;
  const pickup = link ? message.pickupPending : message.pickupConfirmed;
  const address = `${academy.label} · ${academy.address}`;
  const contact = `${message.contact} ${contacts.join(` ${message.or} `)}.`;
  const note = link ? `${message.noCharge} ${message.ignore}` : message.noCharge;
  const text = [
    heading, intro, [summary, ...items, total].join('\n'), message.next,
    ...(link ? [[message.verify, message.verifyText, link].join('\n'), [message.update, message.updateText].join('\n')] : []),
    [message.pickup, pickup, address].join('\n'), contact, note,
  ].join('\n\n');

  const paragraph = (value: string) => `<p style="margin:0 0 12px;line-height:1.55">${escapeHtml(value)}</p>`;
  const sectionTitle = (value: string) => `<h3 style="margin:0 0 8px;font-size:18px;line-height:1.3">${escapeHtml(value)}</h3>`;
  const html = `<!doctype html>
<html lang="${language}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#f4f2ed;color:#25241f;font:16px Arial,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f2ed"><tr><td align="center" style="padding:16px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fff">
<tr><td style="padding:24px;background:#25241f;color:#fff">
<p style="margin:0 0 12px;color:#e9d895;font-weight:bold;letter-spacing:1px">BJJ KEYCHAIN</p>
<h1 style="margin:0 0 12px;font-size:28px;line-height:1.15">${escapeHtml(heading)}</h1>
<p style="margin:0;line-height:1.55">${escapeHtml(intro)}</p>
</td></tr><tr><td style="padding:24px">
<h2 style="margin:0 0 12px;font-size:21px">${escapeHtml(summary)}</h2>
${items.map(paragraph).join('')}${paragraph(total)}
<h2 style="margin:24px 0 14px;font-size:23px">${escapeHtml(message.next)}</h2>
${link ? `${sectionTitle(message.verify)}${paragraph(message.verifyText)}
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:4px 0 20px"><tr><td bgcolor="#25241f" style="border-radius:6px"><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 18px;color:#fff;font-weight:bold;text-decoration:none">${escapeHtml(message.button)}</a></td></tr></table>
${sectionTitle(message.update)}${paragraph(message.updateText)}` : ''}
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:16px;background:#f5efdb"><tr><td style="padding:18px">
${sectionTitle(message.pickup)}${paragraph(pickup)}
<p style="margin:0;line-height:1.55"><strong>${escapeHtml(academy.label)}</strong><br>${escapeHtml(academy.address)}</p>
</td></tr></table>
</td></tr><tr><td style="padding:18px 24px;background:#f4f2ed">
<p style="margin:0 0 8px;line-height:1.55">${escapeHtml(message.contact)} ${contacts.map(email => `<a href="mailto:${email}" style="color:#25241f">${email}</a>`).join(` ${message.or} `)}.</p>
<p style="margin:0;font-size:14px;line-height:1.55">${escapeHtml(note)}</p>
</td></tr></table></td></tr></table>
</body></html>`;
  return { subject, text, html };
}

export function canSendReservationEmail(env: Env, url: string) {
  return env.RESEND_API_KEY ? !!env.RESERVATION_FROM_EMAIL : isLoopback(new URL(url).hostname);
}

export async function sendReservationEmail(env: Env, recipient: string, language: Language, order: OrderSummary, link: string, key: string, reminder = false) {
  if (!canSendReservationEmail(env, link)) throw new Error('Reservation email not configured');
  if (!env.RESEND_API_KEY) {
    console.info(`[reservations:local] Confirmation link: ${link}`);
    return;
  }
  const { subject, text, html } = renderCustomerEmail(language, order, link, reminder);
  return sendEmail(env, recipient, subject, text, `reservation/${key}`, html);
}

export async function sendOrderConfirmedEmail(env: Env, recipient: string, language: Language, order: OrderSummary) {
  if (!env.RESEND_API_KEY) return;
  if (!env.RESERVATION_FROM_EMAIL) throw new Error('Reservation email not configured');
  const { subject, text, html } = renderCustomerEmail(language, order);
  return sendEmail(env, recipient, subject, text, `order-confirmed/${order.id}`, html);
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

async function sendEmail(env: Env, recipient: string, subject: string, text: string, idempotencyKey: string, html?: string) {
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
  if (!response.ok) throw new Error('Reservation email unavailable');
}
