/**
 * Whether the store's own «پذیرش لینک پرداخت از گفتگو» switch is on in the
 * Vigent WooCommerce plugin. The panel cannot read plugin settings, so it
 * learns the answer three ways and keeps the latest on the integration
 * (`capabilities.checkoutSwitch`, no migration needed):
 *
 * - probe:   a signed call to the plugin's /checkout/capabilities. Every 5.x
 *            plugin answers 403 `vigent_checkout_disabled` when the switch is
 *            off, so this works without a plugin update. Hosts that block
 *            server-to-server requests leave the answer unknown.
 * - runtime: a live quote in a real conversation was accepted or refused.
 * - webhook: plugins that send `X-Vigent-Checkout` with every push.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { STORE_CHECKOUT_DISABLED, StoreApiError, storeCapabilities } from '@/lib/commerce/store-api'

export type CheckoutSwitchSource = 'probe' | 'runtime' | 'webhook'

export interface CheckoutSwitch {
  on: boolean
  at: string
  source: CheckoutSwitchSource
}

/** After this long a stored answer is checked again when the owner looks. */
export const CHECKOUT_SWITCH_STALE_MS = 30 * 60 * 1000

function asObject(value: Prisma.JsonValue | null | undefined): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

export function readCheckoutSwitch(capabilities: Prisma.JsonValue | null | undefined): CheckoutSwitch | null {
  const raw = asObject(capabilities).checkoutSwitch
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const { on, at, source } = raw as Record<string, unknown>
  if (typeof on !== 'boolean' || typeof at !== 'string') return null
  return { on, at, source: source === 'probe' || source === 'runtime' || source === 'webhook' ? source : 'probe' }
}

export function checkoutSwitchIsStale(state: CheckoutSwitch | null, now = Date.now()): boolean {
  if (!state) return true
  const at = Date.parse(state.at)
  return !Number.isFinite(at) || now - at > CHECKOUT_SWITCH_STALE_MS
}

// Live quotes would otherwise write on every order turn.
const recent = new Map<string, { on: boolean; at: number }>()

/** Remember the answer. Never throws: callers are on hot paths. */
export async function recordCheckoutSwitch(integrationId: string, on: boolean, source: CheckoutSwitchSource): Promise<CheckoutSwitch | null> {
  const last = recent.get(integrationId)
  if (source !== 'probe' && last && last.on === on && Date.now() - last.at < 10 * 60 * 1000) return null
  try {
    const state: CheckoutSwitch = { on, at: new Date().toISOString(), source }
    // One key, set in place: other writers of this JSON (the checkout entry
    // URL payment links depend on) run at the same moment and must survive.
    const updated = await prisma.$executeRaw`
      UPDATE "StoreIntegration"
      SET "capabilities" = jsonb_set(
        CASE WHEN jsonb_typeof("capabilities") = 'object' THEN "capabilities" ELSE '{}'::jsonb END,
        '{checkoutSwitch}', ${JSON.stringify(state)}::jsonb, true)
      WHERE "id" = ${integrationId}`
    if (updated === 0) return null
    recent.set(integrationId, { on, at: Date.now() })
    return state
  } catch {
    return null
  }
}

/**
 * Ask the plugin. `null` when the store could not be reached or answered
 * something else (a WAF's 403 is not the plugin's answer).
 */
export async function probeCheckoutSwitch(integration: { id: string; storeUrl: string; webhookSecret: string | null }): Promise<CheckoutSwitch | null> {
  if (!integration.webhookSecret) return null
  try {
    const answer = await storeCapabilities({ storeUrl: integration.storeUrl, webhookSecret: integration.webhookSecret })
    if (!answer || answer.ok !== true) return null
    return recordCheckoutSwitch(integration.id, true, 'probe')
  } catch (error) {
    if (error instanceof StoreApiError && error.message === STORE_CHECKOUT_DISABLED) {
      return recordCheckoutSwitch(integration.id, false, 'probe')
    }
    return null
  }
}

/** `X-Vigent-Checkout: 1|0` on a plugin push; undefined when absent. */
export function checkoutSwitchFromHeaders(req: Request): boolean | undefined {
  const value = req.headers.get('x-vigent-checkout')?.trim()
  return value === '1' ? true : value === '0' ? false : undefined
}
