import type { ReactNode } from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, PartyPopper, WalletCards } from '@/components/ui/icons'
import { cn } from '@/lib/utils'
import { PaymentsTabs } from '@/components/payments/payments-tabs'
import { SectionHead } from '@/components/dashboard/section-head'
import { BackButton } from '@/components/dashboard/back-button'
import { GatewaySetup } from '@/components/payments/gateway-setup'
import type { GatewayOverview } from '@/lib/payments/card/dashboard'
import { LiveDot } from '@/components/dashboard/page-header'
import { GATEWAY_SETUP_STEPS, gatewaySetupState } from '@/lib/payments/card/setup'

export type PaymentsTab = 'payments' | 'cards' | 'devices' | 'sites' | 'settings'

/**
 * The SMS phone has no tab of its own once the gateway is live: it sits in
 * Settings (with its switch button), and its guide page counts as Settings.
 */
const TABS: Array<{ key: PaymentsTab; href: string; fa: string; en: string }> = [
	{ key: 'payments', href: '/payments', fa: 'پرداخت‌ها', en: 'Payments' },
	{ key: 'cards', href: '/payments/cards', fa: 'کارت‌ها', en: 'Cards' },
	{ key: 'sites', href: '/payments/sites', fa: 'سایت و API', en: 'Sites & API' },
	{ key: 'settings', href: '/payments/settings', fa: 'تنظیمات', en: 'Settings' },
]

const PILL = {
	live: 'bg-emerald-50 text-emerald-800',
	setup: 'bg-amber-50 text-amber-900',
	danger: 'bg-red-50 text-red-800',
	neutral: 'bg-[var(--bg-muted)] text-[var(--text-secondary)]',
} as const


/** The «it's live» note stays on the gateway's pages for this long after activation. */
const JUST_ACTIVATED_MS = 30 * 60_000

/**
 * The frame every «درگاه پرداخت» page shares, laid out like an agent's page:
 * one card with the gateway's light, title and state, and its tabs along the
 * bottom (four on phones, all five from tablets up).
 *
 * Until the four setup steps are done once, the card has no tabs and the
 * page is the setup and nothing else; the other tabs send the owner back
 * to it.
 */
export function PaymentsShell({ active, overview, locale, action, live, children }: { active: PaymentsTab; overview: GatewayOverview; locale: 'fa' | 'en'; action?: ReactNode; /** The page refreshes itself: shows the live dot. */ live?: boolean; children?: ReactNode }) {
	const fa = locale !== 'en'
	const numbers = fa ? 'fa-IR' : 'en-US'
	const setup = gatewaySetupState(overview)
	const settingUp = !overview.activated && setup.current !== null
	if (settingUp && active !== 'payments') redirect('/payments')

	const attention = overview.counts.review + overview.counts.unmatched
	const hasCard = overview.cards.some((card) => card.active)
	const step = setup.current ? GATEWAY_SETUP_STEPS.indexOf(setup.current) + 1 : 4
	const state: { tone: keyof typeof PILL; light: 'live' | 'setup' | 'alert' | 'off'; text: string } = !overview.platformEnabled
		? { tone: 'neutral', light: 'off', text: fa ? 'موقتاً در دسترس نیست' : 'Temporarily unavailable' }
		: overview.suspended
			? { tone: 'danger', light: 'alert', text: fa ? 'متوقف از طرف ویجنت' : 'Paused by Vigent' }
			: settingUp
				? { tone: 'setup', light: 'setup', text: fa ? `راه‌اندازی · قدم ${step.toLocaleString(numbers)} از ۴` : `Setup · step ${step} of 4` }
				: overview.enabled && overview.ready
					? { tone: 'live', light: 'live', text: fa ? 'روشن و آماده' : 'On and ready' }
					: overview.enabled
						? { tone: 'setup', light: 'setup', text: fa ? 'روشن · بدون تأیید خودکار' : 'On · no auto-confirm' }
						: { tone: 'neutral', light: 'off', text: fa ? 'خاموش' : 'Off' }
	// A part that broke after activation gets an amber dot on its tab.
	const missing: Partial<Record<PaymentsTab, boolean>> = { cards: !hasCard, settings: !setup.done.phone }
	const shownTab: PaymentsTab = active === 'devices' ? 'settings' : active
	const justActivated = overview.activatedAt != null && Date.now() - Date.parse(overview.activatedAt) < JUST_ACTIVATED_MS

	return (
		<div className="mx-auto max-w-none">
			{/* SH-D2: the gateway's head card; its tabs follow it (PY-x1) so
			    they can stick under the header. */}
			<SectionHead
					className="mb-1"
					icon={<WalletCards aria-hidden />}
					light={state.light === 'alert' ? 'off' : state.light === 'setup' ? 'warn' : state.light === 'live' ? 'live' : 'idle'}
					lightLabel={state.text}
					title={fa ? 'درگاه پرداخت' : 'Payment gateway'}
					titleExtra={live ? <LiveDot label={fa ? 'به‌روزرسانی زنده' : 'Live updates'} /> : undefined}
					status={<span role="status" className={cn('inline-flex min-h-7 items-center rounded-full px-3 text-[12.5px] font-bold', PILL[state.tone])}>{state.text}</span>}
					summary={<span className="max-sm:hidden">{fa
						? 'مشتری کارت‌به‌کارت می‌کند و ویجنت از روی پیامک واریز بانک، پرداخت را خودکار تأیید می‌کند.'
						: 'Customers pay by card-to-card and Vigent confirms the payment from your bank’s deposit SMS.'}</span>}
					// PY-x5: the SMS phone's page sits under Settings, with a way back to it.
					back={active === 'devices' ? <BackButton href="/payments/settings" label={fa ? 'تنظیمات درگاه' : 'Gateway settings'} variant="icon" /> : undefined}
					actions={action && !settingUp ? action : undefined}
				/>
			{settingUp ? null : (
				<PaymentsTabs
					label={fa ? 'بخش‌های درگاه پرداخت' : 'Payment gateway sections'}
					active={shownTab}
					items={TABS.map((item) => ({
						key: item.key,
						href: item.href,
						label: fa ? item.fa : item.en,
						badge: item.key === 'payments' ? attention : undefined,
						incomplete: Boolean(missing[item.key]),
					}))}
				/>
			)}

			<div className="mt-4 space-y-4 sm:mt-5 sm:space-y-5">
			{overview.suspended ? (
				<div role="alert" className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-6 text-red-800">
					<b>{fa ? 'درگاه پرداخت شما از طرف ویجنت متوقف شده است.' : 'Vigent has paused your payment gateway.'}</b>{' '}
					{fa ? 'تا وقتی توقف برداشته نشود، کارتی برای پرداخت فرستاده نمی‌شود و ایجنت سفارش را مثل قبل می‌گیرد.' : 'Until it is resumed no card is sent and the agent takes orders the previous way.'}
					{overview.suspended.reason ? <span className="mt-1 block">{fa ? 'دلیل: ' : 'Reason: '}{overview.suspended.reason}</span> : null}
				</div>
			) : null}

			{settingUp && setup.current ? (
				<GatewaySetup
					done={setup.done}
					current={setup.current}
					cards={overview.cards}
					devices={overview.devices}
					inboundLines={overview.inboundLines}
					platformEnabled={overview.platformEnabled}
					agents={overview.agents}
				/>
			) : (
				<>
					{justActivated && (active === 'payments' || active === 'settings') ? (
						<div role="status" className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-[13.5px] leading-7 text-emerald-900">
							<PartyPopper className="mt-1 size-5 shrink-0" aria-hidden />
							<p>
								<b>{fa ? 'درگاه پرداخت شما فعال شد.' : 'Your payment gateway is live.'}</b>{' '}
								{fa ? 'از این لحظه ایجنت بعد از تأیید هر سفارش، کارت و مبلغ دقیق را می‌فرستد و واریز را از روی پیامک بانک خودش تأیید می‌کند.' : 'From now on the agent sends your card and the exact amount for every confirmed order and confirms the transfer from your bank’s SMS.'}
							</p>
						</div>
					) : null}
					{overview.platformEnabled && !overview.suspended && (!hasCard || !setup.done.phone) && !(hasCard ? ['devices', 'settings'] : ['cards']).includes(active) ? (
						<Link href={hasCard ? '/payments/devices' : '/payments/cards'} className="flex items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13.5px] leading-6 text-amber-900 transition-colors hover:bg-amber-100/70">
							<span aria-hidden className="size-2 shrink-0 rounded-full bg-amber-500" />
							<span className="min-w-0 flex-1">
								{!hasCard
									? (fa ? 'هیچ کارت فعالی ندارید؛ تا یک کارت روشن نشود، کارتی برای مشتری فرستاده نمی‌شود.' : 'No active card; until one is on, no card is sent to customers.')
									: (fa ? 'گوشی دریافت پیامک وصل نیست؛ پرداخت‌ها تا وصل شدنش برای تأیید دستی به شما می‌رسند.' : 'The SMS phone is not connected; until it is, payments come to you to confirm by hand.')}
							</span>
							<ArrowLeft className="size-4 shrink-0 ltr:rotate-180" aria-hidden />
						</Link>
					) : null}
					{children}
				</>
			)}
			</div>
		</div>
	)
}
