'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import { ArrowLeft, Loader2, MessagesSquare, Package, Search, UserRound, X } from 'lucide-react'
import { ChannelGlyph } from '@/components/crm/channel-badge'
import { cn } from '@/lib/utils'

/*
 * Global search (artifact «پنل طلایی» · note 18): the start of the top bar.
 * ⌘K / Ctrl+K opens it anywhere in the panel; it searches customers,
 * conversations and orders (/api/search) as you type, and arrow keys + Enter
 * open a result. «همهٔ گفتگوها با …» falls back to the conversations list
 * filtered by the same text.
 */

type ContactHit = { id: string; name: string | null; phone: string | null; handle: string | null; stage: string }
type ConversationHit = { id: string; channel: string; status: string; name: string | null; snippet: string | null }
type OrderHit = { id: string; code: string; number: number | null; name: string | null; total: number | null; status: string; conversationId: string }
type Results = { contacts: ContactHit[]; conversations: ConversationHit[]; orders: OrderHit[] }
type Row = { key: string; href: string; icon: React.ReactNode; title: string; sub: string | null; group: 'conversations' | 'contacts' | 'orders' | 'all' }

const EMPTY: Results = { contacts: [], conversations: [], orders: [] }

export function GlobalSearchButton({ fa }: { fa: boolean }) {
	const [open, setOpen] = useState(false)
	const [mac, setMac] = useState(true)

	useEffect(() => {
		setMac(/Mac|iPhone|iPad/.test(navigator.platform))
		function onKey(event: KeyboardEvent) {
			if ((event.metaKey || event.ctrlKey) && (event.key === 'k' || event.key === 'K')) {
				event.preventDefault()
				setOpen((value) => !value)
			}
		}
		window.addEventListener('keydown', onKey)
		return () => window.removeEventListener('keydown', onKey)
	}, [])

	return (
		<>
			<button type="button" className="topbar-search" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded={open}>
				<Search className="h-4 w-4 shrink-0" aria-hidden="true" />
				<span>{fa ? 'جستجو در گفتگوها، مشتریان و سفارش‌ها' : 'Search conversations, customers and orders'}</span>
				<kbd className="kbd">{mac ? '⌘K' : 'Ctrl K'}</kbd>
			</button>
			{open && <SearchPalette fa={fa} onClose={() => setOpen(false)} />}
		</>
	)
}

function SearchPalette({ fa, onClose }: { fa: boolean; onClose: () => void }) {
	const router = useRouter()
	const inputRef = useRef<HTMLInputElement>(null)
	const [query, setQuery] = useState('')
	const [results, setResults] = useState<Results>(EMPTY)
	const [loading, setLoading] = useState(false)
	const [active, setActive] = useState(0)
	const nf = useMemo(() => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US'), [fa])

	useEffect(() => {
		inputRef.current?.focus()
		const previous = document.body.style.overflow
		document.body.style.overflow = 'hidden'
		return () => { document.body.style.overflow = previous }
	}, [])

	useEffect(() => {
		const q = query.trim()
		if (q.length < 2) {
			setResults(EMPTY)
			setLoading(false)
			return
		}
		setLoading(true)
		const controller = new AbortController()
		const timer = window.setTimeout(() => {
			fetch(`/api/search?q=${encodeURIComponent(q)}`, { signal: controller.signal })
				.then((response) => (response.ok ? response.json() : EMPTY))
				.then((data: Results) => { setResults(data); setActive(0) })
				.catch(() => {})
				.finally(() => setLoading(false))
		}, 180)
		return () => { window.clearTimeout(timer); controller.abort() }
	}, [query])

	const rows: Row[] = useMemo(() => {
		const q = query.trim()
		const list: Row[] = []
		for (const c of results.conversations) {
			list.push({
				key: `cv-${c.id}`,
				href: `/conversations/${c.id}`,
				icon: <span className="relative grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)]"><MessagesSquare className="h-4 w-4" /><span className="absolute -bottom-0.5 -end-1 grid h-4 w-4 place-items-center rounded-full bg-[var(--bg-elevated)] shadow-[0_1px_2px_rgba(17,17,17,.18)]"><ChannelGlyph type={c.channel as never} className="h-2.5 w-2.5" /></span></span>,
				title: c.name || (fa ? 'مشتری بی‌نام' : 'Unnamed customer'),
				sub: c.snippet,
				group: 'conversations',
			})
		}
		for (const c of results.contacts) {
			list.push({
				key: `ct-${c.id}`,
				href: `/contacts/${c.id}`,
				icon: <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)]"><UserRound className="h-4 w-4" /></span>,
				title: c.name || c.phone || c.handle || (fa ? 'مشتری بی‌نام' : 'Unnamed customer'),
				sub: [c.phone, c.handle].filter(Boolean).join(' · ') || null,
				group: 'contacts',
			})
		}
		for (const o of results.orders) {
			list.push({
				key: `or-${o.id}`,
				href: `/products/orders?q=${encodeURIComponent(o.code)}`,
				icon: <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)]"><Package className="h-4 w-4" /></span>,
				title: `${fa ? 'سفارش' : 'Order'} ${o.number ? `#${nf.format(o.number)}` : o.code}`,
				sub: [o.name, o.total ? `${nf.format(Math.round(o.total))} ${fa ? 'تومان' : 'toman'}` : null].filter(Boolean).join(' · ') || null,
				group: 'orders',
			})
		}
		if (q.length >= 2) {
			list.push({
				key: 'all',
				href: `/conversations?q=${encodeURIComponent(q)}`,
				icon: <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)]"><Search className="h-4 w-4" /></span>,
				title: fa ? `همهٔ گفتگوها با «${q}»` : `All conversations with “${q}”`,
				sub: null,
				group: 'all',
			})
		}
		return list
	}, [fa, nf, query, results])

	const go = useCallback((row: Row | undefined) => {
		if (!row) return
		onClose()
		router.push(row.href)
	}, [onClose, router])

	function onKeyDown(event: React.KeyboardEvent) {
		if (event.key === 'Escape') { event.preventDefault(); onClose() }
		else if (event.key === 'ArrowDown') { event.preventDefault(); setActive((i) => Math.min(rows.length - 1, i + 1)) }
		else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((i) => Math.max(0, i - 1)) }
		else if (event.key === 'Enter') { event.preventDefault(); go(rows[active]) }
	}

	const groupTitle: Record<Row['group'], string> = {
		conversations: fa ? 'گفتگوها' : 'Conversations',
		contacts: fa ? 'مشتریان' : 'Customers',
		orders: fa ? 'سفارش‌ها' : 'Orders',
		all: '',
	}
	const q = query.trim()

	return createPortal(
		<div className="fixed inset-0 z-[120] flex items-start justify-center px-3 pt-[12vh]" onKeyDown={onKeyDown}>
			<button type="button" tabIndex={-1} aria-label={fa ? 'بستن' : 'Close'} onClick={onClose} className="absolute inset-0 cursor-default bg-scrim/30 backdrop-blur-[2px] motion-safe:animate-[fadeIn_.18s_ease_both]" />
			<div role="dialog" aria-modal="true" aria-label={fa ? 'جستجو' : 'Search'} dir={fa ? 'rtl' : 'ltr'} className="relative w-full max-w-[36rem] overflow-hidden rounded-[22px] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] shadow-[var(--elev-2)] motion-safe:animate-[vgDlgIn_.28s_var(--ease-sheet)_both]">
				<div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4">
					{loading ? <Loader2 className="h-[18px] w-[18px] shrink-0 animate-spin text-[var(--text-muted)] motion-reduce:animate-none" aria-hidden="true" /> : <Search className="h-[18px] w-[18px] shrink-0 text-[var(--text-muted)]" aria-hidden="true" />}
					<input
						ref={inputRef}
						value={query}
						onChange={(event) => setQuery(event.target.value)}
						placeholder={fa ? 'نام، شماره، متن پیام یا کد سفارش…' : 'Name, phone, message text or order code…'}
						className="h-14 min-w-0 flex-1 bg-transparent text-[15px] text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
						role="combobox"
						aria-expanded={rows.length > 0}
						aria-controls="vg-search-results"
						aria-activedescendant={rows[active] ? `vg-search-${rows[active].key}` : undefined}
						autoComplete="off"
						spellCheck={false}
					/>
					<button type="button" onClick={onClose} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]" aria-label={fa ? 'بستن' : 'Close'}>
						<X className="h-4 w-4" />
					</button>
				</div>
				<div id="vg-search-results" role="listbox" className="max-h-[min(60vh,28rem)] overflow-y-auto p-1.5">
					{q.length < 2 ? (
						<p className="px-3 py-6 text-center text-[13px] text-[var(--text-muted)]">{fa ? 'دست‌کم دو حرف بنویسید؛ گفتگو، مشتری و سفارش با هم جستجو می‌شوند.' : 'Type at least two letters; conversations, customers and orders are searched together.'}</p>
					) : rows.length <= 1 && !loading ? (
						<p className="px-3 pb-2 pt-5 text-center text-[13px] text-[var(--text-muted)]">{fa ? 'چیزی پیدا نشد.' : 'Nothing found.'}</p>
					) : null}
					{rows.map((row, index) => (
						<div key={row.key}>
							{row.group !== 'all' && (index === 0 || rows[index - 1].group !== row.group) && (
								<div className="px-3 pb-1 pt-2.5 text-[12px] font-medium text-[var(--text-muted)]">{groupTitle[row.group]}</div>
							)}
							{row.group === 'all' && index > 0 && <div className="mx-3 my-1 h-px bg-[var(--border-subtle)]" />}
							<button
								id={`vg-search-${row.key}`}
								type="button"
								role="option"
								aria-selected={index === active}
								onMouseMove={() => setActive(index)}
								onClick={() => go(row)}
								className={cn('flex min-h-12 w-full items-center gap-3 rounded-[14px] px-3 text-start transition-colors', index === active ? 'bg-[var(--bg-hover)]' : '')}
							>
								{row.icon}
								<span className="min-w-0 flex-1">
									<span dir="auto" className="block truncate text-[13.5px] font-bold text-[var(--text-primary)]">{row.title}</span>
									{row.sub && <span dir="auto" className="block truncate text-[12px] text-[var(--text-muted)]">{row.sub}</span>}
								</span>
								{index === active && <ArrowLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)] ltr:rotate-180" aria-hidden="true" />}
							</button>
						</div>
					))}
				</div>
			</div>
		</div>,
		document.body,
	)
}
