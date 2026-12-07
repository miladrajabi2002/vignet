'use client'

import { AlertCircle } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

export type UploadVisualState = 'uploading' | 'done' | 'error'

/**
 * The one upload feel, shared by every upload surface (UploadDropzone rows,
 * ImageField, the Instagram media uploader).
 *
 * Uploading: a ring fills with the real XHR progress while an arrow inside
 * gently rises (it never claims progress the ring does not show). Done: the
 * ring closes in green, the arrow gives way to a check that draws itself and
 * one soft ring leaves the badge. Error: the ring turns red with an alert mark.
 *
 * Motion lives in app/ui-system.css (`.ui-upload*`): transform and opacity,
 * plus the ring's stroke offset; the app's curves; nothing bounces; reduced
 * motion keeps only the colour and the progress itself.
 */
export function UploadProgressBadge({
  state,
  progress,
  size = 40,
  tone = 'surface',
  className,
  label,
  still = false,
}: {
  state: UploadVisualState
  /** 0–100. */
  progress: number
  size?: number
  /** `surface`: on a white card. `scrim`: over a dark photo overlay. */
  tone?: 'surface' | 'scrim'
  className?: string
  /** Screen readers: what is uploading. */
  label?: string
  /** Show the state without playing it (media saved earlier, not just uploaded). */
  still?: boolean
}) {
  const stroke = size >= 36 ? 2.5 : 2
  const radius = (size - stroke) / 2
  const value = state === 'done' ? 100 : Math.max(0, Math.min(100, progress))
  return (
    <span
      className={cn('ui-upload', still && 'ui-upload--still', className)}
      data-state={state}
      data-tone={tone}
      style={{ width: size, height: size }}
      role={state === 'uploading' ? 'progressbar' : undefined}
      aria-valuenow={state === 'uploading' ? Math.round(value) : undefined}
      aria-valuemin={state === 'uploading' ? 0 : undefined}
      aria-valuemax={state === 'uploading' ? 100 : undefined}
      aria-label={state === 'uploading' ? label : undefined}
    >
      <svg className="ui-upload-ring" viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle className="ui-upload-track" cx={size / 2} cy={size / 2} r={radius} strokeWidth={stroke} fill="none" />
        <circle
          className="ui-upload-value"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          strokeWidth={stroke}
          fill="none"
          pathLength={100}
          strokeDasharray="100 100"
          style={{ strokeDashoffset: 100 - value }}
        />
      </svg>
      {state === 'uploading' && (
        <svg className="ui-upload-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 18V7" />
          <path d="m7 11 5-5 5 5" />
        </svg>
      )}
      {state === 'done' && (
        <svg className="ui-upload-done" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path className="ui-upload-check" pathLength={1} d="m6.5 12.5 3.5 3.5 7.5-8" />
        </svg>
      )}
      {state === 'error' && <AlertCircle className="ui-upload-alert" aria-hidden="true" />}
    </span>
  )
}
