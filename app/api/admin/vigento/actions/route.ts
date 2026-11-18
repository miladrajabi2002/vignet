import { NextResponse } from 'next/server'
import { z } from 'zod'
import { isAdminAuthed } from '@/lib/admin/auth'
import { executeAdminAction } from '@/lib/admin/vigento-actions'
import { saveAdminMessage } from '@/lib/vigento/admin-history'

const schema = z.object({
  token: z.string().min(32).max(8_000),
  conversationId: z.string().trim().min(8).max(80).nullish(),
})

const ACTION_RECEIPT = 'عملیات انجام شد و رسید آن در تاریخچهٔ مدیریت ثبت شد.'

export async function POST(request: Request) {
  if (!(await isAdminAuthed())) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  try {
    const result = await executeAdminAction(parsed.data.token)
    // The receipt lands in the conversation the proposal came from.
    if (parsed.data.conversationId) {
      await saveAdminMessage('assistant', ACTION_RECEIPT, parsed.data.conversationId).catch(() => undefined)
    }
    return NextResponse.json({ ok: true, result, message: ACTION_RECEIPT })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'ACTION_FAILED' },
      { status: 400 },
    )
  }
}
