import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { Bot, TrendingUp, WalletCards } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { cn } from '@/lib/utils'
import type { Prisma } from '@prisma/client'
import { redirect } from 'next/navigation'
import { PaymentsShell } from '@/components/payments/payments-shell'
import { Pagination } from '@/components/ui/pagination'
import { PagerRange } from '@/components/ui/pager'
import { PaymentsSearchForm } from '@/components/payments/payments-search-form'
import { PaymentReviewRow } from '@/components/payments/payment-review-sheet'
import { UnmatchedDepositRow } from '@/components/payments/unmatched-deposit-row'
import { PaymentsList, type PaymentRowData } from '@/components/payments/payments-list'
import { NewPaymentButton } from '@/components/payments/new-link-form'
import { BulkDeleteMenu } from '@/components/ui/bulk-delete-menu'
import { Sparkline } from '@/components/admin/sparkline'
import { loadGatewayOverview, NOT_TEST } from '@/lib/payments/card/dashboard'
import { depositFit, depositGapLabel, pendingDeposits } from '@/lib/payments/card/ingest'
import { payPageUrl } from '@/lib/payments/card/service'
import { readPayItems, type PayItem } from '@/lib/payments/card/items'
import { paymentSearchWhere } from '@/lib/payments/card/search'
import { displayOrderCode } from '@/lib/commerce/order-ref'
import { channelAvatarFor, channelHandleFor, contactDisplayName, visitorIdentity } from '@/lib/crm/display'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { LiveRefreshProbe } from '@/components/crm/live-arrivals'
import { pageLiveVersion } from '@/lib/live/page-version'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { panelName } from '@/lib/agent/parsers/digits'

export const generateMetadata = dashboardTitle('درگاه پرداخت', 'Payment gateway')

export const dynamic = 'force-dynamic'

const SOURCE: Record<string, [string, string]> = { CHAT: ['سفارش در گفتگو', 'Chat order'], API: ['سایت', 'Site'], LINK: ['لینک پرداخت', 'Payment link'] }

const TREND_DAYS = 7
const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tehran', year: 'numeric', month: '2-digit', day: '2-digit' })

/** The last seven Tehran days, oldest first, each with what `pick` adds up from the paid payments. */
function dailySeries<T extends { paidAt: Date | null }>(rows: T[], pick: (row: T) => number): number[] {
  const now = Date.now()
  const keys = Array.from({ length: TREND_DAYS }, (_, index) => DAY_KEY.format(new Date(now - (TREND_DAYS - 1 - index) * 86_400_000)))
  const sums = new Map(keys.map((key) => [key, 0]))
  for (const row of rows) {
    if (!row.paidAt) continue
    const key = DAY_KEY.format(row.paidAt)
    if (sums.has(key)) sums.set(key, (sums.get(key) ?? 0) + pick(row))
  }
  return keys.map((key) => sums.get(key) ?? 0)
}

const FILTERS = ['all', 'pending', 'paid', 'chat'] as const
type Filter = (typeof FILTERS)[number]

/** A chat order's lines in the payment's own shape. */
function draftPayItems(items: unknown): PayItem[] {
  if (!Array.isArray(items)) return []
  return readPayItems(items.map((item: Record<string, unknown>) => ({
    name: [item.name, item.variant].filter((part) => typeof part === 'string' && part).join(' · '),
    quantity: item.quantity,
    unitPrice: item.unitPrice,
  })))
}

/** Payments per page of the list; a chat's claims lead page one on top of these. */
const PAGE_SIZE = 25

export default async function PaymentsPage(props: { searchParams: Promise<{ f?: string; q?: string; page?: string }> }) {
  const { f, q, page: pageParam } = await props.searchParams
  const query = (q ?? '').trim().slice(0, 120)
  const page = Math.max(1, Math.min(1000, Number.parseInt(pageParam ?? '1', 10) || 1))
  const filter: Filter = (FILTERS as readonly string[]).includes(f ?? '') ? (f as Filter) : 'all'
  const user = await requireUser()
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
  const fa = locale === 'fa'
  const numbers = fa ? 'fa-IR' : 'en-US'
  const money = (value: number) => `${value.toLocaleString(numbers)} ${fa ? 'تومان' : 'Toman'}`
  const dayStart = new Date(Date.now() - 24 * 3_600_000)
  const weekStart = new Date(Date.now() - TREND_DAYS * 86_400_000)

  const overview = await loadGatewayOverview(user.workspaceId)
  // Until the gateway is set up once, the page is the setup and nothing else.
  if (!overview.activated) return <PaymentsShell active="payments" overview={overview} locale={locale} />

  const include = { card: { select: { bankKey: true, last4: true } }, site: { select: { name: true } } } as const
  // The setup's own test transfers are never listed or counted. R1-A: a claim
  // with no conversation waits in «منتظر تصمیم شما», never in the list.
  const listBase: Prisma.CardPaymentWhereInput = {
    workspaceId: user.workspaceId,
    AND: [
      NOT_TEST,
      { NOT: { status: 'CLAIMED', conversationId: null } },
      // P4-A: the search narrows the list only; what waits for a decision stays whole.
      ...(query ? [await paymentSearchWhere(user.workspaceId, query)] : []),
    ],
  }
  const filterWhere: Prisma.CardPaymentWhereInput = filter === 'pending' ? { status: { in: ['PENDING', 'CLAIMED'] } }
    : filter === 'paid' ? { status: 'PAID' }
    : filter === 'chat' ? { conversationId: { not: null } }
    : {}
  // A chat's claim leads page one; the rest goes by date, PAGE_SIZE at a time.
  const pagedWhere: Prisma.CardPaymentWhereInput = { AND: [listBase, filterWhere, { status: { not: 'CLAIMED' } }] }

  const [review, chatClaims, paged, pagedTotal, pendingCount, listTotal, anyPayment, unmatched, paidToday, paidWeek] = await Promise.all([
    prisma.cardPayment.findMany({ where: { workspaceId: user.workspaceId, ...NOT_TEST, status: 'CLAIMED', conversationId: null }, orderBy: [{ createdAt: 'desc' }], take: 30, include }),
    page === 1
      ? prisma.cardPayment.findMany({ where: { AND: [listBase, filterWhere, { status: 'CLAIMED' }] }, orderBy: [{ createdAt: 'desc' }], take: 30, include })
      : Promise.resolve([]),
    prisma.cardPayment.findMany({ where: pagedWhere, orderBy: [{ createdAt: 'desc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE, include }),
    prisma.cardPayment.count({ where: pagedWhere }),
    prisma.cardPayment.count({ where: { AND: [listBase, { status: { in: ['PENDING', 'CLAIMED'] } }] } }),
    prisma.cardPayment.count({ where: { AND: [listBase, filterWhere] } }),
    prisma.cardPayment.findFirst({ where: { workspaceId: user.workspaceId, ...NOT_TEST }, select: { id: true } }).then(Boolean),
    // Only deposits close to a payment of their last 12 hours wait for the owner.
    pendingDeposits(user.workspaceId),
    prisma.cardPayment.aggregate({ where: { workspaceId: user.workspaceId, status: 'PAID', paidAt: { gte: dayStart }, ...NOT_TEST }, _sum: { baseAmount: true }, _count: true }),
    prisma.cardPayment.findMany({ where: { workspaceId: user.workspaceId, status: 'PAID', paidAt: { gte: weekStart }, ...NOT_TEST }, select: { paidAt: true, baseAmount: true } }),
  ])
  const totalPages = Math.max(1, Math.ceil(pagedTotal / PAGE_SIZE))
  const rest = [...chatClaims, ...paged]
  // Chat orders: their lines, and once paid whether they reached the WooCommerce store.
  const draftIds = [...new Set([...review, ...rest].flatMap((payment) => (payment.orderDraftId ? [payment.orderDraftId] : [])))]
  const drafts = new Map(
    (draftIds.length
      ? await prisma.orderDraft.findMany({ where: { id: { in: draftIds } }, select: { id: true, items: true, checkoutMode: true, externalOrderNumber: true, storeSyncAt: true, storeSyncError: true } })
      : []
    ).map((draft) => [draft.id, draft]),
  )
  // Who each payment came from: the conversation's customer, their app and last words.
  const conversationIds = [...new Set([...review, ...rest].flatMap((payment) => (payment.conversationId ? [payment.conversationId] : [])))]
  const conversations = new Map(
    (conversationIds.length
      ? await prisma.conversation.findMany({
          where: { id: { in: conversationIds }, workspaceId: user.workspaceId },
          select: {
            id: true,
            channel: true,
            externalId: true,
            contactId: true,
            contact: { select: { cardPayBlockedAt: true, name: true, phone: true, telegramUsername: true, telegramAvatarUrl: true, baleUsername: true, baleAvatarUrl: true, rubikaUsername: true, rubikaAvatarUrl: true, whatsappName: true, whatsappAvatarUrl: true, instagramUsername: true, instagramAvatarUrl: true } },
            messages: { where: { role: 'USER' }, orderBy: { createdAt: 'desc' }, take: 1, select: { content: true } },
          },
        })
      : []
    ).map((conversation) => [conversation.id, conversation]),
  )
  // P3-A: the list in day groups, as the inbox's labels; a chat's claim leads
  // in its own group (R1-A). Keys are Tehran days, so they compare as text.
  const zone = 'Asia/Tehran'
  const dayOf = (date: Date) => DAY_KEY.format(date)
  const today = dayOf(new Date())
  const yesterday = dayOf(new Date(Date.now() - 86_400_000))
  const weekFirstDay = dayOf(new Date(Date.now() - 6 * 86_400_000))
  const monthLabel = new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-US', { month: 'long', year: 'numeric', timeZone: zone })
  const clockLabel = new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-GB', { timeStyle: 'short', timeZone: zone })
  const weekdayLabel = new Intl.DateTimeFormat(fa ? 'fa-IR' : 'en-GB', { weekday: 'long', timeZone: zone })
  const dateLabel = new Intl.DateTimeFormat(fa ? 'fa-IR-u-ca-persian' : 'en-GB', { day: 'numeric', month: 'long', timeZone: zone })
  const placeOf = (payment: (typeof rest)[number]) => {
    const day = dayOf(payment.createdAt)
    const group = payment.status === 'CLAIMED' && payment.conversationId ? (fa ? 'منتظر تأیید شما' : 'Waiting for you')
      : day === today ? (fa ? 'امروز' : 'Today')
      : day === yesterday ? (fa ? 'دیروز' : 'Yesterday')
      : day >= weekFirstDay ? (fa ? 'این هفته' : 'This week')
      : monthLabel.format(payment.createdAt)
    const when = day === today || day === yesterday ? clockLabel.format(payment.createdAt)
      : day >= weekFirstDay ? weekdayLabel.format(payment.createdAt)
      : dateLabel.format(payment.createdAt)
    return { group, when }
  }
  const rows: PaymentRowData[] = rest.map((payment) => {
    const subject = payment.purpose === 'BOOKING' ? (fa ? 'بیعانهٔ نوبت' : 'Booking deposit') : payment.purpose === 'COURSE' ? (fa ? 'ثبت‌نام دوره' : 'Course seat') : payment.source === 'LINK' && payment.conversationId ? (fa ? 'درخواست پرداخت در گفتگو' : 'Payment request in chat') : (SOURCE[payment.source] ?? SOURCE.LINK)[fa ? 0 : 1]
    const draft = payment.orderDraftId ? drafts.get(payment.orderDraftId) : undefined
    const conversation = payment.conversationId ? conversations.get(payment.conversationId) : undefined
    const contact = conversation?.contact
    const name = conversation
      ? contactDisplayName({
          name: contact?.name ?? payment.customerName,
          phone: contact?.phone,
          handle: contact ? channelHandleFor({ channel: conversation.channel, ...contact }) : null,
          channel: conversation.channel,
          channelId: conversation.externalId,
          anonymousLabel: fa ? 'مشتری' : 'Customer',
          visitorSeed: conversation.contactId ?? conversation.externalId ?? conversation.id,
          locale,
        })
      : null
    const avatar = conversation
      ? contactAvatarSrc({ contactId: conversation.contactId, channel: conversation.channel, rawUrl: contact ? channelAvatarFor({ channel: conversation.channel, ...contact }) : null })
      : null
    // D-8: a site or chat-link visitor with no name gets the inbox's letter picture.
    const visitor = conversation && !avatar
      ? visitorIdentity({ channel: conversation.channel, name: contact?.name, phone: contact?.phone, seed: conversation.contactId ?? conversation.externalId ?? conversation.id, locale })
      : null
    const lastMessage = conversation?.messages[0]?.content?.replace(/\[\[[^\]]*\]\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 90) || null
    const storeOrder = draft && draft.checkoutMode === 'CARD_TRANSFER' && payment.status === 'PAID' && (draft.externalOrderNumber || draft.storeSyncAt || draft.storeSyncError)
      ? { number: draft.externalOrderNumber, queued: !draft.externalOrderNumber && Boolean(draft.storeSyncAt), error: draft.storeSyncError }
      : null
    return {
      id: payment.id,
      reference: payment.reference,
      status: payment.status,
      confirmedBy: payment.confirmedBy,
      source: payment.source,
      subject,
      title: (payment.description ? panelName(payment.description, locale) : '') || payment.customerName || name || subject,
      customerName: payment.customerName,
      baseAmount: payment.baseAmount,
      payAmount: payment.payAmount,
      partialAmount: payment.partialAmount,
      overpaidAmount: payment.overpaidAmount,
      customerBlocked: conversation?.contactId ? Boolean(contact?.cardPayBlockedAt) : null,
      bankKey: payment.card.bankKey,
      last4: payment.card.last4,
      siteName: payment.site?.name ?? null,
      createdAt: payment.createdAt.toISOString(),
      claimedAt: payment.claimedAt?.toISOString() ?? null,
      paidAt: payment.paidAt?.toISOString() ?? null,
      resolvedAt: payment.resolvedAt?.toISOString() ?? null,
      expiresAt: payment.expiresAt.toISOString(),
      payUrl: payPageUrl(payment.authority),
      conversation: conversation && name
        ? {
            id: conversation.id,
            name,
            channel: conversation.channel,
            avatar,
            letter: visitor ? { initial: visitor.initial, tone: visitor.tone } : null,
            lastMessage,
          }
        : null,
      items: draft ? draftPayItems(draft.items) : readPayItems(payment.items),
      storeOrder,
      ...placeOf(payment),
    }
  })
  const hasCard = overview.cards.some((card) => card.active)
  const cap = overview.usage.cap
  const dayLabels = Array.from({ length: TREND_DAYS }, (_, index) => {
    const ago = TREND_DAYS - 1 - index
    return ago === 0 ? (fa ? 'امروز' : 'Today') : fa ? `${ago.toLocaleString('fa-IR')} روز پیش` : `${ago}d ago`
  })
  const tiles = [
    {
      label: fa ? 'دریافتی ۲۴ ساعت اخیر' : 'Received in 24 hours', icon: TrendingUp, tint: 'bg-emerald-50 text-emerald-700', stroke: '#059669',
      value: (paidToday._sum.baseAmount ?? 0).toLocaleString(numbers), unit: fa ? 'تومان' : 'Toman',
      hint: paidToday._count ? (fa ? `${paidToday._count.toLocaleString(numbers)} پرداخت` : `${paidToday._count} payments`) : (fa ? 'هنوز پرداختی نیامده' : 'No payment yet'),
      // Rials, so the hover chip reads tomans.
      series: dailySeries(paidWeek, (row) => row.baseAmount * 10), format: 'irr' as const, bar: null,
    },
    {
      label: fa ? 'پرداخت این ماه' : 'Payments this month', icon: WalletCards, tint: 'bg-amber-50 text-amber-700', stroke: '#d97706',
      value: overview.usage.used.toLocaleString(numbers), unit: cap == null ? '' : (fa ? `از ${cap.toLocaleString(numbers)}` : `of ${cap}`),
      hint: cap == null ? (fa ? 'بدون سقف در پلن شما' : 'No limit on your plan') : (fa ? 'سقف پلن شما' : 'Your plan’s limit'),
      series: dailySeries(paidWeek, () => 1), format: 'number' as const, bar: cap ? Math.min(100, Math.round((overview.usage.used / cap) * 100)) : null,
    },
  ]
  const locked = !overview.platformEnabled ? 'platform' as const : !hasCard ? 'card' as const : null
  const waiting = review.length > 0 || unmatched.length > 0
  const pageHref = (target: number) => {
    const params = new URLSearchParams()
    if (query) params.set('q', query)
    if (filter !== 'all') params.set('f', filter)
    if (target > 1) params.set('page', String(target))
    const search = params.toString()
    return search ? `/payments?${search}` : '/payments'
  }
  // A page past the end (payments deleted, an old link) goes to the last one.
  if (page > totalPages) redirect(pageHref(totalPages))
  const countLabel = (count: number) => (fa ? `${count.toLocaleString(numbers)} پرداخت` : `${count} payments`)
  const bulkDelete = (square?: boolean) => (
    <BulkDeleteMenu
      endpoint="/api/payments/bulk"
      undoKind="payment"
      entityLabel={fa ? 'تراکنش' : 'payments'}
      iconOnly
      // Phones: the 46px square beside the search, the shape of the conversations filter button.
      triggerClassName={square ? 'spatial-press inline-flex size-[2.875rem] shrink-0 items-center justify-center rounded-control border border-[rgba(var(--ink-rgb),0.09)] bg-[var(--bg-elevated)] text-[var(--danger-ink)] shadow-[0_1px_2px_rgba(17,17,17,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]' : undefined}
      options={[
        { scope: 'closed', label: fa ? 'حذف تراکنش‌های ناموفق' : 'Delete failed payments', hint: fa ? 'منقضی، لغوشده یا ردشده' : 'Expired, withdrawn or rejected' },
        { scope: 'older_90d', label: fa ? 'حذف تراکنش‌های قدیمی‌تر از سه ماه' : 'Delete payments older than 3 months', hint: fa ? 'ساخته‌شده بیش از ۹۰ روز پیش' : 'Created more than 90 days ago' },
        { scope: 'all', label: fa ? 'حذف همهٔ تراکنش‌های بسته‌شده' : 'Delete every closed payment', hint: fa ? 'پرداخت‌شده‌ها هم؛ باز‌ها می‌مانند' : 'Paid ones too; open ones stay' },
      ]}
      extraWarning={fa
        ? 'پرداخت‌های باز (در انتظار واریز یا بررسی) حذف نمی‌شوند و پرداخت‌شده‌ها از آمار درآمد هم بیرون می‌روند'
        : 'Open payments (waiting for a transfer or your review) are kept, and paid ones also leave the revenue figures'}
    />
  )

  return (
    <PaymentsShell
      active="payments"
      overview={overview}
      locale={locale}
      // P7: on phones the count sits under the title.
      mobileSummary={!query && filter === 'all' && listTotal ? countLabel(listTotal) : undefined}
      action={<NewPaymentButton locked={locked} />}
    >
      <LiveRefreshProbe resource="payments" initialVersion={await pageLiveVersion('payments', user.workspaceId)} />
      <div className="flex flex-col gap-4 sm:gap-5">
      {/* P6-A: the two figures and what waits for a decision share one row
          from 1280px (two tiles, then the review card under them, from
          1024px). Phones: the review rows lead, and while something waits
          the figures sit under them as one card of two halves. */}
      <section className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.6fr)] xl:items-stretch">
        {tiles.map((tile) => {
          const Icon = tile.icon
          return (
            <div key={tile.label} className={cn('spatial-surface flex min-w-0 flex-col rounded-card p-3 shadow-[var(--elev-1)] sm:p-4', waiting && 'max-lg:hidden')}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] leading-5 text-[var(--text-muted)] sm:text-[13px]">{tile.label}</p>
                <span className={cn('hidden size-8 shrink-0 place-items-center rounded-xl sm:grid', tile.tint)}><Icon className="size-4" aria-hidden /></span>
              </div>
              <p className="mt-1 flex flex-wrap items-baseline gap-x-1 sm:mt-2">
                <span className="text-[18px] font-extrabold tabular-nums leading-7 text-[var(--text-primary)] sm:text-[28px] sm:leading-9">{tile.value}</span>
                {tile.unit ? <span className="text-[12px] text-[var(--text-muted)] sm:text-[13px]">{tile.unit}</span> : null}
              </p>
              {tile.bar != null ? (
                <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--bg-muted)]"><span className="block h-full rounded-full bg-[#8a6300]" style={{ width: `${tile.bar}%` }} /></span>
              ) : null}
              <p className="mt-1 text-[12px] leading-5 text-[var(--text-muted)] sm:text-xs">{tile.hint}</p>
              <div className="-mx-1 mt-auto h-8 pt-1.5 sm:h-10" title={fa ? 'روند ۷ روز اخیر' : 'Last 7 days'}>
                <Sparkline data={tile.series} color={tile.stroke} height={30} fluid labels={dayLabels} valueFormat={tile.format} />
              </div>
            </div>
          )
        })}

        {waiting && (
          // Phones while something waits: the two figures as one card of two
          // even halves, always shown (no line that opens them).
          <div className="spatial-surface col-span-2 grid grid-cols-2 divide-x divide-[var(--border-subtle)] rounded-card shadow-[var(--elev-1)] lg:hidden rtl:divide-x-reverse">
            {tiles.map((tile) => (
              <div key={tile.label} className="grid min-w-0 grid-rows-[auto_auto_1.5rem_auto] px-3.5 py-3">
                <p className="truncate text-[12px] leading-5 text-[var(--text-muted)]">{tile.label}</p>
                <p className="mt-0.5 truncate text-[18px] font-extrabold tabular-nums leading-7 text-[var(--text-primary)]">{tile.value}{tile.unit ? <span className="ms-1 text-[12px] font-normal text-[var(--text-muted)]">{tile.unit}</span> : null}</p>
                {tile.bar != null ? (
                  <span className="block h-1.5 self-center overflow-hidden rounded-full bg-[var(--bg-muted)]"><span className="block h-full rounded-full bg-[#8a6300]" style={{ width: `${tile.bar}%` }} /></span>
                ) : (
                  <div className="-mx-1 self-center">
                    <Sparkline data={tile.series} color={tile.stroke} height={22} fluid labels={dayLabels} valueFormat={tile.format} />
                  </div>
                )}
                <p className="mt-0.5 truncate text-[12px] leading-5 text-[var(--text-muted)]">{tile.hint}</p>
              </div>
            ))}
          </div>
        )}

        {waiting && (
          // Phones: the rows alone, as the strip over the conversations inbox.
          <section aria-label={fa ? 'منتظر تصمیم شما' : 'Waiting for your decision'} className="spatial-surface col-span-2 max-lg:order-first overflow-hidden rounded-card shadow-[var(--elev-1)] xl:col-span-1">
            <header className="hidden flex-wrap items-center gap-x-2.5 gap-y-0.5 px-4 pb-2.5 pt-3.5 sm:px-5 md:flex">
              <h2 className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'منتظر تصمیم شما' : 'Waiting for your decision'}</h2>
              <span className="num-center inline-grid h-[22px] min-w-[22px] place-items-center rounded-full bg-amber-50 px-1.5 text-[12px] font-bold tabular-nums text-amber-700 ring-1 ring-inset ring-amber-200">{(review.length + unmatched.length).toLocaleString(numbers)}</span>
              <p className="ms-auto text-[12px] leading-5 text-[var(--text-muted)]">{fa ? 'تا تصمیم شما، به مشتری نمی‌گوییم پرداخت تأیید شده است.' : 'Until you decide, the customer is not told the payment is confirmed.'}</p>
            </header>
            <ul className="divide-y divide-[var(--border-subtle)] md:border-t md:border-[var(--border-subtle)]">
              {review.map((payment) => {
                const conversation = payment.conversationId ? conversations.get(payment.conversationId) : undefined
                const contact = conversation?.contact
                const name = payment.customerName || (conversation
                  ? contactDisplayName({
                      name: contact?.name,
                      phone: contact?.phone,
                      handle: contact ? channelHandleFor({ channel: conversation.channel, ...contact }) : null,
                      channel: conversation.channel,
                      channelId: conversation.externalId,
                      anonymousLabel: fa ? 'مشتری' : 'Customer',
                      locale,
                    })
                  : (fa ? 'مشتری' : 'Customer'))
                const avatar = conversation
                  ? contactAvatarSrc({ contactId: conversation.contactId, channel: conversation.channel, rawUrl: contact ? channelAvatarFor({ channel: conversation.channel, ...contact }) : null })
                  : null
                return (
                  <PaymentReviewRow
                    key={payment.id}
                    locale={locale}
                    name={name}
                    avatar={avatar}
                    conversationId={payment.conversationId}
                    customerBlocked={conversation?.contactId ? Boolean(contact?.cardPayBlockedAt) : null}
                    payment={{
                      id: payment.id,
                      code: displayOrderCode(payment.reference),
                      payAmount: payment.payAmount,
                      bankKey: payment.card.bankKey,
                      last4: payment.card.last4,
                      customerName: payment.customerName,
                      claimedAt: (payment.claimedAt ?? payment.createdAt).toISOString(),
                    }}
                  />
                )
              })}
              {unmatched.map(({ sms, candidates }) => (
                <UnmatchedDepositRow
                  key={sms.id}
                  smsId={sms.id}
                  amount={sms.amount}
                  receivedAt={sms.receivedAt.toISOString()}
                  // Rows stored before escaped line breaks were read still carry a literal «\n».
                  smsText={sms.text.replace(/\\n/g, '\n')}
                  suggestions={candidates.map((payment) => {
                    const fit = depositFit(sms.amount, payment.payAmount)
                    const gap = sms.amount != null && sms.amount !== payment.payAmount ? depositGapLabel(sms.amount, payment.payAmount, locale) : null
                    const hint = !gap ? null
                      : fit.kind === 'SHORT' ? (fa ? `${gap}؛ بقیه از مشتری خواسته می‌شود` : `${gap}; the rest is asked for`)
                      : fa ? `${gap}؛ تأیید می‌شود` : `${gap}; it is confirmed`
                    return { id: payment.id, label: `#${displayOrderCode(payment.reference)}`, name: payment.customerName, amount: money(payment.payAmount), hint, short: fit.kind === 'SHORT' }
                  })}
                />
              ))}
            </ul>
          </section>
        )}
      </section>
      {overview.usage.reached && (
        <p role="status" className="rounded-card border border-amber-200 bg-amber-50 p-3.5 text-sm leading-7 text-amber-900">
          {fa ? 'سقف پرداخت‌های این ماهِ پلن شما پر شده؛ تا ماه بعد یا ارتقای پلن، سفارش‌های تازه به اپراتور سپرده می‌شوند.' : 'This month’s payment limit of your plan is reached; until next month or an upgrade, new orders go to your operator.'}{' '}
          <Link href="/billing" className="ui-link">{fa ? 'دیدن پلن‌ها' : 'See plans'}</Link>
        </p>
      )}

      {/* P1 / P5-A: phones read like the conversations inbox (search and the
          segmented statuses on the page colour, then the list as its own
          card); from 768px one card like the contacts list: the filter bar,
          then the column table. */}
      {!anyPayment ? (
        <section className="spatial-surface grid justify-items-center gap-1.5 rounded-card px-3 pb-8 pt-7 text-center shadow-[var(--elev-1)]">
          <span className="mb-1 grid size-14 place-items-center rounded-2xl bg-[var(--bg-muted)] text-[var(--text-primary)]"><WalletCards className="size-6" aria-hidden /></span>
          <p className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'هنوز پرداختی نیامده' : 'No payments yet'}</p>
          <p className="max-w-md text-[13px] leading-7 text-[var(--text-secondary)]">{fa ? 'اولین سفارشی که در گفتگو تأیید شود، یا اولین پرداختی که با دکمهٔ «پرداخت تازه» بسازید، این‌جا می‌آید.' : 'The first order confirmed in a conversation, or the first payment you make with «New payment», appears here.'}</p>
          <Link href="/payments/settings" className="mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[var(--border-default)] px-4 text-[13px] font-medium text-[var(--text-primary)] hover:border-[var(--border-hover)]"><Bot className="size-4" aria-hidden />{fa ? 'روش پرداخت ایجنت‌ها' : 'How agents take payment'}</Link>
        </section>
      ) : (
        <section className="py-list" aria-label={fa ? 'پرداخت‌ها' : 'Payments'}>
          <PaymentsSearchForm
            defaultQuery={query}
            defaultFilter={filter === 'all' ? '' : filter}
            filters={FILTERS.map((key) => ({
              key: key === 'all' ? '' : key,
              label: { all: ['همه', 'All'], pending: ['در انتظار', 'Waiting'], paid: ['پرداخت‌شده', 'Paid'], chat: ['از گفتگو', 'From chats'] }[key][fa ? 0 : 1],
              count: key === 'pending' ? pendingCount : null,
              alert: key === 'pending',
            }))}
            labels={{
              search: fa ? 'جستجوی پرداخت‌ها' : 'Search payments',
              placeholder: fa ? 'نام، کد سفارش یا مبلغ…' : 'Name, order code or amount…',
              clear: fa ? 'پاک کردن جستجو' : 'Clear search',
              filter: fa ? 'فیلتر پرداخت‌ها' : 'Filter payments',
            }}
            action={bulkDelete(true)}
            end={<><span className="text-[13px] tabular-nums text-[var(--text-muted)]">{countLabel(listTotal)}</span>{bulkDelete()}</>}
          />
          {rows.length === 0 ? (
            <p className="py-rows-empty">{query ? (fa ? 'پرداختی با این جستجو پیدا نشد.' : 'No payment matches this search.') : (fa ? 'پرداختی با این فیلتر نیست.' : 'No payment matches this filter.')}</p>
          ) : (
            <PaymentsList rows={rows} />
          )}
          {totalPages > 1 ? (
            <div className="py-pages">
              <Pagination page={page} totalPages={totalPages} hasNext={page < totalPages} makeHref={pageHref} summary={<PagerRange page={page} pageSize={PAGE_SIZE} total={pagedTotal} noun={fa ? 'پرداخت' : 'payments'} fa={fa} />} />
            </div>
          ) : null}
        </section>
      )}
      </div>
    </PaymentsShell>
  )
}
