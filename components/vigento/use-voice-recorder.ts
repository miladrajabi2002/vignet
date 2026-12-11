'use client'

/**
 * Short voice capture with a live waveform, for the Vigento composer.
 *  • start() takes the microphone, stop() hands the file to onDone, stop(true) discards it
 *  • the waveform is written straight onto the bars as --l (0–1) every ~80ms (no React
 *    render): newest level in the middle, older ones rippling outward (see VoiceWave)
 *  • levelRef: an element that gets the CSS variable --lvl (0–1) with the current loudness
 */
import { useCallback, useEffect, useRef, useState } from 'react'

type Session = {
  mr: MediaRecorder
  stream: MediaStream
  chunks: Blob[]
  cancelled: boolean
  startedAt: number
}

export type VoiceRecorderError = 'MIC_DENIED' | 'TOO_SHORT' | 'UNSUPPORTED'

/** Loudness (0–1, before scaling) below which the wave shows silence. */
const NOISE_GATE = 0.08

export function useVoiceRecorder({
  bars,
  onDone,
  onError,
}: {
  bars: number
  onDone: (audio: Blob, seconds: number) => void
  onError: (code: VoiceRecorderError) => void
}) {
  const [recording, setRecording] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const session = useRef<Session | null>(null)
  const starting = useRef(false)
  const levels = useRef<number[]>(Array(bars).fill(0))
  const barEls = useRef<(HTMLElement | null)[]>([])
  const levelEl = useRef<HTMLElement | null>(null)
  const meter = useRef<{ ctx: AudioContext; raf: number } | null>(null)
  const onDoneRef = useRef(onDone)
  const onErrorRef = useRef(onError)
  useEffect(() => {
    onDoneRef.current = onDone
    onErrorRef.current = onError
  }, [onDone, onError])

  const stopMeter = useCallback(() => {
    levelEl.current?.style.setProperty('--lvl', '0')
    if (!meter.current) return
    cancelAnimationFrame(meter.current.raf)
    void meter.current.ctx.close().catch(() => null)
    meter.current = null
  }, [])

  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext()
      // Safari starts a context made outside a tap suspended; the meter would sit flat.
      if (ctx.state === 'suspended') void ctx.resume().catch(() => null)
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 512
      ctx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Uint8Array(analyser.fftSize)
      let last = 0
      const tick = (t: number) => {
        if (!meter.current) return
        meter.current.raf = requestAnimationFrame(tick)
        if (t - last < 80) return
        last = t
        analyser.getByteTimeDomainData(buf)
        let sum = 0
        for (const v of buf) sum += ((v - 128) / 128) ** 2
        // Room noise below the gate stays flat, so silence reads as still dots.
        const raw = Math.min(1, Math.sqrt(sum / buf.length) * 4.5)
        const level = raw < NOISE_GATE ? 0 : (raw - NOISE_GATE) / (1 - NOISE_GATE)
        levels.current = [...levels.current.slice(1), level]
        // Quiet for the last few ticks → the wave breathes instead of twitching.
        const wave = barEls.current[0]?.parentElement
        if (wave) wave.toggleAttribute('data-silent', levels.current.slice(-6).every((l) => l < 0.04))
        // Symmetric: the newest level sits in the middle and older ones ripple
        // outward, a little smaller toward the edges.
        const mid = (bars - 1) / 2
        for (let i = 0; i < bars; i++) {
          const el = barEls.current[i]
          if (!el) continue
          const off = Math.abs(i - mid)
          const l = levels.current[bars - 1 - Math.round(off)] ?? 0
          el.style.setProperty('--l', (l * (1 - (off / (mid || 1)) * 0.5)).toFixed(3))
        }
        levelEl.current?.style.setProperty('--lvl', level.toFixed(3))
      }
      meter.current = { ctx, raf: requestAnimationFrame(tick) }
    } catch {
      /* recording works without the waveform too */
    }
  }, [bars])

  // The clock ticks once a second while recording.
  useEffect(() => {
    if (!recording) return
    const id = window.setInterval(() => {
      const s = session.current
      if (s) setSeconds(Math.floor((Date.now() - s.startedAt) / 1000))
    }, 250)
    return () => window.clearInterval(id)
  }, [recording])

  const start = useCallback(async () => {
    if (session.current) return true
    if (starting.current) return false
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      onErrorRef.current('UNSUPPORTED')
      return false
    }
    starting.current = true
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
      const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? ''
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
      const s: Session = { mr, stream, chunks: [], cancelled: false, startedAt: Date.now() }
      levels.current = Array(bars).fill(0)
      mr.ondataavailable = (e) => {
        if (e.data.size) s.chunks.push(e.data)
      }
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop())
        if (s.cancelled) return
        const blob = new Blob(s.chunks, { type: mr.mimeType || 'audio/webm' })
        if (blob.size < 2500) return void onErrorRef.current('TOO_SHORT')
        onDoneRef.current(blob, Math.round((Date.now() - s.startedAt) / 1000))
      }
      mr.start(250)
      session.current = s
      startMeter(stream)
      setSeconds(0)
      setRecording(true)
      navigator.vibrate?.(12)
      return true
    } catch {
      onErrorRef.current('MIC_DENIED')
      return false
    } finally {
      starting.current = false
    }
  }, [bars, startMeter])

  /** Ends the recording; `recording` turns false at once so a second call is harmless. */
  const stop = useCallback((cancel = false) => {
    const s = session.current
    if (!s) return
    session.current = null
    s.cancelled = cancel
    navigator.vibrate?.(cancel ? [10, 40, 10] : 8)
    stopMeter()
    setRecording(false)
    try {
      s.mr.stop()
    } catch {
      s.stream.getTracks().forEach((t) => t.stop())
    }
  }, [stopMeter])

  useEffect(() => () => {
    const s = session.current
    if (!s) return
    s.cancelled = true
    session.current = null
    stopMeter()
    try {
      s.mr.stop()
    } catch {
      s.stream.getTracks().forEach((t) => t.stop())
    }
  }, [stopMeter])

  const barRef = useCallback((i: number) => (el: HTMLElement | null) => {
    barEls.current[i] = el
  }, [])
  const levelRef = useCallback((el: HTMLElement | null) => {
    levelEl.current = el
  }, [])

  return {
    recording,
    seconds,
    start,
    stop,
    active: () => session.current !== null,
    elapsed: () => (session.current ? Date.now() - session.current.startedAt : 0),
    barRef,
    levelRef,
  }
}
