import { NextResponse } from 'next/server'
import { z } from 'zod'
import { rateLimit } from '@/lib/ratelimit'
import { corsHeaders, corsOptions } from '@/lib/cors'
import { prisma } from '@/lib/prisma'
import { normalizeIranianMobile, toEnglishDigits } from '@/lib/phone'
import { applyPaidDetails } from '@/lib/payments/card/paid-details'

export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ authority: string }> }

const schema = z.object({
  name: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(24).optional(),
  city: z.string().trim().max(60).optional(),
  address: z.string().trim().max(400).optional(),
  postalCode: z.string().trim().max(20).optional(),
})

/**
 * Pay first, details after: the shipping details of a paid chat order, sent
 * from the payment page. The authority is the page's own secret; only a paid
 * order's draft is changed, and only its customer fields.
 */
export async function POST(req: Request, props: Params) {
  const { authority } = await props.params
  if (!/^[\w-]{8,80}$/.test(authority)) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: corsHeaders })
  if (!(await rateLimit(`pay-details:${authority}`, 12, 600))) return NextResponse.json({ error: 'RATE_LIMITED' }, { status: 429, headers: corsHeaders })
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return NextResponse.json({ error: 'INVALID_INPUT' }, { status: 400, headers: corsHeaders })
  const payment = await prisma.cardPayment.findUnique({ where: { authority }, select: { status: true, orderDraftId: true } })
  if (!payment?.orderDraftId || payment.status !== 'PAID') return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: corsHeaders })

  const input = parsed.data
  const phone = input.phone ? normalizeIranianMobile(input.phone) : null
  if (input.phone && !phone) return NextResponse.json({ error: 'INVALID_PHONE' }, { status: 400, headers: corsHeaders })
  const postalCode = input.postalCode ? toEnglishDigits(input.postalCode).replace(/\D/g, '') : null
  if (postalCode !== null && postalCode.length !== 10) {
    return NextResponse.json({ error: 'INVALID_POSTAL_CODE' }, { status: 400, headers: corsHeaders })
  }
  const result = await applyPaidDetails(payment.orderDraftId, {
    name: input.name || null,
    phone,
    city: input.city || null,
    address: input.address || null,
    postalCode,
  }, 'page')
  if (!result) return NextResponse.json({ error: 'NOT_FOUND' }, { status: 404, headers: corsHeaders })
  return NextResponse.json(
    { ok: true, complete: result.kind === 'complete', missing: result.kind === 'complete' ? [] : result.missing },
    { headers: { ...corsHeaders, 'Cache-Control': 'no-store' } },
  )
}

export function OPTIONS() {
  return corsOptions()
}
