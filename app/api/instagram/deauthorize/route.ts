import { NextResponse } from 'next/server'
import { deauthorizeInstagramUser, parseSignedRequest, readSignedRequest } from '@/lib/instagram/meta-callbacks'

export const dynamic = 'force-dynamic'

/** Meta's Deauthorize callback: the person removed Vigent from their Instagram account. */
export async function POST(req: Request) {
  const signed = await readSignedRequest(req)
  const payload = signed ? parseSignedRequest(signed) : null
  if (!payload) return NextResponse.json({ error: 'INVALID_SIGNED_REQUEST' }, { status: 400 })
  await deauthorizeInstagramUser(payload.user_id)
  return NextResponse.json({ ok: true })
}
