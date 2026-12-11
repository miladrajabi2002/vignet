'use client'

import {
	forwardRef,
	useCallback,
	useEffect,
	useImperativeHandle,
	useRef,
	useState,
	type CSSProperties,
	type PointerEventHandler,
	type ReactNode,
	type Ref,
} from 'react'
import { ChevronRight, ChevronUp, Loader2, Lock, Sparkles, Trash2, X } from '@/components/ui/icons'
// The send button keeps Lucide's line glyphs: the Solar Bold arrow and mic read as blobs at 18px.
import { ArrowUp, Mic, MicOff, Square } from 'lucide-react'
import { LOCK_PX, MAX_RECORD_SECONDS, useHoldToRecord } from '@/components/vigento/use-hold-to-record'
import { RecordingRing, VoiceWave } from '@/components/chat/voice-wave'
import { IconSwap } from '@/components/ui/icon-swap'
import { cn } from '@/lib/utils'

/**
 * THE shared message composer. Every surface with a message input uses this:
 * the chat-link page, the operator inbox, the agent test playground, and both
 * Vigento consoles. The web widget (vanilla JS, zero deps) mirrors the same
 * geometry in its own CSS — see COMPOSER_GEOMETRY below, which is the single
 * written contract both implementations follow.
 *
 * Design: a rounded pill wrapper containing an auto-growing textarea and one
 * circular send button carrying an up-arrow. Deliberately NOT included from
 * the reference mockup: the "+" attachment button and the model selector.
 *
 * Behaviour that is identical everywhere (it used to differ per surface):
 *   - Enter sends, Shift+Enter inserts a newline, IME composition never sends
 *   - the textarea auto-grows to a shared max height, then scrolls
 *   - the send button is disabled while empty or busy and shows a spinner
 *   - the row is pinned dir="ltr" so the send button is always on the visual
 *     RIGHT, while the textarea itself keeps the caller's text direction
 *   - 16px text on the textarea, which is what stops iOS Safari from zooming
 */

/** The geometry contract shared with the vanilla widget CSS in public/widget/loader.js. */
export const COMPOSER_GEOMETRY = {
	/** Send button diameter, px. */
	sendButtonSize: 40,
	/** Send icon stroke box, px. */
	sendIconSize: 18,
	/** Textarea min height, px (matches the button so the pill never jumps). */
	textareaMinHeight: 40,
	/** Textarea max height before it scrolls, px. */
	textareaMaxHeight: 132,
	/** Pill corner radius. */
	pillRadius: '1.5rem',
} as const

export interface ChatComposerHandle {
	focus: () => void
	/** Reset the measured height after the caller clears the value. */
	resetHeight: () => void
	/** Discard a recording in progress (e.g. the caller starts a new chat). */
	cancelVoice: () => void
}

/**
 * Voice input folded into the send button, recorded the way Vigento records:
 * empty field → mic. Tap = a locked recording (cancel | clock + wave | send);
 * hold = record until release, slide toward the field to cancel, up to lock.
 * The finished recording is transcribed (POST /api/voice/stt, charged to the
 * workspace's AI credit) and handed to onTranscript, which is expected to send it.
 */
/** Why a handed-off recording produced no message; shown in the capsule above the send button. */
export interface ChatComposerVoiceFailure {
	/** One short line, e.g. «متوجه نشدم، دوباره بگویید». */
	message: string
	/** The fault was ours: offer to send the same recording again (needs voice.retryLabel). */
	retryable?: boolean
}

export interface ChatComposerVoice {
	/** The transcript of the finished recording (via /api/voice/stt, signed-in pages). */
	onTranscript?: (text: string) => void
	/**
	 * Hand the finished recording to the caller instead of transcribing it
	 * here. Public pages use this: their chat route transcribes the audio on
	 * the business's credit (/api/voice/stt needs a signed-in user). While the
	 * returned promise is pending the composer shows the transcribing state, so
	 * resolve it once the words are known (the message then appears as text).
	 * Resolve with a failure when no words came: the composer shows it in a
	 * capsule above the send button instead of the caller adding a chat row.
	 */
	onAudio?: (audio: Blob) => void | Promise<void | ChatComposerVoiceFailure>
	/** The capsule's button that sends a failed recording again. */
	retryLabel?: string
	/** Aria label of the capsule's close button (shown with retry). */
	dismissLabel?: string
	/**
	 * MIC_DENIED, UNSUPPORTED, TOO_SHORT, HOLD_HINT (released too soon), EMPTY
	 * (nothing heard), or the STT route's error code (NO_CREDIT, AI_UNAVAILABLE,
	 * RATE_LIMIT, TOO_LARGE, STT_FAILED).
	 */
	onError?: (code: string) => void
	/** ISO-639-1 hint for the speech-to-text service. */
	language?: string
	/** Digits of the recording clock. */
	locale?: 'fa' | 'en'
	/** Aria label while the button is a mic. */
	recordLabel: string
	/** Aria label while a locked recording waits to be sent. */
	sendVoiceLabel: string
	/** Aria label of the button that discards a locked recording. */
	cancelLabel: string
	/** Status label while recording. */
	recordingLabel: string
	/** Hint while holding: slide toward the field to cancel. */
	slideCancelLabel: string
	/** Hint while holding: slide up to lock. */
	slideLockLabel: string
	/** Shown in place of the textarea while the speech is being transcribed. */
	transcribingLabel: string
}

const VOICE_BARS = 26

export interface ChatComposerProps {
	value: string
	onChange: (value: string) => void
	/** Called on Enter or send-button click. Never called while empty (and nothing attached) or busy. */
	onSend: () => void
	placeholder?: string
	/** Busy = a reply is in flight: spinner on the button, sending blocked. */
	busy?: boolean
	/** Hard-disable the whole composer (e.g. a lead form is still pending). */
	disabled?: boolean
	/** Something besides text is ready to send (e.g. attached products), so an empty field may send. */
	hasAttachment?: boolean
	maxLength?: number
	/** Text direction of the typed content. The control row stays LTR. */
	dir?: 'rtl' | 'ltr' | 'auto'
	/** Accessible label for the send button. */
	sendLabel: string
	/** Send button diameter in px. Defaults to the shared composer size. */
	sendButtonSize?: number
	/**
	 * Accessible name for the textarea. Pass this when the placeholder alone
	 * would not identify the field (a placeholder is not a reliable label).
	 */
	inputLabel?: string
	/** Optional controls placed before the send button. */
	leading?: ReactNode
	/** Turns the send button into a mic while the field is empty. */
	voice?: ChatComposerVoice
	/** Controls on the far side from the send button (the visual left), e.g. the operator's tools. */
	tools?: ReactNode
	/** Extra content rendered under the pill (hints, counters, errors). */
	footer?: ReactNode
	className?: string
	textareaClassName?: string
	autoFocus?: boolean
	name?: string
}

export const ChatComposer = forwardRef<ChatComposerHandle, ChatComposerProps>(
	function ChatComposer(
		{
			value,
			onChange,
			onSend,
			placeholder,
			busy = false,
			disabled = false,
			hasAttachment = false,
			maxLength,
			dir = 'auto',
			sendLabel,
			sendButtonSize = COMPOSER_GEOMETRY.sendButtonSize,
			inputLabel,
			leading,
			voice,
			tools,
			footer,
			className,
			textareaClassName,
			autoFocus,
			name,
		},
		ref,
	) {
		const textareaRef = useRef<HTMLTextAreaElement | null>(null)
		// Tracks IME composition (Persian/Chinese input methods): pressing Enter
		// to accept a candidate must not send the message.
		const composingRef = useRef(false)

		const resetHeight = useCallback(() => {
			const el = textareaRef.current
			if (!el) return
			el.style.height = 'auto'
			el.style.height = `${Math.min(el.scrollHeight, COMPOSER_GEOMETRY.textareaMaxHeight)}px`
		}, [])

		// Re-measure whenever the value changes, including when the caller clears
		// it after a send.
		useEffect(resetHeight, [value, resetHeight])

		const voiceRef = useRef(voice)
		useEffect(() => {
			voiceRef.current = voice
		}, [voice])
		const [transcribing, setTranscribing] = useState(false)
		const mounted = useRef(true)
		useEffect(() => {
			mounted.current = true
			return () => {
				mounted.current = false
			}
		}, [])

		// The failure capsule (owner's pick P2). A retryable one keeps its recording
		// and stays until it is used or closed; the rest fold away after 3.2s.
		const [notice, setNotice] = useState<{ id: number; message: string; audio?: Blob; leaving?: boolean } | null>(null)
		const noticeTimer = useRef<number | undefined>(undefined)
		useEffect(() => {
			const timer = noticeTimer
			return () => window.clearTimeout(timer.current)
		}, [])
		const clearNotice = useCallback(() => {
			window.clearTimeout(noticeTimer.current)
			setNotice(null)
		}, [])
		const dismissNotice = useCallback(() => {
			window.clearTimeout(noticeTimer.current)
			setNotice((n) => (n && !n.leaving ? { ...n, leaving: true } : n))
			noticeTimer.current = window.setTimeout(() => setNotice(null), 240)
		}, [])
		const showNotice = (failure: ChatComposerVoiceFailure, audio: Blob) => {
			window.clearTimeout(noticeTimer.current)
			const retry = failure.retryable && voiceRef.current?.retryLabel ? audio : undefined
			setNotice({ id: Date.now(), message: failure.message, audio: retry })
			if (!retry) noticeTimer.current = window.setTimeout(dismissNotice, 3200)
		}

		const transcribe = async (audio: Blob) => {
			const handOff = voiceRef.current?.onAudio
			setTranscribing(true)
			if (handOff) {
				let failure: ChatComposerVoiceFailure | void = undefined
				try {
					failure = await handOff(audio)
				} finally {
					if (mounted.current) setTranscribing(false)
				}
				if (failure && mounted.current) showNotice(failure, audio)
				return
			}
			try {
				const form = new FormData()
				form.append('audio', audio, `voice.${audio.type.includes('mp4') ? 'm4a' : 'webm'}`)
				const language = voiceRef.current?.language
				if (language) form.append('language', language)
				const res = await fetch('/api/voice/stt', { method: 'POST', body: form })
				const data = (await res.json().catch(() => ({}))) as { text?: string; error?: string }
				if (!mounted.current) return
				const text = data.text?.trim()
				if (!res.ok) voiceRef.current?.onError?.(data.error ?? 'STT_FAILED')
				else if (!text) voiceRef.current?.onError?.('EMPTY')
				else voiceRef.current?.onTranscript?.(text)
			} catch {
				if (mounted.current) voiceRef.current?.onError?.('STT_FAILED')
			} finally {
				if (mounted.current) setTranscribing(false)
			}
		}

		const hold = useHoldToRecord({
			bars: VOICE_BARS,
			blocked: busy || disabled || transcribing,
			onAudio: (audio) => void transcribe(audio),
			onError: (code) => voiceRef.current?.onError?.(code),
			onBegin: () => {
				textareaRef.current?.blur()
				clearNotice()
			},
		})
		const { rec, holding, locked, drag } = hold

		useImperativeHandle(ref, () => ({
			focus: () => textareaRef.current?.focus(),
			resetHeight,
			cancelVoice: () => hold.cancelVoice(),
		}))

		const hasContent = value.trim().length > 0 || hasAttachment
		const canSend = !busy && !disabled && hasContent
		const recording = hold.voice !== null
		// One button, three jobs: mic (empty, or held) → arrow (text, or a locked recording) → spinner.
		const mode: SendButtonMode = voice && (holding || (!recording && !hasContent && !busy)) ? 'mic' : 'send'
		const idleMic = mode === 'mic' && !recording

		const submit = () => {
			if (holding) return
			if (locked) return hold.finishVoice()
			if (mode === 'mic') {
				// Releasing after a hold also fires a click; ignore it.
				if (hold.wasHeld()) return
				return void hold.beginVoice('locked')
			}
			if (!canSend) return
			onSend()
		}
		const buttonLabel = locked ? voice!.sendVoiceLabel : mode === 'mic' ? voice!.recordLabel : sendLabel
		const numberLocale = voice?.locale === 'fa' ? 'fa-IR' : 'en-US'
		const clock = `${new Intl.NumberFormat(numberLocale).format(Math.floor(rec.seconds / 60))}:${new Intl.NumberFormat(numberLocale, { minimumIntegerDigits: 2 }).format(rec.seconds % 60)}`

		return (
			<div className={cn('w-full', className)}>
				{/* dir=ltr pins the send button to the visual right in every locale. */}
				<div
					dir="ltr"
					data-composer-pill=""
					className={cn(
						'relative flex items-end gap-2 border bg-white px-2 py-1.5 transition-colors',
						'border-black/[0.09] shadow-[var(--shadow-xs)]',
						'focus-within:border-black/25 focus-within:shadow-[0_0_0_3px_rgba(17,17,17,0.06)]',
						disabled && 'opacity-60',
					)}
					style={{ borderRadius: COMPOSER_GEOMETRY.pillRadius }}
				>
					{!recording && !transcribing && tools}
					{voice && holding && (
						// Lock hint above the button; it rises and darkens as the finger slides up.
						<span
							aria-hidden
							className={cn(
								'pointer-events-none absolute bottom-full right-2 mb-3 flex h-[54px] w-10 flex-col items-center justify-center gap-px rounded-full border bg-white shadow-[0_8px_20px_-10px_rgba(17,17,17,0.3)] transition-colors duration-press',
								hold.lockP > 0.6 ? 'border-[var(--accent-strong)] text-[var(--text-primary)]' : 'border-black/[0.09] text-[var(--text-muted)]',
							)}
							style={{ translate: `0 ${-hold.lockP * 12}px` }}
						>
							<Lock className="size-4" />
							<ChevronUp className="size-3.5" />
						</span>
					)}
					{voice && holding && (
						<div
							role="status"
							aria-label={voice.recordingLabel}
							className="pointer-events-none flex min-h-10 min-w-0 flex-1 items-center gap-3 px-2"
						>
							<span className="flex shrink-0 items-center gap-2">
								{/* Sliding to cancel turns the red dot into a bin that grows as the finger nears the end. */}
								<span className="relative grid size-5 place-items-center">
									<span className="grid place-items-center" style={{ opacity: Math.max(0, 1 - hold.cancelP * 2.2) }}>
										<span className="vg-rec-dot size-2.5 rounded-full bg-red-500" />
									</span>
									<Trash2
										aria-hidden
										className="absolute size-[18px] text-[var(--danger-ink)]"
										style={{ opacity: Math.min(1, Math.max(0, hold.cancelP * 2.2 - 0.6)), scale: String(0.7 + hold.cancelP * 0.5) }}
									/>
								</span>
								<span className="w-10 text-[15px] font-bold tabular-nums text-[var(--text-primary)]">{clock}</span>
							</span>
							<span
								dir="auto"
								className={cn(
									'flex min-w-0 flex-1 items-center justify-center gap-1 text-[15px] font-semibold transition-colors duration-press',
									hold.cancelP > 0.75 ? 'text-[var(--danger-ink)]' : 'text-[var(--text-muted)]',
								)}
								style={{ translate: `${drag.x * drag.dir * 0.6}px 0`, opacity: 1 - hold.cancelP * 0.6 }}
							>
								<ChevronRight className={cn('size-4 shrink-0', drag.dir < 0 && 'rotate-180')} />
								<span className="vg-slide-hint truncate">{hold.lockP > 0.15 ? voice.slideLockLabel : voice.slideCancelLabel}</span>
							</span>
						</div>
					)}
					{voice && locked && (
						<>
							<button
								type="button"
								onClick={() => hold.cancelVoice()}
								aria-label={voice.cancelLabel}
								title={voice.cancelLabel}
								className="spatial-press spatial-press--tight grid size-10 shrink-0 place-items-center rounded-full bg-[color-mix(in_srgb,var(--text-primary)_7%,transparent)] text-[var(--text-secondary)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black/40"
							>
								<X className="size-[18px]" />
							</button>
							<div role="status" aria-label={voice.recordingLabel} className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 px-1">
								<span className="vg-rec-dot size-2.5 shrink-0 rounded-full bg-red-500" />
								<span className="w-9 shrink-0 text-[15px] font-bold tabular-nums text-[var(--text-primary)]">{clock}</span>
								<VoiceWave bars={VOICE_BARS} barRef={rec.barRef} className="text-[var(--accent-strong)]" />
							</div>
						</>
					)}
					{voice && transcribing && (
						<div
							role="status"
							dir="auto"
							className="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 px-2 text-[15px] text-[var(--text-secondary)]"
						>
							<Sparkles className="size-4 shrink-0" />
							<span className="vg-slide-hint truncate font-semibold">{voice.transcribingLabel}</span>
						</div>
					)}
					<textarea
						ref={textareaRef}
						name={name}
						dir={dir}
						rows={1}
						value={value}
						disabled={disabled}
						hidden={Boolean(voice) && (recording || transcribing)}
						maxLength={maxLength}
						autoFocus={autoFocus}
						placeholder={placeholder}
						aria-label={inputLabel}
						enterKeyHint="send"
						onChange={(e) => {
							if (notice) dismissNotice()
							onChange(e.target.value)
						}}
						onCompositionStart={() => {
							composingRef.current = true
						}}
						onCompositionEnd={() => {
							composingRef.current = false
						}}
						onKeyDown={(e) => {
							if (e.key !== 'Enter' || e.shiftKey) return
							// `isComposing` covers browsers that fire keydown during IME.
							if (composingRef.current || e.nativeEvent.isComposing) return
							e.preventDefault()
							// Enter in an empty field never opens the mic; only the button records.
							if (mode === 'mic') return
							submit()
						}}
						className={cn(
							// 16px is intentional: anything smaller makes iOS Safari zoom
							// the page when the field takes focus.
							'min-w-0 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] leading-6',
							'text-[var(--text-primary)] placeholder:text-[color:color-mix(in_srgb,var(--text-secondary)_70%,transparent)]',
							'outline-none [scrollbar-width:thin]',
							textareaClassName,
						)}
						style={{
							minHeight: COMPOSER_GEOMETRY.textareaMinHeight,
							maxHeight: COMPOSER_GEOMETRY.textareaMaxHeight,
						}}
					/>
					{!recording && !transcribing && leading}
					{notice && (
						// Anchored over the send button (always on the visual right) and
						// growing toward the field. Not tied to `voice`: VOICE_DISABLED
						// removes the mic but its capsule must still say why.
						<div
							key={notice.id}
							role="status"
							aria-live="polite"
							className={cn(
								'vg-island absolute bottom-full right-1 z-20 mb-2.5 flex h-10 max-w-[calc(100%-0.5rem)] items-center gap-1.5 rounded-full bg-[rgba(17,17,17,0.94)] px-1.5 text-white',
								'shadow-[0_12px_30px_-12px_rgba(0,0,0,0.55),inset_0_0_0_1px_rgba(255,255,255,0.08)]',
								notice.leaving && 'vg-island-out',
							)}
						>
							{notice.audio && (
								<>
									<button
										type="button"
										onClick={dismissNotice}
										aria-label={voice?.dismissLabel}
										className="relative grid size-7 shrink-0 place-items-center rounded-full text-white/65 transition-colors hover:text-white before:absolute before:-inset-2 before:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-white/70"
									>
										<X className="size-4" />
									</button>
									<button
										type="button"
										disabled={busy || disabled || transcribing}
										onClick={() => {
											const audio = notice.audio
											clearNotice()
											if (audio) void transcribe(audio)
										}}
										className="spatial-press relative h-7 shrink-0 rounded-full bg-white px-3 text-[13px] font-bold text-[#111] before:absolute before:-inset-x-1 before:-inset-y-2 before:content-[''] disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white/70"
									>
										{voice?.retryLabel}
									</button>
								</>
							)}
							<span dir="auto" className="vg-island-text min-w-0 truncate px-1.5 text-[13px] font-semibold">
								{notice.message}
							</span>
							<span aria-hidden className="grid size-7 shrink-0 place-items-center rounded-full bg-white/[0.14]">
								<MicOff strokeWidth={2.25} className="size-[15px]" />
							</span>
						</div>
					)}
					<SendButton
						onClick={submit}
						busy={(busy && !recording) || transcribing}
						disabled={recording ? false : mode === 'send' ? !canSend : disabled || busy || transcribing}
						label={buttonLabel}
						size={sendButtonSize}
						mode={mode}
						buttonRef={holding ? rec.levelRef : undefined}
						onPointerDown={idleMic && !disabled ? hold.onMicDown : undefined}
						onContextMenu={voice ? (e) => e.preventDefault() : undefined}
						className={cn(
							voice && 'relative touch-none select-none [-webkit-touch-callout:none] data-[pressing]:scale-[0.97]',
							holding && 'z-10 scale-[1.15] shadow-[0_10px_28px_-8px_rgba(17,17,17,0.45)]',
						)}
						style={holding ? { translate: `${drag.x * drag.dir}px ${-Math.min(drag.y, LOCK_PX) * 0.4}px` } : undefined}
					>
						{holding ? (
							<span
								aria-hidden
								className="absolute -inset-2 -z-10 rounded-full bg-[color-mix(in_srgb,var(--accent-strong)_16%,transparent)] transition-[scale] duration-press ease-out"
								style={{ scale: 'calc(0.9 + var(--lvl, 0) * 0.7)' }}
							/>
						) : locked ? (
							<RecordingRing progress={rec.seconds / MAX_RECORD_SECONDS} />
						) : (
							idleMic && <span aria-hidden className="vg-hold-ring" />
						)}
					</SendButton>
				</div>
				{footer}
			</div>
		)
	},
)

export type SendButtonMode = 'send' | 'mic' | 'stop'

/**
 * The one send button. Same size, radius, icon, hover, active, disabled and
 * loading treatment on every surface — including the static channel previews,
 * so what an owner configures matches what a visitor sees.
 */
export function SendButton({
	mode = 'send',
	onClick,
	busy = false,
	disabled = false,
	label,
	type = 'button',
	size = COMPOSER_GEOMETRY.sendButtonSize,
	className,
	style,
	buttonRef,
	onPointerDown,
	onContextMenu,
	children,
}: {
	onClick?: () => void
	buttonRef?: Ref<HTMLButtonElement>
	onPointerDown?: PointerEventHandler<HTMLButtonElement>
	onContextMenu?: React.MouseEventHandler<HTMLButtonElement>
	/** Extra layers inside the button (the hold ring, the live level halo). */
	children?: ReactNode
	busy?: boolean
	disabled?: boolean
	label: string
	type?: 'button' | 'submit'
	size?: number
	className?: string
	style?: CSSProperties
	/** send = arrow, mic = start recording, stop = red stop square. */
	mode?: SendButtonMode
}) {
	const iconSize = Math.round(size * (COMPOSER_GEOMETRY.sendIconSize / COMPOSER_GEOMETRY.sendButtonSize))
	return (
		<button
			ref={buttonRef}
			type={type}
			// Hook for surfaces that recolour the send button (the chat link's brand colour) without touching the composer's other buttons.
			data-send-button=""
			onClick={onClick}
			onPointerDown={onPointerDown}
			onContextMenu={onContextMenu}
			disabled={disabled || busy}
			aria-label={label}
			title={label}
			className={cn(
				// Empty → faint; the first character brings it to full strength and the
				// arrow lifts 2px into place (180ms, ease-out), the same on every surface.
				'grid shrink-0 place-items-center rounded-full transition-[transform,background-color,opacity] duration-press ease-out',
				'bg-[var(--accent-strong)] text-white',
				'hover:enabled:bg-black active:enabled:scale-[0.96]',
				'disabled:cursor-not-allowed disabled:opacity-30',
				mode === 'stop' && 'bg-danger hover:enabled:bg-danger',
				'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black/40',
				className,
			)}
			style={{ width: size, height: size, ...style }}
		>
			{children}
			<span className={cn('grid place-items-center transition-transform duration-press ease-press motion-reduce:transition-none', disabled && !busy && mode === 'send' && 'translate-y-[2px]')}>
			{/* Arrow and spinner share one cell and swap through a deep scale, so
			    the button never changes shape while a reply is in flight. */}
			<IconSwap
				active={busy}
				idle={
					mode === 'stop' ? (
						<Square fill="currentColor" style={{ width: iconSize - 4, height: iconSize - 4 }} />
					) : (
						// Mic and arrow trade places as the field fills and empties.
						<IconSwap
							active={mode === 'send'}
							idle={<Mic strokeWidth={2.25} style={{ width: iconSize, height: iconSize }} />}
							done={<ArrowUp strokeWidth={2.5} style={{ width: iconSize, height: iconSize }} />}
						/>
					)
				}
				done={<Loader2 className="animate-spin motion-reduce:animate-none" style={{ width: iconSize, height: iconSize }} />}
			/>
			</span>
		</button>
	)
}
