import { expect, test } from 'bun:test';
import { supplierBreakdown, validateReservation, type Reservation } from '../src/config/reservations';

const pickup = {
  name: ' Test Reservation ', email: 'reservation@example.test', phone: '+34 600 123 456',
  language: 'en', delivery: 'pickup', items: [{ id: 'white', qty: 2 }], total: 1800,
};

test('snapshots catalog prices, normalizes contact data and does not retain pickup addresses', () => {
  const result = validateReservation({ ...pickup, street: 'Do not store this', items: [{ id: 'white', qty: 2, unitPrice: 1 }] });
  expect(result.value).toMatchObject({
    name: 'Test Reservation', street: null, postalCode: null, city: null, shipping: 0,
    subtotal: 1800, items: [{ id: 'white', qty: 2, unitPrice: 900 }],
  });
  expect(validateReservation({ ...pickup, total: 2 })).toEqual({ error: 'price_changed' });
});

test('normalizes pasted Unicode spaces and dashes in phone numbers', () => {
  const phone = '+34\u00a0600\u202f123\u2011456';
  expect(validateReservation({ ...pickup, phone }).value?.phone).toBe('+34 600 123-456');
});

test.each([
  { language: 'fr' }, { delivery: 'elsewhere' }, { email: 'invalid' }, { phone: 'abc' }, { name: ' ' },
  { items: [] }, { items: [{ id: 'unknown', qty: 1 }] }, { items: [{ id: '__proto__', qty: 1 }] },
  { items: [{ id: 'white', qty: 21 }] }, { items: [{ id: 'white', qty: 0.5 }] },
  { items: [{ id: 'white', qty: 1 }, { id: 'white', qty: 1 }] },
])('rejects invalid reservation fields: %j', patch => {
  expect(validateReservation({ ...pickup, ...patch })).toEqual({ error: 'invalid' });
});

const shipping = { ...pickup, language: 'es', delivery: 'shipping', total: 2300, street: 'Calle de prueba 1', city: 'Barcelona' };

test.each(['08012', '32001', '50001'])('accepts mainland postcode %s and includes shipping', postalCode => {
  const result = validateReservation({ ...shipping, postalCode });
  expect(result.value).toMatchObject({ shipping: 500, postalCode, language: 'es' });
});

test.each(['07001', '35001', '38001', '51001', '52001', '00000', '0801'])('rejects ineligible postcode %s', postalCode => {
  expect(validateReservation({ ...shipping, postalCode })).toEqual({ error: 'postcode' });
});

test('requires street and city for shipping', () => {
  expect(validateReservation({ ...shipping, postalCode: '08012', city: '' })).toEqual({ error: 'invalid' });
  expect(validateReservation({ ...shipping, postalCode: '08012', street: '' })).toEqual({ error: 'invalid' });
});

test('expands collections, counts single kits and filters cancelled and already ordered reservations', () => {
  const reservations: Pick<Reservation, 'items' | 'status' | 'supplier_ordered'>[] = [
    { status: 'pendiente', supplier_ordered: 0, items: [{ id: 'bundle', qty: 2, unitPrice: 3900 }, { id: 'black-teacher', qty: 3, unitPrice: 1100 }] },
    { status: 'confirmado', supplier_ordered: 1, items: [{ id: 'bundle-teacher', qty: 1, unitPrice: 4000 }, { id: 'white', qty: 1, unitPrice: 900 }] },
    { status: 'cancelado', supplier_ordered: 0, items: [{ id: 'black', qty: 5, unitPrice: 900 }] },
  ];
  const pending = supplierBreakdown(reservations, true);
  expect(pending.counts.map(kit => kit.qty)).toEqual([2, 2, 2, 2, 2, 3]);
  expect(pending.total).toBe(13);
  expect(pending.included).toBe(1);
  const all = supplierBreakdown(reservations, false);
  expect(all.counts.map(kit => kit.qty)).toEqual([4, 3, 3, 3, 2, 4]);
  expect(all.total).toBe(19);
  expect(all.included).toBe(2);
});
