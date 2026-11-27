import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { rateLimit } from '@/lib/ratelimit'
import { assertSafeHttpUrl, safeHttpGet } from '@/lib/security/safe-http'
import { detectPlatformFromHtml, isWooCommerceShop, normalizeSiteUrl } from '@/lib/onboarding/platforms'

/**
 * While the owner types the site address, find the shop builder from the
 * home page's fingerprints and show it under the field. A miss answers
 * `platform: null`; the reader then asks the AI during the review.
 */
export const dynamic = 'force-dynamic'

export async function GET(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await rateLimit(`onboarding-detect:${user.workspaceId}`, 30, 600))) return NextResponse.json({ platform: null, reachable: null })
  let url: string
  try {
    url = normalizeSiteUrl(new URL(req.url).searchParams.get('url') ?? '')
    await assertSafeHttpUrl(url)
  } catch {
    return NextResponse.json({ platform: null, reachable: false, error: 'INVALID_URL' })
  }
  try {
    const res = await safeHttpGet(new URL(url).origin, {
      headers: { Accept: 'text/html' },
      timeoutMs: 8_000,
      maxBytes: 1024 * 1024,
      // The builder's marks are in the <head>; a 3 MB home page is fine cut short.
      truncate: true,
      relayOnStatus: [401, 403, 451],
    })
    const html = res.body.toString('utf8')
    const platform = res.status < 400 ? detectPlatformFromHtml(html) : null
    // A WordPress blog is read like any site; only a WooCommerce shop needs the plugin.
    return NextResponse.json({ platform, reachable: res.status < 400, wooShop: platform === 'woocommerce' && isWooCommerceShop(html) }, { headers: { 'Cache-Control': 'no-store' } })
  } catch {
    return NextResponse.json({ platform: null, reachable: false })
  }
}
