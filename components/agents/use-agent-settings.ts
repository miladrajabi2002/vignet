'use client'

import { useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useAutoSave } from '@/lib/hooks/use-auto-save'
import { hasMeaningfulPromptConfig, type NormalizedPromptConfig } from '@/lib/ai/prompt-builder'

/** Every agent field the dashboard edits. Text fields hold '' for "empty". */
export interface AgentEditable {
  name: string
  model: string
  active: boolean
  welcomeMessage: string
  fallbackMessage: string
  handoffMessage: string
  handoffKeywords: string
  voiceInputEnabled: boolean
  voiceHandoffEnabled: boolean
  imageInputEnabled: boolean
  promptConfig: NormalizedPromptConfig
}

type Key = keyof AgentEditable

/** What the API takes for one field: empty text becomes null so it really clears. */
function toPayload(key: Key, value: AgentEditable[Key]): unknown {
  switch (key) {
    case 'welcomeMessage':
    case 'fallbackMessage':
    case 'handoffMessage':
      return (value as string).trim() ? value : null
    case 'handoffKeywords':
      // The Persian comma counts as a separator too.
      return (value as string).replaceAll('\u060c', ',').split(',').map((s) => s.trim()).filter(Boolean)
    case 'model':
      return value || null
    case 'promptConfig':
      return hasMeaningfulPromptConfig(value as NormalizedPromptConfig) ? value : null
    default:
      return value
  }
}

/** Fields whose change alters how the agent answers; the first such change in
 *  a visit snapshots the saved version first, so it can be restored. */
const BEHAVIOR: Key[] = ['promptConfig', 'model']

/**
 * Agent settings save by themselves, and only the fields that changed are
 * sent. A tab left open therefore never overwrites an edit made elsewhere in
 * a field it did not touch.
 */
export function useAgentSettings(agentId: string, initial: AgentEditable, options: { saveFailed: string }) {
  const router = useRouter()
  const [values, setValues] = useState(initial)
  const [error, setError] = useState('')
  const savedRef = useRef(initial)
  const snapshotRef = useRef<Promise<unknown> | null>(null)

  const nameMissing = values.name.trim().length === 0
  const auto = useAutoSave({
    value: values,
    valid: !nameMissing,
    delay: 900,
    save: async (next) => {
      const previous = savedRef.current
      const changed = (Object.keys(next) as Key[]).filter((key) => JSON.stringify(next[key]) !== JSON.stringify(previous[key]))
      if (changed.length === 0) return
      setError('')
      if (changed.some((key) => BEHAVIOR.includes(key)) && !snapshotRef.current) {
        const fa = document.documentElement.lang !== 'en'
        snapshotRef.current = fetch(`/api/agents/${agentId}/versions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ note: fa ? 'پیش از ویرایش' : 'Before editing' }),
        }).catch(() => null)
      }
      await snapshotRef.current
      const body = Object.fromEntries(changed.map((key) => [key, toPayload(key, next[key])]))
      try {
        const res = await fetch(`/api/agents/${agentId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        })
        if (!res.ok) throw new Error('SAVE_FAILED')
        savedRef.current = next
        router.refresh()
      } catch (cause) {
        setError(options.saveFailed)
        throw cause
      }
    },
  })

  function set<K extends Key>(key: K, value: AgentEditable[K]) {
    setValues((current) => ({ ...current, [key]: value }))
  }

  return { values, set, setValues, status: auto.status, flush: auto.flush, error, nameMissing }
}
