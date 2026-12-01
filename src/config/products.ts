const SINGLE_PRICE = 900;
export const MAX_QUANTITY = 20;
export const SHIPPING_PRICE = 500;

export const products = [
  { id: 'white', name: { en: 'White belt', es: 'Cinturón blanco' }, image: '/belt-white.webp', unitPrice: SINGLE_PRICE },
  { id: 'blue', name: { en: 'Blue belt', es: 'Cinturón azul' }, image: '/belt-blue.webp', unitPrice: SINGLE_PRICE },
  { id: 'purple', name: { en: 'Purple belt', es: 'Cinturón morado' }, image: '/belt-purple.webp', unitPrice: SINGLE_PRICE },
  { id: 'brown', name: { en: 'Brown belt', es: 'Cinturón marrón' }, image: '/belt-brown.webp', unitPrice: SINGLE_PRICE },
  { id: 'black', name: { en: 'Black belt', es: 'Cinturón negro' }, image: '/belt-black.webp', unitPrice: SINGLE_PRICE },
  { id: 'black-teacher', name: { en: 'Instructor black belt', es: 'Cinturón negro de instructor' }, image: '/belt-black-teacher.webp', unitPrice: 1_100 },
  { id: 'bundle', name: { en: 'Full set: all 5 belts', es: 'Colección completa: los 5 cinturones' }, image: '/belt-bundle.webp', unitPrice: 3_900 },
  { id: 'bundle-teacher', name: { en: 'Full set with instructor black belt', es: 'Colección completa con cinturón negro de instructor' }, image: '/belt-bundle-teacher.webp', unitPrice: 4_000 },
] as const;

export type Product = (typeof products)[number];
export type ProductId = Product['id'];
export type Language = keyof Product['name'];

const coloredBelts = ['white', 'blue', 'purple', 'brown'] as const;
export const kitVariants = [...coloredBelts, 'black', 'black-teacher'] as const;
export type KitVariant = (typeof kitVariants)[number];
const bundleContents: Partial<Record<ProductId, readonly KitVariant[]>> = {
  bundle: [...coloredBelts, 'black'],
  'bundle-teacher': [...coloredBelts, 'black-teacher'],
};
const prices = new Map<ProductId, number>(products.map(({ id, unitPrice }) => [id, unitPrice]));

export function getUnitPrice(id: ProductId) {
  return prices.get(id)!;
}

export function isBundle(id: ProductId) {
  return id in bundleContents;
}

export function kitsFor(id: ProductId): readonly KitVariant[] {
  return bundleContents[id] ?? [id as KitVariant];
}

export function getCompareAtPrice(id: ProductId, getPrice = getUnitPrice) {
  const separate = bundleContents[id]?.reduce((sum, item) => sum + getPrice(item), 0);
  return separate !== undefined && separate > getPrice(id) ? separate : null;
}

export function formatPrice(cents: number, language: Language) {
  return new Intl.NumberFormat(language === 'es' ? 'es-ES' : 'en-IE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
