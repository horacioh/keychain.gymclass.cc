import type { PagesFunction } from '@cloudflare/workers-types';
import { validateReservation } from '../../src/config/reservations';
import { json, readJson, type Env } from '../lib/http';

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  const result = validateReservation(await readJson(request, 12_288));
  if (result.error) return json({ error: result.error }, result.error === 'price_changed' ? 409 : 400);

  const { language, name, email, phone, delivery, street, postalCode, city, notes, items, subtotal, shipping } = result.value;
  try {
    await env.RESERVATIONS_DB.prepare(`
      INSERT INTO reservations (language, name, email, phone, delivery, street, postal_code, city, notes, items, subtotal, shipping)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).bind(language, name, email, phone, delivery, street, postalCode, city, notes, JSON.stringify(items), subtotal, shipping).run();
    return json({ ok: true }, 201);
  } catch {
    console.error('[reservations] Could not store reservation.');
    return json({ error: 'unavailable' }, 503);
  }
};
