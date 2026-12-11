import Link from 'next/link'
import { AdminSectionTabs } from '@/components/admin/admin-section-tabs'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { Wallet, DollarSign, CheckCircle, XCircle, CreditCard, ChevronLeft } from '@/components/ui/icons'
import {
  PageHeader,
  StatCard,
  Badge,
  EmptyState,
  Th,
  Td,
  TableShell,
  fmtIRR,
  fmtUSD,
  fmtDay,
  AdminPagination,
  FilterPills,
  Toolbar,
} from '@/app/(app)/admin/(dash)/ui'
import { getRevenueKPIs } from '@/lib/admin/revenue'
import { ADMIN_VISIBLE_RELATED_WHERE } from '@/lib/admin/reporting-scope'
import { formatPhone } from '@/lib/phone'
import { AdminFilterSheet } from '@/components/admin/admin-filter-sheet'
import { AdminUsersSearchForm } from '@/components/admin/admin-users-search-form'
import { buttonClass } from '@/components/ui/button-styles'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 30

// ─── BADGE LOOKUPS ────────────────────────────────────────────────

const PLAN_BADGE: Record<
  string,
  { tone: 'muted' | 'info' | 'success' | 'default'; label: string }
> = {
  TRIAL: { tone: 'muted', label: 'آزمایشی' },
  STARTER: { tone: 'info', label: 'استارتر' },
  PRO: { tone: 'success', label: 'حرفه‌ای' },
  BUSINESS: { tone: 'default', label: 'سازمانی' },
}

const GATEWAY_BADGE: Record<string, { tone: 'info' | 'default'; label: string }> = {
  ZARINPAY: { tone: 'info', label: 'زرین‌پال' },
  VIGENTPAY: { tone: 'info', label: 'کارت‌به‌کارت ویجنت' },
  NOWPAYMENTS: { tone: 'default', label: 'کریپتو' },
}

const STATUS_BADGE: Record<
  string,
  { tone: 'success' | 'warning' | 'danger' | 'muted'; label: string }
> = {
  PAID: { tone: 'success', label: 'پرداخت‌شده' },
  PENDING: { tone: 'warning', label: 'در انتظار' },
  FAILED: { tone: 'danger', label: 'ناموفق' },
  EXPIRED: { tone: 'muted', label: 'منقضی' },
}

function PlanBadge({ plan, kind }: { plan: string | null; kind?: string }) {
  if (kind === 'AI_CREDIT' || !plan) {
    return <Badge tone="info">اعتبار هوش مصنوعی</Badge>
  }
  const cfg = PLAN_BADGE[plan] ?? { tone: 'muted' as const, label: plan }
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>
}

function GatewayBadge({ gateway }: { gateway: string }) {
  const cfg = GATEWAY_BADGE[gateway] ?? { tone: 'muted' as const, label: gateway }
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>
}

function StatusBadge({ status }: { status: string }) {
  const cfg = STATUS_BADGE[status] ?? { tone: 'muted' as const, label: status }
  return <Badge tone={cfg.tone}>{cfg.label}</Badge>
}

// ─── PAGE ─────────────────────────────────────────────────────────

export default async function AdminPaymentsPage(
  props: {
    searchParams: Promise<{ q?: string; status?: string; gateway?: string; page?: string }>
  },
) {
  const searchParams = await props.searchParams
  const q = searchParams.q?.trim().slice(0, 120) ?? ''

  // Validate status filter
  const validStatuses = ['PAID', 'PENDING', 'FAILED', 'EXPIRED']
  const status =
    searchParams.status && validStatuses.includes(searchParams.status)
      ? (searchParams.status as 'PAID' | 'PENDING' | 'FAILED' | 'EXPIRED')
      : undefined

  // Validate gateway filter
  const validGateways = ['VIGENTPAY', 'ZARINPAY', 'NOWPAYMENTS']
  const gateway =
    searchParams.gateway && validGateways.includes(searchParams.gateway)
      ? (searchParams.gateway as 'VIGENTPAY' | 'ZARINPAY' | 'NOWPAYMENTS')
      : undefined

  const page = Math.max(1, Number(searchParams.page) || 1)

  // Build the where clause
  const where: Prisma.PaymentWhereInput = {
    ...ADMIN_VISIBLE_RELATED_WHERE,
    ...(q
      ? {
          OR: [
            { id: { contains: q, mode: 'insensitive' } },
            { authority: { contains: q, mode: 'insensitive' } },
            { externalId: { contains: q, mode: 'insensitive' } },
            { workspace: { owner: { name: { contains: q, mode: 'insensitive' } } } },
            { workspace: { owner: { phone: { contains: q } } } },
          ],
        }
      : {}),
  }
  if (status) where.status = status
  if (gateway) where.gateway = gateway

  // Fetch list + KPIs in parallel
  const [payments, kpi] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE + 1,
      include: {
        workspace: {
          select: {
            owner: {
              select: { id: true, name: true, phone: true },
            },
          },
        },
      },
    }),
    getRevenueKPIs(),
  ])

  const hasNext = payments.length > PAGE_SIZE
  const items = hasNext ? payments.slice(0, PAGE_SIZE) : payments

  // Build a query-string maker for filter pills + pagination
  const buildHref = (overrides: { status?: string; gateway?: string; page?: string }) => {
    const sp = new URLSearchParams()
    const s = overrides.status !== undefined ? overrides.status : status
    const g = overrides.gateway !== undefined ? overrides.gateway : gateway
    const p = overrides.page !== undefined ? overrides.page : String(page)
    if (s) sp.set('status', s)
    if (g) sp.set('gateway', g)
    if (q) sp.set('q', q)
    if (p && p !== '1') sp.set('page', p)
    const qs = sp.toString()
    return qs ? `/admin/payments?${qs}` : '/admin/payments'
  }

  // When a filter pill changes, reset to page 1 to avoid empty results.
  const statusPills = [
    { label: 'همه', href: buildHref({ status: '', page: '1' }), active: !status },
    { label: 'پرداخت‌شده', href: buildHref({ status: 'PAID', page: '1' }), active: status === 'PAID' },
    { label: 'در انتظار', href: buildHref({ status: 'PENDING', page: '1' }), active: status === 'PENDING' },
    { label: 'ناموفق', href: buildHref({ status: 'FAILED', page: '1' }), active: status === 'FAILED' },
    { label: 'منقضی', href: buildHref({ status: 'EXPIRED', page: '1' }), active: status === 'EXPIRED' },
  ]

  const gatewayPills = [
    { label: 'همه', href: buildHref({ gateway: '', page: '1' }), active: !gateway },
    {
      label: 'کارت‌به‌کارت',
      href: buildHref({ gateway: 'VIGENTPAY', page: '1' }),
      active: gateway === 'VIGENTPAY',
    },
    {
      label: 'زرین‌پال',
      href: buildHref({ gateway: 'ZARINPAY', page: '1' }),
      active: gateway === 'ZARINPAY',
    },
    {
      label: 'کریپتو',
      href: buildHref({ gateway: 'NOWPAYMENTS', page: '1' }),
      active: gateway === 'NOWPAYMENTS',
    },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        collapse
        title="فاکتورها و پرداخت‌ها"
        subtitle="تاریخچه تمام پرداخت‌های پلتفرم"
        icon={CreditCard}
      />
      <AdminSectionTabs section="finance" />

      {/* Live search + adaptive filters */}
      <Toolbar className="flex-wrap">
        <AdminUsersSearchForm
          defaultQuery={q}
          placeholder="جستجوی کاربر، شناسه یا کد پرداخت…"
          ariaLabel="جستجوی پرداخت‌ها"
          basePath="/admin/payments"
        />
        <div className="hidden min-w-0 flex-wrap items-center justify-end gap-2 md:flex">
          <FilterPills options={statusPills} />
          <FilterPills options={gatewayPills} />
        </div>
        <div className="md:hidden">
          <AdminFilterSheet
            title="فیلتر پرداخت‌ها"
            description="وضعیت و درگاه پرداخت را انتخاب کنید"
            groups={[
              { label: 'وضعیت', options: statusPills },
              { label: 'درگاه', options: gatewayPills },
            ]}
            activeCount={(status ? 1 : 0) + (gateway ? 1 : 0)}
            clearHref={q ? `/admin/payments?q=${encodeURIComponent(q)}` : '/admin/payments'}
          />
        </div>
      </Toolbar>

      {/* KPI row */}
      <div className="grid grid-cols-2 gap-3 min-[1380px]:grid-cols-4">
        <StatCard
          label="درآمد کل (تومان)"
          value={fmtIRR(kpi.totalIRR)}
          icon={<Wallet className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="درآمد کل (دلار)"
          value={fmtUSD(kpi.totalUSD)}
          icon={<DollarSign className="h-5 w-5" />}
          tone="info"
        />
        <StatCard
          label="پرداخت‌های موفق"
          value={kpi.paidCount}
          icon={<CheckCircle className="h-5 w-5" />}
          tone="success"
        />
        <StatCard
          label="پرداخت‌های ناموفق"
          value={kpi.failedCount}
          icon={<XCircle className="h-5 w-5" />}
          tone="danger"
        />
      </div>

      {/* Table */}
      {items.length === 0 ? (
        <EmptyState icon={<CreditCard className="h-8 w-8" />}>پرداختی برای نمایش نیست</EmptyState>
      ) : (
        <>
        <div className="grid gap-3 md:hidden">
          {items.map((payment) => {
            const user = payment.workspace.owner
            return (
              <article key={payment.id} className="admin-record">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-[var(--text-primary)]">
                      {user ? (user.name || formatPhone(user.phone, 'fa')) : 'کاربر نامشخص'}
                    </p>
                    <p dir="ltr" className="mt-1 truncate text-start text-[12px] text-[var(--text-muted)]">#{payment.id}</p>
                  </div>
                  <StatusBadge status={payment.status} />
                </div>
                <dl className="admin-record-facts">
                  <div><dt>مبلغ</dt><dd className="font-bold tabular-nums text-[var(--text-primary)]">{payment.currency === 'IRR' ? fmtIRR(payment.amount) : fmtUSD(payment.amount)}</dd></div>
                  <div><dt>تاریخ</dt><dd className="font-medium text-[var(--text-secondary)]">{fmtDay(payment.createdAt)}</dd></div>
                  <div><dt>پلن / نوع</dt><dd><PlanBadge plan={payment.plan} kind={payment.kind} /></dd></div>
                  <div><dt>درگاه</dt><dd><GatewayBadge gateway={payment.gateway} /></dd></div>
                </dl>
                <div className="mt-3 flex items-center justify-between gap-3">
                  {user ? <Link href={`/admin/users/${user.id}`} className="ui-link">پروفایل کاربر</Link> : <span />}
                  <Link href={`/admin/payments/${payment.id}`} className={buttonClass('secondary', 'sm', 'min-h-11 text-[var(--text-primary)]')}>جزئیات پرداخت</Link>
                </div>
              </article>
            )
          })}
        </div>
        <div className="hidden md:block">
        <TableShell>
          <thead>
            <tr>
              <Th>کاربر</Th>
              <Th>پلن</Th>
              <Th>درگاه</Th>
              <Th>مبلغ</Th>
              <Th>وضعیت</Th>
              <Th>تاریخ ایجاد</Th>
              <Th>تاریخ پرداخت</Th>
              <Th>عملیات</Th>
            </tr>
          </thead>
          <tbody>
            {items.map((p) => {
              const user = p.workspace.owner
              return (
              <tr key={p.id}>
                <Td>
                  {user ? (
                    <Link href={`/admin/users/${user.id}`} className="font-medium text-[var(--text-primary)] transition-colors hover:text-[var(--signal-strong)]">
                      {user.name || formatPhone(user.phone, 'fa')}
                    </Link>
                  ) : (
                    <span className="text-[var(--text-muted)]">—</span>
                  )}
                </Td>
                <Td>
                  <PlanBadge plan={p.plan} kind={p.kind} />
                </Td>
                <Td>
                  <GatewayBadge gateway={p.gateway} />
                </Td>
                <Td className="font-medium tabular-nums">
                  {p.currency === 'IRR' ? fmtIRR(p.amount) : fmtUSD(p.amount)}
                </Td>
                <Td>
                  <StatusBadge status={p.status} />
                </Td>
                <Td className="text-[var(--text-muted)]">{fmtDay(p.createdAt)}</Td>
                <Td className="text-[var(--text-muted)]">{p.paidAt ? fmtDay(p.paidAt) : '—'}</Td>
                <Td>
                  <Link
                    href={`/admin/payments/${p.id}`}
                    className="ui-link"
                  >
                    جزئیات
                    <ChevronLeft aria-hidden />
                  </Link>
                </Td>
              </tr>
              )
            })}
          </tbody>
        </TableShell>
        </div>
        </>
      )}

      <AdminPagination
        page={page}
        hasNext={hasNext}
        makeHref={(p) => buildHref({ page: String(p) })}
      />
    </div>
  )
}
