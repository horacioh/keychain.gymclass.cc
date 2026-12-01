import { expect, test } from 'bun:test';
import { flagPossibleDuplicates, validateReservation, type Reservation } from '../src/config/reservations';
import { supplierBreakdown, supplierCopy } from '../src/config/supplier';

const pickup = {
  name: ' Test Reservation ', email: 'reservation@example.test', phoneCode: '+34', phone: '600 123 456',
  language: 'en', items: [{ id: 'white', qty: 2 }], total: 1600,
};

test('snapshots catalog prices, normalizes contact data and does not retain pickup addresses', () => {
  const result = validateReservation({ ...pickup, street: 'Do not store this', items: [{ id: 'white', qty: 2, unitPrice: 1 }] });
  expect(result.value).toMatchObject({
    name: 'Test Reservation', phone: '+34600123456', delivery: 'pickup', street: null, postalCode: null, city: null, shipping: 0,
    subtotal: 1600, items: [{ id: 'white', qty: 2, unitPrice: 800 }],
  });
  expect(validateReservation({ ...pickup, total: 2 })).toEqual({ error: 'price_changed' });
});

test('snapshots the instructor black belt offer and rejects its old checkout total', () => {
  const items = [{ id: 'black-teacher', qty: 2 }];
  expect(validateReservation({ ...pickup, items, total: 2000 }).value).toMatchObject({
    subtotal: 2000, items: [{ id: 'black-teacher', qty: 2, unitPrice: 1000 }],
  });
  expect(validateReservation({ ...pickup, items, total: 1600 })).toEqual({ error: 'price_changed' });
});

test('normalizes pasted Unicode spaces and dashes in phone numbers', () => {
  const phone = '+34\u00a0600\u202f123\u2011456';
  expect(validateReservation({ ...pickup, phone }).value?.phone).toBe('+34600123456');
  expect(validateReservation({ ...pickup, phoneCode: '+52', phone: '(55) 1234-5678' }).value?.phone).toBe('+525512345678');
});

test.each([
  ['+376', '312345', '+376312345'],
  ['other', '+376 312345', '+376312345'],
  ['+376', '690 123 456', '+376690123456'],
  ['other', '+376 1800 1234', '+37618001234'],
  ['+33', '06 12 34 56 78', '+33612345678'],
  ['+44', '07700 900123', '+447700900123'],
  ['+49', '030 12345678', '+493012345678'],
  ['+33', '+33 (0)6 12 34 56 78', '+33612345678'],
  ['+39', '06 6982 0000', '+390669820000'],
])('normalizes national dialing for %s with %s', (phoneCode, phone, expected) => {
  expect(validateReservation({ ...pickup, phoneCode, phone }).value?.phone).toBe(expected);
});

test('keeps contact fields on one line without removing line breaks from notes', () => {
  const result = validateReservation({ ...pickup, name: ' Ana\r\n\t\u0085\u2028\u2029García\u0000\u009f ',
    phone: '600\r\n123\t456', notes: 'Primera línea\nSegunda línea' });
  expect(result.value).toMatchObject({ name: 'Ana García', phone: '+34600123456', notes: 'Primera línea\nSegunda línea' });
  expect(validateReservation({ ...pickup, email: 'buyer\u0000@example.test' })).toEqual({ error: 'invalid' });
});

test('preserves Unicode joiners in names', () => {
  const name = 'علی\u200cرضا فاطمه\u200dزهرا';
  expect(validateReservation({ ...pickup, name }).value?.name).toBe(name);
});

test.each([
  ['other', '+81 90-1234-5678', '+819012345678'],
  ['other', '+61 412 345 678', '+61412345678'],
  ['other', '+61 (0) 412 345 678', '+61412345678'],
  ['other', '+61 13 12 34', '+61131234'],
  ['other', '+800 1234 5678', '+80012345678'],
  ['+34', '+52 (55) 1234 5678', '+525512345678'],
  ['+34', '+44 (0)7700 900123', '+447700900123'],
  ['+34', '+39 06 6982 0000', '+390669820000'],
  ['+34', '+39 (0)6 6982 0000', '+390669820000'],
  ['other', '+971 1234567', '+9711234567'],
])('accepts international numbers with selection %s and input %s', (phoneCode, phone, expected) => {
  expect(validateReservation({ ...pickup, phoneCode, phone }).value?.phone).toBe(expected);
});

test.each([
  { language: 'fr' }, { delivery: 'elsewhere' }, { email: 'invalid' }, { phone: 'abc' }, { name: ' ' },
  { phone: '' }, { phone: '123456' }, { phoneCode: undefined }, { phoneCode: '+999' },
  { phone: '12345678901234' }, { phoneCode: 'other', phone: '9012345678' },
  { phoneCode: 'other', phone: '+01234567' }, { phone: '+123456' }, { phone: '+1234567890123456' },
  { phone: '+34 600123' }, { phoneCode: 'other', phone: '+44 (0)123456' },
  { phoneCode: 'other', phone: '+61 412 345' }, { phoneCode: 'other', phone: '+61 (0) 412 345' },
  { phoneCode: 'other', phone: '+7 1234567' }, { phoneCode: 'other', phone: '+91 1234567' },
  { phoneCode: 'other', phone: '+7 1234' }, { phoneCode: 'other', phone: '+61 1234' },
  { phoneCode: 'other', phone: '+971 1234' }, { phoneCode: 'other', phone: '+123456789012345' },
  { phoneCode: 'other', phone: '+7 123' }, { phoneCode: 'other', phone: '+61 123' },
  { phoneCode: 'other', phone: '+971 123' }, { phoneCode: 'other', phone: '+9711234567890123' },
  { phoneCode: 'other', phone: '+49301234567890123' },
  { phoneCode: '+376', phone: '31234' }, { phoneCode: '+376', phone: '3123456' },
  { items: [] }, { items: [{ id: 'unknown', qty: 1 }] }, { items: [{ id: '__proto__', qty: 1 }] },
  { items: [{ id: 'white', qty: 21 }] }, { items: [{ id: 'white', qty: 0.5 }] },
  { items: [{ id: 'white', qty: 1 }, { id: 'white', qty: 1 }] },
])('rejects invalid reservation fields: %j', patch => {
  expect(validateReservation({ ...pickup, ...patch })).toEqual({ error: 'invalid' });
});

const shipping = { ...pickup, language: 'es', delivery: 'shipping', total: 2100, street: 'Calle de prueba 1', city: 'Barcelona' };

test('rejects new shipping orders even with a formerly valid address and total', () => {
  expect(validateReservation({ ...shipping, postalCode: '08012' })).toEqual({ error: 'invalid' });
  expect(validateReservation({ ...pickup, total: shipping.total })).toEqual({ error: 'price_changed' });
});

test('expands collections, counts single kits and filters cancelled and already ordered reservations', () => {
  const reservations: Pick<Reservation, 'id' | 'items' | 'status' | 'supplier_ordered'>[] = [
    { id: 1, status: 'pendiente', supplier_ordered: 0, items: [{ id: 'bundle', qty: 2, unitPrice: 3900 }, { id: 'black-teacher', qty: 3, unitPrice: 1100 }] },
    { id: 2, status: 'confirmado', supplier_ordered: 1, items: [{ id: 'bundle-teacher', qty: 1, unitPrice: 4000 }, { id: 'white', qty: 1, unitPrice: 900 }] },
    { id: 3, status: 'cancelado', supplier_ordered: 0, items: [{ id: 'black', qty: 5, unitPrice: 900 }] },
    { id: 4, status: 'sin_verificar', supplier_ordered: 0, items: [{ id: 'black', qty: 5, unitPrice: 900 }] },
  ];
  const pending = supplierBreakdown(reservations, { confirmedOnly: false });
  expect(pending.counts.map(kit => kit.qty)).toEqual([2, 2, 2, 2, 2, 3, 0, 0, 0, 0]);
  expect(pending.total).toBe(13);
  expect(pending.included).toBe(1);
  const all = supplierBreakdown(reservations, { pendingOnly: false, confirmedOnly: false });
  expect(all.counts.map(kit => kit.qty)).toEqual([4, 3, 3, 3, 2, 4, 0, 0, 0, 0]);
  expect(all.total).toBe(19);
  expect(all.included).toBe(2);
  expect(supplierBreakdown(reservations).total).toBe(0);
  const confirmed = supplierBreakdown(reservations.map(row => ({ ...row, supplier_ordered: 0 })));
  expect(confirmed.counts.map(kit => kit.qty)).toEqual([2, 1, 1, 1, 0, 1, 0, 0, 0, 0]);
  expect(confirmed.pieces).toEqual({ post: 6, cap: 6, steel: 6, black: 60, red: 16, white: 33, whiteDouble: 3 });
  expect(confirmed.totalPieces).toBe(130);
  expect(confirmed.orders).toEqual([{ id: 2, counts: confirmed.counts.filter(row => row.qty), pieces: confirmed.pieces }]);
  expect(supplierCopy(confirmed)).toContain('Total de piezas: 130\n\nPor reserva\n#2\nLlaveros:');
  expect(supplierCopy(confirmed)).not.toContain('#1');
});

test('prices a kids’ bundle and a single belt and counts their kits for the supplier', () => {
  const items = [{ id: 'bundle-kids', qty: 1 }, { id: 'grey', qty: 2 }];
  const result = validateReservation({ ...pickup, items, total: 4600 });
  expect(result.value).toMatchObject({
    subtotal: 4600,
    items: [{ id: 'bundle-kids', qty: 1, unitPrice: 3000 }, { id: 'grey', qty: 2, unitPrice: 800 }],
  });
  expect(validateReservation({ ...pickup, items, total: 5700 })).toEqual({ error: 'price_changed' });
  const breakdown = supplierBreakdown([{ id: 5, items: result.value!.items, status: 'confirmado', supplier_ordered: 0 }]);
  expect(breakdown.orders[0].counts).toEqual([
    { id: 'white', qty: 1 }, { id: 'grey', qty: 3 }, { id: 'yellow', qty: 1 }, { id: 'orange', qty: 1 }, { id: 'green', qty: 1 },
  ]);
  expect(breakdown.pieces).toEqual({ post: 7, cap: 7, steel: 7, black: 84, red: 0, white: 35, whiteDouble: 0 });
});

test('flags both possible duplicates within 24h, independent of case and item order', () => {
  const items = [{ id: 'white', qty: 1, unitPrice: 900 }, { id: 'bundle', qty: 2, unitPrice: 3900 }] satisfies Reservation['items'];
  const email = 'sample@example.test';
  const rows = [
    { id: 5, email, created_at: '2026-01-03T00:00:00Z', items: [{ ...items[0], qty: 2 }] },
    { id: 4, email: email.toUpperCase(), created_at: '2026-01-02T23:00:00Z', items },
    { id: 3, email, created_at: '2026-01-01T23:00:00Z', items: [...items].reverse() },
    { id: 2, email: 'another@example.test', created_at: '2026-01-01T22:00:00Z', items },
    { id: 1, email, created_at: '2025-12-31T22:59:59Z', items },
  ];
  expect(flagPossibleDuplicates(rows).map(row => row.possible_duplicate)).toEqual([false, true, true, false, false]);
});
