/**
 * Blog helpers — slug generation, reading-time estimate, SEO defaults,
 * markdown rendering (very small subset for SEO-friendly HTML), and
 * SEO analysis for the dashboard editor.
 *
 * Markdown renderer: minimal but safe — supports headings, bold, italic,
 * inline code, code blocks, links, images, lists, blockquote, hr, paragraphs.
 * Output is HTML-escaped; XSS-safe.
 */

import { blogImageSources } from '@/lib/blog/image-variants'
import { LATIN_DIGIT_RE, PERSIAN_DIGIT_RE, latinDigitToPersian, persianDigitToLatin } from '@/lib/agent/parsers/digits'

const STOP_WORDS_FA = new Set([
	'و',
	'در',
	'به',
	'از',
	'که',
	'این',
	'را',
	'با',
	'است',
	'برای',
	'آن',
	'یک',
	'تا',
	'بر',
	'یا',
	'هم',
	'نیز',
	'اما',
	'اگر',
	'چه',
	'هر',
	'شما',
	'ما',
	'من',
	'او',
	'آنها',
	'خود',
	'بود',
	'شد',
	'شده',
	'می',
	'های',
	'ها',
])
const STOP_WORDS_EN = new Set([
	'the',
	'a',
	'an',
	'and',
	'or',
	'but',
	'if',
	'in',
	'on',
	'at',
	'to',
	'of',
	'for',
	'is',
	'are',
	'was',
	'were',
	'be',
	'been',
	'with',
	'as',
	'by',
	'this',
	'that',
	'it',
	'from',
	'you',
	'we',
	'they',
	'i',
	'he',
	'she',
])


/** Convert ASCII digits in a string to Persian digits (for display). */
export function toPersianDigits(s: string | number): string {
	return String(s).replace(LATIN_DIGIT_RE, latinDigitToPersian)
}

/** Convert any string to a URL-safe slug. Persian chars preserved where possible. */
export function slugify(input: string): string {
	let s = input.trim().toLowerCase()
	// Map a few common Persian letters to ASCII equivalents for portability.
	s = s
		.replace(/[\u0622\u0623\u0625]/g, 'ا')
		.replace(/\u0629/g, 'ه')
		.replace(/\u064a/g, 'ی')
		.replace(/\u0643/g, 'ک')
	// Strip non word chars (Persian + ASCII letters + digits + dashes).
	s = s.replace(/[^\u0600-\u06FFa-z0-9\s-]/g, '')
	// Replace whitespace with single dash.
	s = s.replace(/\s+/g, '-')
	// Collapse dashes.
	s = s.replace(/-+/g, '-')
	// Trim leading/trailing dashes.
	s = s.replace(/^-+|-+$/g, '')
	return s.slice(0, 80) || 'post'
}

/** Reading time in minutes — ~220 wpm for Persian, ~250 wpm for English. */
export function readingMinutes(markdown: string): number {
	if (!markdown) return 1
	const text = markdown.replace(/```[\s\S]*?```/g, ' ')
	const words = text.split(/\s+/).filter(Boolean).length
	const isFa = /[\u0600-\u06FF]/.test(text)
	const wpm = isFa ? 220 : 250
	return Math.max(1, Math.round(words / wpm))
}

/** Strip Markdown to plain text (for excerpt / SEO description). */
export function stripMarkdown(markdown: string): string {
	const s = markdown
		// Remove code blocks
		.replace(/```[\s\S]*?```/g, ' ')
		// Remove inline code
		.replace(/`([^`]+)`/g, '$1')
		// Remove images
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		// Remove links, keep text
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		// Remove headings markers
		.replace(/^#{1,6}\s*/gm, '')
		// Remove bold/italic markers
		.replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
		// Remove blockquote markers
		.replace(/^>\s*/gm, '')
		// Remove horizontal rules
		.replace(/^---+$/gm, ' ')
		// Remove list markers
		.replace(/^[\s]*[-*+]\s+/gm, '')
		.replace(/^[\s]*\d+\.\s+/gm, '')
		// Collapse whitespace
		.replace(/\n{2,}/g, '\n')
		.replace(/\s+/g, ' ')
		.trim()
	return s
}

/** Auto-generate excerpt from content if not set (first ~160 chars). */
export function deriveExcerpt(content: string, max = 160): string {
	const text = stripMarkdown(content)
	if (text.length <= max) return text
	// Cut at last space before max.
	const slice = text.slice(0, max)
	const lastSpace = slice.lastIndexOf(' ')
	return slice.slice(0, lastSpace > 60 ? lastSpace : max).trim() + '…'
}

/** Auto-generate SEO title (≤ 60 chars). */
export function deriveSeoTitle(title: string): string {
	return title.length > 60 ? title.slice(0, 57).trim() + '…' : title
}

/** Auto-generate SEO description (≤ 160 chars). */
export function deriveSeoDescription(excerpt: string | null, content: string): string {
	const source = (excerpt && excerpt.trim()) || deriveExcerpt(content)
	return source.length > 160 ? source.slice(0, 157).trim() + '…' : source
}

/** Extract top keywords by frequency, ignoring stop-words. */
export function extractKeywords(text: string, limit = 10): string[] {
	const cleaned = stripMarkdown(text).toLowerCase()
	// Tokenize: Persian + ASCII words, ≥3 chars.
	const tokens = cleaned.match(/[\u0600-\u06FF]{2,}|[a-z]{3,}/g) || []
	const freq = new Map<string, number>()
	for (const tok of tokens) {
		if (STOP_WORDS_FA.has(tok) || STOP_WORDS_EN.has(tok)) continue
		freq.set(tok, (freq.get(tok) ?? 0) + 1)
	}
	return [...freq.entries()]
		.sort((a, b) => b[1] - a[1])
		.slice(0, limit)
		.map(([w]) => w)
}

/** Render minimal Markdown → HTML. Safe (escapes user input). */
export function renderMarkdown(markdown: string): string {
	if (!markdown) return ''
	const lines = markdown.split('\n')
	const out: string[] = []
	let inCode = false
	let inList = false
	let inOrdered = false
	let paragraph: string[] = []

	function esc(s: string): string {
		return s
			.replace(/&/g, '&amp;')
			.replace(/</g, '&lt;')
			.replace(/>/g, '&gt;')
			.replace(/"/g, '&quot;')
	}

	function inline(s: string): string {
		let t = esc(s)
		// images
		t = t.replace(
			/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g,
			(_m, alt, url) => {
				// Uploaded images get device-sized WebP variants; others render as-is.
				const responsive = blogImageSources(url)
				return responsive
					? `<img src="${responsive.src}" srcset="${responsive.srcSet}" sizes="(min-width: 800px) 704px, calc(100vw - 64px)" width="1600" height="1000" alt="${alt}" loading="lazy" decoding="async" />`
					: `<img src="${url}" alt="${alt}" loading="lazy" decoding="async" />`
			},
		)
		// links
		// Internal links must keep their link equity and normal navigation:
		// nofollow + target=_blank on every link meant the platform's own SEO
		// articles passed no signal to /pricing, /solutions/* or /docs and opened
		// them in new tabs. Only external hosts get nofollow/_blank.
		t = t.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text, url) => {
			const isInternal =
				/^[/#]/.test(url) || /^https?:\/\/(www\.)?vigent\.ir(\/|$)/i.test(url)
			return isInternal
				? `<a href="${url}">${text}</a>`
				: `<a href="${url}" rel="noopener nofollow" target="_blank">${text}</a>`
		})
		// bold
		t = t.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
		// italic
		t = t.replace(/\*([^*]+)\*/g, '<em>$1</em>')
		// inline code
		t = t.replace(/`([^`]+)`/g, '<code>$1</code>')
		return t
	}

	function flushParagraph() {
		if (paragraph.length) {
			out.push(`<p>${inline(paragraph.join(' '))}</p>`)
			paragraph = []
		}
	}
	function closeList() {
		if (inList) {
			out.push(inOrdered ? '</ol>' : '</ul>')
			inList = false
		}
	}

	// ─── Table parsing ────────────────────────────────────────────
	// A GFM table starts with a header row of pipe-separated cells,
	// followed by a separator row like `| --- | :--: | --: | :- |`.
	// Returns the rendered <table> HTML, or null if the slice isn't a table.
	function parseTable(start: number): { html: string; next: number } | null {
		const headerLine = lines[start]
		const sepLine = lines[start + 1]
		if (!headerLine || !sepLine) return null

		// Header: must contain at least one pipe and at least one cell.
		if (!headerLine.includes('|')) return null
		// Separator: only pipes, dashes, colons, spaces.
		if (!/^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/.test(sepLine)) return null

		const splitRow = (row: string): string[] => {
			let r = row.trim()
			// Strip leading/trailing pipes for cleaner split.
			if (r.startsWith('|')) r = r.slice(1)
			if (r.endsWith('|')) r = r.slice(0, -1)
			return r.split('|').map((c) => c.trim())
		}

		const headers = splitRow(headerLine)
		if (headers.length === 0) return null

		// Collect body rows until a non-table line.
		const body: string[][] = []
		let i = start + 2
		while (i < lines.length) {
			const l = lines[i]
			// Blank line or line without pipe ends the table.
			if (!l.trim() || !l.includes('|')) break
			// Stop if it looks like another block (heading, list, quote…).
			if (/^#{1,6}\s/.test(l) || /^\s*([-*+]\s|\d+\.\s)/.test(l) || l.startsWith('> '))
				break
			body.push(splitRow(l))
			i += 1
		}

		const aligns = splitRow(sepLine).map((cell) => {
			const left = cell.startsWith(':')
			const right = cell.endsWith(':')
			if (left && right) return 'center'
			if (right) return 'right'
			if (left) return 'left'
			return '' // default
		})

		const cell = (text: string, idx: number, isHeader: boolean) => {
			const tag = isHeader ? 'th' : 'td'
			const align = aligns[idx]
			const style = align ? ` style="text-align:${align}"` : ''
			return `<${tag}${style}>${inline(text)}</${tag}>`
		}

		const html: string[] = ['<div class="table-wrap"><table>']
		html.push(
			'<thead><tr>' +
				headers.map((h, idx) => cell(h, idx, true)).join('') +
				'</tr></thead>',
		)
		if (body.length) {
			html.push(
				'<tbody>' +
					body
						.map(
							(row) =>
								'<tr>' + row.map((c, idx) => cell(c, idx, false)).join('') + '</tr>',
						)
						.join('') +
					'</tbody>',
			)
		}
		html.push('</table></div>')
		return { html: html.join(''), next: i }
	}
	// ─── /Table parsing ───────────────────────────────────────────

	for (let idx = 0; idx < lines.length; idx++) {
		const line = lines[idx]
		// Code fence
		if (line.trim().startsWith('```')) {
			flushParagraph()
			closeList()
			if (inCode) {
				out.push('</code></pre>')
				inCode = false
			} else {
				out.push('<pre><code>')
				inCode = true
			}
			continue
		}
		if (inCode) {
			out.push(esc(line))
			continue
		}
		// Table: peek at the current + next line. If it looks like a table
		// header + separator, parse the whole block at once and skip ahead.
		if (line.includes('|') && idx + 1 < lines.length) {
			const table = parseTable(idx)
			if (table) {
				flushParagraph()
				closeList()
				out.push(table.html)
				idx = table.next - 1 // loop's idx++ moves past the table
				continue
			}
		}
		// Blank line → flush
		if (!line.trim()) {
			flushParagraph()
			closeList()
			continue
		}
		// Heading
		const h = line.match(/^(#{1,6})\s+(.*)$/)
		if (h) {
			flushParagraph()
			closeList()
			// Demote markdown H1 (#) to HTML H2 — the article hero already
			// renders the single page H1 (post.title). Google recommends
			// exactly one H1 per page; without this, every published post
			// that opens its markdown body with a `# Heading` line gets two
			// H1s (hero + body), confusing Google's main-content detection.
			const rawLevel = h[1].length
			const level = Math.max(2, rawLevel)
			out.push(`<h${level}>${inline(h[2])}</h${level}>`)
			continue
		}
		// Blockquote
		if (line.startsWith('> ')) {
			flushParagraph()
			closeList()
			out.push(`<blockquote>${inline(line.slice(2))}</blockquote>`)
			continue
		}
		// HR
		if (/^---+$/.test(line.trim())) {
			flushParagraph()
			closeList()
			out.push('<hr />')
			continue
		}
		// Ordered list — Persian writers number steps «۱.»; items separated
		// by blank lines keep their number through the `start` attribute.
		const ol = line.match(/^\s*([\d۰-۹]+)\.\s+(.*)$/)
		if (ol) {
			flushParagraph()
			if (!inList || !inOrdered) {
				closeList()
				const start = Number(ol[1].replace(PERSIAN_DIGIT_RE, persianDigitToLatin))
				out.push(start > 1 ? `<ol start="${start}">` : '<ol>')
				inList = true
				inOrdered = true
			}
			out.push(`<li>${inline(ol[2])}</li>`)
			continue
		}
		// Unordered list
		const ul = line.match(/^\s*[-*+]\s+(.*)$/)
		if (ul) {
			flushParagraph()
			if (!inList || inOrdered) {
				closeList()
				out.push('<ul>')
				inList = true
				inOrdered = false
			}
			out.push(`<li>${inline(ul[1])}</li>`)
			continue
		}
		// Paragraph
		closeList()
		paragraph.push(line)
	}
	flushParagraph()
	closeList()
	if (inCode) out.push('</code></pre>')
	return out.join('\n')
}

export interface SeoAnalysis {
	score: number // 0-100
	checks: { label: string; status: 'pass' | 'warn' | 'fail'; hint?: string }[]
}

/** Run SEO checks on a draft post. Returns a 0-100 score + per-check status. */
export function analyzeSeo(input: {
	title: string
	slug: string
	excerpt: string | null
	content: string
	seoTitle: string | null
	seoDescription: string | null
	seoKeywords: string[]
	coverImage: string | null
}): SeoAnalysis {
	const checks: SeoAnalysis['checks'] = []
	const wordCount = stripMarkdown(input.content).split(/\s+/).filter(Boolean).length

	// Title length 30-60
	if (input.title.length >= 30 && input.title.length <= 60) {
		checks.push({ label: 'عنوان: ۳۰–۶۰ کاراکتر', status: 'pass' })
	} else if (input.title.length > 0) {
		checks.push({
			label: 'عنوان: ۳۰–۶۰ کاراکتر',
			status: 'warn',
			hint: `الان ${input.title.length} کاراکتر`,
		})
	} else {
		checks.push({ label: 'عنوان: ۳۰–۶۰ کاراکتر', status: 'fail' })
	}

	// SEO title
	const st = input.seoTitle ?? input.title
	if (st.length >= 30 && st.length <= 60) {
		checks.push({ label: 'متا عنوان سئو', status: 'pass' })
	} else {
		checks.push({ label: 'متا عنوان سئو', status: 'warn', hint: `${st.length} کاراکتر` })
	}

	// Meta description
	const sd = input.seoDescription ?? deriveSeoDescription(input.excerpt, input.content)
	if (sd.length >= 70 && sd.length <= 160) {
		checks.push({ label: 'متا توضیحات (۷۰–۱۶۰)', status: 'pass' })
	} else if (sd.length > 0) {
		checks.push({
			label: 'متا توضیحات (۷۰–۱۶۰)',
			status: 'warn',
			hint: `${sd.length} کاراکتر`,
		})
	} else {
		checks.push({ label: 'متا توضیحات (۷۰–۱۶۰)', status: 'fail' })
	}

	// Slug
	if (
		input.slug &&
		/^[\u0600-\u06FFa-z0-9-]+$/.test(input.slug) &&
		input.slug.length >= 3
	) {
		checks.push({ label: 'نامک (slug) سالم', status: 'pass' })
	} else {
		checks.push({ label: 'نامک (slug) سالم', status: 'fail' })
	}

	// Word count >= 300
	if (wordCount >= 300) {
		checks.push({ label: `طول محتوا (${wordCount} کلمه)`, status: 'pass' })
	} else if (wordCount >= 150) {
		checks.push({
			label: `طول محتوا (${wordCount} کلمه)`,
			status: 'warn',
			hint: 'حداقل ۳۰۰ کلمه توصیه می‌شود',
		})
	} else {
		checks.push({ label: `طول محتوا (${wordCount} کلمه)`, status: 'fail' })
	}

	// Heading structure
	const h2count = (input.content.match(/^##\s/gm) || []).length
	if (h2count >= 2) {
		checks.push({ label: `زیرعنوان‌ها (${h2count} H2)`, status: 'pass' })
	} else if (h2count >= 1) {
		checks.push({ label: `زیرعنوان‌ها (${h2count} H2)`, status: 'warn' })
	} else {
		checks.push({ label: 'زیرعنوان‌ها', status: 'fail' })
	}

	// Keywords present
	if (input.seoKeywords.length >= 3) {
		checks.push({ label: `کلمات کلیدی (${input.seoKeywords.length})`, status: 'pass' })
	} else if (input.seoKeywords.length > 0) {
		checks.push({ label: `کلمات کلیدی (${input.seoKeywords.length})`, status: 'warn' })
	} else {
		checks.push({ label: 'کلمات کلیدی', status: 'fail' })
	}

	// Cover image
	if (input.coverImage) {
		checks.push({ label: 'تصویر شاخص', status: 'pass' })
	} else {
		checks.push({ label: 'تصویر شاخص', status: 'warn' })
	}

	// Compute score
	const weights = { pass: 1, warn: 0.5, fail: 0 }
	const total = checks.reduce((acc, c) => acc + weights[c.status], 0)
	const score = Math.round((total / checks.length) * 100)
	return { score, checks }
}

/** The English columns of a post from admin input (empty strings become null). */
export function englishPostFields(input: {
	enTitle?: string | null
	enExcerpt?: string | null
	enContent?: string | null
	enSeoTitle?: string | null
	enSeoDescription?: string | null
	enSeoKeywords?: string[]
}) {
	const clean = (value: string | null | undefined) => value?.trim() || null
	const enContent = clean(input.enContent)
	const enTitle = clean(input.enTitle)
	const hasEnglish = Boolean(enTitle && enContent)
	return {
		enTitle: hasEnglish ? enTitle : null,
		enContent: hasEnglish ? enContent : null,
		enExcerpt: hasEnglish ? clean(input.enExcerpt) || deriveExcerpt(enContent!) : null,
		enSeoTitle: hasEnglish ? clean(input.enSeoTitle) : null,
		enSeoDescription: hasEnglish ? clean(input.enSeoDescription) : null,
		enSeoKeywords: hasEnglish ? (input.enSeoKeywords ?? []).map((k) => k.trim()).filter(Boolean) : [],
		enReadingMinutes: hasEnglish ? readingMinutes(enContent!) : 0,
	}
}

/** Prisma filter: posts that have an English version (shown on vigent.me). */
export const HAS_ENGLISH_POST = { enTitle: { not: null }, enContent: { not: null } } as const
