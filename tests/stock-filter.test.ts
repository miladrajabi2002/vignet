import { describe, expect, it } from 'vitest'
import { stockFilterWhere } from '@/lib/products/stock-filter'
import { prisma } from '@/lib/prisma'

describe('stockFilterWhere', () => {
  it('keeps the catalog tab unfiltered and hidden as a visibility flag', () => {
    expect(stockFilterWhere('', 3)).toEqual({})
    expect(stockFilterWhere('hidden', 3)).toEqual({ active: false })
  })

  it('counts zero and negative stock as out of stock, never as low', () => {
    expect(stockFilterWhere('out_of_stock', 3)).toEqual({ stock: { lte: 0 } })
    expect(stockFilterWhere('low_stock', 3)).toMatchObject({ stock: { gt: 0 } })
  })

  it('excludes low-stock products from the in-stock tab so the states do not overlap', () => {
    const inStock = stockFilterWhere('in_stock', 3)
    expect(inStock).toMatchObject({
      OR: [{ stock: null }, { stock: { gt: 0 }, NOT: { OR: expect.any(Array) } }],
    })
  })

  it('compares current stock with the product override or the workspace default', () => {
    const productOverride = {
      lowStockThreshold: { not: null },
      stock: { lte: prisma.product.fields.lowStockThreshold },
    }
    expect(stockFilterWhere('low_stock', 3)).toEqual({
      stock: { gt: 0 },
      OR: [productOverride, { lowStockThreshold: null, stock: { lte: 3 } }],
    })
    expect(stockFilterWhere('low_stock', 0)).toEqual({ stock: { gt: 0 }, OR: [productOverride] })
  })
})
