import { prisma } from '@/lib/prisma'
import { getEffectivePlanDefs } from '@/lib/billing/plans'
import { processIngestion } from '@/lib/knowledge/ingest'
import { resolveSiteAgentId } from '@/lib/marketing/site-agent'
import { buildVigentKnowledgeSections, packHash, packText, searchVigentKnowledge, type PackSection } from '@/lib/vigento/knowledge-pack'

export const VIGENT_PACK_NAME = 'دانش ویجنت (خودکار)'

let cached: { at: number; sections: PackSection[] } | null = null

/** The pack with today's plan prices; rebuilt at most every 10 minutes. */
export async function vigentKnowledgeSections(): Promise<PackSection[]> {
  if (cached && Date.now() - cached.at < 10 * 60_000) return cached.sections
  const plans = await getEffectivePlanDefs().then((defs) => Object.values(defs)).catch(() => [])
  const sections = buildVigentKnowledgeSections(plans)
  cached = { at: Date.now(), sections }
  return sections
}

/** G-3: panel Vigento's «راهنمای ویجنت» tool. */
export async function searchVigentHelp(query: string) {
  const hits = searchVigentKnowledge(await vigentKnowledgeSections(), query, 3)
  return hits.length
    ? { source: 'VIGENT_PRODUCT_GUIDE', sections: hits.map((hit) => ({ title: hit.title, text: hit.text })) }
    : { source: 'VIGENT_PRODUCT_GUIDE', sections: [], note: 'NO_MATCH' }
}

/**
 * G-1: keep the site agent's «دانش ویجنت» knowledge base equal to the pack.
 * Runs on worker start (every release restarts the worker); re-embeds only
 * when the pack text changed.
 */
export async function syncVigentKnowledgePack(): Promise<{ status: 'unchanged' | 'updated' | 'no-agent' }> {
  const agentId = await resolveSiteAgentId()
  if (!agentId) return { status: 'no-agent' }
  const agent = await prisma.agent.findUnique({ where: { id: agentId }, select: { workspaceId: true } })
  if (!agent) return { status: 'no-agent' }
  const sections = await vigentKnowledgeSections()
  const text = packText(sections)
  const hash = packHash(sections)
  const existing = await prisma.knowledgeBase.findFirst({
    where: { agentId, name: VIGENT_PACK_NAME, type: 'TEXT' },
    select: { id: true, sourceText: true, status: true },
  })
  if (existing && existing.sourceText === text && existing.status === 'READY') return { status: 'unchanged' }
  const kb = existing
    ? await prisma.knowledgeBase.update({ where: { id: existing.id }, data: { sourceText: text }, select: { id: true } })
    : await prisma.knowledgeBase.create({
        data: { agentId, workspaceId: agent.workspaceId, name: VIGENT_PACK_NAME, type: 'TEXT', sourceText: text },
        select: { id: true },
      })
  await processIngestion({ kbId: kb.id })
  console.log(`[knowledge-pack] site agent pack updated (${sections.length} sections, ${hash.slice(0, 8)})`)
  return { status: 'updated' }
}
