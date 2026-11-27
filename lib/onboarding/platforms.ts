import type { SitePlatform } from '@/lib/verticals/profile'

/**
 * Which shop builder a site runs on, from its home page.
 *
 * Fingerprints were taken from live stores (Nov 2026):
 *   Sazito   <meta name="generator" content="Sazito">, assets on oss.sazito.com
 *   Mixin    inline `mixin_hash_id` / `mixin-get-params-compatibility-shim`
 *   Webzi    <meta name="generator" content="Webzi.ir Website Builder">
 *   WordPress wp-content / wp-includes / the api.w.org link
 *   Portal   <meta name="generator" content="Portal Site Builder">, static.portal.ir
 *            (bamshi, shikotip, crystal-market, microtel, pinkywood, yogamoon)
 *   Digify   <meta name="generator" content="Digify">, digifycdn.com
 *            (maahdooz, parfcase, kidilo, 7rangstore, ultimastore)
 */

export const PLATFORM_LABEL: Record<SitePlatform, { fa: string; en: string }> = {
  mixin: { fa: 'میکسین', en: 'Mixin' },
  portal: { fa: 'پرتال', en: 'Portal' },
  woocommerce: { fa: 'وردپرس / ووکامرس', en: 'WordPress / WooCommerce' },
  sazito: { fa: 'سازیتو', en: 'Sazito' },
  digify: { fa: 'دیجیفای', en: 'Digify' },
  webzi: { fa: 'وبزی', en: 'Webzi' },
  custom: { fa: 'سایت اختصاصی', en: 'Custom-built site' },
  builder: { fa: 'سایت‌ساز دیگر', en: 'Another site builder' },
  unknown: { fa: 'نمی‌دانم', en: 'Not sure' },
}

const FINGERPRINTS: { platform: SitePlatform; test: RegExp }[] = [
  { platform: 'sazito', test: /name=["']generator["'][^>]*content=["']Sazito|oss\.sazito\.com|sazito\.com\/shop-fonts/i },
  { platform: 'mixin', test: /mixin_hash_id|mixin-get-params-compatibility-shim|cdn\.mixin\.ir/i },
  { platform: 'webzi', test: /name=["']generator["'][^>]*content=["']Webzi|webzi\.ir\/static\//i },
  { platform: 'portal', test: /static\.portal\.ir|name=["']generator["'][^>]*content=["']Portal/i },
  { platform: 'digify', test: /digifycdn\.com|(cdn|static|media)[.-]?digify\.(shop|ir)|name=["']generator["'][^>]*content=["']Digify/i },
  { platform: 'woocommerce', test: /wp-content\/|wp-includes\/|<link[^>]+rel=["']https:\/\/api\.w\.org\/["']|name=["']generator["'][^>]+WordPress/i },
]

// Other hosted builders: the site is not hand-made, but not one we list.
const OTHER_BUILDERS = /name=["']generator["'][^>]*content=["'](Wix|Shopify|Squarespace|Webflow|Joomla|Drupal|Avandsite|Persianblog|Hamyar|Weblium|Tilda)/i

export function detectPlatformFromHtml(html: string): SitePlatform | null {
  for (const { platform, test } of FINGERPRINTS) {
    if (test.test(html)) return platform
  }
  if (OTHER_BUILDERS.test(html) || /cdn\.shopify\.com/i.test(html)) return 'builder'
  return null
}

/** A WordPress site that runs a WooCommerce shop (the plugin's job), not just a blog. */
// WooCommerce's own assets and body classes only: a blog that writes about
// WooCommerce mentions the word, a shop loads the plugin.
const WOOCOMMERCE_MARKER = /wp-content\/plugins\/woocommerce\/|\bwoocommerce-(?:page|js|no-js)\b|wc_add_to_cart_params|woocommerce_params|wc-blocks?-(?:style|vendors|registry)/i

export function isWooCommerceShop(html: string): boolean {
  return WOOCOMMERCE_MARKER.test(html)
}

/** Accepts what people type: «mystore.ir», «www.x.com/», «https://x.ir/shop». */
export function normalizeSiteUrl(raw: string): string {
  const trimmed = raw.trim().replace(/^[‎‏\s]+/, '')
  const url = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`)
  if (!url.hostname.includes('.')) throw new Error('INVALID_URL')
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/+$/, '')
}
