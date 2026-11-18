import { revalidatePath } from 'next/cache'
import { NextResponse } from 'next/server'
import { isAdminAuthedRequest } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'

type Params = { params: Promise<{ messageId: string }> }

export async function POST(req: Request, props: Params) {
  if (!(await isAdminAuthedRequest(req))) {
    return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  }
  const { messageId } = await props.params
  // `{ "unread": true }` puts a message back to unread («علامت خوانده‌نشده»).
  const body = (await req.json().catch(() => null)) as { unread?: unknown } | null
  const unread = body?.unread === true
  const updated = await prisma.adminMailboxMessage.updateMany({
    where: unread ? { id: messageId, direction: 'in' } : { id: messageId, readAt: null },
    data: { readAt: unread ? null : new Date() },
  })
  revalidatePath('/admin', 'layout')
  return NextResponse.json({ ok: true, updated: updated.count })
}
