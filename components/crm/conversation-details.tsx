import Link from 'next/link'
import { ArrowUpLeft, Headphones, Package, Phone, UserRound } from '@/components/ui/icons'
import type { ChannelType, ConvStatus } from '@prisma/client'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { FollowerCount } from '@/components/crm/follower-count'
import { ConversationActions, HandoffAlertResolve } from '@/components/crm/conversation-actions'
import { DetailsPaneHead } from '@/components/crm/conversation-screen'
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

const CARD = 'rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--elev-1)]'

/**
 * Everything beside a conversation, shared by the inbox pane and the
 * conversation's own page (canvas «جزئیات گفتگو», owner's pick D1-A).
 *
 * One calm column, no tabs inside the tab: what waits for the owner, quick
 * ways to reach the customer, who replies next, then «خلاصه», «مشتری» and
 * «فروش» as labelled sections. Who the customer is lives in the bar above,
 * so the column does not repeat the picture and the name.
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
        /** Instagram: the sender's follower count. */
        followers?: number | null
}) {
        const fa = locale === 'fa'
        const waiting = status !== 'RESOLVED' && (status === 'HANDED_OFF' || (handoffAlert != null && handoffAlert.state !== 'resolved'))
        const what = summary ?? handoffAlert?.summary ?? null
        const fields = summaryFields(what).map(summaryFieldView)
        const copyClass = '!min-h-7 !min-w-7 !rounded-lg !border-transparent !bg-transparent !px-1 hover:!bg-[var(--bg-hover)]'

        const quick = [
                contact?.phone ? { key: 'call', href: `tel:${contact.phone}`, icon: Phone, label: fa ? 'تماس' : 'Call' } : null,
                contact?.id ? { key: 'profile', href: `/contacts/${contact.id}`, icon: UserRound, label: fa ? 'پروفایل' : 'Profile' } : null,
                contact?.id ? { key: 'orders', href: `/contacts/${contact.id}?tab=purchases`, icon: Package, label: fa ? 'سفارش‌ها' : 'Orders' } : null,
        ].filter((item) => item !== null)

        return (
                <>
                <DetailsPaneHead locale={locale} />
                <div className="cv-col">
                        {waiting && (
                                <section className={`${CARD} flex gap-3 p-3.5`} aria-labelledby={`handoff-${conversationId}`}>
                                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--warn-soft)] text-[var(--warn-ink)]">
                                                <Headphones className="h-[18px] w-[18px]" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0 flex-1">
                                                <h3 id={`handoff-${conversationId}`} className="text-[15px] font-bold text-[var(--text-primary)]">
                                                        {fa ? 'به شما سپرده شد' : 'Handed to you'}
                                                </h3>
                                                <p dir="auto" className="mt-0.5 text-[13px] leading-[22px] text-[var(--text-secondary)]">
                                                        {handoffAlert?.reason ?? (fa ? 'پاسخ خودکار ایجنت برای این گفتگو متوقف است.' : 'Automatic agent replies are paused for this conversation.')}
                                                </p>
                                                {handoffAlert && (
                                                        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                                                                <span className="text-[12px] text-[var(--text-muted)]">{relativeTime(new Date(handoffAlert.createdAt), locale)}</span>
                                                                <HandoffAlertResolve alertId={handoffAlert.id} resolved={handoffAlert.state === 'resolved'} />
                                                        </div>
                                                )}
                                        </div>
                                </section>
                        )}

                        {quick.length > 0 && (
                                <nav className="cv-qa" style={{ gridTemplateColumns: `repeat(${quick.length}, minmax(0, 1fr))` }} aria-label={fa ? 'راه‌های تماس با مشتری' : 'Reach the customer'}>
                                        {quick.map(({ key, href, icon: Icon, label }) =>
                                                key === 'call' ? (
                                                        <a key={key} href={href}><Icon aria-hidden="true" />{label}</a>
                                                ) : (
                                                        <Link key={key} href={href}><Icon aria-hidden="true" />{label}</Link>
                                                ),
                                        )}
                                </nav>
                        )}

                        <Section label={fa ? 'چه کسی جواب می‌دهد' : 'Who replies'}>
                                <ConversationActions key={conversationId} conversationId={conversationId} status={status} />
                        </Section>

                        <Section label={fa ? 'خلاصه' : 'Summary'}>
                                <div className={`${CARD} px-4 py-0.5`}>
                                        {fields.length ? (
                                                <dl className="divide-y divide-[var(--border-subtle)]">
                                                        {fields.map((field, index) => (
                                                                <div key={index} className="min-w-0 py-3">
                                                                        {field.label ? <dt className="text-[12px] text-[var(--text-muted)]">{field.label}</dt> : null}
                                                                        {/* bdi keeps a phone or Latin value reading the right way while
                                                                            it lines up under its label like the rest. Several customer
                                                                            messages read as a short list, each kept to two lines; the
                                                                            whole text is in the thread. */}
                                                                        {field.items.length > 1 ? (
                                                                                <dd className="mt-1.5 min-w-0">
                                                                                        <ul className="space-y-1.5">
                                                                                                {field.items.map((item, at) => (
                                                                                                        <li key={at} className="border-s-2 border-[var(--border-default)] ps-2.5 text-[13px] leading-[23px] text-[var(--text-primary)]">
                                                                                                                <bdi dir="auto" className="line-clamp-2 break-words">{item}</bdi>
                                                                                                        </li>
                                                                                                ))}
                                                                                        </ul>
                                                                                </dd>
                                                                        ) : (
                                                                                <dd className="mt-0.5 min-w-0 text-[15px] leading-[1.75] text-[var(--text-primary)]"><bdi dir="auto" className="line-clamp-4 break-words">{field.items[0]}</bdi></dd>
                                                                        )}
                                                                </div>
                                                        ))}
                                                </dl>
                                        ) : (
                                                <p className="py-3 text-[13px] leading-6 text-[var(--text-muted)]">{fa ? 'هنوز خلاصه‌ای برای این گفتگو ساخته نشده است.' : 'No summary has been written for this conversation yet.'}</p>
                                        )}
                                </div>
                        </Section>

                        <Section label={fa ? 'مشتری' : 'Customer'}>
                                <div className={`${CARD} overflow-hidden`}>
                                        <dl className="divide-y divide-[var(--border-subtle)] text-[13px]">
                                                {contact?.name && (
                                                        <Row label={fa ? 'نام' : 'Name'}>
                                                                <span dir="auto" className="ui-name truncate font-medium text-[var(--text-primary)]">{contact.name}</span>
                                                        </Row>
                                                )}
                                                <Row label={fa ? 'شماره' : 'Phone'}>
                                                        {contact?.phone ? (
                                                                <span dir="ltr" className="inline-flex items-center gap-1 tabular-nums text-[var(--text-primary)]">
                                                                        {formatPhone(contact.phone, locale)}
                                                                        <CopyButton value={contact.phone} label={copyLabel} copiedLabel={copiedLabel} className={copyClass} />
                                                                </span>
                                                        ) : (
                                                                <span className="text-[var(--text-muted)]">{fa ? 'ثبت نشده' : 'Not given'}</span>
                                                        )}
                                                </Row>
                                                <Row label={fa ? 'اتصال' : 'App'}>
                                                        <ChannelBadge type={channel} label={sourceTag} />
                                                </Row>
                                                {handle && (
                                                        <Row label={fa ? 'شناسه' : 'Handle'}>
                                                                <span dir="ltr" className="inline-flex min-w-0 items-center gap-1 text-[var(--text-primary)]">
                                                                        <span className="truncate">@{handle.replace(/^@/, '')}</span>
                                                                        <CopyButton value={handle} label={copyLabel} copiedLabel={copiedLabel} className={copyClass} />
                                                                </span>
                                                        </Row>
                                                )}
                                                {typeof followers === 'number' && (
                                                        <Row label={fa ? 'فالوور' : 'Followers'}>
                                                                <FollowerCount value={followers} locale={locale} className="text-[var(--text-primary)]" />
                                                        </Row>
                                                )}
                                                <Row label={fa ? 'ایجنت' : 'Agent'}>
                                                        <span dir="auto" className="ui-name truncate text-[var(--text-primary)]">{agentName}</span>
                                                </Row>
                                        </dl>
                                        {contact?.id && (
                                                <Link
                                                        href={`/contacts/${contact.id}`}
                                                        className="flex min-h-[46px] items-center justify-center gap-1.5 border-t border-[var(--border-subtle)] text-[13px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                                                >
                                                        {fa ? 'پروفایل و سابقهٔ مشتری' : 'Customer profile and history'}
                                                        <ArrowUpLeft className="h-4 w-4 ltr:-scale-x-100" aria-hidden="true" />
                                                </Link>
                                        )}
                                </div>
                        </Section>

                        <Section label={fa ? 'فروش' : 'Sales'}>
                                <SalesInsightCard insight={insight} locale={locale} />
                        </Section>
                </div>
                </>
        )
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
        return (
                <section>
                        <h3 className="mb-[7px] px-1.5 text-[12px] font-medium text-[var(--text-muted)]">{label}</h3>
                        {children}
                </section>
        )
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
        return (
                <div className="flex min-h-[46px] items-center justify-between gap-3 px-4 py-1">
                        <dt className="shrink-0 text-[12px] text-[var(--text-muted)]">{label}</dt>
                        <dd className="flex min-w-0 items-center justify-end">{children}</dd>
                </div>
        )
}
