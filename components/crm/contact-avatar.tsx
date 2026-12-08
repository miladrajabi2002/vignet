'use client'

import { useEffect, useRef, useState } from 'react'
import { User } from '@/components/ui/icons'
import { cn } from '@/lib/utils'

const SIZES = {
  xs: { pixels: 24, frame: 'h-6 w-6', icon: 'h-3 w-3' },
  sm: { pixels: 36, frame: 'h-9 w-9', icon: 'h-4 w-4' },
  md: { pixels: 40, frame: 'h-10 w-10', icon: 'h-5 w-5' },
  lg: { pixels: 56, frame: 'h-14 w-14', icon: 'h-7 w-7' },
} as const

export function ContactAvatar({
  src,
  fallbackSrc,
  alt,
  size = 'sm',
  loading = 'lazy',
  className,
  letter,
}: {
  src?: string | null
  fallbackSrc?: string | null
  alt: string
  size?: keyof typeof SIZES
  loading?: 'eager' | 'lazy'
  className?: string
  /** No picture: a letter in this visitor's own colour instead of the grey person. */
  letter?: { initial: string; tone: { bg: string; fg: string } } | null
}) {
  const [broken, setBroken] = useState(false)
  const [usingFallback, setUsingFallback] = useState(false)
  const dimensions = SIZES[size]
  const imgRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    setBroken(false)
    setUsingFallback(false)
  }, [fallbackSrc, src])

  const activeSrc = usingFallback || !src ? fallbackSrc ?? src : src

  // A picture that failed before hydration never reaches onError (React was
  // not listening yet), which left the browser's broken-image box and its alt
  // text in the circle. Check once mounted and take the same fallback path.
  useEffect(() => {
    const img = imgRef.current
    if (!img || !img.complete || img.naturalWidth > 0) return
    if (!usingFallback && fallbackSrc && fallbackSrc !== activeSrc) setUsingFallback(true)
    else setBroken(true)
  }, [activeSrc, fallbackSrc, usingFallback])

  if (activeSrc && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        ref={imgRef}
        src={activeSrc}
        alt={alt}
        width={dimensions.pixels}
        height={dimensions.pixels}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => {
          if (!usingFallback && fallbackSrc && fallbackSrc !== activeSrc) {
            setUsingFallback(true)
            return
          }
          setBroken(true)
        }}
        className={cn(
          dimensions.frame,
          // overflow + no text: a broken picture can never spill its alt text.
          'shrink-0 overflow-hidden rounded-full border border-[var(--border-default)] bg-[var(--bg-muted)] object-cover text-[12px]',
          className,
        )}
      />
    )
  }

  if (letter) {
    return (
      <span
        role="img"
        aria-label={alt}
        className={cn(dimensions.frame, 'inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold', size === 'lg' ? 'text-[22px]' : size === 'xs' ? 'text-[12px]' : 'text-[15px]', className)}
        style={{ backgroundColor: letter.tone.bg, color: letter.tone.fg }}
      >
        {letter.initial}
      </span>
    )
  }

  return (
    <span
      role="img"
      aria-label={alt}
      className={cn(
        dimensions.frame,
        'inline-flex shrink-0 items-center justify-center rounded-full border border-[var(--border-default)] text-[var(--text-secondary)]',
        className,
      )}
    >
      <User className={dimensions.icon} aria-hidden="true" />
    </span>
  )
}
