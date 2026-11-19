import { NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { notificationPreferences } from '@/lib/notifications/preferences'

const schema = z.union([
  z.object({ preference: z.enum(notificationPreferences), enabled: z.boolean() }),
  z.object({ operatorMessageNotifications: z.boolean() }),
])

export async function PATCH(request: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })

  const data = 'preference' in parsed.data
    ? { [parsed.data.preference]: parsed.data.enabled }
    : parsed.data
  await prisma.workspace.update({
    where: { id: user.workspaceId },
    data,
    select: { id: true },
  })
  return NextResponse.json({ ok: true })
}
