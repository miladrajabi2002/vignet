/**
 * Invisible formatting characters that ride along when a link is copied out of
 * messengers or Persian text editors: soft hyphen, zero-width space/joiners,
 * LRM/RLM, bidi embeddings and isolates, word joiner, and BOM. `.trim()` keeps
 * them, and a single one turns a working page into a 404.
 */
const INVISIBLE_RE = /\p{Cf}/gu

// The same characters once percent-encoded (e.g. by `new URL()` or the
// browser), which is how they end up stored in older records.
const ENCODED_INVISIBLE_RE =
  /%C2%AD|%E2%80%8[B-F]|%E2%80%A[A-E]|%E2%81%A[0-46-9]|%EF%BB%BF/gi

/** Trim a user-supplied URL and drop invisible characters, raw or percent-encoded. */
export function cleanSourceUrl(url: string): string {
  return url.replace(INVISIBLE_RE, '').replace(ENCODED_INVISIBLE_RE, '').trim()
}
