import type { ReservationReceipt } from './reservation-receipt';

const key = 'bjj-reservation-receipt';
const lifetime = 60_000;
type ReceiptStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export function storeReservationReceipt(storage: ReceiptStorage, receipt?: ReservationReceipt, now = Date.now()) {
  if (receipt) storage.setItem(key, JSON.stringify({ receipt, created: now }));
  else storage.removeItem(key);
}

export function readReservationReceipt(storage: ReceiptStorage, now = Date.now()) {
  const data = storage.getItem(key);
  if (!data) return null;
  try {
    const { receipt, created } = JSON.parse(data) as { receipt: ReservationReceipt; created: number };
    if (receipt && Number.isFinite(created) && created <= now && now < created + lifetime) {
      return { receipt, expiresAt: created + lifetime };
    }
  } catch {}
  storage.removeItem(key);
  return null;
}
