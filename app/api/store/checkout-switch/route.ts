import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/session'
import { findCheckoutIntegration } from '@/lib/commerce/checkout-service'
import { checkoutSwitchIsStale, probeCheckoutSwitch, readCheckoutSwitch } from '@/lib/commerce/checkout-switch'

export const dynamic = 'force-dynamic'

// One probe per store at a time, and not more often than this when forced.
const lastProbe = new Map<string, number>()
const MIN_GAP_MS = 15_000

/**
 * Ask the connected store whether its plugin accepts payment links from chat.
 * Answers from the stored state while it is fresh; `{force: true}` (the
 * owner's «بررسی دوباره») asks the store again.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 })
  const body = (await req.json().catch(() => null)) as { force?: unknown } | null
  const { integration } = await findCheckoutIntegration(user.workspaceId)
  if (!integration) return NextResponse.json({ state: null, reachable: false })

  const stored = readCheckoutSwitch(integration.capabilities)
  const recent = Date.now() - (lastProbe.get(integration.id) ?? 0) < MIN_GAP_MS
  if (recent || (body?.force !== true && !checkoutSwitchIsStale(stored))) {
    return NextResponse.json({ state: stored, reachable: true })
  }
  lastProbe.set(integration.id, Date.now())
  const state = await probeCheckoutSwitch(integration)
  return NextResponse.json({ state: state ?? stored, reachable: state !== null })
}
