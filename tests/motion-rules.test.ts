import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * The user panel's motion rules (ط۱۸ in app/ui-system.css). The public site,
 * the admin console, sign-in and the customer-facing chat and payment pages
 * keep their own motion and are not scanned.
 */
const OUTSIDE_THE_PANEL = /(^|\/)(marketing|\(marketing\)|admin|blog|auth|\(auth\)|c|pay)(\/|$)/

function panelSources(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		const path = join(dir, entry.name)
		if (OUTSIDE_THE_PANEL.test(path)) return []
		if (entry.isDirectory()) return panelSources(path)
		return /\.tsx?$/.test(entry.name) ? [path] : []
	})
}

const files = ['app', 'components'].flatMap(panelSources)

/** Deliberate exceptions, each with its reason. */
const ALLOWED: Record<string, string[]> = {
	// A recording indicator, not a status dot.
	'components/instagram/voice-recorder.tsx': ['animate-ping'],
	// Mimics the widget as it looks on the owner's own site.
	'components/channels/widget-preview.tsx': ['hover:scale-[1.04]', 'active:scale-95', 'cubic-bezier(.34,1.28,.64,1)'],
	// Hold-to-record buttons: the depth is held while pressed.
	'components/vigento/vigento-chat.tsx': ['active:scale-[0.97]'],
	// A falling coin in the live stage's decorative loop.
	'components/dashboard/live-stage.tsx': ['cubic-bezier(.55,0,.75,.2)'],
}

function offenders(pattern: RegExp, isFine: (match: string) => boolean = () => false) {
	return files.flatMap((file) =>
		Array.from(readFileSync(file, 'utf8').matchAll(pattern), (match) => match[0])
			.filter((match) => !isFine(match) && !ALLOWED[file]?.includes(match))
			.map((match) => `${file}: ${match}`),
	)
}

const TOKEN_CURVES = [
	'0.23,1,0.32,1', // --ease-spatial
	'0.55,0,1,0.45', // --ease-exit
	'0.77,0,0.175,1', // --ease-move
	'0.32,0.72,0,1', // --ease-sheet
	'0.45,0,0.55,1', // --ease-loop
]
const curveKey = (text: string) => text.replace(/^[^([]*[([]|[)\]].*$/g, '').split(',').map(Number).join(',')
const isToken = (text: string) => TOKEN_CURVES.includes(curveKey(text))

describe('panel motion rules', () => {
	it('scans the panel', () => {
		expect(files.length).toBeGreaterThan(200)
	})

	it('marks live states with the shared dot, not ping or pulse', () => {
		expect(offenders(/animate-(?:ping|pulse)/g)).toEqual([])
	})

	it('never grows a control or card by more than 2% on hover', () => {
		expect(offenders(/hover:scale-(?:\d+|\[[\d.]+\])/g, (match) => Number(match.match(/[\d.]+(?=\]$)/)?.[0] ?? 99) <= 1.02)).toEqual([])
	})

	it('presses through .spatial-press instead of local scales', () => {
		expect(offenders(/active:scale-(?:\d+|\[[\d.]+\])/g)).toEqual([])
	})

	it('settles onboarding marks without a bounce (SETTLE, not a hand-tuned spring)', () => {
		const onboarding = files.filter((file) => file.startsWith('components/onboarding/'))
		expect(onboarding.length).toBeGreaterThan(0)
		expect(onboarding.flatMap((file) => (readFileSync(file, 'utf8').match(/stiffness:\s*\d+/g) ?? []).map((match) => `${file}: ${match}`))).toEqual([])
	})

	it('uses only the token curves in the panel stylesheets', () => {
		// Slow loops with their own shape: the spinner and typing dots, the
		// live stage's ping rings and its falling coin.
		const loops = ['0.45,0,0.2,1', '0,0,0.2,1', '0.55,0,0.75,0.2']
		const curves = ['app/globals.css', 'app/ui-system.css'].flatMap((file) => readFileSync(file, 'utf8').match(/cubic-bezier\([\d.,\s-]+\)/g) ?? [])
		expect(curves.filter((curve) => !isToken(curve) && !loops.includes(curveKey(curve)))).toEqual([])
	})

	it('uses only the token curves in components', () => {
		expect(offenders(/cubic-bezier\([\d.,\s-]+\)/g, isToken)).toEqual([])
		expect(offenders(/ease: ?\[[\d.,\s-]+\]/g, isToken)).toEqual([])
	})
})
