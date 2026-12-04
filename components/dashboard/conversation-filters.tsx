'use client'

import { type FormEvent, useEffect, useTransition } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { X } from '@/components/ui/icons'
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
                                <form onSubmit={submitSearch} className="flex items-center gap-2">
                                        <ConversationSearchField {...searchProps} />
                                </form>

                                {activeItems.length > 0 && (
                                <div className="flex flex-wrap gap-2 pt-2">
                                        {activeItems.map((item) => (
                                                        <ActiveFilterChip
                                                                key={item.key}
                                                                label={item.label}
                                                                onRemove={item.clear}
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

function ActiveFilterChip({
        label,
        onRemove,
}: {
        label: string
        onRemove: () => void
}) {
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
