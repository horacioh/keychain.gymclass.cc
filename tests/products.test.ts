import { expect, test } from 'bun:test';
import { getUnitPrice, isBundle, kitsFor, products } from '../src/config/products';

test('standard single belts are €8, with €9 as their regular price', () => {
  for (const product of products.filter(({ id }) => !isBundle(id) && id !== 'black-teacher')) {
    expect(getUnitPrice(product.id)).toBe(800);
    expect(product.regularPrice).toBe(900);
  }
});

test('the instructor black belt is €10, with €11 as its regular price', () => {
  expect(getUnitPrice('black-teacher')).toBe(1000);
  expect(products.find(({ id }) => id === 'black-teacher')?.regularPrice).toBe(1100);
});

test('all three collections are €30 and retain their own regular prices and contents', () => {
  expect(products.filter(({ id }) => isBundle(id)).map(({ id, regularPrice }) => [id, getUnitPrice(id), regularPrice])).toEqual([
    ['bundle', 3000, 3900], ['bundle-teacher', 3000, 4000], ['bundle-kids', 3000, 3900],
  ]);
  expect(kitsFor('bundle')).toEqual(['white', 'blue', 'purple', 'brown', 'black']);
  expect(kitsFor('bundle-teacher')).toEqual(['white', 'blue', 'purple', 'brown', 'black-teacher']);
  expect(kitsFor('bundle-kids')).toEqual(['white', 'grey', 'yellow', 'orange', 'green']);
});
