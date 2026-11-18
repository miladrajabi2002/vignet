import { prisma } from '@/lib/prisma'
import { ADMIN_OWNER_PHONE } from '@/lib/admin/owner'
import { normalizeWidgetSettings } from '@/lib/widget/config'

/**
 * The agent behind «از ویجنت بپرس» on the homepage: the same agent that
 * answers Vigent's own Instagram, so the site and the DMs give one answer.
 * VIGENT_SITE_AGENT_ID pins it; otherwise it is the platform owner's agent
 * (the one live on Instagram first).
 */
let cached: { id: string | null; at: number } | null = null
const TTL_MS = 5 * 60_000

export async function resolveSiteAgentId(): Promise<string | null> {
  if (cached && Date.now() - cached.at < TTL_MS) return cached.id
  const pinned = process.env.VIGENT_SITE_AGENT_ID?.trim()
  let id: string | null = null
  try {
    if (pinned) {
      const agent = await prisma.agent.findFirst({ where: { id: pinned, active: true }, select: { id: true } })
      id = agent?.id ?? null
    } else if (ADMIN_OWNER_PHONE) {
      const owner = await prisma.user.findFirst({ where: { phone: ADMIN_OWNER_PHONE }, select: { workspaceId: true } })
      if (owner) {
        const agents = await prisma.agent.findMany({
          where: { workspaceId: owner.workspaceId, active: true },
          orderBy: { createdAt: 'asc' },
          select: { id: true, channels: { where: { type: 'INSTAGRAM', active: true }, select: { id: true }, take: 1 } },
        })
        id = (agents.find((agent) => agent.channels.length) ?? agents[0])?.id ?? null
      }
    }
  } catch {
    id = null
  }
  cached = { id, at: Date.now() }
  return id
}

/**
 * G-6: the homepage mic follows the site agent's «پیام صوتی» switch in its
 * web-widget settings (on when the agent has no widget channel yet).
 */
export async function siteVoiceEnabled(agentId: string): Promise<boolean> {
  const channel = await prisma.agentChannel.findFirst({
    where: { agentId, type: 'WEB_WIDGET' },
    select: { config: true },
  }).catch(() => null)
  return channel ? normalizeWidgetSettings(channel.config).voiceInput : true
}
