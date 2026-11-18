import { NextResponse } from 'next/server'
import { deleteInstagramUserData, parseSignedRequest, readSignedRequest } from '@/lib/instagram/meta-callbacks'
import { EN_SITE_URL } from '@/lib/marketing/site-urls'

export const dynamic = 'force-dynamic'

/**
 * Meta's Data Deletion Request callback. Deletes the person's Instagram
 * connection and conversations, then answers with the status URL and the
 * confirmation code Meta shows them.
 */
export async function POST(req: Request) {
  const signed = await readSignedRequest(req)
  const payload = signed ? parseSignedRequest(signed) : null
  if (!payload) return NextResponse.json({ error: 'INVALID_SIGNED_REQUEST' }, { status: 400 })
  const { confirmationCode } = await deleteInstagramUserData(payload.user_id)
  return NextResponse.json({
    url: `${EN_SITE_URL}/data-deletion?code=${confirmationCode}`,
    confirmation_code: confirmationCode,
  })
}
