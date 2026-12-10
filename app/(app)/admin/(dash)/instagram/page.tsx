import Link from 'next/link'
import { Camera, ExternalLink } from '@/components/ui/icons'
import type { InstagramAccessStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { formatPhone } from '@/lib/phone'
import { readBusinessProfile } from '@/lib/verticals/profile'
import { InstagramRequestActions } from '@/components/admin/instagram-request-actions'
import { INSTAGRAM_TESTER_STEPS } from '@/lib/instagram/access-shared'
import { instagramApprovalRequired } from '@/lib/instagram/access'
import type { InstagramOAuthConfig } from '@/lib/instagram/config'
import { Badge, EmptyState, PageHeader, Panel, fa, fmtDate } from '../ui'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'ثبت پیج اینستاگرام | پنل مالک' }

/**
 * Pages waiting to be added to the Meta app's Instagram testers (while the
 * app review is pending). Add the page under App Roles → Instagram Testers,
 * then press «ثبت شد»: the owner is told to accept the invite and the
 * connect button opens for them (lib/instagram/access.ts).
 */
export default async function AdminInstagramPage() {
  const select = {
    id: true,
    username: true,
    status: true,
    requestedAt: true,
    approvedAt: true,
    workspace: {
      select: {
        id: true,
        name: true,
        businessType: true,
        businessProfile: true,
        onboardingCompleted: true,
        owner: { select: { id: true, name: true, phone: true, email: true } },
      },
    },
  } as const
  const [pending, corrections, approved] = await Promise.all([
    prisma.instagramAccessRequest.findMany({ where: { status: 'PENDING' }, orderBy: { requestedAt: 'asc' }, take: 200, select }),
    prisma.instagramAccessRequest.findMany({ where: { status: 'NEEDS_CORRECTION' }, orderBy: { requestedAt: 'desc' }, take: 200, select }),
    prisma.instagramAccessRequest.findMany({
      where: { status: 'APPROVED' },
      orderBy: { approvedAt: 'desc' },
      take: 30,
      select: {
        ...select,
        workspace: {
          select: {
            ...select.workspace.select,
            agents: {
              select: {
                channels: { where: { type: 'INSTAGRAM', active: true }, select: { config: true } },
              },
            },
          },
        },
      },
    }),
  ])

  return (
    <div className="space-y-5">
      <PageHeader
        title="ثبت پیج اینستاگرام"
        icon={Camera}
        subtitle={pending.length ? `${fa(pending.length)} پیج منتظر ثبت در App Roles` : 'پیجی منتظر ثبت نیست'}
      />

      {!instagramApprovalRequired() && (
        <p className="rounded-card border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] leading-6 text-amber-900">
          INSTAGRAM_ACCESS_APPROVAL=off است: همه بدون تأیید می‌توانند وصل شوند و این فهرست فقط برای پیگیری است.
        </p>
      )}

      <Panel title="منتظر ثبت" subtitle="اول پیج را در اپ متا ← App Roles ← Instagram Testers اضافه کنید، بعد «ثبت شد» را بزنید تا به کاربر اعلان برود.">
        {pending.length ? (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {pending.map((row) => <RequestRow key={row.id} row={row} />)}
          </ul>
        ) : (
          <EmptyState icon={<Camera />}>درخواست تازه‌ای نیست. وقتی کاربری آیدی پیجش را بفرستد، این‌جا و در اعلان‌ها می‌آید.</EmptyState>
        )}
      </Panel>

      {corrections.length > 0 && (
        <Panel title="منتظر اصلاح کاربر" subtitle="وقتی کاربر آیدی درست را بفرستد، درخواست دوباره در صف ثبت می‌آید.">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {corrections.map((row) => <RequestRow key={row.id} row={row} />)}
          </ul>
        </Panel>
      )}

      <Panel title="کاربر بعد از «ثبت شد» این مراحل را می‌بیند">
        <ol className="space-y-1.5">
          {INSTAGRAM_TESTER_STEPS.map((step, index) => (
            <li key={step.en} className="flex items-start gap-3 rounded-control bg-[var(--bg-surface)] px-3.5 py-2.5 text-[13px] leading-6 text-[var(--text-secondary)]">
              <span className="num-center mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md bg-[#111] text-[12px] font-bold text-white">{fa(index + 1)}</span>
              <span className="min-w-0 flex-1">{step.fa}</span>
            </li>
          ))}
        </ol>
      </Panel>

      {approved.length > 0 && (
        <Panel title="ثبت‌شده‌های اخیر">
          <ul className="divide-y divide-[var(--border-subtle)]">
            {approved.map((row) => {
              const username = row.username.toLowerCase()
              const connected = row.workspace.agents.some(({ channels }) => channels.some(({ config }) => {
                const botUsername = (config as Partial<InstagramOAuthConfig> | null)?.botUsername
                return typeof botUsername === 'string' && botUsername.toLowerCase() === username
              }))
              return <RequestRow key={row.id} row={row} connected={connected} />
            })}
          </ul>
        </Panel>
      )}
    </div>
  )
}

type Row = {
  id: string
  username: string
  status: InstagramAccessStatus
  requestedAt: Date
  approvedAt: Date | null
  workspace: {
    id: string
    name: string
    businessType: string | null
    businessProfile: unknown
    onboardingCompleted: boolean
    owner: { id: string; name: string | null; phone: string | null; email: string | null } | null
  }
}

function RequestRow({ row, connected = false }: { row: Row; connected?: boolean }) {
  const profile = readBusinessProfile(row.workspace.businessProfile, row.workspace.businessType as never)
  const business = profile?.businessName || row.workspace.name
  const owner = row.workspace.owner
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-[16rem]">
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`https://instagram.com/${encodeURIComponent(row.username)}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-sm font-bold text-[var(--text-primary)] hover:underline"
          >
            <bdi dir="ltr">@{row.username}</bdi>
            <ExternalLink className="h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden />
          </a>
          {row.status === 'APPROVED' && <Badge tone="success">{connected ? 'متصل شده' : 'ثبت شد'}</Badge>}
          {row.status === 'NEEDS_CORRECTION' && <Badge tone="warning">نیاز به اصلاح</Badge>}
          {row.status === 'PENDING' && <Badge tone="warning">منتظر ثبت</Badge>}
          {!row.workspace.onboardingCompleted && <Badge tone="muted">در راه‌اندازی</Badge>}
        </div>
        <p className="mt-1 text-[12px] leading-5 text-[var(--text-muted)]">
          {owner ? (
            <Link href={`/admin/users/${owner.id}`} className="font-semibold text-[var(--text-secondary)] hover:underline">{business}</Link>
          ) : business}
          {owner?.name ? ` · ${owner.name}` : ''}
          {owner?.phone ? <> · <bdi dir="ltr">{formatPhone(owner.phone, 'fa')}</bdi></> : owner?.email ? ` · ${owner.email}` : ''}
          {' · '}
          {row.status === 'APPROVED' && row.approvedAt ? `ثبت: ${fmtDate(row.approvedAt)}` : `درخواست: ${fmtDate(row.requestedAt)}`}
        </p>
      </div>
      {row.status === 'PENDING' && (
        <InstagramRequestActions
          key={row.requestedAt.toISOString()}
          requestId={row.id}
          username={row.username}
          requestedAt={row.requestedAt.toISOString()}
        />
      )}
    </li>
  )
}
