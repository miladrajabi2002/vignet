'use client'

import type { ReactNode } from 'react'
import { openAskVigent } from '@/components/marketing/ask-link'

/**
 * The hero's «از ویجنت بپرس»: opens the chat straight away (the sheet on
 * phones, the focused chat box on desktop) instead of only jumping to #ask.
 * Without JS the link still lands on the section.
 */
export function HeroAskButton({ className, children }: { className?: string; children: ReactNode }) {
	return (
		<a href="#ask" onClick={(event) => openAskVigent(event, true)} className={className}>
			{children}
		</a>
	)
}
