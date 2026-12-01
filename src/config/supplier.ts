import { emptyPieces, kitPieces, pieceLabels, pieceTypes } from './kit-pieces';
import { kitVariants, kitsFor, products } from './products';
import type { Reservation } from './reservations';

const kitNames = new Map(products.map(product => [product.id, product.name.es]));
const emptyKits = () => kitVariants.map(id => ({ id, qty: 0 }));
type SupplierReservation = Pick<Reservation, 'id' | 'items' | 'status' | 'supplier_ordered'>;

export function supplierBreakdown(
  reservations: readonly SupplierReservation[],
  { pendingOnly = true, confirmedOnly = true } = {},
) {
  const counts = emptyKits();
  const byId = new Map(counts.map(row => [row.id, row]));
  const pieces = emptyPieces();
  const orders = [];
  for (const { id, items, status, supplier_ordered } of reservations) {
    if (status === 'sin_verificar' || status === 'cancelado' || (confirmedOnly && status !== 'confirmado')
      || (pendingOnly && supplier_ordered)) continue;
    const orderCounts = emptyKits();
    const orderById = new Map(orderCounts.map(row => [row.id, row]));
    const orderPieces = emptyPieces();
    for (const item of items) {
      for (const kit of kitsFor(item.id)) {
        byId.get(kit)!.qty += item.qty;
        orderById.get(kit)!.qty += item.qty;
        for (const part of pieceTypes) {
          const qty = kitPieces[kit][part] * item.qty;
          pieces[part] += qty;
          orderPieces[part] += qty;
        }
      }
    }
    orders.push({ id, counts: orderCounts.filter(row => row.qty), pieces: orderPieces });
  }
  return {
    counts, included: orders.length, total: counts.reduce((sum, row) => sum + row.qty, 0), pieces,
    totalPieces: pieceTypes.reduce((sum, key) => sum + pieces[key], 0), orders,
  };
}

export function supplierCopy({ counts, total, pieces, totalPieces, orders }: ReturnType<typeof supplierBreakdown>) {
  return [
    'Pedido al proveedor',
    '', 'Llaveros por variante',
    ...counts.map(({ id, qty }) => `${kitNames.get(id)}: ${qty}`),
    `Total de llaveros: ${total}`,
    '', 'Piezas totales',
    ...pieceTypes.map(part => `${pieceLabels[part]}: ${pieces[part]}`),
    `Total de piezas: ${totalPieces}`,
    '', 'Por reserva',
    ...orders.flatMap(order => [
      `#${order.id}`,
      `Llaveros: ${order.counts.map(({ id, qty }) => `${kitNames.get(id)} × ${qty}`).join('; ')}`,
      `Piezas: ${pieceTypes.filter(part => order.pieces[part]).map(part => `${pieceLabels[part]} × ${order.pieces[part]}`).join('; ')}`,
    ]),
  ].join('\n');
}
