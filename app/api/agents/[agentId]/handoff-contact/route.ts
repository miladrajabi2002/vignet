import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { invalidateWidgetConfig } from '@/lib/widget/cache'

type Params = { params: Promise<{ agentId: string }> }

const schema = z.object({ required: z.boolean() })

/**
 * The one promptConfig switch the overview toggles: name and number before a
 * handover. Only that key changes, in the database, so the rest of the
 * prompt settings (possibly being edited in another tab) are left alone. On is
 * the default, so turning it on drops the key instead of storing `true`.
 */
export async function PATCH(req: Request, props: Params) {
  const { agentId } = await props.params
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })

  // promptConfig may be SQL NULL or a stored JSON null; only an object is merged into.
  const updated = parsed.data.required
    ? await prisma.$executeRaw`
        UPDATE "Agent" SET "promptConfig" = CASE
          WHEN jsonb_typeof("promptConfig") = 'object' THEN NULLIF("promptConfig" - 'requireHandoffContact', '{}'::jsonb)
          ELSE "promptConfig" END
        WHERE id = ${agentId} AND "workspaceId" = ${user.workspaceId}`
    : await prisma.$executeRaw`
        UPDATE "Agent" SET "promptConfig" = CASE
          WHEN jsonb_typeof("promptConfig") = 'object' THEN "promptConfig" || '{"requireHandoffContact": false}'::jsonb
          ELSE '{"requireHandoffContact": false}'::jsonb END
        WHERE id = ${agentId} AND "workspaceId" = ${user.workspaceId}`
  if (!updated) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404 })

  await invalidateWidgetConfig(agentId).catch(() => {})
  return NextResponse.json({ ok: true, required: parsed.data.required })
}
