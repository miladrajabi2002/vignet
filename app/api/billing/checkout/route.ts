import { instagramAccountCharge, instagramChargeInUsd } from '@/lib/instagram/accounts'
import { getPlatformCommercialConfig } from '@/lib/platform/commercial-config'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/ratelimit'
import { getEffectivePlanDefs, isPaidPlan } from '@/lib/billing/plans'
import { createVigentPayPayment, vigentPayConfigured } from '@/lib/billing/vigentpay'
import { createNowPaymentsInvoice } from '@/lib/billing/nowpayments'
import { audienceBlockMessage, getInstagramAudience, planFitsAudience } from '@/lib/billing/instagram-audience'
import { planChange } from '@/lib/billing/plan-change'

const bodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('SUBSCRIPTION'),
    plan: z.enum(['STARTER', 'PRO', 'BUSINESS']),
    gateway: z.enum(['VIGENTPAY', 'NOWPAYMENTS']),
  }),
  z.object({
    kind: z.literal('AI_CREDIT'),
    gateway: z.literal('VIGENTPAY'),
    amountIRR: z.number().int().min(500_000).max(500_000_000),
  }),
])

function appUrl(): string {
  return (process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3003').replace(/\/$/, '')
}

/**
 * Start a checkout: creates a PENDING Payment row, asks the gateway for a
 * payment link and returns it for the client to redirect to.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })

  const allowed = await rateLimit(`checkout:${user.workspaceId}`, 10, 60)
  if (!allowed) return NextResponse.json({ error: 'RATE_LIMIT' }, { status: 429 })

  const parsed = bodySchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success || (parsed.data.kind === 'SUBSCRIPTION' && !isPaidPlan(parsed.data.plan))) {
    return NextResponse.json({ error: 'INVALID' }, { status: 400 })
  }
  // Rials go only through Vigent's own card gateway.
  const gateway = parsed.data.gateway
  if (gateway === 'VIGENTPAY' && !vigentPayConfigured()) {
    console.error('[billing/checkout] VIGENTPAY_API_KEY is not set')
    return NextResponse.json({ error: 'GATEWAY_ERROR' }, { status: 503 })
  }
  const plan = parsed.data.kind === 'SUBSCRIPTION' ? parsed.data.plan : null
  // A page bigger than the plan serves can only buy a larger plan (the billing
  // page disables those buttons; this keeps a direct request honest too).
  if (plan) {
    const audience = await getInstagramAudience(user.workspaceId)
    if (audience && !planFitsAudience(plan, audience)) {
      return NextResponse.json({ error: 'PLAN_AUDIENCE_LIMIT', message: audienceBlockMessage(plan, audience, 'fa') }, { status: 403 })
    }
    // A smaller plan waits until the current one ends (lib/billing/plan-change.ts).
    const subscription = await prisma.subscription.findUnique({
      where: { workspaceId: user.workspaceId },
      select: { plan: true, status: true, currentPeriodEnd: true, monthlyPrice: true, currency: true },
    })
    if (planChange(subscription, plan) === 'downgrade') {
      return NextResponse.json({ error: 'PLAN_DOWNGRADE_LOCKED', message: 'تا پایان دورهٔ پلن فعلی نمی‌توانید به پلن پایین‌تر بروید.' }, { status: 403 })
    }
  }
  const def = plan ? (await getEffectivePlanDefs())[plan] : null
  const instagramCharge = plan ? instagramAccountCharge(user.workspaceId) : 0
  const surchargeUsd = gateway === 'NOWPAYMENTS' && instagramCharge
    ? instagramChargeInUsd(instagramCharge, (await getPlatformCommercialConfig()).financeUsdToIRR)
    : 0
  if (surchargeUsd === null) {
    return NextResponse.json({
      error: 'INSTAGRAM_CHARGE_RIAL_REQUIRED',
      message: 'برای تمدید اشتراک با پیج‌های اضافه، پرداخت تومانی را انتخاب کنید.',
    }, { status: 400 })
  }
  const rialAmount = parsed.data.kind === 'AI_CREDIT' ? parsed.data.amountIRR : def!.priceIRR + instagramCharge
  const amount = gateway === 'NOWPAYMENTS'
    ? (surchargeUsd ? Math.round((def!.priceUSD + surchargeUsd) * 100) / 100 : def!.priceUSD)
    // The card gateway takes whole tomans only.
    : Math.ceil(rialAmount / 10) * 10

  const payment = await prisma.payment.create({
    data: {
      workspaceId: user.workspaceId,
      gateway,
      kind: parsed.data.kind,
      plan,
      amount,
      currency: gateway === 'NOWPAYMENTS' ? 'USD' : 'IRR',
    },
    select: { id: true, amount: true },
  })

  const description = parsed.data.kind === 'AI_CREDIT'
    ? 'افزایش اعتبار پاسخ‌های هوش مصنوعی ویجنت'
    : `اشتراک ${plan} ویجنت — یک ماه`

  try {
    if (gateway === 'VIGENTPAY') {
      const result = await createVigentPayPayment({
        amount: payment.amount,
        orderId: payment.id,
        callbackUrl: `${appUrl()}/api/billing/callback/vigentpay`,
        returnUrl: `${appUrl()}/api/billing/callback/vigentpay?pid=${payment.id}`,
        description,
        customerPhone: user.phone,
      })
      if (!result.success || !result.paymentLink) {
        await prisma.payment.update({
          where: { id: payment.id },
          data: { status: 'FAILED', callbackPayload: { message: result.message ?? null } },
        })
        return NextResponse.json({ error: 'GATEWAY_ERROR' }, { status: 502 })
      }
      await prisma.payment.update({ where: { id: payment.id }, data: { authority: result.authority } })
      return NextResponse.json({ url: result.paymentLink })
    }

    // NOWPAYMENTS
    const result = await createNowPaymentsInvoice({
      amountUsd: payment.amount,
      orderId: payment.id,
      description: `Vigent ${plan} plan — 1 month`,
      successUrl: `${appUrl()}/billing?payment=success`,
      cancelUrl: `${appUrl()}/billing?payment=cancelled&pid=${payment.id}`,
      ipnCallbackUrl: `${appUrl()}/api/billing/callback/nowpayments`,
    })
    if (!result.success || !result.invoiceUrl) {
      await prisma.payment.update({
        where: { id: payment.id },
        data: { status: 'FAILED', callbackPayload: { message: result.message ?? null } },
      })
      return NextResponse.json({ error: 'GATEWAY_ERROR' }, { status: 502 })
    }
    await prisma.payment.update({
      where: { id: payment.id },
      data: { authority: result.invoiceId },
    })
    return NextResponse.json({ url: result.invoiceUrl })
  } catch (e) {
    console.error('[billing/checkout] gateway error:', e)
    await prisma.payment
      .update({ where: { id: payment.id }, data: { status: 'FAILED' } })
      .catch(() => {})
    return NextResponse.json({ error: 'GATEWAY_ERROR' }, { status: 502 })
  }
}
