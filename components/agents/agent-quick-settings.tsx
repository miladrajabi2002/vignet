'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { ArrowLeft, ChevronLeft, Lock, SlidersHorizontal } from 'lucide-react'
import { AutoSaveStatus } from '@/components/ui/auto-save-status'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { AGENT_MODELS, DEFAULT_MODEL, resolveModelAlias } from '@/lib/ai/models'
import type { PromptConversationConfig } from '@/lib/ai/prompt-builder'
import {
  AgentActiveSwitch,
  editableFrom,
  HandoffDestinationRow,
  InputSwitches,
  MESSAGE_LIMIT,
  TextField,
  type AgentSettingsData,
  type HandoffDestination,
  type ModelPolicy,
} from '@/components/agents/agent-settings-form'
import { useAgentSettings } from '@/components/agents/use-agent-settings'
import { cn } from '@/lib/utils'

type Choice<T extends string> = { value: T; fa: string; en: string }

const FORMALITY: Choice<PromptConversationConfig['formality']>[] = [
  { value: 'formal', fa: 'رسمی', en: 'Formal' },
  { value: 'balanced', fa: 'متعادل', en: 'Balanced' },
  { value: 'casual', fa: 'صمیمی', en: 'Friendly' },
]
const INITIATIVE: Choice<PromptConversationConfig['initiative']>[] = [
  { value: 'answer_only', fa: 'فقط جواب', en: 'Answer only' },
  { value: 'guided', fa: 'راهنمایی', en: 'Guide' },
  { value: 'proactive', fa: 'پیشنهاد فعال', en: 'Suggest' },
]
const EMPATHY: Choice<PromptConversationConfig['empathy']>[] = [
  { value: 'neutral', fa: 'راه‌حل‌محور', en: 'To the point' },
  { value: 'balanced', fa: 'متعادل', en: 'Balanced' },
  { value: 'warm', fa: 'گرم', en: 'Warm' },
]

/** One line that shows what each register sounds like, as in onboarding. */
const SAMPLE: Record<PromptConversationConfig['formality'], { fa: string; en: string }> = {
  formal: { fa: 'سلام، بله موجود است. کدام رنگ را می‌خواهید؟', en: 'Hello, yes, it is in stock. Which colour would you like?' },
  balanced: { fa: 'سلام، بله موجود است؛ کدوم رنگ رو ترجیح می‌دید؟', en: 'Hi, yes, it’s in stock. Which colour do you prefer?' },
  casual: { fa: 'سلام! بله موجوده، کدوم رنگ رو می‌خواید؟', en: 'Hi! Yep, it’s in stock. Which colour?' },
}

/**
 * The settings people change while testing, beside the test chat: on/off,
 * conversation style, model, welcome message, voice and photos. It saves by
 * itself, so the next test message already uses the change. Wide screens show
 * it as a column; smaller screens open it as a sheet (a dialog on tablets).
 */
export function AgentQuickSettings({
  agent,
  modelPolicy,
  instagramConnected,
  handoff,
}: {
  agent: AgentSettingsData
  modelPolicy: ModelPolicy
  instagramConnected: boolean
  handoff: HandoffDestination
}) {
  const fa = useLocale() !== 'en'
  const s = useAgentSettings(agent.id, editableFrom(agent), { saveFailed: fa ? 'ذخیره نشد. دوباره تلاش کنید.' : 'Not saved. Please try again.' })
  const [wide, setWide] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const query = window.matchMedia('(min-width: 1280px)')
    const sync = () => setWide(query.matches)
    sync()
    query.addEventListener('change', sync)
    return () => query.removeEventListener('change', sync)
  }, [])

  const conversation = s.values.promptConfig.conversation
  const setConversation = <K extends keyof PromptConversationConfig>(key: K, value: PromptConversationConfig[K]) =>
    s.set('promptConfig', { ...s.values.promptConfig, conversation: { ...conversation, [key]: value } })

  const isTrial = modelPolicy.plan === 'TRIAL'
  const defaultModel = isTrial ? modelPolicy.trialModel : DEFAULT_MODEL
  const modelId = s.values.model ? resolveModelAlias(s.values.model) : defaultModel
  const model = AGENT_MODELS.find((m) => m.id === modelId)
  const modelName = model ? (fa ? model.name : model.nameEn) : (fa ? 'پیش‌فرض' : 'Default')
  const toneName = FORMALITY.find((f) => f.value === conversation.formality)
  const nf = (n: number) => n.toLocaleString(fa ? 'fa-IR' : 'en-US')

  const body = (
    <div className="space-y-5" onBlur={s.flush}>
      <div className="ui-switch-list overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
        <AgentActiveSwitch active={s.values.active} onChange={(v) => s.set('active', v)} instagramConnected={instagramConnected} />
      </div>

      <Group title={fa ? 'سبک گفتگو' : 'Conversation style'}>
        <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-white p-3.5">
          <Segmented
            label={fa ? 'لحن' : 'Tone'}
            value={conversation.formality}
            options={FORMALITY.map((o) => ({ value: o.value, label: fa ? o.fa : o.en }))}
            onChange={(v) => setConversation('formality', v)}
          />
          <p className="rounded-xl rounded-ss-sm bg-[var(--bg-muted)] px-3 py-2 text-[12px] leading-6 text-[var(--text-secondary)]">
            «{fa ? SAMPLE[conversation.formality].fa : SAMPLE[conversation.formality].en}»
          </p>
          <Segmented
            label={fa ? 'پیش‌قدمی' : 'Initiative'}
            value={conversation.initiative}
            options={INITIATIVE.map((o) => ({ value: o.value, label: fa ? o.fa : o.en }))}
            onChange={(v) => setConversation('initiative', v)}
          />
          <Segmented
            label={fa ? 'همدلی' : 'Empathy'}
            value={conversation.empathy}
            options={EMPATHY.map((o) => ({ value: o.value, label: fa ? o.fa : o.en }))}
            onChange={(v) => setConversation('empathy', v)}
          />
        </div>
      </Group>

      <Group title={fa ? 'مدل هوش مصنوعی' : 'AI model'}>
        <div role="radiogroup" aria-label={fa ? 'مدل هوش مصنوعی' : 'AI model'} className="ui-seg grid-cols-2">
          {AGENT_MODELS.map((m) => {
            const on = modelId === m.id
            const allowed = isTrial ? m.id === modelPolicy.trialModel : modelPolicy.enabledModels.includes(m.id)
            const price = (modelPolicy.replyPricesIRR[m.id] ?? m.replyPriceIRR) / 10
            return (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={on}
                data-active={on ? 'true' : undefined}
                disabled={!allowed}
                title={!allowed ? (isTrial ? (fa ? 'در دورهٔ آزمایشی بسته است' : 'Locked on the trial') : (fa ? 'در پلن شما فعال نیست' : 'Not on your plan')) : undefined}
                // The default model is stored as '' so the agent keeps following the workspace default.
                onClick={() => allowed && s.set('model', m.id === DEFAULT_MODEL ? '' : m.id)}
                className="ui-seg-tab min-h-14 flex-col !gap-0.5 px-2 py-1.5 disabled:cursor-not-allowed disabled:opacity-45"
              >
                <span className="flex items-center gap-1 text-[13px] font-semibold">
                  {!allowed && <Lock className="h-3 w-3" aria-hidden="true" />}
                  {fa ? m.name : m.nameEn}
                </span>
                <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
                  {fa ? `${nf(price)} تومان هر پاسخ` : `${nf(price)} toman / reply`}
                </span>
              </button>
            )
          })}
        </div>
        {isTrial && (
          <p className="mt-2 text-[12px] leading-5 text-[var(--text-muted)]">
            {fa ? 'در دورهٔ آزمایشی فقط همین مدل فعال است.' : 'The trial runs on this model only.'}
          </p>
        )}
      </Group>

      <TextField
        id="quick-welcome"
        label={fa ? 'پیام خوش‌آمد' : 'Welcome message'}
        value={s.values.welcomeMessage}
        onChange={(v) => s.set('welcomeMessage', v)}
        placeholder={fa ? 'مثلاً: سلام! چطور می‌تونم کمکتون کنم؟' : 'e.g. Hi! How can I help?'}
        rows={2}
        maxLength={MESSAGE_LIMIT}
      />

      <Group title={fa ? 'ویس و عکس مشتری' : 'Customer voice and photos'}>
        <InputSwitches values={s.values} set={s.set} policy={modelPolicy} />
      </Group>

      {/* Only worth saying when handovers would go unnoticed. */}
      {handoff.pushDevices === 0 && <HandoffDestinationRow destination={handoff} compact />}

      {s.error && <p role="alert" className="text-sm text-danger">{s.error}</p>}

      <Link
        href={`/agents/${agent.id}/settings`}
        className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-base)] px-3.5 text-[13px] font-bold text-[var(--text-primary)] transition-colors hover:border-[var(--border-hover)]"
      >
        {fa ? 'همهٔ تنظیمات رفتار و پاسخ' : 'All behavior settings'}
        <ArrowLeft className="h-4 w-4 ltr:rotate-180" aria-hidden="true" />
      </Link>
    </div>
  )

  if (wide === null) return <div className="spatial-surface hidden min-h-40 rounded-card xl:block" aria-hidden="true" />

  if (wide) {
    return (
      <aside className="spatial-surface space-y-4 rounded-card p-4 xl:sticky xl:top-24" aria-label={fa ? 'تنظیمات سریع' : 'Quick settings'}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-[var(--text-primary)]">{fa ? 'تنظیمات سریع' : 'Quick settings'}</h2>
          <AutoSaveStatus status={s.status} onRetry={s.flush} className="-me-2.5" />
        </div>
        {body}
      </aside>
    )
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="spatial-surface spatial-press flex min-h-16 w-full items-center gap-3 rounded-card px-4 py-2.5 text-start"
      >
        <span className="relative grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--bg-muted)] text-[var(--text-primary)]">
          <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
          <span
            aria-hidden="true"
            className={cn('absolute -end-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-white', s.values.active ? 'bg-emerald-500' : 'bg-red-500')}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-[var(--text-primary)]">{fa ? 'تنظیمات سریع' : 'Quick settings'}</span>
          <span className="mt-0.5 block truncate text-[12px] text-[var(--text-secondary)]">
            {[
              s.values.active ? (fa ? 'روشن' : 'On') : (fa ? 'خاموش' : 'Off'),
              toneName ? (fa ? `لحن ${toneName.fa}` : `${toneName.en} tone`) : null,
              modelName,
            ].filter(Boolean).join(' · ')}
          </span>
        </span>
        <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-muted)] ltr:rotate-180" aria-hidden="true" />
      </button>
      <MobileBottomSheet
        open={open}
        title={fa ? 'تنظیمات سریع' : 'Quick settings'}
        closeLabel={fa ? 'بستن' : 'Close'}
        triggerRef={triggerRef}
        mobileOnly={false}
        onClose={() => { s.flush(); setOpen(false) }}
      >
        <div className="space-y-4 pb-2">
          <AutoSaveStatus status={s.status} onRetry={s.flush} className="-ms-1" />
          {body}
        </div>
      </MobileBottomSheet>
    </>
  )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 px-0.5 text-[12px] font-bold text-[var(--text-muted)]">{title}</h3>
      {children}
    </section>
  )
}

function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string }[]
  onChange: (value: T) => void
}) {
  const id = useId()
  return (
    <div>
      <span id={id} className="mb-1.5 block text-[12px] font-semibold text-[var(--text-secondary)]">{label}</span>
      <div role="radiogroup" aria-labelledby={id} className="ui-seg grid-cols-3">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={value === o.value}
            data-active={value === o.value ? 'true' : undefined}
            onClick={() => onChange(o.value)}
            className="ui-seg-tab min-h-10 px-1.5 text-[12px]"
          >
            <span className="truncate">{o.label}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
