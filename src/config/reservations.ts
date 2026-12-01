import { normalizePhone } from './phone';
import { getUnitPrice, MAX_QUANTITY, products, type Language, type ProductId } from './products';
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

function bounded(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit ? value.trim() : null;
}

function normalizeName(value: unknown) {
  if (typeof value !== 'string' || value.length > 120) return null;
  return value.replace(/\p{Cc}/gu, char => /\p{White_Space}/u.test(char) ? ' ' : '')
    .replace(/\p{White_Space}+/gu, ' ').replace(/^ +| +$/g, '');
}

export function validateReservation(input: unknown) {
  if (!input || typeof input !== 'object') return { error: 'invalid' } as const;
  const data = input as Record<string, unknown>;
  const { language, delivery } = data;
  const name = normalizeName(data.name);
  const email = bounded(data.email, 254);
  const phone = normalizePhone(data.phoneCode, data.phone);
  const notes = bounded(data.notes ?? '', 1000);
  if ((language !== 'en' && language !== 'es') || (delivery !== undefined && delivery !== 'pickup')
    || !name || !email || !/^[^\s@\p{Cc}\p{Cf}]+@[^\s@\p{Cc}\p{Cf}]+$/u.test(email)
    || !phone
    || notes === null || !Array.isArray(data.items) || !data.items.length || data.items.length > products.length) {
    return { error: 'invalid' } as const;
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
  if (!Number.isSafeInteger(data.total)) return { error: 'invalid' } as const;
  if (data.total !== subtotal) return { error: 'price_changed' } as const;
  return { value: { language, name, email, phone, delivery: 'pickup' as const, street: null,
    postalCode: null, city: null, notes, items, subtotal, shipping: 0 } };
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
