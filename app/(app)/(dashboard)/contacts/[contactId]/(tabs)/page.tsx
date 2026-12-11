import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations, getLocale } from 'next-intl/server'
import type { ChannelType } from '@prisma/client'
import { Pencil, Phone, MessageSquare } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { ChannelBadge, ChannelDot, SourceTagBadges } from '@/components/crm/channel-badge'
import { conversationPreviewText } from '@/lib/conversations/preview'
import { ContactDetailEditor } from '@/components/crm/contact-detail'
import { contactDisplayName } from '@/lib/crm/display'
import { BackButton } from '@/components/dashboard/back-button'
import { SectionTabs } from '@/components/ui/section-tabs'
import { relativeTime } from '@/lib/format'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { contactAvatarSrc } from '@/lib/crm/avatar'
import { ContactDeleteAction } from '@/components/crm/contact-delete-action'
import { formatPhone } from '@/lib/phone'
import { formatContactAddress, readContactAddress } from '@/lib/crm/contact-address'
import { loadContactPurchases } from '@/lib/payments/card/fulfilment'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { ContactCustomerToggle } from '@/components/crm/contact-customer-toggle'
import { ContactPurchases } from '@/components/crm/contact-purchases'
import { LiveRefreshProbe } from '@/components/crm/live-arrivals'
import { contactPageLiveVersion } from '@/lib/crm/contact-live'
import { readCustomFields } from '@/lib/crm/customer-brief'
import { readPayItems } from '@/lib/payments/card/items'

export const generateMetadata = dashboardTitle('مشتری', 'Customer')

/** Conversations listed before the rest fold away. */
const HISTORY_SHOWN = 5

const CONTACT_TABS = ['summary', 'purchases', 'conversations', 'notes'] as const
type ContactTab = (typeof CONTACT_TABS)[number]

export default async function ContactDetailPage(
  props: {
    params: Promise<{ contactId: string }>
    searchParams: Promise<{ tab?: string }>
  }
) {
  const params = await props.params;
  const requestedTab = (await props.searchParams).tab
  const tab: ContactTab = CONTACT_TABS.includes(requestedTab as ContactTab) ? (requestedTab as ContactTab) : 'summary'
  const user = await requireUser()
  const t = await getTranslations('contacts')
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'

  const contact = await prisma.contact.findFirst({
    where: { id: params.contactId, workspaceId: user.workspaceId },
    include: {
      manualOrders: {
        orderBy: { orderedAt: 'desc' },
        take: 50,
        select: { id: true, title: true, items: true, amount: true, orderedAt: true, note: true },
      },
      conversations: {
        where: { deletedAt: null },
        orderBy: { lastMessageAt: 'desc' },
        take: 50,
        select: {
          id: true,
          channel: true,
          status: true,
          messageCount: true,
          lastMessageAt: true,
          createdAt: true,
          agent: { select: { name: true } },
          messages: { where: { role: { in: ['USER', 'ASSISTANT'] } }, orderBy: { createdAt: 'desc' }, take: 1, select: { content: true } },
        },
      },
    },
  })
  if (!contact) notFound()
  const [purchases, liveVersion] = await Promise.all([
    loadContactPurchases(user.workspaceId, { id: contact.id, phone: contact.phone }, contact.conversations.map((c) => c.id)).catch(() => []),
    contactPageLiveVersion(user.workspaceId, contact.id).catch(() => null),
  ])

  const channels: ChannelType[] = []
  if (contact.telegramId) channels.push('TELEGRAM')
  if (contact.whatsappId) channels.push('WHATSAPP')
  if (contact.instagramId) channels.push('INSTAGRAM')
  if (contact.rubikaId) channels.push('RUBIKA')
  if (contact.baleId) channels.push('BALE')
  // Web widget, chat link and API visitors are only known by their conversations.
  for (const conversation of contact.conversations) if (!channels.includes(conversation.channel)) channels.push(conversation.channel)

  // Resolve the contact's display name with a per-channel fallback. Instagram
  // DMs only carry a sender id (no name/username), so without this the contact
  // shows as "ناشناس" until the visitor types their name. The fallback uses the
  // first connected channel ("کاربر اینستاگرام", "کاربر تلگرام", etc.).
  const firstChannel = channels[0] ?? null
  const who = contactDisplayName({
    name: contact.name,
    phone: contact.phone,
    channel: firstChannel,
    channelId: firstChannel ? (firstChannel as string) : null,
    anonymousLabel: t('anonymous'),
    locale,
  })

  // Pick the first available avatar across channels (Instagram first since it
  // has the most useful profile pictures).
  const primaryAvatar = contact.instagramId
    ? { rawUrl: contact.instagramAvatarUrl, channel: 'INSTAGRAM' as const }
    : contact.telegramAvatarUrl
      ? { rawUrl: contact.telegramAvatarUrl, channel: 'TELEGRAM' as const }
      : contact.baleAvatarUrl
        ? { rawUrl: contact.baleAvatarUrl, channel: 'BALE' as const }
        : contact.rubikaAvatarUrl
          ? { rawUrl: contact.rubikaAvatarUrl, channel: 'RUBIKA' as const }
          : contact.whatsappAvatarUrl
            ? { rawUrl: contact.whatsappAvatarUrl, channel: 'WHATSAPP' as const }
            : null
  const avatarUrl = primaryAvatar
    ? contactAvatarSrc({
        contactId: contact.id,
        channel: primaryAvatar.channel,
        rawUrl: primaryAvatar.rawUrl,
      })
    : null
  const avatarFallbackUrl = contact.instagramId
    ? contact.telegramAvatarUrl ??
      contact.baleAvatarUrl ??
      contact.rubikaAvatarUrl ??
      contact.whatsappAvatarUrl ??
      null
    : null

  // Build a list of per-channel identities (only channels the contact is
  // linked to) so the operator can see e.g. "Instagram @foo", "Telegram @bar"
  // at a glance. Each entry includes the channel, the handle, and the
  // channel-specific avatar (if any).
  const identities: Array<{
    channel: ChannelType
    handle: string | null
    avatarUrl: string | null
  }> = []
  if (contact.telegramId)
    identities.push({
      channel: 'TELEGRAM',
      handle: contact.telegramUsername,
      avatarUrl: contact.telegramAvatarUrl,
    })
  if (contact.baleId)
    identities.push({
      channel: 'BALE',
      handle: contact.baleUsername,
      avatarUrl: contact.baleAvatarUrl,
    })
  if (contact.rubikaId)
    identities.push({
      channel: 'RUBIKA',
      handle: contact.rubikaUsername,
      avatarUrl: contact.rubikaAvatarUrl,
    })
  if (contact.whatsappId)
    identities.push({
      channel: 'WHATSAPP',
      handle: contact.whatsappName,
      avatarUrl: contact.whatsappAvatarUrl,
    })
  if (contact.instagramId)
    identities.push({
      channel: 'INSTAGRAM',
      handle: contact.instagramUsername,
      avatarUrl: contact.instagramAvatarUrl,
    })

  const address = readContactAddress(contact.metadata)
  const lastActivity =
    contact.lastActivityAt ??
    contact.conversations[0]?.lastMessageAt ??
    contact.createdAt

  const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
  const dateFmt = new Intl.DateTimeFormat(locale === 'fa' ? 'fa-IR-u-ca-persian' : 'en-US', { day: 'numeric', month: 'long', year: 'numeric' })
  const totalMessages = contact.conversations.reduce((sum, c) => sum + c.messageCount, 0)
  const latest = contact.conversations[0]
  const stageLabel = t(({ lead: 'stageLead', qualified: 'stageQualified', customer: 'stageCustomer', lost: 'stageLost' } as Record<string, string>)[contact.stage] ?? 'stageLead')

  const historyRow = (c: (typeof contact.conversations)[number]) => (
    <Link
      key={c.id}
      href={`/conversations/${c.id}`}
      className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-black/[0.035]"
    >
      <ChannelDot type={c.channel} size="lg" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] text-[var(--text-primary)]">
          {c.messages[0] ? conversationPreviewText(c.messages[0].content) : c.agent.name}
        </p>
        <p className="text-[12px] tabular-nums text-[var(--text-muted)]">
          {c.agent.name} · {nf.format(c.messageCount)} {locale === 'fa' ? 'پیام' : 'messages'}
        </p>
      </div>
      <span className="shrink-0 whitespace-nowrap text-[12px] text-[var(--text-muted)]">
        {relativeTime(new Date(c.lastMessageAt ?? c.createdAt), locale)}
      </span>
    </Link>
  )

  const tabHref = (key: ContactTab) => (key === 'summary' ? `/contacts/${contact.id}` : `/contacts/${contact.id}?tab=${key}`)
  const purchaseCount = purchases.length + contact.manualOrders.length

  return (
    <div className="mx-auto max-w-none">
      {/* A new chat, message, cart or payment of this customer shows without a manual refresh. */}
      {liveVersion !== null && (
        <LiveRefreshProbe resource="contact" query={`id=${encodeURIComponent(contact.id)}`} initialVersion={liveVersion} intervalMs={10_000} />
      )}
      {/* CV-E2: the customer's card, with a round way back, «گفتگو» and «ویرایش». */}
      <div className="spatial-surface mb-1 rounded-card p-3.5 sm:p-5">
        <div className="flex items-center justify-between gap-2">
          <BackButton href="/contacts" label={t('title')} variant="icon" />
          <div className="flex items-center gap-2">
            <ContactDeleteAction contactId={contact.id} compact />
            <Link
              href={tabHref('notes')}
              scroll={false}
              className="spatial-press inline-flex h-10 items-center gap-1.5 rounded-full border border-[var(--border-default)] bg-white px-3.5 text-[13px] font-semibold text-[var(--text-primary)]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              {locale === 'fa' ? 'ویرایش' : 'Edit'}
            </Link>
            {latest && (
              <Link
                href={`/conversations/${latest.id}`}
                className="spatial-press inline-flex h-10 items-center gap-1.5 rounded-full bg-[var(--text-primary)] px-4 text-[13px] font-bold text-white shadow-[var(--shadow-control)]"
              >
                <MessageSquare className="h-4 w-4" aria-hidden="true" />
                {locale === 'fa' ? 'گفتگو' : 'Message'}
              </Link>
            )}
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <ContactAvatar
            src={avatarUrl}
            fallbackSrc={avatarFallbackUrl}
            alt={who}
            size="lg"
            loading="eager"
            className="bg-[color:color-mix(in_srgb,var(--text-primary)_5%,transparent)] text-[var(--text-primary)]"
          />
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-[22px] font-bold leading-8 tracking-tight text-[var(--text-primary)] sm:text-[22px] sm:leading-9">
              {who}
              <SourceTagBadges tags={contact.tags} />
            </h1>
            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[var(--text-secondary)]">
              <span>{stageLabel}</span>
              {channels.map((ch) => <ChannelBadge key={ch} type={ch} />)}
              {contact.phone && (
                <span dir="ltr" className="inline-flex items-center gap-1 tabular-nums">
                  <Phone className="h-3.5 w-3.5" />
                  {formatPhone(contact.phone, locale)}
                </span>
              )}
            </p>
          </div>
        </div>
      </div>

      <SectionTabs
        label={locale === 'fa' ? 'بخش‌های مشتری' : 'Customer sections'}
        active={tab}
        items={[
          { key: 'summary', href: tabHref('summary'), label: locale === 'fa' ? 'خلاصه' : 'Summary' },
          { key: 'purchases', href: tabHref('purchases'), label: locale === 'fa' ? 'خریدها' : 'Purchases', count: purchaseCount || undefined },
          { key: 'conversations', href: tabHref('conversations'), label: locale === 'fa' ? 'گفتگوها' : 'Conversations', count: contact.conversations.length || undefined },
          { key: 'notes', href: tabHref('notes'), label: locale === 'fa' ? 'یادداشت و مشخصات' : 'Notes & details' },
        ]}
      />

      <div key={tab} className="mt-4 space-y-4">
        {!contact.identifiedAt && tab === 'summary' && <ContactCustomerToggle contactId={contact.id} identified={false} />}

        {tab === 'summary' && (
          <div className="spatial-surface min-w-0 rounded-card p-5 sm:p-6">
            <h2 className="ui-h3">{locale === 'fa' ? 'خلاصه' : 'Summary'}</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-[13px]">
            {contact.identifiedAt && (
              <>
                <dt className="text-[var(--text-muted)]">{locale === 'fa' ? 'وضعیت' : 'Status'}</dt>
                <dd className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[var(--text-primary)]">
                  {locale === 'fa' ? 'در فهرست مشتریان' : 'In the customers list'}
                  <ContactCustomerToggle contactId={contact.id} identified />
                </dd>
              </>
            )}
            <dt className="text-[var(--text-muted)]">{locale === 'fa' ? 'اولین تماس' : 'First contact'}</dt>
            <dd className="text-[var(--text-primary)]">{dateFmt.format(contact.createdAt)}</dd>
            <dt className="text-[var(--text-muted)]">{locale === 'fa' ? 'گفتگوها' : 'Conversations'}</dt>
            <dd className="tabular-nums text-[var(--text-primary)]">
              {locale === 'fa'
                ? `${nf.format(contact.conversations.length)} گفتگو · ${nf.format(totalMessages)} پیام`
                : `${contact.conversations.length} conversations · ${totalMessages} messages`}
            </dd>
            <dt className="text-[var(--text-muted)]">{t('detail.lastActivity')}</dt>
            <dd className="text-[var(--text-primary)]">{relativeTime(lastActivity, locale)}</dd>
            {address && (
              <>
                <dt className="text-[var(--text-muted)]">{t('detail.address')}</dt>
                <dd className="break-words text-[var(--text-primary)]">{formatContactAddress(address, t('detail.postalCode'), locale)}</dd>
              </>
            )}
            {identities.some((id) => id.handle) && (
              <>
                <dt className="text-[var(--text-muted)]">{locale === 'fa' ? 'شناسه‌ها' : 'Handles'}</dt>
                <dd className="flex flex-wrap gap-x-3 gap-y-1">
                  {identities.filter((id) => id.handle).map((id) => (
                    <span key={id.channel} className="inline-flex items-center gap-1">
                      <ChannelDot type={id.channel} size="xs" />
                      <span dir="ltr" className="text-[var(--text-primary)]">@{id.handle}</span>
                    </span>
                  ))}
                </dd>
              </>
            )}
          </dl>

          </div>
        )}

        {tab === 'purchases' && (
      <ContactPurchases
          contactId={contact.id}
          locale={locale}
          purchases={purchases.map((purchase) => ({ ...purchase, paidAt: purchase.paidAt.toISOString(), handledAt: purchase.handledAt?.toISOString() ?? null }))}
          manualOrders={contact.manualOrders.map((order) => ({ ...order, items: readPayItems(order.items), orderedAt: order.orderedAt.toISOString() }))}
        />
        )}

        {tab === 'conversations' && (
          <div className="spatial-surface min-w-0 rounded-card p-5 sm:p-6">
            <h2 className="ui-h3">{t('detail.history')}</h2>
          {contact.conversations.length === 0 ? (
            <p className="py-6 text-center text-sm text-[var(--text-muted)]">
              {t('detail.noHistory')}
            </p>
          ) : (
            <div className="mt-1">
              <div className="divide-y divide-[var(--border-subtle)]">
                {contact.conversations.slice(0, HISTORY_SHOWN).map(historyRow)}
              </div>
              {contact.conversations.length > HISTORY_SHOWN && (
                // A long history stays folded so the page does not run on past it on a phone.
                <details className="group">
                  <summary className="mt-1 flex min-h-10 cursor-pointer list-none items-center justify-center rounded-xl border border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-secondary)] hover:bg-black/[0.035] group-open:hidden [&::-webkit-details-marker]:hidden">
                    {locale === 'fa'
                      ? `نمایش ${nf.format(contact.conversations.length - HISTORY_SHOWN)} گفتگوی دیگر`
                      : `Show ${contact.conversations.length - HISTORY_SHOWN} more`}
                  </summary>
                  <div className="divide-y divide-[var(--border-subtle)] border-t border-[var(--border-subtle)]">
                    {contact.conversations.slice(HISTORY_SHOWN).map(historyRow)}
                  </div>
                </details>
              )}
            </div>
          )}
          </div>
        )}

        {tab === 'notes' && (
        <ContactDetailEditor
          contactId={contact.id}
          initialName={contact.name ?? ''}
          initialStage={contact.stage}
          initialTags={contact.tags}
          initialNotes={contact.notes ?? ''}
          initialAiBrief={contact.aiBrief ?? ''}
          initialCustomFields={readCustomFields(contact.customFields)}
          initialMarketingOptIn={contact.marketingOptIn}
        />
        )}
      </div>
    </div>
  )
}
