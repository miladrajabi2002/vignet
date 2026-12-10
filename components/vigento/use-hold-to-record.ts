'use client'

/**
 * The Vigento mic gesture on top of useVoiceRecorder, shared by every composer
 * that records like Vigento (Vigento itself and the agent test chat):
 *  • tap the mic = a locked recording (cancel | clock + wave | send)
 *  • hold = record until release; slide toward the field to cancel, up to lock
 *  • a release sooner than MIN_HOLD_MS, or a plain tap that never started, is
 *    reported as HOLD_HINT
 *  • a forgotten recording sends itself at MAX_RECORD_SECONDS
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useVoiceRecorder, type VoiceRecorderError } from '@/components/vigento/use-voice-recorder'

/** Holding longer than this starts a recording (the hold ring fills in the same time). */
const HOLD_MS = 280
/** Sliding up this far locks the recording. */
export const LOCK_PX = 72
/** Sliding toward the field this far cancels it (long enough that a wobble never does). */
const CANCEL_PX = 160
/** Releasing sooner than this cancels (probably held by mistake). */
const MIN_HOLD_MS = 700
/** Taking the mic took longer than this = the permission prompt was up; lock instead. */
const SLOW_START_MS = 700
export const MAX_RECORD_SECONDS = 120

export type HoldVoice = null | 'hold' | 'locked'
export type HoldToRecordError = VoiceRecorderError | 'HOLD_HINT'
type Gesture = { id: number; x0: number; y0: number; dir: 1 | -1; down: boolean; settled: boolean }

export function useHoldToRecord({
  bars,
  blocked = false,
  onAudio,
  onError,
  onBegin,
}: {
  bars: number
  /** No new recording may start (e.g. a reply is in flight). */
  blocked?: boolean
  onAudio: (audio: Blob, seconds: number) => void
  onError: (code: HoldToRecordError) => void
  /** A recording is about to start: blur the field, clear old errors. */
  onBegin?: () => void
}) {
  const onErrorRef = useRef(onError)
  const onBeginRef = useRef(onBegin)
  useEffect(() => {
    onErrorRef.current = onError
    onBeginRef.current = onBegin
  }, [onError, onBegin])

  const rec = useVoiceRecorder({ bars, onDone: onAudio, onError: (code) => onErrorRef.current(code) })
  const [voice, setVoiceState] = useState<HoldVoice>(null)
  const voiceRef = useRef<HoldVoice>(null)
  const setVoice = (v: HoldVoice) => {
    voiceRef.current = v
    setVoiceState(v)
  }
  const [drag, setDrag] = useState({ x: 0, y: 0, dir: -1 as 1 | -1 })
  const gesture = useRef<Gesture | null>(null)
  const held = useRef(false)
  const holdTimer = useRef<number | undefined>(undefined)
  const detach = useRef<(() => void) | null>(null)

  useEffect(
    () => () => {
      detach.current?.()
      window.clearTimeout(holdTimer.current)
    },
    [],
  )

  const cancelVoice = useCallback(
    (tooShort = false) => {
      if (gesture.current) gesture.current.settled = true
      if (rec.active()) rec.stop(true)
      setVoice(null)
      setDrag((d) => ({ ...d, x: 0, y: 0 }))
      if (tooShort) onErrorRef.current('HOLD_HINT')
    },
    [rec],
  )

  const beginVoice = useCallback(
    async (kind: 'hold' | 'locked') => {
      if (voiceRef.current && kind === 'locked') return
      onBeginRef.current?.()
      setDrag((d) => ({ ...d, x: 0, y: 0 }))
      setVoice(kind)
      const t0 = Date.now()
      const ok = await rec.start()
      if (!ok) {
        if (!rec.active()) setVoice(null)
        return
      }
      // Cancelled while the mic was being taken.
      if (voiceRef.current === null) return void rec.stop(true)
      if (voiceRef.current === 'hold' && !gesture.current?.down) {
        // The finger lifted before recording began: the permission prompt was up → lock; otherwise it was a tap.
        if (Date.now() - t0 > SLOW_START_MS) setVoice('locked')
        else cancelVoice(true)
      }
    },
    [rec, cancelVoice],
  )

  const finishVoice = useCallback(() => {
    rec.stop()
    setVoice(null)
    setDrag((d) => ({ ...d, x: 0, y: 0 }))
  }, [rec])

  // A forgotten locked recording sends itself at the limit.
  useEffect(() => {
    if (voice && rec.seconds >= MAX_RECORD_SECONDS) finishVoice()
  }, [voice, rec.seconds, finishVoice])

  const lockVoice = () => {
    if (gesture.current) gesture.current.settled = true
    setDrag((d) => ({ ...d, x: 0, y: 0 }))
    setVoice('locked')
    navigator.vibrate?.(12)
  }

  /** Pressing the mic: a short tap locks (in the caller's onClick), holding records until release. */
  const onMicDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || voiceRef.current || blocked) return
    held.current = false
    detach.current?.()
    const btn = e.currentTarget
    const box = btn.getBoundingClientRect()
    // Cancel = sliding toward the middle of the bar.
    const dir: 1 | -1 = box.left + box.width / 2 < window.innerWidth / 2 ? 1 : -1
    gesture.current = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dir, down: true, settled: false }
    btn.dataset.pressing = ''

    const move = (ev: PointerEvent) => {
      const g = gesture.current
      if (!g || ev.pointerId !== g.id) return
      const rawX = (ev.clientX - g.x0) * g.dir
      const rawY = g.y0 - ev.clientY
      if (!held.current) {
        if (Math.hypot(rawX, rawY) > 14) {
          window.clearTimeout(holdTimer.current)
          delete btn.dataset.pressing
        }
        return
      }
      if (g.settled || voiceRef.current !== 'hold') return
      const x = Math.max(0, rawX)
      const y = Math.max(0, rawY)
      if (y > x) {
        if (y >= LOCK_PX) return lockVoice()
        setDrag({ x: 0, y, dir: g.dir })
      } else {
        if (x >= CANCEL_PX) return cancelVoice()
        setDrag({ x, y: 0, dir: g.dir })
      }
    }
    const up = (ev: PointerEvent) => {
      const g = gesture.current
      if (!g || ev.pointerId !== g.id) return
      g.down = false
      window.clearTimeout(holdTimer.current)
      delete btn.dataset.pressing
      detach.current?.()
      const wasHeld = held.current
      window.setTimeout(() => (held.current = false))
      if (!wasHeld || g.settled || voiceRef.current !== 'hold') return
      setDrag((d) => ({ ...d, x: 0, y: 0 }))
      if (ev.type === 'pointercancel') return void setVoice('locked')
      if (!rec.active()) return
      if (rec.elapsed() < MIN_HOLD_MS) cancelVoice(true)
      else finishVoice()
    }
    // iOS turns a long press into a text selection (handles + loupe) on the
    // nearest selectable text — the hint and the note next to the composer — even
    // though the button itself is select-none. Lock selection page-wide while the
    // finger is down.
    const root = document.documentElement
    const noSelect = (ev: Event) => ev.preventDefault()
    root.dataset.vgHolding = ''
    window.getSelection()?.removeAllRanges()
    document.addEventListener('selectstart', noSelect)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
    detach.current = () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', up)
      document.removeEventListener('selectstart', noSelect)
      delete root.dataset.vgHolding
      detach.current = null
    }

    holdTimer.current = window.setTimeout(() => {
      held.current = true
      delete btn.dataset.pressing
      navigator.vibrate?.(12)
      void beginVoice('hold')
    }, HOLD_MS)
  }

  return {
    rec,
    voice,
    holding: voice === 'hold',
    locked: voice === 'locked',
    drag,
    /** 0–1: how far the finger has slid toward lock / cancel. */
    lockP: Math.min(1, drag.y / LOCK_PX),
    cancelP: Math.min(1, drag.x / CANCEL_PX),
    /** True right after a hold, whose release also fires a click the caller should ignore. */
    wasHeld: () => held.current,
    onMicDown,
    beginVoice,
    cancelVoice,
    finishVoice,
  }
}
