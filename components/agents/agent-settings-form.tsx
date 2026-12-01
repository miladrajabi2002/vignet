'use client'

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useLocale, useTranslations } from 'next-intl'
import {
        ArrowLeft,
        BellRing,
        ImageIcon,
        Mic,
        Pencil,
        Plus,
        Power,
        Trash2,
        X,
} from 'lucide-react'
import { ModelSelect } from '@/components/agent-builder/model-select'
import { NaturalConversationControls } from '@/components/agent-builder/natural-conversation-controls'
import { Switch, SwitchCard } from '@/components/ui/switch'
import { AutoSaveStatus } from '@/components/ui/auto-save-status'
import { AutoTextarea } from '@/components/ui/auto-textarea'
import { resolveModelAlias, type ModelAlias } from '@/lib/ai/models'
import {
        handoffContactRequired,
        hasUnfilledPlaceholder,
        normalizePromptConfig,
        type NormalizedPromptConfig,
        type PromptConfig,
        type PromptFormatConfig,
        type PromptQAPair,
} from '@/lib/ai/prompt-builder'
import { PROMPT_SCOPE_RULE_LIMIT } from '@/lib/agents/prompt-config-limits'
import { cn } from '@/lib/utils'
import { useEdgeFade } from '@/lib/hooks/use-edge-fade'
import { useAgentSettings, type AgentEditable } from '@/components/agents/use-agent-settings'
import { useSettingsFragment } from '@/components/ui/use-settings-fragment'

const EMPTY_CONFIG: PromptConfig = {
        personality: '',
        tone: '',
        doSay: [],
        dontSay: [],
        fallbackBehavior: '',
        format: { bold: true, emoji: false, links: true, bullets: true, length: 'medium' },
        qaPairs: [],
}

/** Longest text each message field takes (lib/validations/agent.ts). */
export const MESSAGE_LIMIT = 500
const CUSTOMER_PROMPT_LIMIT = 1000

export interface AgentSettingsData {
        id: string
        name: string
        systemPrompt: string
        model: string | null
        welcomeMessage: string | null
        fallbackMessage: string | null
        handoffMessage: string | null
        handoffKeywords: string[]
        active: boolean
        voiceInputEnabled: boolean
        voiceHandoffEnabled: boolean
        imageInputEnabled: boolean
        promptConfig: PromptConfig | null
        requireCustomerInfo: boolean
        customerInfoPrompt: string | null
}

export interface ModelPolicy {
        plan: 'TRIAL' | 'STARTER' | 'PRO' | 'BUSINESS'
        enabledModels: ModelAlias[]
        trialModel: ModelAlias
        creditBalanceIRR: number
        replyPricesIRR: Record<ModelAlias, number>
        sttPricePerMinuteIRR: number
        visionPricePerImageIRR: number
}

/** Where handoffs go: the panel bell, plus push on every device that turned notifications on. */
export interface HandoffDestination {
        /** Devices (installed panel or browser) subscribed to push for this workspace. */
        pushDevices: number
}

export type CustomerFormMode = 'off' | 'optional' | 'required'

/** The pre-chat form as each connection shows it today. */
export interface CustomerFormState {
        mode: CustomerFormMode | 'mixed'
        message: string
        connections: Array<{ key: 'widget' | 'chatLink'; mode: CustomerFormMode }>
}

export function editableFrom(agent: AgentSettingsData): AgentEditable {
        return {
                name: agent.name,
                // Retired aliases (standard / balanced / premium) are saved back as today's mode.
                model: agent.model ? resolveModelAlias(agent.model) : '',
                active: agent.active,
                welcomeMessage: agent.welcomeMessage ?? '',
                fallbackMessage: agent.fallbackMessage ?? '',
                handoffMessage: agent.handoffMessage ?? '',
                handoffKeywords: agent.handoffKeywords.join('، '),
                voiceInputEnabled: agent.voiceInputEnabled,
                voiceHandoffEnabled: agent.voiceHandoffEnabled,
                imageInputEnabled: agent.imageInputEnabled,
                promptConfig: normalizePromptConfig(agent.promptConfig ?? EMPTY_CONFIG),
        }
}

const toman = (irr: number, fa: boolean) => new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US').format(irr / 10)

type SectionKey = 'basics' | 'start' | 'handoff' | 'persona' | 'scope' | 'fallback'

const SECTION_SCROLL_MARGIN = 'scroll-mt-[calc(max(0.75rem,env(safe-area-inset-top))+8.5rem)] lg:scroll-mt-28'

/** Agent controls, conversation flow, and reply behavior. Each field saves automatically. */
export function AgentSettingsForm({
        agent,
        modelPolicy,
        instagramConnected = false,
        handoff,
        customerForm,
        longChatThreshold,
}: {
        agent: AgentSettingsData
        modelPolicy: ModelPolicy
        instagramConnected?: boolean
        handoff: HandoffDestination
        customerForm: CustomerFormState
        longChatThreshold: number
}) {
        const fa = useLocale() !== 'en'
        const tf = useTranslations('agents.settingsForm')
        const fragmentRoot = useSettingsFragment()
        const saveFailed = fa ? 'ذخیره نشد. دوباره تلاش کنید.' : 'Not saved. Please try again.'
        const s = useAgentSettings(agent.id, editableFrom(agent), { saveFailed })
        const config = s.values.promptConfig
        const setConfig = (next: NormalizedPromptConfig) => s.set('promptConfig', next)

        const titles: Record<SectionKey, string> = {
                basics: fa ? 'تنظیمات کلی' : 'General settings',
                start: fa ? 'شروع گفتگو' : 'Conversation start',
                handoff: fa ? 'ارجاع به شما' : 'Chat handover',
                persona: fa ? 'سبک پاسخ' : 'Reply style',
                scope: fa ? 'قواعد و نمونه‌ها' : 'Rules and examples',
                fallback: fa ? 'پیام خطای فنی' : 'Technical error message',
        }
        const sections: Array<{ key: SectionKey; filled?: boolean }> = [
                { key: 'basics' },
                { key: 'start', filled: Boolean(s.values.welcomeMessage.trim()) },
                { key: 'handoff' },
                { key: 'persona', filled: Boolean(config.personality.trim() || config.tone.trim()) },
                {
                        key: 'scope',
                        filled: Boolean(config.doSay.length || config.dontSay.length || config.fallbackBehavior.trim() ||
                                config.qaPairs.some((pair) => pair.enabled !== false)),
                },
                { key: 'fallback' },
        ]
        const followed = useActiveSection(sections.map((section) => section.key))
        // A tapped section holds the marker while the page glides to it, so it
        // doesn't stop at every section on the way.
        const [pinned, setPinned] = useState<string | null>(null)
        const current = pinned ?? followed
        useEffect(() => {
                if (!pinned) return
                const release = () => setPinned(null)
                const timer = window.setTimeout(release, 1000)
                window.addEventListener('scrollend', release, { once: true })
                return () => {
                        window.clearTimeout(timer)
                        window.removeEventListener('scrollend', release)
                }
        }, [pinned])

        const sectionList = useRef<HTMLOListElement>(null)
        const marker = useRef<HTMLLIElement>(null)
        useEdgeFade(sectionList)
        useSectionMarker(sectionList, marker, current)

        useEffect(() => {
                const list = sectionList.current
                const active = list?.querySelector<HTMLAnchorElement>('[aria-current="location"]')
                if (!list || !active || list.scrollWidth <= list.clientWidth) return

                const row = list.getBoundingClientRect()
                const link = active.getBoundingClientRect()
                const padding = 6
                if (link.left < row.left + padding || link.right > row.right - padding) {
                        list.scrollBy({ left: (link.left + link.right - row.left - row.right) / 2 })
                }
        }, [current])

        return (
                <div ref={fragmentRoot} className="space-y-4 lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:items-start lg:gap-5 lg:space-y-0" onBlur={s.flush}>
                        {/* Phones: one row of section chips. Desktop: a side list. */}
                        <nav
                                aria-label={fa ? 'بخش‌های رفتار و پاسخ' : 'Behavior sections'}
                                className="sticky-under-header z-20 -mx-1 rounded-2xl border border-[var(--border-subtle)] bg-white/95 backdrop-blur-xl lg:top-24 lg:mx-0"
                        >
                                <ol ref={sectionList} className="scrollbar-none relative flex gap-1.5 overflow-x-auto p-1.5 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:p-2">
                                        <li ref={marker} aria-hidden="true" data-instant="" className="section-marker" />
                                        {sections.map((section) => (
                                                <li key={section.key} className="shrink-0">
                                                        <a
                                                                href={`#${section.key}`}
                                                                aria-current={current === section.key ? 'location' : undefined}
                                                                onClick={() => setPinned(section.key)}
                                                                className={cn(
                                                                        'relative z-[1] flex min-h-10 items-center gap-2 whitespace-nowrap rounded-xl px-3 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                                                                        current === section.key
                                                                                ? 'font-bold text-[var(--bg-base)]'
                                                                                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
                                                                )}
                                                        >
                                                                <span className="min-w-0 truncate lg:flex-1">{titles[section.key]}</span>
                                                                {section.filled !== undefined && (
                                                                        <span
                                                                                aria-hidden="true"
                                                                                className={cn('h-1.5 w-1.5 shrink-0 rounded-full', section.filled ? 'bg-emerald-500' : 'bg-black/15')}
                                                                        />
                                                                )}
                                                        </a>
                                                </li>
                                        ))}
                                </ol>
                        </nav>

                        <div className="min-w-0 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                        <AutoSaveStatus status={s.status} onRetry={s.flush} className="-ms-2.5" />
                                </div>
                                {s.error && <p role="alert" className="px-1 text-sm text-danger">{s.error}</p>}

                                <Section id="basics" title={titles.basics}>
                                        <div className="ui-switch-list overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
                                                <AgentActiveSwitch active={s.values.active} onChange={(v) => s.set('active', v)} instagramConnected={instagramConnected} />
                                        </div>
                                        <Subsection id="inputs" title={fa ? 'پیام صوتی و عکس مشتری' : 'Customer voice notes and images'}>
                                                <InputSwitches values={s.values} set={s.set} policy={modelPolicy} />
                                        </Subsection>
                                        <div className="border-t border-[var(--border-subtle)] pt-3.5">
                                                <ModelField value={s.values.model} onChange={(v) => s.set('model', v)} policy={modelPolicy} />
                                        </div>
                                </Section>

                                <Section id="start" title={titles.start} hint={fa ? 'اولین چیزی که مشتری در ویجت سایت و چت لینک می‌بیند.' : 'What a customer sees first on the site widget and the chat link.'}>
                                        <TextField
                                                id="start-welcome"
                                                label={fa ? 'پیام خوش‌آمد' : 'Welcome message'}
                                                value={s.values.welcomeMessage}
                                                onChange={(v) => s.set('welcomeMessage', v)}
                                                rows={3}
                                                maxLength={MESSAGE_LIMIT}
                                        />
                                        <CustomerFormField agentId={agent.id} initial={customerForm} />
                                </Section>

                                <Section id="handoff" title={titles.handoff} hint={tf('handoffDesc')}>
                                        <div
                                                role="group"
                                                aria-label={fa ? 'دریافت اطلاعات تماس هنگام ارجاع' : 'Contact details for handover'}
                                                aria-describedby="handoff-contact-help"
                                                className="rounded-2xl border border-[var(--border-subtle)] px-3.5 py-2.5"
                                        >
                                                <SwitchRow
                                                        label={fa ? 'اول نام و شمارهٔ مشتری را بگیر، بعد گفتگو را به من بسپار' : 'Collect the customer’s name and phone number before handing the chat over to me'}
                                                        checked={handoffContactRequired(config)}
                                                        onChange={(required) => setConfig({ ...config, requireHandoffContact: required })}
                                                />
                                                <div id="handoff-contact-help" className="space-y-1 text-xs leading-6 text-[var(--text-secondary)]">
                                                        <p>
                                                                <strong className="me-2 text-[var(--text-primary)]">{fa ? 'روشن' : 'On'}</strong>{' '}
                                                                {fa ? 'ایجنت صبر می‌کند تا نام و شمارهٔ مشتری را داشته باشد، بعد گفتگو را به شما می‌سپارد.' : 'The agent waits until it has the customer’s name and phone number, then hands the chat over to you.'}
                                                        </p>
                                                        <p>
                                                                <strong className="me-2 text-[var(--text-primary)]">{fa ? 'خاموش' : 'Off'}</strong>{' '}
                                                                {fa ? 'گفتگو همان لحظه به شما سپرده می‌شود. دادن نام و شماره اختیاری است.' : 'The chat is handed over to you right away. Sharing a name and phone number is optional.'}
                                                        </p>
                                                </div>
                                        </div>
                                        <TextField
                                                id="handoff-keywords"
                                                label={fa ? 'کلمه‌هایی که گفتگو را به شما می‌سپارند' : 'Words that hand the chat to you'}
                                                hint={tf('handoffKeywordsHint')}
                                                value={s.values.handoffKeywords}
                                                onChange={(v) => s.set('handoffKeywords', v)}
                                                placeholder={tf('handoffKeywordsPlaceholder')}
                                                single
                                        />
                                        <TextField
                                                id="handoff-message"
                                                label={fa ? 'پیامی که مشتری هنگام سپردن می‌بیند' : 'What the customer is told'}
                                                value={s.values.handoffMessage}
                                                onChange={(v) => s.set('handoffMessage', v)}
                                                placeholder={tf('handoffMessagePlaceholder')}
                                                rows={2}
                                                maxLength={MESSAGE_LIMIT}
                                        />
                                        <p className="rounded-xl bg-[var(--bg-base)] p-3 text-xs leading-6 text-[var(--text-secondary)]">
                                                {tf('longChatAutoHandoffHint', { threshold: longChatThreshold.toLocaleString(fa ? 'fa-IR' : 'en-US') })}
                                        </p>
                                        <HandoffDestinationRow destination={handoff} />
                                </Section>

                                <Section id="persona" title={titles.persona}>
                                        <TextField
                                                id="persona-personality"
                                                label={tf('personalityLabel')}
                                                hint={tf('personalityHint')}
                                                value={config.personality}
                                                onChange={(v) => setConfig({ ...config, personality: v })}
                                                placeholder={fa ? 'مثلاً: تو یک مشاور فروش صبور و حرفه‌ای هستی…' : 'e.g. You are a patient, professional sales consultant…'}
                                                rows={6}
                                                maxLength={4000}
                                        />
                                        <TextField
                                                id="persona-tone"
                                                label={tf('toneLabel')}
                                                hint={tf('toneHint')}
                                                value={config.tone}
                                                onChange={(v) => setConfig({ ...config, tone: v })}
                                                placeholder={fa ? 'مثلاً: لحن گرم و صمیمی، با «شما»…' : 'e.g. Warm and friendly, polite “you”…'}
                                                rows={4}
                                                maxLength={4000}
                                        />
                                        <NaturalConversationControls value={config.conversation} onChange={(conversation) => setConfig({ ...config, conversation })} />
                                        <Subsection id="format" title={tf('layerFormat')}>
                                                <FormatEditor config={config} onChange={setConfig} />
                                        </Subsection>
                                </Section>

                                <Section id="scope" title={titles.scope}>
                                        <div className="grid gap-4 sm:grid-cols-2">
                                                <ListEditor
                                                        id="scope-do"
                                                        label={tf('doSayLabel')}
                                                        hint={tf('doSayHint')}
                                                        items={config.doSay}
                                                        onChange={(items) => setConfig({ ...config, doSay: items })}
                                                        placeholder={fa ? 'مثلاً: اول نیاز مشتری را بپرس' : 'e.g. Ask what the customer needs first'}
                                                        positive
                                                />
                                                <ListEditor
                                                        id="scope-dont"
                                                        label={tf('dontSayLabel')}
                                                        hint={tf('dontSayHint')}
                                                        items={config.dontSay}
                                                        onChange={(items) => setConfig({ ...config, dontSay: items })}
                                                        placeholder={fa ? 'مثلاً: قیمت را حدس نزن' : 'e.g. Don’t guess prices'}
                                                        positive={false}
                                                />
                                        </div>
                                        <TextField
                                                id="fallback-behavior"
                                                label={fa ? 'وقتی جواب را نمی‌داند، چه کند' : 'What it does when it does not know'}
                                                hint={fa ? 'یک قاعده برای ایجنت، نه متن ثابت. نگذارید از خودش اطلاعات بسازد.' : 'A rule for the agent, not a fixed text. Don’t let it make things up.'}
                                                value={config.fallbackBehavior}
                                                onChange={(v) => setConfig({ ...config, fallbackBehavior: v })}
                                                placeholder={fa ? 'مثلاً: اگر محصولی در کاتالوگ نبود، صادقانه بگو و راه تماس بده…' : 'e.g. If a product is not in the catalog, say so honestly and offer a way to reach us…'}
                                                rows={4}
                                                maxLength={2000}
                                        />
                                        <Subsection id="examples" title={tf('layerQA')}>
                                                <QAEditor items={config.qaPairs} onChange={(items) => setConfig({ ...config, qaPairs: items })} />
                                        </Subsection>
                                </Section>

                                <Section id="fallback" title={titles.fallback}>
                                        <TextField
                                                id="fallback-message"
                                                label={fa ? 'پیام هنگام خطای فنی' : 'Message on a technical error'}
                                                hint={fa ? 'همین متن عیناً فرستاده می‌شود وقتی سرویس هوش مصنوعی جواب نمی‌دهد. اگر خالی باشد، متن پیش‌فرض ویجنت می‌رود.' : 'Sent word for word when the AI service does not answer. Left empty, Vigent’s default text goes out.'}
                                                value={s.values.fallbackMessage}
                                                onChange={(v) => s.set('fallbackMessage', v)}
                                                rows={2}
                                                maxLength={MESSAGE_LIMIT}
                                        />
                                </Section>
                        </div>

                </div>
        )
}

/**
 * The ink marker behind the current section's link slides to it (240ms) in
 * the phone's horizontal row and in the desktop's vertical list alike. It
 * lives inside the scrolling list, so it scrolls with the links.
 */
function useSectionMarker(
        list: RefObject<HTMLOListElement | null>,
        marker: RefObject<HTMLLIElement | null>,
        current: string,
) {
        useLayoutEffect(() => {
                const ol = list.current
                const el = marker.current
                if (!ol || !el) return
                const place = () => {
                        const link = ol.querySelector<HTMLAnchorElement>(`a[href="#${current}"]`)
                        if (!link) return
                        el.style.width = `${link.offsetWidth}px`
                        el.style.height = `${link.offsetHeight}px`
                        el.style.transform = `translate(${link.offsetLeft}px, ${link.offsetTop}px)`
                }
                place()
                // The first placement lands without travelling.
                const frame = requestAnimationFrame(() => el.removeAttribute('data-instant'))
                const resize = new ResizeObserver(place)
                resize.observe(ol)
                return () => {
                        cancelAnimationFrame(frame)
                        resize.disconnect()
                }
        }, [list, marker, current])
}

/** Follow the last section whose heading has reached the upper viewport. */
function useActiveSection(keys: SectionKey[]) {
        const [current, setCurrent] = useState<string>(keys[0])
        const joined = keys.join(',')
        useEffect(() => {
                const sections = joined.split(',').flatMap((id) => {
                        const section = document.getElementById(id)
                        return section ? [section] : []
                })
                const reversed = [...sections].reverse()
                let frame = 0
                function update() {
                        frame = 0
                        const atBottom = window.scrollY > 0 &&
                                window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2
                        const active = atBottom
                                ? reversed[0]
                                : reversed.find((section) => section.getBoundingClientRect().top <= window.innerHeight * 0.3)
                        if (active || sections[0]) setCurrent((active ?? sections[0]).id)
                }
                function scheduleUpdate() {
                        if (!frame) frame = requestAnimationFrame(update)
                }
                update()
                window.addEventListener('scroll', scheduleUpdate, { passive: true })
                window.addEventListener('resize', scheduleUpdate)
                return () => {
                        cancelAnimationFrame(frame)
                        window.removeEventListener('scroll', scheduleUpdate)
                        window.removeEventListener('resize', scheduleUpdate)
                }
        }, [joined])
        return current
}

function Section({ id, title, hint, children }: { id: string; title: string; hint?: string; children: ReactNode }) {
        return (
                <section id={id} aria-labelledby={`${id}-title`} className={cn(SECTION_SCROLL_MARGIN, 'spatial-surface space-y-4 rounded-card p-4 sm:p-6')}>
                        <div>
                                <h2 id={`${id}-title`} className="ui-h3">{title}</h2>
                                {hint && <p className="mt-1 text-xs leading-6 text-[var(--text-muted)]">{hint}</p>}
                        </div>
                        {children}
                </section>
        )
}

function Subsection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
        return (
                <div id={id} className={cn(SECTION_SCROLL_MARGIN, 'space-y-3 border-t border-[var(--border-subtle)] pt-3.5')}>
                        <h3 className="ui-field-label mb-0">{title}</h3>
                        {children}
                </div>
        )
}

/** A text field with its own label, hint and a counter near the limit. */
export function TextField({
        id,
        label,
        hint,
        value,
        onChange,
        placeholder,
        rows = 3,
        maxLength,
        single = false,
}: {
        id: string
        label: string
        hint?: string
        value: string
        onChange: (value: string) => void
        placeholder?: string
        rows?: number
        maxLength?: number
        single?: boolean
}) {
        const fa = useLocale() !== 'en'
        const near = maxLength !== undefined && value.length > maxLength * 0.8
        const hintId = hint ? `${id}-hint` : undefined
        return (
                <div>
                        <label htmlFor={id} className="ui-field-label">{label}</label>
                        {single ? (
                                <input id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} aria-describedby={hintId} className="input text-sm" />
                        ) : (
                                <AutoTextarea id={id} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} maxLength={maxLength} rows={rows} aria-describedby={hintId} className="input resize-none text-sm leading-7" />
                        )}
                        {(hint || near) && (
                                <div className="mt-1 flex items-start justify-between gap-3 text-xs text-[var(--text-muted)]">
                                        {hint ? <p id={hintId} className="leading-6">{hint}</p> : <span />}
                                        {near && (
                                                <span className="shrink-0 tabular-nums" aria-live="polite">
                                                        {fa ? `${value.length.toLocaleString('fa-IR')} از ${maxLength!.toLocaleString('fa-IR')}` : `${value.length} / ${maxLength}`}
                                                </span>
                                        )}
                                </div>
                        )}
                </div>
        )
}

export function ModelField({ value, onChange, policy }: { value: string; onChange: (value: string) => void; policy: ModelPolicy }) {
        const fa = useLocale() !== 'en'
        return (
                <div role="group" aria-labelledby="agent-model-label">
                        <span id="agent-model-label" className="ui-field-label">{fa ? 'مدل هوش مصنوعی' : 'AI model'}</span>
                        <ModelSelect
                                value={value}
                                onChange={onChange}
                                availableModels={policy.enabledModels}
                                trialModel={policy.trialModel}
                                isTrial={policy.plan === 'TRIAL'}
                                creditBalanceIRR={policy.creditBalanceIRR}
                                replyPricesIRR={policy.replyPricesIRR}
                        />
                </div>
        )
}

/**
 * The agent's on/off switch. Off silences the AI on every connection; on
 * Instagram the fixed scenarios keep running, so the note says so.
 */
export function AgentActiveSwitch({
        active,
        onChange,
        instagramConnected,
}: {
        active: boolean
        onChange: (value: boolean) => void
        instagramConnected: boolean
}) {
        const tf = useTranslations('agents.settingsForm')
        const ta = useTranslations('agents')
        return (
                <SwitchCard
                        icon={Power}
                        title={tf('agentActive')}
                        description={active ? tf('agentActiveHint') : instagramConnected ? tf('agentInactiveInstagramHint') : tf('agentInactiveHint')}
                        checked={active}
                        onChange={onChange}
                        enabledLabel={ta('active')}
                        disabledLabel={ta('inactive')}
                />
        )
}

export function InputSwitches({
        values,
        set,
        policy,
}: {
        values: AgentEditable
        set: <K extends keyof AgentEditable>(key: K, value: AgentEditable[K]) => void
        policy: ModelPolicy
}) {
        const fa = useLocale() !== 'en'
        const tf = useTranslations('agents.settingsForm')
        const ta = useTranslations('agents')
        return (
                <div className="ui-switch-list divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
                        <SwitchCard
                                id="input-voice"
                                icon={Mic}
                                title={tf('voiceInputEnabled')}
                                description={values.voiceInputEnabled
                                        ? tf('voiceInputEnabledActiveHint', { price: toman(policy.sttPricePerMinuteIRR, fa) })
                                        : values.voiceHandoffEnabled
                                                ? tf('voiceHandoffEnabledActiveHint')
                                                : tf('voiceInputEnabledHint')}
                                checked={values.voiceInputEnabled}
                                onChange={(v) => set('voiceInputEnabled', v)}
                                enabledLabel={ta('active')}
                                disabledLabel={ta('inactive')}
                        >
                                {!values.voiceInputEnabled && (
                                        <SwitchRow label={tf('voiceHandoffEnabled')} checked={values.voiceHandoffEnabled} onChange={(v) => set('voiceHandoffEnabled', v)} />
                                )}
                        </SwitchCard>
                        <SwitchCard
                                id="input-image"
                                icon={ImageIcon}
                                title={tf('imageInputEnabled')}
                                description={values.imageInputEnabled
                                        ? tf('imageInputEnabledActiveHint', { price: toman(policy.visionPricePerImageIRR, fa) })
                                        : tf('imageInputEnabledHint')}
                                checked={values.imageInputEnabled}
                                onChange={(v) => set('imageInputEnabled', v)}
                                enabledLabel={ta('active')}
                                disabledLabel={ta('inactive')}
                        />
                </div>
        )
}

/** A plain labelled switch row, for settings that need no description. */
export function SwitchRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
        return (
                <div className="flex min-h-11 items-center justify-between gap-4">
                        <span className={cn('text-[13px] leading-6', checked ? 'text-[var(--text-primary)]' : 'text-[var(--text-secondary)]')}>{label}</span>
                        <Switch checked={checked} onChange={onChange} aria-label={label} />
                </div>
        )
}

export function HandoffDestinationRow({ destination, compact = false }: { destination: HandoffDestination; compact?: boolean }) {
        const fa = useLocale() !== 'en'
        const ok = destination.pushDevices > 0
        const text = ok
                ? (fa
                        ? `اعلان گفتگوهای سپرده‌شده به ${destination.pushDevices.toLocaleString('fa-IR')} دستگاه شما می‌رسد.`
                        : `Handover alerts reach ${destination.pushDevices} ${destination.pushDevices === 1 ? 'device' : 'devices'} of yours.`)
                : (fa
                        ? 'اعلان روی هیچ دستگاهی روشن نیست؛ گفتگوهای سپرده‌شده فقط در صندوق گفتگوها دیده می‌شوند.'
                        : 'Notifications are not on for any device; handed-over chats only show in the inbox.')
        return (
                <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-2xl border px-3.5 py-2.5', ok ? 'border-[var(--border-subtle)] bg-[var(--bg-base)]' : 'border-amber-200 bg-amber-50 text-amber-950')}>
                        <BellRing className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <p className={cn('min-w-0 flex-1 leading-6', compact ? 'text-[12px]' : 'text-[13px]')}>{text}</p>
                        <Link href="/settings#notifications" className="inline-flex min-h-9 items-center gap-1 text-[12px] font-bold underline-offset-4 hover:underline">
                                {ok ? (fa ? 'تنظیم اعلان‌ها' : 'Notification settings') : (fa ? 'روشن کردن اعلان' : 'Turn on notifications')}
                                <ArrowLeft className="h-3.5 w-3.5 ltr:rotate-180" aria-hidden="true" />
                        </Link>
                </div>
        )
}

/**
 * The pre-chat customer form, set once here and written through to the site
 * widget and the chat link.
 */
function CustomerFormField({ agentId, initial }: { agentId: string; initial: CustomerFormState }) {
        const fa = useLocale() !== 'en'
        const router = useRouter()
        const [mode, setMode] = useState(initial.mode)
        const [message, setMessage] = useState(initial.message)
        const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')
        const [savedMessage, setSavedMessage] = useState(initial.message)

        async function save(nextMode: CustomerFormMode, nextMessage: string) {
                setState('saving')
                try {
                        const res = await fetch(`/api/agents/${agentId}/customer-form`, {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ mode: nextMode, message: nextMessage }),
                        })
                        if (!res.ok) throw new Error('SAVE_FAILED')
                        setSavedMessage(nextMessage)
                        setState('saved')
                        router.refresh()
                } catch {
                        setState('failed')
                }
        }

        const options: Array<{ key: CustomerFormMode; label: string; hint: string }> = [
                { key: 'off', label: fa ? 'خاموش' : 'Off', hint: fa ? 'گفتگو بی‌فرم شروع می‌شود؛ ایجنت هر وقت لازم شد شماره را می‌پرسد.' : 'Chats start without a form; the agent asks for a number when it needs one.' },
                { key: 'optional', label: fa ? 'اختیاری' : 'Optional', hint: fa ? 'فرم نام و شماره می‌آید ولی مشتری می‌تواند رد شود.' : 'A name and number form shows, and the customer can skip it.' },
                { key: 'required', label: fa ? 'اجباری' : 'Required', hint: fa ? 'تا نام و شماره ندهد گفتگو شروع نمی‌شود. بخشی از بازدیدکننده‌ها همین‌جا می‌روند.' : 'No chat until a name and number are given. Some visitors leave here.' },
        ]
        const active = options.find((option) => option.key === mode)
        const where = initial.connections.length
                ? initial.connections.map((c) => (c.key === 'widget' ? (fa ? 'ویجت سایت' : 'site widget') : (fa ? 'چت لینک' : 'chat link'))).join(fa ? ' و ' : ' and ')
                : null

        return (
                <div id="customer-form" tabIndex={-1} className="scroll-mt-[calc(max(0.75rem,env(safe-area-inset-top))+4rem)] space-y-3 lg:scroll-mt-4">
                        <div>
                                <span id="customer-form-label" className="ui-field-label">{fa ? 'فرم نام و شمارهٔ مشتری پیش از گفتگو' : 'Name and number form before the chat'}</span>
                                <div role="radiogroup" aria-labelledby="customer-form-label" className="ui-seg grid-cols-3">
                                        {options.map((option) => (
                                                <button
                                                        key={option.key}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={mode === option.key}
                                                        data-active={mode === option.key ? 'true' : undefined}
                                                        tabIndex={mode === option.key || (mode === 'mixed' && option.key === 'off') ? 0 : -1}
                                                        onClick={() => { setMode(option.key); void save(option.key, message) }}
                                                        onKeyDown={(event) => {
                                                                const index = options.findIndex((o) => o.key === option.key)
                                                                const step = event.key === 'ArrowLeft' ? (fa ? 1 : -1) : event.key === 'ArrowRight' ? (fa ? -1 : 1) : 0
                                                                if (!step) return
                                                                event.preventDefault()
                                                                const next = options[(index + step + options.length) % options.length]
                                                                setMode(next.key)
                                                                void save(next.key, message)
                                                                ;(event.currentTarget.parentElement?.children[options.indexOf(next)] as HTMLElement | undefined)?.focus()
                                                        }}
                                                        className="ui-seg-tab min-h-11 text-[13px]"
                                                >
                                                        {option.label}
                                                </button>
                                        ))}
                                </div>
                                <p className="mt-1.5 text-xs leading-6 text-[var(--text-muted)]">
                                        {mode === 'mixed'
                                                ? (fa ? 'الان هر اتصال تنظیم خودش را دارد. با انتخاب یکی، همه یکی می‌شوند.' : 'Each connection has its own setting today. Choosing one applies it to all.')
                                                : active?.hint}
                                        {where ? (fa ? ` اعمال روی: ${where}.` : ` Applies to: ${where}.`) : (fa ? ' هنوز ویجت یا چت لینکی وصل نیست.' : ' No widget or chat link is connected yet.')}
                                </p>
                        </div>
                        {mode !== 'off' && (
                                <div onBlur={() => { if (message !== savedMessage && mode !== 'mixed') void save(mode, message) }}>
                                        <TextField
                                                id="customer-form-message"
                                                label={fa ? 'متن بالای فرم' : 'Text above the form'}
                                                hint={fa ? 'اگر خالی بماند، متن پیش‌فرض نشان داده می‌شود.' : 'Left empty, the default text shows.'}
                                                value={message}
                                                onChange={setMessage}
                                                placeholder={fa ? 'مثلاً: برای اینکه بهتر راهنمایی‌تان کنیم، نام و شماره‌تان را بنویسید.' : 'e.g. So we can help you better, please leave your name and number.'}
                                                rows={2}
                                                maxLength={CUSTOMER_PROMPT_LIMIT}
                                        />
                                </div>
                        )}
                        <p aria-live="polite" className="min-h-5 text-xs">
                                {state === 'saving' && <span className="text-[var(--text-muted)]">{fa ? 'در حال ذخیره…' : 'Saving…'}</span>}
                                {state === 'saved' && <span className="text-success">{fa ? 'ذخیره شد' : 'Saved'}</span>}
                                {state === 'failed' && <span role="alert" className="text-danger">{fa ? 'ذخیره نشد. دوباره تلاش کنید.' : 'Not saved. Please try again.'}</span>}
                        </p>
                </div>
        )
}

function FormatEditor({ config, onChange }: { config: NormalizedPromptConfig; onChange: (c: NormalizedPromptConfig) => void }) {
        const t = useTranslations('agents.settingsForm')
        const fmt = config.format
        const setFmt = (patch: Partial<PromptFormatConfig>) => onChange({ ...config, format: { ...fmt, ...patch } })
        return (
                <div className="space-y-4">
                        <div>
                                <span id="format-length-label" className="ui-field-label">{t('formatLength')}</span>
                                <div role="radiogroup" aria-labelledby="format-length-label" className="ui-seg grid-cols-3 sm:max-w-sm">
                                        {(['short', 'medium', 'long'] as const).map((len) => (
                                                <button
                                                        key={len}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={fmt.length === len}
                                                        data-active={fmt.length === len ? 'true' : undefined}
                                                        onClick={() => setFmt({ length: len })}
                                                        className="ui-seg-tab min-h-11 text-[13px]"
                                                >
                                                        {t(`length_${len}`)}
                                                </button>
                                        ))}
                                </div>
                        </div>
                        <div className="grid gap-x-6 sm:grid-cols-2">
                                <SwitchRow label={t('fmt_bold')} checked={fmt.bold} onChange={(v) => setFmt({ bold: v })} />
                                <SwitchRow label={t('fmt_emoji')} checked={fmt.emoji} onChange={(v) => setFmt({ emoji: v })} />
                                <SwitchRow label={t('fmt_links')} checked={fmt.links} onChange={(v) => setFmt({ links: v })} />
                                <SwitchRow label={t('fmt_bullets')} checked={fmt.bullets} onChange={(v) => setFmt({ bullets: v })} />
                        </div>
                </div>
        )
}

function ListEditor({
        id,
        label,
        hint,
        items,
        onChange,
        placeholder,
        positive,
}: {
        id: string
        label: string
        hint: string
        items: string[]
        onChange: (items: string[]) => void
        placeholder: string
        positive: boolean
}) {
        const fa = useLocale() !== 'en'
        const [draft, setDraft] = useState('')
        const limit = PROMPT_SCOPE_RULE_LIMIT
        const limitReached = items.length >= limit
        function add() {
                const v = draft.trim()
                if (!v || limitReached) return
                onChange([...items, v])
                setDraft('')
        }
        return (
                <div>
                        <label htmlFor={id} className="ui-field-label">{label}</label>
                        <div className="flex gap-2">
                                <input
                                        id={id}
                                        value={draft}
                                        onChange={(e) => setDraft(e.target.value)}
                                        onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                        e.preventDefault()
                                                        add()
                                                }
                                        }}
                                        placeholder={placeholder}
                                        disabled={limitReached}
                                        className="input text-sm"
                                />
                                <button
                                        type="button"
                                        onClick={add}
                                        disabled={limitReached || !draft.trim()}
                                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-default)] text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:cursor-not-allowed disabled:opacity-40"
                                        aria-label={fa ? `افزودن به «${label}»` : `Add to “${label}”`}
                                >
                                        <Plus className="h-4 w-4" />
                                </button>
                        </div>
                        {items.length > 0 && (
                                <ul className="mt-2 space-y-1">
                                        {items.map((item, i) => (
                                                <li key={i} className="flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-muted)] ps-2.5 text-xs text-[var(--text-secondary)]">
                                                        <span className={positive ? 'text-success' : 'text-danger'} aria-hidden="true">{positive ? '✓' : '✕'}</span>
                                                        <span className="min-w-0 flex-1 py-1.5 [overflow-wrap:anywhere]">{item}</span>
                                                        <button
                                                                type="button"
                                                                onClick={() => onChange(items.filter((_, idx) => idx !== i))}
                                                                className="grid h-10 w-10 shrink-0 place-items-center rounded-lg text-[var(--text-muted)] transition-colors hover:text-danger focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                                aria-label={fa ? `حذف «${item}»` : `Remove “${item}”`}
                                                        >
                                                                <X className="h-3.5 w-3.5" />
                                                        </button>
                                                </li>
                                        ))}
                                </ul>
                        )}
                        <div className="mt-1 flex items-start justify-between gap-3 text-xs text-[var(--text-muted)]">
                                <p>{hint}</p>
                                <span className="shrink-0 tabular-nums" aria-live="polite">
                                        {fa ? `${items.length.toLocaleString('fa-IR')} از ${limit.toLocaleString('fa-IR')}` : `${items.length}/${limit}`}
                                </span>
                        </div>
                </div>
        )
}

const QA_LIMIT = 20

function QAEditor({ items, onChange }: { items: PromptQAPair[]; onChange: (items: PromptQAPair[]) => void }) {
        const t = useTranslations('agents.settingsForm')
        const fa = useLocale() !== 'en'
        const num = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
        // Examples read as a short exchange; the fields only appear while editing.
        const [editing, setEditing] = useState<number | null>(null)
        const full = items.length >= QA_LIMIT

        function add() {
                if (full) return
                onChange([...items, { question: '', answer: '' }])
                setEditing(items.length)
        }
        function update(i: number, patch: Partial<PromptQAPair>) {
                onChange(items.map((it, idx) => (idx === i ? { ...it, ...patch } : it)))
        }
        function remove(i: number) {
                onChange(items.filter((_, idx) => idx !== i))
                setEditing((current) => (current === null || current === i ? null : current > i ? current - 1 : current))
        }

        return (
                <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                <p className="text-[13px] font-bold text-[var(--text-primary)]">{fa ? 'نمونه‌های شما' : 'Your examples'}</p>
                                <span className="text-[12px] tabular-nums text-[var(--text-muted)]" aria-live="polite">
                                        {fa ? `${num(items.length)} از ${num(QA_LIMIT)}` : `${items.length} of ${QA_LIMIT}`}
                                </span>
                                <button
                                        type="button"
                                        onClick={add}
                                        disabled={full}
                                        className="spatial-press ms-auto inline-flex min-h-11 items-center gap-1.5 rounded-control border border-[var(--border-default)] bg-white px-3 text-[13px] font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-50"
                                >
                                        <Plus className="h-4 w-4" aria-hidden="true" />
                                        {fa ? 'نمونهٔ تازه' : 'New example'}
                                </button>
                        </div>

                        {items.length === 0 && (
                                <p className="rounded-xl border border-dashed border-[var(--border-default)] p-4 text-center text-xs text-[var(--text-muted)]">{t('qaEmpty')}</p>
                        )}

                        <div className="grid items-start gap-3 lg:grid-cols-2">
                                {items.map((item, i) => {
                                        const on = item.enabled !== false
                                        const label = `${t('qaPair')} ${num(i + 1)}`
                                        const open = editing === i || !item.question.trim() || !item.answer.trim()
                                        return (
                                                <div key={i} className="rounded-xl border border-[var(--border-subtle)] bg-white p-3">
                                                        <div className="flex items-center gap-2">
                                                                <span className="text-[12px] font-medium text-[var(--text-muted)]">{label}</span>
                                                                {!on && <span className="ui-chip">{fa ? 'خاموش' : 'Off'}</span>}
                                                                <span className="ms-auto flex items-center gap-1">
                                                                        {!open && (
                                                                                <button type="button" onClick={() => setEditing(i)} aria-label={fa ? `ویرایش ${label}` : `Edit ${label}`} className={ICON_BUTTON}>
                                                                                        <Pencil className="h-4 w-4" aria-hidden="true" />
                                                                                </button>
                                                                        )}
                                                                        <button type="button" onClick={() => remove(i)} aria-label={fa ? `حذف ${label}` : `Remove ${label}`} className={cn(ICON_BUTTON, 'hover:bg-red-50 hover:text-danger')}>
                                                                                <Trash2 className="h-4 w-4" aria-hidden="true" />
                                                                        </button>
                                                                        <Switch checked={on} onChange={(value) => update(i, { enabled: value })} aria-label={fa ? `استفاده از ${label}` : `Use ${label}`} />
                                                                </span>
                                                        </div>

                                                        {open ? (
                                                                <div className="mt-2.5 space-y-2.5">
                                                                        <label className="block">
                                                                                <span className="ui-field-label">{fa ? 'مشتری می‌پرسد' : 'Customer asks'}</span>
                                                                                <input value={item.question} onChange={(e) => update(i, { question: e.target.value })} maxLength={500} placeholder={t('qaQuestionPlaceholder')} className="input text-sm" />
                                                                        </label>
                                                                        <label className="block">
                                                                                <span className="ui-field-label">{fa ? 'ایجنت جواب می‌دهد' : 'Agent answers'}</span>
                                                                                <textarea value={item.answer} onChange={(e) => update(i, { answer: e.target.value })} rows={3} maxLength={2000} placeholder={t('qaAnswerPlaceholder')} className="input resize-none text-sm" />
                                                                        </label>
                                                                        {editing === i && item.question.trim() && item.answer.trim() && (
                                                                                <button type="button" onClick={() => setEditing(null)} className="inline-flex min-h-11 items-center rounded-control px-2 text-[13px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                                                                                        {fa ? 'بستن ویرایش' : 'Done editing'}
                                                                                </button>
                                                                        )}
                                                                </div>
                                                        ) : (
                                                                // dir="ltr" pins the sides as in every Vigent chat: customer right, agent left.
                                                                <div dir="ltr" className={`mt-2.5 flex flex-col gap-1.5 transition-opacity ${on ? '' : 'opacity-50'}`}>
                                                                        <p dir="auto" className="max-w-[88%] self-end whitespace-pre-wrap rounded-2xl rounded-ee-md bg-[var(--bg-muted)] px-3 py-2 text-[13px] leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]">{item.question}</p>
                                                                        <p dir="auto" className="max-w-[88%] self-start whitespace-pre-wrap rounded-2xl rounded-es-md border border-[var(--signal-border)] bg-white px-3 py-2 text-[13px] leading-6 text-[var(--text-primary)] [overflow-wrap:anywhere]">{item.answer}</p>
                                                                </div>
                                                        )}
                                                        {on && hasUnfilledPlaceholder(item.answer) && (
                                                                <p role="status" className="mt-2 text-[12px] leading-5 text-[var(--warn-ink)]">
                                                                        {fa
                                                                                ? 'این جواب یک جای‌خالی پرنشده دارد (مثل «[لینک]»). تا وقتی مقدار واقعی را به‌جایش ننویسید، ایجنت از این نمونه استفاده نمی‌کند.'
                                                                                : 'This answer has an unfilled slot (such as “[link]”). The agent does not use this example until you replace it with the real value.'}
                                                                </p>
                                                        )}
                                                </div>
                                        )
                                })}
                        </div>
                        <p className="ui-field-hint">
                                {fa
                                        ? 'نمونه‌ها فقط سبک جواب دادن را نشان می‌دهند. نمونهٔ خاموش ذخیره می‌ماند ولی ایجنت از آن استفاده نمی‌کند.'
                                        : 'Examples only show the answering style. A switched-off example stays saved but the agent does not use it.'}
                        </p>
                </div>
        )
}

const ICON_BUTTON = 'grid h-10 w-10 place-items-center rounded-control text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'
