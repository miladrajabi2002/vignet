import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { MessagesSquare, Package } from '@/components/ui/icons'
import { ScopedIntlProvider } from '@/components/i18n/scoped-intl-provider'
import { DASHBOARD_CLIENT_MESSAGE_PATHS } from '@/lib/i18n/client-messages'
import { Sidebar } from '@/components/dashboard/sidebar'
import { Header } from '@/components/dashboard/header'
import { ThemeScope, ThemeScript } from '@/components/dashboard/theme'
import type { ShellAccount } from '@/components/dashboard/shell-plan'
import { TodayChats } from '@/components/dashboard/overview/today-chats'
import { ContactsSummary } from '@/components/crm/contacts-summary'
import { ConversationRowBody } from '@/components/crm/conversation-row-body'
import { ConversationBar } from '@/components/crm/conversation-bar'
import { ConversationScreen } from '@/components/crm/conversation-screen'
import { DeliveryTicks, HandoffMarker } from '@/components/crm/conversation-activity'
import { ConversationThread, type ThreadMessage } from '@/components/crm/conversation-thread'
import { PaymentReviewSheet } from '@/components/payments/payment-review-sheet'
import { PageHeader } from '@/components/dashboard/page-header'
import { OverviewHeader } from '@/components/dashboard/overview/header'
import { Suspense } from 'react'
import { ConversationFilters } from '@/components/dashboard/conversation-filters'
import { InboxBulkMenu } from '@/components/crm/conversation-inbox'
import { InboxConversationActions } from '@/components/crm/inbox-conversation-actions'
import { MobileConversationList } from '@/components/crm/mobile-conversation-list'
import { MobileConversationCard } from '@/components/crm/mobile-conversation-card'
import { CommerceTabs } from '@/components/products/commerce-tabs'
import { ProductsToolbar } from '@/components/products/product-grid'
import { ScrollFx } from '@/components/dashboard/scroll-fx'

export const metadata: Metadata = { title: 'Gold panel fixture', robots: { index: false, follow: false } }

/*
 * Development only: the gold redesign's shell and new surfaces with sample
 * data (no account, no database), for screenshots at several widths and in
 * both themes. /design-preview/gold?theme=dark&view=conversation (&short=1), view=inbox
 */
export default async function GoldFixture({ searchParams }: { searchParams: Promise<{ theme?: string; view?: string; rail?: string; admin?: string; short?: string; pay?: string }> }) {
	if (process.env.NODE_ENV !== 'development') notFound()
	const { theme, view, rail, admin, short, pay } = await searchParams
	const account: ShellAccount = { fa: true, plan: 'PRO', planTitle: 'پلن حرفه‌ای', daysLeft: 18, active: true, creditToman: 840_000, businessName: 'بوتیک ماهور' }
	const faces = ['سارا محمدی', 'علی رضایی', 'نگار احمدی', 'مریم حسینی', 'امیر جعفری', 'الهام نوری', 'حامد صادقی'].map((who, index) => ({ id: String(index), who, src: null, channel: 'INSTAGRAM' as const }))
	const rows = [
		{ who: 'سارا محمدی', preview: 'اگه ۵ تا بخرم تخفیف داره؟', time: '۱۰:۴۴', attention: true, paid: false, ticks: null },
		{ who: 'علی رضایی', preview: 'شما: سفارش فردا ارسال می‌شود', time: '۰۹:۱۲', attention: false, paid: true, ticks: 'seen' as const },
		{ who: 'نگار احمدی', preview: 'سایز ۴۰ کی موجود می‌شه؟', time: 'دیروز', attention: true, paid: false, ticks: null },
		{ who: 'مریم حسینی', preview: 'شما: ارسال امروز با پیک انجام می‌شه', time: 'دیروز', attention: false, paid: false, ticks: 'sent' as const },
	]
	const inbox = (
		<section className="cv-inbox cv-inbox-pane">
			<div className="cv-inbox-filters">
				<Suspense>
					<ConversationFilters
						isFa
						activeStatus={undefined}
						activeChannel={undefined}
						statusOptions={[{ key: 'ALL', label: 'همه', count: 20 }, { key: 'HANDED_OFF', label: 'سپرده به شما', count: 4 }, { key: 'OPEN', label: 'باز', count: 5 }, { key: 'RESOLVED', label: 'حل‌شده', count: 11 }]}
						channelOptions={[{ key: 'ALL', label: 'همه', count: 0 }, { key: 'INSTAGRAM', label: 'اینستاگرام', count: 12 }]}
						salesOptions={[{ key: 'ALL', label: 'همه', count: 20 }, { key: 'BUYER', label: 'خریدار احتمالی', count: 6 }]}
						paneHead={<><h1>گفتگوها</h1><a className="cv-wait"><i />۴ منتظر شما</a></>}
						paneActions={<InboxBulkMenu isFa deleteAllLabel="حذف همه" pane />}
					/>
				</Suspense>
			</div>
			<div className="cv-inbox-list">
				<div className="cv-glab">سنجاق‌شده</div>
				<div className="cv-rows">
					{[...rows, ...rows, ...rows].map((row, index) => (
						<div key={index}><div className={index === 0 ? 'cv-row cv-row-on flex items-center' : 'cv-row flex items-center'}><span className="cv-row-link flex min-w-0 flex-1 items-center px-3 py-2.5">
							<ConversationRowBody who={row.who} channel={index % 2 ? 'TELEGRAM' : 'INSTAGRAM'} time={row.time} preview={row.preview} attention={row.attention} open statusLabel="" paid={row.paid} locale="fa" ticks={row.ticks} />
						</span><InboxConversationActions conversationId={`x${index}`} status="OPEN" who={row.who} pinned={false} /></div></div>
					))}
				</div>
			</div>
		</section>
	)
	const bubble = (side: 'us' | 'them', text: string, at: string) => (
		<div className={side === 'us' ? 'flex justify-end' : 'flex justify-start'}>
			<div dir="rtl" className={side === 'us' ? 'max-w-[74%] rounded-[18px] rounded-se-md bg-[var(--bg-muted)] px-3.5 py-2 text-[13.5px] text-[var(--text-primary)]' : 'max-w-[74%] rounded-[18px] rounded-ss-md border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3.5 py-2 text-[13.5px] text-[var(--text-primary)]'}>
				{text}<span className="ms-2 text-[11px] text-[var(--text-muted)]">{at}</span>{side === 'us' && <DeliveryTicks metadata={null} createdAt="2026-12-02T07:00:00Z" seenUntil={Date.parse('2026-12-02T08:00:00Z')} locale="fa" className="ms-1 align-[-3px]" />}
			</div>
		</div>
	)
	return (
		<ScopedIntlProvider messagePaths={DASHBOARD_CLIENT_MESSAGE_PATHS}>
			<ThemeScript theme={theme === 'dark' ? 'dark' : 'light'} />
			<ThemeScope theme={theme === 'dark' ? 'dark' : 'light'} />
			<ScrollFx />
			<div className="dashboard-canvas flex min-h-dvh bg-[var(--bg-base)]">
				<Sidebar handedOffCount={4} account={account} instagramLive initialCollapsed={rail === 'min'} capabilities={['products', 'payments', 'instagram'] as never} />
				<div className="flex min-w-0 flex-1 flex-col">
					<Header account={account} handedOffCount={4} instagramConnected userSwitcher={admin ? { currentUserId: 'me', currentName: 'میلاد', impersonating: admin === 'as' } : undefined} />
					<main id="dashboard-main" className="dashboard-shell-content flex-1 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-2 md:pb-10 md:pt-1">
						<div className="dashboard-main space-y-4">
							{view === 'conversation' ? (
								// The real page's wrapper: phones take back the tab bar's room at the bottom.
								<div className="mx-auto flex min-w-0 flex-col max-md:-mb-[calc(7rem+env(safe-area-inset-bottom))] lg:-mb-6">
								<ConversationScreen
									locale="fa"
									initialInfo
									inbox={inbox}
									bar={<ConversationBar conversationId="x" status="HANDED_OFF" who="سارا محمدی" avatar={<span className="grid h-10 w-10 place-items-center rounded-full bg-[#eadfc8] font-bold text-[#2a2418]">س</span>} channel="INSTAGRAM" handle="sara.mhd" backHref="/conversations" backLabel="گفتگوها" />}
									banner={pay ? <PaymentReviewSheet dock locale="fa" payment={fixturePayment(pay)} /> : undefined}
									thread={short ? (
										// The live thread's own classes (card, scroller, docked reply box); ?short=1 is a one-message chat.
										<div className="conv-thread spatial-surface flex min-h-[36rem] min-w-0 flex-1 flex-col rounded-sheet lg:min-h-0">
											<div className="relative min-h-0 flex-1 space-y-3 p-4" dir="ltr">
												{bubble('them', 'سلام، قیمت این مانتو کتان چنده؟', '۱۰:۳۱')}
												{!short && <>
													{bubble('us', 'سایز ۳۸ شیری موجود است.', '۱۰:۳۳')}
													<div dir="rtl"><HandoffMarker locale="fa" dateLabel="۱۰:۳۴" reason="تخفیف خرید عمده را فقط شما می‌توانید تأیید کنید" /></div>
													{bubble('us', 'برای ۵ عدد ۱۰٪ تخفیف می‌دهیم.', '۱۰:۴۱')}
												</>}
											</div>
											<div className="conv-composer sticky bottom-0 z-20 shrink-0 border-t border-[var(--border-subtle)] bg-white/95 p-3 lg:static lg:bg-transparent">
												<div className="flex h-12 items-center rounded-full border border-[var(--border-default)] px-4 text-[13px] text-[var(--text-muted)]">پاسخ شما…</div>
											</div>
										</div>
									) : (
										// The real thread and reply box with sample messages (?pay=1 docks a payment review).
										<ConversationThread
											conversationId="fixture"
											locale="fa"
											channel="INSTAGRAM"
											tools={{ payment: null, products: null }}
											customerSeenAt={null}
											initialMessages={pay ? payThread(pay) : SAMPLE_THREAD}
										/>
									)}
									details={<div className="cv-who"><span className="grid h-14 w-14 place-items-center rounded-full bg-[#eadfc8] text-xl font-bold text-[#2a2418]">س</span><b>سارا محمدی</b><span>اینستاگرام · ایجنت فروش</span><div className="qacts"><a className="qa"><MessagesSquare />پروفایل</a><a className="qa"><MessagesSquare />سفارش‌ها</a></div></div>}
								/>
								</div>
							) : view === 'products' ? (
								// «فروش» › products: section tabs + the list's sticky search bar
								// (artifact «هدر چسبان و جستجو», option A). Scroll on a phone width.
								<>
									<CommerceTabs active="products" productsLabel="محصولات" ordersLabel="سفارش‌ها" requestsLabel="درخواست‌ها" attention={{ orders: 3, requests: 1 }} />
									<ProductsToolbar categories={[]} defaultQuery="" defaultSort="newest" defaultCategory="" defaultStock="" totalResults={24} storeLabel="ووکامرس" storeTone="ok" />
									<div className="spatial-surface overflow-hidden rounded-card">
										{Array.from({ length: 24 }, (_, index) => (
											<div key={index} className="flex items-center gap-3 border-b border-[var(--border-subtle)] px-3.5 py-4 last:border-b-0">
												<span className="grid h-11 w-11 shrink-0 place-items-center rounded-[14px] bg-[var(--bg-muted)] text-[var(--text-secondary)]"><Package className="h-5 w-5" aria-hidden="true" /></span>
												<span className="min-w-0 flex-1">
													<b className="block truncate text-[14px]">شارژ اعتبار پاسخ {new Intl.NumberFormat('fa-IR').format((index + 1) * 50_000)} تومانی</b>
													<small className="block text-[12px] text-[var(--text-muted)]">شارژ اعتبار پاسخ هوش مصنوعی · نامحدود</small>
												</span>
											</div>
										))}
									</div>
								</>
							) : view === 'inbox' ? (
								// The phone inbox (page mode) with sample rows.
								<div className="flex min-w-0 flex-col gap-3">
									<PageHeader icon={MessagesSquare} title="گفتگوها" subtitle="۴ منتظر شما · ۶ اتصال" actions={<InboxBulkMenu isFa deleteAllLabel="حذف همه" />} />
									<div className="cv-screen" data-route="list">
										<section className="cv-inbox">
											<div className="cv-inbox-filters sticky-under-header z-20">
												<Suspense>
													<ConversationFilters
														isFa
														activeStatus={undefined}
														activeChannel={undefined}
														statusOptions={[{ key: 'ALL', label: 'همه', count: 20 }, { key: 'HANDED_OFF', label: 'سپرده به شما', count: 4 }, { key: 'OPEN', label: 'باز', count: 5 }, { key: 'RESOLVED', label: 'حل‌شده', count: 11 }]}
														channelOptions={[{ key: 'ALL', label: 'همه', count: 0 }]}
														salesOptions={[{ key: 'ALL', label: 'همه', count: 20 }, { key: 'BUYER', label: 'خریدار احتمالی', count: 6 }]}
													/>
												</Suspense>
											</div>
											<div className="cv-inbox-meta"><p className="text-[12px]">۲۰ گفتگو</p></div>
											<div className="cv-inbox-list">
												<MobileConversationList
													empty={null}
													rows={[
														{ id: '__pinned', content: <div className="cv-glab">سنجاق‌شده</div> },
														...rows.slice(0, 2).map((row, index) => ({ id: `p${index}`, content: <MobileConversationCard conversationId={`p${index}`} who={row.who} relativeTimeLabel={row.time} channel="INSTAGRAM" status="OPEN" statusLabel="" attention={row.attention} lastCustomerMessage={null} preview={row.preview} locale="fa" paidWaiting={row.paid} pinned ticks={row.ticks} /> })),
														{ id: '__all', content: <div className="cv-glab">همهٔ گفتگوها</div> },
														...[...rows, ...rows].map((row, index) => ({ id: `r${index}`, content: <MobileConversationCard conversationId={`r${index}`} who={row.who} relativeTimeLabel={row.time} channel={index % 2 ? 'TELEGRAM' : 'INSTAGRAM'} status="OPEN" statusLabel="" attention={row.attention} lastCustomerMessage={null} preview={row.preview} locale="fa" paidWaiting={row.paid} ticks={row.ticks} /> })),
													]}
												/>
											</div>
										</section>
									</div>
								</div>
							) : (
								<>
									<OverviewHeader lang="fa" date="سه‌شنبه ۱۱ آذر" greeting="صبح بخیر" agentHref="/agents/x" sentence={[[{ text: '۳ سفارش', strong: true }, { text: ' پولش رسیده و منتظر ارسال است.' }]]} />
									<div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
										<div className="rounded-card border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 shadow-[var(--elev-1)]">کارت اصلی</div>
										<TodayChats lang="fa" today={128} yesterdaySoFar={114} talkingNow={8} faces={faces} />
									</div>
									<PageHeader icon={MessagesSquare} title="مشتریان" subtitle="۲٬۸۴۷ نفر از ۴ اتصال" />
									<ContactsSummary fa stats={{ activeMonth: 2184, activePrevMonth: 2018, wroteThisWeek: 312, total: 2847, stages: { lead: 1412, qualified: 806, customer: 482, lost: 147 }, newMonth: 186, waiting: 23, faces: faces.map((face) => ({ id: face.id, name: face.who, src: null })) }} />
								</>
							)}
						</div>
					</main>
				</div>
			</div>
		</ScopedIntlProvider>
	)
}

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 7, minute)).toISOString()
const SAMPLE_THREAD: ThreadMessage[] = [
	{ id: 'm1', role: 'USER', content: 'سلام، قیمت این مانتو کتان چنده؟', createdAt: at(31), contentType: 'TEXT', metadata: null },
	{ id: 'm2', role: 'ASSISTANT', content: 'سلام سارا جان، مانتو کتان ۱٬۸۶۰٬۰۰۰ تومان است و سایز ۳۸ شیری موجود است.', createdAt: at(32), contentType: 'TEXT', metadata: { vigentoReceipts: [{ kind: 'link_shared' }], delivery: { status: 'sent' } } },
	{ id: 'm3', role: 'ASSISTANT', content: '', createdAt: at(33), contentType: 'TEXT', metadata: { vigentoOutbound: { scenario: { id: 's1', type: 'COMMENT', name: 'قیمت در دایرکت' }, parts: [{ kind: 'text', via: 'direct', text: 'قیمت و لینک خرید را در دایرکت فرستادیم 🌿' }] } } },
	{ id: 'm4', role: 'USER', content: 'اگه ۳ تا بخرم تخفیف داره؟', createdAt: at(36), contentType: 'TEXT', metadata: null },
	{ id: 'm5', role: 'ASSISTANT', content: 'برای ۳ عدد ۱۰٪ تخفیف می‌دهیم؛ جمع می‌شود ۵٬۵۸۰٬۰۰۰ تومان.', createdAt: at(39), contentType: 'TEXT', metadata: { operator: true, delivery: { status: 'sent' } } },
	{ id: 'm6', role: 'USER', content: 'واریز کردم', createdAt: at(41), contentType: 'TEXT', metadata: null },
]

// ?pay=1 (a claim), ?pay=wait (waiting for the transfer), ?pay=part (the rest
// after a short deposit): the payment card in the thread and the docked bar.
const PAY_AMOUNT = 5_580_412
const PAY_PART = 2_000_000
function fixturePayment(pay: string) {
	// On a ten-minute grid, so a screenshot script's route mock can name the same deadline.
	const expiresAt = new Date(Math.ceil(Date.now() / 600_000) * 600_000 + 10 * 60_000).toISOString()
	const base = { id: 'p1', authority: 'fixture-pay-0001', code: '1024', bankKey: 'maskan', last4: '2046', customerName: 'سارا', expiresAt, holdUntil: new Date(Date.parse(expiresAt) + 2 * 3_600_000).toISOString() }
	if (pay === 'wait') return { ...base, status: 'PENDING' as const, payAmount: PAY_AMOUNT, partialAmount: 0, claimedAt: null }
	if (pay === 'part') return { ...base, status: 'PENDING' as const, payAmount: PAY_AMOUNT - PAY_PART, partialAmount: PAY_PART, claimedAt: null }
	return { ...base, status: 'CLAIMED' as const, payAmount: PAY_AMOUNT, partialAmount: 0, claimedAt: new Date(Date.now() - 4 * 60_000).toISOString() }
}
function payThread(pay: string): ThreadMessage[] {
	const payment = fixturePayment(pay)
	const card = (amount: number, expiresAt: string) => `[[cardpay:${JSON.stringify({ code: '1024', authority: payment.authority, url: 'https://vigent.me/pay/fixture-pay-0001', bankKey: 'maskan', pan: '6280231144792046', holder: 'مهسا کریمی', amount, expiresAt, claim: true, status: 'PENDING', lang: 'fa' })}]]`
	const first = { id: 'c1', role: 'ASSISTANT' as const, content: `سفارش شما ثبت شد. مبلغ را دقیق به این کارت واریز کنید:\n${card(PAY_AMOUNT, pay === 'part' ? new Date(Date.now() - 6 * 60_000).toISOString() : payment.expiresAt)}`, createdAt: at(40), contentType: 'TEXT', metadata: { delivery: { status: 'sent' } } }
	const thread: ThreadMessage[] = [...SAMPLE_THREAD.slice(0, 5), first]
	if (pay === 'part') {
		thread.push({ id: 'c2', role: 'USER', content: 'دو میلیون فعلا زدم', createdAt: at(41), contentType: 'TEXT', metadata: null })
		thread.push({ id: 'c3', role: 'ASSISTANT', content: `۲٬۰۰۰٬۰۰۰ تومان رسید؛ بقیه را به همین کارت واریز کنید:\n${card(payment.payAmount, payment.expiresAt)}`, createdAt: at(43), contentType: 'TEXT', metadata: { delivery: { status: 'sent' } } })
	} else if (pay !== 'wait') thread.push({ ...SAMPLE_THREAD[5] })
	return thread
}
