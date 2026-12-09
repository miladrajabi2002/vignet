'use client'

import { AutomationReportStrip } from '@/components/instagram/automation-report'
import type { AutomationReport } from '@/lib/instagram/automation-report'
import { useRef, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { BarChart3, Clock, Film, MoreVertical, Pencil, Trash2 } from '@/components/ui/icons'
import { useTranslations, useLocale } from 'next-intl'
import { Switch } from '@/components/ui/switch'
import { ActionSheet } from '@/components/ui/action-sheet'
import { type Automation, REPLY_MODE_SHORT_LABEL_KEY } from '@/components/instagram/types'
import { igPickedPostSrc, igProxySrc } from '@/lib/instagram/media-proxy'
import { DANGER_ICON_BUTTON } from '@/components/ui/button-styles'

/**
 * One scenario as a list row: name, then "keywords ← how it answers", then
 * its 30-day figures. The whole text block opens the edit form; the switch is
 * the only on/off signal. Edit and delete are two plain icons on desktop and
 * fold into a ⋮ menu on phones, where the row has no room for both.
 */
export function AutomationCard({
        automation,
        agentId,
        report,
        onToggleActive,
        onDelete,
        onOpenReport,
}: {
        automation: Automation
        agentId: string
        report?: AutomationReport
        onToggleActive: (next: boolean) => void
        onDelete: () => void
        /** Opens this scenario's stats and report sheet (the 30-day line, the
         *  chart icon on desktop, «آمار و گزارش» in the ⋮ menu on phones). */
        onOpenReport: () => void
}) {
        const t = useTranslations('instagram')
        const locale = useLocale()
        const fa = locale === 'fa'
        const numLocale = fa ? 'fa-IR' : 'en-US'
        const [toggling, setToggling] = useState(false)
        const [menuOpen, setMenuOpen] = useState(false)
        const menuTriggerRef = useRef<HTMLButtonElement>(null)
        const router = useRouter()
        const ac = automation.action
        const tr = automation.trigger

        async function toggle(next: boolean) {
                setToggling(true)
                try {
                        await onToggleActive(next)
                } finally {
                        setToggling(false)
                }
        }

        const messages = ac.messages ?? []
        const editHref = `/instagram/${automation.id}/edit?agentId=${agentId}`
        // SPECIFIC_STORY stories age out after 24h — surface a live/expired
        // badge so operators immediately see which story scenarios ended.
        const storyExpired =
                automation.type === 'STORY' &&
                tr.storyScope === 'SPECIFIC_STORY' &&
                Boolean(tr.storyExpiresAt && Date.now() >= new Date(tr.storyExpiresAt).getTime())
        // Picked media thumbnails (posts + stories). Expired stories stay
        // visible here so the operator can re-activate the scenario on a
        // fresh story later via the edit form.
        const nowMs = Date.now()
        const pickedStories = (tr.mediaSnapshots ?? []).filter((s) => s.kind === 'STORY')
        const pickedPosts = (tr.mediaSnapshots ?? []).filter((s) => s.kind === 'POST')
        const storyAllExpired =
                pickedStories.length > 0 &&
                pickedStories.every(
                        (s) => !s.expiresAt || new Date(s.expiresAt).getTime() <= nowMs,
                )
        const trigger = tr.keywords.length
                ? `${tr.keywords.slice(0, 4).join(fa ? '، ' : ', ')}${tr.keywords.length > 4 ? ` +${(tr.keywords.length - 4).toLocaleString(numLocale)}` : ''}`
                : automation.type === 'STORY'
                        ? (tr.storyScope === 'ALL'
                                ? t('card.storyScopeAll')
                                : tr.storyScope === 'SPECIFIC_STORY'
                                        ? storyExpired
                                                ? t('card.storyScopeSpecificExpired')
                                                : t('card.storyScopeSpecific')
                                        : t('card.storyScopeKeyword'))
                        : t('card.noKeyword')
        const answer = [
                t(REPLY_MODE_SHORT_LABEL_KEY[ac.replyMode]),
                messages.length > 1 ? t('card.messagesCount', { count: messages.length }) : '',
                ac.dmOnComment ? t('card.dmToCommenter') : '',
                ac.followGate ? t('card.followGate') : '',
                automation.type === 'COMMENT' && tr.postIds.length > 0 ? t('card.postsCount', { count: tr.postIds.length }) : '',
        ].filter(Boolean).join(' · ')

        return (
                <article className="flex items-center gap-2 px-4 py-3.5 transition-colors hover:bg-black/[0.015]">
                        <div className="min-w-0 flex-1">
                        <Link
                                href={editHref}
                                className="block min-w-0 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2"
                                aria-label={t('card.editScenarioAria', { name: automation.name })}
                        >
                                <h3 className={`flex min-w-0 items-center gap-2 text-[15px] font-bold leading-7 ${automation.active ? 'text-[var(--text-primary)]' : 'text-[var(--text-muted)]'}`}>
                                        {/* A live scenario breathes: a green dot with a soft pulse beside its name. */}
                                        {automation.active && (
                                                <span role="img" aria-label={fa ? 'فعال' : 'Live'} title={fa ? 'فعال' : 'Live'} className="relative inline-flex h-2 w-2 shrink-0">
                                                        <span aria-hidden="true" className="ui-live-ring text-emerald-500" />
                                                        <span aria-hidden="true" className="relative h-2 w-2 rounded-full bg-emerald-500" />
                                                </span>
                                        )}
                                        <span className="min-w-0 truncate">{automation.name}</span>
                                </h3>
                                <p className="truncate text-[12px] leading-5 text-[var(--text-muted)]">
                                        <span className={automation.active ? 'text-[var(--text-primary)]' : undefined}>{trigger}</span>
                                        <span aria-hidden="true"> ← </span>
                                        {answer}
                                </p>
                                {(pickedStories.length > 0 || pickedPosts.length > 0) && (
                                        <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                {pickedStories.slice(0, 4).map((snap) => {
                                                        const live = snap.expiresAt
                                                                ? new Date(snap.expiresAt).getTime() > nowMs
                                                                : false
                                                        return (
                                                                <span
                                                                        key={snap.id}
                                                                        title={live ? 'استوری فعال' : 'استوری منقضی شده'}
                                                                        className="relative inline-block rounded-chip p-[2px]"
                                                                        style={live ? { background: 'linear-gradient(45deg,#f58529,#dd2a7b,#8134af)' } : { background: 'var(--border-default)' }}
                                                                >
                                                                        <span className="block h-[34px] w-[20px] overflow-hidden rounded-chip bg-[var(--bg-muted)]">
                                                                                {snap.mediaUrl ? (
                                                                                        // eslint-disable-next-line @next/next/no-img-element
                                                                                        <img
                                                                                                src={igProxySrc(snap.mediaUrl)}
                                                                                                alt=""
                                                                                                loading="lazy"
                                                                                                decoding="async"
                                                                                                referrerPolicy="no-referrer"
                                                                                                className={`h-full w-full object-cover ${live ? '' : 'opacity-50 saturate-50'}`}
                                                                                        />
                                                                                ) : (
                                                                                        <span className="grid h-full w-full place-items-center text-[var(--text-hint)]">
                                                                                                <Film aria-hidden="true" className="h-3 w-3" />
                                                                                        </span>
                                                                                )}
                                                                        </span>
                                                                        {!live && (
                                                                                <span className="absolute inset-x-0 bottom-0 rounded-b-chip bg-scrim/65 px-0.5 py-px text-center text-[12px] font-bold leading-3 text-snow">
                                                                                        منقضی
                                                                                </span>
                                                                        )}
                                                                </span>
                                                        )
                                                })}
                                                {pickedPosts.slice(0, 4).map((snap) => {
                                                        const src = igPickedPostSrc(agentId, snap, automation.channelId)
                                                        return (
                                                        <span
                                                                key={snap.id}
                                                                title="پست انتخاب‌شده"
                                                                className="relative inline-block h-[34px] w-[34px] overflow-hidden rounded-chip border border-[var(--border-subtle)] bg-[var(--bg-muted)]"
                                                        >
                                                                {src ? (
                                                                        // eslint-disable-next-line @next/next/no-img-element
                                                                        <img
                                                                                src={src}
                                                                                alt=""
                                                                                loading="lazy"
                                                                                decoding="async"
                                                                                referrerPolicy="no-referrer"
                                                                                className="h-full w-full object-cover"
                                                                        />
                                                                ) : (
                                                                        <span className="grid h-full w-full place-items-center text-[var(--text-hint)]">
                                                                                <Film aria-hidden="true" className="h-3 w-3" />
                                                                        </span>
                                                                )}
                                                        </span>
                                                        )
                                                })}
                                                {(pickedStories.length + pickedPosts.length) > 4 && (
                                                        <span className="text-[12px] font-bold text-[var(--text-muted)]">
                                                                                                +{(pickedStories.length + pickedPosts.length - 4).toLocaleString(numLocale)}
                                                                                        </span>
                                                )}
                                                {automation.type === 'STORY' && storyAllExpired && (
                                                                                        <span className="inline-flex items-center gap-1 rounded-full bg-red-50 px-2 py-0.5 text-[12px] font-bold text-red-700">
                                                                                                <Clock aria-hidden="true" className="h-3 w-3" />
                                                                                                استوری منقضی — با ویرایش، استوری تازه انتخاب کنید
                                                                                        </span>
                                                )}
                                        </div>
                                )}
                        </Link>
                        {/* The 30-day line doubles as the way into the full report. */}
                        <button
                                type="button"
                                onClick={onOpenReport}
                                aria-haspopup="dialog"
                                aria-label={fa ? `آمار و گزارش «${automation.name}»` : `Stats and report for “${automation.name}”`}
                                className="group/report -ms-1.5 mt-0.5 flex max-w-full items-center gap-1.5 rounded-lg px-1.5 py-1 text-start transition-colors hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                        >
                                <AutomationReportStrip fa={fa} type={automation.type} report={report} />
                        </button>
                        </div>

                        <Switch
                                checked={automation.active}
                                onChange={toggle}
                                disabled={toggling}
                                pending={toggling}
                                aria-label={t('card.toggleAria')}
				title={fa ? 'فعال/غیرفعال' : 'On / off'}
                                className="m-0"
                        />
                        <div className="hidden items-center md:flex">
                                <button
                                        type="button"
                                        onClick={onOpenReport}
                                        aria-label={fa ? 'آمار و گزارش' : 'Stats and report'}
                                        title={fa ? 'آمار و گزارش' : 'Stats and report'}
                                        className="grid h-10 w-10 place-items-center rounded-btn text-[var(--text-muted)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                >
                                        <BarChart3 className="h-4 w-4" aria-hidden="true" />
                                </button>
                                <Link
                                        href={editHref}
                                        aria-label={t('card.editScenario')}
                                        title={t('card.editScenario')}
                                        className="grid h-10 w-10 place-items-center rounded-btn text-[var(--text-muted)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                >
                                        <Pencil className="h-4 w-4" aria-hidden="true" />
                                </Link>
                                <button
                                        type="button"
                                        onClick={onDelete}
                                        aria-label={t('card.deleteAria')}
                                        title={t('card.deleteAria')}
                                        className={DANGER_ICON_BUTTON}
                                >
                                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                                </button>
                        </div>
                        <div className="md:hidden">
                                <button
                                        ref={menuTriggerRef}
                                        type="button"
                                        onClick={() => setMenuOpen((value) => !value)}
                                        aria-haspopup="menu"
                                        aria-expanded={menuOpen}
                                        aria-label={fa ? `گزینه‌های ${automation.name}` : `Options for ${automation.name}`}
                                        className="grid h-11 w-9 place-items-center rounded-btn text-[var(--text-muted)] transition-colors hover:bg-black/[0.05] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                >
                                        <MoreVertical className="h-4 w-4" />
                                </button>
                                <ActionSheet
                                        open={menuOpen}
                                        onClose={() => setMenuOpen(false)}
                                        anchorRef={menuTriggerRef}
                                        title={automation.name}
                                        actions={[
                                                { key: 'report', label: fa ? 'آمار و گزارش' : 'Stats and report', icon: <BarChart3 />, onSelect: onOpenReport },
                                                { key: 'edit', label: t('card.editScenario'), icon: <Pencil />, onSelect: () => router.push(editHref) },
                                                { key: 'delete', label: t('card.deleteAria'), icon: <Trash2 />, tone: 'danger', separated: true, onSelect: onDelete },
                                        ]}
                                />
                        </div>
                </article>
        )
}
