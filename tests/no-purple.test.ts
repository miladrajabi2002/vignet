/**
 * No purple outside other brands' own colours.
 *
 * The accent is gold (docs/DESIGN-SYSTEM.md). Tailwind's violet-* and purple-*
 * classes already resolve onto the gold ramp (tailwind.config.ts), but a hex
 * or rgba value written by hand does not. This test finds every purple-hued
 * colour (hue 245°–320°) in app/, components/, lib/ and worker/ and fails on
 * any that is not listed below as a brand colour or a user-picked swatch.
 *
 * Fix a failure by using ink, grey or the gold tokens (--signal*, vg-signal,
 * #8a6300 / #f2c85b), not by adding to the list. Add to the list only for
 * someone else's brand, drawn as that brand.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOTS = ['app', 'components', 'lib', 'worker']

/** Purple colours that belong to someone else, per file. */
const BRAND: Record<string, string[]> = {
	// Instagram's gradient and its iOS bubbles, in previews of Instagram itself.
	'components/channels/instagram-access-gate.tsx': ['#8134af'],
	'components/channels/instagram-connect-wizard.tsx': ['#8134af'],
	'components/instagram/automation-card.tsx': ['#8134af'],
	'components/instagram/automation-form.tsx': ['#8134af'],
	'components/instagram/automation-report-sheet.tsx': ['#8134af'],
	'components/instagram/ios-kit.tsx': ['#8d3cf2', '#8134af'],
	'components/instagram/iphone-preview.tsx': ['#8134af', 'rgb(129,52,175)'],
	'components/instagram/media-picker.tsx': ['#8134af', 'rgb(129,52,175)'],
	'components/instagram/media-uploader.tsx': ['#8134af'],
	'components/onboarding/onboarding-flow.tsx': ['#8134af'],
	'lib/instagram/media-placeholder.ts': ['#8134af'],
	'components/marketing/home-variants/shared/mocks.tsx': ['#6228d7', '#8134af'],
	'components/marketing/site/solutions/scenes.tsx': ['#6228d7', '#8a3ffc', '#7f54b3'],
	'components/motion/explainers.tsx': ['#8a3ffc', '#7c3aed'],
	// WooCommerce's purple and its tint, on the store's own badge.
	'app/globals.css': ['#7f54b3'],
	'components/dashboard/stage-panels.tsx': ['#7f54b3', '#f4effa'],
	'components/integrations/woo-styles.ts': ['#f2edf9', '#7f54b3', 'rgb(127,84,179)'],
	// Rubika and other networks' logos.
	'components/marketing/social-links.tsx': ['#c837ab', '#6600ff', '#794387', '#4c3683'],
	// Iranian banks' card colours.
	'lib/payments/card/bins.ts': ['#1e1158', '#3a2a9a', '#662d91', '#8b5fb7', '#3c0079', '#5a1fb8'],
	// An Android settings screen drawn as Android draws it.
	'components/payments/setup-player.tsx': ['#f3edf7'],
	// Swatches the owner picks for the widget and the chat link, and avatar tones.
	'components/channels/chat-link-channel.tsx': ['#7c3aed'],
	'components/channels/web-widget-channel.tsx': ['#7c3aed'],
	'components/admin/admin-mailbox.tsx': ['#7c3aed'],
	'lib/crm/display.ts': ['#efe0ef', '#6b2f6b'],
}

function sourceFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const full = path.join(dir, name)
		if (statSync(full).isDirectory()) return name === 'node_modules' ? [] : sourceFiles(full)
		return /\.(ts|tsx|css)$/.test(name) && !name.endsWith('.d.ts') ? [full] : []
	})
}

/** Hue in degrees, saturation and lightness (0–1) of an sRGB colour. */
function hsl(r: number, g: number, b: number) {
	const [rn, gn, bn] = [r / 255, g / 255, b / 255]
	const max = Math.max(rn, gn, bn)
	const min = Math.min(rn, gn, bn)
	const l = (max + min) / 2
	const d = max - min
	if (d === 0) return { h: 0, s: 0, l }
	const s = d / (1 - Math.abs(2 * l - 1))
	const h = max === rn ? ((gn - bn) / d + 6) % 6 : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4
	return { h: h * 60, s, l }
}

const isPurple = (r: number, g: number, b: number) => {
	const { h, s, l } = hsl(r, g, b)
	return h >= 245 && h <= 320 && s > 0.3 && l > 0.05 && l < 0.95
}

const HEX = /#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3})\b/gi
const RGB = /rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})/gi
const TRIPLE = /--[\w-]+:\s*(\d{1,3}) (\d{1,3}) (\d{1,3})\s*;/g
// Tailwind families that are not folded onto the gold ramp.
const CLASS = /\b(?:indigo|fuchsia)-\d{2,3}\b/g

/** Every purple colour in a file, normalised (#rrggbb, rgb(r,g,b), or the class). */
function purplesIn(source: string): string[] {
	const found: string[] = []
	for (const match of source.matchAll(HEX)) {
		const raw = match[1].toLowerCase()
		const hex = raw.length === 3 ? raw.split('').map((c) => c + c).join('') : raw.slice(0, 6)
		const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16))
		if (isPurple(r, g, b)) found.push(`#${hex}`)
	}
	for (const match of [...source.matchAll(RGB), ...source.matchAll(TRIPLE)]) {
		const [r, g, b] = match.slice(1, 4).map(Number)
		if (isPurple(r, g, b)) found.push(`rgb(${r},${g},${b})`)
	}
	for (const match of source.matchAll(CLASS)) found.push(match[0])
	return found
}

describe('no purple', () => {
	it('finds purple in every spelling', () => {
		expect(purplesIn('color: #b4a7ff; a: #60f; b: #7c3aedcc; c: #ecebf5')).toEqual(['#b4a7ff', '#6600ff', '#7c3aed', '#ecebf5'])
		expect(purplesIn('rgba(124, 98, 255, .6) --x: 76 29 149;')).toEqual(['rgb(124,98,255)', 'rgb(76,29,149)'])
		expect(purplesIn('via-fuchsia-400/12 bg-indigo-50')).toEqual(['fuchsia-400', 'indigo-50'])
		expect(purplesIn('#8a6300 #f2c85b #111111 #1d4ed8 rgba(17, 17, 17, .3) #1048')).toEqual([])
	})

	it('has no purple outside other brands’ colours', () => {
		const stray = ROOTS.flatMap((root) => sourceFiles(root))
			.map((file) => file.split(path.sep).join('/'))
			// The dark-theme channels for Tailwind's own indigo/fuchsia scales.
			.filter((file) => file !== 'app/theme-palette.css')
			.flatMap((file) => {
				const allowed = new Set(BRAND[file] ?? [])
				return [...new Set(purplesIn(readFileSync(file, 'utf8')))].filter((c) => !allowed.has(c)).map((c) => `${file}: ${c}`)
			})
		expect(stray, 'Use ink, grey or the gold tokens; purple is not part of the design system').toEqual([])
	})
})
