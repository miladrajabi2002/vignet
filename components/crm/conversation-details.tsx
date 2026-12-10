import Link from 'next/link'
import { ArrowUpLeft, Headphones, Package, Phone, Sparkles, UserRound } from '@/components/ui/icons'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import type { ChannelType, ConvStatus } from '@prisma/client'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { FollowerCount } from '@/components/crm/follower-count'
import { ConversationActions, HandoffAlertResolve } from '@/components/crm/conversation-actions'
import { ConversationSideTabs } from '@/components/crm/conversation-side-tabs'
import { SalesInsightCard, type SalesInsightView } from '@/components/crm/sales-insight'
import { CopyButton } from '@/components/ui/copy-button'
import { formatPhone } from '@/lib/phone'
import { relativeTime } from '@/lib/format'
import { summaryFields, summaryFieldView } from '@/lib/conversations/summary-view'

export interface HandoffAlertProp {
        id: string
        reason: string | null
        state: 'open' | 'claimed' | 'resolved'
        createdAt: string
        contactName: string | null
        contactPhone: string | null
        summary: string | null
}

/**
 * Everything beside a conversation, shared by the inbox pane and the
 * conversation's own page: the summary, the customer, and the sale.
 */
export function ConversationDetails({
        locale,
        conversationId,
        status,
        summary,
        channel,
        agentName,
        sourceTag,
        contact,
        handle,
        handoffAlert,
        insight,
        copyLabel,
        copiedLabel,
        who,
        avatar,
        letter = null,
        followers = null,
}: {
        locale: 'fa' | 'en'
        conversationId: string
        status: ConvStatus
        summary: string | null
        channel: ChannelType
        agentName: string
        /** "Instagram Direct", "Instagram Comment"…; null shows the plain app name. */
        sourceTag?: string | null
        contact: { id: string; name: string | null; phone: string | null } | null
        handle: string | null
        handoffAlert: HandoffAlertProp | null
        insight: SalesInsightView
        copyLabel: string
        copiedLabel: string
        /** The customer's name and picture: the head of the details column. */
        who?: string
        avatar?: string | null
        /** A site or chat-link visitor with no picture: their letter avatar. */
        letter?: { initial: string; tone: { bg: string; fg: string } } | null
        /** Instagram: the sender's follower count, under the name. */
        followers?: number | null
}) {
        const fa = locale === 'fa'
        const waiting = status !== 'RESOLVED' && (status === 'HANDED_OFF' || (handoffAlert != null && handoffAlert.state !== 'resolved'))
        const what = summary ?? handoffAlert?.summary ?? null
        const fields = summaryFields(what).map(summaryFieldView)
        const copyClass = '!min-h-7 !min-w-7 !rounded-lg !border-transparent !bg-transparent !px-1 hover:!bg-[var(--bg-hover)]'

        return (
                <>
                {/* Artifact «پنل طلایی» · note 23: who it is, then round quick actions with their name under them, no frame. */}
                {who && (
                        <div className="cv-who">
                                <ContactAvatar src={avatar ?? null} alt="" size="lg" letter={letter} />
                                <b dir="auto">{who}</b>
                                <span>{sourceTag ?? (fa ? 'مشتری' : 'Customer')}{agentName ? ` · ${agentName}` : ''}</span>
                                {typeof followers === 'number' && <FollowerCount value={followers} locale={locale} label className="text-[12px] text-[var(--text-muted)]" />}
                                <div className="qacts">
                                        {contact?.id && (
                                                <Link href={`/contacts/${contact.id}`} className="qa"><UserRound aria-hidden="true" />{fa ? 'پروفایل' : 'Profile'}</Link>
                                        )}
                                        {contact?.id && (
                                                <Link href={`/contacts/${contact.id}?tab=purchases`} className="qa"><Package aria-hidden="true" />{fa ? 'سفارش‌ها' : 'Orders'}</Link>
                                        )}
                                        {contact?.phone && (
                                                <a href={`tel:${contact.phone}`} className="qa"><Phone aria-hidden="true" />{fa ? 'تماس' : 'Call'}</a>
                                        )}
                                </div>
                        </div>
                )}
                {/* Who answers next matters on every visit, so it sits above the tabs. */}
                <div className="shrink-0 border-b border-[var(--border-subtle)] p-3">
                        <ConversationActions key={conversationId} conversationId={conversationId} status={status} satisfaction={insight.satisfaction ?? null} />
                </div>
                <ConversationSideTabs
                        locale={locale}
                        attention={waiting}
                        summary={
                                <>
                                        <section className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5">
                                                <h3 className="flex items-center gap-1.5 text-[12px] font-bold text-[var(--text-secondary)]">
                                                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                                                        {fa ? 'چه می‌خواهد؟' : 'What do they want?'}
                                                </h3>
                                                {fields.length ? (
                                                        <dl className="mt-2 divide-y divide-[var(--border-subtle)] text-[13px] leading-6">
                                                                {fields.map((field, index) => (
                                                                        <div key={index} className="min-w-0 py-2 first:pt-0 last:pb-0">
                                                                                {field.label ? <dt className="text-[12px] font-medium text-[var(--text-muted)]">{field.label}</dt> : null}
                                                                                {/* bdi keeps a phone or Latin value reading the right way while
                                                                                    it lines up under its label like the rest. Several customer
                                                                                    messages read as a short list, each kept to two lines; the
                                                                                    whole text is in the thread. */}
                                                                                {field.items.length > 1 ? (
                                                                                        <dd className="mt-1 min-w-0">
                                                                                                <ul className="space-y-1.5">
                                                                                                        {field.items.map((item, at) => (
                                                                                                                <li key={at} className="border-s-2 border-[var(--border-default)] ps-2.5 text-[var(--text-primary)]">
                                                                                                                        <bdi dir="auto" className="line-clamp-2 break-words">{item}</bdi>
                                                                                                                </li>
                                                                                                        ))}
                                                                                                </ul>
                                                                                        </dd>
                                                                                ) : (
                                                                                        <dd className="min-w-0 text-[var(--text-primary)]"><bdi dir="auto" className="line-clamp-4 break-words">{field.items[0]}</bdi></dd>
                                                                                )}
                                                                        </div>
                                                                ))}
                                                        </dl>
                                                ) : (
                                                        <p className="mt-1.5 text-[13px] leading-6 text-[var(--text-primary)]">{fa ? 'هنوز خلاصه‌ای برای این گفتگو ساخته نشده است.' : 'No summary has been written for this conversation yet.'}</p>
                                                )}
                                        </section>

                                        {waiting && (
                                                <section className="rounded-card border border-amber-500/30 bg-amber-50 p-3.5">
                                                        <h3 className="flex items-center gap-1.5 text-[12px] font-bold text-amber-900">
                                                                <Headphones className="h-3.5 w-3.5" aria-hidden="true" />
                                                                {fa ? 'چرا به شما سپرده شد؟' : 'Why was it handed to you?'}
                                                        </h3>
                                                        <p dir="auto" className="mt-1.5 text-[13px] leading-6 text-[var(--text-primary)]">
                                                                {handoffAlert?.reason ?? (fa ? 'پاسخ خودکار ایجنت برای این گفتگو متوقف است.' : 'Automatic agent replies are paused for this conversation.')}
                                                        </p>
                                                        {handoffAlert && (
                                                                <>
                                                                        <p className="mt-1 text-[12px] text-amber-900/70">{relativeTime(new Date(handoffAlert.createdAt), locale)}</p>
                                                                        <HandoffAlertResolve alertId={handoffAlert.id} resolved={handoffAlert.state === 'resolved'} />
                                                                </>
                                                        )}
                                                </section>
                                        )}

                                </>
                        }
                        customer={
                                <section className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)]">
                                        <dl className="divide-y divide-[var(--border-subtle)] text-[13px]">
                                                <Row label={fa ? 'نام' : 'Name'}>
                                                        <span dir="auto" className="ui-name truncate font-medium text-[var(--text-primary)]">{contact?.name ?? '—'}</span>
                                                </Row>
                                                <Row label={fa ? 'شماره' : 'Phone'}>
                                                        {contact?.phone ? (
                                                                <span dir="ltr" className="inline-flex items-center gap-1 tabular-nums text-[var(--text-primary)]">
                                                                        {formatPhone(contact.phone, locale)}
                                                                        <CopyButton value={contact.phone} label={copyLabel} copiedLabel={copiedLabel} className={copyClass} />
                                                                </span>
                                                        ) : '—'}
                                                </Row>
                                                <Row label={fa ? 'اتصال' : 'App'}>
                                                        <ChannelBadge type={channel} label={sourceTag} />
                                                </Row>
                                                {handle && (
                                                        <Row label={fa ? 'شناسه' : 'Handle'}>
                                                                <span dir="ltr" className="inline-flex min-w-0 items-center gap-1 text-[var(--text-primary)]">
                                                                        <span className="truncate">@{handle}</span>
                                                                        <CopyButton value={handle} label={copyLabel} copiedLabel={copiedLabel} className={copyClass} />
                                                                </span>
                                                        </Row>
                                                )}
                                                <Row label={fa ? 'ایجنت' : 'Agent'}>
                                                        <span dir="auto" className="ui-name truncate text-[var(--text-primary)]">{agentName}</span>
                                                </Row>
                                        </dl>
                                        {contact?.id && (
                                                <div className="border-t border-[var(--border-subtle)] p-2">
                                                        <Link
                                                                href={`/contacts/${contact.id}`}
                                                                className="flex min-h-10 items-center justify-center gap-1.5 rounded-control text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                        >
                                                                {fa ? 'پروفایل و سابقهٔ مشتری' : 'Customer profile and history'}
                                                                <ArrowUpLeft className="h-4 w-4 ltr:-scale-x-100" aria-hidden="true" />
                                                        </Link>
                                                </div>
                                        )}
                                </section>
                        }
                        sales={<SalesInsightCard insight={insight} locale={locale} />}
                />
                </>
        )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
        return (
                <div className="flex min-h-11 items-center justify-between gap-3 px-3.5 py-1.5">
                        <dt className="shrink-0 text-[12px] text-[var(--text-muted)]">{label}</dt>
                        <dd className="flex min-w-0 items-center justify-end">{children}</dd>
                </div>
        )
}
