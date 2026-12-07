import { describe, expect, it } from 'vitest'
import { isMalformedRouterStateHeader, observedPathname } from '@/instrumentation'

describe('malformed router state header classification', () => {
  it('recognises the errors Next.js throws for a bad Next-Router-State-Tree header', () => {
    expect(
      isMalformedRouterStateHeader(
        new Error('The router state header was sent but could not be parsed.'),
      ),
    ).toBe(true)
    expect(isMalformedRouterStateHeader(new Error('The router state header was too large.'))).toBe(
      true,
    )
  })

  it('leaves other errors as real errors', () => {
    expect(isMalformedRouterStateHeader(new Error('Database connection refused'))).toBe(false)
    expect(isMalformedRouterStateHeader(null)).toBe(false)
    expect(isMalformedRouterStateHeader('router state')).toBe(false)
  })
})

describe('request-error path sanitization', () => {
  it('removes query strings and fragments before a path reaches persistent logs', () => {
    expect(observedPathname('/api/sync/woocommerce?token=secret-value#debug')).toBe(
      '/api/sync/woocommerce',
    )
  })

  it('keeps ordinary paths unchanged', () => {
    expect(observedPathname('/api/health')).toBe('/api/health')
    expect(observedPathname(undefined)).toBeUndefined()
  })
})
