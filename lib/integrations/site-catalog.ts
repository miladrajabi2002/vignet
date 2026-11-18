import crypto from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { safeHttpGet } from '@/lib/security/safe-http'
import {
  markStoreSync,
  storeAgentIds,
  upsertStoreProduct,
  writeStoreSyncLog,
  type StoreIntegrationInput,
  type StoreProductPayload,
} from '@/lib/integrations/woocommerce'

/**
 * O-11: products of a site that is not WordPress (a CUSTOM_URL store).
 *
 * Prices live in Products, never in knowledge. The reader walks the site's
 * sitemap (or its home page links), reads the structured product data every
 * shop platform publishes for search engines (schema.org JSON-LD, then
 * OpenGraph product tags), and writes each product through the same path the
 * WooCommerce sync uses, so the plan limit, the embedding and the agents'
 * catalogs all apply. It never adopts a product added by hand, and a product
 * that disappears from the site is marked unavailable rather than deleted.
 * The worker repeats the read every `pollIntervalMinutes` (24 hours).
 */

export const SITE_CATALOG_INTERVAL_MINUTES = 24 * 60
const MAX_PAGES = 250
const CONCURRENCY = 4
const PAGE_TIMEOUT_MS = 12_000
const USER_AGENT = 'VigentBot/1.0 (+https://vigent.ir) product-sync'

export type SiteProduct = {
  url: string
  name: string
  description: string | null
  sku: string | null
  price: number | null
  comparePrice: number | null
  inStock: boolean | null
  images: string[]
}

export type SiteCatalogResult = {
  pages: number
  found: number
  saved: number
  hidden: number
  errors: string[]
}

async function fetchText(url: string, accept = 'text/html'): Promise<{ url: string; text: string } | null> {
  try {
    const res = await safeHttpGet(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: accept },
      timeoutMs: PAGE_TIMEOUT_MS,
      maxBytes: 3 * 1024 * 1024,
    })
    if (res.status < 200 || res.status >= 300) return null
    return { url: res.url || url, text: res.body.toString('utf8') }
  } catch {
    return null
  }
}

/** Same shop: the same host, or the same name on another domain (shop.ir / shop.com). */
function sameSite(url: string, base: URL): boolean {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '')
    const own = base.hostname.replace(/^www\./, '')
    return host === own || host.split('.')[0] === own.split('.')[0]
  } catch {
    return false
  }
}

const PRODUCT_PATH = /\/(product|products|shop|p|item|items|goods|kala|mahsool)\//i

/** Product page URLs from the sitemap (preferred) or the home page links. */
export async function discoverProductUrls(storeUrl: string): Promise<string[]> {
  const base = new URL(storeUrl)
  const origin = base.origin
  const found = new Set<string>()
  const sitemaps: string[] = []

  const robots = await fetchText(`${origin}/robots.txt`, 'text/plain')
  for (const line of robots?.text.split('\n') ?? []) {
    const match = line.match(/^\s*sitemap:\s*(\S+)/i)
    if (match && sameSite(match[1], base)) sitemaps.push(match[1])
  }
  if (!sitemaps.length) sitemaps.push(`${origin}/sitemap.xml`, `${origin}/sitemap_index.xml`)

  const seen = new Set<string>()
  const queue = [...sitemaps]
  while (queue.length && seen.size < 12 && found.size < MAX_PAGES) {
    const next = queue.shift()!
    if (seen.has(next)) continue
    seen.add(next)
    const xml = await fetchText(next, 'application/xml,text/xml')
    if (!xml) continue
    const locs = [...xml.text.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((m) => m[1].replace(/&amp;/g, '&'))
    if (/<sitemapindex/i.test(xml.text)) {
      // Product sitemaps first; a store's post/page sitemaps rarely hold products.
      const ranked = locs.filter((loc) => sameSite(loc, base)).sort((a, b) => Number(/product/i.test(b)) - Number(/product/i.test(a)))
      queue.push(...ranked)
      continue
    }
    const productish = locs.filter((loc) => sameSite(loc, base) && PRODUCT_PATH.test(new URL(loc).pathname))
    const pool = /product/i.test(next) ? locs.filter((loc) => sameSite(loc, base)) : productish
    for (const loc of pool) {
      if (found.size >= MAX_PAGES) break
      found.add(loc)
    }
  }

  if (!found.size) {
    // No product sitemap: try the home page's links. Product-looking paths
    // first; otherwise every internal page is tried, and only pages that
    // publish product data become products.
    const home = await fetchText(origin)
    const links: string[] = []
    for (const match of home?.text.matchAll(/href=["']([^"'#]+)["']/gi) ?? []) {
      try {
        const url = new URL(match[1], origin)
        url.hash = ''
        if (sameSite(url.toString(), base) && url.pathname.length > 1 && !/\.(jpg|jpeg|png|webp|svg|css|js|pdf)$/i.test(url.pathname)) links.push(url.toString())
      } catch {
        /* not a URL */
      }
    }
    const productish = links.filter((url) => PRODUCT_PATH.test(new URL(url).pathname))
    for (const url of productish.length ? productish : links.slice(0, 80)) {
      found.add(url)
      if (found.size >= MAX_PAGES) break
    }
  }
  return [...found]
}

function decodeEntities(value: string): string {
  return value
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ')
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
}

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹'
const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩'

/** Digits in any script to a number ("۱۲۵٬۰۰۰" → 125000). */
function toNumber(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null
  if (typeof raw !== 'string') return null
  let latin = ''
  for (const char of raw) {
    const persian = PERSIAN_DIGITS.indexOf(char)
    const arabic = ARABIC_DIGITS.indexOf(char)
    if (persian >= 0) latin += String(persian)
    else if (arabic >= 0) latin += String(arabic)
    else if ((char >= '0' && char <= '9') || char === '.') latin += char
  }
  const value = Number.parseFloat(latin)
  return Number.isFinite(value) ? value : null
}

/** Products are kept in Toman; a Rial price is divided by ten. */
function toToman(price: number | null, currency: unknown, pageText = ''): number | null {
  if (price == null || price < 0) return null
  const code = typeof currency === 'string' ? currency.trim().toUpperCase() : ''
  if (code !== 'IRR' && code !== 'RIAL') return price
  // Many Iranian shops label Toman prices «IRR» in their structured data.
  // Trust what the page shows the customer: the same number beside «تومان»
  // means it already is Toman.
  if (pageText && shownWith(pageText, price, TOMAN_WORD) && !shownWith(pageText, price, RIAL_WORD)) return price
  return Math.round(price / 10)
}

const TOMAN_WORD = 'تومان'
const RIAL_WORD = 'ریال'

/** Whether `amount` appears in the page text followed closely by `unit`. */
function shownWith(text: string, amount: number, unit: string): boolean {
  let at = text.indexOf(unit)
  while (at !== -1) {
    const before = text.slice(Math.max(0, at - 40), at)
    const digits = toNumber(before.slice(Math.max(0, before.length - 20)))
    if (digits === amount) return true
    // Also accept the number with a few words between it and the unit.
    for (const piece of before.split(/\s+/)) if (toNumber(piece) === amount) return true
    at = text.indexOf(unit, at + unit.length)
  }
  return false
}

function asArray<T>(value: T | T[] | undefined | null): T[] {
  return value == null ? [] : Array.isArray(value) ? value : [value]
}

function imageUrls(value: unknown, pageUrl: string): string[] {
  return asArray(value as unknown[])
    .map((image) => (typeof image === 'string' ? image : image && typeof image === 'object' ? (image as Record<string, unknown>).url ?? (image as Record<string, unknown>).contentUrl : null))
    .filter((src): src is string => typeof src === 'string' && Boolean(src))
    .map((src) => {
      try {
        return new URL(src, pageUrl).toString()
      } catch {
        return ''
      }
    })
    .filter((src) => src.startsWith('http'))
    .slice(0, 8)
}

function isProductType(node: Record<string, unknown>): boolean {
  return asArray(node['@type'] as string | string[]).some((type) => typeof type === 'string' && /^(Product|ProductGroup|IndividualProduct)$/i.test(type))
}

function productNodes(data: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(data)) data.forEach((item) => productNodes(item, out))
  else if (data && typeof data === 'object') {
    const node = data as Record<string, unknown>
    if (isProductType(node)) out.push(node)
    if (node['@graph']) productNodes(node['@graph'], out)
    if (node.mainEntity) productNodes(node.mainEntity, out)
  }
  return out
}

function fromJsonLd(node: Record<string, unknown>, pageUrl: string, pageText = ''): SiteProduct | null {
  const name = typeof node.name === 'string' ? stripTags(node.name) : ''
  if (!name) return null
  // A ProductGroup lists its variants; the cheapest offer is the "from" price.
  const variants = asArray(node.hasVariant as Record<string, unknown>[])
  const offers = [
    ...asArray(node.offers as Record<string, unknown> | Record<string, unknown>[]),
    ...variants.flatMap((variant) => asArray(variant?.offers as Record<string, unknown> | Record<string, unknown>[])),
  ].flatMap((offer) => (offer && (offer as Record<string, unknown>)['@type'] === 'AggregateOffer' ? [offer, ...asArray((offer as Record<string, unknown>).offers as Record<string, unknown>[])] : [offer]))
    .filter((offer): offer is Record<string, unknown> => Boolean(offer) && typeof offer === 'object')

  let price: number | null = null
  let inStock: boolean | null = null
  for (const offer of offers) {
    const currency = offer.priceCurrency ?? (offer.priceSpecification as Record<string, unknown> | undefined)?.priceCurrency
    const value = toToman(toNumber(offer.price ?? offer.lowPrice ?? (offer.priceSpecification as Record<string, unknown> | undefined)?.price), currency, pageText)
    if (value != null && value > 0 && (price == null || value < price)) price = value
    const availability = typeof offer.availability === 'string' ? offer.availability : ''
    if (availability) {
      const available = /InStock|LimitedAvailability|PreOrder|OnlineOnly|InStoreOnly/i.test(availability)
      inStock = inStock === true ? true : available
    }
  }
  const description = typeof node.description === 'string' ? stripTags(node.description).slice(0, 4000) || null : null
  return {
    url: typeof node.url === 'string' && node.url.startsWith('http') && sameSite(node.url, new URL(pageUrl)) ? node.url : pageUrl,
    name: name.slice(0, 240),
    description,
    sku: typeof node.sku === 'string' ? node.sku.trim().slice(0, 80) || null : typeof node.sku === 'number' ? String(node.sku) : null,
    price,
    comparePrice: null,
    inStock,
    images: imageUrls(node.image, pageUrl),
  }
}

function meta(html: string, property: string): string | null {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${property.replace(/[:.]/g, '\\$&')}["'][^>]*>`, 'i')
  const tag = html.match(re)?.[0]
  const content = tag?.match(/content=["']([^"']*)["']/i)?.[1]
  return content ? decodeEntities(content).trim() : null
}

/** The product a page describes, from JSON-LD first and OpenGraph second. */
export function extractSiteProduct(html: string, pageUrl: string): SiteProduct | null {
  // What the customer sees, for telling Toman from Rial.
  const pageText = stripTags(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' '))
  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const nodes = productNodes(JSON.parse(match[1].trim()))
      for (const node of nodes) {
        const product = fromJsonLd(node, pageUrl, pageText)
        if (product) return product
      }
    } catch {
      /* broken JSON-LD on this page: try the next block */
    }
  }
  const ogType = meta(html, 'og:type')
  const ogPrice = meta(html, 'product:price:amount') ?? meta(html, 'og:price:amount')
  if (!(ogType && /product/i.test(ogType)) && !ogPrice) return null
  const name = meta(html, 'og:title')
  if (!name) return null
  const availability = meta(html, 'product:availability') ?? meta(html, 'og:availability')
  const image = meta(html, 'og:image')
  return {
    url: pageUrl,
    name: stripTags(name).slice(0, 240),
    description: meta(html, 'og:description')?.slice(0, 4000) ?? null,
    sku: null,
    price: toToman(toNumber(ogPrice), meta(html, 'product:price:currency') ?? meta(html, 'og:price:currency'), pageText),
    comparePrice: null,
    inStock: availability ? /in ?stock|instock|available/i.test(availability) && !/out/i.test(availability) : null,
    images: image ? imageUrls(image, pageUrl) : [],
  }
}

function externalKey(url: string): string {
  const clean = new URL(url)
  clean.hash = ''
  clean.search = ''
  return `site:${crypto.createHash('sha1').update(clean.toString().replace(/\/+$/, '')).digest('hex').slice(0, 24)}`
}

function toPayload(product: SiteProduct): StoreProductPayload {
  return {
    id: externalKey(product.url),
    name: product.name,
    sku: product.sku ?? undefined,
    description: product.description ?? undefined,
    price: product.price != null ? String(product.price) : undefined,
    regular_price: product.comparePrice != null ? String(product.comparePrice) : undefined,
    in_stock: product.inStock ?? undefined,
    manage_stock: false,
    status: 'publish',
    permalink: product.url,
    images: product.images.map((src) => ({ src })),
  }
}

export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let index = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const current = index++
      out[current] = await fn(items[current])
    }
  }))
  return out
}

/** Read the whole site once and bring Products in line with it. */
export async function syncSiteCatalog(integration: { id: string; workspaceId: string; storeUrl: string }): Promise<SiteCatalogResult> {
  const input: StoreIntegrationInput = { ...integration, credentials: { consumerKey: '', consumerSecret: '' } }
  const errors: string[] = []
  let urls: string[] = []
  try {
    urls = await discoverProductUrls(integration.storeUrl)
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error))
  }

  // Pages that did not answer this time: their products are kept as they are.
  const unreachable = new Set<string>()
  const products = (await mapLimit(urls, CONCURRENCY, async (url) => {
    const page = await fetchText(url)
    if (!page) {
      unreachable.add(externalKey(url))
      return null
    }
    return extractSiteProduct(page.text, page.url)
  })).filter((product): product is SiteProduct => Boolean(product))

  // One product per canonical page.
  const unique = new Map<string, SiteProduct>()
  for (const product of products) unique.set(externalKey(product.url), product)

  const agentIds = await storeAgentIds(integration.workspaceId)
  let saved = 0
  for (const product of unique.values()) {
    try {
      await upsertStoreProduct(input, toPayload(product), { agentIds, adoptLegacy: false })
      saved++
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      errors.push(`${product.url}: ${message}`)
      // The plan's product limit stops the rest of a first read.
      if (message.startsWith('PRODUCT_LIMIT')) break
    }
  }

  // Products that were on the site last time and are gone now stay in the
  // catalog but stop being offered. Only when this read found something, so a
  // site that is down for a day never empties the catalog.
  let hidden = 0
  if (unique.size > 0) {
    const result = await prisma.product.updateMany({
      where: {
        workspaceId: integration.workspaceId,
        sourceIntegrationId: integration.id,
        externalId: { notIn: [...unique.keys(), ...unreachable] },
        active: true,
      },
      data: { active: false },
    })
    hidden = result.count
  }

  // Some unreadable pages do not fail a read that found products.
  const outcome = unique.size > 0 ? 'ok' : 'error'
  const message = unique.size === 0
    ? (urls.length ? 'NO_PRODUCT_DATA' : 'NO_PRODUCT_PAGES')
    : errors.length ? errors.slice(0, 5).join('\n').slice(0, 1000) : null
  await writeStoreSyncLog({
    integrationId: integration.id,
    workspaceId: integration.workspaceId,
    direction: 'poll',
    entity: 'products',
    outcome,
    count: saved,
    message,
  })
  await markStoreSync(integration.id, outcome === 'ok' ? 'ok' : 'error', outcome === 'ok' ? null : message)
  return { pages: urls.length, found: unique.size, saved, hidden, errors }
}

/** WordPress sites go to the plugin instead (O-10): it is exact and live. */
export async function detectWordPress(storeUrl: string): Promise<boolean> {
  const origin = new URL(storeUrl).origin
  const home = await fetchText(origin)
  if (!home) return false
  return /wp-content\/|wp-includes\/|<link[^>]+rel=["']https:\/\/api\.w\.org\/["']|name=["']generator["'][^>]+WordPress/i.test(home.text)
}

/**
 * Create (or re-point) the workspace's CUSTOM_URL store and read it once now.
 * Used by Products («خواندن محصولات») and by onboarding (O-7).
 */
export async function connectSiteCatalog(workspaceId: string, storeUrl: string): Promise<SiteCatalogResult> {
  const existing = await prisma.storeIntegration.findFirst({ where: { workspaceId, type: 'CUSTOM_URL' }, select: { id: true } })
  const row = existing
    ? await prisma.storeIntegration.update({
        where: { id: existing.id },
        data: { storeUrl, active: true, pollIntervalMinutes: SITE_CATALOG_INTERVAL_MINUTES, lastSyncAt: null, lastSyncStatus: null, lastSyncError: null },
        select: { id: true, workspaceId: true, storeUrl: true },
      })
    : await prisma.storeIntegration.create({
        data: { workspaceId, type: 'CUSTOM_URL', storeUrl, credentials: {}, pollIntervalMinutes: SITE_CATALOG_INTERVAL_MINUTES, connectedAt: new Date() },
        select: { id: true, workspaceId: true, storeUrl: true },
      })
  const result = await syncSiteCatalog(row)
  // A site with no product data is not re-read every day for nothing.
  if (result.found === 0) await prisma.storeIntegration.update({ where: { id: row.id }, data: { active: false } }).catch(() => null)
  return result
}
