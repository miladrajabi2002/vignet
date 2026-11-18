import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { verifyWooWebhookSignature } from '@/lib/integrations/woocommerce'
import { hostnameOf, normalizeWidgetSettings } from '@/lib/widget/config'
import { invalidateWidgetConfig } from '@/lib/widget/cache'
import { getClientIp } from '@/lib/security/request-ip'

/**
 * P-1: the WordPress plugin's «نمایش ویجت روی سایت» switch. The plugin posts
 * { site_url, enable } signed with its webhook secret; turning it on makes
 * sure the agent's web widget is switched on and locked to this store's
 * domain, and returns what the plugin prints in the footer.
 */
export const dynamic = 'force-dynamic'

const bodySchema = z.object({ site_url: z.string().url().max(500), enable: z.boolean() })

export async function POST(req: Request) {
  if (!(await rateLimit(`woo-widget:${getClientIp(req.headers)}`, 20, 600, { failClosed: true }))) {
    return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  }
  const raw = await req.text()
  const parsed = bodySchema.safeParse((() => { try { return JSON.parse(raw) } catch { return null } })())
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  const siteUrl = parsed.data.site_url.replace(/\/+$/, '')
  const integration = await prisma.storeIntegration.findFirst({
    where: { type: 'WOOCOMMERCE', active: true, storeUrl: { in: [siteUrl, `${siteUrl}/`] } },
    select: { workspaceId: true, webhookSecret: true },
  })
  const signature = req.headers.get('x-wc-webhook-signature') ?? ''
  if (!integration?.webhookSecret || !verifyWooWebhookSignature(raw, signature, integration.webhookSecret)) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }

  const agent = await prisma.agent.findFirst({
    where: { workspaceId: integration.workspaceId, active: true },
    orderBy: { createdAt: 'asc' },
    select: { id: true, channels: { where: { type: 'WEB_WIDGET' }, select: { id: true, config: true }, take: 1 } },
  })
  if (!agent) return NextResponse.json({ error: 'NO_AGENT' }, { status: 409 })

  if (parsed.data.enable) {
    const host = hostnameOf(siteUrl)
    const existing = agent.channels[0]
    const current = existing?.config && typeof existing.config === 'object' && !Array.isArray(existing.config) ? existing.config as Record<string, unknown> : {}
    const settings = normalizeWidgetSettings(current)
    const allowedDomains = host && !settings.allowedDomains.includes(host) ? [...settings.allowedDomains, host] : settings.allowedDomains
    const config = { ...current, allowedDomains }
    if (existing) await prisma.agentChannel.update({ where: { id: existing.id }, data: { active: true, config } })
    else await prisma.agentChannel.create({ data: { agentId: agent.id, type: 'WEB_WIDGET', active: true, config } })
    await invalidateWidgetConfig(agent.id).catch(() => {})
  }

  const appBaseUrl = (process.env.NEXT_PUBLIC_APP_URL ?? 'https://vigent.ir').replace(/\/+$/, '')
  return NextResponse.json({ agent_id: agent.id, script_url: `${appBaseUrl}/widget/lite.js`, enabled: parsed.data.enable })
}
