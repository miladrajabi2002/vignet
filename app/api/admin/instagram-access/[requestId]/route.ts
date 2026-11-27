import { NextResponse } from 'next/server'
import { z } from 'zod'
import { ADMIN_OWNER_PHONE, isAdminAuthed } from '@/lib/admin/auth'
import { prisma } from '@/lib/prisma'
import { reviewInstagramAccessRequest } from '@/lib/instagram/access'
import { captureError } from '@/lib/errors/capture'

export const dynamic = 'force-dynamic'

const reviewSchema = z.object({
  username: z.string().min(1),
  requestedAt: z.iso.datetime().optional(),
  action: z.enum(['approve', 'request_correction']).default('approve'),
})

export async function POST(req: Request, { params }: { params: Promise<{ requestId: string }> }) {
  if (!(await isAdminAuthed())) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const { requestId } = await params
  const parsed = reviewSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 })
  const { action, username, requestedAt } = parsed.data
  const result = await reviewInstagramAccessRequest({
    id: requestId,
    action,
    username,
    requestedAt: requestedAt ? new Date(requestedAt) : undefined,
  })
  if (!result) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })
  if (result.outcome === 'stale') return NextResponse.json({ error: 'REQUEST_CHANGED', username: result.username }, { status: 409 })
  const changed = result.outcome === 'changed'
  if (changed) {
    await prisma.adminAuditLog.create({
      data: {
        adminPhone: ADMIN_OWNER_PHONE || 'unconfigured',
        action: action === 'approve' ? 'INSTAGRAM_ACCESS_APPROVED' : 'INSTAGRAM_ACCESS_CORRECTION_REQUESTED',
        targetType: 'Workspace',
        targetId: result.workspaceId,
        payload: { requestId, username: result.username },
      },
    }).catch((error) => captureError('admin:instagram-access-audit', error, { workspaceId: result.workspaceId }))
  }
  return NextResponse.json(action === 'approve' ? { ok: true, alreadyApproved: !changed } : { ok: true })
}
