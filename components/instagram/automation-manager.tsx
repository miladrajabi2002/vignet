'use client'

import { useTabReveal } from '@/components/ui/tab-panel'
import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react'
import { useRouter } from 'next/navigation'
import {
    MessageCircle,
    MessageSquare,
    Circle,
    Plus,
    Loader2,
    Camera,
    PowerOff,
    Unplug,
    Bot,
    Workflow,
    ChevronLeft,
    ChevronRight,
    type LucideIcon,
} from '@/components/ui/icons'
import { notify } from '@/lib/notify'
import { AutomationCard } from '@/components/instagram/automation-card'
import { AutomationsReportSummary } from '@/components/instagram/automation-report'
import type { AutomationReportMap } from '@/lib/instagram/automation-report'
import { InstagramScenarioDemo } from '@/components/instagram/scenario-demo'
import type { InstagramDemoMode } from '@/components/marketing/home-variants/shared/mocks'
import { PageHeader } from '@/components/dashboard/page-header'
import { SegmentIndicator } from '@/components/ui/segment-indicator'
import { AutomationReportSheet } from '@/components/instagram/automation-report-sheet'
import { CreateFab } from '@/components/ui/create-fab'
import { buttonClass } from '@/components/ui/button-styles'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { Switch } from '@/components/ui/switch'
import { TagInput } from '@/components/ui/tag-input'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { useTranslations, useLocale } from 'next-intl'
import {
        type Automation,
        type AutomationType,
        type InstagramAutomationSettings,
        type ReplyPolicy,
        DEFAULT_SETTINGS,
        REPLY_POLICY_LABEL_KEY,
} from '@/components/instagram/types'

interface TabDef {
        key: AutomationType
        labelKey: string
        Icon: LucideIcon
        emptyKey: string
}

const TABS: TabDef[] = [
        {
                key: 'DIRECT_MESSAGE',
                labelKey: 'manager.tabDm',
                Icon: MessageCircle,
                emptyKey: 'manager.emptyDm',
        },
        {
                key: 'COMMENT',
                labelKey: 'manager.tabComment',
                Icon: MessageSquare,
                emptyKey: 'manager.emptyComment',
        },
        {
                key: 'STORY',
                labelKey: 'manager.tabStory',
                Icon: Circle,
                emptyKey: 'manager.emptyStory',
        },
]

export function InstagramAutomationManager({
        agentId,
        channelId,
        multiAccount = false,
        agentActive: initialAgentActive = true,
        accountUsername,
        accountAvatarUrl,
        connectionNotice,
        initialAutomations,
        initialSettings,
        initialTab,
        reports = {},
}: {
        agentId: string
        /** The connected Instagram channel — present only while the account is
         *  wired up; it powers the «قطع اتصال» action in the header. */
        channelId?: string
        multiAccount?: boolean
        /** False while the agent is switched off — nothing from Instagram is
         *  processed then, scenarios included. */
        agentActive?: boolean
        accountUsername: string
        accountAvatarUrl?: string
        connectionNotice?: ReactNode
        initialAutomations: Automation[]
        initialSettings?: InstagramAutomationSettings
        /** Which family tab to open on mount (e.g. ?tab=STORY after saving
         *  a story scenario). Defaults to دایرکت. */
        initialTab?: AutomationType
        /** 30-day results per automation (people reached, chats, orders…). */
        reports?: AutomationReportMap
}) {
        const t = useTranslations('instagram')
        const locale = useLocale()
        const numLocale = locale === 'fa' ? 'fa-IR' : 'en-US'
        const subscriptionRequired = locale === 'fa'
                ? 'برای استفاده از اتوماسیون اینستاگرام، دورهٔ آزمایشی یا اشتراک فعال لازم است.'
                : 'An active trial or subscription is required for Instagram automation.'
        const router = useRouter()
        const [automations, setAutomations] = useState<Automation[]>(initialAutomations)
        const [settings, setSettings] = useState<InstagramAutomationSettings>(
                initialSettings ?? DEFAULT_SETTINGS,
        )
        // Deep-linkable tab (?tab=STORY) so the form can return the operator
        // to the family they were working in; falls back to دایرکت.
        const [activeTab, setActiveTab] = useState<AutomationType>(
                TABS.some((tab) => tab.key === initialTab) ? (initialTab as AutomationType) : 'DIRECT_MESSAGE',
        )
        useTabReveal(activeTab, TABS.map((tab) => tab.key), () => document.getElementById(`scenario-panel-${activeTab}`))
        // Mirror the tab into the URL so a refresh (or returning with the
        // browser's back button) reopens the family the operator was on.
        const selectTab = (key: AutomationType) => {
                setActiveTab(key)
                const url = new URL(window.location.href)
                url.searchParams.set('tab', key)
                window.history.replaceState(null, '', url)
        }
        const [deleteTarget, setDeleteTarget] = useState<Automation | null>(null)
        // The scenario whose report sheet is open (one sheet for the whole list).
        const [reportTarget, setReportTarget] = useState<Automation | null>(null)
        const [deleting, setDeleting] = useState(false)
        const [agentActive, setAgentActive] = useState(initialAgentActive)
        const [resuming, setResuming] = useState(false)
        const [settingsOpen, setSettingsOpen] = useState(false)
        const settingsTriggerRef = useRef<HTMLButtonElement>(null)
        // Disconnecting the Instagram account from this page: the connection's
        // own control panel, not a quiet link at the bottom of the channels sheet.
        const [disconnectOpen, setDisconnectOpen] = useState(false)
        const [disconnecting, setDisconnecting] = useState(false)

        async function disconnectAccount() {
                if (!channelId) return
                setDisconnecting(true)
                const failedMsg = locale === 'fa' ? 'قطع اتصال نشد؛ دوباره امتحان کنید.' : 'Could not disconnect; try again.'
                try {
                        const res = await fetch(`/api/agents/${agentId}/channels/${channelId}`, { method: 'DELETE' })
                        if (!res.ok) {
                                flash('err', failedMsg)
                                return
                        }
                        setDisconnectOpen(false)
                        router.refresh()
                } catch {
                        flash('err', failedMsg)
                } finally {
                        setDisconnecting(false)
                }
        }

        const byType = useMemo(() => {
                const map: Record<AutomationType, Automation[]> = {
                        DIRECT_MESSAGE: [],
                        COMMENT: [],
                        STORY: [],
                }
                for (const a of automations) map[a.type].push(a)
                return map
        }, [automations])

        const current = byType[activeTab]
        const currentTab = TABS.find((tab) => tab.key === activeTab)!

        function flash(kind: 'ok' | 'err', text: string) {
                if (kind === 'ok') notify.success(text)
                else notify.error(text)
        }

        async function patchAutomation(id: string, patch: Partial<Automation>) {
                const res = await fetch(`/api/agents/${agentId}/instagram/automations/${id}`, {
                        method: 'PATCH',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify(patch),
                })
                const data = await res.json().catch(() => ({}))
                if (!res.ok || !data.automation) {
                        throw new Error(data.error === 'PLAN_BLOCKED' ? 'PLAN_BLOCKED' : 'PATCH_FAILED')
                }
                return data.automation as Automation
        }

        async function handleToggleActive(a: Automation, next: boolean) {
                setAutomations((arr) =>
                        arr.map((x) => (x.id === a.id ? { ...x, active: next } : x)),
                )
                try {
                        await patchAutomation(a.id, { active: next })
                } catch (error) {
                        setAutomations((arr) =>
                                arr.map((x) => (x.id === a.id ? { ...x, active: a.active } : x)),
                        )
                        flash('err', error instanceof Error && error.message === 'PLAN_BLOCKED'
                                ? subscriptionRequired
                                : t('manager.toggleFailToast'))
                }
        }

        async function confirmDelete() {
                if (!deleteTarget) return
                setDeleting(true)
                try {
                        const res = await fetch(
                                `/api/agents/${agentId}/instagram/automations/${deleteTarget.id}`,
                                { method: 'DELETE' },
                        )
                        if (!res.ok) throw new Error('DELETE_FAILED')
                        setAutomations((arr) => arr.filter((x) => x.id !== deleteTarget.id))
                        setDeleteTarget(null)
                        flash('ok', t('manager.deleteOkToast'))
                } catch {
                        flash('err', t('manager.deleteFailToast'))
                } finally {
                        setDeleting(false)
                }
        }

        async function saveSettings(next: InstagramAutomationSettings) {
                try {
                        // Per the v3 backend contract, the settings object is JUST:
                        //   { replyPolicy, stopWords, aiEnabled }
                        // We deliberately omit welcomeMessage / followUp* — the backend's
                        // PATCH route treats omitted fields as "skip" (preserves existing
                        // values), so this is safe.
                        const res = await fetch(`/api/agents/${agentId}/instagram/settings${multiAccount && channelId ? '?channelId=' + encodeURIComponent(channelId) : ''}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(next),
                        })
                        const data = await res.json().catch(() => ({}))
                        if (!res.ok) throw new Error(data.error === 'PLAN_BLOCKED' ? 'PLAN_BLOCKED' : 'SETTINGS_FAILED')
                        setSettings(next)
                        flash('ok', t('manager.settingsOkToast'))
                } catch (error) {
                        flash('err', error instanceof Error && error.message === 'PLAN_BLOCKED'
                                ? subscriptionRequired
                                : t('manager.settingsFailToast'))
                        throw new Error('SETTINGS_FAILED')
                }
        }

        // Switch the agent back on; the reply policies above decide where the AI answers.
        async function resumeAgent() {
                if (resuming) return
                setResuming(true)
                try {
                        const res = await fetch(`/api/agents/${agentId}`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ active: true }),
                        })
                        if (!res.ok) throw new Error('RESUME_FAILED')
                        setAgentActive(true)
                        flash('ok', locale === 'fa' ? 'ایجنت روشن شد' : 'Agent is on')
                        router.refresh()
                } catch {
                        flash('err', locale === 'fa' ? 'ایجنت روشن نشد. دوباره تلاش کنید.' : 'Could not switch the agent on. Try again.')
                } finally {
                        setResuming(false)
                }
        }

        const fa = locale === 'fa'
        const newHref = `/instagram/new?agentId=${agentId}&type=${activeTab}${multiAccount && channelId ? '&account=' + encodeURIComponent(channelId) : ''}`
        const activeTotal = automations.filter((item) => item.active).length
        const settingsPanel = (
                <ChannelSettingsRail
                        settings={settings}
                        onSave={saveSettings}
                        entry={activeTab}
                />
        )

        return (
                <div className="space-y-4">
                        <PageHeader
                                icon={Camera}
                                title={fa ? 'اینستاگرام' : 'Instagram'}
                                subtitle={(
                                        // The handle is Latin and the count Persian: each gets its own
                                        // direction so the bidi algorithm cannot shuffle the "@" and dot.
                                        <span className="inline-flex flex-wrap items-center gap-x-1.5">
                                                <bdi dir="ltr">@{accountUsername || 'vigent.bot'}</bdi>
                                                <span aria-hidden="true">·</span>
                                                <span>
                                                        {fa
                                                                ? `${activeTotal.toLocaleString(numLocale)} از ${automations.length.toLocaleString(numLocale)} سناریو فعال`
                                                                : `${activeTotal} of ${automations.length} scenarios active`}
                                                </span>
                                        </span>
                                )}
                                actions={(
                                        <div className="flex items-center gap-2">
                                                {/* SC-E1 / SC-x4: beside the title from 768px; a floating button on phones (SH-G2). */}
                                                <button
                                                        type="button"
                                                        onClick={() => router.push(newHref)}
                                                        className={buttonClass('primary', 'md', 'px-4 font-semibold max-md:hidden')}
                                                >
                                                        <Plus className="h-4 w-4" />
                                                        <span>{fa ? 'سناریوی تازه' : 'New scenario'}</span>
                                                </button>
                                                <CreateFab href={newHref} label={fa ? 'سناریوی تازه' : 'New scenario'} />
                                                {channelId && !connectionNotice && (
                                                        <button
                                                                type="button"
                                                                onClick={() => setDisconnectOpen(true)}
                                                                disabled={disconnecting}
                                                                aria-label={fa ? 'قطع اتصال اینستاگرام' : 'Disconnect Instagram'}
                                                                title={fa ? 'قطع اتصال اینستاگرام' : 'Disconnect Instagram'}
                                                                className={buttonClass('danger-quiet', 'md', 'w-11 px-0 font-semibold sm:w-auto sm:px-4')}
                                                        >
                                                                {disconnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unplug className="h-4 w-4" aria-hidden />}
                                                                <span className="hidden sm:inline">{fa ? 'قطع اتصال' : 'Disconnect'}</span>
                                                        </button>
                                                )}
                                        </div>
                                )}
                        />

                        {connectionNotice}

                        {/* A switched-off agent only silences the AI: scenarios and fixed
                            replies keep running, so this is a note, not a warning. */}
                        {!agentActive && (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-[var(--border-subtle)] bg-white px-4 py-3" role="status">
                                        <PowerOff aria-hidden="true" className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                                        <p className="min-w-0 flex-1 text-[13px] leading-6 text-[var(--text-primary)]">
                                                {fa
                                                        ? 'ایجنت خاموش است؛ فقط سناریوها جواب می‌دهند و هوش مصنوعی ساکت است.'
                                                        : 'The agent is off: only scenarios reply and the AI stays quiet.'}
                                        </p>
                                        <button
                                                type="button"
                                                onClick={resumeAgent}
                                                disabled={resuming}
                                                className="spatial-press inline-flex min-h-10 items-center justify-center gap-2 rounded-btn border border-[var(--border-default)] bg-white px-3.5 text-[13px] font-semibold text-[var(--text-primary)] disabled:opacity-60"
                                        >
                                                {resuming && <Loader2 className="h-4 w-4 animate-spin" />}
                                                {fa ? 'روشن کردن ایجنت' : 'Switch the agent on'}
                                        </button>
                                </div>
                        )}

                        {/* SC-B2: one segmented control (grey track, white pill that
                            slides) drives both the scenario list and that entry's
                            settings, on phones and desktop alike. On phones it sticks
                            under the header (and the agent's tabs), inside the same solid
                            strip; on wide screens it spans the scenario column, beside the
                            settings. */}
                        <div className="sticky-under-header z-20 py-1.5">
                        <div
                                role="tablist"
                                aria-label={t('manager.tabAria')}
                                className="ui-seg grid-cols-3 rounded-full lg:w-[calc(100%-20rem)]"
                        >
                                {TABS.map(({ key, labelKey }) => {
                                        const selected = key === activeTab
                                        const total = byType[key].length
                                        return (
                                                <button
                                                        key={key}
                                                        id={`scenario-tab-${key}`}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={selected}
                                                        aria-controls={`scenario-panel-${key}`}
                                                        onClick={() => selectTab(key)}
                                                        className={`ui-seg-tab min-h-11 gap-1.5 rounded-full px-2 text-[15px] md:min-h-12 md:gap-2 md:text-[15px] ${selected ? 'font-bold' : 'font-medium'}`}
                                                >
                                                        <span className="truncate">{t(labelKey)}</span>
                                                        {total > 0 && <span className="ui-tab-count">{total.toLocaleString(numLocale)}</span>}
                                                </button>
                                        )
                                })}
                                <SegmentIndicator className="rounded-full" />
                        </div>
                        </div>

                        {/* Phones and tablets: what this entry is set to, at a glance,
                            right above its scenarios; tapping it opens the settings. The
                            desktop rail shows the settings themselves. */}
                        <SettingsStatusButton
                                buttonRef={settingsTriggerRef}
                                entry={activeTab}
                                settings={settings}
                                onOpen={() => setSettingsOpen(true)}
                        />

                        <AutomationsReportSummary
                                fa={fa}
                                type={activeTab}
                                reports={current.flatMap((item) => reports[item.id] ?? [])}
                                names={Object.fromEntries(current.map((item) => [item.id, item.name]))}
                        />

                        <MobileBottomSheet
                                mobileOnly={false}
                                open={settingsOpen}
                                title={fa ? 'تنظیمات این بخش' : 'Settings for this entry'}
                                description={t(REPLY_POLICY_LABEL_KEY[settings[POLICY_KEY[activeTab]]])}
                                closeLabel={fa ? 'بستن' : 'Close'}
                                triggerRef={settingsTriggerRef}
                                onClose={() => setSettingsOpen(false)}
                        >
                                {settingsPanel}
                        </MobileBottomSheet>

                        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_19rem]">
                                <div
                                        id={`scenario-panel-${activeTab}`}
                                        role="tabpanel"
                                        aria-labelledby={`scenario-tab-${activeTab}`}
                                        className="min-w-0"
                                >
                                        {current.length === 0 ? (
                                                <EmptyState
                                                        type={activeTab}
                                                        text={t(currentTab.emptyKey)}
                                                        accountUsername={accountUsername}
                                                        accountAvatarUrl={accountAvatarUrl}
                                                />
                                        ) : (
                                                <div className="spatial-surface divide-y divide-[var(--border-subtle)] rounded-card">
                                                        {current.map((a) => (
                                                                <AutomationCard
                                                                        key={a.id}
                                                                        automation={a}
                                                                        agentId={agentId}
                                                                        report={reports[a.id]}
                                                                        onToggleActive={(next) => handleToggleActive(a, next)}
                                                                        onDelete={() => setDeleteTarget(a)}
                                                                        onOpenReport={() => setReportTarget(a)}
                                                                />
                                                        ))}
                                                </div>
                                        )}
                                </div>
                                <aside className="spatial-surface hidden rounded-card p-4 lg:sticky-aside lg:block" aria-label={fa ? 'تنظیمات این بخش' : 'Settings for this entry'}>
                                        {settingsPanel}
                                </aside>
                        </div>

                        <AutomationReportSheet
                                agentId={agentId}
                                automation={reportTarget}
                                report={reportTarget ? reports[reportTarget.id] : undefined}
                                onClose={() => setReportTarget(null)}
                        />

                        {/* Delete confirmation — shared ConfirmDialog primitive gives us
                            focus trap, Esc-to-close, scroll lock and focus restore for free. */}
                        <ConfirmDialog
                                open={deleteTarget !== null}
                                title={t('manager.deleteTitle')}
                                description={deleteTarget ? t('manager.deleteConfirmBody', { name: deleteTarget.name }) : undefined}
                                confirmLabel={t('manager.delete')}
                                cancelLabel={t('manager.cancel')}
                                tone="danger"
                                busy={deleting}
                                onConfirm={confirmDelete}
                                onClose={() => { if (!deleting) setDeleteTarget(null) }}
                        />

                        {/* Disconnect the Instagram account itself. Same primitive, so the
                            action is as safe as deleting a scenario. */}
                        <ConfirmDialog
                                open={disconnectOpen}
                                title={fa ? `اتصال @${accountUsername || 'اینستاگرام'} قطع شود؟` : `Disconnect @${accountUsername || 'Instagram'}?`}
                                description={fa
                                        ? 'ایجنت دیگر به دایرکت، کامنت و استوری این پیج جواب نمی‌دهد. سناریوها نگه داشته می‌شوند و با اتصال دوباره برمی‌گردند.'
                                        : 'The agent stops answering this page\u2019s DMs, comments and stories. Scenarios are kept and return when you reconnect.'}
                                confirmLabel={fa ? 'قطع اتصال' : 'Disconnect'}
                                cancelLabel={fa ? 'انصراف' : 'Cancel'}
                                tone="danger"
                                busy={disconnecting}
                                onConfirm={() => void disconnectAccount()}
                                onClose={() => { if (!disconnecting) setDisconnectOpen(false) }}
                        />

                </div>
        )
}

const POLICY_KEY: Record<AutomationType, 'dmReplyPolicy' | 'commentReplyPolicy' | 'storyReplyPolicy'> = {
        DIRECT_MESSAGE: 'dmReplyPolicy',
        COMMENT: 'commentReplyPolicy',
        STORY: 'storyReplyPolicy',
}

// ── The entry's settings at a glance (phones and tablets) ────────────────
//   One row above the scenarios: who answers this entry, plus the extras
//   that are on. Tapping it opens the same settings the desktop rail shows.
const POLICY_ICON: Record<ReplyPolicy, LucideIcon> = {
        ALL_AGENT: Bot,
        AGENT_EXCEPT_SCENARIOS: Bot,
        AUTOMATION_ONLY: Workflow,
}

function SettingsStatusButton({
        buttonRef,
        entry,
        settings,
        onOpen,
}: {
        buttonRef: RefObject<HTMLButtonElement | null>
        entry: AutomationType
        settings: InstagramAutomationSettings
        onOpen: () => void
}) {
        const t = useTranslations('instagram')
        const locale = useLocale()
        const fa = locale === 'fa'
        const numLocale = fa ? 'fa-IR' : 'en-US'
        const policy = settings[POLICY_KEY[entry]]
        const Icon = POLICY_ICON[policy]
        const Chevron = fa ? ChevronLeft : ChevronRight
        const heading = entry === 'DIRECT_MESSAGE'
                ? (fa ? 'جواب دایرکت‌ها' : 'Direct replies')
                : entry === 'COMMENT'
                        ? (fa ? 'جواب کامنت‌ها' : 'Comment replies')
                        : (fa ? 'جواب ریپلای استوری' : 'Story replies')
        const extras = [
                entry === 'DIRECT_MESSAGE' && settings.likeDmAfterReply ? (fa ? 'لایک بعد از پاسخ' : 'Likes after replying') : null,
                entry === 'COMMENT' && settings.commentEmojiReplyEnabled ? (fa ? 'جواب ثابت به ایموجی' : 'Fixed emoji reply') : null,
                entry === 'STORY' && settings.likeStoryReplyAfterReply ? (fa ? 'لایک بعد از پاسخ' : 'Likes after replying') : null,
                entry === 'STORY' && settings.storyReactionReplyEnabled ? (fa ? 'جواب به واکنش' : 'Reaction reply') : null,
                settings.stopWords.length > 0
                        ? (fa ? `${settings.stopWords.length.toLocaleString(numLocale)} کلمهٔ توقف` : `${settings.stopWords.length} stop word${settings.stopWords.length === 1 ? '' : 's'}`)
                        : null,
        ].filter((item): item is string => Boolean(item))
        const tone = policy === 'AUTOMATION_ONLY'
                ? 'bg-amber-500/10 text-amber-700'
                : 'bg-emerald-500/10 text-emerald-700'

        return (
                <button
                        ref={buttonRef}
                        type="button"
                        onClick={onOpen}
                        aria-haspopup="dialog"
                        className="spatial-surface spatial-press flex w-full items-center gap-3 rounded-card px-3.5 py-3 text-start transition-colors hover:bg-black/[0.015] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:hidden"
                >
                        <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-2xl ${tone}`}>
                                <Icon className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0 flex-1">
                                <span className="block text-[12px] leading-5 text-[var(--text-muted)]">{heading}</span>
                                <span className="block truncate text-[15px] font-bold leading-6 text-[var(--text-primary)]">{t(REPLY_POLICY_LABEL_KEY[policy])}</span>
                                {extras.length > 0 && (
                                        <span className="mt-1 flex flex-wrap gap-1.5">
                                                {extras.map((item) => (
                                                        <span key={item} className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[12px] font-medium leading-5 text-[var(--text-secondary)]">{item}</span>
                                                ))}
                                        </span>
                                )}
                        </span>
                        <span className="flex shrink-0 items-center gap-0.5 text-[13px] font-semibold text-[var(--text-secondary)]">
                                {fa ? 'تغییر' : 'Change'}
                                <Chevron className="h-4 w-4" aria-hidden="true" />
                        </span>
                </button>
        )
}

// ── Settings of one entry (direct, comment, story) ───────────────────────
//   Every control saves on change; the two fixed-reply texts save when the
//   field loses focus. Story reactions live with the story entry.
function ChannelSettingsRail({
        settings,
        onSave,
        entry,
}: {
        settings: InstagramAutomationSettings
        onSave: (next: InstagramAutomationSettings) => Promise<void>
        entry: AutomationType
}) {
        const t = useTranslations('instagram')
        const fa = useLocale() === 'fa'
        const [draft, setDraft] = useState<InstagramAutomationSettings>(settings)
        const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
        const policyKey = POLICY_KEY[entry]
        // Two copies of this panel exist (folded on phones, rail on desktop); keep both on the saved value.
        useEffect(() => { setDraft(settings) }, [settings])

        async function commit(next: InstagramAutomationSettings) {
                setDraft(next)
                // A fixed reply that is switched on needs its text before it can be saved.
                if ((next.storyReactionReplyEnabled && !next.storyReactionReplyText?.trim()) ||
                        (next.commentEmojiReplyEnabled && !next.commentEmojiReplyText?.trim())) return
                setState('saving')
                try {
                        await onSave(next)
                        setState('saved')
                        window.setTimeout(() => setState((value) => (value === 'saved' ? 'idle' : value)), 1800)
                } catch {
                        // The parent shows the localized error; fall back to what is stored.
                        setDraft(settings)
                        setState('idle')
                }
        }

        const POLICIES: { value: ReplyPolicy; title: string; hint: string }[] = [
                { value: 'ALL_AGENT', title: fa ? 'همه را ایجنت جواب بدهد' : 'The agent answers everything', hint: fa ? 'سناریوها نادیده گرفته می‌شوند' : 'Scenarios are ignored' },
                { value: 'AGENT_EXCEPT_SCENARIOS', title: fa ? 'ایجنت، به‌جز سناریوها' : 'The agent, except scenarios', hint: fa ? 'اگر سناریویی بخورد، همان جواب می‌دهد' : 'A matching scenario answers instead' },
                { value: 'AUTOMATION_ONLY', title: fa ? 'فقط سناریوها' : 'Scenarios only', hint: fa ? 'ایجنت خاموش است' : 'The agent stays off' },
        ]

        function toggleRow(
                key: 'storyReactionReplyEnabled' | 'commentEmojiReplyEnabled' | 'likeDmAfterReply' |
                        'likeStoryReplyAfterReply' | 'likeStoryReactionAfterReply' | 'likeCommentAfterReply',
                label: string,
                hint?: string,
                disabled = false,
        ) {
                return (
                        <div className={`flex items-center justify-between gap-3 ${disabled ? 'opacity-55' : ''}`}>
                                <div className="min-w-0">
                                        <p className="text-[13px] text-[var(--text-primary)]">{label}</p>
                                        {hint && <p className="text-[12px] leading-5 text-[var(--text-muted)]">{hint}</p>}
                                </div>
                                <Switch
                                        checked={Boolean(draft[key])}
                                        disabled={disabled}
                                        onChange={(next) => void commit({ ...draft, [key]: next })}
                                        aria-label={label}
                                />
                        </div>
                )
        }

        function replyText(key: 'commentEmojiReplyText' | 'storyReactionReplyText', enabled: boolean, placeholder: string) {
                if (!enabled) return null
                return (
                        <div>
                                <textarea
                                        value={draft[key] ?? ''}
                                        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value || null }))}
                                        onBlur={() => { if ((draft[key] ?? '') !== (settings[key] ?? '')) void commit(draft) }}
                                        placeholder={placeholder}
                                        aria-label={t('manager.fixedReplyText')}
                                        rows={2}
                                        className="input min-h-[4.5rem] resize-none py-2 text-[13px] leading-6"
                                />
                                {!draft[key]?.trim() && <p className="mt-1 text-[12px] text-amber-700">{fa ? 'متن پاسخ را بنویسید تا ذخیره شود.' : 'Write the reply text to save.'}</p>}
                        </div>
                )
        }

        const heading = entry === 'DIRECT_MESSAGE'
                ? (fa ? 'چه کسی جواب دایرکت را بدهد؟' : 'Who answers direct messages?')
                : entry === 'COMMENT'
                        ? (fa ? 'چه کسی جواب کامنت را بدهد؟' : 'Who answers comments?')
                        : (fa ? 'چه کسی جواب ریپلای استوری را بدهد؟' : 'Who answers story replies?')

        return (
                <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                                <h2 id={`ig-policy-${entry}`} className="text-[13px] font-bold text-[var(--text-primary)]">{heading}</h2>
                                <span className="shrink-0 text-[12px] text-emerald-700" role="status" aria-live="polite">
                                        {state === 'saving' ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--text-muted)]" /> : state === 'saved' ? (fa ? 'ذخیره شد ✓' : 'Saved ✓') : null}
                                </span>
                        </div>
                        <div role="radiogroup" aria-labelledby={`ig-policy-${entry}`} className="divide-y divide-[var(--border-subtle)] overflow-hidden rounded-xl border border-[var(--border-default)]">
                                {POLICIES.map(({ value, title, hint }) => {
                                        const active = draft[policyKey] === value
                                        return (
                                                <button
                                                        key={value}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={active}
                                                        onClick={() => { if (!active) void commit({ ...draft, [policyKey]: value }) }}
                                                        className="flex w-full items-center gap-3 px-3 py-2.5 text-start transition-colors hover:bg-black/[0.02] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus-ring)]"
                                                >
                                                        <span className={`h-5 w-5 shrink-0 rounded-full border bg-white ${active ? 'border-[6px] border-[var(--text-primary)]' : 'border-black/30'}`} />
                                                        <span className="min-w-0">
                                                                <span className={`block text-[13px] text-[var(--text-primary)] ${active ? 'font-bold' : ''}`}>{title}</span>
                                                                <span className="block text-[12px] leading-5 text-[var(--text-muted)]">{hint}</span>
                                                        </span>
                                                </button>
                                        )
                                })}
                        </div>

                        {entry === 'DIRECT_MESSAGE' && toggleRow('likeDmAfterReply', fa ? 'لایک پیام پس از پاسخ' : 'Like the message after replying')}
                        {entry === 'COMMENT' && (
                                <>
                                        {toggleRow('commentEmojiReplyEnabled', t('manager.commentEmojiEnabled'), t('manager.commentEmojiEnabledHint'))}
                                        {replyText('commentEmojiReplyText', draft.commentEmojiReplyEnabled, t('manager.commentEmojiPlaceholder'))}
                                        {toggleRow('likeCommentAfterReply', t('manager.likeComment'), t('manager.likeCommentUnsupportedHint'), true)}
                                </>
                        )}
                        {entry === 'STORY' && (
                                <>
                                        {toggleRow('likeStoryReplyAfterReply', t('manager.likeStoryReply'))}
                                        <p className="border-t border-[var(--border-subtle)] pt-3 text-[12px] font-bold text-[var(--text-secondary)]">{fa ? 'واکنش به استوری' : 'Story reactions'}</p>
                                        {toggleRow('storyReactionReplyEnabled', t('manager.storyReactionEnabled'), t('manager.storyReactionEnabledHint'))}
                                        {replyText('storyReactionReplyText', draft.storyReactionReplyEnabled, t('manager.storyReactionPlaceholder'))}
                                        {toggleRow('likeStoryReactionAfterReply', t('manager.likeStoryReaction'))}
                                </>
                        )}

                        <div className="border-t border-[var(--border-subtle)] pt-3">
                                <label htmlFor={`ig-stop-${entry}`} className="ui-field-label">{fa ? 'کلمات توقف' : 'Stop words'}</label>
                                <TagInput
                                        id={`ig-stop-${entry}`}
                                        value={draft.stopWords}
                                        onChange={(words) => void commit({ ...draft, stopWords: words })}
                                        locale={fa ? 'fa' : 'en'}
                                        max={50}
                                        placeholder={t('manager.stopWordsPlaceholder')}
                                />
                                <p className="ui-field-hint">{fa ? 'اگر مشتری یکی از این‌ها را بفرستد، ایجنت در آن گفتگو ساکت می‌شود. برای دایرکت، کامنت و استوری یکسان است.' : 'On seeing one, the agent goes quiet in that conversation. Shared by all entries.'}</p>
                        </div>
                </div>
        )
}

// ── Empty state ─────────────────────────────────────────────────────────
// The first-scenario moment is when "what does this do?" matters most, so
// the empty tab plays that scenario type end to end on the Instagram phone
// mockup: the customer writes, the store answers in the DM — as the
// operator's own account (handle and profile picture), like the form preview.
const EMPTY_DEMO: Record<AutomationType, { mode: InstagramDemoMode; fa: string; en: string }> = {
        DIRECT_MESSAGE: {
                mode: 'direct',
                fa: 'نمونهٔ دایرکت: مشتری در دایرکت سؤال می‌پرسد و فروشگاه فوراً جواب و کارت محصول می‌فرستد.',
                en: 'DM sample: a customer asks in a DM and the store instantly replies with product cards.',
        },
        COMMENT: {
                mode: 'comment',
                fa: 'نمونهٔ کامنت: مشتری زیر پست کامنت می‌گذارد، فروشگاه زیر کامنت جواب می‌دهد و ادامه را در دایرکت می‌فرستد.',
                en: 'Comment sample: a customer comments on a post, the store replies under it and continues in a DM.',
        },
        STORY: {
                mode: 'story',
                fa: 'نمونهٔ استوری: مشتری استوری را ریپلای می‌کند و فروشگاه در دایرکت جواب می‌دهد.',
                en: 'Story sample: a customer replies to a story and the store answers in the DM.',
        },
}

function EmptyState({
        type,
        text,
        accountUsername,
        accountAvatarUrl,
}: {
        type: AutomationType
        text: string
        accountUsername: string
        accountAvatarUrl?: string
}) {
        const fa = useLocale() !== 'en'
        const demo = EMPTY_DEMO[type]
        return (
                <div className="grid grid-cols-1 items-center gap-6 rounded-card border border-dashed border-black/10 bg-[linear-gradient(145deg,rgba(255,255,255,0.92),rgba(247,247,249,0.78))] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.9)] sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-8 sm:p-8">
                        <div className="min-w-0 text-center sm:text-start">
                                <h3 className="text-base font-bold tracking-[-0.02em] text-[var(--text-primary)]">
                                        {fa ? 'اولین سناریو را بسازید' : 'Create your first scenario'}
                                </h3>
                                <p className="mx-auto mt-2 max-w-lg text-sm leading-7 text-[var(--text-secondary)] sm:mx-0">
                                        {text}
                                </p>
                        </div>
                        <InstagramScenarioDemo
                                key={type}
                                locale={fa ? 'fa' : 'en'}
                                mode={demo.mode}
                                account={{ username: accountUsername, avatarUrl: accountAvatarUrl }}
                                label={fa ? demo.fa : demo.en}
                                className="mx-auto w-[260px] max-w-full"
                        />
                </div>
        )
}
