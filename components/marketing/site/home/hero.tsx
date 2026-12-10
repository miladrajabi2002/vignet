import Link from '@/components/marketing/marketing-link'
import type { CSSProperties, ReactNode } from 'react'
import { ArrowLeftRight, CalendarDays, CircleCheck, MoonStar, PackageCheck, ShoppingBag, Sparkles, UserRound } from '@/components/marketing/site/sprite-icons'
import { cn } from '@/lib/utils'
import { ChannelBadge, channelsFor, type ChannelId } from '../channels'
import { HeroAskButton } from './hero-ask-button'
import { ForwardArrow, SectionPill, SIGNUP_HREF, btnDark, btnGhost, btnLg, type IconType, type SiteLocale } from '../ui'

const COPY = {
	fa: {
pill: 'ایجنت هوش مصنوعی برای کسب‌وکارها',
		h1a: 'جواب مشتری را',
		h1b: 'به ویجنت بسپارید',
		lead: 'در اینستاگرام، تلگرام، بله، روبیکا و سایت از روی محصولات و اطلاعات خودتان جواب می‌دهد، می‌فروشد و نوبت ثبت می‌کند؛ همه در یک پنل.',
		start: 'شروع رایگان',
		how: 'از ویجنت بپرس',
		stageLabel: 'نمایش زندهٔ عملکرد ویجنت',
		inputs: 'ورودی · سایت و پیام‌رسان‌ها',
		outputs: 'خروجی · نتیجهٔ ثبت‌شده',
		agent: 'ویجنت',
		thinking: 'در حال پاسخ‌گویی از دانش شما',
		incoming: [
			{ who: 'سارا · دایرکت اینستاگرام', color: '#be185d', text: 'سلام! کت گرامی مشکی سایز M موجوده؟' },
			{ who: 'امیر · تلگرام', color: '#0369a1', text: 'سفارش پیتزای من کی می‌رسه؟' },
			{ who: 'نگار · ویجت سایت', color: '#111111', text: 'جمعه ساعت ۵ وقت مشاوره دارید؟' },
		],
		replies: [
			{ text: 'بله سارا جان، M و L موجوده؛ ۲٬۴۸۰٬۰۰۰ تومان. کارت محصول رو فرستادم.', source: 'منبع: کاتالوگ محصولات' },
			{ text: 'سفارش شما در مسیر است و حداکثر ۲۵ دقیقهٔ دیگر می‌رسد.', source: 'منبع: وضعیت سفارش' },
			{ text: 'جمعه ۱۷:۰۰ خالی است؛ با نام و شماره، رزروش قطعی می‌شود.', source: 'منبع: تقویم و ظرفیت زنده' },
		],
		/* One annotation per beat, floating over the reply it explains. */
		chips: ['از موجودی ووکامرس خواند', '۲:۴۰ بامداد، جواب داده شد', 'بدون دخالت شما ثبت شد'],
		results: [
			{ title: 'سفارش ثبت شد', detail: 'کت گرامی مشکی · لینک پرداخت ارسال شد', short: 'لینک پرداخت ارسال شد' },
			{ title: 'نوبت رزرو شد', detail: 'جمعه ۱۷:۰۰ · بدون تداخل زمانی', short: 'بدون تداخل زمانی' },
			{ title: 'پروندهٔ مشتری به‌روز شد', detail: 'برچسب «قصد خرید بالا» در CRM', short: 'قصد خرید بالا', mobileTitle: 'CRM به‌روز شد' },
			{ title: 'تحویل به اپراتور', detail: 'همراه خلاصهٔ کامل گفتگو', short: 'با خلاصهٔ کامل' },
		],
	},
	en: {
pill: 'An AI agent for businesses',
		h1a: 'Hand your customer replies',
		h1b: 'to Vigent',
		lead: 'On Instagram, Telegram and your website it answers from your own products and data — and sells and books for you, all in one panel.',
		start: 'Start free',
		how: 'Ask Vigent',
		stageLabel: 'Live view of Vigent at work',
		inputs: 'Input · every channel',
		outputs: 'Output · recorded result',
		agent: 'Vigent',
		thinking: 'Answering from your knowledge',
		incoming: [
			{ who: 'Sara · Instagram DM', color: '#be185d', text: 'Hi! Is the black cardigan in size M?' },
			{ who: 'Adam · Telegram', color: '#0369a1', text: 'When will my pizza order arrive?' },
			{ who: 'Nina · Website widget', color: '#111111', text: 'Any consultation slot Friday at 5?' },
		],
		replies: [
			{ text: 'Yes Sara, M and L are in stock — $79. I sent the product card.', source: 'Source: product catalog' },
			{ text: 'Your order is on its way and arrives within 25 minutes.', source: 'Source: order status' },
			{ text: 'Friday 17:00 is free — share your name and number to confirm.', source: 'Source: live calendar & capacity' },
		],
		chips: ['Read live WooCommerce stock', '2:40 AM · answered', 'Booked without you'],
		results: [
			{ title: 'Order placed', detail: 'Payment link sent', short: 'Payment link sent' },
			{ title: 'Booking confirmed', detail: 'Friday 17:00 · no clash', short: 'No double booking', mobileTitle: 'Booked' },
			{ title: 'CRM record updated', detail: '“High intent” tag added', short: 'High purchase intent', mobileTitle: 'CRM updated' },
			{ title: 'Handed to a human', detail: 'With a full summary', short: 'With full summary', mobileTitle: 'Handed off' },
		],
	},
} as const

/*
 * The stage's timeline (12s loop, the vg-cN / vg-rN clock in site.css):
 * Sara's DM (Instagram) → product reply → "Order placed";
 * Amir's question (Telegram) → order status → "CRM record updated";
 * Negar's request (website) → free slot → "Booking confirmed".
 * `inAt`/`outAt` are packet launch times in seconds (negative = already in
 * flight when the loop starts); `channel` names the channel the message
 * comes from, `result` indexes the results column.
 */
/**
 * W8 (owner's pick): the agent's reply is written out word by word once the
 * thinking dots stop, instead of landing as a finished block. Plain inline
 * spans on the hero's 12s clock (`.vg-w1`–`.vg-w3` in site.css), 35ms apart,
 * so the bubble keeps its size and bidi order; reduced motion shows the text.
 */
const TYPED_CLOCK = ['vg-w1', 'vg-w2', 'vg-w3'] as const

function TypedReply({ text, beat }: { text: string; beat: number }) {
	const words = text.split(' ')
	return (
		<>
			{words.map((word, index) => (
				<span key={index} className={TYPED_CLOCK[beat]} style={{ '--w': index } as CSSProperties}>
					{index > 0 ? ' ' : ''}
					{word}
				</span>
			))}
		</>
	)
}

const HERO_BEATS: readonly { channel: ChannelId; inAt: number; result: number; outAt: number }[] = [
	{ channel: 'instagram', inAt: -0.5, result: 0, outAt: 1.4 },
	{ channel: 'telegram', inAt: 3.3, result: 2, outAt: 5.4 },
	{ channel: 'site', inAt: 7.3, result: 1, outAt: 9.4 },
]
/* A channel glows while its beat's message is in flight. */
const CHANNEL_GLOW: Partial<Record<ChannelId, string>> = { instagram: 'vg-g1', telegram: 'vg-g2', site: 'vg-g3' }
/* Result cards light when their reply lands; handoff stays at rest (none of
   these three conversations needed a human). */
const RESULT_LIT = ['vg-l1', 'vg-l3', 'vg-l2', '']

/* The chips ride the reply clock (vg-rN) a beat later, so each one lands as
   an annotation on the answer it describes. */
const CHIP_ICONS: { icon: IconType; color: string }[] = [
	{ icon: PackageCheck, color: '#15803d' },
	{ icon: MoonStar, color: '#8a6300' },
	{ icon: CircleCheck, color: '#1d4ed8' },
]
const REPLY_CLOCK = ['vg-r1', 'vg-r2', 'vg-r3']

function HeroChip({ index, text, small = false }: { index: number; text: string; small?: boolean }) {
	const { icon: Icon, color } = CHIP_ICONS[index]
	return (
		<span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-vg-line bg-white font-medium text-vg-ink shadow-[0_12px_28px_-14px_rgba(17,17,17,0.35)]', small ? 'h-[26px] px-2.5 text-[11.5px]' : 'h-[30px] px-3 text-[12.5px]')}>
			<Icon aria-hidden className={small ? 'size-3.5' : 'size-4'} strokeWidth={2} style={{ color }} />
			{text}
		</span>
	)
}

const RESULT_ICONS: { icon: IconType; tint: string; color: string }[] = [
	{ icon: ShoppingBag, tint: '#dcfce7', color: '#15803d' },
	{ icon: CalendarDays, tint: '#dbeafe', color: '#1d4ed8' },
	{ icon: UserRound, tint: '#f3e8ff', color: '#7e22ce' },
	{ icon: ArrowLeftRight, tint: '#fef3c7', color: '#b45309' },
]

export function Hero({ locale, proof }: { locale: SiteLocale; proof?: ReactNode }) {
	const copy = COPY[locale]
	return (
		// data-vg-hero: the one block allowed to keep looping on phones (MotionPauser).
		<section data-vg-hero className="relative flex flex-col items-center px-4 pt-[88px] text-center lg:pt-[142px]">
			<div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[470px] -translate-x-1/2 rounded-[50%] bg-[radial-gradient(closest-side,rgba(242,200,91,0.30),rgba(245,245,243,0))] lg:top-10 lg:h-[520px] lg:w-[900px]" />
			<SectionPill icon={Sparkles}>{copy.pill}</SectionPill>
			<h1 className="relative mt-[18px] text-[36px] font-bold leading-[1.35] md:text-[48px] md:leading-[1.3] lg:mt-7 lg:text-[52px] lg:leading-[1.25] xl:text-[60px] xl:leading-[1.22]">
				{copy.h1a}
				<br className="md:hidden" /> {copy.h1b}
			</h1>
			<p className="relative mt-3.5 max-w-[640px] text-[15px] leading-[1.95] text-vg-sub lg:mt-6 lg:text-[18px] lg:leading-[1.9]">{copy.lead}</p>
			<div className="relative mt-5 flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:gap-3 lg:mt-9">
				<Link href={SIGNUP_HREF} prefetch={false} className={cn(btnDark, btnLg, 'vg-sheen w-full sm:w-auto')}>
					{copy.start}
					<ForwardArrow locale={locale} className="size-[18px]" />
				</Link>
				{/* Opens «از ویجنت بپرس»: the chat in place on desktop, the sheet on
				    phones. A live dot says someone answers right now. */}
				<HeroAskButton className={cn(btnGhost, btnLg, 'w-full sm:w-auto lg:px-6')}>
					<span aria-hidden className="relative inline-flex size-2.5 shrink-0">
						<span className="absolute inset-0 animate-ping rounded-full bg-emerald-500/60 motion-reduce:animate-none" />
						<span className="relative size-2.5 rounded-full bg-emerald-500" />
					</span>
					{copy.how}
				</HeroAskButton>
			</div>
			{/* C-1: live, real numbers (HeroProof); nothing when they are still small. */}
			{proof}

			<div role="img" aria-label={copy.stageLabel} className="vg-anim relative mt-6 w-full md:mt-10 lg:mt-14">
				<WideStage locale={locale} geo={STAGE_DESKTOP} className="hidden lg:flex" />
				<WideStage locale={locale} geo={STAGE_TABLET} className="hidden md:flex lg:hidden" />
				<MobileStage locale={locale} />
			</div>
		</section>
	)
}

/* ── Wide stage: channels → agent → recorded results on a fixed grid ─────
   Desktop draws it at 1200×480; tablets get the same three columns on a
   760×500 grid (narrower cards, shorter result lines) instead of the phone
   stack floating between two empty margins. */

type Box = { x: number; y: number; w: number; h?: number }
type StageGeo = {
	W: number
	H: number
	/** Class that scales the whole canvas on viewports narrower than it. */
	zoomClass: string
	channel: { x: number; w: number }
	result: { x: number; w: number }
	/** Bubbles, thinking pill and annotation chips share the centre column. */
	bubble: { x: number; w: number; replyY: number }
	think: { x: number; w: number }
	chips: { x: number; w: number }
	ring: { x: number }
	core: { x: number }
	/** Control points of the inbound / outbound curves (x only; y is shared). */
	inCurve: [number, number, number]
	outCurve: [number, number, number, number]
	compact: boolean
}

const STAGE_DESKTOP: StageGeo = {
	W: 1200, H: 480, zoomClass: 'vg-stage',
	channel: { x: 1000, w: 170 },
	result: { x: 30, w: 260 },
	bubble: { x: 468, w: 264, replyY: 378 },
	think: { x: 470, w: 260 },
	chips: { x: 440, w: 320 },
	ring: { x: 516 },
	core: { x: 526 },
	inCurve: [850, 820, 690],
	outCurve: [510, 400, 410, 290],
	compact: false,
}
const STAGE_TABLET: StageGeo = {
	W: 760, H: 500, zoomClass: 'vg-tstage',
	channel: { x: 594, w: 150 },
	result: { x: 16, w: 214 },
	bubble: { x: 262, w: 236, replyY: 376 },
	think: { x: 250, w: 260 },
	chips: { x: 235, w: 290 },
	ring: { x: 296 },
	core: { x: 306 },
	inCurve: [545, 525, 470],
	outCurve: [290, 262, 262, 230],
	compact: true,
}

function place(box: Box, mirror: boolean, width: number): CSSProperties {
	return { position: 'absolute', top: box.y, left: mirror ? width - box.x - box.w : box.x, width: box.w, ...(box.h ? { height: box.h } : {}) }
}
const mx = (x: number, mirror: boolean, width: number) => (mirror ? width - x : x)

function WideStage({ locale, geo, className }: { locale: SiteLocale; geo: StageGeo; className: string }) {
	const copy = COPY[locale]
	const m = locale === 'en'
	const W = geo.W
	const channels = channelsFor(locale)
	// Six rows fill the column; fewer are centred on the agent (y = 240).
	const rowTop = 50 + (6 - channels.length) * 34
	const inPaths = channels.map((_, i) => {
		const y = rowTop + 26 + i * 68
		return `M${mx(geo.channel.x, m, W)} ${y} C ${mx(geo.inCurve[0], m, W)} ${y}, ${mx(geo.inCurve[1], m, W)} 240, ${mx(geo.inCurve[2], m, W)} 240`
	})
	const outPaths = [96, 198, 300, 402].map((y) => `M${mx(geo.outCurve[0], m, W)} 240 C ${mx(geo.outCurve[1], m, W)} 240, ${mx(geo.outCurve[2], m, W)} ${y}, ${mx(geo.outCurve[3], m, W)} ${y}`)
	const beatPath = (id: ChannelId) => inPaths[channels.findIndex((channel) => channel.id === id)]
	const bubbleIn = m ? '16px 16px 16px 4px' : '16px 16px 4px 16px'
	const bubbleOut = m ? '16px 16px 4px 16px' : '16px 16px 16px 4px'

	return (
		<div className={cn('justify-center', className)}>
			<div className={cn(geo.zoomClass, 'vg-dots relative shrink-0 overflow-hidden rounded-sheet border border-vg-line bg-white text-start shadow-[0_50px_90px_-56px_rgba(17,17,17,0.45)]')} style={{ width: W, height: geo.H }} aria-hidden>
				<svg width={W} height={geo.H} viewBox={`0 0 ${W} ${geo.H}`} fill="none" className="absolute inset-0">
					{inPaths.map((d) => <path key={d} className="vg-flow" d={d} stroke="var(--text-muted)" strokeOpacity={0.35} strokeWidth={1.5} />)}
					{outPaths.map((d) => <path key={d} className="vg-flow" d={d} stroke="var(--text-muted)" strokeOpacity={0.35} strokeWidth={1.5} />)}
				</svg>
				{/* One packet per real event: each message leaves its own channel just
				    before its bubble appears, and each recorded result is sent the
				    moment its reply lands (see HERO_BEATS). */}
				{HERO_BEATS.map((beat) => (
					<div key={`in-${beat.channel}`} className="vg-pkt vg-shot" style={{ background: 'var(--text-muted)', boxShadow: '0 0 0 4px rgba(17, 17, 17, .12)', offsetPath: `path('${beatPath(beat.channel)}')`, animationDelay: `${beat.inAt}s` }} />
				))}
				{HERO_BEATS.map((beat) => (
					<div key={`out-${beat.result}`} className="vg-pkt vg-shot" style={{ background: '#15803d', boxShadow: '0 0 0 4px rgba(21,128,61,0.15)', offsetPath: `path('${outPaths[beat.result]}')`, animationDelay: `${beat.outAt}s` }} />
				))}

				<div className="text-[12px] font-medium text-vg-cap" style={place({ x: geo.channel.x, y: 18, w: geo.channel.w }, m, W)}>{copy.inputs}</div>
				<div className="text-[12px] font-medium text-vg-cap" style={place({ x: geo.result.x, y: 18, w: geo.result.w }, m, W)}>{copy.outputs}</div>

				{channels.map((channel, i) => (
					<div
						key={channel.id}
						className={cn('flex items-center gap-2.5 rounded-control border border-vg-line bg-white px-2 font-medium', geo.compact ? 'text-[13px]' : 'text-[14px]', CHANNEL_GLOW[channel.id])}
						style={place({ x: geo.channel.x, y: rowTop + i * 68, w: geo.channel.w, h: 52 }, m, W)}
					>
						<ChannelBadge channel={channel} />
						{channel.label[locale]}
					</div>
				))}

				{copy.incoming.map((msg, i) => (
					<div
						key={msg.who}
						className={cn('border border-vg-line bg-white px-3.5 py-2.5 text-[13px] leading-[1.8] shadow-[0_16px_30px_-20px_rgba(17,17,17,0.4)]', ['vg-c1', 'vg-c2', 'vg-c3'][i])}
						style={{ ...place({ x: geo.bubble.x, y: 52, w: geo.bubble.w }, m, W), borderRadius: bubbleIn }}
					>
						<div className="text-[12px] font-medium" style={{ color: msg.color }}>{msg.who}</div>
						{msg.text}
					</div>
				))}

				<div className="vg-ring rounded-full border-[1.5px] border-black/25" style={place({ x: geo.ring.x, y: 156, w: 168, h: 168 }, m, W)} />
				<div className="vg-ring rounded-full border-[1.5px] border-black/25 [animation-delay:1.4s]" style={place({ x: geo.ring.x, y: 156, w: 168, h: 168 }, m, W)} />
				<div className="flex items-center justify-center rounded-full border border-vg-line bg-white shadow-[0_24px_50px_-24px_rgba(17,17,17,0.45)]" style={place({ x: geo.core.x, y: 166, w: 148, h: 148 }, m, W)}>
					<div className="flex size-[104px] flex-col items-center justify-center gap-0.5 rounded-full bg-vg-ink text-white">
						<Sparkles className="vg-spin size-6 text-white" strokeWidth={1.8} />
						<span className="text-[15px] font-bold">{copy.agent}</span>
					</div>
				</div>
				<div className="vg-think flex justify-center" style={place({ x: geo.think.x, y: 334, w: geo.think.w }, m, W)}>
					<Thinking label={copy.thinking} />
				</div>

				{copy.replies.map((reply, i) => (
					<div
						key={reply.source}
						className={cn('bg-vg-ink px-3.5 py-2.5 text-[13px] leading-[1.8] text-white', ['vg-r1', 'vg-r2', 'vg-r3'][i])}
						style={{ ...place({ x: geo.bubble.x, y: geo.bubble.replyY, w: geo.bubble.w }, m, W), borderRadius: bubbleOut }}
					>
						<TypedReply text={reply.text} beat={i} />
						<div className={cn('mt-0.5 text-[12px] text-white', TYPED_CLOCK[i])} style={{ '--w': reply.text.split(' ').length } as CSSProperties}>{reply.source}</div>
					</div>
				))}
				{copy.chips.map((chip, i) => (
					<div
						key={chip}
						className={cn('flex [animation-delay:.4s]', REPLY_CLOCK[i], i === 1 ? 'justify-end' : 'justify-start')}
						style={place({ x: geo.chips.x, y: 336, w: geo.chips.w }, m, W)}
					>
						<HeroChip index={i} text={chip} />
					</div>
				))}

				{copy.results.map((result, i) => {
					const { icon: Icon, tint, color } = RESULT_ICONS[i]
					return (
						<div
							key={result.title}
							className={cn('flex items-center rounded-2xl border border-vg-line bg-white', geo.compact ? 'gap-2.5 px-3' : 'gap-3 px-3.5', RESULT_LIT[i])}
							style={place({ x: geo.result.x, y: 56 + i * 102, w: geo.result.w, h: 80 }, m, W)}
						>
							<span className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ background: tint, color }}>
								<Icon className="size-5" strokeWidth={1.8} />
							</span>
							<div className="min-w-0">
								<div className="text-[14px] font-bold">{geo.compact && 'mobileTitle' in result ? result.mobileTitle : result.title}</div>
								<div className="mt-0.5 text-[12px] text-vg-cap">{geo.compact ? result.short : result.detail}</div>
							</div>
						</div>
					)
				})}
			</div>
		</div>
	)
}

function Thinking({ label, small = false }: { label: string; small?: boolean }) {
	return (
		<span className={cn('inline-flex items-center rounded-full bg-[var(--bg-muted)] font-medium text-vg-ink', small ? 'h-[26px] gap-[7px] px-[11px] text-[11.5px]' : 'h-[30px] gap-2 px-3 text-[12px]')}>
			<span className="inline-flex gap-[3px]">
				{[0, 0.2, 0.4].map((delay) => (
					<span key={delay} className={cn('vg-tdot rounded-full bg-[var(--text-muted)]', small ? 'size-1' : 'size-[5px]')} style={{ animationDelay: `${delay}s` }} />
				))}
			</span>
			{label}
		</span>
	)
}

/* ── Mobile stage: channels on top, agent in the middle, results below ── */

const MW = 358

function MobileStage({ locale }: { locale: SiteLocale }) {
	const copy = COPY[locale]
	const m = locale === 'en'
	const channels = channelsFor(locale)
	// Six badges span the width; four sit wider apart around the centre.
	const xs = channels.length === 6 ? [318, 262, 207, 151, 96, 40] : channels.map((_, i) => Math.round(179 + ((channels.length - 1) / 2 - i) * 80))
	const paths = xs.map((x) => `M${mx(x, m, MW)} 108 C ${mx(x, m, MW)} 170, 179 168, 179 228`)
	const beatPath = (id: ChannelId) => paths[channels.findIndex((channel) => channel.id === id)]
	const bubbleIn = m ? '16px 16px 16px 4px' : '16px 16px 4px 16px'
	const bubbleOut = m ? '16px 16px 4px 16px' : '16px 16px 16px 4px'

	return (
		<div className="flex justify-center md:hidden">
			<div className="vg-mstage vg-dots relative h-[606px] w-[358px] shrink-0 overflow-hidden rounded-sheet border border-vg-line bg-white shadow-[0_40px_70px_-48px_rgba(17,17,17,0.5)]" aria-hidden>
				<svg width={MW} height={606} viewBox={`0 0 ${MW} 606`} fill="none" className="absolute inset-0">
					{paths.map((d) => <path key={d} className="vg-flow" d={d} stroke="var(--text-muted)" strokeOpacity={0.32} strokeWidth={1.4} />)}
					<path className="vg-flow" d="M179 456 L 179 474" stroke="var(--text-muted)" strokeOpacity={0.4} strokeWidth={1.4} />
				</svg>
				{HERO_BEATS.map((beat) => (
					<div key={beat.channel} className="vg-pkt vg-shot" style={{ background: 'var(--text-muted)', boxShadow: '0 0 0 4px rgba(17, 17, 17, .12)', offsetPath: `path('${beatPath(beat.channel)}')`, animationDelay: `${beat.inAt}s` }} />
				))}
				<div className="absolute inset-x-0 top-3.5 text-center text-[12px] font-medium text-vg-cap">{copy.inputs}</div>
				{channels.map((channel, i) => (
					<div key={channel.id}>
						<div className={cn('flex items-center justify-center rounded-control border border-vg-line bg-white', CHANNEL_GLOW[channel.id])} style={place({ x: xs[i] - 24, y: 40, w: 48, h: 44 }, m, MW)}>
							<ChannelBadge channel={channel} size={34} iconSize={17} />
						</div>
						<span className="text-center text-[12px] text-vg-sub" style={place({ x: xs[i] - 30, y: 88, w: 60 }, m, MW)}>{channel.short[locale]}</span>
					</div>
				))}
				{copy.incoming.map((msg, i) => (
					<div
						key={msg.who}
						className={cn('border border-vg-line bg-white px-3 py-[9px] text-start text-[13px] leading-[1.75] shadow-[0_14px_28px_-18px_rgba(17,17,17,0.45)]', ['vg-c1', 'vg-c2', 'vg-c3'][i])}
						style={{ ...place({ x: 54, y: 122, w: 250 }, m, MW), borderRadius: bubbleIn }}
					>
						<div className="text-[12px] font-bold" style={{ color: msg.color }}>{msg.who}</div>
						{msg.text}
					</div>
				))}
				<div className="vg-ring absolute left-[131px] top-[228px] size-24 rounded-full border-[1.5px] border-black/25" />
				<div className="vg-ring absolute left-[131px] top-[228px] size-24 rounded-full border-[1.5px] border-black/25 [animation-delay:1.4s]" />
				<div className="absolute left-[131px] top-[228px] flex size-24 items-center justify-center rounded-full border border-vg-line bg-white shadow-[0_20px_40px_-20px_rgba(17,17,17,0.45)]">
					<div className="flex size-[70px] flex-col items-center justify-center gap-px rounded-full bg-vg-ink text-white">
						<Sparkles className="vg-spin size-[18px] text-white" strokeWidth={1.8} />
						<span className="text-[12px] font-bold">{copy.agent}</span>
					</div>
				</div>
				<div className="vg-think absolute inset-x-0 top-[334px] flex justify-center"><Thinking label={copy.thinking} small /></div>
				{copy.replies.map((reply, i) => (
					<div
						key={reply.source}
						className={cn('bg-vg-ink px-[13px] py-2.5 text-start text-[13px] leading-[1.75] text-white', ['vg-r1', 'vg-r2', 'vg-r3'][i])}
						style={{ ...place({ x: 40, y: 368, w: 278 }, m, MW), borderRadius: bubbleOut }}
					>
						{reply.text}
						<div className="text-[12px] text-white">{reply.source}</div>
					</div>
				))}
				{copy.chips.map((chip, i) => (
					<div
						key={chip}
						className={cn('flex [animation-delay:.4s]', REPLY_CLOCK[i], i === 1 ? 'justify-end' : 'justify-start')}
						style={place({ x: 34, y: 334, w: 290 }, m, MW)}
					>
						<HeroChip index={i} text={chip} small />
					</div>
				))}
				<div className="absolute inset-x-0 top-[440px] text-center text-[12px] font-medium text-vg-cap">{copy.outputs}</div>
				<div className="absolute inset-x-3 top-[474px] grid grid-cols-2 gap-2">
					{copy.results.map((result, i) => {
						const { icon: Icon, tint, color } = RESULT_ICONS[i]
						return (
							<div key={result.title} className={cn('flex h-14 items-center gap-[9px] rounded-control border border-vg-line bg-white px-2.5 text-start', RESULT_LIT[i])}>
								<span className="inline-flex size-8 shrink-0 items-center justify-center rounded-chip" style={{ background: tint, color }}>
									<Icon className="size-4" strokeWidth={1.8} />
								</span>
								<span className="min-w-0">
									<span className="block truncate text-[12.5px] font-bold">{'mobileTitle' in result ? result.mobileTitle : result.title}</span>
									<span className="block truncate text-[12px] text-vg-cap">{result.short}</span>
								</span>
							</div>
						)
					})}
				</div>
			</div>
		</div>
	)
}
