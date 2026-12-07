import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (path: string) => readFileSync(join(root, path), 'utf8')

const HOME_SECTIONS = [
	'components/marketing/site/home/hero.tsx',
	'components/marketing/site/home/ask-vigent.tsx',
	'components/marketing/site/home/capabilities.tsx',
	'components/marketing/site/home/instagram.tsx',
	'components/marketing/site/home/solutions-strip.tsx',
	'components/marketing/site/home/pricing.tsx',
	'components/marketing/site/faq.tsx',
]

describe('marketing homepage UX contracts', () => {
	it('keeps every homepage navigation anchor backed by a real section', () => {
		const sections = HOME_SECTIONS.map(read).join('\n')
		const linkSources = [
			'components/marketing/navbar.tsx',
			'components/marketing/mobile-bottom-nav.tsx',
			'components/marketing/footer.tsx',
			'components/marketing/site/home/hero.tsx',
		].map(read).join('\n')
		const anchorIds = new Set([
			...[...linkSources.matchAll(/\$\{home(?:Href)?\}#([a-z-]+)/g)].map((match) => match[1]),
			...[...linkSources.matchAll(/['"](?:\/en)?\/#([a-z-]+)['"]/g)].map((match) => match[1]),
			...[...linkSources.matchAll(/href="#([a-z-]+)"/g)].map((match) => match[1]),
		])

		expect([...anchorIds].sort()).toEqual(['ask', 'capabilities', 'pricing'])
		for (const id of anchorIds) expect(sections).toContain(`id="${id}"`)
		expect(read('app/(marketing)/vg-site/[variant]/(chrome)/solutions/[slug]/page.tsx')).not.toContain('/#demo')
	})

	it('uses a persistent mobile ask dock with a session-aware account action', () => {
		const mobileNav = read('components/marketing/mobile-bottom-nav.tsx')
		const navbar = read('components/marketing/navbar.tsx')
		const askLink = read('components/marketing/ask-link.tsx')

		expect(mobileNav).toContain('vg-dock fixed')
		expect(mobileNav).toContain('env(safe-area-inset-bottom)')
		expect(mobileNav).toContain('href={`${homeHref}#ask`}')
		expect(mobileNav).toContain('openAskVigent(event, isLandingPath, { voice: true })')
		expect(mobileNav).toContain('openAskVigent(event, isLandingPath, { q:')
		expect(mobileNav).toContain("href={authenticated ? '/overview' : SIGNUP_HREF}")
		expect(mobileNav).toContain('copy.startFree')
		expect(mobileNav).toContain('useAskCycle(items.length, paused)')
		expect(askLink).toContain("window.matchMedia('(prefers-reduced-motion: reduce)')")
		expect(navbar).toContain('<MarketingMobileBottomNav')
		expect(navbar).toMatch(/col-start-3[^"\n]*hidden[^"\n]*md:flex/)
	})

	it('does not render sub-nine-pixel copy inside the hero product mockup', () => {
		const hero = read('components/marketing/site/home/hero.tsx')
		const pixelSizes = [...hero.matchAll(/text-\[(\d+(?:\.\d+)?)px\]/g)]
			.map((match) => Number(match[1]))
			.filter((size) => size < 9)

		expect(pixelSizes).toEqual([])
	})

	it('keeps the hero on a single primary call to action', () => {
		const hero = read('components/marketing/site/home/hero.tsx')
		const ui = read('components/marketing/site/ui.tsx')
		const askButton = read('components/marketing/site/home/hero-ask-button.tsx')

		expect(ui).toContain("export const SIGNUP_HREF = '/login?next=/onboarding'")
		expect(hero.match(/<Link href=\{SIGNUP_HREF\}/g)).toHaveLength(1)
		// The secondary action opens «از ویجنت بپرس» (the homepage chat).
		expect(hero).toContain('<HeroAskButton')
		expect(askButton).toContain('href="#ask"')
		expect(askButton).toContain('openAskVigent(event, true)')
	})

	it('reveals sections only after hydration and never hides content for reduced motion', () => {
		const pauser = read('components/marketing/site/motion-pauser.tsx')
		const styles = read('components/marketing/site/site.css')

		// Content is server-rendered visible; the hidden pre-reveal state is armed by a
		// class on <html> that MotionPauser only adds when entrances are enabled.
		expect(styles).toContain('.vg-rv-ready .vg-rv:not(.vg-in)')
		expect(pauser).toContain("const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches")
		expect(pauser).toContain('const entrances = supportsIO && !reduce')
		expect(pauser).toContain("if (entrances) root.classList.add('vg-rv-ready')")
		// Blocks already on screen are revealed in the same frame, so nothing flashes.
		expect(pauser).toContain('rect.top < window.innerHeight * 0.9 && rect.bottom > 0')
		expect(styles).toContain('.vg-cv { content-visibility: auto;')
	})

	it('registers marketing sections that stream in after the reveal controller mounts', () => {
		const pauser = read('components/marketing/site/motion-pauser.tsx')

		expect(pauser).toContain('new MutationObserver')
		expect(pauser).toContain("document.getElementById('marketing-main')")
		expect(pauser).toContain('mutations.disconnect()')
	})

	it('marks the middle pricing plan as the recommended default', () => {
		const pricing = read('components/marketing/pricing-section.tsx')

		expect(pricing).toContain("recommended: plan === 'PRO'")
		// Mobile plan accordions start collapsed (tap to expand; the exclusive
		// `name` group keeps a single card open) — the recommended plan keeps its
		// highlight but no longer pre-expands on phones.
		expect(pricing).toContain('name="mobile-pricing-plan"')
		expect(pricing).not.toContain('open={view.recommended}')
		expect(pricing).toContain("locale === 'fa' ? 'پیشنهاد ما' : 'Recommended'")
	})

	it('defers the Instagram simulation until its reserved viewport area is reached', () => {
		const section = read('components/marketing/site/home/instagram.tsx')
		const lazyDemo = read('components/marketing/instagram-demo-lazy.tsx')
		const demo = read('components/marketing/instagram-demo.tsx')

		expect(section).toContain('<InstagramDemoLazy locale={locale} />')
		expect(lazyDemo).toContain("import dynamic from 'next/dynamic'")
		expect(lazyDemo).toContain('ssr: false')
		expect(lazyDemo).toContain('new IntersectionObserver')
		expect(lazyDemo).toContain("mobile ? '1400px 0px' : '600px 0px'")
		expect(lazyDemo).toContain('min-h-[30rem] md:min-h-[45rem]')
		expect(lazyDemo).toContain('<InstagramDemo locale={locale} active={inView} />')
		expect(demo).toContain('<InstagramMock locale={locale} inverse active={active} />')
		expect(demo).toContain('<LazyMotion features={loadMotionFeatures} strict>')
	})

	it('keeps the initial homepage motion path free of Framer Motion', () => {
		for (const file of [
			...HOME_SECTIONS,
			'components/marketing/navbar.tsx',
			'components/marketing/mobile-bottom-nav.tsx',
			'components/marketing/footer.tsx',
			'components/marketing/site/motion-pauser.tsx',
			'components/marketing/instagram-demo-lazy.tsx',
		]) {
			expect(read(file), file).not.toContain('framer-motion')
		}
	})

	it('advertises the active language without inventing duplicate hreflang URLs', () => {
		const page = read('app/(marketing)/vg-site/[variant]/(chrome)/page.tsx')

		expect(page).toContain("locale: locale === 'fa' ? 'fa_IR' : 'en_US'")
		expect(page).toContain("alternateLocale: locale === 'fa' ? ['en_US'] : ['fa_IR']")
		expect(page).toContain("'content-language': locale === 'fa' ? 'fa-IR' : 'en-US'")
		expect(page).toContain('title: { absolute: copy.title }')
		expect(page).not.toContain('/icon.png')
		// Each language has its own domain: the homepage pairs vigent.ir and
		// vigent.me through the shared helper (canonical + hreflang).
		expect(page).toContain("siteAlternates(locale, '/')")
		const urls = read('lib/marketing/site-urls.ts')
		expect(urls).toContain("languages['x-default'] = siteHref('fa', resolved.fa!)")
		// The Organization node (logo included) is shared by both domains.
		const organization = read('lib/seo/organization.ts')
		expect(page).toContain('organizationJsonLd(locale)')
		expect(organization).toContain('/android-chrome-512x512.png')
		expect(organization).toContain("'@id': ORGANIZATION_ID")
	})

	it('publishes a directly callable support number from the shared constant', () => {
		const footer = read('components/marketing/footer.tsx')
		const page = read('app/(marketing)/vg-site/[variant]/(chrome)/page.tsx')
		const contact = read('lib/marketing/contact.ts')

		// The number lives in exactly one place; every surface must consume it.
		expect(contact).toContain("export const SUPPORT_PHONE_E164 = '+989128352271'")
		expect(contact).toContain("export const SUPPORT_PHONE_DISPLAY = '09128352271'")
		// vigent.ir's footer dials the Iranian line; vigent.me's the UK number.
		expect(footer).toContain('href={`tel:${SUPPORT_PHONE_E164}`}')
		expect(footer).toContain("{faNum('fa', SUPPORT_PHONE_DISPLAY)}")
		expect(footer).toContain("aria-label={`${c.call} ${faNum('fa', SUPPORT_PHONE_DISPLAY)}`}")
		expect(footer).toContain('href={`tel:${UK_PHONE_E164}`}')
		const organization = read('lib/seo/organization.ts')
		expect(page).toContain('organizationJsonLd(locale)')
		expect(organization).toContain('telephone: SUPPORT_PHONE_E164')
		expect(organization).toContain("contactType: 'customer support'")
	})

	it('shows the live eNamad seal in the footer without costing the first paint', () => {
		const footer = read('components/marketing/footer.tsx')
		const seal = read('components/marketing/enamad-seal.tsx')

		expect(footer.match(/<EnamadSeal\b/g)).toHaveLength(1)
		// eNamad validates the click and the image by referrer.
		expect(seal.match(/^\s*referrerPolicy="origin"$/gm)).toHaveLength(2)
		expect(seal).not.toContain('rel="noopener noreferrer"')
		expect(seal).toContain('href={`https://trustseal.enamad.ir/?${ENAMAD_QUERY}`}')
		expect(seal).toContain('src={`https://trustseal.enamad.ir/logo.aspx?${ENAMAD_QUERY}`}')
		expect(seal).toContain('loading="lazy"')
		expect(seal).toContain('fetchPriority="low"')
		// eNamad hangs for visitors outside Iran, so a local copy sits under the
		// live badge; it shows through only while the live image has no height.
		expect(seal).toContain('src="/brands/enamad-seal.png"')
		expect(seal.indexOf('/brands/enamad-seal.png')).toBeLessThan(seal.indexOf('logo.aspx'))
		expect(seal.match(/loading="lazy"/g)).toHaveLength(2)
		expect(seal).not.toMatch(/<img[^>]*\s(?:width|height)=/s)
		expect(seal).not.toContain("'use client'")
	})
})
