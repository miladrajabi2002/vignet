'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import Link from 'next/link'
import { ArrowLeft, Check, Clock, MessageSquareText, MousePointerClick, Power, UserRound } from '@/components/ui/icons'
import { Switch, SwitchCard } from '@/components/ui/switch'
import { useSettingsFragment } from '@/components/ui/use-settings-fragment'
import { PAY_TTL_MINUTES, type PayGatewaySettings } from '@/lib/payments/card/settings'
import type { GatewaySetupStep } from '@/lib/payments/card/setup'
import { cn } from '@/lib/utils'
import { paymentMethodLabel } from '@/components/payments/payment-method-label'
import type { GatewayAgentRow } from '@/lib/payments/card/dashboard'

type Key = 'enabled' | 'manualClaim' | 'showHolderName' | 'dmDelivery'

/** The gateway's master switch, its behaviour, and how each agent takes payment. */
export function GatewaySettings({
	enabled,
	settings,
	hasCard,
	platformEnabled,
	agents,
	setupDone,
	phone,
}: {
	enabled: boolean
	settings: PayGatewaySettings
	hasCard: boolean
	platformEnabled: boolean
	agents: GatewayAgentRow[]
	/** Which setup steps are done, for the master switch's checklist. */
	setupDone: Record<GatewaySetupStep, boolean>
	/** The SMS phone's card, right under the master switch. */
	phone?: ReactNode
}) {
	const fa = useLocale() !== 'en'
	const router = useRouter()
	const fragmentRoot = useSettingsFragment()
	const [values, setValues] = useState({ enabled, manualClaim: settings.manualClaim, showHolderName: settings.showHolderName })
	const [dmCard, setDmCard] = useState(settings.dmDelivery === 'card')
	const [saving, setSaving] = useState<Key | null>(null)
	const [error, setError] = useState<string | null>(null)
	const labels = { on: fa ? 'روشن' : 'On', off: fa ? 'خاموش' : 'Off' }

	async function save(body: Record<string, unknown>, key: Key, rollback: () => void) {
		setSaving(key)
		setError(null)
		try {
			const response = await fetch('/api/payments/settings', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
			if (!response.ok) {
				const data = (await response.json().catch(() => null)) as { error?: string } | null
				rollback()
				setError(data?.error === 'NO_ACTIVE_CARD' ? (fa ? 'برای روشن کردن درگاه، اول یک کارت فعال اضافه کنید.' : 'Add an active card before switching the gateway on.') : (fa ? 'ذخیره نشد؛ دوباره تلاش کنید.' : 'Not saved; try again.'))
				return
			}
			router.refresh()
		} catch {
			rollback()
			setError(fa ? 'ذخیره نشد؛ دوباره تلاش کنید.' : 'Not saved; try again.')
		} finally {
			setSaving(null)
		}
	}
	function toggleDmCard(next: boolean) {
		setDmCard(next)
		void save({ dmDelivery: next ? 'card' : 'link' }, 'dmDelivery', () => setDmCard(!next))
	}
	function toggle(key: Exclude<Key, 'dmDelivery'>, next: boolean) {
		const previous = values[key]
		setValues((current) => ({ ...current, [key]: next }))
		void save({ [key]: next }, key, () => setValues((current) => ({ ...current, [key]: previous })))
	}

	const gatewayReady = values.enabled && hasCard && platformEnabled

	return (
		<div ref={fragmentRoot} className="space-y-5">
			<MasterSwitch
				fa={fa}
				on={values.enabled && platformEnabled}
				pending={saving === 'enabled'}
				disabled={saving !== null || !platformEnabled || (!hasCard && !values.enabled)}
				platformEnabled={platformEnabled}
				setupDone={setupDone}
				onChange={(next) => toggle('enabled', next)}
			/>

			{phone}

			<section className="spatial-surface rounded-card p-4 sm:p-5">
				<h2 className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'رفتار درگاه' : 'How the gateway behaves'}</h2>
				<div className="ui-switch-list mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
					<SwitchCard
						icon={MousePointerClick}
						title={fa ? 'دکمهٔ «پرداخت کردم»' : '“I have paid” button'}
						description={fa ? 'اگر پیامک بانک نرسد، مشتری این دکمه را می‌زند و پرداخت برای تأیید شما می‌آید: در همان گفتگو قرمز دیده می‌شود و شما تأیید یا ردش می‌کنید. این دکمه هیچ پرداختی را خودکار تأیید نمی‌کند.' : 'If the bank SMS does not arrive, the customer taps this and the payment comes to you: it shows in red in that conversation and you confirm or reject it. The button never confirms a payment by itself.'}
						checked={values.manualClaim}
						pending={saving === 'manualClaim'}
						disabled={saving !== null}
						enabledLabel={labels.on}
						disabledLabel={labels.off}
						onChange={(next) => toggle('manualClaim', next)}
					/>
					<SwitchCard
						icon={UserRound}
						title={fa ? 'نمایش نام صاحب کارت' : 'Show the cardholder’s name'}
						description={fa ? 'مشتری نام را با چیزی که همراه‌بانکش نشان می‌دهد مقایسه می‌کند و مطمئن‌تر می‌پردازد.' : 'The customer compares the name with their bank app and pays with more confidence.'}
						checked={values.showHolderName}
						pending={saving === 'showHolderName'}
						disabled={saving !== null}
						enabledLabel={labels.on}
						disabledLabel={labels.off}
						onChange={(next) => toggle('showHolderName', next)}
					/>
				</div>
				<p className="mt-3 flex items-start gap-2 text-[12.5px] leading-6 text-[var(--text-muted)]">
					<Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
					{fa
						? `مهلت هر پرداخت ${PAY_TTL_MINUTES.toLocaleString('fa-IR')} دقیقه است. پیامکی که تا ۲ ساعت بعد برسد هنوز همان سفارش را تأیید می‌کند.`
						: `Each payment has ${PAY_TTL_MINUTES} minutes. An SMS arriving up to 2 hours later still confirms that order.`}
				</p>
				{error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
			</section>

			{/* How a payment reaches the customer on messengers. The web widget
			    and the chat link always show the card inside the chat. */}
			<section className="spatial-surface rounded-card p-4 sm:p-5" aria-labelledby="dm-payment-title">
				<h2 id="dm-payment-title" className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'پرداخت در دایرکت' : 'Payment in DMs'}</h2>
				<div className="ui-switch-list mt-3 overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
					<SwitchCard
						icon={MessageSquareText}
						title={fa ? 'فاکتور و شماره کارت به‌جای لینک سفارش' : 'Invoice and card number instead of the order link'}
						description={dmCard
							? (fa ? 'در اینستاگرام، تلگرام، بله و روبیکا شماره کارت و مبلغ دقیق جدا و قابل کپی در خود گفتگو فرستاده می‌شود.' : 'On Instagram, Telegram, Bale and Rubika the card number and exact amount are sent in the chat, each easy to copy.')
							: (fa ? 'خاموش: یک فاکتور کوتاه با دکمهٔ «تکمیل سفارش» فرستاده می‌شود که صفحهٔ پرداخت ویجنت را باز می‌کند؛ مشتری کارت، مبلغ و وضعیت واریز را آن‌جا می‌بیند و بعد از پرداخت آدرسش را ثبت می‌کند.' : 'Off: a short invoice with a «Complete order» button that opens the Vigent payment page; the customer sees the card, the amount and the transfer status there and enters their address after paying.')}
						checked={dmCard}
						pending={saving === 'dmDelivery'}
						disabled={saving !== null}
						enabledLabel={labels.on}
						disabledLabel={labels.off}
						onChange={toggleDmCard}
					/>
				</div>
				<p className="mt-3 text-[12.5px] leading-6 text-[var(--text-muted)]">
					{fa
						? 'در ویجت سایت و لینک چت، کارت همیشه داخل خود گفتگو نشان داده می‌شود و مشتری از چت بیرون نمی‌رود. پرداخت در دایرکت به کارت‌به‌کارت با دست‌کم یک کارت فعال نیاز دارد.'
						: 'In the website widget and the chat link the card always shows inside the chat, so the customer never leaves it. Payment in DMs needs card-to-card with at least one active card.'}
				</p>
			</section>

			{/* How each agent takes payment is chosen on the agent (its «فروش» tab);
			    this is the read-only view across agents. */}
			<section className="spatial-surface rounded-card p-4 sm:p-5" aria-labelledby="chat-payments-title">
				<h2 id="chat-payments-title" className="text-[15px] font-bold text-[var(--text-primary)]">{fa ? 'پرداخت سفارش‌های چت' : 'Payment for chat orders'}</h2>
				<p className="mt-1 max-w-3xl text-[13px] leading-6 text-[var(--text-secondary)]">{fa ? 'روش پرداخت را برای هر ایجنت در صفحهٔ خودش، بخش «فروش»، انتخاب کنید.' : 'Choose the payment method for each agent on its own «Sales» tab.'}</p>
				{agents.length === 0 ? (
					<p className="mt-3 text-sm text-[var(--text-muted)]">{fa ? 'هنوز ایجنتی نساخته‌اید.' : 'You have not created an agent yet.'}</p>
				) : (
					<ul className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
						{agents.map((agent) => (
							<li key={agent.id} id={`chat-payment-${agent.id}`} tabIndex={-1} className="flex scroll-mt-4 flex-wrap items-center gap-x-3 gap-y-1 px-3.5 py-2.5">
								<span className="min-w-0 flex-1 text-[13px] font-bold text-[var(--text-primary)]">{agent.name}</span>
								<span className={cn('text-[13px]', agent.cardPayEnabled && !gatewayReady ? 'text-[var(--warn-ink)]' : 'text-[var(--text-secondary)]')}>
									{paymentMethodLabel(agent, fa)}
									{agent.cardPayEnabled && !gatewayReady ? (fa ? ' · درگاه هنوز آماده نیست' : ' · gateway not ready yet') : ''}
								</span>
								<Link href={`/agents/${agent.id}/catalog`} className="inline-flex min-h-10 items-center gap-1 text-[13px] font-bold underline-offset-4 hover:underline">
									{fa ? 'تغییر' : 'Change'}
									<ArrowLeft className="size-3.5 ltr:rotate-180" aria-hidden />
								</Link>
							</li>
						))}
					</ul>
				)}
			</section>
		</div>
	)
}

const STEP_LINKS: Array<{ step: GatewaySetupStep; href: string; fa: string; en: string }> = [
	{ step: 'card', href: '/payments/cards', fa: 'کارت مقصد', en: 'Destination card' },
	{ step: 'phone', href: '/payments/devices', fa: 'ثبت گوشی', en: 'Register the phone' },
	{ step: 'test', href: '/payments', fa: 'واریز آزمایشی', en: 'Test transfer' },
]

/** The gateway's master switch, with what is still missing when it cannot be on yet. */
function MasterSwitch({ fa, on, pending, disabled, platformEnabled, setupDone, onChange }: { fa: boolean; on: boolean; pending: boolean; disabled: boolean; platformEnabled: boolean; setupDone: Record<GatewaySetupStep, boolean>; onChange: (next: boolean) => void }) {
	const missing = STEP_LINKS.some((item) => !setupDone[item.step])
	return (
		<section className={cn('spatial-surface flex flex-wrap items-center gap-4 rounded-card p-4 sm:p-5', on && 'border-emerald-200 bg-gradient-to-l from-emerald-50/80 to-white')}>
			<span className={cn('grid size-12 shrink-0 place-items-center rounded-2xl', on ? 'bg-emerald-600 text-white' : 'bg-[var(--bg-muted)] text-[var(--text-muted)]')}><Power className="size-6" aria-hidden /></span>
			<div className="min-w-0 flex-1 basis-60">
				<h2 className="text-[15.5px] font-bold text-[var(--text-primary)]">
					{!platformEnabled ? (fa ? 'درگاه پرداخت موقتاً در دسترس نیست' : 'The gateway is temporarily unavailable') : on ? (fa ? 'درگاه پرداخت روشن است' : 'The payment gateway is on') : (fa ? 'درگاه پرداخت خاموش است' : 'The payment gateway is off')}
				</h2>
				<p className="mt-0.5 text-[13px] leading-6 text-[var(--text-secondary)]">
					{on
						? (fa ? 'ایجنت بعد از تأیید هر سفارش، کارت و مبلغ دقیق را می‌فرستد. خاموش کردن، پرداخت‌های باز را تا پایان مهلتشان نگه می‌دارد.' : 'The agent sends your card and the exact amount for each confirmed order. Switching off keeps open payments until their deadline.')
						: (fa ? 'خاموش یعنی کارت شما به هیچ مشتری‌ای نشان داده نمی‌شود و سفارش‌های چت مثل قبل به اپراتور می‌رسند.' : 'Off means no customer sees your card and chat orders go to your operator as before.')}
				</p>
				{!on && missing && platformEnabled ? (
					<div className="mt-2 flex flex-wrap gap-1.5">
						{STEP_LINKS.map((item) => setupDone[item.step]
							? <span key={item.step} className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 text-[12px] leading-7 text-emerald-800"><Check className="size-3.5" aria-hidden />{fa ? item.fa : item.en}</span>
							: <Link key={item.step} href={item.href} className="inline-flex items-center gap-1 rounded-full border border-[var(--border-default)] bg-white px-2.5 text-[12px] leading-7 text-[var(--text-primary)] hover:border-[var(--border-hover)]">{fa ? item.fa : item.en}<ArrowLeft className="size-3.5 ltr:rotate-180" aria-hidden /></Link>)}
					</div>
				) : null}
			</div>
			<Switch checked={on} pending={pending} disabled={disabled} onChange={onChange} aria-label={fa ? 'درگاه پرداخت' : 'Payment gateway'} />
		</section>
	)
}
