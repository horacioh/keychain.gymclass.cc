import { academy } from './academy';
import { formatPrice, products, type Language } from './products';
import type { Item } from './reservations';

export type ReservationReceipt = {
  id: number;
  created_at: string;
  name: string;
  email: string;
  phone: string;
  notes: string;
  items: string;
  subtotal: number;
  shipping: number;
};
export type ReceiptSummary = Omit<ReservationReceipt, 'phone' | 'notes'>;

export const receiptOrigin = 'https://keychain.gymclass.cc';
export const receiptCopy = {
  es: {
    title: 'Confirmación de reserva', confirmed: 'Tu pedido está confirmado', verified: 'Correo verificado',
    subject: 'Verifica tu reserva de BJJ Keychain', reminder: 'Recordatorio: verifica tu reserva de BJJ Keychain',
    verifiedSubject: 'Tu reserva de BJJ Keychain está verificada',
    confirmedSubject: 'Tu pedido de BJJ Keychain está confirmado',
    hello: 'Hola', thanks: 'Gracias por reservar tus llaveros y apoyar esta pequeña iniciativa del tatami.',
    confirmedIntro: 'Gracias por apoyar esta iniciativa. Hemos confirmado tu pedido.',
    verifiedIntro: '¡Gracias por reservar tus llaveros! Tu correo ya está verificado y tu pedido está pendiente de confirmación.',
    saved: 'Reserva recibida · Pendiente de verificar', approved: 'Pedido confirmado', emailVerified: 'Correo electrónico verificado',
    verifyButton: 'Verificar mi reserva', nextButton: 'Ver próximos pasos', back: 'Volver a la tienda',
    reference: 'Reserva n.º', items: 'Llaveros reservados', total: 'Total estimado', noCharge: 'No se ha cobrado nada.',
    customer: 'Cliente', pickup: 'Recogida en mano', notes: 'Notas de la reserva', next: '¿Y ahora qué?',
    verify: 'Verifica tu reserva en 48 horas',
    verifyText: 'Abre el enlace del correo y pulsa «Confirmar reserva» en las próximas 48 horas. Te avisaremos por correo cuando quede verificada. Si no encuentras el enlace, revisa la carpeta de spam.',
    update: 'Recibirás la confirmación por correo',
    updateText: 'Revisaremos la disponibilidad y te escribiremos cuando tu pedido esté confirmado.',
    collect: 'Recoge tus llaveros cuando estén listos',
    collectPending: 'Una vez confirmado el pedido, podrás recoger tus llaveros en Circle Academy cuando estén listos.',
    collectConfirmed: 'Tu pedido está confirmado. Podrás recogerlo en Circle Academy cuando esté listo.',
    help: '¿Tienes alguna duda? Escríbenos a', or: 'o', ignore: 'Si no solicitaste la reserva, puedes ignorar este correo.',
  },
  en: {
    title: 'Reservation confirmation', confirmed: 'Your order is confirmed', verified: 'Email verified',
    subject: 'Verify your BJJ Keychain reservation', reminder: 'Reminder: verify your BJJ Keychain reservation',
    confirmedSubject: 'Your BJJ Keychain order is confirmed',
    verifiedSubject: 'Your BJJ Keychain reservation is verified',
    hello: 'Hi', thanks: 'Thanks for reserving your keychains and supporting this little project from the mats.',
    confirmedIntro: 'Thanks for supporting this project. We’ve confirmed your order.',
    verifiedIntro: 'Thanks for reserving your keychains! Your email is verified and your order is now pending confirmation.',
    saved: 'Reservation received · Email verification pending', approved: 'Order confirmed', emailVerified: 'Email address verified',
    verifyButton: 'Verify my reservation', nextButton: 'See next steps', back: 'Back to the shop',
    reference: 'Reservation no.', items: 'Reserved keychains', total: 'Estimated total', noCharge: 'Nothing was charged.',
    customer: 'Customer', pickup: 'Pickup in person', notes: 'Reservation notes', next: 'What’s next?',
    verify: 'Verify your reservation within 48 hours',
    verifyText: 'Open the link in your email and select “Confirm reservation” within 48 hours. We’ll send you an email once it’s verified. Check your spam folder if you can’t find the link.',
    update: 'You’ll receive an order confirmation email',
    updateText: 'We’ll check availability and email you when your order is confirmed.',
    collect: 'Pick up your keychains when they’re ready',
    collectPending: 'Once your order is confirmed, pickup is in person at Circle Academy when your keychains are ready.',
    collectConfirmed: 'Your order is confirmed. You can pick it up at Circle Academy when it’s ready.',
    help: 'Questions? Email us at', or: 'or', ignore: 'If you didn’t request this reservation, you can ignore this email.',
  },
};

export type ReceiptStage = 'received' | 'verified' | 'confirmed';
const contacts = ['reservas@gymclass.cc', 'pedidos@gymclass.cc'];
const ink = '#25241f';
const muted = '#615e54';
const accent = '#69452f';
const line = '#e6e0d6';
const small = `font:700 11px/1.35 Arial,sans-serif;letter-spacing:1.55px;text-transform:uppercase;color:${muted}`;
const table = 'role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"';

export function escapeReceiptHtml(value: string) {
  return value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!);
}

export function reservationReceiptContent(language: Language, stage: ReceiptStage, receipt?: ReceiptSummary & Partial<Pick<ReservationReceipt, 'phone' | 'notes'>>, link?: string, origin = '') {
  const t = receiptCopy[language];
  const e = escapeReceiptHtml;
  const home = language === 'es' ? '/es/' : '/';
  const image = (path: string) => e(origin + path);
  const heading = stage === 'confirmed' ? t.confirmed : stage === 'verified' ? t.verified : t.title;
  const intro = stage === 'confirmed' ? t.confirmedIntro : stage === 'verified' ? t.verifiedIntro : t.thanks;
  const status = stage === 'confirmed' ? t.approved : stage === 'verified' ? t.emailVerified : t.saved;
  const greeting = receipt?.name ? `${t.hello}, ${receipt.name.split(/\s/u)[0]}:` : '';
  const href = link ?? (stage === 'received' ? '#receipt-next' : `${origin}${home}#shop`);
  const cta = link ? t.verifyButton : stage === 'received' ? t.nextButton : t.back;
  const date = receipt && new Date(receipt.created_at.replace(' ', 'T') + (receipt.created_at.includes('T') ? '' : 'Z'));
  const dateText = date && !Number.isNaN(date.valueOf()) ? new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB',
    { dateStyle: 'long', timeZone: 'Europe/Madrid' }).format(date) : '';
  const reference = receipt ? `${t.reference} #${receipt.id}` : '';
  const items = receipt ? (JSON.parse(receipt.items) as Item[]).flatMap(({ id, qty, unitPrice }) => {
    const product = products.find(product => product.id === id);
    return product ? [{
      name: product.name[language], image: origin ? `/receipt-images/${id}.jpg` : product.image,
      unit: `${qty} × ${formatPrice(unitPrice, language)}`, total: formatPrice(qty * unitPrice, language),
    }] : [];
  }) : [];
  const total = receipt ? formatPrice(receipt.subtotal + receipt.shipping, language) : '';
  const steps = [
    ...(stage === 'received' ? [[t.verify, t.verifyText]] : []),
    ...(stage !== 'confirmed' ? [[t.update, t.updateText]] : []),
    [t.collect, stage === 'confirmed' ? t.collectConfirmed : t.collectPending],
  ];
  const p = (value: string) => `<p style="margin:0 0 9px">${e(value)}</p>`;
  const label = (value: string) => `<h2 style="margin:0 0 12px;${small}">${e(value)}</h2>`;
  const button = `<table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="margin:20px auto 0"><tr><td bgcolor="${accent}" style="border-radius:5px;mso-padding-alt:13px 24px"><a href="${e(href)}" style="display:inline-block;padding:13px 24px;mso-padding-alt:0;color:#fff;text-decoration:none;font:bold 14px/20px Arial,sans-serif">${e(cta)}</a></td></tr></table>`;
  const html = `
<!--[if mso]><table role="presentation" align="center" width="620" cellspacing="0" cellpadding="0"><tr><td><![endif]-->
<table ${table} align="center" style="margin:0 auto;max-width:620px;background:#fffdf9;color:${ink};font:15px/1.55 Arial,sans-serif;border:1px solid ${line}">
<tr><td align="center" style="padding:26px 22px 24px;background:#f2ece1;border-bottom:1px solid ${line}">
<img src="${image('/apple-touch-icon.png')}" alt="" width="35" height="35" style="display:block;border-radius:8px;margin:0 auto 9px">
<p style="margin:0;font:bold 16px/1.3 Arial,sans-serif;letter-spacing:2px;text-transform:uppercase">BJJ Keychain</p>
</td></tr>
<tr><td align="center" class="receipt-pad" style="padding:30px 36px">
<p style="margin:0 0 12px;${small};color:${accent}">${e(status)}</p>
<h1 style="margin:0 0 15px;color:${ink};font:normal 36px/1.1 Georgia,'Times New Roman',serif">${e(heading)}</h1>
${greeting ? p(greeting) : ''}${p(intro)}
${button}
</td></tr>
${receipt ? `<tr><td class="receipt-pad" style="padding:23px 36px 24px;border-top:1px solid ${line}">
<div style="text-align:center">${label(reference)}<p style="margin:-6px 0 20px;color:${muted};font:13px/1.4 Arial,sans-serif">${e(dateText)}</p></div>
${label(t.items)}
<table ${table} style="border-top:1px solid ${line}">${items.map(item => `<tr>
<td width="68" style="padding:10px 8px 10px 0;border-bottom:1px solid ${line}"><img src="${image(item.image)}" alt="" width="60" height="60" style="display:block;border-radius:5px;background:#efe9de"></td>
<td style="padding:10px 6px;border-bottom:1px solid ${line}"><strong>${e(item.name)}</strong><br><span style="font-size:13px;color:${muted}">${e(item.unit)}</span></td>
<td align="right" style="padding:10px 0 10px 4px;white-space:nowrap;border-bottom:1px solid ${line}"><strong>${e(item.total)}</strong></td>
</tr>`).join('')}</table>
<table ${table} style="background:#f2ece1;margin-top:12px"><tr><td style="padding:12px 14px"><strong>${e(t.total)}</strong><br><span style="font-size:12px;color:${muted}">${e(t.noCharge)}</span></td><td align="right" style="padding:12px 14px;white-space:nowrap"><strong>${e(total)}</strong></td></tr></table>
</td></tr>` : ''}
<tr><td class="receipt-pad" style="padding:23px 36px;border-top:1px solid ${line}">
<table ${table}><tr>
${receipt ? `<td class="receipt-column" width="50%" valign="top" style="padding:0 12px 0 0;overflow-wrap:anywhere;word-break:break-word">${label(t.customer)}
<strong>${e(receipt.name)}</strong><br>${e(receipt.email)}${receipt.phone ? `<br>${e(receipt.phone)}` : ''}</td>` : ''}
<td class="receipt-column" valign="top">${label(t.pickup)}<strong>${e(academy.label)}</strong><br>${e(academy.address)}</td>
</tr></table>
${receipt?.notes ? `<div style="border-top:1px solid ${line};margin-top:20px;padding-top:16px;overflow-wrap:anywhere;word-break:break-word">${label(t.notes)}<p style="margin:0">${e(receipt.notes).replace(/\r\n?|\n/g, '<br>')}</p></div>` : ''}
</td></tr>
<tr><td id="receipt-next" class="receipt-pad" style="padding:23px 36px;border-top:1px solid ${line};background:#f9f5ec">
<h2 style="margin:0 0 15px;font:normal 25px/1.2 Georgia,'Times New Roman',serif">${e(t.next)}</h2>
<table ${table}>${steps.map(([title, copy], index) => `<tr><td width="30" valign="top" style="padding:0 8px 12px 0;color:${accent};font-weight:bold">0${index + 1}</td><td valign="top" style="padding:0 0 12px"><strong>${e(title)}</strong><br><span style="color:${muted}">${e(copy)}</span></td></tr>`).join('')}</table>
${receipt ? '' : `<p style="margin:0;font-size:13px;color:${muted}">${e(t.noCharge)}</p>`}
</td></tr>
<tr><td class="receipt-pad" align="center" style="padding:19px 36px;border-top:1px solid ${line}">
<p style="margin:0;font-size:13px">${e(t.help)} ${contacts.map(email => `<a href="mailto:${email}" style="color:${accent}">${email}</a>`).join(` ${t.or} `)}.</p>
${link ? `<p style="margin:6px 0 0;font-size:12px;color:${muted}">${e(t.ignore)}</p>` : ''}
</td></tr>
<tr><td align="center" style="padding:16px 16px;background:#ebe8e2;color:${muted};font-size:12px">
${e(academy.label)} · ${e(academy.address)}<br><a href="${e(origin + home)}" style="color:${muted}">keychain.gymclass.cc</a>
</td></tr>
</table>
<!--[if mso]></td></tr></table><![endif]-->`;
  const text = [heading, [greeting, intro].filter(Boolean).join('\n'), link, receipt && [reference, dateText, t.items,
    ...items.map(item => `${item.name} · ${item.unit} · ${item.total}`), `${t.total}: ${total}`, t.noCharge,
    t.customer, receipt.name, receipt.email, ...(receipt.phone ? [receipt.phone] : [])].join('\n'),
    [t.pickup, academy.label, academy.address].join('\n'),
    receipt?.notes && `${t.notes}:\n${receipt.notes.split(/\r\n?|\n/).map(note => `> ${note}`).join('\n')}`,
    [t.next, ...steps.map(([title, copy]) => `${title}\n${copy}`)].join('\n\n'),
    `${t.help} ${contacts.join(` ${t.or} `)}.`, link && t.ignore].filter(Boolean).join('\n\n');
  return { html, text, heading, intro };
}

export const receiptResponsive = '@media only screen and (max-width: 460px){.receipt-pad{padding-left:20px!important;padding-right:20px!important}.receipt-column{display:block!important;width:100%!important}.receipt-column + .receipt-column{padding-top:16px!important}}';
