import { getTranslations, getLocale } from 'next-intl/server'
import { MessagesSquare } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { PageHeader } from '@/components/dashboard/page-header'
import { PaymentReviewStrip } from '@/components/payments/payment-review'
import { ConversationInbox, InboxBulkMenu, type InboxSearchParams } from '@/components/crm/conversation-inbox'
import { InboxWelcome } from '@/components/crm/inbox-first-run'
import { dashboardTitle } from '@/lib/dashboard/page-title'
import { prisma } from '@/lib/prisma'
import { conversationsAwaitingOwner } from '@/lib/conversations/awaiting-owner'

export const generateMetadata = dashboardTitle('گفتگوها', 'Conversations')

/*
 * /conversations (artifact «پنل طلایی» · note 2). Phones and tablets: the
 * page header over the inbox list. Desktop: one surface of panes split by
 * hairlines — the inbox, and an empty conversation pane until one is opened
 * (/conversations/[id] keeps the same inbox beside it).
 */
export default async function ConversationsPage(props: { searchParams: Promise<InboxSearchParams> }) {
	const searchParams = await props.searchParams
	const user = await requireUser()
	const t = await getTranslations('conversations')
	const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
	const isFa = locale === 'fa'
	// Phones: who waits for you and how many apps feed the inbox, as in the artifact («۴ منتظر شما · ۶ اتصال»).
	const [waiting, connections, anyConversation] = await Promise.all([
		conversationsAwaitingOwner(user.workspaceId).then((ids) => ids.length),
		prisma.agentChannel.count({ where: { active: true, agent: { workspaceId: user.workspaceId } } }),
		// Desktop: a workspace that never had a conversation gets the first-run pane, not «none selected».
		prisma.conversation.findFirst({ where: { workspaceId: user.workspaceId }, select: { id: true } }),
	])
	const nf = new Intl.NumberFormat(isFa ? 'fa-IR' : 'en-US')
	const subtitle = isFa
		? `${nf.format(waiting)} منتظر شما · ${nf.format(connections)} اتصال`
		: `${nf.format(waiting)} waiting for you · ${nf.format(connections)} ${connections === 1 ? 'connection' : 'connections'}`

	return (
		<div className="flex min-w-0 flex-col gap-3 lg:-mb-6">
			<div className="lg:hidden">
				<PageHeader icon={MessagesSquare} title={t('title')} subtitle={subtitle} actions={<InboxBulkMenu isFa={isFa} deleteAllLabel={t('deleteAll')} />} />
			</div>
			<PaymentReviewStrip workspaceId={user.workspaceId} locale={locale} />
			<div className="cv-screen" data-route="list">
				<ConversationInbox
					workspaceId={user.workspaceId}
					searchParams={searchParams}
					locale={locale}
					mode="page"
					bulkMenu={<InboxBulkMenu isFa={isFa} deleteAllLabel={t('deleteAll')} pane />}
				/>
				{anyConversation ? (
					<section className="cv-thread cv-thread-empty" aria-hidden="true">
						<span className="cv-empty-orb"><MessagesSquare className="h-5 w-5" /></span>
						<b>{isFa ? 'گفتگویی انتخاب نشده' : 'No conversation selected'}</b>
						<span>{isFa ? 'یکی از گفتگوهای فهرست را باز کنید.' : 'Open one from the list.'}</span>
					</section>
				) : (
					<InboxWelcome isFa={isFa} connections={connections} />
				)}
			</div>
		</div>
	)
}
