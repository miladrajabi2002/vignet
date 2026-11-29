import type { ReactNode } from 'react'
import { ShieldCheck } from 'lucide-react'
import { LegalMobileNavigation } from '@/components/marketing/legal-mobile-navigation'
import { MarketingHeroPill } from '@/components/marketing/animated-pill'

export type LegalSection = {
	title: string
	paragraphs?: string[]
	items?: string[]
	links?: { href: string; label: string }[]
}

export function LegalPage({
	eyebrow,
	title,
	description,
	updatedAt,
	sections,
	notice,
}: {
	eyebrow: string
	title: string
	description: string
	updatedAt: string
	sections: LegalSection[]
	/** Shown above the first section (e.g. a deletion confirmation code). */
	notice?: ReactNode
}) {
	// Persian pages on vigent.ir, English on vigent.me.
	const fa = /[\u0600-\u06FF]/.test(title)
	return (
		<div className="marketing-page-shell min-h-screen px-3 pb-20 pt-24 sm:px-5 sm:pt-28">
			<div className="mx-auto max-w-[1200px]">
				<header className="marketing-page-hero px-1 pb-10 pt-2 sm:px-2 sm:pb-12 sm:pt-4">
					<div className="relative z-10 max-w-3xl">
						<MarketingHeroPill><span className="inline-flex items-center gap-2"><ShieldCheck className="h-3.5 w-3.5" />{eyebrow}</span></MarketingHeroPill>
						<h1 className="mt-5 text-balance text-[clamp(1.75rem,7.6vw,2.25rem)] font-bold leading-[1.3] tracking-[-0.04em] sm:text-5xl sm:leading-[1.25] rtl:tracking-normal">
							{title}
						</h1>
						<p className="mt-4 max-w-2xl text-[15px] leading-8 text-vg-sub">{description}</p>
						<p className="mt-6 text-[12px] text-vg-cap">{updatedAt}</p>
					</div>
				</header>

				<div className="relative z-10 mt-8 grid gap-4 lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start">
					<LegalMobileNavigation sections={sections.map((section) => section.title)} locale={fa ? 'fa' : 'en'} />

					<article className="spatial-surface rounded-sheet bg-white p-6 sm:p-9">
						<div className="mx-auto max-w-3xl space-y-10">
							{notice}
							{sections.map((section, index) => (
								<LegalSectionBlock key={section.title} index={index + 1} section={section} />
							))}
						</div>
					</article>

					<aside className="spatial-surface hidden rounded-card bg-white p-5 lg:sticky lg:top-24 lg:block">
						<p className="text-xs font-semibold text-black">{fa ? 'خلاصه سند' : 'On this page'}</p>
						<nav className="mt-3" aria-label={fa ? 'فهرست سند' : 'Page contents'}>
							<ol className="space-y-1">
								{sections.map((section, index) => (
									<li key={section.title}>
										<a
											href={`#section-${index + 1}`}
											className="flex min-h-11 items-center gap-2 rounded-xl px-3 text-[12px] leading-5 text-black/50 transition-colors hover:bg-black/[0.035] hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-black"
										>
										<span className="font-mono text-xs text-black/35">{String(index + 1).padStart(2, '0')}</span>
											{section.title}
										</a>
									</li>
								))}
							</ol>
						</nav>
					</aside>
				</div>
			</div>
		</div>
	)
}

function LegalSectionBlock({
	index,
	section,
}: {
	index: number
	section: LegalSection
}) {
	return (
		<section id={`section-${index}`} className="scroll-mt-28">
			<div className="flex items-start gap-3">
				<span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black font-mono text-xs text-white">
					{String(index).padStart(2, '0')}
				</span>
				<div className="min-w-0 flex-1">
					<h2 className="text-lg font-bold text-black sm:text-xl">{section.title}</h2>
					{section.paragraphs?.map((paragraph) => (
						<p key={paragraph} className="mt-4 text-sm leading-8 text-black/60">
							{paragraph}
						</p>
					))}
					{section.items && (
						<ul className="mt-4 space-y-3 text-sm leading-7 text-black/60">
							{section.items.map((item) => (
								<li key={item} className="flex items-start gap-3">
									<span aria-hidden className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-black/35" />
									<span>{item}</span>
								</li>
							))}
						</ul>
					)}
				{section.links?.map(({ href, label }) => (
					<p key={href} className="mt-3 text-sm leading-7">
						<a href={href} className="font-medium text-black underline underline-offset-4">{label}</a>
					</p>
				))}
				</div>
			</div>
		</section>
	)
}
