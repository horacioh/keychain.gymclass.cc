const singlePrice = { unitPrice: 800, regularPrice: 900 } as const;
const BUNDLE_PRICE = 3_000;
export const MAX_QUANTITY = 20;
export const SHIPPING_PRICE = 500;

export const products = [
  { id: 'white', name: { en: 'White belt', es: 'Cinturón blanco' }, image: '/belt-white.webp', ...singlePrice },
  { id: 'blue', name: { en: 'Blue belt', es: 'Cinturón azul' }, image: '/belt-blue.webp', ...singlePrice },
  { id: 'purple', name: { en: 'Purple belt', es: 'Cinturón morado' }, image: '/belt-purple.webp', ...singlePrice },
  { id: 'brown', name: { en: 'Brown belt', es: 'Cinturón marrón' }, image: '/belt-brown.webp', ...singlePrice },
  { id: 'black', name: { en: 'Black belt', es: 'Cinturón negro' }, image: '/belt-black.webp', ...singlePrice },
  { id: 'black-teacher', name: { en: 'Instructor black belt', es: 'Cinturón negro de instructor' }, image: '/belt-black-teacher.webp', unitPrice: 1_000, regularPrice: 1_100 },
  { id: 'grey', name: { en: 'Kids’ grey belt', es: 'Cinturón gris infantil' }, image: '/belt-grey.webp', ...singlePrice },
  { id: 'yellow', name: { en: 'Kids’ yellow belt', es: 'Cinturón amarillo infantil' }, image: '/belt-yellow.webp', ...singlePrice },
  { id: 'orange', name: { en: 'Kids’ orange belt', es: 'Cinturón naranja infantil' }, image: '/belt-orange.webp', ...singlePrice },
  { id: 'green', name: { en: 'Kids’ green belt', es: 'Cinturón verde infantil' }, image: '/belt-green.webp', ...singlePrice },
  { id: 'bundle', name: { en: 'Full set: all 5 belts', es: 'Colección completa: los 5 cinturones' }, image: '/belt-bundle.webp', unitPrice: BUNDLE_PRICE, regularPrice: 3_900 },
  { id: 'bundle-teacher', name: { en: 'Full set with instructor black belt', es: 'Colección completa con cinturón negro de instructor' }, image: '/belt-bundle-teacher.webp', unitPrice: BUNDLE_PRICE, regularPrice: 4_000 },
  { id: 'bundle-kids', name: { en: 'Kids’ set: all 5 belts', es: 'Colección infantil: los 5 cinturones' }, image: '/belt-bundle-kids.webp', unitPrice: BUNDLE_PRICE, regularPrice: 3_900 },
] as const;

export type Product = (typeof products)[number];
export type ProductId = Product['id'];
export type BundleId = Extract<ProductId, `bundle${string}`>;
export type Language = keyof Product['name'];

const coloredBelts = ['white', 'blue', 'purple', 'brown'] as const;
const kidsBelts = ['grey', 'yellow', 'orange', 'green'] as const;
export const kitVariants = [...coloredBelts, 'black', 'black-teacher', ...kidsBelts] as const;
export type KitVariant = (typeof kitVariants)[number];
const bundleContents = {
  bundle: [...coloredBelts, 'black'],
  'bundle-teacher': [...coloredBelts, 'black-teacher'],
  'bundle-kids': ['white', ...kidsBelts],
} satisfies Record<BundleId, readonly KitVariant[]>;
const prices = new Map<ProductId, number>(products.map(({ id, unitPrice }) => [id, unitPrice]));

export function getUnitPrice(id: ProductId) {
  return prices.get(id)!;
}

export function isBundle(id: ProductId): id is BundleId {
  return id in bundleContents;
}

export function kitsFor(id: ProductId): readonly KitVariant[] {
  return isBundle(id) ? bundleContents[id] : [id];
}

export function formatPrice(cents: number, language: Language) {
  return new Intl.NumberFormat(language === 'es' ? 'es-ES' : 'en-IE', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
  }).format(cents / 100);
}
