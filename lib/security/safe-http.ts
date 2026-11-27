import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import net from 'node:net'
import {
  type IranRelayTrigger,
  canRelayAfterFailure,
  isRelayableNetworkError,
  markRelayHost,
  relayHttpRequest,
  shouldRelayFirst,
} from '@/lib/security/iran-relay'

/**
 * Default browser-like User-Agent for every safeHttpGet/safeHttpPost request.
 *
 * Meta/Instagram CDN hosts (lookaside.fbsbx.com and friends) answer UA-less
 * requests with a 302 to an HTML «unsupported browser» page instead of the
 * actual bytes. That silently broke two flows: voice-note STT downloads
 * (the transcript came back empty and the turn degraded to a media handoff)
 * and the dashboard media proxy (customer photos rendered as broken images).
 * Callers can still override the header per-request via options.headers.
 */
const DEFAULT_USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'

const DEFAULT_TIMEOUT_MS = 15_000
const DEFAULT_MAX_BYTES = 2 * 1024 * 1024
const DEFAULT_MAX_REDIRECTS = 3

export class UnsafeHttpTargetError extends Error {
  constructor(message = 'UNSAFE_HTTP_TARGET') {
    super(message)
    this.name = 'UnsafeHttpTargetError'
  }
}

export interface SafeHttpResponse {
  status: number
  headers: http.IncomingHttpHeaders
  body: Buffer
  url: string
}

export interface SafeHttpOptions {
  headers?: Record<string, string>
  timeoutMs?: number
  maxBytes?: number
  maxRedirects?: number
  allowedContentTypes?: string[]
  /**
   * HTTP statuses that mean "not for foreign visitors" on this request (a
   * shop firewall answering 403/451 to our IP). The request is tried once
   * more through the Iran relay; its answer is used only when it is 2xx.
   */
  relayOnStatus?: number[]
  /**
   * Keep the first `maxBytes` of a longer body instead of failing. For pages
   * read as text (a shop's 3 MB home page still has its <head> up front).
   */
  truncate?: boolean
}

function isBlockedIpv4(address: string): boolean {
  const parts = address.split('.').map(Number)
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part))) return true
  const [a, b] = parts
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 168) ||
    (a === 198 && (b === 18 || b === 19)) ||
    a >= 224
  )
}

function isBlockedIp(address: string): boolean {
  const normalized = address.toLowerCase().split('%')[0]
  if (net.isIPv4(normalized)) return isBlockedIpv4(normalized)
  if (!net.isIPv6(normalized)) return true
  if (normalized === '::' || normalized === '::1') return true
  if (normalized.startsWith('fc') || normalized.startsWith('fd') || normalized.startsWith('fe8') || normalized.startsWith('fe9') || normalized.startsWith('fea') || normalized.startsWith('feb')) return true
  if (normalized.startsWith('ff')) return true
  if (normalized.startsWith('::ffff:')) {
    const tail = normalized.slice('::ffff:'.length)
    if (net.isIPv4(tail)) return isBlockedIpv4(tail)
    const groups = tail.split(':')
    if (groups.length === 2) {
      const high = Number.parseInt(groups[0], 16)
      const low = Number.parseInt(groups[1], 16)
      if (Number.isFinite(high) && Number.isFinite(low)) {
        return isBlockedIpv4(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`)
      }
    }
    return true
  }
  return false
}

function parseHttpUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    throw new UnsafeHttpTargetError('INVALID_URL')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeHttpTargetError('INVALID_PROTOCOL')
  }
  if (url.username || url.password) throw new UnsafeHttpTargetError('URL_CREDENTIALS_FORBIDDEN')
  if (!url.hostname) throw new UnsafeHttpTargetError('INVALID_HOST')
  return url
}

function hostnameWithoutBrackets(hostname: string): string {
  return hostname.startsWith('[') && hostname.endsWith(']') ? hostname.slice(1, -1) : hostname
}

/** True when the caller supplied its own User-Agent header. */
function hasOwnUserAgent(headers?: Record<string, string>): boolean {
  if (!headers) return false
  const lookup = (key: string) => Object.keys(headers).find((name) => name.toLowerCase() === key)
  return Boolean(lookup('user-agent'))
}

/**
 * getaddrinfo has no timeout of its own: a domain whose nameservers are
 * broken held each lookup ~20 s. Give up earlier with the code getaddrinfo
 * itself uses for "try again", so the relay fallback still applies.
 */
const DNS_TIMEOUT_MS = 8_000

async function lookupWithTimeout(hostname: string) {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(Object.assign(new Error(`getaddrinfo EAI_AGAIN ${hostname} (timeout)`), { code: 'EAI_AGAIN' })),
      DNS_TIMEOUT_MS,
    )
  })
  try {
    return await Promise.race([dns.lookup(hostname, { all: true, verbatim: true }), timeout])
  } finally {
    clearTimeout(timer)
  }
}

async function resolvePublicAddress(hostname: string): Promise<{ address: string; family: 4 | 6 }> {
  const records = await lookupWithTimeout(hostname)
  if (!records.length || records.some((record) => isBlockedIp(record.address))) {
    if (process.env.NODE_ENV !== 'production' && process.env.ALLOW_PRIVATE_HTTP_TARGETS === '1' && records[0]) {
      return { address: records[0].address, family: records[0].family as 4 | 6 }
    }
    throw new UnsafeHttpTargetError()
  }
  const record = records[0]
  return { address: record.address, family: record.family as 4 | 6 }
}

/** Validate a tenant-controlled URL without issuing a request. */
export async function assertSafeHttpUrl(raw: string): Promise<URL> {
  const url = parseHttpUrl(raw)
  await resolvePublicAddress(hostnameWithoutBrackets(url.hostname))
  return url
}

/**
 * GET a tenant-controlled URL while pinning the already-validated DNS result.
 * Redirect destinations are independently resolved and validated, preventing
 * redirects and DNS rebinding from reaching loopback/private/link-local hosts.
 */
export async function safeHttpGet(raw: string, options: SafeHttpOptions = {}): Promise<SafeHttpResponse> {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  return request(raw, options, 0, maxRedirects, 'GET')
}

/**
 * POST a small body to a tenant-controlled URL with the same DNS pinning and
 * redirect validation as safeHttpGet. Pairing callers should normally set
 * maxRedirects to 0 so a one-time proof is never forwarded to another host.
 */
export async function safeHttpPost(
  raw: string,
  body: string | Buffer,
  options: SafeHttpOptions = {},
): Promise<SafeHttpResponse> {
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS
  return request(raw, options, 0, maxRedirects, 'POST', Buffer.from(body))
}

async function request(
  raw: string,
  options: SafeHttpOptions,
  redirectCount: number,
  maxRedirects: number,
  method: 'GET' | 'POST',
  requestBody?: Buffer,
): Promise<SafeHttpResponse> {
  const url = parseHttpUrl(raw)
  const response = await hop(url, options, method, requestBody)

  if ([301, 302, 303, 307, 308].includes(response.status)) {
    const location = response.headers.location
    if (!location || redirectCount >= maxRedirects) throw new Error('HTTP_REDIRECT_LIMIT')
    const redirectedMethod = response.status === 303 ? 'GET' : method
    return request(
      new URL(location, url).toString(),
      options,
      redirectCount + 1,
      maxRedirects,
      redirectedMethod,
      redirectedMethod === 'POST' ? requestBody : undefined,
    )
  }

  const contentType = String(response.headers['content-type'] ?? '').toLowerCase()
  if (
    options.allowedContentTypes?.length &&
    !options.allowedContentTypes.some((allowed) => contentType.startsWith(allowed.toLowerCase()))
  ) {
    throw new Error('HTTP_CONTENT_TYPE_NOT_ALLOWED')
  }
  return response
}

function requestHeaders(options: SafeHttpOptions, requestBody?: Buffer): Record<string, string> {
  return {
    Accept: '*/*',
    ...(hasOwnUserAgent(options.headers) ? {} : { 'User-Agent': DEFAULT_USER_AGENT }),
    ...(requestBody ? { 'Content-Length': String(requestBody.length) } : {}),
    ...options.headers,
  }
}

/**
 * One request without redirect handling: direct, or through the Iran relay
 * when the host is known to be reachable only from inside Iran (see
 * lib/security/iran-relay.ts). A connection-level failure on the direct path
 * is retried through the relay when one is configured.
 */
async function hop(
  url: URL,
  options: SafeHttpOptions,
  method: 'GET' | 'POST',
  requestBody?: Buffer,
): Promise<SafeHttpResponse> {
  const hostname = hostnameWithoutBrackets(url.hostname)
  throwIfDeadHost(hostname)
  if (shouldRelayFirst(hostname)) {
    // Our resolver may not see Iran-only DNS during a cutoff; when it does,
    // still refuse private targets before asking the relay.
    await resolvePublicAddress(hostname).catch((error) => {
      if (error instanceof UnsafeHttpTargetError) throw error
    })
    return relayHop(url, options, method, requestBody, 'routed')
  }
  try {
    const direct = await directHop(url, options, method, requestBody)
    if (options.relayOnStatus?.includes(direct.status) && canRelayAfterFailure()) {
      const relayed = await relayHop(url, options, method, requestBody, 'fallback').catch(() => null)
      if (relayed && relayed.status >= 200 && relayed.status < 300) {
        markRelayHost(hostname)
        console.warn(`[safe-http] ${hostname} answered ${direct.status} directly — served via Iran relay`)
        return relayed
      }
    }
    return direct
  } catch (error) {
    if (error instanceof UnsafeHttpTargetError || !isRelayableNetworkError(error)) throw error
    if (!canRelayAfterFailure()) {
      rememberDeadHost(hostname, error)
      throw error
    }
    try {
      const relayed = await relayHop(url, options, method, requestBody, 'fallback')
      markRelayHost(hostname)
      console.warn(`[safe-http] ${hostname} unreachable directly (${(error as Error).message}) — served via Iran relay`)
      return relayed
    } catch (relayError) {
      console.warn(`[safe-http] Iran relay also failed for ${hostname}: ${(relayError as Error).message}`)
      rememberDeadHost(hostname, error)
      throw error
    }
  }
}

/**
 * Hosts whose name did not resolve, here or through the relay. A shop whose
 * own nameservers are broken (nikitchkala.com, Nov 2026: SERVFAIL everywhere)
 * otherwise costs ~20 s of DNS timeout plus ~20 s of relay timeout on every
 * product photo. Only DNS failures count: a slow or overloaded site is never
 * written off.
 */
const DEAD_HOST_MS = 10 * 60 * 1000
const deadHosts = new Map<string, { until: number; code: string; message: string }>()

function rememberDeadHost(hostname: string, error: unknown): void {
  const code = (error as { code?: string })?.code ?? ''
  if (code !== 'ENOTFOUND' && code !== 'EAI_AGAIN') return
  deadHosts.set(hostname.toLowerCase(), { until: Date.now() + DEAD_HOST_MS, code, message: (error as Error).message })
}

function throwIfDeadHost(hostname: string): void {
  const dead = deadHosts.get(hostname.toLowerCase())
  if (!dead) return
  if (dead.until < Date.now()) {
    deadHosts.delete(hostname.toLowerCase())
    return
  }
  throw Object.assign(new Error(dead.message), { code: dead.code })
}

async function relayHop(
  url: URL,
  options: SafeHttpOptions,
  method: 'GET' | 'POST',
  requestBody: Buffer | undefined,
  trigger: IranRelayTrigger,
): Promise<SafeHttpResponse> {
  const headers = requestHeaders(options, requestBody)
  delete headers['Content-Length']
  return relayHttpRequest({
    url: url.toString(),
    method,
    headers,
    body: requestBody,
    timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    maxBytes: options.maxBytes ?? DEFAULT_MAX_BYTES,
    trigger,
  })
}

async function directHop(
  url: URL,
  options: SafeHttpOptions,
  method: 'GET' | 'POST',
  requestBody?: Buffer,
): Promise<SafeHttpResponse> {
  const originalHostname = hostnameWithoutBrackets(url.hostname)
  const target = await resolvePublicAddress(originalHostname)
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES
  const transport = url.protocol === 'https:' ? https : http

  return new Promise<SafeHttpResponse>((resolve, reject) => {
    const req = transport.request(
      {
        protocol: url.protocol,
        hostname: target.address,
        family: target.family,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        servername: net.isIP(originalHostname) ? undefined : originalHostname,
        headers: {
          Host: url.host,
          ...requestHeaders(options, requestBody),
        },
      },
      (res) => {
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (chunk: Buffer) => {
          size += chunk.length
          if (size > maxBytes) {
            if (options.truncate) {
              const kept = chunk.length - (size - maxBytes)
              if (kept > 0) chunks.push(Buffer.from(chunk.subarray(0, kept)))
              res.removeAllListeners('data')
              res.removeAllListeners('end')
              resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks), url: url.toString() })
              req.destroy()
              return
            }
            req.destroy(new Error('HTTP_RESPONSE_TOO_LARGE'))
            return
          }
          chunks.push(Buffer.from(chunk))
        })
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks),
            url: url.toString(),
          })
        })
      },
    )
    req.setTimeout(timeoutMs, () => req.destroy(new Error('HTTP_REQUEST_TIMEOUT')))
    req.on('error', reject)
    req.end(requestBody)
  })
}
