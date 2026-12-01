import type { KitVariant } from './products';

export const pieceLabels = {
  post: 'Postes roscados',
  cap: 'Tapones roscados',
  steel: 'Anillas de acero',
  black: 'Aros negros',
  red: 'Aros rojos',
  white: 'Aros blancos normales',
  whiteDouble: 'Aros blancos de doble altura',
} as const;

export type Piece = keyof typeof pieceLabels;
export type Pieces = Record<Piece, number>;
export const pieceTypes = Object.keys(pieceLabels) as Piece[];
export const emptyPieces = (): Pieces => ({ post: 0, cap: 0, steel: 0, black: 0, red: 0, white: 0, whiteDouble: 0 });

const base = { post: 1, cap: 1, steel: 1 };
const regular = { ...base, black: 12, red: 0, white: 5, whiteDouble: 0 };
export const kitPieces = {
  white: regular,
  blue: regular,
  purple: regular,
  brown: regular,
  grey: regular,
  yellow: regular,
  orange: regular,
  green: regular,
  black: { ...base, black: 0, red: 16, white: 8, whiteDouble: 0 },
  'black-teacher': { ...base, black: 0, red: 16, white: 8, whiteDouble: 3 },
} as const satisfies Record<KitVariant, Pieces>;
