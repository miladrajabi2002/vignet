'use client'

/* eslint-disable @next/next/no-img-element -- uploaded image previews. */

import { useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { ImagePlus, Trash2 } from '@/components/ui/icons'
import { UploadProgressBadge } from '@/components/ui/upload-progress'
import { cn } from '@/lib/utils'
import { uploadFileWithProgress } from '@/components/ui/upload-dropzone'

/** A single uploaded image (cover, logo): pick, preview, remove. */
export function ImageField({ label, value, onChange, wide = false }: { label: string; value: string; onChange: (value: string) => void; wide?: boolean }) {
  const fa = useLocale() !== 'en'
  const input = useRef<HTMLInputElement>(null)
  const [progress, setProgress] = useState<number | null>(null)
  const [error, setError] = useState('')

  async function upload(file: File) {
    setError('')
    setProgress(0)
    try {
      const body = new FormData()
      body.set('file', file)
      const { response, status } = await uploadFileWithProgress('/api/uploads/products', body, setProgress)
      const url = (response as { url?: string } | null)?.url
      if (status >= 400 || !url) throw new Error('upload')
      onChange(url)
    } catch {
      setError(fa ? 'آپلود نشد؛ JPG، PNG یا WebP تا چند مگابایت را امتحان کنید.' : 'Upload failed. Try a JPG, PNG or WebP of a few MB.')
    } finally {
      setProgress(null)
    }
  }

  return (
    <div className="min-w-0">
      <p className="mb-1.5 text-[13px] text-[var(--text-secondary)]">{label}</p>
      <div className={cn('relative grid place-items-center overflow-hidden rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--bg-base)]', wide ? 'aspect-[16/7]' : 'aspect-[16/7] sm:aspect-auto sm:h-full sm:min-h-[8.5rem]')}>
        {value ? (
          <>
            <img key={value} src={value} alt="" className={cn('ui-upload-reveal h-full w-full', wide ? 'object-cover' : 'object-contain p-3')} />
            <button type="button" onClick={() => onChange('')} aria-label={fa ? `حذف ${label}` : `Remove ${label.toLowerCase()}`} className="absolute end-2 top-2 grid h-10 w-10 place-items-center rounded-full bg-white/90 text-[var(--danger-ink)] shadow-sm transition-colors hover:bg-[var(--danger-tint)] active:bg-[var(--danger-tint)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
              <Trash2 className="h-4 w-4" />
            </button>
          </>
        ) : (
          <button type="button" onClick={() => input.current?.click()} disabled={progress != null} aria-busy={progress != null} className="flex min-h-11 flex-col items-center gap-1.5 p-4 text-[13px] text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:cursor-progress">
            {progress != null ? <UploadProgressBadge state="uploading" progress={progress} size={36} label={label} /> : <ImagePlus className="h-5 w-5" />}
            {progress != null ? <span className="tabular-nums">{fa ? `${Math.round(progress).toLocaleString('fa-IR')}٪` : `${Math.round(progress)}%`}</span> : fa ? `انتخاب ${label}` : `Choose ${label.toLowerCase()}`}
          </button>
        )}
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) void upload(file); event.target.value = '' }} />
      </div>
      {error && <p role="alert" className="mt-1 text-[12px] text-red-700">{error}</p>}
    </div>
  )
}
