import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { assertSafeHttpUrl } from '@/lib/security/safe-http'
import { detectWordPress } from '@/lib/integrations/site-catalog'
import { readInstagramForAgent, readSiteForAgent, readState } from '@/lib/onboarding/site-reader'

/**
 * O-7/O-8/O-9: start reading the business's site or Instagram for the new
 * agent, and report each row's progress to the setup screen.
 */
export const dynamic = 'force-dynamic'

const bodySchema = z.union([
  z.object({ source: z.literal('site'), url: z.string().trim().min(4).max(500) }),
  z.object({ source: z.literal('instagram') }),
])

function normalizeUrl(raw: string): string {
  const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  url.hash = ''
  url.search = ''
  return url.toString().replace(/\/+$/, '')
}

export async function GET(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const source = new URL(req.url).searchParams.get('source') === 'instagram' ? 'instagram' : 'site'
  return NextResponse.json({ state: await readState(user.workspaceId, source) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  if (!(await rateLimit(`onboarding-read:${user.workspaceId}`, 5, 600))) return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  const agent = await prisma.agent.findFirst({ where: { workspaceId: user.workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!agent) return NextResponse.json({ error: 'NO_AGENT' }, { status: 409 })

  if (parsed.data.source === 'instagram') {
    void readInstagramForAgent({ workspaceId: user.workspaceId }).catch(() => null)
    return NextResponse.json({ started: true })
  }

  let url: string
  try {
    url = normalizeUrl(parsed.data.url)
    await assertSafeHttpUrl(url)
  } catch {
    return NextResponse.json({ error: 'INVALID_URL' }, { status: 400 })
  }
  // O-10: a WordPress shop is offered the plugin; prices from it are exact and live.
  // The pages are still read for the agent's knowledge; products wait for the plugin.
  const wordpress = await detectWordPress(url).catch(() => false)
  void readSiteForAgent({ workspaceId: user.workspaceId, agentId: agent.id, url, products: !wordpress }).catch((error) => console.error('[onboarding] site read failed:', error))
  if (wordpress) return NextResponse.json({ wordpress: true, url, started: true })
  return NextResponse.json({ started: true, url })
}
