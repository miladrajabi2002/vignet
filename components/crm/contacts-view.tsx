'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import type { ChannelType } from '@prisma/client'
import { Columns3, Download, Filter, GripVertical, LayoutList, MoreVertical, Phone, SlidersHorizontal, Trash2, Users, X } from '@/components/ui/icons'
import { useUrlSearchInput } from '@/lib/hooks/use-url-search-input'
import { ChannelAvatarMark, ChannelBadge, ChannelDot, SourceTagBadges } from '@/components/crm/channel-badge'
import { relativeTime, smartTime, formatDateTime } from '@/lib/format'
import { contactDisplayName } from '@/lib/crm/display'
import { displayPhone } from '@/lib/phone'
import { cn } from '@/lib/utils'
import { MaterialSelect } from '@/components/ui/material-select'
import { SectionTabs } from '@/components/ui/section-tabs'
import { PageHeader } from '@/components/dashboard/page-header'
import {
        LiveArrivalItem,
        LiveArrivalProvider,
        LiveArrivalStatus,
        LiveRefreshProbe,
} from '@/components/crm/live-arrivals'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { BulkDeleteMenu } from '@/components/ui/bulk-delete-menu'
import { UNDO_RESTORED_EVENT, queueUndo } from '@/lib/undo-queue'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { SelectAllCheckbox, SelectCheckbox, SelectableRow, SelectionBar, type SelectionAction } from '@/components/ui/selection-bar'
import { useSelection, type Selection } from '@/lib/hooks/use-selection'
import { runEach, sendJson } from '@/lib/bulk-each'
import { notify } from '@/lib/notify'
import { ActionSheet } from '@/components/ui/action-sheet'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { SwipeRow } from '@/components/ui/swipe-row'
import { ContactDetailSheet } from '@/components/crm/contact-detail-sheet'
import { ContactQuickAdd } from '@/components/crm/contact-quick-add'
import {
        CONTACT_STAGES,
        ContactStageBadge,
        type ContactStage,
} from '@/components/crm/contact-stage-badge'
import { LiveEmptyState } from '@/components/ui/live-empty-state'
import { SearchFieldIcon } from '@/components/ui/search-field-icon'

export interface ContactRow {
        id: string
        name: string | null
        phone: string | null
        stage: string
        tags: string[]
        channels: ChannelType[]
        conversationCount: number
        lastActivity: string
        avatarUrl?: string | null
        avatarFallbackUrl?: string | null
        channelUsernames?: Partial<Record<ChannelType, string | null>>
        marketingOptIn: boolean
        /** Last thing said in the customer's latest conversation. */
        lastMessage?: string | null
        /** 0–100 likelihood of buying, across all conversations and real outcomes. */
        buyerProbability?: number | null
        buyerLevel?: 'customer' | 'hot' | 'warm' | 'exploring' | 'cold' | null
        /** Strongest evidence behind the score (shown as the tooltip). */
        buyerReason?: 'paid_order' | 'booking' | 'enrollment' | 'filed_order' | 'checkout' | 'cart' | 'conversation' | null
}

const BUYER_REASON: Record<NonNullable<ContactRow['buyerReason']>, readonly [string, string]> = {
        paid_order: ['سفارش پرداخت‌شده دارد', 'Has a paid order'],
        booking: ['نوبت رزروشده دارد', 'Has a booked appointment'],
        enrollment: ['در دوره ثبت‌نام کرده', 'Enrolled in a course'],
        filed_order: ['پیش‌سفارش ثبت کرده', 'Filed a pre-order'],
        checkout: ['لینک پرداخت گرفته و منتظر پرداخت است', 'Has an unpaid payment link'],
        cart: ['سبد خرید در حال تکمیل دارد', 'Has a cart in progress'],
        conversation: ['از روی گفتگوهای اخیرش', 'From recent conversations'],
}

const STAGES = CONTACT_STAGES
type Stage = ContactStage

const STAGE_KEY: Record<Stage, string> = {
        lead: 'stageLead',
        qualified: 'stageQualified',
        customer: 'stageCustomer',
        lost: 'stageLost',
}

const CHANNEL_LABEL: Record<string, readonly [string, string]> = {
        INSTAGRAM: ['اینستاگرام', 'Instagram'], WHATSAPP: ['واتساپ', 'WhatsApp'], TELEGRAM: ['تلگرام', 'Telegram'], BALE: ['بله', 'Bale'], RUBIKA: ['روبیکا', 'Rubika'],
}

/** Phone rows and the stage row use the artifact's one-word stages. */
const STAGE_SHORT_FA: Record<Stage, string> = { lead: 'احتمالی', qualified: 'جدی', customer: 'مشتری', lost: 'از دست‌رفته' }

const FILTER_CHANNELS: ChannelType[] = ['INSTAGRAM', 'WHATSAPP', 'TELEGRAM', 'BALE', 'RUBIKA']

/**
 * Resolve a contact's display name with a per-channel fallback. When the
 * contact has no name/phone/handle, we show "کاربر اینستاگرام" (etc.) based
 * on the contact's first channel — so Instagram DMs (which only carry a
 * sender id) no longer appear as "ناشناس".
 */
function rowDisplayName(c: ContactRow, anonymousLabel: string): string {
        const firstChannel = c.channels[0] ?? null
        return contactDisplayName({
                name: c.name,
                phone: c.phone,
                // Prefer the username of the first connected channel.
                handle: firstChannel ? (c.channelUsernames?.[firstChannel] ?? null) : null,
                channel: firstChannel,
                channelId: firstChannel ? (firstChannel as string) : null,
                anonymousLabel,
        })
}

export function ContactsView({
        initial,
        locale,
        liveVersion,
        liveEnabled,
        liveScope,
        query: serverQuery,
        initialStageFilter,
        initialChannelFilter,
        initialTagFilter,
        totalResults,
        detailContactId,
        detailReturnTo,
        limitNotice,
        customerLimitReached = false,
        footer,
        audience,
        summary,
}: {
        initial: ContactRow[]
        locale: 'fa' | 'en'
        liveVersion: string
        liveEnabled?: boolean
        liveScope: string
        query: string
        initialStageFilter: Stage | ''
        initialChannelFilter: ChannelType | ''
        initialTagFilter: string
        totalResults: number
        detailContactId?: string
        detailReturnTo: string
        limitNotice?: React.ReactNode
        customerLimitReached?: boolean
        footer?: React.ReactNode
        /** Customers vs audience (Contact.identifiedAt): which list, and both sizes. */
        audience?: { active: boolean; customerCount: number; audienceCount: number }
        /** Summary cards over the list (first page of customers). */
        summary?: React.ReactNode
}) {
        const t = useTranslations('contacts')
        const router = useRouter()
        const [rows, setRows] = useState(initial)
        const [view, setView] = useState<'list' | 'pipeline'>('list')
        const [query, setQuery, markQuerySent] = useUrlSearchInput(serverQuery)
        const [isSearching, startSearchTransition] = useTransition()
        const [stageFilter, setStageFilter] = useState<Stage | ''>(initialStageFilter)
        const [channelFilter, setChannelFilter] = useState<ChannelType | ''>(initialChannelFilter)
        const [tagFilter, setTagFilter] = useState(initialTagFilter)
        const [filterSheetOpen, setFilterSheetOpen] = useState(false)
        const filterTriggerRef = useRef<HTMLButtonElement>(null)
        const detailTriggerRef = useRef<HTMLElement | null>(null)
        const detailOpenedLocallyRef = useRef(false)

        useEffect(() => {
                setRows(initial)
        }, [initial])

        // When a deleted selection is restored via the global undo toast the
        // row ids are stale — drop the local selection.
        useEffect(() => {
                function onRestored() {
                        selectionRef.current?.clear()
                }
                window.addEventListener(UNDO_RESTORED_EVENT, onRestored)
                return () => window.removeEventListener(UNDO_RESTORED_EVENT, onRestored)
        }, [])

        useEffect(() => {
                setStageFilter(initialStageFilter)
                setChannelFilter(initialChannelFilter)
                setTagFilter(initialTagFilter)
        }, [initialStageFilter, initialChannelFilter, initialTagFilter])

        useEffect(() => {
                if (!detailContactId) detailOpenedLocallyRef.current = false
        }, [detailContactId])

        useEffect(() => {
                const nextQuery = query.trim()
                if (
                        nextQuery === serverQuery &&
                        stageFilter === initialStageFilter &&
                        channelFilter === initialChannelFilter &&
                        tagFilter === initialTagFilter
                ) return
                const timer = window.setTimeout(() => {
                        startSearchTransition(() => {
                                const params = new URLSearchParams()
                                if (audience?.active) params.set('view', 'audience')
                                if (nextQuery) params.set('q', nextQuery)
                                if (stageFilter) params.set('stage', stageFilter)
                                if (channelFilter) params.set('channel', channelFilter)
                                if (tagFilter) params.set('tag', tagFilter)
                                const search = params.toString()
                                if (nextQuery !== serverQuery) markQuerySent(nextQuery)
                                router.replace(search ? `/contacts?${search}` : '/contacts', { scroll: false })
                        })
                }, nextQuery === serverQuery ? 0 : 280)
                return () => window.clearTimeout(timer)
        }, [
                query,
                stageFilter,
                channelFilter,
                tagFilter,
                router,
                serverQuery,
                initialStageFilter,
                initialChannelFilter,
                initialTagFilter,
                markQuerySent,
                audience?.active,
        ])

        const availableTags = useMemo(
                () => [...new Set(rows.flatMap((row) => row.tags))].sort((a, b) => a.localeCompare(b)),
                [rows],
        )

        const filtered = useMemo(() => {
                return rows.filter((r) => {
                        if (stageFilter && r.stage !== stageFilter) return false
                        if (channelFilter && !r.channels.includes(channelFilter)) return false
                        if (tagFilter && !r.tags.includes(tagFilter)) return false
                        return true
                })
        }, [rows, stageFilter, channelFilter, tagFilter])

        // ── Row selection: plain checkboxes, no shift/ranges (reverted from the
        // tri-state experiment per user request). Phones also start it with a
        // long-press, and the shared SelectionBar carries the bulk actions.
        const filteredIds = useMemo(() => filtered.map((row) => row.id), [filtered])
        const selection = useSelection(filteredIds)
        const selectionRef = useRef(selection)
        selectionRef.current = selection
        const [bulkStageOpen, setBulkStageOpen] = useState(false)
        const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false)
        const [bulkBusy, setBulkBusy] = useState<'stage' | 'delete' | null>(null)
        const fa = locale === 'fa'
        const nfBulk = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
        async function bulkStage(stage: Stage) {
                const ids = selection.ids
                setBulkBusy('stage')
                setRows((prev) => prev.map((r) => (ids.includes(r.id) ? { ...r, stage } : r)))
                const { ok, failed } = await runEach(ids, (id) => sendJson(`/api/contacts/${id}`, 'PATCH', { stage }))
                setBulkBusy(null)
                selection.clear()
                if (failed.length) {
                        notify.error(fa ? `مرحلهٔ ${nfBulk.format(failed.length)} مشتری عوض نشد.` : `${failed.length} customers did not move.`)
                        router.refresh()
                }
                if (ok.length) notify.success(fa ? `${nfBulk.format(ok.length)} مشتری به «${t(STAGE_KEY[stage])}» رفت` : `${ok.length} customers moved to ${t(STAGE_KEY[stage])}`)
        }
        async function bulkDelete() {
                const ids = selection.ids
                setBulkBusy('delete')
                try {
                        const response = await fetch('/api/contacts/bulk', {
                                method: 'DELETE',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ ids }),
                        })
                        if (!response.ok) throw new Error('DELETE_FAILED')
                        const body = (await response.json().catch(() => ({}))) as { ids?: string[] }
                        setBulkDeleteOpen(false)
                        selection.clear()
                        router.refresh()
                        if (body.ids?.length) queueUndo('contact', body.ids, fa ? 'مشتری' : 'customers')
                } catch {
                        notify.error(fa ? 'حذف نشد؛ اینترنت را چک کنید و دوباره امتحان کنید.' : 'Delete failed. Check your connection and try again.')
                } finally {
                        setBulkBusy(null)
                }
        }
        const bulkActions: SelectionAction[] = [
                {
                        key: 'stage',
                        label: fa ? 'تغییر مرحله' : 'Move stage',
                        shortLabel: fa ? 'مرحله' : 'Stage',
                        icon: <Columns3 aria-hidden />,
                        busy: bulkBusy === 'stage',
                        disabled: bulkBusy !== null,
                        onSelect: () => setBulkStageOpen(true),
                },
                {
                        key: 'export',
                        label: fa ? 'خروجی اکسل' : 'Export',
                        shortLabel: fa ? 'خروجی' : 'Export',
                        icon: <Download aria-hidden />,
                        disabled: bulkBusy !== null,
                        onSelect: () => {
                                window.location.href = `/api/contacts/export?ids=${encodeURIComponent(selection.ids.join(','))}`
                        },
                },
                {
                        key: 'delete',
                        label: fa ? 'حذف' : 'Delete',
                        icon: <Trash2 aria-hidden />,
                        tone: 'danger',
                        disabled: bulkBusy !== null,
                        onSelect: () => setBulkDeleteOpen(true),
                },
        ]
        const selectedPreview = detailContactId
                ? rows.find((row) => row.id === detailContactId)
                : undefined
        const activeFacetCount = [stageFilter, channelFilter, tagFilter].filter(Boolean).length
        const stageLabel = stageFilter ? t(STAGE_KEY[stageFilter]) : ''
        const channelLabel = channelFilter
                ? CHANNEL_LABEL[channelFilter]?.[locale === 'fa' ? 0 : 1] ?? channelFilter
                : ''
        const filtersMatchServer =
                query.trim() === serverQuery &&
                stageFilter === initialStageFilter &&
                channelFilter === initialChannelFilter &&
                tagFilter === initialTagFilter
        const visibleResultCount = filtersMatchServer ? totalResults : filtered.length

        // Export asks which list to download (customers, audience or both) and
        // whether the search and filters on screen apply to it.
        type ExportView = 'customers' | 'audience' | 'all'
        const [exportOpen, setExportOpen] = useState(false)
        const [exportWithFilters, setExportWithFilters] = useState(true)
        const exportTriggerRef = useRef<HTMLButtonElement>(null)
        const exportHref = useMemo(() => (view: ExportView, withFilters: boolean) => {
                const params = new URLSearchParams()
                if (view !== 'customers') params.set('view', view)
                if (withFilters) {
                        if (query.trim()) params.set('q', query.trim())
                        if (stageFilter) params.set('stage', stageFilter)
                        if (channelFilter) params.set('channel', channelFilter)
                        if (tagFilter) params.set('tag', tagFilter)
                }
                const search = params.toString()
                return `/api/contacts/export${search ? `?${search}` : ''}`
        }, [query, stageFilter, channelFilter, tagFilter])

        const hasFilters = Boolean(query || stageFilter || channelFilter || tagFilter)

        function clearFilters() {
                setQuery('')
                setStageFilter('')
                setChannelFilter('')
                setTagFilter('')
                selection.clear()
                router.push(audience?.active ? '/contacts?view=audience' : '/contacts')
        }

        function clearFacetFilters() {
                setStageFilter('')
                setChannelFilter('')
                setTagFilter('')
        }

        function openContactDetails(id: string, trigger: HTMLElement) {
                detailTriggerRef.current = trigger
                detailOpenedLocallyRef.current = true
                const params = new URLSearchParams(window.location.search)
                params.set('contact', id)
                router.push(`/contacts?${params.toString()}`, { scroll: false })
        }

        function closeContactDetails() {
                if (detailOpenedLocallyRef.current) {
                        detailOpenedLocallyRef.current = false
                        router.back()
                        return
                }
                router.replace(detailReturnTo, { scroll: false })
        }

        async function move(id: string, stage: Stage) {
                setRows((prev) => prev.map((r) => (r.id === id ? { ...r, stage } : r)))
                await fetch(`/api/contacts/${id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ stage }),
                }).catch(() => {})
        }

        const exportButtonClass = "spatial-press inline-flex min-h-11 w-11 items-center justify-center gap-2 rounded-xl border border-[var(--border-default)] bg-white px-0 text-xs font-semibold text-[var(--text-secondary)] shadow-[var(--shadow-xs)] hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] sm:w-auto sm:px-4 sm:text-sm"
        const exportLink = audience ? (
                <button
                        ref={exportTriggerRef}
                        type="button"
                        onClick={() => { setExportWithFilters(hasFilters); setExportOpen(true) }}
                        title={t('exportDescription')}
                        aria-label={t('exportExcel')}
                        aria-haspopup="dialog"
                        className={exportButtonClass}
                >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">{t('exportExcel')}</span>
                </button>
        ) : (
                <a
                        href={exportHref('customers', true)}
                        download
                        title={t('exportDescription')}
                        aria-label={t('exportExcel')}
                        className={exportButtonClass}
                >
                        <Download className="h-4 w-4" aria-hidden="true" />
                        <span className="hidden sm:inline">{t('exportExcel')}</span>
                </a>
        )
        const numberLocale = locale === 'fa' ? 'fa-IR' : 'en-US'
        const exportChoices: { view: ExportView; label: string; hint: string; count: number | null }[] = audience ? [
                { view: 'customers', label: t('exportCustomers'), hint: t('exportCustomersHint'), count: audience.customerCount },
                { view: 'audience', label: t('exportAudience'), hint: t('exportAudienceHint'), count: audience.audienceCount },
                { view: 'all', label: t('exportAll'), hint: t('exportAllHint'), count: audience.customerCount + audience.audienceCount },
        ] : []

        return (
                <LiveArrivalProvider key={liveScope} ids={rows.map((row) => row.id)}>
                <LiveRefreshProbe
                        resource="contacts"
                        initialVersion={liveVersion}
                        enabled={liveEnabled}
                        deferLabel={locale === 'fa' ? 'مشتری تازه' : 'New customers'}
                />
                <div className="space-y-3">
                        <PageHeader
                                icon={Users}
                                title={t('title')}
                                subtitle={t('subtitle')}
                                actions={
                                        <>
                                                {/* At the limit the notice below carries the upgrade; no second button for it here. */}
                                                {/* CV-D2: list or funnel is a view of the same people, so one icon button beside the title. */}
                                                <button
                                                        type="button"
                                                        onClick={() => setView(view === 'list' ? 'pipeline' : 'list')}
                                                        aria-label={view === 'list' ? t('pipeline') : t('list')}
                                                        title={view === 'list' ? t('pipeline') : t('list')}
                                                        className="spatial-press hidden h-11 w-11 shrink-0 items-center justify-center rounded-btn border border-[var(--border-default)] bg-white text-[var(--text-secondary)] shadow-[var(--shadow-xs)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] md:inline-flex"
                                                >
                                                        {view === 'list' ? <Columns3 className="h-4 w-4" aria-hidden="true" /> : <LayoutList className="h-4 w-4" aria-hidden="true" />}
                                                </button>
                                                {!customerLimitReached && <ContactQuickAdd locale={locale} />}
                                                {exportLink}
                                                {/* Rule-based clean-ups only; the selection's own actions
                                                    (stage, export, delete) live in the SelectionBar. */}
                                                {/* Phones (artifact «مشتریان» · موبایل): export only beside the title;
                                                    the rule clean-ups stay a desktop tool, a held row selects. */}
                                                <span className="hidden md:contents">
                                                <BulkDeleteMenu
                                                        endpoint="/api/contacts/bulk"
                                                        undoKind="contact"
                                                        entityLabel={locale === 'fa' ? 'مشتری' : 'customers'}
                                                        compactOnMobile
                                                        options={[
                                                                { scope: 'no_conversations', label: locale === 'fa' ? 'حذف مشتریان بدون گفتگو' : 'Delete customers with no conversation', hint: locale === 'fa' ? 'هیچ گفتگوی فعالی با آن‌ها نمانده' : 'No live conversation left with them' },
                                                                { scope: 'anonymous', label: locale === 'fa' ? 'حذف مشتریان بی‌نام و بی‌شماره' : 'Delete customers with no name or phone', hint: locale === 'fa' ? 'نه نامی ثبت شده نه شماره‌ای' : 'Neither a name nor a phone number' },
                                                                { scope: 'inactive_180d', label: locale === 'fa' ? 'حذف مشتریان غیرفعال (۶ ماه)' : 'Delete customers inactive for 6 months', hint: locale === 'fa' ? 'بیش از ۱۸۰ روز هیچ پیامی نداشته‌اند' : 'No message in more than 180 days' },
                                                                { scope: 'all', label: locale === 'fa' ? 'حذف همهٔ مشتریان' : 'Delete all customers', hint: locale === 'fa' ? 'کل فهرست مشتریان' : 'The whole customer list' },
                                                        ]}
                                                        extraWarning={locale === 'fa'
                                                                ? 'گفتگوهای مشتریان حفظ می‌شوند؛ با بازگردانی، لینک گفتگوها هم به همان شکل برمی‌گردد'
                                                                : 'Conversations are preserved; restoring also brings their links back'}
                                                        onDeleted={() => selection.clear()}
                                                />
                                                </span>
                                        </>
                                }
                        />

                        {limitNotice}
                        {summary}

                        {/* CV-D2: customers and audience are two pages of one section:
                            the shared sticky tabs (SH-E2), each with its total. */}
                        {audience && (
                                <SectionTabs
                                        label={locale === 'fa' ? 'مشتریان یا مخاطبان' : 'Customers or audience'}
                                        active={audience.active ? 'audience' : 'customers'}
                                        items={[
                                                { key: 'customers', href: '/contacts', label: locale === 'fa' ? 'مشتریان' : 'Customers', count: audience.customerCount },
                                                { key: 'audience', href: '/contacts?view=audience', label: locale === 'fa' ? 'مخاطبان' : 'Audience', count: audience.audienceCount },
                                        ]}
                                />
                        )}

                        <div className="spatial-surface min-w-0 rounded-card md:overflow-hidden">
                        <div className="sticky-under-header z-20 rounded-t-card border-b border-[var(--border-subtle)] bg-white p-2.5 md:static md:z-auto md:rounded-none md:p-3">
                                <div className="ui-fbar">
                                        <div className="ui-fbar-compact flex items-center gap-2">
                                                <ContactSearchField
                                                        value={query}
                                                        loading={isSearching}
                                                        placeholder={t('search')}
                                                        ariaLabel={locale === 'fa' ? 'جست‌وجوی سراسری مشتریان' : 'Search all customers'}
                                                        clearLabel={t('clearFilters')}
                                                        onChange={setQuery}
                                                />
                                                <button
                                                        ref={filterTriggerRef}
                                                        type="button"
                                                        onClick={() => setFilterSheetOpen(true)}
                                                        aria-haspopup="dialog"
                                                        aria-expanded={filterSheetOpen}
                                                        className={cn(
                                                                'spatial-press relative inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-btn border bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                                                                activeFacetCount > 0
                                                                        ? 'border-black bg-black text-white'
                                                                        : 'border-[var(--border-default)] text-[var(--text-secondary)]',
                                                        )}
                                                        aria-label={t('filters')}
                                                >
                                                        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                                                        {activeFacetCount > 0 && (
                                                                <span className="absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-amber-400 px-1 text-[12px] font-bold tabular-nums text-black">
                                                                        {activeFacetCount.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')}
                                                                </span>
                                                        )}
                                                </button>
                                        </div>

                                        {activeFacetCount > 0 && (
                                                <div className="ui-fbar-compact flex flex-wrap gap-2 pt-2" aria-label={t('filters')}>
                                                        {stageFilter && (
                                                                <ActiveFilterChip label={stageLabel} onRemove={() => setStageFilter('')} />
                                                        )}
                                                        {channelFilter && (
                                                                <ActiveFilterChip label={channelLabel} onRemove={() => setChannelFilter('')} />
                                                        )}
                                                        {tagFilter && (
                                                                <ActiveFilterChip label={tagFilter} onRemove={() => setTagFilter('')} />
                                                        )}
                                                </div>
                                        )}

                                        <div className="ui-fbar-full flex-wrap items-center gap-2">
                                                <ContactSearchField
                                                        value={query}
                                                        loading={isSearching}
                                                        placeholder={t('search')}
                                                        ariaLabel={locale === 'fa' ? 'جست‌وجوی سراسری مشتریان' : 'Search all customers'}
                                                        clearLabel={t('clearFilters')}
                                                        onChange={setQuery}
                                                        className="min-w-[12rem] flex-1"
                                                />
                                                <MaterialSelect value={stageFilter} onValueChange={(value) => setStageFilter(value as Stage | '')} ariaLabel={locale === 'fa' ? 'فیلتر مرحله مشتری' : 'Filter customer stage'} className="min-w-40" options={[{ value: '', label: t('allStages') }, ...STAGES.map((stage) => ({ value: stage, label: t(STAGE_KEY[stage]) }))]} />
                                                <MaterialSelect value={channelFilter} onValueChange={(value) => setChannelFilter(value as ChannelType | '')} ariaLabel={locale === 'fa' ? 'فیلتر اتصال' : 'Filter channel'} className="min-w-40" options={[{ value: '', label: t('allChannels') }, ...FILTER_CHANNELS.map((channel) => ({ value: channel, label: CHANNEL_LABEL[channel][locale === 'fa' ? 0 : 1] }))]} />
                                                <MaterialSelect value={tagFilter} onValueChange={setTagFilter} ariaLabel={locale === 'fa' ? 'فیلتر تگ' : 'Filter tag'} className="min-w-40" options={[{ value: '', label: t('allTags') }, ...availableTags.map((tag) => ({ value: tag, label: tag }))]} />
                                                {hasFilters && (
                                                        <button type="button" onClick={clearFilters} className="inline-flex h-11 w-11 items-center justify-center rounded-control border border-[var(--border-default)] bg-white text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]" aria-label={t('clearFilters')}><X className="h-4 w-4" /></button>
                                                )}
                                        </div>
                                </div>
                        </div>

                                {/* Phones: the stage as one segmented row, like the artifact; «از دست‌رفته» stays in the filter sheet. */}
                                <div className="px-2.5 pt-2.5 md:hidden">
                                        <div className="ui-seg grid-cols-4" role="tablist" aria-label={locale === 'fa' ? 'مرحله مشتری' : 'Customer stage'}>
                                                {(['', 'lead', 'qualified', 'customer'] as const).map((key) => {
                                                        const on = stageFilter === key
                                                        return (
                                                                <button
                                                                        key={key || 'all'}
                                                                        type="button"
                                                                        role="tab"
                                                                        aria-selected={on}
                                                                        onClick={() => setStageFilter(key)}
                                                                        className="ui-seg-tab text-[13px]"
                                                                >
                                                                        {locale === 'fa' ? { '': 'همه', lead: 'احتمالی', qualified: 'جدی', customer: 'مشتری' }[key] : { '': 'All', lead: 'Lead', qualified: 'Qualified', customer: 'Customer' }[key]}
                                                                </button>
                                                        )
                                                })}
                                        </div>
                                </div>
                                <div className="flex min-h-11 items-center justify-between gap-2 px-4 pt-2 text-[13px] md:hidden">
                                        <span aria-live="polite">
                                                <b className="tabular-nums text-[var(--text-primary)]">{visibleResultCount.toLocaleString(numberLocale)}</b>
                                                <span className="text-[var(--text-muted)]">{hasFilters
                                                        ? (locale === 'fa' ? ` از ${(audience?.active ? audience.audienceCount : audience?.customerCount ?? visibleResultCount).toLocaleString(numberLocale)} ${audience?.active ? 'مخاطب' : 'مشتری'}` : ` of ${audience?.active ? audience.audienceCount : audience?.customerCount ?? visibleResultCount}`)
                                                        : (locale === 'fa' ? (audience?.active ? ' مخاطب' : ' مشتری') : ' people')}</span>
                                        </span>
                                        {hasFilters
                                                ? <button type="button" onClick={clearFilters} className="font-semibold text-[var(--text-primary)] underline decoration-[var(--border-default)] underline-offset-4">{t('clearFilters')}</button>
                                                : <LiveArrivalStatus resource="contacts" locale={locale} />}
                                </div>
                                <div className="hidden min-h-11 flex-wrap items-center justify-between gap-2 px-3 py-1.5 text-xs text-[var(--text-muted)] md:flex md:min-h-9 md:border-b md:border-[var(--border-subtle)] md:px-5">
                                        <span className="inline-flex items-center gap-3">
                                                {view === 'list' && filtered.length > 0 && (
                                                        <span className="hidden md:inline-flex">
                                                                <SelectAllCheckbox selection={selection} label={locale === 'fa' ? 'انتخاب همهٔ مشتریان این صفحه' : 'Select every customer on this page'} />
                                                        </span>
                                                )}
                                                <span className="inline-flex items-center gap-1.5" aria-live="polite"><Filter className="h-3.5 w-3.5" />{locale === 'fa' ? `${visibleResultCount.toLocaleString('fa-IR')} نتیجه` : `${visibleResultCount} results`}</span>
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2">
                                                <LiveArrivalStatus resource="contacts" locale={locale} />
                                        </div>
                                </div>

                                {filtered.length === 0 ? (
                                        <div className="border-t border-[var(--border-subtle)] p-3 md:border-t-0 md:p-4">
                                                <LiveEmptyState
                                                icon={Users}
                                                preview={rows.length === 0 && !serverQuery ? 'people' : 'none'}
                                                title={t('empty')}
                                                description={rows.length === 0 && !serverQuery
                                                ? (locale === 'fa' ? 'از اولین پیام هر مشتری، پرونده‌اش خودکار این‌جا ساخته می‌شود.' : 'Each customer’s record builds itself here from their first message.')
                                                : (locale === 'fa' ? 'فیلترها یا جستجو را تغییر دهید.' : 'Change the filters or search.')}
                                                />
                                        </div>
                                ) : view === 'list' ? (
                                        <ListView rows={filtered} locale={locale} onMove={move} selection={selection} onOpenContact={openContactDetails} />
                                ) : null}
                        </div>

                        {audience && (
                                <MobileBottomSheet
                                        mobileOnly={false}
                                        open={exportOpen}
                                        title={t('exportTitle')}
                                        description={t('exportChooseDescription')}
                                        closeLabel={t('detail.close')}
                                        triggerRef={exportTriggerRef}
                                        onClose={() => setExportOpen(false)}
                                >
                                        <div className="space-y-3">
                                                {exportChoices.map((choice) => (
                                                        <a
                                                                key={choice.view}
                                                                href={exportHref(choice.view, exportWithFilters)}
                                                                download
                                                                onClick={() => setExportOpen(false)}
                                                                className="spatial-press flex min-h-14 items-center gap-3 rounded-xl border border-[var(--border-default)] bg-white px-4 py-3 text-start hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                        >
                                                                <Download className="h-4 w-4 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                                                                <span className="min-w-0 flex-1">
                                                                        <span className="block text-sm font-semibold text-[var(--text-primary)]">{choice.label}</span>
                                                                        <span className="block text-xs text-[var(--text-muted)]">{choice.hint}</span>
                                                                </span>
                                                                {choice.count != null && !(hasFilters && exportWithFilters) && (
                                                                        <span className="shrink-0 tabular-nums text-xs font-semibold text-[var(--text-secondary)]">{choice.count.toLocaleString(numberLocale)}</span>
                                                                )}
                                                        </a>
                                                ))}
                                                {hasFilters && (
                                                        <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl px-1 text-sm text-[var(--text-secondary)]">
                                                                <input
                                                                        type="checkbox"
                                                                        checked={exportWithFilters}
                                                                        onChange={(event) => setExportWithFilters(event.target.checked)}
                                                                        className="h-5 w-5 accent-black"
                                                                />
                                                                {t('exportApplyFilters')}
                                                        </label>
                                                )}
                                        </div>
                                </MobileBottomSheet>
                        )}
                        <MobileBottomSheet
                                mobileOnly={false}
                                open={filterSheetOpen}
                                title={t('filters')}
                                description={t('filtersDescription')}
                                closeLabel={t('detail.close')}
                                triggerRef={filterTriggerRef}
                                onClose={() => setFilterSheetOpen(false)}
                                footer={
                                        <div className="grid grid-cols-[auto_1fr] gap-2">
                                                <button
                                                        type="button"
                                                        onClick={clearFacetFilters}
                                                        disabled={activeFacetCount === 0}
                                                        className="inline-flex min-h-12 items-center justify-center rounded-btn border border-[var(--border-default)] px-4 text-xs font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-40"
                                                >
                                                        {t('clearFilters')}
                                                </button>
                                                <button
                                                        type="button"
                                                        onClick={() => setFilterSheetOpen(false)}
                                                        className="inline-flex min-h-11 items-center justify-center rounded-btn bg-black px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
                                                >
                                                        {t('showResults')} ({filtered.length.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')})
                                                </button>
                                        </div>
                                }
                        >
                                <div className="space-y-4">
                                        <FilterField label={locale === 'fa' ? 'مرحله مشتری' : 'Customer stage'}>
                                                <MaterialSelect value={stageFilter} onValueChange={(value) => setStageFilter(value as Stage | '')} ariaLabel={locale === 'fa' ? 'فیلتر مرحله مشتری' : 'Filter customer stage'} options={[{ value: '', label: t('allStages') }, ...STAGES.map((stage) => ({ value: stage, label: t(STAGE_KEY[stage]) }))]} />
                                        </FilterField>
                                        <FilterField label={locale === 'fa' ? 'اتصال' : 'Channel'}>
                                                <MaterialSelect value={channelFilter} onValueChange={(value) => setChannelFilter(value as ChannelType | '')} ariaLabel={locale === 'fa' ? 'فیلتر اتصال' : 'Filter channel'} options={[{ value: '', label: t('allChannels') }, ...FILTER_CHANNELS.map((channel) => ({ value: channel, label: CHANNEL_LABEL[channel][locale === 'fa' ? 0 : 1] }))]} />
                                        </FilterField>
                                        <FilterField label={locale === 'fa' ? 'برچسب مشتری' : 'Customer tag'}>
                                                <MaterialSelect value={tagFilter} onValueChange={setTagFilter} ariaLabel={locale === 'fa' ? 'فیلتر تگ' : 'Filter tag'} options={[{ value: '', label: t('allTags') }, ...availableTags.map((tag) => ({ value: tag, label: tag }))]} />
                                        </FilterField>
                                </div>
                        </MobileBottomSheet>

                        {/* The pipeline board is its own wide surface, under the shared toolbar card. */}
                        {filtered.length > 0 && view === 'pipeline' && <PipelineView rows={filtered} onMove={move} />}

                        {footer && view === 'list' ? footer : null}

                        <SelectionBar selection={selection} actions={bulkActions} fa={fa} noun={fa ? 'مشتری' : 'selected'} />
                        <ActionSheet
                                open={bulkStageOpen}
                                onClose={() => setBulkStageOpen(false)}
                                title={fa ? `مرحلهٔ ${nfBulk.format(selection.size)} مشتری` : `Stage for ${selection.size} customers`}
                                cancelLabel={fa ? 'لغو' : 'Cancel'}
                                actions={STAGES.map((stage) => ({
                                        key: stage,
                                        label: t(STAGE_KEY[stage]),
                                        onSelect: () => void bulkStage(stage),
                                }))}
                        />
                        <ConfirmDialog
                                open={bulkDeleteOpen}
                                title={fa ? `حذف ${nfBulk.format(selection.size)} مشتری؟` : `Delete ${selection.size} customers?`}
                                description={fa ? 'گفتگوهای مشتریان حفظ می‌شوند؛ با بازگردانی، لینک گفتگوها هم به همان شکل برمی‌گردد.' : 'Conversations are preserved; restoring also brings their links back.'}
                                undoNote={fa ? 'تا چند ثانیه بعد از حذف، «بازگردانی» همه را برمی‌گرداند.' : 'For a few seconds after deleting, Undo brings them all back.'}
                                confirmLabel={bulkBusy === 'delete' ? (fa ? 'در حال حذف…' : 'Deleting…') : fa ? `حذف ${nfBulk.format(selection.size)} مشتری` : `Delete ${selection.size}`}
                                cancelLabel={fa ? 'انصراف' : 'Cancel'}
                                busy={bulkBusy === 'delete'}
                                onConfirm={() => void bulkDelete()}
                                onClose={() => {
                                        if (bulkBusy !== 'delete') setBulkDeleteOpen(false)
                                }}
                        />
                        <ContactDetailSheet
                                contactId={detailContactId ?? null}
                                preview={selectedPreview}
                                locale={locale}
                                returnTo={detailReturnTo}
                                triggerRef={detailTriggerRef}
                                onClose={closeContactDetails}
                        />

                </div>
                </LiveArrivalProvider>
        )
}

function ContactSearchField({
        value,
        loading,
        placeholder,
        ariaLabel,
        clearLabel,
        onChange,
        className,
}: {
        value: string
        loading: boolean
        placeholder: string
        ariaLabel: string
        clearLabel: string
        onChange: (value: string) => void
        className?: string
}) {
        return (
                <div className={cn('relative min-w-0 flex-1', className)}>
                        <SearchFieldIcon loading={loading} />
                        <input
                                name="q"
                                type="search"
                                inputMode="search"
                                value={value}
                                onChange={(event) => onChange(event.target.value)}
                                maxLength={120}
                                placeholder={placeholder}
                                aria-label={ariaLabel}
                                className="input min-h-11 w-full ps-9 pe-11 text-base sm:text-sm"
                        />
                        {value && (
                                <button
                                        type="button"
                                        onClick={() => onChange('')}
                                        className="absolute end-0 top-1/2 inline-flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-btn text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                                        aria-label={clearLabel}
                                >
                                        <X className="h-4 w-4" aria-hidden="true" />
                                </button>
                        )}
                </div>
        )
}

function ActiveFilterChip({ label, onRemove }: { label: string; onRemove: () => void }) {
        return (
                <button
                        type="button"
                        onClick={onRemove}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-black/10 bg-white px-3 text-xs font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                >
                        <span className="max-w-36 truncate">{label}</span>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
        )
}

function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
        return (
                <div>
                        <span className="mb-1.5 block text-xs font-semibold text-[var(--text-secondary)]">{label}</span>
                        {children}
                </div>
        )
}


function StageSelect({
        value,
        onChange,
}: {
        value: string
        onChange: (s: Stage) => void
}) {
        const t = useTranslations('contacts')
        return (
                <MaterialSelect
                        value={STAGES.includes(value as Stage) ? value : 'lead'}
                        onValueChange={(next) => onChange(next as Stage)}
                        ariaLabel={t('stage')}
                        buttonClassName="min-h-11 rounded-xl px-2 text-xs"
                        options={STAGES.map((stage) => ({ value: stage, label: t(STAGE_KEY[stage]) }))}
                />
        )
}

function ListView({
        rows,
        locale,
        onMove,
        selection,
        onOpenContact,
}: {
        rows: ContactRow[]
        locale: 'fa' | 'en'
        onMove: (id: string, s: Stage) => void
        selection: Selection
        onOpenContact: (id: string, trigger: HTMLElement) => void
}) {
        const t = useTranslations('contacts')
        const nf = new Intl.NumberFormat(locale === 'fa' ? 'fa-IR' : 'en-US')
        const maxConversations = Math.max(1, ...rows.map((row) => row.conversationCount))
        return (
                <div>
                        <div className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-b-card border-t border-[var(--border-subtle)] md:hidden">
                                {rows.map((c) => {
                                        const name = rowDisplayName(c, t('anonymous'))
                                        const normalizedStage = STAGES.includes(c.stage as Stage) ? c.stage as Stage : 'lead'
                                        const [firstChannel, ...otherChannels] = c.channels
                                        return (
                                                <LiveArrivalItem key={`mobile-${c.id}`} itemId={c.id}>
                                                        <SelectableRow selection={selection} id={c.id} className="ui-select-card">
                                                        <SelectCheckbox selection={selection} id={c.id} label={`${t('selectCustomer')}: ${name}`} className="absolute start-2 top-2 z-10 shadow-[0_0_0_2px_#fff]" />
                                                        <SwipeRow
                                                                hint
                                                                actions={c.phone ? [{
                                                                        key: 'call',
                                                                        label: locale === 'fa' ? 'تماس' : 'Call',
                                                                        icon: Phone,
                                                                        tone: 'ok',
                                                                        onAction: () => { window.location.href = `tel:${c.phone}` },
                                                                }] : []}
                                                        >
                                                                <button
                                                                        type="button"
                                                                        onClick={(event) => onOpenContact(c.id, event.currentTarget)}
                                                                        aria-haspopup="dialog"
                                                                        aria-label={`${t('openDetails')}: ${name}`}
                                                                        className="spatial-press spatial-press--surface flex w-full min-w-0 items-center gap-3 bg-white px-3.5 py-3 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                                                                >
                                                                        {/* Artifact «مشتریان» · موبایل: the channel rides on the picture,
                                                                            «channel · when» underneath, the stage at the end. */}
                                                                        <span className="relative shrink-0">
                                                                                <ContactAvatar
                                                                                        src={c.avatarUrl}
                                                                                        fallbackSrc={c.avatarFallbackUrl}
                                                                                        alt=""
                                                                                        size="md"
                                                                                />
                                                                                {firstChannel && <ChannelAvatarMark type={firstChannel} />}
                                                                        </span>
                                                                        <span className="min-w-0 flex-1">
                                                                                <span dir="auto" className="ui-name block min-w-0 truncate text-[15px] font-bold leading-6 text-[var(--text-primary)]">{name}</span>
                                                                                <span className="mt-0.5 flex min-w-0 items-center gap-1 text-[12.5px] text-[var(--text-muted)]">
                                                                                        <span className="min-w-0 truncate">
                                                                                                {firstChannel ? CHANNEL_LABEL[firstChannel]?.[locale === 'fa' ? 0 : 1] ?? '' : c.phone && name !== c.phone ? <bdi dir="ltr">{displayPhone(c.phone)}</bdi> : ''}
                                                                                                {(firstChannel || (c.phone && name !== c.phone)) ? ' · ' : ''}
                                                                                                <span title={formatDateTime(c.lastActivity, locale)}>{relativeTime(c.lastActivity, locale)}</span>
                                                                                        </span>
                                                                                        {otherChannels.length > 0 && (
                                                                                                <span className="shrink-0 font-semibold tabular-nums">+{nf.format(otherChannels.length)}</span>
                                                                                        )}
                                                                                </span>
                                                                        </span>
                                                                        <span className="flex shrink-0 flex-col items-end gap-1">
                                                                                {c.conversationCount > 0 && (
                                                                                        <span className="text-[12px] tabular-nums text-[var(--text-muted)]">{locale === 'fa' ? `${nf.format(c.conversationCount)} گفتگو` : `${c.conversationCount} chats`}</span>
                                                                                )}
                                                                                <ContactStageBadge stage={c.stage} label={locale === 'fa' ? STAGE_SHORT_FA[normalizedStage] : t(STAGE_KEY[normalizedStage])} className="min-h-5 px-2 py-0 text-[11.5px]" />
                                                                        </span>
                                                                </button>
                                                        </SwipeRow>
                                                        </SelectableRow>
                                                </LiveArrivalItem>
                                        )
                                })}
                        </div>

                        {/* Desktop rows sit inside the shared toolbar card; select-all lives in its count strip. */}
                        <div className="hidden divide-y divide-[var(--border-subtle)] md:block">
                                {rows.map((c) => {
                                        const name = rowDisplayName(c, t('anonymous'))
                                        return (
                                                <LiveArrivalItem key={`desktop-${c.id}`} itemId={c.id} className="transition-colors hover:bg-[var(--bg-hover)]">
                                                        <SelectableRow selection={selection} id={c.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                                                        <SelectCheckbox selection={selection} id={c.id} label={`${t('selectCustomer')}: ${name}`} />
                                                        <Link
                                                                href={`/contacts/${c.id}`}
                                                                className="flex min-w-0 flex-1 items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                                aria-label={name}
                                                        >
                                                                <ContactAvatar
                                                                        src={c.avatarUrl}
                                                                        fallbackSrc={c.avatarFallbackUrl}
                                                                        alt={name}
                                                                />
                                                                <div className="min-w-0 flex-1">
                                                                        <div className="flex flex-wrap items-center gap-2">
                                                                                <span className="truncate text-sm font-medium text-[var(--text-primary)]" title={name}>{name}</span>
                                                                                {c.channels.map((ch) => {
                                                                                        const handle = c.channelUsernames?.[ch]
                                                                                        return (
                                                                                                <span key={ch} className="inline-flex items-center gap-1">
                                                                                                        <ChannelBadge type={ch} />
                                                                                                        {handle && <span dir="ltr" className="text-[12px] text-[var(--text-muted)]">@{handle}</span>}
                                                                                                </span>
                                                                                        )
                                                                                })}
                                                                                <SourceTagBadges tags={c.tags} />
                                                                        </div>
                                                                        <p className="truncate text-xs tabular-nums text-[var(--text-secondary)]" title={`${name} — ${nf.format(c.conversationCount)} ${t('conversations')}`}>
                                                                                {nf.format(c.conversationCount)} {t('conversations')} · {t('lastSeen')} <span className="tabular-nums" title={formatDateTime(c.lastActivity, locale)}>{smartTime(c.lastActivity, locale)}</span>
                                                                        </p>
                                                                        {c.marketingOptIn && <span className="mt-1 inline-flex rounded-full bg-emerald-500/10 px-2 py-0.5 text-[12px] text-emerald-600">{t('marketingConsent')}</span>}
                                                                </div>
                                                        </Link>
                                                        {/* «نوار تعداد گفتگو»: this customer's conversations against the busiest one on the page. */}
                                                        <span className="hidden w-36 shrink-0 items-center gap-2 lg:flex" title={`${nf.format(c.conversationCount)} ${t('conversations')}`}>
                                                                <i aria-hidden="true" className="relative block h-[5px] w-14 overflow-hidden rounded-full bg-[var(--bg-muted)]">
                                                                        <i className="absolute inset-y-0 start-0 block rounded-full bg-[var(--chart)]" style={{ width: `${Math.round((c.conversationCount / maxConversations) * 100)}%` }} />
                                                                </i>
                                                                <span className="text-[12px] tabular-nums text-[var(--text-secondary)]">{nf.format(c.conversationCount)} {t('conversations')}</span>
                                                        </span>
                                                        <div data-select-ignore onClick={(event) => event.stopPropagation()} className="shrink-0">
                                                                <StageSelect value={c.stage} onChange={(nextStage) => onMove(c.id, nextStage)} />
                                                        </div>
                                                        </SelectableRow>
                                                </LiveArrivalItem>
                                        )
                                })}
                        </div>
                </div>
        )
}

function PipelineView({
        rows,
        onMove,
}: {
        rows: ContactRow[]
        onMove: (id: string, s: Stage) => void
}) {
        const t = useTranslations('contacts')
        const locale = useLocale()
        const [dragId, setDragId] = useState<string | null>(null)
        const [overStage, setOverStage] = useState<Stage | null>(null)

        function stageOf(r: ContactRow): Stage {
                return STAGES.includes(r.stage as Stage) ? (r.stage as Stage) : 'lead'
        }

        function handleDrop(stage: Stage) {
                if (dragId) {
                        const cur = rows.find((r) => r.id === dragId)
                        if (cur && stageOf(cur) !== stage) onMove(dragId, stage)
                }
                setDragId(null)
                setOverStage(null)
        }

        return (
                <div className="-mx-1 flex snap-x snap-mandatory gap-3 overflow-x-auto px-1 pb-2 md:mx-0 md:grid md:grid-cols-2 md:gap-4 md:overflow-visible md:px-0 md:pb-0 xl:grid-cols-4">
                        {STAGES.map((stage) => {
                                const items = rows.filter((r) => stageOf(r) === stage)
                                const isOver = overStage === stage
                                return (
                                        <div
                                                key={stage}
                                                onDragOver={(e) => {
                                                        if (!dragId) return
                                                        e.preventDefault()
                                                        if (overStage !== stage) setOverStage(stage)
                                                }}
                                                onDragLeave={(e) => {
                                                        if (e.currentTarget.contains(e.relatedTarget as Node)) return
                                                        if (overStage === stage) setOverStage(null)
                                                }}
                                                onDrop={(e) => {
                                                        e.preventDefault()
                                                        handleDrop(stage)
                                                }}
                                                className={cn(
                                                        'flex w-[17rem] shrink-0 snap-start flex-col rounded-2xl border bg-[var(--bg-surface)] transition-colors md:w-auto',
                                                        isOver
                                                                ? 'border-[var(--border-strong)] bg-[var(--bg-hover)]'
                                                                : 'border-[var(--border-default)]',
                                                )}
                                        >
                                                <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
                                                        <span className="text-sm font-medium text-[var(--text-primary)]">
                                                                {t(STAGE_KEY[stage])}
                                                        </span>
                                                        <span className="text-xs tabular-nums text-[var(--text-muted)]">{items.length.toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')}</span>
                                                </div>
                                                <div className="flex flex-1 flex-col gap-2 p-3">
                                                        {items.length === 0 ? (
                                                                <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                                                                        {isOver ? t('dropHere') : t('noStage')}
                                                                </p>
                                                        ) : (
                                                                items.map((c) => (
                                                                        <LiveArrivalItem key={c.id} itemId={c.id}>
                                                                        <div
                                                                                draggable
                                                                                onDragStart={(e) => {
                                                                                        setDragId(c.id)
                                                                                        e.dataTransfer.effectAllowed = 'move'
                                                                                }}
                                                                                onDragEnd={() => {
                                                                                        setDragId(null)
                                                                                        setOverStage(null)
                                                                                }}
                                                                                className={cn(
                                                                                        'cursor-grab rounded-xl border border-[var(--border-subtle)] bg-white p-3 shadow-[var(--shadow-xs)] transition-opacity active:cursor-grabbing',
                                                                                        dragId === c.id && 'opacity-40',
                                                                                )}
                                                                        >
                                                                                <div className="flex items-center gap-1.5">
                                                                                        <GripVertical className="h-4 w-4 shrink-0 text-[var(--text-hint)]" aria-hidden="true" />
                                                                                        <Link
                                                                                                href={`/contacts/${c.id}`}
                                                                                                className="min-w-0 truncate text-[13px] font-bold text-[var(--text-primary)]"
                                                                                        >
                                                                                                {rowDisplayName(c, t('anonymous'))}
                                                                                        </Link>
                                                                                        {c.channels.map((ch) => <ChannelDot key={ch} type={ch} />)}
                                                                                        {/* Dragging needs a mouse; this is the same move for touch and keyboard.
                                                                                            With a mouse the ⋮ is not drawn (drag does it), but it opens out
                                                                                            when a keyboard user tabs onto it. */}
<StageMoveButton
                                                                                                label={`${t('stage')}: ${rowDisplayName(c, t('anonymous'))}`}
                                                                                                current={stageOf(c)}
                                                                                                options={STAGES.map((option) => ({ value: option, label: t(STAGE_KEY[option]) }))}
                                                                                                onMove={(next) => onMove(c.id, next)}
                                                                                                fa={locale === 'fa'}
                                                                                        />
                                                                                </div>
                                                                                <Link href={`/contacts/${c.id}`} tabIndex={-1} aria-hidden="true" className="mt-1 block">
                                                                                        <p className="line-clamp-2 min-h-5 text-[12px] leading-5 text-[var(--text-secondary)]">
                                                                                                {c.lastMessage || (locale === 'fa' ? 'هنوز پیامی نیست' : 'No messages yet')}
                                                                                        </p>
                                                                                </Link>
                                                                                <div className="mt-1.5 flex items-center justify-between gap-2 text-[12px] text-[var(--text-muted)]">
                                                                                        <span className="whitespace-nowrap tabular-nums">{smartTime(c.lastActivity, locale === 'fa' ? 'fa' : 'en')}</span>
                                                                                        {typeof c.buyerProbability === 'number' && (
                                                                                                <span
                                                                                                        title={c.buyerReason ? BUYER_REASON[c.buyerReason][locale === 'fa' ? 0 : 1] : undefined}
                                                                                                        className={cn('whitespace-nowrap font-medium tabular-nums', c.buyerProbability >= 75 ? 'text-emerald-700' : '')}
                                                                                                >
                                                                                                        {c.buyerLevel === 'customer'
                                                                                                                ? (locale === 'fa' ? 'مشتری ✓' : 'Customer ✓')
                                                                                                                : `${Math.round(c.buyerProbability).toLocaleString(locale === 'fa' ? 'fa-IR' : 'en-US')}${locale === 'fa' ? '٪' : '%'}`}
                                                                                                </span>
                                                                                        )}
                                                                                </div>
                                                                        </div>
                                                                        </LiveArrivalItem>
                                                                ))
                                                        )}
                                                </div>
                                        </div>
                                )
                        })}
                </div>
        )
}

/** The board card's ⋮: moves a contact to another stage without dragging
 *  (touch and keyboard). An action sheet on a phone, a menu on desktop. */
function StageMoveButton({
        label,
        current,
        options,
        onMove,
        fa,
}: {
        label: string
        current: Stage
        options: { value: Stage; label: string }[]
        onMove: (next: Stage) => void
        fa: boolean
}) {
        const [open, setOpen] = useState(false)
        const ref = useRef<HTMLButtonElement>(null)
        return (
                <>
                        <button
                                ref={ref}
                                type="button"
                                aria-haspopup="menu"
                                aria-expanded={open}
                                aria-label={label}
                                onClick={() => setOpen(true)}
                                className="ms-auto grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg text-[var(--text-muted)] hover:bg-black/[0.05] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] [@media(pointer:fine)]:w-0 [@media(pointer:fine)]:opacity-0 [@media(pointer:fine)]:focus-visible:w-8 [@media(pointer:fine)]:focus-visible:opacity-100"
                        >
                                <MoreVertical className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <ActionSheet
                                open={open}
                                onClose={() => setOpen(false)}
                                anchorRef={ref}
                                title={label}
                                cancelLabel={fa ? 'لغو' : 'Cancel'}
                                actions={options.map((option) => ({
                                        key: option.value,
                                        label: option.label,
                                        checked: option.value === current,
                                        onSelect: () => {
                                                if (option.value !== current) onMove(option.value)
                                        },
                                }))}
                        />
                </>
        )
}
