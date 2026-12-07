'use client'

import type { ReactNode } from 'react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { Check, ChevronDown } from '@/components/ui/icons'
import { EASE } from '@/lib/motion'
import { ActionSheet } from '@/components/ui/action-sheet'
import { DESKTOP_QUERY, useMediaQuery } from '@/lib/hooks/use-media-query'
import { cn } from '@/lib/utils'

export type MaterialSelectOption = {
        value: string
        label: string
        description?: string
        meta?: string | number
        /** A small mark before the label in the desktop menu (e.g. a channel glyph). */
        icon?: ReactNode
        disabled?: boolean
}

type MenuPosition = {
        left: number
        top?: number
        bottom?: number
        width: number
}

export function MaterialSelect({
        value,
        onValueChange,
        options,
        placeholder,
        ariaLabel,
        label,
        icon,
        name,
        disabled = false,
        className,
        buttonClassName,
        menuClassName,
        renderTrigger,
}: {
        value: string
        onValueChange: (value: string) => void
        options: readonly MaterialSelectOption[]
        placeholder?: string
        ariaLabel: string
        label?: string
        icon?: ReactNode
        name?: string
        disabled?: boolean
        className?: string
        buttonClassName?: string
        menuClassName?: string
        /** Replaces the trigger's own label, meta and chevron (shape it with `buttonClassName`). */
        renderTrigger?: (selected: MaterialSelectOption | undefined, open: boolean) => ReactNode
}) {
        const id = useId()
        const triggerRef = useRef<HTMLButtonElement>(null)
        const menuRef = useRef<HTMLDivElement>(null)
        const [open, setOpen] = useState(false)
        const [mounted, setMounted] = useState(false)
        const [position, setPosition] = useState<MenuPosition | null>(null)
        const selectedIndex = Math.max(0, options.findIndex((option) => option.value === value))
        const [highlighted, setHighlighted] = useState(selectedIndex)
        const selected = options.find((option) => option.value === value)
        const reduceMotion = useReducedMotion()
        // Phones get the iOS action sheet (check on the current choice, «لغو» underneath).
        const isDesktop = useMediaQuery(DESKTOP_QUERY)

        useEffect(() => setMounted(true), [])
        useEffect(() => setHighlighted(selectedIndex), [selectedIndex])

        const updatePosition = useCallback(() => {
                const trigger = triggerRef.current
                if (!trigger) return
                const rect = trigger.getBoundingClientRect()
                const width = Math.max(rect.width, 220)
                const left = Math.min(Math.max(8, rect.left), window.innerWidth - width - 8)
                const below = window.innerHeight - rect.bottom
                const placeAbove = below < 250 && rect.top > below
                setPosition(placeAbove
                        ? { left, bottom: window.innerHeight - rect.top + 8, width }
                        : { left, top: rect.bottom + 8, width })
        }, [])

        useEffect(() => {
                // Phones use the ActionSheet below, which handles its own dismissal.
                if (!open || !isDesktop) return
                updatePosition()
                function onPointerDown(event: PointerEvent) {
                        const target = event.target as Node
                        if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
                }
                function onResize() { setOpen(false) }
                function onScroll(event: Event) {
                        const target = event.target
                        // Ignore the listbox's own scroll. This listener runs in capture
                        // phase, so menu scrolling otherwise closes long option lists.
                        if (target instanceof Node && menuRef.current?.contains(target)) return
                        setOpen(false)
                }
                document.addEventListener('pointerdown', onPointerDown)
                window.addEventListener('resize', onResize, { passive: true })
                window.addEventListener('scroll', onScroll, { passive: true, capture: true })
                return () => {
                        document.removeEventListener('pointerdown', onPointerDown)
                        window.removeEventListener('resize', onResize)
                        window.removeEventListener('scroll', onScroll, true)
                }
        }, [open, isDesktop, updatePosition])

        function move(direction: 1 | -1) {
                let next = highlighted
                for (let attempt = 0; attempt < options.length; attempt += 1) {
                        next = (next + direction + options.length) % options.length
                        if (!options[next]?.disabled) break
                }
                setHighlighted(next)
        }

        function select(index: number) {
                const option = options[index]
                // A click on the menu while it plays its exit does nothing.
                if (!open || !option || option.disabled) return
                onValueChange(option.value)
                setOpen(false)
                requestAnimationFrame(() => triggerRef.current?.focus())
        }

        function onKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault()
                        if (!open) {
                                updatePosition()
                                setOpen(true)
                        } else move(event.key === 'ArrowDown' ? 1 : -1)
                        return
                }
                if ((event.key === 'Enter' || event.key === ' ') && open) {
                        event.preventDefault()
                        select(highlighted)
                        return
                }
                if (event.key === 'Escape' && open) {
                        event.preventDefault()
                        setOpen(false)
                }
        }

        return (
                <div className={cn('relative min-w-0', className)}>
                        {name && <input type="hidden" name={name} value={value} />}
                        <button
                                ref={triggerRef}
                                type="button"
                                disabled={disabled}
                                aria-label={ariaLabel}
                                role="combobox"
                                aria-haspopup="listbox"
                                aria-expanded={open}
                                aria-controls={`${id}-menu`}
                                aria-activedescendant={open ? `${id}-option-${highlighted}` : undefined}
                                onClick={() => {
                                        if (!open) updatePosition()
                                        setOpen((current) => !current)
                                }}
                                onKeyDown={onKeyDown}
                                className={cn(
                                        'spatial-press spatial-press--surface flex min-h-11 w-full min-w-0 items-center gap-2 rounded-btn border border-black/[0.08] bg-white px-3 text-start shadow-[var(--elev-1)] transition-[border-color,box-shadow,background-color] duration-press hover:border-black/[0.14] focus-visible:border-black/20 focus-visible:shadow-[var(--elev-1)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45',
                                        open && 'border-black/20 shadow-[var(--elev-1)]',
                                        buttonClassName,
                                )}
                        >
                                {renderTrigger ? renderTrigger(selected, open) : (
                                        <>
                                                {icon && <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-black/[0.045] text-[var(--text-secondary)]">{icon}</span>}
                                                <span className="min-w-0 flex-1">
                                                        {label && <span className="block text-[12px] font-medium leading-3 text-[var(--text-muted)]">{label}</span>}
                                                        <span className={cn('block truncate text-xs font-medium leading-5', selected ? 'text-black/75' : 'text-[var(--text-muted)]')}>{selected?.label ?? placeholder ?? ariaLabel}</span>
                                                </span>
                                                {selected?.meta !== undefined && <span className="shrink-0 rounded-full bg-black/[0.045] px-2 py-0.5 text-[12px] tabular-nums text-[var(--text-muted)]">{selected.meta}</span>}
                                                <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-press', open && 'rotate-180')} />
                                        </>
                                )}
                        </button>

                        {/* The menu grows out of the trigger: from its top edge when it opens
                            below, from its bottom edge when it flips above. 160ms in, 120ms out;
                            a transition, so a click mid-open turns it around from where it is. */}
                        <ActionSheet
                                open={open && !isDesktop}
                                onClose={() => setOpen(false)}
                                title={label ?? ariaLabel}
                                actions={options.map((option) => ({
                                        key: option.value,
                                        label: option.label,
                                        hint: option.description,
                                        checked: option.value === value,
                                        disabled: option.disabled,
                                        onSelect: () => {
                                                if (option.value !== value) onValueChange(option.value)
                                                triggerRef.current?.focus({ preventScroll: true })
                                        },
                                }))}
                        />
                        {mounted && position && createPortal(
                                <AnimatePresence>
                                {open && isDesktop && (
                                <motion.div
                                        key="menu"
                                        ref={menuRef}
                                        id={`${id}-menu`}
                                        role="listbox"
                                        aria-label={ariaLabel}
                                        initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: position.bottom !== undefined ? 4 : -4 }}
                                        animate={{ opacity: 1, scale: 1, y: 0, transition: { duration: reduceMotion ? 0 : 0.16, ease: EASE.enter } }}
                                        exit={reduceMotion ? { opacity: 0, transition: { duration: 0 } } : { opacity: 0, scale: 0.95, y: position.bottom !== undefined ? 4 : -4, transition: { duration: 0.12, ease: EASE.exit } }}
                                        className={cn('material-select-menu fixed z-[120] max-h-[min(22rem,60dvh)] overscroll-contain overflow-y-auto rounded-card border border-black/10 bg-white/95 p-1.5 shadow-[var(--elev-2)] backdrop-blur-xl', menuClassName)}
                                        style={{ ...position, transformOrigin: position.bottom !== undefined ? 'bottom center' : 'top center' }}
                                >
                                        {options.map((option, index) => {
                                                const active = index === highlighted
                                                const checked = option.value === value
                                                return (
                                                        <button
                                                                key={option.value || `empty-${index}`}
                                                                id={`${id}-option-${index}`}
                                                                type="button"
                                                                role="option"
                                                                aria-selected={checked}
                                                                disabled={option.disabled}
                                                                onPointerMove={() => setHighlighted(index)}
                                                                onClick={() => select(index)}
                                                                className={cn(
                                                                        'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2 text-start transition-colors duration-press disabled:opacity-40',
                                                                        // The row under the pointer / keyboard is a quiet tint; the chosen
                                                                        // value is marked by its ink label and check, not a black bar.
                                                                        active ? 'bg-black/[0.06] text-[var(--text-primary)]' : checked ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]',
                                                                )}
                                                        >
                                                                {option.icon && <span className="flex h-5 w-5 shrink-0 items-center justify-center text-[var(--text-primary)]" aria-hidden="true">{option.icon}</span>}
                                                                <span className="min-w-0 flex-1"><span className={cn('block truncate text-xs', checked ? 'font-bold' : 'font-medium')}>{option.label}</span>{option.description && <span className="mt-0.5 block line-clamp-2 text-[12px] leading-4 text-[var(--text-muted)]">{option.description}</span>}</span>
                                                                {option.meta !== undefined && <span className="shrink-0 rounded-full bg-black/[0.045] px-2 py-0.5 text-[12px] tabular-nums text-[var(--text-muted)]">{option.meta}</span>}
                                                                <span className={cn('flex h-5 w-5 shrink-0 items-center justify-center text-[var(--text-primary)]', !checked && 'opacity-0')}><Check className="h-4 w-4" strokeWidth={2.5} /></span>
                                                        </button>
                                                )
                                        })}
                                </motion.div>
                                )}
                                </AnimatePresence>,
                                document.body,
                        )}
                </div>
        )
}
