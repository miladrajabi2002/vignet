/**
 * NAME JUDGE: is a short customer reply the customer's own name?
 *
 * «منتظرم», «سفارشم نرسیده», «تهران» and «نازنین کریمی» have the same shape,
 * and no word list tells them apart. A short text that would otherwise
 * become a CRM name (an answer to «اسم‌تون؟», or the words next to a number,
 * as in «شمارم ۰۹۱۲…» vs «علی رضایی ۰۹۱۲…») is checked here with one small
 * model call first. The answer is anchored by parseAiIdentity: it must be a
 * run of whole words from the text, so the model can only keep or drop words,
 * never invent a name.
 */
import { parseAiIdentity } from '@/lib/ai/ai-identity-extractor'
import { auxCompletion } from '@/lib/ai/llm/aux'

export const NAME_JUDGE_PROMPT = [
  'An assistant asked a customer for their name so a colleague can follow up. You see only the customer\'s reply.',
  'Reply with STRICT JSON only: {"name": <string|null>}',
  '- "name": the customer\'s own given and/or family name, copied exactly as written in the reply (any language or script). For «علی هستم» or "I\'m Sara" return only the name words.',
  '- null when the reply is anything else: a complaint, request, question, time or date, place, product, greeting, thanks, or an ordinary word.',
  '- Never invent, translate or complete a name. JSON only.',
].join('\n')

const VERDICT_TTL_MS = 2 * 60_000
const verdicts = new Map<string, { name: string | null; at: number }>()

/** The judge's answer as a name, null for "not a name", undefined when unreadable. */
export function readNameVerdict(raw: string, candidate: string): string | null | undefined {
  const parsed = parseAiIdentity(raw, candidate)
  return parsed ? parsed.name : undefined
}

/**
 * The name in `candidate`, null when it holds none, undefined when no verdict
 * could be had (no key or budget, a timeout): each caller decides what an
 * outage means for it. A verdict is kept for two minutes per conversation, so
 * a message that passes through two layers costs one call.
 */
export async function judgeCustomerName(params: {
  workspaceId: string
  agentId: string | null
  conversationId: string | null
  candidate: string
}): Promise<string | null | undefined> {
  const candidate = params.candidate.trim()
  if (!candidate) return null
  const key = `${params.conversationId ?? params.workspaceId}\u0000${candidate}`
  const now = Date.now()
  const cached = verdicts.get(key)
  if (cached && now - cached.at < VERDICT_TTL_MS) return cached.name
  try {
    const result = await auxCompletion({
      purpose: 'identity',
      workspaceId: params.workspaceId,
      agentId: params.agentId,
      conversationId: params.conversationId,
      messages: [{ role: 'system', content: NAME_JUDGE_PROMPT }, { role: 'user', content: candidate }],
      maxTokens: 40,
      timeoutMs: 6_000,
      retries: 0,
    })
    const name = readNameVerdict(result.content, candidate)
    if (name === undefined) return undefined
    for (const [stale, verdict] of verdicts) if (now - verdict.at >= VERDICT_TTL_MS) verdicts.delete(stale)
    verdicts.set(key, { name, at: now })
    return name
  } catch {
    return undefined
  }
}
