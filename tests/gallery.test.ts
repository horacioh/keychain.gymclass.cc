import { expect, test } from 'bun:test';
import { productSlides } from '../src/config/gallery';
import { isBundle, products } from '../src/config/products';

test('each single product has four ordered slides with existing assets and localized alt text', async () => {
  for (const product of products.filter(({ id }) => !isBundle(id))) {
    const en = productSlides(product, 'en');
    const es = productSlides(product, 'es');
    expect(en.map(({ src }) => src)).toEqual([
      product.image, `/${product.id}-angle-v3.webp`, `/${product.id}-stripes-v3.webp`, `/${product.id}-exploded-v3.webp`,
    ]);
    expect(es.map(({ src }) => src)).toEqual(en.map(({ src }) => src));
    const max = product.id.startsWith('black') ? 6 : 4;
    expect(en[2].alt).toContain(`stripe configurations from 0–${max}`);
    expect(es[2].alt).toContain(`configuraciones de rayas de 0–${max}`);
    for (const [index, slide] of en.entries()) {
      expect(slide.alt).toStartWith(product.name.en);
      expect(es[index].alt).toStartWith(product.name.es);
      expect(await Bun.file(`${import.meta.dir}/../public${slide.src}`).exists()).toBe(true);
    }
  }
});

test('bundles have an existing cover and no slideshow in either language', async () => {
  for (const bundle of products.filter(({ id }) => isBundle(id))) {
    expect(productSlides(bundle, 'en')).toEqual([]);
    expect(productSlides(bundle, 'es')).toEqual([]);
    expect(await Bun.file(`${import.meta.dir}/../public${bundle.image}`).exists()).toBe(true);
  }
});
