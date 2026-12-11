'use client'

import { type FormEvent, type ReactNode, useEffect, useRef, useState, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import type { ChannelType } from '@prisma/client'
import { ChevronDown, Filter, Layers, X } from '@/components/ui/icons'
import { ChannelGlyph } from '@/components/crm/channel-badge'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { MaterialSelect } from '@/components/ui/material-select'
import { useUrlSearchInput } from '@/lib/hooks/use-url-search-input'
import { FilterChips } from '@/components/ui/filter-chips'
import { cn } from '@/lib/utils'
import { SearchFieldIcon } from '@/components/ui/search-field-icon'

type StatusKey = 'OPEN' | 'RESOLVED' | 'HANDED_OFF'

interface StatusOption {
        key: StatusKey | 'ALL'
        label: string
        count: number
}

interface FilterOption {
        key: string
        label: string
        count: number
}

type NavigateInput = {
        status?: string
        channel?: string
        agent?: string
        sales?: string
        q?: string
}

export function ConversationFilters({
        statusOptions,
        channelOptions,
        activeStatus,
        activeChannel,
        activeAgent,
        activeSales,
        agentOptions = [],
        salesOptions = [],
        query,
        basePath = '/conversations',
        isFa,
        paneHead,
        paneActions,
}: {
        statusOptions: StatusOption[]
        channelOptions: FilterOption[]
        activeStatus: string | undefined
        activeChannel: string | undefined
        activeAgent?: string
        activeSales?: string
        agentOptions?: FilterOption[]
        salesOptions?: FilterOption[]
        query?: string
        basePath?: string
        isFa: boolean
        /** Desktop inbox pane: its title row. */
        paneHead?: React.ReactNode
        /** Desktop inbox pane: quiet icons at the end of the title row. */
        paneActions?: React.ReactNode
}) {
        const router = useRouter()
        const params = useSearchParams()
        const paramsString = params.toString()
        const [searchValue, setSearchValue, markSearchSent] = useUrlSearchInput(query ?? '')
        const [isSearching, startSearchTransition] = useTransition()
        const [filterSheetOpen, setFilterSheetOpen] = useState(false)
        const filterTriggerRef = useRef<HTMLButtonElement>(null)
        // Phones: the status stays in the tabs under the search; channel and
        // sales category live in the filter sheet (like the customers list).
        const activeFacetCount = [activeChannel, activeSales].filter(Boolean).length
        const sheetChannelOptions = channelOptions.filter((option) => option.key !== 'ALL')
        const sheetSalesOptions = salesOptions.filter((option) => option.key !== 'ALL')
        const hasSheetFilters = sheetChannelOptions.length > 0 || sheetSalesOptions.length > 0
        const numberLocale = isFa ? 'fa-IR' : 'en-US'
        // Desktop: the channel is a picker at the end of the search field (phones
        // keep it in the filter sheet). One connected channel has nothing to pick.
        const hasChannelPicker = sheetChannelOptions.length > 1 || Boolean(activeChannel)
        const channelPicker = hasChannelPicker ? (
                <ChannelPicker
                        isFa={isFa}
                        value={activeChannel ?? ''}
                        options={sheetChannelOptions}
                        total={statusOptions.find((option) => option.key === 'ALL')?.count}
                        numberLocale={numberLocale}
                        onChange={(channel) => navigate({ channel })}
                />
        ) : null
        const toSelectOption = (option: FilterOption) => ({
                value: option.key,
                label: option.label,
                meta: option.count > 0 ? option.count.toLocaleString(numberLocale) : undefined,
        })
        const hasActiveFilter = Boolean(
                activeStatus || activeChannel || activeAgent || activeSales || searchValue,
        )

        function navigate(next: NavigateInput) {
                const sp = new URLSearchParams(params.toString())
                const values = {
                        status: next.status !== undefined ? next.status : activeStatus,
                        channel: next.channel !== undefined ? next.channel : activeChannel,
                        agent: next.agent !== undefined ? next.agent : activeAgent,
                        sales: next.sales !== undefined ? next.sales : activeSales,
                        q: next.q !== undefined ? next.q : searchValue.trim(),
                }
                for (const [key, value] of Object.entries(values)) {
                        sp.delete(key)
                        if (value) sp.set(key, value)
                }
                sp.delete('page')
                const qs = sp.toString()
                router.push(qs ? `${basePath}?${qs}` : basePath, { scroll: false })
        }

        function clearAll() {
                setSearchValue('')
                router.push(basePath, { scroll: false })
        }

        function submitSearch(event: FormEvent<HTMLFormElement>) {
                event.preventDefault()
                navigate({ q: searchValue.trim() || undefined })
        }

        useEffect(() => {
                const nextQuery = searchValue.trim()
                if (nextQuery === (query ?? '')) return

                const timer = window.setTimeout(() => {
                        const sp = new URLSearchParams(paramsString)
                        sp.delete('q')
                        if (nextQuery) sp.set('q', nextQuery)
                        sp.delete('page')
                        const qs = sp.toString()
                        markSearchSent(nextQuery)
                        startSearchTransition(() => {
                                router.replace(qs ? `${basePath}?${qs}` : basePath, {
                                        scroll: false,
                                })
                        })
                }, 280)

                return () => window.clearTimeout(timer)
        }, [basePath, paramsString, query, router, searchValue, markSearchSent])

        const buyerCount = salesOptions.find((option) => option.key === 'BUYER')?.count
        const activeItems = [
                activeStatus
                        ? {
                                  key: 'status',
                                  label:
                                          statusOptions.find((option) => option.key === activeStatus)
                                                  ?.label ?? activeStatus,
                                  clear: () => navigate({ status: '' }),
                          }
                        : null,
                activeChannel
                        ? {
                                  key: 'channel',
                                  label:
                                          channelOptions.find((option) => option.key === activeChannel)
                                                  ?.label ?? activeChannel,
                                  clear: () => navigate({ channel: '' }),
                          }
                        : null,
                activeAgent
                        ? {
                                  key: 'agent',
                                  label:
                                          agentOptions.find((option) => option.key === activeAgent)
                                                  ?.label ?? activeAgent,
                                  clear: () => navigate({ agent: '' }),
                          }
                        : null,
                activeSales
                        ? {
                                  key: 'sales',
                                  label:
                                          salesOptions.find((option) => option.key === activeSales)
                                                  ?.label ?? activeSales,
                                  clear: () => navigate({ sales: '' }),
                          }
                        : null,
        ]
                // The status is a chip in the row under the search (CV-x4).
                .filter((item): item is NonNullable<typeof item> => Boolean(item) && item?.key !== 'status')

        const searchProps = {
                value: searchValue,
                loading: isSearching,
                placeholder: isFa
                        ? 'نام، شماره یا متن پیام…'
                        : 'Name, phone, or message text…',
                ariaLabel: isFa ? 'جست‌وجوی گفتگو' : 'Search conversations',
                clearLabel: isFa ? 'پاک‌کردن جست‌وجو' : 'Clear search',
                onChange: setSearchValue,
        }

        return (
                <div className="ui-fbar">
                        {paneHead !== undefined && (
                                <div className="cv-inbox-head">
                                        {paneHead}
                                        <span className="flex-1" />
                                        {paneActions}
                                </div>
                        )}
                        <div className="ui-fbar-compact">
                                <form onSubmit={submitSearch} className="search-row flex items-center gap-2">
                                        <ConversationSearchField {...searchProps} endSlot={channelPicker} endSlotDesktopOnly />
                                        {hasSheetFilters && (
                                                <button
                                                        ref={filterTriggerRef}
                                                        type="button"
                                                        onClick={() => setFilterSheetOpen(true)}
                                                        aria-haspopup="dialog"
                                                        aria-expanded={filterSheetOpen}
                                                        aria-label={isFa ? 'فیلترها' : 'Filters'}
                                                        className={cn(
                                                                'spatial-press relative inline-flex h-[2.875rem] w-[2.875rem] shrink-0 items-center justify-center rounded-control border shadow-[0_1px_2px_rgba(17,17,17,0.04)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] md:hidden',
                                                                activeFacetCount > 0
                                                                        ? 'border-black bg-black text-white'
                                                                        : 'border-[rgba(var(--ink-rgb),0.09)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]',
                                                        )}
                                                >
                                                        <Filter className="h-4 w-4" aria-hidden="true" />
                                                        {activeFacetCount > 0 && (
                                                                <span className="num-center absolute -end-1 -top-1 grid h-5 min-w-5 place-items-center rounded-full border-2 border-white bg-amber-400 px-1 text-[12px] font-bold tabular-nums text-black">
                                                                        {activeFacetCount.toLocaleString(numberLocale)}
                                                                </span>
                                                        )}
                                                </button>
                                        )}
                                </form>

                                {activeItems.length > 0 && (
                                <div
                                        className={cn(
                                                'flex flex-wrap gap-2 pt-2',
                                                // On desktop the channel already shows in the search's picker.
                                                hasChannelPicker && activeItems.every((item) => item.key === 'channel') && 'md:hidden',
                                        )}
                                >
                                        {activeItems.map((item) => (
                                                        <ActiveFilterChip
                                                                key={item.key}
                                                                label={item.label}
                                                                onRemove={item.clear}
                                                                className={hasChannelPicker && item.key === 'channel' ? 'md:hidden' : undefined}
                                                        />
                                        ))}
                                </div>
                                )}
                        </div>

                        <form
                                action={basePath}
                                method="get"
                                className="ui-fbar-full flex-wrap items-center gap-2"
                                onSubmit={submitSearch}
                        >
                                {activeStatus && (
                                        <input type="hidden" name="status" value={activeStatus} />
                                )}
                                {activeChannel && (
                                        <input type="hidden" name="channel" value={activeChannel} />
                                )}
                                {activeAgent && (
                                        <input type="hidden" name="agent" value={activeAgent} />
                                )}
                                {activeSales && (
                                        <input type="hidden" name="sales" value={activeSales} />
                                )}

                                <ConversationSearchField
                                        {...searchProps}
                                        endSlot={channelPicker}
                                        className="min-w-[12rem] flex-1"
                                />

                                {hasActiveFilter && (
                                        <button
                                                type="button"
                                                onClick={clearAll}
                                                aria-label={isFa ? 'پاک‌کردن فیلترها' : 'Clear filters'}
                                                className="spatial-press inline-flex h-11 w-11 items-center justify-center rounded-control border border-black/[0.08] bg-white text-[var(--text-muted)] hover:text-black focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                        >
                                                <X className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                )}
                        </form>

                        {/* CV-x4 / SH-H2: the statuses people switch between all day are
                            chips under the search, on phones too. */}
                        <FilterChips
                                className="mt-2"
                                label={isFa ? 'وضعیت گفتگو' : 'Conversation status'}
                                active={activeSales === 'BUYER' ? 'BUYER' : activeStatus || 'ALL'}
                                onSelect={(key) => key === 'BUYER'
                                        ? navigate({ status: '', sales: activeSales === 'BUYER' ? '' : 'BUYER' })
                                        : navigate({ status: key === 'ALL' ? '' : key, sales: activeSales === 'BUYER' ? '' : activeSales ?? '' })}
                                items={[
                                        ...statusOptions.map((option) => ({
                                                key: option.key,
                                                label: option.key === 'HANDED_OFF' ? (isFa ? 'منتظر شما' : 'Waiting for you') : option.label,
                                                count: option.count,
                                                alert: option.key === 'HANDED_OFF',
                                        })),
                                        ...(buyerCount !== undefined ? [{ key: 'BUYER', label: isFa ? 'خریدار' : 'Buyers', count: buyerCount }] : []),
                                ]}
                        />

                        {hasSheetFilters && (
                                <MobileBottomSheet
                                        open={filterSheetOpen}
                                        title={isFa ? 'فیلترها' : 'Filters'}
                                        description={isFa ? 'گفتگوها را بر اساس اتصال یا دستهٔ فروش محدود کنید.' : 'Narrow conversations by channel or sales category.'}
                                        closeLabel={isFa ? 'بستن' : 'Close'}
                                        triggerRef={filterTriggerRef}
                                        onClose={() => setFilterSheetOpen(false)}
                                        footer={
                                                <div className="grid grid-cols-[auto_1fr] gap-2">
                                                        <button
                                                                type="button"
                                                                onClick={() => navigate({ channel: '', sales: '' })}
                                                                disabled={activeFacetCount === 0}
                                                                className="inline-flex min-h-12 items-center justify-center rounded-btn border border-[var(--border-default)] px-4 text-xs font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-40"
                                                        >
                                                                {isFa ? 'پاک‌کردن فیلترها' : 'Clear filters'}
                                                        </button>
                                                        <button
                                                                type="button"
                                                                onClick={() => setFilterSheetOpen(false)}
                                                                className="inline-flex min-h-11 items-center justify-center rounded-btn bg-black px-4 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
                                                        >
                                                                {isFa ? 'نمایش نتایج' : 'Show results'}
                                                        </button>
                                                </div>
                                        }
                                >
                                        <div className="space-y-4">
                                                {sheetChannelOptions.length > 0 && (
                                                        <FilterField label={isFa ? 'اتصال' : 'Channel'}>
                                                                <MaterialSelect
                                                                        value={activeChannel ?? ''}
                                                                        onValueChange={(value) => navigate({ channel: value })}
                                                                        ariaLabel={isFa ? 'فیلتر اتصال' : 'Filter channel'}
                                                                        options={[{ value: '', label: isFa ? 'همهٔ اتصال‌ها' : 'All channels' }, ...sheetChannelOptions.map(toSelectOption)]}
                                                                />
                                                        </FilterField>
                                                )}
                                                {sheetSalesOptions.length > 0 && (
                                                        <FilterField label={isFa ? 'دستهٔ فروش' : 'Sales category'}>
                                                                <MaterialSelect
                                                                        value={activeSales ?? ''}
                                                                        onValueChange={(value) => navigate({ sales: value })}
                                                                        ariaLabel={isFa ? 'فیلتر دستهٔ فروش' : 'Filter sales category'}
                                                                        options={[{ value: '', label: isFa ? 'همهٔ دسته‌های فروش' : 'All sales categories' }, ...sheetSalesOptions.map(toSelectOption)]}
                                                                />
                                                        </FilterField>
                                                )}
                                        </div>
                                </MobileBottomSheet>
                        )}
                </div>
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

function ConversationSearchField({
        value,
        loading,
        placeholder,
        ariaLabel,
        clearLabel,
        onChange,
        className,
        endSlot,
        endSlotDesktopOnly = false,
}: {
        value: string
        loading: boolean
        placeholder: string
        ariaLabel: string
        clearLabel: string
        onChange: (value: string) => void
        className?: string
        /** A control inside the field's end (the channel picker), after the clear button. */
        endSlot?: ReactNode
        /** Show `endSlot` from `md` up only (phones keep it in the filter sheet). */
        endSlotDesktopOnly?: boolean
}) {
        // The input's end padding leaves room for the clear button and the slot (≤ 9rem).
        const endPadding = !endSlot
                ? 'pe-11'
                : endSlotDesktopOnly
                        ? value ? 'pe-11 md:pe-[12.5rem]' : 'pe-11 md:pe-[9.75rem]'
                        : value ? 'pe-[12.5rem]' : 'pe-[9.75rem]'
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
                                className={cn('input search-field min-h-11 w-full ps-9 text-base sm:text-sm', endPadding)}
                        />
                        <div className="pointer-events-none absolute inset-y-0 end-1 flex items-center">
                                {value && (
                                        <button
                                                type="button"
                                                onClick={() => onChange('')}
                                                className="pointer-events-auto inline-flex h-11 w-10 items-center justify-center rounded-btn text-[var(--text-muted)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                                                aria-label={clearLabel}
                                        >
                                                <X className="h-4 w-4" aria-hidden="true" />
                                        </button>
                                )}
                                {endSlot && (
                                        <div className={cn('pointer-events-auto items-center', endSlotDesktopOnly ? 'hidden md:flex' : 'flex')}>
                                                {endSlot}
                                        </div>
                                )}
                        </div>
                </div>
        )
}

function ChannelPicker({
        isFa,
        value,
        options,
        total,
        numberLocale,
        onChange,
}: {
        isFa: boolean
        value: string
        options: FilterOption[]
        total?: number
        numberLocale: string
        onChange: (channel: string) => void
}) {
        const allLabel = isFa ? 'همهٔ کانال‌ها' : 'All channels'
        const countOf = (count?: number) => (count && count > 0 ? count.toLocaleString(numberLocale) : undefined)
        return (
                <MaterialSelect
                        value={value}
                        onValueChange={onChange}
                        ariaLabel={isFa ? 'فیلتر کانال' : 'Filter by channel'}
                        className="shrink-0"
                        buttonClassName={cn(
                                'h-[1.875rem] min-h-0 w-auto max-w-[9rem] gap-1.5 rounded-full border-0 px-2.5 text-[12px] font-medium shadow-[0_0_0_1px_rgba(17,17,17,0.08),0_1px_2px_rgba(17,17,17,0.05)] hover:border-0 focus-visible:shadow-[0_0_0_2px_var(--focus-ring)]',
                                value ? 'bg-black text-white' : 'bg-white text-[var(--text-primary)]',
                        )}
                        options={[
                                { value: '', label: allLabel, meta: countOf(total), icon: <Layers className="h-4 w-4" /> },
                                ...options.map((option) => ({
                                        value: option.key,
                                        label: option.label,
                                        meta: countOf(option.count),
                                        icon: <ChannelGlyph type={option.key as ChannelType} />,
                                })),
                        ]}
                        renderTrigger={(selected, open) => (
                                <>
                                        {value
                                                ? <ChannelGlyph type={value as ChannelType} className="text-white" />
                                                : <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                                        <span className="min-w-0 truncate">{selected?.label ?? allLabel}</span>
                                        <ChevronDown className={cn('h-3 w-3 shrink-0 opacity-60 transition-transform duration-press', open && 'rotate-180')} aria-hidden="true" />
                                </>
                        )}
                />
        )
}

function ActiveFilterChip({
        label,
        onRemove,
        className,
}: {
        label: string
        onRemove: () => void
        className?: string
}) {
        return (
                <button
                        type="button"
                        onClick={onRemove}
                        className={cn('inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-black/10 bg-white px-3 text-xs font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]', className)}
                >
                        <span className="max-w-36 truncate">{label}</span>
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
        )
}
