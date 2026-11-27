import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { assertSafeHttpUrl, UnsafeHttpTargetError } from '@/lib/security/safe-http'
import { normalizeSiteUrl } from '@/lib/onboarding/platforms'
import { readInstagramForAgent, readSiteForAgent, readState } from '@/lib/onboarding/site-reader'
import { normalizeBusinessProfile, readBusinessProfile, SITE_PLATFORMS } from '@/lib/verticals/profile'

/**
 * O-7/O-8/O-9: start reading the business's site or Instagram for the new
 * agent, and report each row's progress to the setup screen. A WordPress
 * shop is found by the reader itself (O-10) and offered the plugin there.
 */
export const dynamic = 'force-dynamic'

const bodySchema = z.union([
  z.object({ source: z.literal('site'), url: z.string().trim().min(4).max(500), platform: z.enum(SITE_PLATFORMS).optional() }),
  z.object({ source: z.literal('instagram') }),
])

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
  if (!(await rateLimit(`onboarding-read:${user.workspaceId}`, 8, 600))) return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })
  const agent = await prisma.agent.findFirst({ where: { workspaceId: user.workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (!agent) return NextResponse.json({ error: 'NO_AGENT' }, { status: 409 })

  if (parsed.data.source === 'instagram') {
    void readInstagramForAgent({ workspaceId: user.workspaceId }).catch(() => null)
    return NextResponse.json({ started: true })
  }

  let url: string
  try {
    url = normalizeSiteUrl(parsed.data.url)
  } catch {
    return NextResponse.json({ error: 'INVALID_URL' }, { status: 400 })
  }
  try {
    await assertSafeHttpUrl(url)
  } catch (error) {
    // A private address is refused; a name that does not resolve is reported as such.
    return NextResponse.json({ error: error instanceof UnsafeHttpTargetError ? 'INVALID_URL' : 'SITE_NOT_FOUND' }, { status: 400 })
  }
  const running = await readState(user.workspaceId, 'site')
  if (running && !running.finishedAt && running.url === url) return NextResponse.json({ started: true, url })

  // The address and the owner's platform answer are kept with the profile.
  const workspace = await prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { businessType: true, businessProfile: true } })
  const profile = readBusinessProfile(workspace?.businessProfile, workspace?.businessType)

  // One change of address, so a workspace cannot read (and import from) site
  // after site. Before that change, fixing a typo after a failed read is not
  // counted; when the last read is gone from Redis it is. Once the change is
  // spent, any other host is refused (a deliberately failed read would
  // otherwise open a second switch).
  const previous = profile?.website
  const alreadyUsed = profile?.setup?.siteChange === 'used'
  const otherHost = Boolean(previous) && siteHost(previous) !== siteHost(url)
  if (otherHost && alreadyUsed) {
    return NextResponse.json({ error: 'SITE_CHANGE_LIMIT' }, { status: 409 })
  }
  const lastReadFailed = Boolean(running?.failure && running.url && siteHost(running.url) === siteHost(previous))
  const isChange = otherHost && !lastReadFailed
  const siteChangeUsed = isChange || alreadyUsed

  if (profile) {
    await prisma.workspace.update({
      where: { id: user.workspaceId },
      data: {
        businessProfile: normalizeBusinessProfile({
          ...profile,
          locale: 'fa',
          website: url,
          setup: {
            ...profile.setup,
            ...(parsed.data.platform ? { platform: parsed.data.platform } : {}),
            ...(isChange ? { siteChange: 'used' as const } : {}),
            site: undefined,
          },
        }),
      },
    })
  }
  void readSiteForAgent({ workspaceId: user.workspaceId, agentId: agent.id, url, platformHint: parsed.data.platform })
    .catch((error) => console.error('[onboarding] site read failed:', error))
  return NextResponse.json({ started: true, url, siteChangeUsed })
}

/** `www.shop.ir`, `https://shop.ir/` and `shop.ir` are one site. */
function siteHost(value: string | undefined): string {
  if (!value) return ''
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return value.trim().toLowerCase()
  }
}
