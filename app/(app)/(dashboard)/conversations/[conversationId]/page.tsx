import { cookies } from 'next/headers'
import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { getTranslations, getLocale } from 'next-intl/server'
import { requireUser } from '@/lib/session'
import { ConversationDetails } from '@/components/crm/conversation-details'
import {
        ConversationThread,
        type ThreadMessage,
} from '@/components/crm/conversation-thread'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { ConversationPaymentBanner } from '@/components/payments/payment-review'
import { loadConversationView } from '@/lib/conversations/view'
import { isInstagramCommentThread } from '@/lib/channels/delivery-errors'
import { prisma } from '@/lib/prisma'
import { getGatewayUsage, getPlatformGatewaySettings } from '@/lib/payments/card/platform'
import type { ComposerTools } from '@/components/crm/operator-reply'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { ConversationScreen } from '@/components/crm/conversation-screen'
import { ConversationBar } from '@/components/crm/conversation-bar'
import { ConversationInbox, inboxQuery, type InboxSearchParams } from '@/components/crm/conversation-inbox'
import { isConversationPinned } from '@/lib/conversations/pins'
import { CV_INFO_COOKIE } from '@/lib/dashboard/ui-prefs'

export const generateMetadata = dashboardTitle('گفتگو', 'Conversation')

export default async function ConversationThreadPage(props: {
        params: Promise<{ conversationId: string }>
        searchParams: Promise<InboxSearchParams>
}) {
        const params = await props.params
        const searchParams = await props.searchParams
        const user = await requireUser()
        const t = await getTranslations('conversations')
        const locale = (await getLocale()) === 'en' ? 'en' : 'fa'

        const view = await loadConversationView({
                conversationId: params.conversationId,
                workspaceId: user.workspaceId,
                locale,
                anonymousLabel: t('anonymous'),
        })
        if (!view) notFound()
        const { conversation, insight, handle, avatar, letter, who, followers, handoffAlert, sourceTag, liveSummary } = view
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
        const cookieStore = await cookies()
        const initialInfo = cookieStore.get(CV_INFO_COOKIE)?.value !== '0'
        const pinned = await isConversationPinned(conversation.id)
        const backHref = `/conversations${inboxQuery(searchParams)}`
        return (
                // Phones: the main keeps 7rem at the bottom for the tab bar, which this
                // page hides, so the page takes all of it back and ends with the docked reply box.
                <div className="mx-auto flex min-w-0 flex-col max-md:-mb-[calc(7rem+env(safe-area-inset-bottom))] lg:-mb-6">
                        <ConversationScreen
                                locale={locale}
                                initialInfo={initialInfo}
                                inbox={
                                        <Suspense fallback={<section className="cv-inbox cv-inbox-pane" aria-busy="true" />}>
                                                <ConversationInbox workspaceId={user.workspaceId} searchParams={searchParams} locale={locale} mode="pane" currentId={conversation.id} />
                                        </Suspense>
                                }
                                bar={
                                        <ConversationBar
                                                conversationId={conversation.id}
                                                status={conversation.status}
                                                who={who}
                                                avatar={<ContactAvatar src={avatar} alt="" size="md" loading="eager" letter={letter} />}
                                                channel={conversation.channel}
                                                handle={handle}
                                                followers={followers}
                                                contactHref={conversation.contact?.id ? `/contacts/${conversation.contact.id}` : null}
                                                backHref={backHref}
                                                backLabel={t('title')}
                                                adminPanel={Boolean(canSwitchUsers(user))}
                                                pinned={pinned}
                                        />
                                }
                                banner={<ConversationPaymentBanner workspaceId={user.workspaceId} conversationId={conversation.id} locale={locale} />}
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
                                                who={who}
                                                avatar={avatar}
                                                letter={letter}
                                                followers={followers}
                                        />
                                }
                        />
                </div>
        )
}
