import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { checkWorkspaceActive } from '@/lib/billing/entitlements'
import { assertSafeHttpUrl } from '@/lib/security/safe-http'
import { connectSiteCatalog, detectWordPress, syncSiteCatalog } from '@/lib/integrations/site-catalog'

/**
 * O-11: products from a site that is not WordPress.
 *   POST   { url }            connect (a WordPress site is sent to the plugin instead)
 *   POST   { action:'refresh'} read the site again now
 *   DELETE                     stop reading it (products stay, unchanged)
 */
export const dynamic = 'force-dynamic'

const running = new Set<string>()

function startRead(row: { id: string; workspaceId: string; storeUrl: string }) {
  if (running.has(row.id)) return
  running.add(row.id)
  void syncSiteCatalog(row)
    .catch((error) => console.error('[site-catalog] read failed:', error))
    .finally(() => running.delete(row.id))
}

const bodySchema = z.union([
  z.object({ url: z.string().trim().min(4).max(500) }),
  z.object({ action: z.literal('refresh') }),
])

function normalizeUrl(raw: string): string {
  const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`)
  url.hash = ''
  url.search = ''
  url.pathname = '/'
  return url.toString().replace(/\/+$/, '')
}

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  if (!(await checkWorkspaceActive(user.workspaceId)).allowed) return NextResponse.json({ error: 'PLAN_BLOCKED' }, { status: 402 })
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  if (!(await rateLimit(`site-catalog:${user.workspaceId}`, 6, 600))) return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })

  if ('action' in parsed.data) {
    const row = await prisma.storeIntegration.findFirst({
      where: { workspaceId: user.workspaceId, type: 'CUSTOM_URL', active: true },
      select: { id: true, workspaceId: true, storeUrl: true },
    })
    if (!row) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
    startRead(row)
    return NextResponse.json({ ok: true, reading: true })
  }

  let storeUrl: string
  try {
    storeUrl = normalizeUrl(parsed.data.url)
    await assertSafeHttpUrl(storeUrl)
  } catch {
    return NextResponse.json({ error: 'INVALID_URL' }, { status: 400 })
  }

  // O-10: WordPress shops get exact, live prices from the plugin.
  if (await detectWordPress(storeUrl).catch(() => false)) {
    return NextResponse.json({ wordpress: true, storeUrl })
  }

  // The first read runs in the background; the card shows «در حال خواندن».
  void connectSiteCatalog(user.workspaceId, storeUrl).catch((error) => console.error('[site-catalog] first read failed:', error))
  return NextResponse.json({ ok: true, reading: true, storeUrl })
}

export async function DELETE() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  await prisma.storeIntegration.updateMany({
    where: { workspaceId: user.workspaceId, type: 'CUSTOM_URL' },
    data: { active: false },
  })
  return NextResponse.json({ ok: true })
}
