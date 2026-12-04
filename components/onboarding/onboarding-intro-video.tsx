'use client'

import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { useIsPresent } from 'framer-motion'
import { Maximize, Minimize, Pause, Play, Volume2, VolumeX } from '@/components/ui/icons'
import { SetupFooter } from './setup-frame'
import styles from './onboarding-intro-video.module.css'

type SafariVideo = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

function formatTime(seconds: number, fa: boolean) {
  const whole = Math.floor(seconds)
  const time = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
  return fa ? time.replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : time
}

export function OnboardingIntroVideo({ fa, busy, onContinue }: {
  fa: boolean
  busy: boolean
  onContinue: () => void
}) {
  const video = useRef<HTMLVideoElement>(null)
  const player = useRef<HTMLDivElement>(null)
  const isPresent = useIsPresent()
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [finished, setFinished] = useState(false)
  const [failed, setFailed] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [duration, setDuration] = useState(0)
  const [currentTime, setCurrentTime] = useState(0)

  useEffect(() => {
    const media = video.current
    if (!isPresent || !media) return
    // The browser can read the poster and metadata before React hydrates.
    if (media.error) {
      setFailed(true)
      return
    }
    if (Number.isFinite(media.duration)) setDuration(media.duration)

    let active = true
    void media.play().catch((error: unknown) => {
      if (!active || !(error instanceof DOMException) || error.name !== 'NotAllowedError') return
      media.muted = true
      void media.play().catch(() => undefined)
    })
    return () => {
      active = false
      media.pause()
    }
  }, [isPresent])

  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement === player.current)
    document.addEventListener('fullscreenchange', updateFullscreen)
    return () => document.removeEventListener('fullscreenchange', updateFullscreen)
  }, [])

  function togglePlayback() {
    const media = video.current
    if (!media) return
    if (media.paused) void media.play().catch(() => undefined)
    else media.pause()
  }

  async function toggleFullscreen() {
    const frame = player.current
    if (!frame) return
    try {
      if (document.fullscreenElement === frame) await document.exitFullscreen()
      else if (document.fullscreenEnabled) await frame.requestFullscreen()
      else (video.current as SafariVideo | null)?.webkitEnterFullscreen?.()
    } catch {
      // Playback can continue inline if the browser declines fullscreen.
    }
  }

  const timeLabel = formatTime(currentTime, fa)
  const durationLabel = formatTime(duration, fa)
  const played = duration > 0 ? Math.min(100, currentTime / duration * 100) : 0
  const playbackLabel = playing ? (fa ? 'مکث ویدیو' : 'Pause video') : (fa ? 'پخش ویدیو' : 'Play video')
  const soundLabel = muted ? (fa ? 'روشن کردن صدا' : 'Unmute') : (fa ? 'بی‌صدا کردن' : 'Mute')
  const fullscreenLabel = fullscreen
    ? (fa ? 'خروج از تمام‌صفحه' : 'Exit fullscreen')
    : (fa ? 'تمام‌صفحه' : 'Fullscreen')

  return (
    <section className="flex min-h-0 flex-1 flex-col">
      <div className={styles.body}>
        <div className={styles.content}>
          <h1 data-step-focus tabIndex={-1} className={styles.title}>
            {fa ? 'با ویجنت آشنا شوید' : 'Meet Vigent'}
          </h1>
          <div ref={player} className={styles.player}>
            <div className={styles.screen}>
              <video
                ref={video}
                src="/media/onboarding/vigent-intro-fa.mp4"
                poster="/media/onboarding/vigent-intro-fa.jpg"
                className={styles.video}
                playsInline
                preload="metadata"
                lang="fa"
                aria-label={fa ? 'ویدیوی معرفی ویجنت' : 'Vigent introduction video in Persian'}
                onDurationChange={({ currentTarget }) => setDuration(Number.isFinite(currentTarget.duration) ? currentTarget.duration : 0)}
                onTimeUpdate={({ currentTarget }) => setCurrentTime(currentTarget.currentTime)}
                onVolumeChange={({ currentTarget }) => setMuted(currentTarget.muted)}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onEnded={() => {
                  setPlaying(false)
                  setFinished(true)
                }}
                onError={() => setFailed(true)}
              />
              {failed ? (
                <p role="status" className={styles.error}>
                  {fa ? 'ویدیو بارگیری نشد. می‌توانید راه‌اندازی را ادامه دهید.' : 'The video could not load. You can continue setup.'}
                </p>
              ) : (
                <>
                  <button
                    type="button"
                    className={styles.playbackButton}
                    data-playing={playing}
                    aria-label={playbackLabel}
                    onClick={togglePlayback}
                  >
                    <span className={styles.playbackIcon}>
                      {playing ? <Pause aria-hidden className="size-5 fill-current" /> : <Play aria-hidden className="size-5 fill-current" />}
                    </span>
                  </button>
                  <button
                    type="button"
                    className={`${styles.control} ${styles.fullscreenButton}`}
                    aria-label={fullscreenLabel}
                    title={fullscreenLabel}
                    disabled={!duration}
                    onClick={toggleFullscreen}
                  >
                    {fullscreen ? <Minimize aria-hidden className="size-4" /> : <Maximize aria-hidden className="size-4" />}
                  </button>
                  <button
                    type="button"
                    className={`${styles.control} ${styles.soundButton}`}
                    aria-label={soundLabel}
                    title={soundLabel}
                    onClick={() => {
                      const media = video.current
                      if (media) media.muted = !media.muted
                    }}
                  >
                    {muted ? <VolumeX aria-hidden className="size-4" /> : <Volume2 aria-hidden className="size-4" />}
                  </button>
                </>
              )}
            </div>
            {!failed && (
              <div className={styles.timeline} dir={fa ? 'rtl' : 'ltr'}>
                <span dir="ltr" aria-hidden>{timeLabel}</span>
                <input
                  type="range"
                  className={styles.scrubber}
                  style={{ '--played': `${played}%` } as CSSProperties}
                  min={0}
                  max={duration || 1}
                  step="any"
                  value={Math.min(currentTime, duration)}
                  disabled={!duration}
                  aria-label={fa ? 'زمان ویدیو' : 'Video timeline'}
                  aria-valuetext={fa ? `${timeLabel} از ${durationLabel}` : `${timeLabel} of ${durationLabel}`}
                  onChange={(event) => {
                    const media = video.current
                    if (!media) return
                    media.currentTime = event.currentTarget.valueAsNumber
                    setCurrentTime(media.currentTime)
                  }}
                />
                <span dir="ltr" aria-hidden>{durationLabel}</span>
              </div>
            )}
          </div>
        </div>
      </div>
      <SetupFooter>
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          data-primary={finished || failed}
          className={styles.continueButton}
          onClick={() => {
            video.current?.pause()
            onContinue()
          }}
        >
          {finished || failed ? (fa ? 'ادامه' : 'Continue') : (fa ? 'رد کردن ویدیو' : 'Skip video')}
        </button>
      </SetupFooter>
    </section>
  )
}
