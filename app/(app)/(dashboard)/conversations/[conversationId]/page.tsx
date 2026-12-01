import Link from 'next/link'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations, getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { ChannelBadge } from '@/components/crm/channel-badge'
import { ConversationHeaderActions } from '@/components/crm/conversation-actions'
import { ConversationDetails } from '@/components/crm/conversation-details'
import { BackButton } from '@/components/dashboard/back-button'
import { LiveDot } from '@/components/dashboard/page-header'
import {
        ConversationThread,
        type ThreadMessage,
} from '@/components/crm/conversation-thread'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { SalesInsightBadge } from '@/components/crm/sales-insight'
import { ConversationStatusBadge } from '@/components/crm/conversation-status-badge'
import { ConversationMobileLayout } from '@/components/crm/conversation-mobile-layout'
import { ConversationPhoneBar } from '@/components/crm/conversation-phone-bar'
import { ConversationRail, ConversationRailSkeleton } from '@/components/crm/conversation-rail'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { channelLabel } from '@/lib/channels/labels'
import { ConversationPaymentBanner } from '@/components/payments/payment-review'
import { loadConversationView } from '@/lib/conversations/view'
import { isInstagramCommentThread } from '@/lib/channels/delivery-errors'
import { prisma } from '@/lib/prisma'
import { getGatewayUsage, getPlatformGatewaySettings } from '@/lib/payments/card/platform'
import type { ComposerTools } from '@/components/crm/operator-reply'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('گفتگو', 'Conversation')

export default async function ConversationThreadPage(props: {
        params: Promise<{ conversationId: string }>
}) {
        const params = await props.params
        const user = await requireUser()
        const t = await getTranslations('conversations')
        const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
        const fa = locale === 'fa'

        const view = await loadConversationView({
                conversationId: params.conversationId,
                workspaceId: user.workspaceId,
                locale,
                anonymousLabel: t('anonymous'),
        })
        if (!view) notFound()
        const { conversation, insight, handle, avatar, who, handoffAlert, sourceTag, attention, liveSummary } = view
        // What the composer's helpers need: a live card-to-card gateway, and products.
        const [gateway, platform, activeCards, products] = await Promise.all([
                prisma.workspace.findUnique({ where: { id: user.workspaceId }, select: { plan: true, payGatewayEnabled: true, payGatewaySuspendedAt: true, payGatewayCapOverride: true } }),
                getPlatformGatewaySettings(),
                prisma.payCard.count({ where: { workspaceId: user.workspaceId, active: true, deletedAt: null } }),
                prisma.product.count({ where: { workspaceId: user.workspaceId, active: true, deletedAt: null } }),
        ])
        const usage = gateway?.payGatewayEnabled && !gateway.payGatewaySuspendedAt && activeCards ? await getGatewayUsage(user.workspaceId, gateway.plan, gateway.payGatewayCapOverride) : null
        const tools: ComposerTools = {
                payment: !platform.enabled || gateway?.payGatewaySuspendedAt || usage?.reached ? 'GATEWAY_PAUSED' : !gateway?.payGatewayEnabled ? 'GATEWAY_OFF' : !activeCards ? 'NO_CARD' : null,
                products: products ? null : 'NO_PRODUCTS',
        }
        return (
                // Desktop: the page is exactly one screen tall (header 6.25rem, the
                // main's top padding and 1rem left of its bottom one), so the thread
                // scrolls inside its card and the reply box never drops below the fold.
                // Phones: the main keeps 7rem at the bottom for the tab bar, which this
                // page hides, so the page takes all of it back and ends with the docked reply box.
                <div className="mx-auto flex h-full max-w-none flex-col gap-3 max-md:-mb-[calc(7rem+env(safe-area-inset-bottom))] lg:-mb-6 lg:h-[calc(100dvh-8.5rem)] lg:min-h-[36rem] 2xl:grid 2xl:grid-cols-[16.5rem_minmax(0,1fr)] 2xl:grid-rows-[minmax(0,1fr)] 2xl:gap-4">
                        {/* Wide desktops (1536px+, where the thread keeps ~30rem beside the
                            sidebar and the details): the latest conversations as a first column. */}
                        <Suspense fallback={<ConversationRailSkeleton />}>
                                <ConversationRail workspaceId={user.workspaceId} currentId={conversation.id} locale={locale} anonymousLabel={t('anonymous')} />
                        </Suspense>
                        {/* Below 2xl this wrapper adds no box; from 2xl it is the second column. */}
                        <div className="contents 2xl:flex 2xl:min-h-0 2xl:flex-col 2xl:gap-3">
                        {/* Phones: the conversation's own bar replaces the panel header. */}
                        <ConversationPhoneBar
                                conversationId={conversation.id}
                                status={conversation.status}
                                who={who}
                                avatar={<ContactAvatar src={avatar} alt="" size="sm" loading="eager" />}
                                contactHref={conversation.contact?.id ? `/contacts/${conversation.contact.id}` : null}
                                subtitle={sourceTag ?? channelLabel(conversation.channel, locale)}
                                backHref="/conversations"
                                backLabel={t('title')}
                                adminPanel={Boolean(canSwitchUsers(user))}
                        />
                        <BackButton href="/conversations" label={t('title')} className="w-fit self-start shrink-0 max-md:hidden lg:hidden" />

                        {/* Who it is, nothing more: the agent, handle and phone are one
                            tap away under «مشتری», so the header stays one quiet line. */}
                        <div data-conv-head className="spatial-surface flex shrink-0 items-center gap-3 rounded-card p-3 max-md:hidden lg:py-2.5">
                                <BackButton href="/conversations" label={t('title')} variant="icon" className="hidden lg:inline-flex" />
                                <ContactAvatar src={avatar} alt={who} size="md" loading="eager" />
                                <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                {conversation.contact?.id ? (
                                                        <Link href={`/contacts/${conversation.contact.id}`} dir="auto" className="min-w-0 truncate text-lg font-bold tracking-tight text-[var(--text-primary)] hover:underline">{who}</Link>
                                                ) : (
                                                        <span dir="auto" className="min-w-0 truncate text-lg font-bold tracking-tight text-[var(--text-primary)]">{who}</span>
                                                )}
                                                <LiveDot label={fa ? 'پیام‌های تازه خودکار می‌رسند' : 'New messages arrive on their own'} />
                                                <ChannelBadge type={conversation.channel} label={sourceTag} />
                                                {attention && <ConversationStatusBadge status="HANDED_OFF" label={fa ? 'منتظر شما' : 'Waiting for you'} attention />}
                                                <span className="hidden sm:inline-flex"><SalesInsightBadge insight={insight} locale={locale} compactOnMobile /></span>
                                        </div>
                                </div>
                                <ConversationHeaderActions conversationId={conversation.id} status={conversation.status} />
                        </div>


                        <ConversationPaymentBanner workspaceId={user.workspaceId} conversationId={conversation.id} locale={locale} />

                        <ConversationMobileLayout
                                locale={locale}
                                thread={
                                        <ConversationThread
                                                key={conversation.id}
                                                initialMessages={view.threadMessages as ThreadMessage[]}
                                                conversationId={conversation.id}
                                                locale={locale}
                                                channel={conversation.channel}
                                                commentThread={conversation.channel === 'INSTAGRAM' && isInstagramCommentThread(conversation.externalId)}
                                                tools={tools}
                                                handoff={handoffAlert ? { at: handoffAlert.createdAt, reason: handoffAlert.reason } : null}
                                                customerSeenAt={view.customerSeenAt}
                                                aiReplies={conversation.status === 'OPEN'}
                                        />
                                }
                                details={
                                        <div className="overflow-hidden rounded-card border border-[var(--border-subtle)] bg-[var(--bg-base)] shadow-[var(--elev-1)] lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
                                                <ConversationDetails
                                                        locale={locale}
                                                        conversationId={conversation.id}
                                                        status={conversation.status}
                                                        summary={conversation.summary ?? liveSummary}
                                                        channel={conversation.channel}
                                                        agentName={conversation.agent.name}
                                                        sourceTag={sourceTag}
                                                        contact={conversation.contact ? { id: conversation.contact.id, name: conversation.contact.name, phone: conversation.contact.phone } : null}
                                                        handle={handle}
                                                        handoffAlert={handoffAlert}
                                                        insight={insight}
                                                        copyLabel={t('copy')}
                                                        copiedLabel={t('copied')}
                                                />
                                        </div>
                                }
                        />
                        </div>
                </div>
        )
}
