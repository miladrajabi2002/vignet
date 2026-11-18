/**
 * C-5 «چرا این جواب را داد؟»: the products and knowledge passages the agent
 * had in front of it for a reply. Only ids are stored on the message; the
 * conversation page resolves names when the owner opens the list.
 */
export type TurnSources = { products: string[]; chunks: string[] }

const MAX_EACH = 6

export function turnSources(chunks: ReadonlyArray<{ metadata: unknown }>): TurnSources | null {
  const products = new Set<string>()
  const passages = new Set<string>()
  for (const chunk of chunks) {
    const meta = chunk.metadata && typeof chunk.metadata === 'object' ? chunk.metadata as Record<string, unknown> : null
    const productId = meta && typeof meta.productId === 'string' ? meta.productId : null
    if (productId) {
      if (products.size < MAX_EACH) products.add(productId)
      continue
    }
    const id = (chunk as { id?: unknown }).id
    if (typeof id === 'string' && passages.size < MAX_EACH) passages.add(id)
  }
  if (!products.size && !passages.size) return null
  return { products: [...products], chunks: [...passages] }
}

export function readTurnSources(metadata: unknown): TurnSources | null {
  const raw = metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>).vigentoSources : null
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const ids = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string').slice(0, MAX_EACH) : [])
  const sources = { products: ids(row.products), chunks: ids(row.chunks) }
  return sources.products.length || sources.chunks.length ? sources : null
}
