import { getTranslations, getLocale } from 'next-intl/server'
import { MessagesSquare } from 'lucide-react'
import { requireUser } from '@/lib/session'
import { PageHeader } from '@/components/dashboard/page-header'
import { PaymentReviewStrip } from '@/components/payments/payment-review'
import { ConversationInbox, InboxBulkMenu, type InboxSearchParams } from '@/components/crm/conversation-inbox'
import { dashboardTitle } from '@/lib/dashboard/page-title'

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

	return (
		<div className="flex min-w-0 flex-col gap-3 lg:-mb-6">
			<div className="lg:hidden">
				<PageHeader icon={MessagesSquare} title={t('title')} subtitle={t('subtitle')} actions={<InboxBulkMenu isFa={isFa} deleteAllLabel={t('deleteAll')} />} />
			</div>
			<PaymentReviewStrip workspaceId={user.workspaceId} locale={locale} />
			<div className="cv-screen" data-route="list">
				<ConversationInbox
					workspaceId={user.workspaceId}
					searchParams={searchParams}
					locale={locale}
					mode="page"
					bulkMenu={<InboxBulkMenu isFa={isFa} deleteAllLabel={t('deleteAll')} />}
				/>
				<section className="cv-thread cv-thread-empty" aria-hidden="true">
					<span className="cv-empty-orb"><MessagesSquare className="h-5 w-5" /></span>
					<b>{isFa ? 'گفتگویی انتخاب نشده' : 'No conversation selected'}</b>
					<span>{isFa ? 'یکی از گفتگوهای فهرست را باز کنید.' : 'Open one from the list.'}</span>
				</section>
			</div>
		</div>
	)
}
