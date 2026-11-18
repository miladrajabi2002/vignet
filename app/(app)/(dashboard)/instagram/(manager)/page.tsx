import { ChannelsTabs } from '@/components/integrations/channels-tabs'
import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import AgentInstagramPage from '@/app/(app)/(dashboard)/agents/[agentId]/instagram/page'
import { dashboardTitle } from '@/lib/dashboard/page-title'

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
  const agent = await prisma.agent.findFirst({
    where: { workspaceId: user.workspaceId },
    orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
    select: { id: true },
  })

  return (
    <div className="mx-auto max-w-none">
      {/* D-9: the scenarios are a tab of «کانال‌ها». */}
      <div className="mb-4">
        <ChannelsTabs active="instagram" fa={locale !== 'en'} />
      </div>
      {agent ? (
        <AgentInstagramPage
          params={Promise.resolve({ agentId: agent.id })}
          returnTo="/instagram"
          igConnected={sp.ig_connected === '1' || sp.ig_connected === 'true'}
          igError={typeof sp.ig_error === 'string' && sp.ig_error ? sp.ig_error : null}
          initialTab={initialTab}
        />
      ) : (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-8 text-center text-sm text-[var(--text-secondary)]">
          <p>
            {locale === 'fa'
              ? 'برای وصل کردن اینستاگرام، اول یک ایجنت بسازید.'
              : 'Create an agent before connecting Instagram.'}
          </p>
          <Link
            href="/agents/new?business=instagram"
            className="mx-auto mt-4 flex min-h-11 w-fit items-center rounded-xl bg-black px-4 font-semibold text-white"
          >
            {locale === 'fa' ? 'ساخت ایجنت' : 'Create agent'}
          </Link>
        </div>
      )}
    </div>
  )
}
