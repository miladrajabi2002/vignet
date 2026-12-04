import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { InstagramAccessGate } from '@/components/channels/instagram-access-gate'
import AgentInstagramPage from '@/app/(app)/(dashboard)/agents/[agentId]/instagram/page'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { ChannelsTabs } from '@/components/integrations/channels-tabs'
import { instagramHasOwnRow } from '@/lib/dashboard/instagram-row'
import { readInstagramAccess } from '@/lib/instagram/access'
import { hasMultipleInstagramAccounts, instagramChannelFilter } from '@/lib/instagram/accounts'

export const generateMetadata = dashboardTitle('اینستاگرام', 'Instagram')

/**
 * Workspace-level Instagram entry point. The implementation remains agent-backed,
 * while the user stays in the dedicated Instagram workspace.
 *
 * When no IG channel is connected yet, the per-agent page now embeds the
 * connect flow directly, so the operator can connect straight from this tab
 * and is returned here after the OAuth round-trip (?ig_connected=1 /
 * ?ig_error=...).
 */
export default async function InstagramWorkspacePage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}) {
  const user = await requireUser()
  const locale = await getLocale()
  const sp = searchParams ? await searchParams : {}
  // ?tab=STORY|COMMENT|… — the scenario form returns here after a save; the
  // tab is forwarded so the operator lands on the family they worked in.
  const rawTab = (Array.isArray(sp.tab) ? sp.tab[0] : sp.tab)?.toUpperCase()
  const initialTab =
    rawTab === 'STORY' || rawTab === 'COMMENT' || rawTab === 'DIRECT_MESSAGE'
      ? (rawTab as 'STORY' | 'COMMENT' | 'DIRECT_MESSAGE')
      : undefined
  const account = typeof sp.account === 'string' ? sp.account : undefined
  const instagramFilter = hasMultipleInstagramAccounts(user.workspaceId)
    ? { type: 'INSTAGRAM' as const }
    : instagramChannelFilter()
  const defaultAgent = {
    where: { workspaceId: user.workspaceId },
    orderBy: [{ active: 'desc' as const }, { createdAt: 'asc' as const }],
    select: { id: true as const },
  }
  const instagramAgent = {
    ...defaultAgent,
    where: { ...defaultAgent.where, channels: { some: instagramFilter } },
  }
  const selectedAgent = account ? await prisma.agent.findFirst({
    ...instagramAgent,
    where: { ...defaultAgent.where, channels: { some: { ...instagramFilter, id: account } } },
  }) : null
  const agent = selectedAgent ?? await prisma.agent.findFirst(instagramAgent) ?? await prisma.agent.findFirst(defaultAgent)
  const access = agent ? null : await readInstagramAccess(user.workspaceId)
  const createAgent = (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
      <p>
        {locale === 'fa'
          ? 'برای وصل کردن اینستاگرام، اول یک ایجنت بسازید.'
          : 'Create an agent before connecting Instagram.'}
      </p>
      <Link
        href="/agents/new?business=instagram"
        className="mx-auto mt-4 flex min-h-11 w-fit items-center rounded-btn bg-black px-4 font-semibold text-white"
      >
        {locale === 'fa' ? 'ساخت ایجنت' : 'Create agent'}
      </Link>
    </div>
  )

  // SC-A2: under «اتصال‌ها» (no menu row of its own) this page carries the same two tabs.
  const sharedTabs = agent ? !(await instagramHasOwnRow(user.workspaceId)) : false

  return (
    <div className="mx-auto max-w-none">
      {sharedTabs && <div className="mb-4"><ChannelsTabs active="instagram" fa={locale !== 'en'} /></div>}
      {agent ? (
        <AgentInstagramPage
          params={Promise.resolve({ agentId: agent.id })}
          returnTo="/instagram"
          igConnected={sp.ig_connected === '1' || sp.ig_connected === 'true'}
          igError={typeof sp.ig_error === 'string' && sp.ig_error ? sp.ig_error : null}
          initialTab={initialTab}
          searchParams={Promise.resolve(sp)}
        />
      ) : access?.status === 'needs_correction' || access?.status === 'pending' ? (
        <InstagramAccessGate initialAccess={access}>{createAgent}</InstagramAccessGate>
      ) : createAgent}
    </div>
  )
}
