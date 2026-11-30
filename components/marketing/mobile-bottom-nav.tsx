'use client'

import Link from '@/components/marketing/marketing-link'
import { useState } from 'react'
import { Mic, Sparkles } from 'lucide-react'
import { ASK_QUESTIONS, AskCycleText, openAskVigent, useAskCycle } from '@/components/marketing/ask-link'
import { ForwardArrow, SIGNUP_HREF } from '@/components/marketing/site/ui'
import { cn } from '@/lib/utils'

type MobileDockCopy = {
	askAria: string
	askVoice: string
	startFree: string
	dashboard: string
	dashboardAria: string
	primaryNav: string
}

/**
 * Phones: an ask-first dock instead of a tab bar. The mic sits on the
 * reading-start side (right in Persian) and opens the chat already
 * recording; the field opens it with the question on screen typed in. The
 * only ink element is the Start / Dashboard button. Page links live in the
 * header menu.
 */
export function MarketingMobileBottomNav({
	authenticated,
	homeHref,
	isLandingPath,
	locale,
	copy,
}: {
	authenticated: boolean
	homeHref: string
	isLandingPath: boolean
	locale: 'fa' | 'en'
	copy: MobileDockCopy
}) {
	const items = ASK_QUESTIONS[locale]
	const [paused, setPaused] = useState(false)
	const cycle = useAskCycle(items.length, paused)

	return (
		<nav
			aria-label={copy.primaryNav}
			className="marketing-mobile-bottom-nav vg-dock fixed inset-x-3 z-50 mx-auto flex max-w-lg items-center gap-2 [bottom:max(0.75rem,env(safe-area-inset-bottom))] md:hidden"
		>
			<div className="relative flex h-14 min-w-0 flex-1 items-center rounded-[1.25rem] border border-black/[0.08] bg-white shadow-[var(--elev-2)]">
				<Link
					href={`${homeHref}#ask`}
					prefetch={false}
					onClick={(event) => openAskVigent(event, isLandingPath, { voice: true })}
					aria-label={copy.askVoice}
					className="vg-dock-mic relative ms-1.5 grid size-11 shrink-0 place-items-center rounded-full bg-[var(--signal-soft)] text-[var(--signal-strong)] [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
				>
					<Mic className="size-[1.2rem]" strokeWidth={2.1} aria-hidden="true" />
				</Link>
				<Link
					href={`${homeHref}#ask`}
					prefetch={false}
					onClick={(event) => openAskVigent(event, isLandingPath, { q: cycle.i > 0 ? items[cycle.i] : undefined })}
					onFocus={() => setPaused(true)}
					onBlur={() => setPaused(false)}
					aria-label={copy.askAria}
					className="vg-press flex h-full min-w-0 flex-1 items-center gap-2 rounded-e-[1.25rem] pe-3.5 ps-2.5 text-[14px] text-black/55 [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
				>
					<AskCycleText items={items} state={cycle} className="h-6 leading-6" />
					<span key={cycle.i} aria-hidden className={cn('grid shrink-0 place-items-center text-[var(--signal)]', cycle.prev >= 0 && 'vg-ask-tick')}>
						<Sparkles className="size-4" strokeWidth={2} />
					</span>
				</Link>
			</div>

			<Link
				href={authenticated ? '/overview' : SIGNUP_HREF}
				prefetch={false}
				aria-label={authenticated ? copy.dashboardAria : copy.startFree}
				className="vg-press vg-btn-dark inline-flex h-14 shrink-0 items-center gap-1.5 rounded-[1.25rem] bg-vg-ink px-4 text-[14px] font-bold text-white shadow-[var(--elev-2)] [-webkit-tap-highlight-color:transparent] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
			>
				{authenticated ? copy.dashboard : copy.startFree}
				<ForwardArrow locale={locale} />
			</Link>
		</nav>
	)
}
