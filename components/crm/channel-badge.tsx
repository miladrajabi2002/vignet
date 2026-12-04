import type { ChannelType } from '@prisma/client'
import type { ComponentType } from 'react'
// One file per icon: the package barrel declares every Phosphor icon, which
// the build's type-check cannot hold in its default heap.
import { Globe as PhGlobe } from '@phosphor-icons/react/dist/ssr/Globe'
import { InstagramLogo } from '@phosphor-icons/react/dist/ssr/InstagramLogo'
import { LinkSimple } from '@phosphor-icons/react/dist/ssr/LinkSimple'
import { TelegramLogo } from '@phosphor-icons/react/dist/ssr/TelegramLogo'
import { WebhooksLogo } from '@phosphor-icons/react/dist/ssr/WebhooksLogo'
import { WhatsappLogo } from '@phosphor-icons/react/dist/ssr/WhatsappLogo'
import { useLocale } from 'next-intl'
import { BaleIcon } from '@/components/marketing/social-links'
import { CHANNEL_LABELS } from '@/lib/channels/labels'
import { cn } from '@/lib/utils'

export { CHANNEL_LABELS, CHANNEL_LABELS_FA, channelLabel } from '@/lib/channels/labels'

// Line glyphs, still used by the WooCommerce source mark below.
function OutlineGlyph({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  )
}

type ChannelIcon = ComponentType<{ className?: string }>

const solid = (Glyph: typeof PhGlobe, weight: 'fill' | 'bold' = 'fill'): ChannelIcon =>
  function SolidGlyph({ className }) {
    return <Glyph weight={weight} className={className} aria-hidden="true" />
  }

// Rubika's hexagon as a single-colour solid: the three faces of its cube,
// split by a hairline so it still reads as the app at 11px.
function RubikaSolid({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M12 3.07 19.22 7.25 12 11.43 4.78 7.25z" />
      <path d="M4.29 8.11 11.51 12.29v8.36L4.29 16.47z" />
      <path d="M19.71 8.11 12.49 12.29v8.36l7.22 -4.18z" />
    </svg>
  )
}

/**
 * One solid mark per app (Phosphor brand set, plus Bale's own logo and a
 * solid Rubika cube), so every channel reads at the same weight as the
 * panel's solid icons.
 */
const ICONS: Record<ChannelType, ChannelIcon> = {
  WEB_WIDGET: solid(PhGlobe),
  TELEGRAM: solid(TelegramLogo),
  BALE: BaleIcon,
  RUBIKA: RubikaSolid,
  WHATSAPP: solid(WhatsappLogo),
  INSTAGRAM: solid(InstagramLogo),
  API: solid(WebhooksLogo),
  CHAT_LINK: solid(LinkSimple, 'bold'),
}

/** The app as a bare black mark, for dense rows where a labelled chip is noise. */
export function ChannelGlyph({ type, className }: { type: ChannelType; className?: string }) {
  const Icon = ICONS[type]
  const label = CHANNEL_LABELS[type]
  return (
    <span role="img" aria-label={label} title={label} className={cn('inline-flex shrink-0 text-[var(--text-primary)]', className)}>
      <Icon className="h-3.5 w-3.5" />
    </span>
  )
}

const DOT_SIZES = {
  xs: 'h-3.5 w-3.5 [&_svg]:h-[9px] [&_svg]:w-[9px]',
  sm: 'h-[18px] w-[18px] [&_svg]:h-[11px] [&_svg]:w-[11px]',
  md: 'h-[22px] w-[22px] [&_svg]:h-[13px] [&_svg]:w-[13px]',
  lg: 'h-8 w-8 [&_svg]:h-4 [&_svg]:w-4',
  xl: 'h-10 w-10 [&_svg]:h-5 [&_svg]:w-5',
} as const

/**
 * The app as a black mark on a white disc: the one look every channel mark
 * in the panel takes. It stays white in the dark theme too, like the app
 * badges on a phone.
 */
export function ChannelDot({
  type,
  size = 'sm',
  className,
}: {
  type: ChannelType
  size?: keyof typeof DOT_SIZES
  className?: string
}) {
  const Icon = ICONS[type]
  const label = CHANNEL_LABELS[type]
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn(
        'inline-grid shrink-0 place-items-center rounded-full bg-white text-[#111] shadow-[0_0_0_1px_rgba(17,17,17,0.08),0_1px_2px_rgba(17,17,17,0.16)]',
        DOT_SIZES[size],
        className,
      )}
    >
      <Icon />
    </span>
  )
}

/**
 * The app on the corner of a person's avatar (put inside a `relative`
 * wrapper): a white disc with a black mark, cut out of the avatar by a ring
 * in the surface colour.
 */
export function ChannelAvatarMark({ type, size = 'sm', className }: { type: ChannelType; size?: 'xs' | 'sm'; className?: string }) {
  return (
    <ChannelDot
      type={type}
      size={size}
      className={cn(
        'absolute -bottom-0.5 -end-1 shadow-[0_0_0_2px_var(--bg-elevated),0_1px_3px_rgba(17,17,17,0.22)]',
        className,
      )}
    />
  )
}

// App names are brand names, so the badge keeps them in English in both
// panel languages, the way they appear on the customer's phone. White chip,
// black mark, in both themes, like ChannelDot.
export function ChannelBadge({ type, label }: { type: ChannelType; label?: string | null }) {
  const Icon = ICONS[type]
  return (
    <span className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[var(--border-default)] bg-white px-1.5 text-[12px] font-medium leading-none text-[var(--text-secondary)]">
      <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-primary)]" />
      {label || CHANNEL_LABELS[type]}
    </span>
  )
}

/**
 * WooCommerce "plugin" badge — shown on contacts that were imported from a
 * WooCommerce store (via the WordPress plugin sync). Distinct from the
 * ChannelBadge because WooCommerce is not a real-time messenger channel;
 * it's a source/import provenance marker.
 *
 * Matches the WOO_SOURCE_TAG constant in lib/integrations/woocommerce.ts.
 * Keep the tag value in sync.
 */
export const WOO_SOURCE_TAG = 'افزونه ووکامرس'

// Outline "Woo" speech bubble, drawn on the same 24px grid and stroke as the
// channel glyphs above so it sits beside them at the same weight.
function WooCommerceIcon({ className }: { className?: string }) {
  return (
    <OutlineGlyph className={className}>
      <path d="M3.5 5.5h17a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1 -1.5 1.5h-5.5l-3.5 3l-.5 -3h-8a1.5 1.5 0 0 1 -1.5 -1.5v-8a1.5 1.5 0 0 1 1.5 -1.5z" />
      <path d="M5 9l1.25 4.5l1.75 -3l1.75 3l1.25 -4.5" />
      <path d="M13 11.25a1.25 1.5 0 1 0 2.5 0a1.25 1.5 0 1 0 -2.5 0" />
      <path d="M17 11.25a1.25 1.5 0 1 0 2.5 0a1.25 1.5 0 1 0 -2.5 0" />
    </OutlineGlyph>
  )
}

/** Same chip as ChannelBadge, so the source sits in line with the channels. */
export function WooCommerceBadge() {
  const fa = useLocale() !== 'en'
  return (
    <span
      className="inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-[rgba(17,17,17,0.1)] bg-white px-1.5 text-[12px] font-medium leading-none text-[#3f3b36]"
      title={fa ? 'این مشتری از ووکامرس آمده' : 'This customer came in through the WooCommerce plugin'}
    >
      <WooCommerceIcon className="h-3.5 w-3.5 shrink-0 text-[#111]" />
      {fa ? WOO_SOURCE_TAG : 'WooCommerce'}
    </span>
  )
}

/** Tags a provenance badge already shows, so tag lists can skip them. */
export function isSourceTag(tag: string): boolean {
  return tag === WOO_SOURCE_TAG
}

/**
 * Render provenance badges for a contact's tags. Currently recognizes only
 * the WooCommerce source tag; safe to extend for other plugin/import sources
 * (e.g. Shopify, Excel import) by adding more tag → badge mappings here.
 */
export function SourceTagBadges({ tags }: { tags?: string[] | null }) {
  if (!tags || tags.length === 0) return null
  const out: React.ReactNode[] = []
  if (tags.includes(WOO_SOURCE_TAG)) {
    out.push(<WooCommerceBadge key="woo" />)
  }
  return out.length ? <>{out}</> : null
}
