'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { Logo } from '@/components/ui/logo'
import styles from './login-showcase.module.css'

const ROTATION_INTERVAL = 6500

const copy = {
	fa: {
		label: 'پیام‌های ویجنت',
		show: 'نمایش پیام',
		messages: [
			['به مشتریان پاسخ دهید،', 'حتی وقتی آنلاین نیستید'],
			['گفت‌وگوهای مشتریان را', 'از یک پنل مدیریت کنید'],
			['کارهای تکراری را', 'به ایجنت ویجنت بسپارید'],
		],
	},
	en: {
		label: 'Vigent messages',
		show: 'Show message',
		messages: [
			['Help your customers,', 'even when you’re offline'],
			['Manage customer chats', 'from one dashboard'],
			['Let your Vigent agent', 'handle repetitive tasks'],
		],
	},
} as const

const controlClass = 'grid h-11 w-9 shrink-0 place-items-center rounded-control focus-visible:outline focus-visible:outline-2 focus-visible:outline-white'

export function LoginShowcase({ locale }: { locale: keyof typeof copy }) {
	const { messages, label, show } = copy[locale]
	const [active, setActive] = useState(0)
	const [keyboardFocused, setKeyboardFocused] = useState(false)
	const [canRotate, setCanRotate] = useState(false)

	useEffect(() => {
		const media = window.matchMedia('(prefers-reduced-motion: no-preference)')
		const update = () => setCanRotate(media.matches && !document.hidden)
		update()
		media.addEventListener('change', update)
		document.addEventListener('visibilitychange', update)
		return () => {
			media.removeEventListener('change', update)
			document.removeEventListener('visibilitychange', update)
		}
	}, [])

	useEffect(() => {
		if (!canRotate || keyboardFocused) return
		const timer = window.setTimeout(() => setActive((active + 1) % messages.length), ROTATION_INTERVAL)
		return () => window.clearTimeout(timer)
	}, [active, canRotate, keyboardFocused, messages.length])

	return (
		<aside
			aria-label={label}
			className={`${styles.showcase} relative isolate flex min-w-0 flex-col items-start justify-between overflow-hidden bg-[#0c1521] bg-cover px-[var(--auth-mobile-gutter)] pb-6 pt-[calc(1rem+env(safe-area-inset-top))] text-white lg:col-start-2 lg:row-start-1 lg:m-3 lg:ms-0 lg:rounded-card lg:p-6 xl:p-8`}
		>
			<Link href="/" className="inline-flex min-h-11 items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white" aria-label="Vigent">
				<Logo variant="white" className="h-8 w-32 lg:h-10 lg:w-40" priority />
			</Link>

			<div className="w-full">
				<div aria-live={keyboardFocused ? 'polite' : 'off'} aria-atomic="true" className="grid text-[clamp(1.125rem,5.4vw,1.375rem)] font-bold lg:text-[clamp(24px,2.2vw,32px)]">
					{messages.map(([first, second], index) => (
						<p key={first} aria-hidden={index !== active} data-active={index === active} className={styles.message}>
							{first}<br />{second}
						</p>
					))}
				</div>

				<div
					dir="ltr"
					className="flex items-center lg:mt-2"
					onFocus={(event) => setKeyboardFocused(event.target.matches(':focus-visible'))}
					onBlur={(event) => {
						if (!event.currentTarget.contains(event.relatedTarget)) setKeyboardFocused(false)
					}}
				>
					{messages.map(([first], index) => (
						<button
							key={first}
							type="button"
							className={controlClass}
							aria-label={`${show} ${(index + 1).toLocaleString(locale)}`}
							aria-current={index === active ? 'true' : undefined}
							onClick={() => setActive(index)}
						>
							<span aria-hidden="true" className={styles.dot} />
						</button>
					))}
				</div>
			</div>
		</aside>
	)
}
