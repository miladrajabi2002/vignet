import { instagramAccountCharge, instagramChargeInUsd, PRIVATE_INSTAGRAM_EXTRA_SLOTS } from '@/lib/instagram/accounts'
import { formatPhone } from '@/lib/phone'
import { getPlatformCommercialConfig } from '@/lib/platform/commercial-config'
import { getTranslations, getLocale } from 'next-intl/server'
import { Cpu, Wallet, Check, Sparkles, CircleAlert, RefreshCw } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { expireCancelledPayment } from '@/lib/billing/payment-expiry'
import { prisma } from '@/lib/prisma'
import { CUSTOMER_WHERE } from '@/lib/crm/customer'
import { StatsCard } from '@/components/dashboard/stats-card'
import { PlanCheckout } from '@/components/dashboard/plan-checkout'
import { CreditTopup } from '@/components/dashboard/credit-topup'
import { CreditMeter } from '@/components/dashboard/credit-meter'
import { formatDateTime } from '@/lib/format'
import { formatLocalizedDate } from '@/lib/localized-date'
import { getEffectivePlanDefs, getEffectivePlanReplyPricesIRR, isPaidPlan, isUnlimitedPlanLimit, PAID_PLANS, PERIOD_DAYS, unlimitedPlanLabel } from '@/lib/billing/plans'
import { estimateRemainingReplies } from '@/lib/billing/credit-estimates'
import { AGENT_MODELS } from '@/lib/ai/models'
import { cn } from '@/lib/utils'
import { getActiveChannelConnectionCount, getMonthlyMessageCount } from '@/lib/billing/entitlements'
import { PageHeader } from '@/components/dashboard/page-header'
import { PlanRing } from '@/components/ui/plan-ring'
import { CreditFlowMotion } from '@/components/motion/explainers'
import { audienceBlockMessage, formatFollowers, getInstagramAudience, needsSupportQuote, planFitsAudience, PLAN_MAX_IG_FOLLOWERS, smallestPlanForAudience, SUPPORT_QUOTE_IG_FOLLOWERS } from '@/lib/billing/instagram-audience'
import { carryOverDays, carryOverMs, planChange, upgradedPeriodEnd } from '@/lib/billing/plan-change'
import { SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_E164, SUPPORT_TELEGRAM_URL } from '@/lib/marketing/contact'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('اشتراک و اعتبار', 'Plan & credit')

const PLAN_KEY: Record<string, string> = {
  TRIAL: 'planTrial',
  STARTER: 'planStarter',
  PRO: 'planPro',
  BUSINESS: 'planBusiness',
}

export default async function BillingPage(
  props: {
    searchParams?: Promise<{ payment?: string; plan?: string; pid?: string }>
  }
) {
  const searchParams = await props.searchParams;
  const user = await requireUser()
  const t = await getTranslations('billing')
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
  const ws = user.workspaceId
  // Back from «cancel» on the crypto invoice: close that checkout now instead
  // of leaving it pending for the day-long crypto window.
  if (searchParams?.payment === 'cancelled' && searchParams.pid) {
    await expireCancelledPayment(ws, searchParams.pid.slice(0, 64)).catch(() => false)
  }

  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)

  const [workspace, subscription, usage, messagesUsed, payments, channelsUsed, productsUsed, ordersUsed, customersUsed, audience] =
    await Promise.all([
      prisma.workspace.findUnique({
        where: { id: ws },
        select: { plan: true, trialEndsAt: true, aiCreditBalanceIRR: true, aiCreditReservedIRR: true },
      }),
      prisma.subscription.findUnique({
        where: { workspaceId: ws },
        select: { plan: true, status: true, currentPeriodEnd: true, monthlyPrice: true, currency: true },
      }),
      prisma.usageLog.aggregate({
        where: { workspaceId: ws, date: { gte: monthStart } },
        _sum: { promptTokens: true, completionTokens: true, cost: true, chargedIRR: true },
      }),
      getMonthlyMessageCount(ws),
      // Abandoned checkouts stay PENDING forever; they are not payments.
      prisma.payment.findMany({
        where: { workspaceId: ws, status: { not: 'PENDING' } },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: { id: true, gateway: true, plan: true, kind: true, amount: true, currency: true, status: true, createdAt: true, paidAt: true },
      }),
      getActiveChannelConnectionCount(ws),
      prisma.product.count({ where: { workspaceId: ws } }),
      prisma.storeOrder.count({ where: { workspaceId: ws } }),
      prisma.contact.count({ where: { workspaceId: ws, ...CUSTOMER_WHERE } }),
      getInstagramAudience(ws),
    ])

  const instagramCharge = instagramAccountCharge(ws)
  const surchargeUsd = instagramCharge
    ? instagramChargeInUsd(instagramCharge, (await getPlatformCommercialConfig()).financeUsdToIRR)
    : 0
  const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
  const plan = workspace?.plan ?? 'TRIAL'
  const chargedIRR = usage._sum.chargedIRR ?? 0
  const balanceIRR = workspace?.aiCreditBalanceIRR ?? 0
  const reservedIRR = workspace?.aiCreditReservedIRR ?? 0
  const toman = locale === 'fa' ? 'تومان' : 'toman'

  const defs = await getEffectivePlanDefs()
  const replyPricesIRR = await getEffectivePlanReplyPricesIRR(plan)
  const trialExpired =
    plan === 'TRIAL' &&
    !!workspace?.trialEndsAt &&
    workspace.trialEndsAt < new Date()

  const paymentStatus = searchParams?.payment
  const askedPlan = searchParams?.plan && isPaidPlan(searchParams.plan)
    ? searchParams.plan
    : null
  // A page too big for the asked (or smallest) plan gets the plan that serves it.
  // Above سازمانی's cap no plan fits: the subscription is set up with support.
  const fittingPlan = smallestPlanForAudience(audience)
  const supportQuote = needsSupportQuote(audience)
  const requestedPlan = supportQuote
    ? null
    : askedPlan && planFitsAudience(askedPlan, audience)
      ? askedPlan
      : fittingPlan !== 'STARTER' ? fittingPlan : askedPlan
  const checkoutLabels = {
    rial: t('payRial'),
    crypto: t('payCrypto'),
    error: t('paymentError'),
  }
  const now = new Date()
  const subscriptionLive = !!subscription && subscription.status === 'ACTIVE' && subscription.currentPeriodEnd > now
  const periodEnd = subscription?.currentPeriodEnd ?? workspace?.trialEndsAt ?? null
  const daysLeft = periodEnd ? Math.max(0, Math.ceil((periodEnd.getTime() - now.getTime()) / 86_400_000)) : 0
  // A period ten years out is open-ended (an organisation plan): say so, like the top bar does.
  const openEnded = daysLeft > 3650
  const planStatus: { label: string; tone: Tone } = subscription
    ? subscriptionLive
      ? { label: locale === 'fa' ? 'فعال' : 'Active', tone: 'ok' }
      : subscription.status === 'CANCELLED'
        ? { label: locale === 'fa' ? 'لغوشده' : 'Cancelled', tone: 'warn' }
        : subscription.status === 'PAST_DUE'
          ? { label: locale === 'fa' ? 'نیازمند پرداخت' : 'Past due', tone: 'warn' }
          : { label: locale === 'fa' ? 'منقضی‌شده' : 'Expired', tone: 'danger' }
    : trialExpired
      ? { label: locale === 'fa' ? 'پایان‌یافته' : 'Ended', tone: 'danger' }
      : { label: locale === 'fa' ? 'دورهٔ آزمایشی' : 'Trial', tone: 'neutral' }

  const currentDef = defs[plan]
  // `full` is what reaching the cap does; a connection cap is a plain ceiling
  // (nothing is lost), the others stop new records from being saved. The
  // unlimited ceiling (-1, flagship plan) never fills, so it shows no meter.
  const capacity: Array<{ label: string; used: number; limit: number; blocking: boolean; full: string; unlimited?: boolean }> = [
    { label: locale === 'fa' ? 'اتصال فعال' : 'Active channel connections', used: channelsUsed, limit: currentDef.maxChannels, blocking: false, full: locale === 'fa' ? 'برای اتصال بیشتر، پلن را ارتقا دهید.' : 'Upgrade to connect more apps.', unlimited: isUnlimitedPlanLimit(currentDef.maxChannels) },
    { label: locale === 'fa' ? 'محصول' : 'Products', used: productsUsed, limit: currentDef.maxProducts, blocking: true, full: locale === 'fa' ? 'محصول تازه ساخته یا همگام نمی‌شود.' : 'New products are not created or synced.' },
    { label: locale === 'fa' ? 'سفارش' : 'Orders', used: ordersUsed, limit: currentDef.maxOrders, blocking: true, full: locale === 'fa' ? 'سفارش تازهٔ فروشگاه ثبت نمی‌شود.' : 'New store orders are not recorded.' },
    { label: locale === 'fa' ? 'مشتری' : 'Customers', used: customersUsed, limit: currentDef.maxCustomers, blocking: true, full: locale === 'fa' ? 'مشتری تازه به فهرست مشتریان اضافه نمی‌شود.' : 'New customers are not added to the customer list.' },
  ]
  const replyTiers = AGENT_MODELS.map((model) => ({
    id: model.id,
    name: locale === 'fa' ? model.name : model.nameEn,
    priceIRR: replyPricesIRR[model.id],
    replies: estimateRemainingReplies(balanceIRR, replyPricesIRR[model.id]),
  }))

  const paymentRows = payments.map((payment) => ({
    id: payment.id,
    date: formatDateTime(payment.paidAt ?? payment.createdAt, locale),
    title: payment.kind === 'AI_CREDIT'
      ? (locale === 'fa' ? 'افزایش اعتبار هوش مصنوعی' : 'AI credit top-up')
      : `${locale === 'fa' ? 'اشتراک' : 'Subscription'} ${payment.plan ? t(PLAN_KEY[payment.plan] ?? 'planTrial') : ''}`.trim(),
    amount: payment.currency === 'USD'
      ? `$${nf.format(payment.amount)}`
      : `${nf.format(payment.amount / 10)} ${toman}`,
    gateway: payment.gateway === 'VIGENTPAY'
      ? (locale === 'fa' ? 'کارت‌به‌کارت' : 'Card transfer')
      : payment.gateway === 'ZARINPAY'
        ? (locale === 'fa' ? 'زرین‌پی' : 'ZarinPay')
        : (locale === 'fa' ? 'ارز دیجیتال' : 'Crypto'),
    status: PAYMENT_STATUS[payment.status]?.[locale] ?? payment.status,
    tone: PAYMENT_STATUS[payment.status]?.tone ?? 'neutral',
  }))

  const creditRules = [
    {
      icon: Sparkles,
      title: locale === 'fa' ? 'پاسخ موفق هوش مصنوعی' : 'Successful AI request',
      desc: locale === 'fa' ? 'پاسخ، تحلیل گفتگو یا تست پاسخ' : 'Reply, conversation analysis, or response test',
      result: locale === 'fa' ? 'به قیمت مدلی که انتخاب کرده‌اید کم می‌شود' : 'Charged at the selected model price',
      tone: 'neutral' as Tone,
    },
    {
      icon: Check,
      title: locale === 'fa' ? 'اتوماسیون اینستاگرام' : 'Instagram automation',
      desc: locale === 'fa' ? 'پاسخ ثابت، کلیدواژه، کامنت و سناریوهای بدون AI' : 'Static replies, keywords, comments and non-AI scenarios',
      result: locale === 'fa' ? 'رایگان · بدون محدودیت سناریو' : 'Free · unlimited scenarios',
      tone: 'ok' as Tone,
    },
    {
      icon: RefreshCw,
      title: locale === 'fa' ? 'درخواست ناموفق' : 'Failed request',
      desc: locale === 'fa' ? 'پاسخی ساخته نشد' : 'No reply was produced',
      result: locale === 'fa' ? 'بدون هزینه · رزرو برمی‌گردد' : 'No charge · hold released',
      tone: 'ok' as Tone,
    },
  ]

  return (
    <div className="mx-auto max-w-none space-y-6">
      <PageHeader
        icon={Wallet}
        title={t('title')}
        subtitle={t('subtitle')}
      />

      {/* Payment result banner (after gateway redirect) */}
      {paymentStatus === 'success' && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-600">
          {t('paymentSuccess')}
        </div>
      )}
      {paymentStatus === 'pending' && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-600">
          {locale === 'fa'
            ? 'واریز شما هنوز تأیید نشده. به محض رسیدن واریز، اشتراک خودکار فعال می‌شود.'
            : 'Your transfer is not confirmed yet. The plan turns on by itself as soon as it arrives.'}
        </div>
      )}
      {(paymentStatus === 'failed' || paymentStatus === 'cancelled') && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-600">
          {paymentStatus === 'failed' ? t('paymentFailed') : t('paymentCancelled')}
        </div>
      )}
      {trialExpired && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm text-amber-600">
          {t('trialExpiredNotice')}
        </div>
      )}

      {/* BK-D2 — one summary card in the header's language: the same ring,
          larger, the plan and its days, the credit under it, and the two
          things to do. The details follow in their own cards. */}
      <section className="spatial-surface rounded-card p-4 sm:p-5">
        <div className="flex items-center gap-4">
          <PlanRing standing={{ plan, active: daysLeft > 0, daysLeft: periodEnd ? daysLeft : null }} fa={locale === 'fa'} showDays={!openEnded} className="h-16 w-16 shrink-0 sm:h-[4.5rem] sm:w-[4.5rem]" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xl font-bold text-[var(--text-primary)] sm:text-2xl">{t(PLAN_KEY[plan] ?? 'planTrial')}</p>
              <StatusPill tone={planStatus.tone}>{planStatus.label}</StatusPill>
            </div>
            <p className="mt-0.5 text-[13px] text-[var(--text-secondary)]">
              {periodEnd && openEnded
                ? (locale === 'fa' ? 'بدون تاریخ پایان' : 'No end date')
                : periodEnd
                ? <>{subscription ? t('renewsOn') : t('trialEnds')} {formatLocalizedDate(periodEnd, locale)} · <span className="tabular-nums">{locale === 'fa' ? `${nf.format(daysLeft)} روز مانده` : `${nf.format(daysLeft)} days left`}</span></>
                : t('noSubscription')}
            </p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-t border-[var(--border-subtle)] pt-4">
          <p className="min-w-0">
            <span className="block text-[12px] text-[var(--text-muted)]">{locale === 'fa' ? 'اعتبار هوش مصنوعی · منقضی نمی‌شود' : 'AI credit · never expires'}</span>
            <span className="text-xl font-bold tabular-nums text-[var(--text-primary)]">{nf.format(balanceIRR / 10)} <span className="text-xs font-normal text-[var(--text-muted)]">{toman}</span></span>
            <CreditMeter
              replies={replyTiers.find((tier) => tier.id === 'fast')?.replies ?? replyTiers[0]?.replies ?? 0}
              balanceIRR={balanceIRR}
              scope={ws}
              locale={locale === 'fa' ? 'fa' : 'en'}
            />
          </p>
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto">
            <a href="#credit-topup" className="spatial-press inline-flex min-h-11 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white px-4 text-sm font-semibold text-[var(--text-primary)]">
              {locale === 'fa' ? 'افزایش اعتبار' : 'Add credit'}
            </a>
            <a href="#vigent-plans" className="spatial-press inline-flex min-h-11 items-center justify-center rounded-btn bg-[var(--text-primary)] px-4 text-sm font-bold text-[var(--bg-elevated)]">
              {locale === 'fa' ? (subscription ? 'تمدید' : 'انتخاب پلن') : (subscription ? 'Renew' : 'Choose a plan')}
            </a>
          </div>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className="spatial-surface flex flex-col rounded-card p-4 sm:p-5">
          <h2 className="text-xs font-medium text-[var(--text-muted)]">{locale === 'fa' ? 'سقف‌های پلن' : 'Plan limits'}</h2>
          {subscription && periodEnd && <Meter className="mt-2" ratio={daysLeft / PERIOD_DAYS} />}

          <div className="mt-4 grid gap-3 border-t border-[var(--border-subtle)] pt-4">
            {capacity.map((item) => {
              const ratio = item.unlimited ? 0 : item.limit > 0 ? item.used / item.limit : 1
              return (
                <div key={item.label}>
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <span className="text-[var(--text-secondary)]">{item.label}</span>
                    <span className={cn('tabular-nums', item.blocking && ratio >= 1 ? 'font-bold text-red-600' : 'text-[var(--text-muted)]')}>
                      {item.blocking && ratio >= 1 ? (locale === 'fa' ? 'پر شد · ' : 'Full · ') : ''}
                      {item.unlimited
                        ? (locale === 'fa'
                          ? `${nf.format(item.used)} از ${unlimitedPlanLabel('fa')}`
                          : `${nf.format(item.used)} of ${unlimitedPlanLabel('en')}`)
                        : (locale === 'fa'
                          ? `${nf.format(item.used)} از ${nf.format(item.limit)}`
                          : `${nf.format(item.used)} of ${nf.format(item.limit)}`)}
                    </span>
                  </div>
                  <Meter className="mt-1.5" ratio={ratio} warnWhenFull={item.blocking} critical={item.blocking && ratio >= 1} />
                  {ratio >= 1 && (
                    <p className={cn('mt-1 text-[12px] leading-5', item.blocking ? 'text-red-600' : 'text-[var(--text-muted)]')}>{item.full}</p>
                  )}
                </div>
              )
            })}
          </div>

        </section>

        <section id="credit-topup" className="spatial-surface scroll-mt-28 rounded-card p-4 sm:p-5">
          <h2 className="text-xs font-medium text-[var(--text-muted)]">{locale === 'fa' ? 'اعتبار به چند پاسخ می‌رسد' : 'What the credit buys'}</h2>
          {reservedIRR > 0 && (
            <p className="mt-1 text-xs tabular-nums text-[var(--text-secondary)]">
              {locale === 'fa'
                ? `${nf.format(reservedIRR / 10)} تومان در حال پردازش`
                : `${nf.format(reservedIRR / 10)} toman currently reserved`}
            </p>
          )}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {replyTiers.map((tier) => (
              <div key={tier.id} className="min-w-0 rounded-xl bg-[var(--bg-muted)] px-3 py-2.5">
                <p className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                  ≈ {nf.format(tier.replies)} {locale === 'fa' ? 'پاسخ' : 'replies'}
                </p>
                <p className="mt-0.5 text-[12px] leading-5 text-[var(--text-secondary)]">
                  {tier.name} · <span className="tabular-nums">{nf.format(tier.priceIRR / 10)} {toman}</span>
                </p>
              </div>
            ))}
          </div>
          <div className="mt-4 border-t border-[var(--border-subtle)] pt-4">
            <CreditTopup locale={locale} />
          </div>
        </section>
      </div>

      {/* Usage */}
      <div>
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">
          {t('usageThisMonth')}
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatsCard label={locale === 'fa' ? 'پاسخ موفق هوش مصنوعی' : 'Successful AI replies'} value={nf.format(messagesUsed)} icon={Cpu} />
          <StatsCard
            label={locale === 'fa' ? 'اعتبار مصرف‌شده' : 'Credit charged'}
            value={nf.format(chargedIRR / 10)}
            unit={toman}
            icon={Wallet}
          />
        </div>
      </div>

      {/* Plans: each card lists only what differs; shared features sit once below. */}
      <div id="vigent-plans" className="scroll-mt-24">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{t('plans')}</h2>
          <span className="text-xs text-[var(--text-muted)]">
            {locale === 'fa' ? `هر پرداخت ${nf.format(PERIOD_DAYS)} روز اشتراک` : `Each payment covers ${nf.format(PERIOD_DAYS)} days`}
          </span>
        </div>
        {audience && supportQuote && (
          <div className="mb-4 rounded-card border border-amber-300/70 bg-amber-50 p-4 text-amber-950">
            <p className="text-sm font-bold">
              {locale === 'fa'
                ? `پیج ${audience.username ? `@${audience.username}` : 'شما'} ${formatFollowers(audience.followers, 'fa')} فالوور دارد`
                : `${audience.username ? `@${audience.username}` : 'Your page'} has ${formatFollowers(audience.followers, 'en')} followers`}
            </p>
            <p className="mt-1 text-[13px] leading-6">
              {locale === 'fa'
                ? `پیج‌های بالای ${formatFollowers(SUPPORT_QUOTE_IG_FOLLOWERS, 'fa')} فالوور پیام و کامنت خیلی بیشتری دارند و هزینهٔ پاسخ‌گویی‌شان بیشتر است، پس اشتراکشان جداگانه تنظیم می‌شود. با پشتیبانی هماهنگ کنید تا پلن مناسب پیج شما را فعال کنیم.${subscriptionLive ? ' سرویس فعلی شما بدون وقفه ادامه دارد.' : ''}`
                : `Pages above ${formatFollowers(SUPPORT_QUOTE_IG_FOLLOWERS, 'en')} followers bring far more messages and comments and cost more to serve, so their subscription is set up separately. Contact support and we will activate the right plan for your page.${subscriptionLive ? ' Your current service keeps running.' : ''}`}
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <a href={SUPPORT_TELEGRAM_URL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center rounded-btn bg-black px-4 text-[13px] font-semibold text-white">
                {locale === 'fa' ? 'هماهنگی در تلگرام' : 'Message support on Telegram'}
              </a>
              <a href={`tel:${SUPPORT_PHONE_E164}`} dir="ltr" className="inline-flex min-h-10 items-center rounded-btn border border-amber-300 bg-white px-4 text-[13px] font-semibold tabular-nums">
                {formatPhone(SUPPORT_PHONE_DISPLAY, locale === 'fa' ? 'fa' : 'en')}
              </a>
            </div>
          </div>
        )}
        {audience && !supportQuote && subscriptionLive && isPaidPlan(plan) && !planFitsAudience(plan, audience) && (
          <div className="mb-4 rounded-card border border-amber-300/70 bg-amber-50 p-4 text-amber-950">
            <p className="text-sm font-bold">
              {locale === 'fa'
                ? `پیج ${audience.username ? `@${audience.username}` : 'شما'} ${formatFollowers(audience.followers, 'fa')} فالوور دارد`
                : `${audience.username ? `@${audience.username}` : 'Your page'} has ${formatFollowers(audience.followers, 'en')} followers`}
            </p>
            <p className="mt-1 text-[13px] leading-6">
              {locale === 'fa'
                ? `از سقف پلن فعلی شما (تا ${formatFollowers(PLAN_MAX_IG_FOLLOWERS[plan], 'fa')} فالوور) عبور کرده است. سرویس شما بدون وقفه ادامه دارد؛ پیج‌های بزرگ‌تر، تا ${formatFollowers(PLAN_MAX_IG_FOLLOWERS.BUSINESS, 'fa')} فالوور، با پلن سازمانی پوشش داده می‌شوند.`
                : `That is above your current plan's cap of ${formatFollowers(PLAN_MAX_IG_FOLLOWERS[plan], 'en')} followers. Your service keeps running; larger pages, up to ${formatFollowers(PLAN_MAX_IG_FOLLOWERS.BUSINESS, 'en')} followers, are covered by the Business plan.`}
            </p>
            <a
              href="#plan-BUSINESS"
              className="mt-3 inline-flex min-h-10 items-center rounded-btn bg-black px-4 text-[13px] font-semibold text-white"
            >
              {locale === 'fa' ? 'دیدن پلن سازمانی' : 'See the Business plan'}
            </a>
          </div>
        )}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PAID_PLANS.map((p) => {
            const def = defs[p]
            const isRecommended = requestedPlan === p
            const isCurrent = plan === p && subscriptionLive
            const priceUsd = surchargeUsd ? Math.round((def.priceUSD + surchargeUsd) * 100) / 100 : def.priceUSD
            const change = planChange(subscription, p, now)
            // A smaller plan waits for the current period to end (lib/billing/plan-change.ts).
            const downgradeLocked = change === 'downgrade'
            const blocked = !planFitsAudience(p, audience) || downgradeLocked
            const carryMs = change === 'upgrade'
              ? carryOverMs(subscription, { plan: p, monthlyPrice: def.priceIRR + instagramCharge, currency: 'IRR' }, defs[plan].priceIRR / def.priceIRR, now)
              : 0
            const followerCap = PLAN_MAX_IG_FOLLOWERS[p]
            const limits = [
              {
                label: locale === 'fa' ? 'فالوور پیج اینستاگرام' : 'Instagram page followers',
                value: locale === 'fa' ? `تا ${formatFollowers(followerCap, 'fa')}` : `Up to ${formatFollowers(followerCap, 'en')}`,
              },
              { label: locale === 'fa' ? 'اتصال فعال' : 'Active channel connections', value: isUnlimitedPlanLimit(def.maxChannels) ? unlimitedPlanLabel(locale) : nf.format(def.maxChannels) },
              { label: locale === 'fa' ? 'محصول' : 'Products', value: nf.format(def.maxProducts) },
              { label: locale === 'fa' ? 'سفارش' : 'Orders', value: nf.format(def.maxOrders) },
              { label: locale === 'fa' ? 'مشتری' : 'Customers', value: nf.format(def.maxCustomers) },
            ]
            return (
              <section
                key={p}
                id={`plan-${p}`}
                className={cn(
                  'spatial-surface relative flex scroll-mt-24 flex-col rounded-card p-5',
                  blocked && 'opacity-70',
                  isCurrent && 'border-[var(--text-primary)] ring-1 ring-[var(--text-primary)]',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-[var(--text-secondary)]">
                    {t(PLAN_KEY[p])}
                  </h3>
                  {isCurrent && <StatusPill tone="ok">{t('currentPlanBadge')}</StatusPill>}
                  {isRecommended && !isCurrent && (
                    <StatusPill tone="signal">{locale === 'fa' ? 'پیشنهاد ما برای حجم کار شما' : 'Recommended for your capacity'}</StatusPill>
                  )}
                </div>
                <div className="mt-2">
                  <span className="text-2xl font-bold tabular-nums text-[var(--text-primary)]">
                    {nf.format((def.priceIRR + instagramCharge) / 10)}
                  </span>
                  <span className="ms-1 text-xs text-[var(--text-muted)]">
                    {t('tomanPerMonth')}
                  </span>
                </div>
                <dl className="mt-4 flex-1 text-sm">
                  {limits.map((item) => (
                    <div key={item.label} className="flex items-center justify-between gap-3 border-t border-[var(--border-subtle)] py-2">
                      <dt className="text-[var(--text-secondary)]">{item.label}</dt>
                      <dd className="font-bold tabular-nums text-[var(--text-primary)]">{item.value}</dd>
                    </div>
                  ))}
                </dl>
                {!planFitsAudience(p, audience) && audience && !supportQuote && (
                  <p className="mt-3 rounded-xl bg-[var(--bg-muted)] px-3 py-2 text-xs leading-6 text-[var(--text-secondary)]">
                    {audienceBlockMessage(p, audience, locale)}
                  </p>
                )}
                {instagramCharge > 0 && (
                  <p className="mt-1 text-xs text-[var(--text-secondary)]">
                    {locale === 'fa'
                      ? `شامل ${nf.format(instagramCharge / 10)} تومان هزینهٔ ثابت ${nf.format(PRIVATE_INSTAGRAM_EXTRA_SLOTS)} جای اضافهٔ اینستاگرام`
                      : `Includes a fixed ${nf.format(instagramCharge / 10)} toman for ${nf.format(PRIVATE_INSTAGRAM_EXTRA_SLOTS)} extra Instagram slots`}
                  </p>
                )}
                {downgradeLocked && planFitsAudience(p, audience) && subscription && (
                  <p className="mt-3 rounded-xl bg-[var(--bg-muted)] px-3 py-2 text-xs leading-6 text-[var(--text-secondary)]">
                    {locale === 'fa'
                      ? `تا پایان پلن فعلی (${formatLocalizedDate(subscription.currentPeriodEnd, locale)}) نمی‌توانید به پلن پایین‌تر بروید.`
                      : `You can move to a smaller plan once your current one ends (${formatLocalizedDate(subscription.currentPeriodEnd, locale)}).`}
                  </p>
                )}
                {change === 'upgrade' && !blocked && (
                  <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs leading-6 text-emerald-900">
                    {carryOverDays(carryMs) > 0
                      ? (locale === 'fa'
                          ? `${nf.format(PERIOD_DAYS)} روز ${t(PLAN_KEY[p])} + ${nf.format(carryOverDays(carryMs))} روز هدیه از باقی‌ماندهٔ پلن فعلی؛ اشتراک تا ${formatLocalizedDate(upgradedPeriodEnd(carryMs, now), locale)}.`
                          : `${nf.format(PERIOD_DAYS)} days of ${t(PLAN_KEY[p])} + ${nf.format(carryOverDays(carryMs))} days from what is left of your current plan; runs until ${formatLocalizedDate(upgradedPeriodEnd(carryMs, now), locale)}.`)
                      : (locale === 'fa'
                          ? `${nf.format(PERIOD_DAYS)} روز ${t(PLAN_KEY[p])} از امروز.`
                          : `${nf.format(PERIOD_DAYS)} days of ${t(PLAN_KEY[p])} from today.`)}
                  </p>
                )}
                <div className="mt-4">
                  <PlanCheckout
                    plan={p}
                    disabled={blocked}
                    emphasis={!blocked && (isCurrent || isRecommended)}
                    labels={{
                      ...checkoutLabels,
                      rial: isCurrent
                        ? (locale === 'fa' ? `تمدید ${nf.format(PERIOD_DAYS)} روزه` : `Renew for ${nf.format(PERIOD_DAYS)} days`)
                        : change === 'upgrade'
                          ? (locale === 'fa' ? `ارتقا به ${t(PLAN_KEY[p])}` : `Upgrade to ${t(PLAN_KEY[p])}`)
                          : checkoutLabels.rial,
                      crypto: surchargeUsd === null ? null : `${checkoutLabels.crypto} · ≈ ${locale === 'fa' ? `${nf.format(priceUsd)} دلار` : `$${priceUsd}`}`,
                    }}
                  />
                </div>
              </section>
            )
          })}
        </div>
        <p className="mt-3 rounded-xl border border-dashed border-[var(--border-hover)] bg-[var(--bg-elevated)] px-4 py-3 text-xs leading-6 text-[var(--text-secondary)]">
          <strong className="font-bold text-[var(--text-primary)]">{locale === 'fa' ? 'در همهٔ پلن‌ها: ' : 'In every plan: '}</strong>
          {[
            t('featChannels'),
            t('featOneAgent'),
            locale === 'fa' ? 'تعرفهٔ ثابت پاسخ' : 'Same reply price',
            locale === 'fa' ? 'بدون بسته یا تعهد تعداد پیام' : 'No message packs or volume commitment',
          ].join(' · ')}
        </p>
      </div>

      {/* Recent payments: table on desktop, one card per payment on phones. */}
      <div>
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">
          {locale === 'fa' ? 'پرداخت‌های اخیر' : 'Recent payments'}
        </h2>
        {paymentRows.length === 0 ? (
          <p className="spatial-surface rounded-card p-5 text-sm text-[var(--text-secondary)]">
            {locale === 'fa' ? 'هنوز پرداختی ثبت نشده است. اولین خرید اشتراک یا اعتبار همین‌جا دیده می‌شود.' : 'No payments yet. Your first plan or credit purchase will appear here.'}
          </p>
        ) : (
          <>
            <div className="space-y-3 md:hidden">
              {paymentRows.map((row) => (
                <article key={row.id} className="spatial-surface rounded-card p-4">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="min-w-0 text-[15px] font-bold text-[var(--text-primary)]">{row.title}</h3>
                    <StatusPill tone={row.tone}>{row.status}</StatusPill>
                  </div>
                  <p className="mt-2 text-lg font-bold tabular-nums text-[var(--text-primary)]">{row.amount}</p>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-[var(--border-subtle)] pt-2.5 text-xs text-[var(--text-muted)]">
                    <span className="tabular-nums">{row.date}</span>
                    <span>{row.gateway}</span>
                  </div>
                </article>
              ))}
            </div>
            <div className="spatial-surface hidden overflow-x-auto rounded-card md:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--border-subtle)] text-start text-xs font-medium text-[var(--text-muted)]">
                    <th className="px-5 py-3 text-start font-medium">{locale === 'fa' ? 'تاریخ' : 'Date'}</th>
                    <th className="px-5 py-3 text-start font-medium">{locale === 'fa' ? 'شرح' : 'Description'}</th>
                    <th className="px-5 py-3 text-start font-medium">{locale === 'fa' ? 'مبلغ' : 'Amount'}</th>
                    <th className="px-5 py-3 text-start font-medium">{locale === 'fa' ? 'روش پرداخت' : 'Method'}</th>
                    <th className="px-5 py-3 text-start font-medium">{locale === 'fa' ? 'وضعیت' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {paymentRows.map((row) => (
                    <tr key={row.id} className="border-b border-[var(--border-subtle)] last:border-b-0">
                      <td className="whitespace-nowrap px-5 py-3 tabular-nums text-[var(--text-secondary)]">{row.date}</td>
                      <td className="px-5 py-3 font-medium text-[var(--text-primary)]">{row.title}</td>
                      <td className="whitespace-nowrap px-5 py-3 font-bold tabular-nums text-[var(--text-primary)]">{row.amount}</td>
                      <td className="whitespace-nowrap px-5 py-3 text-[var(--text-secondary)]">{row.gateway}</td>
                      <td className="px-5 py-3"><StatusPill tone={row.tone}>{row.status}</StatusPill></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* The credit rule, told and shown: the three cases on one side, the
          same three playing out in motion on the other. */}
      <div>
        <h2 className="mb-3 text-sm font-bold text-[var(--text-primary)]">
          {locale === 'fa' ? 'اعتبار چطور مصرف می‌شود؟' : 'How is credit used?'}
        </h2>
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,27rem)]">
          <section className="spatial-surface flex flex-col gap-3 rounded-card p-4 sm:p-5">
            {creditRules.map((rule) => (
              <div key={rule.title} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-xl border border-[var(--border-subtle)] p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)]">
                    <rule.icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-[var(--text-primary)]">{rule.title}</h3>
                    <p className="text-xs leading-5 text-[var(--text-secondary)]">{rule.desc}</p>
                  </div>
                </div>
                <StatusPill tone={rule.tone}>{rule.result}</StatusPill>
              </div>
            ))}
            <p className="mt-auto flex items-start gap-2 text-xs leading-6 text-[var(--text-secondary)]">
              <CircleAlert className="mt-1 h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
              {t('usageBilling')}
            </p>
          </section>
          <CreditFlowMotion locale={locale} />
        </div>
      </div>
    </div>
  )
}

type Tone = 'ok' | 'warn' | 'danger' | 'neutral' | 'signal'

const PAYMENT_STATUS: Record<string, { fa: string; en: string; tone: Tone }> = {
  PAID: { fa: 'موفق', en: 'Paid', tone: 'ok' },
  FAILED: { fa: 'ناموفق', en: 'Failed', tone: 'danger' },
  EXPIRED: { fa: 'منقضی‌شده', en: 'Expired', tone: 'neutral' },
}

const TONE_CLASS: Record<Tone, string> = {
  ok: 'bg-[var(--ok-soft)] text-[var(--ok-ink)]',
  warn: 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
  danger: 'bg-[var(--danger-soft)] text-[var(--danger-ink)]',
  neutral: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]',
  signal: 'bg-[var(--signal)] text-white',
}

function StatusPill({ tone, children }: { tone: Tone; children: React.ReactNode }) {
  return (
    <span className={cn('inline-flex min-h-6 shrink-0 items-center rounded-full px-2.5 text-[12px] font-bold', TONE_CLASS[tone])}>
      {children}
    </span>
  )
}

/** Thin progress bar. With `warnWhenFull` it turns amber from 80% and a deeper amber at the cap: a full allowance is a limit, not an error. */
function Meter({ ratio, warnWhenFull, critical, className }: { ratio: number; warnWhenFull?: boolean; critical?: boolean; className?: string }) {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(ratio) ? ratio : 0))
  return (
    <div className={cn('h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]', className)}>
      <div
        className={cn(
          'h-full rounded-full bg-[var(--text-primary)]',
          warnWhenFull && clamped >= 0.8 && 'bg-amber-500',
          critical && 'bg-red-600',
        )}
        style={{ width: `${clamped * 100}%` }}
      />
    </div>
  )
}
