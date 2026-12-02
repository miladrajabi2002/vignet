import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { MessagesSquare } from 'lucide-react'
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
import { PageHeader } from '@/components/dashboard/page-header'
import { OverviewHeader } from '@/components/dashboard/overview/header'

export const metadata: Metadata = { title: 'Gold panel fixture', robots: { index: false, follow: false } }

/*
 * Development only: the gold redesign's shell and new surfaces with sample
 * data (no account, no database), for screenshots at several widths and in
 * both themes. /design-preview/gold?theme=dark&view=conversation
 */
export default async function GoldFixture({ searchParams }: { searchParams: Promise<{ theme?: string; view?: string; rail?: string }> }) {
	if (process.env.NODE_ENV !== 'development') notFound()
	const { theme, view, rail } = await searchParams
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
			<div className="cv-inbox-head"><h1>گفتگوها</h1><a className="cv-wait"><i />۴ منتظر شما</a></div>
			<div className="cv-inbox-list">
				<div className="cv-glab">سنجاق‌شده</div>
				<div className="cv-rows">
					{rows.map((row, index) => (
						<div key={index}><div className={index === 0 ? 'cv-row cv-row-on flex items-center' : 'cv-row flex items-center'}><span className="cv-row-link flex min-w-0 flex-1 items-center px-3 py-2.5">
							<ConversationRowBody who={row.who} channel={index % 2 ? 'TELEGRAM' : 'INSTAGRAM'} time={row.time} preview={row.preview} attention={row.attention} open statusLabel="" paid={row.paid} locale="fa" ticks={row.ticks} />
						</span></div></div>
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
			<div className="dashboard-canvas flex min-h-dvh bg-[var(--bg-base)]">
				<Sidebar handedOffCount={4} account={account} instagramLive initialCollapsed={rail === 'min'} capabilities={['products', 'payments', 'instagram'] as never} />
				<div className="flex min-w-0 flex-1 flex-col">
					<Header account={account} handedOffCount={4} instagramConnected />
					<main id="dashboard-main" className="dashboard-shell-content flex-1 pb-10 pt-2 md:pt-1">
						<div className="dashboard-main space-y-4">
							{view === 'conversation' ? (
								<ConversationScreen
									locale="fa"
									initialInfo
									inbox={inbox}
									bar={<ConversationBar conversationId="x" status="HANDED_OFF" who="سارا محمدی" avatar={<span className="grid h-10 w-10 place-items-center rounded-full bg-[#eadfc8] font-bold text-[#2a2418]">س</span>} channel="INSTAGRAM" handle="sara.mhd" backHref="/conversations" backLabel="گفتگوها" adminPanel={false} />}
									thread={
										<div className="conv-thread flex flex-1 flex-col gap-3 p-4" dir="ltr">
											{bubble('them', 'سلام، قیمت این مانتو کتان چنده؟', '۱۰:۳۱')}
											{bubble('us', 'سایز ۳۸ شیری موجود است.', '۱۰:۳۳')}
											<div dir="rtl"><HandoffMarker locale="fa" dateLabel="۱۰:۳۴" reason="تخفیف خرید عمده را فقط شما می‌توانید تأیید کنید" /></div>
											{bubble('us', 'برای ۵ عدد ۱۰٪ تخفیف می‌دهیم.', '۱۰:۴۱')}
										</div>
									}
									details={<div className="cv-who"><span className="grid h-14 w-14 place-items-center rounded-full bg-[#eadfc8] text-xl font-bold text-[#2a2418]">س</span><b>سارا محمدی</b><span>اینستاگرام · ایجنت فروش</span><div className="qacts"><a className="qa"><MessagesSquare />پروفایل</a><a className="qa"><MessagesSquare />سفارش‌ها</a></div></div>}
								/>
							) : (
								<>
									<OverviewHeader lang="fa" date="سه‌شنبه ۱۱ آذر" greeting="صبح بخیر" range="d" agentHref="/agents/x" sentence={[[{ text: '۳ سفارش', strong: true }, { text: ' پولش رسیده و منتظر ارسال است.' }]]} />
									<div className="grid gap-4 lg:grid-cols-[1.55fr_1fr]">
										<div className="rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 shadow-[var(--elev-1)]">کارت اصلی</div>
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
