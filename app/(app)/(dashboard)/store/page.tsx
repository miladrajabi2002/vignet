import Link from 'next/link'
import { getLocale } from 'next-intl/server'
import { ArrowLeft, Store } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/dashboard/page-header'
import { StoreIntegrationsSection } from '@/components/integrations/store-integrations-section'
import { StoreAccessPrompt } from '@/components/agents/store-access-prompt'
import { paymentMethodLabel } from '@/components/payments/payment-method-label'
import { loadStoreSection } from '@/lib/integrations/store-section'
import { StatusChip } from '@/components/ui/status-chip'
import { CheckoutSwitchNote } from '@/components/payments/checkout-switch-note'
import { findCheckoutIntegration } from '@/lib/commerce/checkout-service'
import { readCheckoutSwitch } from '@/lib/commerce/checkout-switch'
import { pluginSupportsCheckout } from '@/lib/commerce/checkout-link'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('ووکامرس', 'WooCommerce')

export const dynamic = 'force-dynamic'

/**
 * The WooCommerce tab: the connection and its sync. What each agent may do
 * with the store, and how its chat orders are paid, is set on the agent's
 * «فروش» tab; this page shows where each agent stands and links there.
 */
export default async function StorePage() {
  const user = await requireUser()
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
  const fa = locale === 'fa'
  const [section, agents, checkout] = await Promise.all([
    loadStoreSection(user.workspaceId),
    prisma.agent.findMany({ where: { workspaceId: user.workspaceId }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, productAccessEnabled: true, orderCaptureEnabled: true, cardPayEnabled: true, payLinkEnabled: true }, take: 12 }),
    findCheckoutIntegration(user.workspaceId),
  ])
  const checkoutStore = checkout.fallback
  const checkoutSwitch = checkoutStore ? readCheckoutSwitch(checkoutStore.capabilities) : null
  const checkoutHost = checkoutStore ? checkoutStore.storeUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : null
  const primaryAgent = agents[0] ?? null
  const connected = section.integrations.some((integration) => integration.type === 'WOOCOMMERCE')
  const store = section.integrations[0] ?? null
  const storeLive = store ? Boolean(store.connectedAt || store.lastWebhookAt || store.lastSyncAt) : false
  const storeHost = store ? store.storeUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '') : null
  // The header answers "is my store connected?" before anything else.
  const headerChip = !store ? null : !store.active
    ? <StatusChip tone="neutral">{fa ? 'متوقف' : 'Paused'}</StatusChip>
    : !storeLive
      ? <StatusChip tone="neutral" dot>{fa ? 'منتظر افزونه' : 'Waiting'}</StatusChip>
      : store.lastSyncStatus === 'error'
        ? <StatusChip tone="danger" dot>{fa ? 'خطای همگام‌سازی' : 'Sync error'}</StatusChip>
        : <StatusChip tone="ok" dot>{fa ? 'متصل' : 'Connected'}</StatusChip>

  return (
    <div className="mx-auto max-w-none space-y-5 sm:space-y-6">
      <PageHeader
        icon={Store}
        title={fa ? 'ووکامرس' : 'WooCommerce'}
        subtitle={storeHost
          ? <><span dir="ltr">{storeHost}</span>{fa ? ' · اتصال، همگام‌سازی و فروش در گفتگو' : ' · connection, sync and in-chat selling'}</>
          : (fa ? 'اتصال، همگام‌سازی محصول و سفارش، و فروش در گفتگو' : 'Connection, product and order sync, and in-chat selling')}
        actions={headerChip}
        // The store's own colour on the tab icon; phones drop the tile so the title keeps its width.
        className="[&_.page-header-icon]:border-[rgba(127,84,179,0.2)] [&_.page-header-icon]:bg-[#f2edf9] [&_.page-header-icon]:text-[#7f54b3] max-sm:[&_.page-header-icon]:hidden"
      />

      {/* A connected store whose access the owner has not chosen yet. */}
      {section.storeAccessChoice.pending && <StoreAccessPrompt initial={section.storeAccessChoice} />}

      <StoreIntegrationsSection
        integrations={section.integrations}
        planLimits={section.planLimits}
        storeAccessHref={primaryAgent ? `/agents/${primaryAgent.id}/catalog` : null}
        locale={locale}
      />

      {connected && agents.length > 0 && (
        <section className="spatial-surface rounded-card p-4 sm:p-5" aria-labelledby="store-agents-title">
          <h2 id="store-agents-title" className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'فروش در گفتگو' : 'Selling in chat'}</h2>
          <p className="mt-1 max-w-3xl text-[13px] leading-6 text-[var(--text-secondary)]">
            {fa
              ? 'دسترسی هر ایجنت به محصولات و روش پرداخت سفارش‌ها در بخش «فروش» همان ایجنت تنظیم می‌شود.'
              : 'Each agent’s product access and payment method are set on its «Sales» tab.'}
          </p>
          {checkoutStore && checkoutHost && pluginSupportsCheckout(checkoutStore.pluginVersion) && (
            <CheckoutSwitchNote host={checkoutHost} initial={checkoutSwitch && { on: checkoutSwitch.on, at: checkoutSwitch.at }} className="mt-2" />
          )}
          <ul className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
            {agents.map((agent) => (
              <li key={agent.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
                <span className="min-w-0 flex-1 text-[13px] font-bold text-[var(--text-primary)]">{agent.name}</span>
                <span className="text-[13px] text-[var(--text-secondary)]">
                  {agent.productAccessEnabled ? paymentMethodLabel(agent, fa) : (fa ? 'به محصولات دسترسی ندارد' : 'No product access')}
                </span>
                <Link href={`/agents/${agent.id}/catalog`} className="inline-flex min-h-10 items-center gap-1 text-[13px] font-bold underline-offset-4 hover:underline">
                  {fa ? 'تنظیم فروش' : 'Sales settings'}
                  <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
