import { expect, test } from 'bun:test';
import { getUnitPrice, isBundle, kitsFor, products } from '../src/config/products';

test('each single belt is €8, with €9 as its regular price', () => {
  for (const product of products.filter(({ id }) => !isBundle(id))) {
    expect(getUnitPrice(product.id)).toBe(800);
    expect(product.regularPrice).toBe(900);
  }
});

test('all three collections are €30 and retain their own regular prices and contents', () => {
  expect(products.filter(({ id }) => isBundle(id)).map(({ id, regularPrice }) => [id, getUnitPrice(id), regularPrice])).toEqual([
    ['bundle', 3000, 3900], ['bundle-teacher', 3000, 4000], ['bundle-kids', 3000, 3900],
  ]);
  expect(kitsFor('bundle')).toEqual(['white', 'blue', 'purple', 'brown', 'black']);
  expect(kitsFor('bundle-teacher')).toEqual(['white', 'blue', 'purple', 'brown', 'black-teacher']);
  expect(kitsFor('bundle-kids')).toEqual(['white', 'grey', 'yellow', 'orange', 'green']);
});
