import { describe, expect, it } from 'vitest'
import { extractSiteProduct } from '@/lib/integrations/site-catalog'

const page = (head: string) => `<!doctype html><html><head>${head}</head><body></body></html>`

describe('site catalog reader (O-11)', () => {
  it('reads a schema.org Product with a Rial offer as Toman', () => {
    const html = page(`<script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'x' },
        {
          '@type': 'Product',
          name: 'گلدان سفید',
          sku: 'G-12',
          description: '<p>سرامیکی</p>',
          image: ['/img/a.jpg'],
          offers: { '@type': 'Offer', price: '4500000', priceCurrency: 'IRR', availability: 'https://schema.org/InStock' },
        },
      ],
    })}</script>`)
    const product = extractSiteProduct(html, 'https://shop.test/product/vase')
    expect(product).toMatchObject({ name: 'گلدان سفید', sku: 'G-12', price: 450000, inStock: true, description: 'سرامیکی' })
    expect(product?.images).toEqual(['https://shop.test/img/a.jpg'])
  })

  it('takes the cheapest variant of a ProductGroup and marks it out of stock', () => {
    const html = page(`<script type="application/ld+json">${JSON.stringify({
      '@type': 'ProductGroup',
      name: 'Mug',
      hasVariant: [
        { '@type': 'Product', offers: { price: 300, priceCurrency: 'IRT', availability: 'OutOfStock' } },
        { '@type': 'Product', offers: { price: '۲۵۰', priceCurrency: 'IRT', availability: 'OutOfStock' } },
      ],
    })}</script>`)
    expect(extractSiteProduct(html, 'https://shop.test/p/mug')).toMatchObject({ name: 'Mug', price: 250, inStock: false })
  })

  it('falls back to OpenGraph product tags', () => {
    const html = page('<meta property="og:type" content="product"><meta property="og:title" content="Lamp"><meta property="product:price:amount" content="120000"><meta property="product:price:currency" content="IRT"><meta property="product:availability" content="instock">')
    expect(extractSiteProduct(html, 'https://shop.test/item/lamp')).toMatchObject({ name: 'Lamp', price: 120000, inStock: true })
  })

  it('keeps an «IRR» price that the page itself shows in Toman', () => {
    const ld = `<script type="application/ld+json">${JSON.stringify({ '@type': 'Product', name: 'Lamp', offers: { price: '450000', priceCurrency: 'IRR' } })}</script>`
    const toman = `<!doctype html><html><head>${ld}</head><body><span class="price">۴۵۰٬۰۰۰ تومان</span></body></html>`
    const rial = `<!doctype html><html><head>${ld}</head><body><span class="price">450,000 ریال</span></body></html>`
    expect(extractSiteProduct(toman, 'https://shop.test/p/lamp')?.price).toBe(450000)
    expect(extractSiteProduct(rial, 'https://shop.test/p/lamp')?.price).toBe(45000)
  })

  it('ignores pages that describe no product', () => {
    expect(extractSiteProduct(page('<title>About</title><script type="application/ld+json">{"@type":"Organization","name":"x"}</script>'), 'https://shop.test/about')).toBeNull()
    expect(extractSiteProduct(page('<script type="application/ld+json">{broken</script>'), 'https://shop.test/p/x')).toBeNull()
  })
})
