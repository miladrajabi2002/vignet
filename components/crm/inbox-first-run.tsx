import Link from 'next/link'
import { Bot, Check, MessagesSquare, Plug, Search, UserCheck } from '@/components/ui/icons'

/*
 * Desktop empty inbox (≥1024px). The list column is only 300px wide, so it
 * holds a quiet note over faded ghost rows; the wide conversation pane carries
 * the real first-run screen (what happens here, and the one next step).
 * Phones and tablets keep LiveEmptyState full width.
 */

/** The list column's note: where rows will appear, or why a filter found nothing. */
export function InboxListEmpty({ isFa, filtered }: { isFa: boolean; filtered: boolean }) {
	if (filtered) {
		return (
			<div className="cv-list-empty">
				<span className="cv-list-empty-icon"><Search className="h-4 w-4" /></span>
				<b>{isFa ? 'با این فیلتر چیزی پیدا نشد' : 'Nothing matches these filters'}</b>
				<span>{isFa ? 'فیلترها را کمتر کنید یا عبارت دیگری جستجو کنید.' : 'Loosen the filters or try another search.'}</span>
			</div>
		)
	}
	return (
		<div className="cv-list-empty cv-list-empty-ghost">
			<div className="cv-ghost-rows" aria-hidden="true">
				{[0, 1, 2, 3].map((i) => (
					<div key={i} className="cv-ghost-row">
						<i className="cv-ghost-av" />
						<span><i style={{ width: `${[46, 38, 52, 34][i]}%` }} /><i style={{ width: `${[78, 64, 70, 58][i]}%` }} /></span>
					</div>
				))}
			</div>
			<b>{isFa ? 'هنوز گفتگویی نیست' : 'No conversations yet'}</b>
			<span>{isFa ? 'اولین پیام که برسد، همین‌جا می‌نشیند.' : 'The first message will land right here.'}</span>
		</div>
	)
}

/** The conversation pane before the workspace has ever had a conversation. */
export function InboxWelcome({ isFa, connections }: { isFa: boolean; connections: number }) {
	const connected = connections > 0
	const nf = new Intl.NumberFormat(isFa ? 'fa-IR' : 'en-US')
	const steps = [
		{
			icon: Plug,
			done: connected,
			title: connected
				? (isFa ? `${nf.format(connections)} اتصال فعال است` : `${connections} ${connections === 1 ? 'connection' : 'connections'} active`)
				: (isFa ? 'یک اتصال اضافه کنید' : 'Add a connection'),
			body: isFa ? 'اینستاگرام، تلگرام، واتساپ، بله، روبیکا یا ویجت سایت.' : 'Instagram, Telegram, WhatsApp, Bale, Rubika or your site widget.',
		},
		{
			icon: Bot,
			done: false,
			title: isFa ? 'ایجنت جواب می‌دهد' : 'Your agent replies',
			body: isFa ? 'هر پیام تازه همین‌جا می‌آید و ایجنت به‌جای شما پاسخ می‌دهد.' : 'Every new message shows up here and the agent answers for you.',
		},
		{
			icon: UserCheck,
			done: false,
			title: isFa ? 'هر جا لازم شد، شما وارد شوید' : 'Step in when it matters',
			body: isFa ? 'گفتگوهایی که به شما سپرده می‌شوند تا جوابشان را بدهید در «منتظر شما» می‌مانند.' : 'Conversations handed to you wait under “Waiting for you” until you answer.',
		},
	]

	return (
		<section className="cv-thread cv-welcome" aria-labelledby="cv-welcome-title">
			<div className="cv-welcome-inner">
				<div className="cv-welcome-art" aria-hidden="true">
					<div className="cv-welcome-bubble cv-welcome-in">{isFa ? 'سلام، این مدل موجوده؟' : 'Hi, is this one in stock?'}</div>
					<div className="cv-welcome-bubble cv-welcome-out">{isFa ? 'سلام! بله، موجوده.' : 'Hi! Yes, it is.'}</div>
					<span className="cv-welcome-orb"><MessagesSquare className="h-5 w-5" /></span>
				</div>

				<h2 id="cv-welcome-title">
					{connected
						? (isFa ? 'همه‌چیز وصل است؛ منتظر اولین پیام' : 'All connected — waiting for the first message')
						: (isFa ? 'صندوق گفتگوها آماده است' : 'Your inbox is ready')}
				</h2>
				<p>
					{connected
						? (isFa ? 'تا مشتری پیام بدهد، گفتگو همین‌جا باز می‌شود. برای امتحان، خودتان از یکی از اتصال‌ها پیام بفرستید.' : 'As soon as a customer writes, the conversation opens here. To try it, send a message yourself through one of your connections.')
						: (isFa ? 'یک اتصال اضافه کنید تا پیام مشتری‌ها از همهٔ پیام‌رسان‌ها، همین‌جا کنار هم بیاید.' : 'Add a connection and messages from every app will land here side by side.')}
				</p>

				<ol className="cv-welcome-steps">
					{steps.map((step, i) => (
						<li key={i} data-done={step.done || undefined}>
							<span className="cv-welcome-step-icon">
								{step.done ? <Check className="h-4 w-4" /> : <step.icon className="h-4 w-4" />}
							</span>
							<span className="cv-welcome-step-text">
								<b>{step.title}</b>
								<span>{step.body}</span>
							</span>
						</li>
					))}
				</ol>

				<Link
					href="/integrations"
					className={connected ? 'cv-welcome-cta cv-welcome-cta-quiet' : 'cv-welcome-cta'}
				>
					{connected ? (isFa ? 'مدیریت اتصال‌ها' : 'Manage connections') : (isFa ? 'افزودن اولین اتصال' : 'Add your first connection')}
				</Link>
			</div>
		</section>
	)
}
