'use client'

import { useEffect, useRef } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { useLocale } from 'next-intl'
import { notify } from '@/lib/notify'
import { getVerticalPack, type BusinessTypeValue, type CapabilityKey, type DashboardModuleKey } from '@/lib/verticals/registry'

const LIFETIME_MS = 6_000
const TOAST_ID = 'vigent-vertical-change'

export type VerticalChangeDetail = {
	businessType: BusinessTypeValue
	capabilities: CapabilityKey[]
	modules: DashboardModuleKey[]
	newlyEnabled: DashboardModuleKey[]
	/** Menu sections this save added, already labelled for the saved type. */
	added?: { key: DashboardModuleKey; label: string; href: string }[]
	/** Labels of the menu sections this save hid. */
	hidden?: string[]
	typeChanged?: boolean
	/** The new business name, only when this save renamed the business. */
	renamedTo?: string
	verticalTitle?: string
	/** Capability set to restore when the owner taps Undo in the toast. */
	undoCapabilities?: CapabilityKey[]
	changedAt: number
}

/**
 * One sentence for what a business-settings save did to the menu, so the
 * toast and the settings summary say the same thing: the type only when the
 * type changed, otherwise the sections that appeared or were hidden, or the
 * new business name when that is all that changed.
 */
export function describeMenuChange({ fa, added, hidden, typeTitle, renamedTo }: { fa: boolean; added: readonly string[]; hidden: readonly string[]; typeTitle?: string; renamedTo?: string }) {
	const count = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
	const list = (items: readonly string[]) => items.join(fa ? '، ' : ', ')

	let title: string
	if (typeTitle) title = fa ? `پنل برای «${typeTitle}» تنظیم شد` : `Dashboard set up for “${typeTitle}”`
	else if (added.length === 1) title = fa ? `«${added[0]}» به منو اضافه شد` : `“${added[0]}” added to your menu`
	else if (added.length) title = fa ? `${count(added.length)} بخش به منو اضافه شد` : `${added.length} sections added to your menu`
	else if (hidden.length === 1) title = fa ? `«${hidden[0]}» از منو پنهان شد` : `“${hidden[0]}” hidden from your menu`
	else if (hidden.length) title = fa ? `${count(hidden.length)} بخش از منو پنهان شد` : `${hidden.length} sections hidden from your menu`
	else if (renamedTo) title = fa ? `نام کسب‌وکار به «${renamedTo}» تغییر کرد` : `Business renamed to “${renamedTo}”`
	else title = fa ? 'تنظیمات کسب‌وکار ذخیره شد' : 'Business settings saved'

	// Only repeat the names the title could not carry.
	const parts = [
		added.length && (typeTitle || added.length > 1) ? `${fa ? 'اضافه شد:' : 'Added:'} ${list(added)}` : '',
		hidden.length && (typeTitle || added.length || hidden.length > 1) ? `${fa ? 'پنهان شد:' : 'Hidden:'} ${list(hidden)}` : '',
		renamedTo && (typeTitle || added.length || hidden.length) ? `${fa ? 'نام جدید:' : 'New name:'} ${renamedTo}` : '',
	].filter(Boolean)
	const detail = parts.length
		? parts.join(' · ')
		: hidden.length
			? (fa ? 'اطلاعاتش محفوظ است و با روشن‌کردن دوباره برمی‌گردد.' : 'Its data is kept and returns when you turn it back on.')
			: added.length
				? (fa ? 'از همین حالا در منوی پنل در دسترس است.' : 'It is available in your menu now.')
				: renamedTo
					? (fa ? 'قابلیت‌ها و منوی پنل همان است.' : 'Capabilities and your menu are unchanged.')
					: (fa ? 'منوی پنل تغییری نکرد.' : 'Your menu is unchanged.')

	return { title, detail }
}

export function VerticalChangeNotice({ businessType }: { businessType?: BusinessTypeValue | null; capabilities?: readonly CapabilityKey[] }) {
	const fa = useLocale() !== 'en'
	const pathname = usePathname()
	const router = useRouter()
	const pathnameRef = useRef(pathname)
	useEffect(() => {
		pathnameRef.current = pathname
	}, [pathname])

	useEffect(() => {
		function forget() {
			try { localStorage.removeItem('vigent:vertical-change') } catch {}
		}
		function accept(change: VerticalChangeDetail | null) {
			if (!change) return
			const remaining = LIFETIME_MS - (Date.now() - Number(change.changedAt))
			if (!(remaining > 0)) return
			const pack = getVerticalPack(change.businessType)
			const added = change.added ?? []
			const summary = describeMenuChange({
				fa,
				added: added.map((item) => item.label),
				hidden: change.hidden ?? [],
				typeTitle: change.typeChanged ? change.verticalTitle || (fa ? pack.titleFa : pack.titleEn) : undefined,
				renamedTo: change.renamedTo,
			})
			const onSettings = pathnameRef.current.startsWith('/settings')
			// On the settings page the change can be taken back; elsewhere the
			// toast points at the first new section (settings lists them itself).
			if (change.undoCapabilities && onSettings) {
				const undoCapabilities = change.undoCapabilities
				notify.undo({
					id: TOAST_ID,
					title: summary.title,
					description: summary.detail,
					duration: remaining,
					onUndo: () => {
						window.dispatchEvent(new CustomEvent('vigent:vertical-undo', { detail: undoCapabilities }))
						notify.dismiss(TOAST_ID)
					},
					onDismiss: forget,
				})
				return
			}
			const first = onSettings ? undefined : added[0]
			notify.success(summary.title, {
				id: TOAST_ID,
				description: summary.detail,
				duration: remaining,
				action: first
					? {
						label: fa ? 'دیدن' : 'Open',
						onClick: () => {
							router.push(first.href)
							notify.dismiss(TOAST_ID)
						},
					}
					: undefined,
				onDismiss: forget,
			})
		}
		function onChange(event: Event) {
			accept((event as CustomEvent<VerticalChangeDetail>).detail)
		}
		window.addEventListener('vigent:vertical-changed', onChange)
		try {
			const stored = JSON.parse(localStorage.getItem('vigent:vertical-change') ?? 'null') as VerticalChangeDetail | null
			if (stored?.businessType === businessType) accept(stored)
		} catch {}
		return () => window.removeEventListener('vigent:vertical-changed', onChange)
	}, [businessType, fa, router])

	return null
}
