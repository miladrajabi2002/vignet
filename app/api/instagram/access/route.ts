import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { rateLimit } from '@/lib/ratelimit'
import { readInstagramAccess, submitInstagramAccessRequest } from '@/lib/instagram/access'
import { cleanInstagramHandle } from '@/lib/instagram/access-shared'
import { INSTAGRAM_HANDLE_RE } from '@/lib/verticals/profile'

/**
 * Instagram tester access (lib/instagram/access.ts): GET reads where the
 * workspace's page is (setup and the Instagram tab poll it while pending);
 * POST sends the page's username for the platform owner to add.
 */
export const dynamic = 'force-dynamic'

const bodySchema = z.object({
  username: z.string().transform(cleanInstagramHandle).pipe(z.string().regex(INSTAGRAM_HANDLE_RE)),
})

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  return NextResponse.json({ access: await readInstagramAccess(user.workspaceId) }, { headers: { 'Cache-Control': 'no-store' } })
}

export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_HANDLE' }, { status: 400 })
  const username = parsed.data.username.toLowerCase()

  // Sending the same name again (back in setup, then forward) is free.
  const current = await readInstagramAccess(user.workspaceId)
  if (current.username === username) {
    if (current.status === 'needs_correction') return NextResponse.json({ error: 'SAME_USERNAME' }, { status: 400 })
    return NextResponse.json({ ok: true, username, access: current })
  }
  if (!(await rateLimit(`instagram-access:${user.workspaceId}`, 6, 3600))) return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })

  const { access } = await submitInstagramAccessRequest({
    workspaceId: user.workspaceId,
    username,
    owner: { name: user.name, phone: user.phone, email: user.email },
  })
  return NextResponse.json({ ok: true, username, access })
}
