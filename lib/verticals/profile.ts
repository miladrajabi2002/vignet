import { z } from 'zod'
import {
  BUSINESS_TYPES,
  CAPABILITY_KEYS,
  capabilityLabel,
  findCapabilityByLabel,
  legacyCapabilities,
  normalizeCapabilities,
  type CapabilityKey,
} from '@/lib/verticals/registry'
import { storedIntakeSchema, type StoredIntake } from '@/lib/onboarding/business-intake'

export const businessProfileInputSchema = z.object({
  businessType: z.enum(BUSINESS_TYPES),
  businessName: z.string().trim().min(2).max(120),
  /** What the panel and the agent do: stable keys, never display text. */
  capabilities: z.array(z.enum(CAPABILITY_KEYS)).min(1).max(CAPABILITY_KEYS.length),
  /** Free-text notes about the business kept from older profiles. */
  extras: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
  locale: z.enum(['fa', 'en']).default('fa'),
  /** Optional site or Instagram page given during setup. */
  website: z.string().trim().max(300).optional(),
  /** Where the owner is in setup; kept as sent, merged over the stored one. */
  setup: z.lazy(() => setupStateSchema).optional(),
})

export const SITE_PLATFORMS = ['mixin', 'portal', 'woocommerce', 'sazito', 'digify', 'webzi', 'custom', 'builder', 'unknown'] as const
export type SitePlatform = (typeof SITE_PLATFORMS)[number]
/** An Instagram username without the «@»: letters, digits, «.» and «_», up to 30. */
export const INSTAGRAM_HANDLE_RE = /^[A-Za-z0-9._]{1,30}$/
export const SALES_CHANNELS = ['site', 'instagram', 'both', 'none'] as const
export type SalesChannelValue = (typeof SALES_CHANNELS)[number]

/**
 * Setup answers that decide which onboarding steps the owner sees, so a
 * refresh or the return from Instagram's login lands on the same step.
 */
export const setupStateSchema = z.object({
  salesChannel: z.enum(SALES_CHANNELS).optional(),
  /** The owner continued past the introduction video. */
  intro: z.literal('seen').optional(),
  platform: z.enum(SITE_PLATFORMS).optional(),
  site: z.enum(['done', 'skipped']).optional(),
  /**
   * «requested»: the page's username went to support, who add it to the Meta
   * app's testers until the app review is through; the owner then connects
   * from the Instagram tab.
   */
  instagram: z.enum(['skipped', 'requested']).optional(),
  instagramHandle: z.string().regex(INSTAGRAM_HANDLE_RE).optional(),
  /** The owner went past the test chat once; a return resumes at the channels. */
  test: z.enum(['seen']).optional(),
  /**
   * The site address was changed once after a successful read (set by
   * /api/onboarding/read, which then refuses another change). A single
   * value on purpose: setup is merged over the stored one, so the browser
   * can never send it back to "unused".
   */
  siteChange: z.enum(['used']).optional(),
}).strip()

export type SetupState = z.infer<typeof setupStateSchema>

function readSetup(value: unknown): SetupState | undefined {
  const parsed = setupStateSchema.safeParse(value)
  return parsed.success && Object.keys(parsed.data).length ? parsed.data : undefined
}

export type BusinessProfileInput = z.infer<typeof businessProfileInputSchema>

export interface BusinessProfile {
  businessName: string
  capabilities: CapabilityKey[]
  /** Display labels of the capabilities plus any free-text extras. */
  services: string[]
  /** Free-text entries that are not a capability. */
  extras: string[]
  /** Site or Instagram page the owner gave during setup, if any. */
  website?: string
  setup?: SetupState
  /** Answers to «معرفی کسب‌وکار» (setup without a site or page to read). */
  intake?: StoredIntake
}

function readIntake(value: unknown): StoredIntake | undefined {
  const parsed = storedIntakeSchema.safeParse(value)
  return parsed.success ? parsed.data : undefined
}

function dedupe(values: readonly string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)))
}

/** The JSON stored on Workspace.businessProfile. */
export function normalizeBusinessProfile(input: Pick<BusinessProfileInput, 'businessName' | 'capabilities' | 'extras' | 'locale'> & { website?: string; setup?: SetupState; intake?: StoredIntake }) {
  const setup = readSetup(input.setup)
  const intake = readIntake(input.intake)
  const capabilities = normalizeCapabilities(input.capabilities)
  const extras = dedupe(input.extras ?? []).filter((extra) => !findCapabilityByLabel(extra)).slice(0, 12)
  return {
    businessName: input.businessName.trim(),
    capabilities,
    // Labels stay alongside the keys so admin views (and an older build, on
    // rollback) still read a meaningful list.
    services: [...capabilities.map((key) => capabilityLabel(key, input.locale ?? 'fa')), ...extras].slice(0, 16),
    ...(input.website?.trim() ? { website: input.website.trim() } : {}),
    ...(setup ? { setup } : {}),
    ...(intake ? { intake } : {}),
  }
}

/**
 * Read a stored profile. Profiles saved before capabilities were keyed only
 * hold labels; for those the keys are derived from the labels and the
 * business type, reproducing the menu they had (see legacyCapabilities).
 */
export function readBusinessProfile(value: unknown, businessType?: unknown): BusinessProfile | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.businessName !== 'string' || !record.businessName.trim()) return null
  const services = Array.isArray(record.services)
    ? record.services.filter((service): service is string => typeof service === 'string' && Boolean(service.trim()))
    : []
  const keyed = Array.isArray(record.capabilities)
  if (!keyed && !services.length) return null
  const capabilities = keyed
    ? normalizeCapabilities(record.capabilities as unknown[])
    : legacyCapabilities(businessType, services)
  return {
    businessName: record.businessName.trim(),
    capabilities,
    services,
    extras: services.filter((service) => !findCapabilityByLabel(service)),
    ...(typeof record.website === 'string' && record.website.trim() ? { website: record.website.trim() } : {}),
    ...(readSetup(record.setup) ? { setup: readSetup(record.setup) } : {}),
    ...(readIntake(record.intake) ? { intake: readIntake(record.intake) } : {}),
  }
}

/**
 * Capabilities of a workspace row (profile JSON + type), never null. A
 * workspace that never saved a profile keeps what its type used to switch on.
 */
export function workspaceCapabilities(workspace: { businessType?: unknown; businessProfile?: unknown } | null | undefined): CapabilityKey[] {
  return readBusinessProfile(workspace?.businessProfile, workspace?.businessType)?.capabilities
    ?? legacyCapabilities(workspace?.businessType, [])
}
