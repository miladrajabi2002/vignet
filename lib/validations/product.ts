import { z } from 'zod'

export const LOW_STOCK_MAX_THRESHOLD = 1000

export const productCreateSchema = z.object({
  name: z.string().min(1).max(160),
  description: z.string().max(4000).optional(),
  price: z.number().nonnegative().nullable().optional(),
  comparePrice: z.number().nonnegative().nullable().optional(),
  sku: z.string().max(80).optional(),
  stock: z.number().int().nullable().optional(),
  /** Low-stock threshold for this product; null uses the workspace default. */
  lowStockThreshold: z.number().int().min(0).max(LOW_STOCK_MAX_THRESHOLD).nullable().optional(),
  categoryId: z.string().nullable().optional(),
  images: z.array(z.string().url()).max(10).optional(),
  // Values may be simple strings or structured variation data imported from
  // WooCommerce / entered by the dashboard.
  attributes: z.record(z.string(), z.any()).optional(),
  tags: z.array(z.string().max(40)).max(20).optional(),
  externalUrl: z
    .string()
    .url()
    .max(2048)
    .nullable()
    .optional()
    .or(z.literal('').transform(() => null)),
  active: z.boolean().optional(),
  /** SHIPPED asks the buyer for an address in chat; DIGITAL, SERVICE and PICKUP do not. */
  fulfillment: z.enum(['SHIPPED', 'DIGITAL', 'SERVICE', 'PICKUP']).optional(),
})

export const productUpdateSchema = productCreateSchema.partial()

export const categoryCreateSchema = z.object({
  name: z.string().min(1).max(80),
  parentId: z.string().nullable().optional(),
  sortOrder: z.number().int().optional(),
})

export const categoryUpdateSchema = categoryCreateSchema.partial()

/** Generate a URL-safe slug from a category name (supports Persian). */
export function slugify(name: string): string {
  return (
    name
      .trim()
      .toLowerCase()
      .replace(/\s+/g, '-')
      .replace(/[^\p{L}\p{N}-]/gu, '')
      .slice(0, 60) || `c-${Date.now().toString(36)}`
  )
}
