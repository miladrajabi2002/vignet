import { getDashboardModules } from '@/lib/verticals/registry'
import { workspaceCapabilities } from '@/lib/verticals/profile'
import { notFound } from 'next/navigation'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { StoreAccessSettings } from '@/components/agents/store-access-settings'
import { pluginSupportsCheckout } from '@/lib/commerce/checkout-link'
import { findCheckoutIntegration } from '@/lib/commerce/checkout-service'
import { readCheckoutSwitch } from '@/lib/commerce/checkout-switch'

export async function AgentStoreAccess({ agentId }: { agentId: string }) {
  const user = await requireUser()

  const [agent, productCount, orderCount, checkoutIntegration, activeCards] = await Promise.all([
    prisma.agent.findFirst({
      where: { id: agentId, workspaceId: user.workspaceId },
      select: {
        id: true,
        workspace: { select: { businessType: true, businessProfile: true, payGatewayEnabled: true } },
        productAccessEnabled: true,
        orderTrackingEnabled: true,
        orderCaptureEnabled: true,
        restockAlertsEnabled: true,
        payLinkEnabled: true,
        orderUpdatesEnabled: true,
        cartHoldEnabled: true,
        productAccessConfigured: true,
        orderTrackingConfigured: true,
        orderCaptureConfigured: true,
        payLinkConfigured: true,
        cardPayEnabled: true,
      },
    }),
    prisma.product.count({
      where: { workspaceId: user.workspaceId, active: true },
    }),
    prisma.storeOrder.count({
      where: { workspaceId: user.workspaceId },
    }),
    findCheckoutIntegration(user.workspaceId),
    prisma.payCard.count({ where: { workspaceId: user.workspaceId, active: true, deletedAt: null } }),
  ])
  if (!agent) notFound()
  const checkoutStore = checkoutIntegration.fallback
  if (!getDashboardModules(workspaceCapabilities(agent.workspace)).includes('products')) return null

  // What the agent really does. Defaults for owners who never chose are
  // applied where the data changes (product and order sync, agent creation,
  // a store whose plugin takes payments), never by opening this page.
  const { productAccessEnabled, orderTrackingEnabled, orderCaptureEnabled, payLinkEnabled } = agent
  const checkoutSwitch = checkoutStore ? readCheckoutSwitch(checkoutStore.capabilities) : null

  return (
    <section id="store-access" className="scroll-mt-28">
    <StoreAccessSettings
      agentId={agent.id}
      initialProductAccessEnabled={productAccessEnabled}
      initialOrderTrackingEnabled={orderTrackingEnabled}
      initialOrderCaptureEnabled={orderCaptureEnabled}
      initialRestockAlertsEnabled={agent.restockAlertsEnabled}
      initialPayLinkEnabled={payLinkEnabled}
      initialCardPayEnabled={agent.cardPayEnabled}
      gatewayReady={agent.workspace.payGatewayEnabled && activeCards > 0}
      initialOrderUpdatesEnabled={agent.orderUpdatesEnabled}
      initialCartHoldEnabled={agent.cartHoldEnabled}
      checkoutStore={checkoutStore ? { host: checkoutStore.storeUrl.replace(/^https?:\/\//, '').replace(/\/$/, ''), ready: pluginSupportsCheckout(checkoutStore.pluginVersion), checkoutSwitch: checkoutSwitch && { on: checkoutSwitch.on, at: checkoutSwitch.at } } : null}
      productCount={productCount}
      orderCount={orderCount}
    />
    </section>
  )
}
