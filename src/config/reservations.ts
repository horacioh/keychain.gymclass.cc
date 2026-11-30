import { getUnitPrice, MAX_QUANTITY, products, SHIPPING_PRICE, type Language, type ProductId } from './products';
import type { Status } from './reservation-status';

export type ReservationInput = NonNullable<ReturnType<typeof validateReservation>['value']>;
export type Item = { id: ProductId; qty: number; unitPrice: number };
export interface Reservation {
  id: number;
  created_at: string;
  language: Language;
  name: string;
  email: string;
  phone: string;
  delivery: 'pickup' | 'shipping';
  street: string | null;
  postal_code: string | null;
  city: string | null;
  notes: string;
  items: Item[];
  subtotal: number;
  shipping: number;
  status: Status;
  supplier_ordered: 0 | 1;
  verified_at: string | null;
  verification_expires_at: number | null;
  possible_duplicate: boolean;
}

export function isReservationExpired(reservation: Pick<Reservation, 'status' | 'verification_expires_at'>, now = Date.now() / 1000) {
  return reservation.status === 'sin_verificar' && reservation.verification_expires_at !== null && reservation.verification_expires_at <= now;
}

const productIds = new Set<string>(products.map(({ id }) => id));
const mainlandPostcode = /^(?:0[1-6]|0[89]|[1-2][0-9]|3[0-4679]|4[0-9]|50)[0-9]{3}$/;

function bounded(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit ? value.trim() : null;
}

export function validateReservation(input: unknown) {
  if (!input || typeof input !== 'object') return { error: 'invalid' } as const;
  const data = input as Record<string, unknown>;
  const { language, delivery } = data;
  const name = bounded(data.name, 120);
  const email = bounded(data.email, 254);
  const phone = bounded(data.phone, 30)?.replace(/\p{Zs}/gu, ' ').replace(/\p{Pd}/gu, '-');
  const notes = bounded(data.notes ?? '', 1000);
  if ((language !== 'en' && language !== 'es') || (delivery !== 'shipping' && delivery !== 'pickup')
    || !name || !email || !/^[^\s@]+@[^\s@]+$/.test(email)
    || !phone || !/^[+0-9(). \-]+$/.test(phone) || phone.replace(/\D/g, '').length < 7
    || notes === null || !Array.isArray(data.items) || !data.items.length || data.items.length > products.length) {
    return { error: 'invalid' } as const;
  }
  const street = delivery === 'shipping' ? bounded(data.street, 200) : null;
  const postalCode = delivery === 'shipping' ? bounded(data.postalCode, 5) : null;
  const city = delivery === 'shipping' ? bounded(data.city, 100) : null;
  if (delivery === 'shipping') {
    if (!postalCode || !mainlandPostcode.test(postalCode)) return { error: 'postcode' } as const;
    if (!street || !city) return { error: 'invalid' } as const;
  }
  const items: Item[] = [];
  const seen = new Set<ProductId>();
  for (const item of data.items) {
    if (!item || typeof item.id !== 'string' || !productIds.has(item.id)
      || seen.has(item.id) || !Number.isInteger(item.qty) || item.qty < 1 || item.qty > MAX_QUANTITY) {
      return { error: 'invalid' } as const;
    }
    seen.add(item.id);
    items.push({ id: item.id, qty: item.qty, unitPrice: getUnitPrice(item.id) });
  }
  const subtotal = items.reduce((sum, { qty, unitPrice }) => sum + qty * unitPrice, 0);
  const shipping = delivery === 'shipping' ? SHIPPING_PRICE : 0;
  if (!Number.isSafeInteger(data.total)) return { error: 'invalid' } as const;
  if (data.total !== subtotal + shipping) return { error: 'price_changed' } as const;
  return { value: { language, name, email, phone, delivery, street, postalCode, city, notes, items, subtotal, shipping } };
}

export function flagPossibleDuplicates<T extends Pick<Reservation, 'id' | 'email' | 'items' | 'created_at'>>(newestFirst: readonly T[]) {
  const laterByFingerprint = new Map<string, T>();
  const duplicates = new Set<number>();
  for (const row of newestFirst) {
    const items = row.items.map(({ id, qty }) => `${id}:${qty}`).sort();
    const fingerprint = JSON.stringify([row.email.trim().toLowerCase(), items]);
    const later = laterByFingerprint.get(fingerprint);
    if (later && Date.parse(later.created_at) - Date.parse(row.created_at) <= 24 * 60 * 60 * 1000) {
      duplicates.add(later.id);
      duplicates.add(row.id);
    }
    laterByFingerprint.set(fingerprint, row);
  }
  return newestFirst.map(row => ({ ...row, possible_duplicate: duplicates.has(row.id) }));
}
