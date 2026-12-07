'use client'

import {
        useState,
        useRef,
        useMemo,
        useEffect,
        type FormEvent,
        type KeyboardEvent,
        type UIEvent,
} from 'react'
import { useRouter } from 'next/navigation'
import { useUnsavedChangesGuard } from '@/lib/hooks/use-unsaved-changes-guard'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import {
        X,
        Plus,
        Bot,
        MessageCircle,
        MessageSquare,
        Circle,
        Send,
        Sparkles,
        ImagePlus,
        KeyRound,
        Tag,
        Search,
        ChevronDown,
        Zap,
        AlertCircle,
        AlertTriangle,
        Check,
        ArrowUp,
        ArrowDown,
        Trash2,
        Type,
        ShoppingBag,
        Layers,
        Shield,
        Mic,
        Film,
        Link2,
        Clock,
        Eye,
        ChevronLeft,
        MousePointerClick,
        type LucideIcon,
} from '@/components/ui/icons'
import { SearchLine } from '@/components/ui/search-field-icon'
import { Spinner } from '@/components/ui/spinner'
import { UploadProgressBadge } from '@/components/ui/upload-progress'
import { uploadFileWithProgress } from '@/components/ui/upload-dropzone'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { Switch } from '@/components/ui/switch'
import { SAVED_BEAT_MS, SaveButton, useSaveState } from '@/components/ui/save-button'
import { IphonePreview, type CommentPreviewView } from '@/components/instagram/iphone-preview'
import type { MediaItem } from '@/components/instagram/media-uploader'
import { PageHeader } from '@/components/dashboard/page-header'
import { SectionChips } from '@/components/ui/section-chips'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import {
        type Automation,
        type AutomationType,
        type MatchMode,
        type ReplyMode,
        type GateMode,
        type QuickReplyButton,
        type AutomationMessage,
        type MessageType,
        type AutomationTrigger,
        type AutomationAction,
        MATCH_MODE_DESC,
        newMessageId,
} from '@/components/instagram/types'
import { parseInstagramPostReferences } from '@/lib/instagram/post-reference'
import {
        DEFAULT_OPENER_BUTTON,
        DEFAULT_OPENER_TEXT,
        IG_BUTTON_TEXT_LIMIT,
        IG_BUTTON_TITLE_LIMIT,
        fitsOnePrivateReply,
} from '@/lib/instagram/comment-opener'
import {
        IG_BUTTONS_PER_MESSAGE,
        IG_SINGLE_TEXT_LIMIT,
        igKeyTextLimit,
        isValidButtonUrl,
        normalizeButtonUrl,
} from '@/lib/instagram/limits'
import { InstagramGlyph } from '@/components/marketing/social-links'
import { igPickedPostSrc, igProxySrc } from '@/lib/instagram/media-proxy'
import { ProductImage } from '@/components/products/product-image'
import {
        InstagramMediaPicker,
        type InstagramMediaItem,
} from '@/components/instagram/media-picker'
import { buttonClass, DANGER_ICON_BUTTON, DANGER_QUIET_TONE } from '@/components/ui/button-styles'
import { SegmentIndicator } from '@/components/ui/segment-indicator'

// These tools are only shown after the operator chooses a media/voice action.
// Keep them out of the initial form chunk without removing any capability.
const MediaUploader = dynamic(
        () => import('@/components/instagram/media-uploader').then((module) => module.MediaUploader),
        { loading: () => <Skeleton className="h-24 rounded-2xl" /> },
)
const VoiceRecorder = dynamic(
        () => import('@/components/instagram/voice-recorder').then((module) => module.VoiceRecorder),
        { loading: () => <Skeleton className="h-12 rounded-xl" /> },
)

// ── Internal flat form state ────────────────────────────────────────────
type PostFilter = 'ANY' | 'SPECIFIC'
type KeywordFilter = 'ANY' | 'SPECIFIC'

/** Preview snapshot of a media picked from the page (thumbnail + meta). */
interface MediaSnapshot {
        id: string
        kind: 'POST' | 'STORY'
        mediaType: string
        mediaUrl?: string
        permalink?: string
        caption?: string
        timestamp: string
        expiresAt?: string
}

interface FormState {
        name: string
        active: boolean
        priority: number
        // Trigger
        keywords: string[]
        matchMode: MatchMode
        /** Unified media scope — posts AND stories in ONE optional field:
         *  ANY = run on every post/story, SPECIFIC = only the picked media. */
        mediaFilter: PostFilter
        postIdsText: string
        keywordFilter: KeywordFilter
        // Visual picker selections (thumbnails + ids kept in sync with postIdsText)
        postSnapshots: MediaSnapshot[]
        storySnapshots: MediaSnapshot[]
        // Action
        replyMode: ReplyMode
        messages: AutomationMessage[]
        // Comment funnel
        dmOnComment: boolean
        // COMMENT + dmOnComment: short public replies on the comment itself
        // (e.g. «تو دایرکت فرستادم 🌟») so the comment isn't left unanswered.
        // Up to 3 variants — the engine posts ONE at random per comment.
        commentAckEnabled: boolean
        commentAckTexts: string[]
        // COMMENT + dmOnComment: the opening button message. Empty = defaults.
        dmOpenerText: string
        dmOpenerButton: string
        // Follow gate (collapsed by default)
        followGate: boolean
        gateMode: GateMode
        gateButtonType: 'button' | 'quick_reply'
        gatePrompt: string
        gateQuickReply: string
        gateConfirmKeyword: string
        contentText: string
}

function toFormState(a: Automation | undefined, type: AutomationType): FormState {
        // For NEW scenarios, default the keyword filter to SPECIFIC so the user
        // is prompted to enter keywords right away. For EXISTING scenarios,
        // infer the filter from the stored keywords (ANY when empty, SPECIFIC
        // otherwise) so editing older rows round-trips correctly.
        const keywordFilter: KeywordFilter =
                a === undefined
                        ? 'SPECIFIC'
                        : (a?.trigger.keywords?.length ?? 0) > 0
                                ? 'SPECIFIC'
                                : 'ANY'
        // LEGACY FIX (v3.1): older builds mapped the comment "ارسال در دایرکت"
        // option to replyMode SILENT + dmOnComment true — which the engine then
        // skipped as silent, so the funnel never delivered anything. When
        // editing such a row, surface it as what it was meant to be: a STATIC
        // comment→DM sequence.
        const legacyCommentDm = type === 'COMMENT' && a?.action.dmOnComment === true
        const storedReplyMode = a?.action.replyMode ?? defaultReplyMode(type)
        const effectiveReplyMode =
                legacyCommentDm && storedReplyMode === 'SILENT' ? 'STATIC' : storedReplyMode
        // Legacy comment→DM rows stored the DM body in `contentText` (the old
        // single-textarea UI) — seed it into the builder so nothing is lost.
        let seededMessages: AutomationMessage[] = a?.action.messages?.length
                ? a.action.messages.map(normalizeMessage)
                : type === 'COMMENT'
                        ? [emptyTextMessage()]
                        : []
        if (legacyCommentDm && !a?.action.messages?.length) {
                const legacyBody = a?.action.contentText || a?.action.replyText || ''
                if (legacyBody) seededMessages = [{ id: newMessageId(), type: 'TEXT', text: legacyBody }]
        }
        const base: FormState = {
                name: a?.name ?? '',
                active: a?.active ?? true,
                priority: a?.priority ?? 0,
                keywords: a?.trigger.keywords ?? [],
                matchMode: a?.trigger.matchMode ?? 'CONTAINS',
                // Unified media field: SPECIFIC when the stored trigger pins
                // posts (COMMENT) or stories (STORY); otherwise ANY. Old rows
                // with keyword-scoped stories keep their behavior via the
                // separate keyword filter (KEYWORD is derived on save).
                mediaFilter:
                        (a?.trigger.postIds?.length ?? 0) > 0 ||
                        (type === 'STORY' && a?.trigger.storyScope === 'SPECIFIC_STORY')
                                ? 'SPECIFIC'
                                : 'ANY',
                postIdsText: (a?.trigger.postIds ?? []).join(', '),
                // Visual picker selections — snapshots round-trip through the
                // saved trigger JSON so the edit view shows the same thumbnails.
                postSnapshots: (a?.trigger.mediaSnapshots ?? []).filter((s) => s.kind === 'POST'),
                storySnapshots: (a?.trigger.mediaSnapshots ?? []).filter((s) => s.kind === 'STORY'),
                keywordFilter,
                replyMode: effectiveReplyMode,
                messages: seededMessages,
                dmOnComment: a?.action.dmOnComment ?? false,
                // New COMMENT funnels default the public comment-ack ON (with the
                // default text) — the #1 operator complaint was comments left
                // unanswered while the reply went to DM. Existing rows keep their
                // stored value (absent field → OFF) so nothing changes until the
                // operator opts in.
                commentAckEnabled: a ? a.action.commentAckEnabled === true : true,
                commentAckTexts: a
                        ? normalizeAckTexts(
                                  a.action.commentAckTexts ??
                                          (a.action.commentAckText ? [a.action.commentAckText] : []),
                          )
                        : [...DEFAULT_COMMENT_ACK_TEXTS],
                dmOpenerText: a?.action.dmOpenerText ?? '',
                dmOpenerButton: a?.action.dmOpenerButton ?? '',
                followGate: a?.action.followGate ?? false,
                gateMode: a?.action.gateMode ?? 'SOFT',
                gateButtonType: a?.action.gateButtonType ?? 'button',
                gatePrompt: a?.action.gatePrompt ?? '',
                gateQuickReply: a?.action.gateQuickReply ?? '',
                gateConfirmKeyword: a?.action.gateConfirmKeyword ?? '',
                contentText: a?.action.contentText ?? '',
        }
        return base
}

function defaultReplyMode(type: AutomationType): ReplyMode {
        if (type === 'COMMENT') return 'MULTI_MESSAGE'
        return 'AI'
}

function emptyTextMessage(): AutomationMessage {
        return { id: newMessageId(), type: 'TEXT', text: '' }
}

/** Adds comma/newline-separated keywords from `raw`, skipping duplicates. */
function mergeKeywords(keywords: string[], raw: string): string[] {
        const next = keywords.slice()
        for (const piece of raw.split(/[,\n]/)) {
                const p = piece.trim()
                if (p && !next.includes(p)) next.push(p)
        }
        return next
}

/** A message the engine can actually deliver (not an empty draft card). */
function hasMessageContent(m: AutomationMessage): boolean {
        return Boolean(
                m.text.trim() ||
                m.mediaUrl ||
                m.productId ||
                (m.productIds && m.productIds.length > 0) ||
                (m.buttons && m.buttons.some((b) => b.title.trim())),
        )
}

/** A key opens a link only inside the bubble — reply chips carry text alone. */
function isLinkButton(m: AutomationMessage, b: QuickReplyButton): boolean {
        return m.buttonType !== 'quick_reply' && b.url !== undefined
}

/**
 * Why Instagram would cut or refuse this message as written; null when it can
 * be sent. The save action stays closed until every message passes.
 */
function messageProblem(m: AutomationMessage): string | null {
        const over = (limit: number) =>
                `${m.text.length.toLocaleString('fa-IR')} کاراکتر است و اینستاگرام بیشتر از ${limit.toLocaleString('fa-IR')} را در یک پیام نمی‌فرستد.`
        if ((m.type === 'TEXT' || m.type === 'IMAGE') && m.text.length > IG_SINGLE_TEXT_LIMIT) {
                return `${m.type === 'IMAGE' ? 'کپشن' : 'متن پیام'} ${over(IG_SINGLE_TEXT_LIMIT)}`
        }
        if (m.type !== 'QUICK_REPLY') return null
        const limit = igKeyTextLimit(m.buttonType)
        if (m.text.length > limit) return `متن پیام ${over(limit)}`
        const buttons = m.buttons ?? []
        for (const b of buttons) {
                const title = b.title.trim()
                if (!isLinkButton(m, b)) continue
                if (!title && b.url?.trim()) return 'عنوان کلیدِ لینک‌دار را بنویسید.'
                if (title && !b.url?.trim()) return `لینک کلید «${title}» را وارد کنید.`
                if (title && !isValidButtonUrl(b.url ?? '')) return `لینک کلید «${title}» معتبر نیست.`
        }
        if (buttons.some((b) => b.title.trim()) && !m.text.trim()) {
                return 'متن پیامِ بالای کلیدها را بنویسید؛ اینستاگرام کلید بدون متن نمی‌فرستد.'
        }
        return null
}

/**
 * Will this comment→DM reply start with the opening button message? Same rule
 * the engine applies at send time: anything beyond one short text (or one key
 * message) is more than the single message Instagram allows to a commenter
 * who has not written to the page in the last 24 hours.
 */
function replyNeedsOpener(messages: AutomationMessage[]): boolean {
        const filled = messages.filter(hasMessageContent)
        return filled.length > 0 && !fitsOnePrivateReply(filled)
}

/** Ready-made labels for the opening message's button (≤ 20 characters). */
const OPENER_BUTTON_SUGGESTIONS = ['مشاهده', 'مشاهده پست', 'ارسال کن', 'دریافت'] as const

/** Default public acks posted on the comment when the reply goes to DM —
 *  the engine posts ONE of them at random per comment (colloquial variants,
 *  e.g. «برات فرستادم دایرکت» / «فرستادم برات»). */
const DEFAULT_COMMENT_ACK_TEXTS = [
        'تو دایرکت فرستادم 🌟',
        'برات فرستادم دایرکت',
        'فرستادم برات',
] as const

/** The engine picks one of at most this many ack variants. */
const MAX_COMMENT_ACK_TEXTS = 3

/** Trim, drop empties and cap at 3 ack variants (engine contract). */
function normalizeAckTexts(raw: unknown): string[] {
        if (!Array.isArray(raw)) return []
        return raw
                .filter((t): t is string => typeof t === 'string')
                .map((t) => t.trim())
                .filter(Boolean)
                .slice(0, MAX_COMMENT_ACK_TEXTS)
}

function normalizeMessage(m: Partial<AutomationMessage>): AutomationMessage {
        // Buttons may be in the new object form ({title, url?}) or the legacy
        // plain-string form (treated as a postback button with that title).
        // Normalize everything to the object form so the rest of the UI and
        // the buildPayload() pipeline can assume `QuickReplyButton[]`.
        function toButton(b: QuickReplyButton | string): QuickReplyButton {
                if (typeof b === 'string') return { title: b }
                // `url` present (even empty) marks a link key — see QuickReplyButton.
                return b.url?.trim() ? { title: b.title, url: b.url } : { title: b.title }
        }
        const rawButtons: Array<QuickReplyButton | string> = Array.isArray(m.buttons)
                ? m.buttons
                : Array.isArray(m.quickReplies)
                        ? m.quickReplies
                        : []
        return {
                id: m.id ?? newMessageId(),
                type: (m.type as MessageType) ?? 'TEXT',
                text: m.text ?? '',
                mediaUrl: m.mediaUrl,
                mediaType: m.mediaType,
                productId: m.productId,
                productIds: Array.isArray(m.productIds)
                        ? m.productIds.filter((id) => typeof id === 'string' && !!id).slice(0, 10)
                        : [],
                buttons: rawButtons.slice(0, IG_BUTTONS_PER_MESSAGE).map(toButton),
                buttonType: m.buttonType ?? 'button',
        }
}

// ── Public component ────────────────────────────────────────────────────
// The three scenario families the top switcher jumps between (create mode).
// Same order/labels as the manager tabs so the mental model stays uniform.
const TYPE_TABS: Array<{ key: AutomationType; label: string; Icon: LucideIcon }> = [
        { key: 'DIRECT_MESSAGE', label: 'دایرکت', Icon: MessageCircle },
        { key: 'COMMENT', label: 'کامنت', Icon: MessageSquare },
        { key: 'STORY', label: 'استوری', Icon: Circle },
]

export function AutomationForm({
        agentId,
        channelId,
        multiAccount = false,
        accountUsername,
        accountAvatarUrl,
        type: propType,
        initial,
        mode,
}: {
        agentId: string
        channelId: string
        multiAccount?: boolean
        accountUsername: string
        accountAvatarUrl?: string
        type: AutomationType
        initial?: Automation
        mode: 'create' | 'edit'
}) {
        const router = useRouter()
        // Create mode: a segmented control at the top switches between the
        // three scenario families without returning to the list (mobile-first:
        // one tap instead of back → switch tab → new scenario). Edit mode keeps
        // the stored type fixed — switching would mix incompatible fields.
        const [activeType, setActiveType] = useState<AutomationType>(propType)
        const type = mode === 'create' ? activeType : propType
        const accountParam = multiAccount ? '&account=' + encodeURIComponent(channelId) : ''
        const instagramHref = `/instagram?tab=${type}${accountParam}`
        const channelQuery = '?channelId=' + encodeURIComponent(channelId)
        const [form, setForm] = useState<FormState>(() => toFormState(initial, type))
        const [initialForm] = useState<FormState>(() => toFormState(initial, type))
        const formDirty = useMemo(
                () => JSON.stringify(form) !== JSON.stringify(initialForm),
                [form, initialForm],
        )
        // Warn before the tab is closed/reloaded with unsaved scenario edits.
        useUnsavedChangesGuard(formDirty)
        const [keywordInput, setKeywordInput] = useState('')
        const saveState = useSaveState()
        const [error, setError] = useState<string | null>(null)
        const [mediaPickerOpen, setMediaPickerOpen] = useState(false)
        // Comment→DM funnels have two sides — the post and the commenter's
        // Direct. The preview shows one at a time and follows the section
        // being edited (see `followPreview`); the tabs switch it by hand.
        const [previewView, setPreviewView] = useState<CommentPreviewView>('comment')
        const [, setStoryClock] = useState(0)
        // Tick every minute so the story countdown under the picked story stays live.
        useEffect(() => {
                if (type !== 'STORY' || form.mediaFilter !== 'SPECIFIC') return
                const id = window.setInterval(() => setStoryClock((n) => n + 1), 60_000)
                return () => window.clearInterval(id)
        }, [type, form.mediaFilter])
        const [postReferenceFeedback, setPostReferenceFeedback] = useState<{
                kind: 'ok' | 'error'
                text: string
        } | null>(null)
        const nameRef = useRef<HTMLInputElement>(null)
        const parsedPostReferences = useMemo(
                () => parseInstagramPostReferences(form.postIdsText),
                [form.postIdsText],
        )
        // Latest parsed ids readable from inside setForm updaters (they must
        // not close over a stale `form.postIdsText`).
        const parsedPostReferencesRef = useRef(parsedPostReferences)
        parsedPostReferencesRef.current = parsedPostReferences

        // Auto-focus name on mount.
        useEffect(() => {
                nameRef.current?.focus()
        }, [])

        const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
                setForm((f) => ({ ...f, [k]: v }))

        async function resolvePostReferences(showGlobalError = false): Promise<string[] | null> {
                const parsed = parseInstagramPostReferences(form.postIdsText)
                if (parsed.invalid.length > 0 || (parsed.ids.length === 0 && parsed.shortcodes.length === 0)) {
                        const text = parsed.invalid.length > 0
                                ? `لینک یا شناسه «${parsed.invalid[0]}» شناخته نشد.`
                                : 'لینک یا شناسه حداقل یک پست را وارد کنید.'
                        setPostReferenceFeedback({ kind: 'error', text })
                        if (showGlobalError) setError(text)
                        return null
                }

                if (parsed.shortcodes.length === 0) {
                        set('postIdsText', parsed.ids.join(', '))
                        setPostReferenceFeedback({
                                kind: 'ok',
                                text: `${parsed.ids.length.toLocaleString('fa-IR')} شناسه معتبر آماده است.`,
                        })
                        return parsed.ids
                }

                setPostReferenceFeedback(null)
                try {
                        const response = await fetch(`/api/agents/${agentId}/instagram/media/resolve${channelQuery}`, {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ references: form.postIdsText }),
                        })
                        const data = (await response.json().catch(() => ({}))) as {
                                ids?: string[]
                                error?: string
                        }
                        if (!response.ok || !Array.isArray(data.ids) || data.ids.length === 0) {
                                const text = data.error === 'PLAN_BLOCKED'
                                        ? 'برای استفاده از اتوماسیون اینستاگرام، دورهٔ آزمایشی یا اشتراک فعال لازم است.'
                                        : data.error === 'MEDIA_NOT_FOUND'
                                        ? 'این پست در پیج متصل پیدا نشد؛ مطمئن شوید لینک متعلق به همین پیج است.'
                                        : data.error === 'IG_RECONNECT_REQUIRED'
                                                ? 'برای پیدا کردن شناسهٔ پست، اینستاگرام را یک بار دوباره وصل کنید.'
                                                : 'شناسهٔ پست از Meta گرفته نشد؛ دوباره امتحان کنید یا شناسهٔ عددی را خودتان وارد کنید.'
                                setPostReferenceFeedback({ kind: 'error', text })
                                if (showGlobalError) setError(text)
                                return null
                        }

                        const ids = [...new Set(data.ids.filter((id) => /^\d{5,30}$/.test(id)))]
                        if (ids.length === 0) {
                                const text = 'Meta برای این لینک شناسه معتبری برنگرداند.'
                                setPostReferenceFeedback({ kind: 'error', text })
                                if (showGlobalError) setError(text)
                                return null
                        }
                        set('postIdsText', ids.join(', '))
                        setPostReferenceFeedback({
                                kind: 'ok',
                                text: `شناسه عددی ${ids.length.toLocaleString('fa-IR')} پست از Meta گرفته شد.`,
                        })
                        return ids
                } catch {
                        const text = 'برای گرفتن شناسهٔ پست به Meta وصل نشدیم؛ دوباره امتحان کنید.'
                        setPostReferenceFeedback({ kind: 'error', text })
                        if (showGlobalError) setError(text)
                        return null
                }
        }

        // ── Visual picker: convert picker items into form snapshots ────────────
        function toSnapshot(item: InstagramMediaItem): MediaSnapshot {
                return {
                        id: item.id,
                        kind: item.kind,
                        mediaType: item.mediaType,
                        mediaUrl: item.mediaUrl,
                        permalink: item.permalink,
                        caption: item.caption,
                        timestamp: item.timestamp,
                        expiresAt: item.expiresAt,
                }
        }

        /** Unified picker confirmed → apply the picked posts + stories.
         *  Posts replace previously PICKED ids but keep manual shortcode/link
         *  entries that are still pending resolution; stories replace the
         *  previous picks entirely (they age out after 24h anyway). */
        function applyPickedMedia(items: InstagramMediaItem[]) {
                const posts = items.filter((i) => i.kind === 'POST')
                const stories = items.filter((i) => i.kind === 'STORY')
                setForm((f) => {
                        const shortcodes = parseInstagramPostReferences(f.postIdsText).shortcodes
                        const mergedIds = [...new Set([...posts.map((p) => p.id), ...shortcodes])]
                        const byId = new Map(f.postSnapshots.map((s) => [s.id, s]))
                        for (const p of posts) byId.set(p.id, toSnapshot(p))
                        return {
                                ...f,
                                // No switch to flip anymore: any pick → SPECIFIC,
                                // an empty confirm → back to ANY (runs on everything).
                                mediaFilter:
                                        posts.length > 0 || stories.length > 0 ? 'SPECIFIC' : 'ANY',
                                postIdsText: mergedIds.join(', '),
                                postSnapshots: mergedIds
                                        .map((id) => byId.get(id))
                                        .filter((s): s is MediaSnapshot => Boolean(s)),
                                storySnapshots: stories.map(toSnapshot),
                        }
                })
                setPostReferenceFeedback(
                        items.length === 0
                                ? { kind: 'ok', text: 'انتخاب پاک شد؛ سناریو دوباره روی همهٔ موارد پیج اجرا می‌شود.' }
                                : {
                                        kind: 'ok',
                                        text: `${items.length.toLocaleString('fa-IR')} مورد از پیج انتخاب شد؛ سناریو فقط روی همین‌ها اجرا می‌شود.`,
                                },
                )
        }

        function removePickedStory(id: string) {
                setForm((f) => {
                        const storySnapshots = f.storySnapshots.filter((s) => s.id !== id)
                        // Last story removed → scope falls back to ALL on its own.
                        if (storySnapshots.length === 0 && f.postSnapshots.length === 0) {
                                return { ...f, storySnapshots, mediaFilter: 'ANY' as PostFilter }
                        }
                        return { ...f, storySnapshots }
                })
        }

        function removePickedPost(id: string) {
                setForm((f) => {
                        const ids = parsedPostReferencesRef.current.ids.filter((x) => x !== id)
                        const postSnapshots = f.postSnapshots.filter((s) => s.id !== id)
                        // Last post removed → scope falls back to ALL on its own.
                        if (postSnapshots.length === 0 && f.storySnapshots.length === 0) {
                                return { ...f, postIdsText: ids.join(', '), postSnapshots, mediaFilter: 'ANY' as PostFilter }
                        }
                        return {
                                ...f,
                                postIdsText: ids.join(', '),
                                postSnapshots,
                        }
                })
        }

        /** Clear every pick in one tap — the scenario goes back to "run on all". */
        function clearMediaSelection() {
                setForm((f) => ({
                        ...f,
                        mediaFilter: 'ANY' as PostFilter,
                        postIdsText: '',
                        postSnapshots: [],
                        storySnapshots: [],
                }))
                setPostReferenceFeedback({
                        kind: 'ok',
                        text: 'انتخاب پاک شد؛ سناریو روی همهٔ موارد پیج اجرا می‌شود.',
                })
        }

        // ── Keyword tag input ─────────────────────────────────────────────────
        function addKeyword(raw: string) {
                if (!raw.trim()) return
                setKeywords((arr) => mergeKeywords(arr, raw))
                setKeywordInput('')
        }

        function setKeywords(updater: (arr: string[]) => string[]) {
                setForm((f) => ({ ...f, keywords: updater(f.keywords) }))
        }

        function onKeywordKeyDown(e: KeyboardEvent<HTMLInputElement>) {
                if (e.key === 'Enter' || e.key === ',') {
                        e.preventDefault()
                        addKeyword(keywordInput)
                } else if (e.key === 'Backspace' && keywordInput === '' && form.keywords.length > 0) {
                        setKeywords((arr) => arr.slice(0, -1))
                }
        }

        // ── Messages manipulation (Message Builder) ───────────────────────────
        function addMessage(t: MessageType) {
                setForm((f) => {
                        const msg: AutomationMessage =
                                t === 'QUICK_REPLY'
                                        ? { id: newMessageId(), type: 'QUICK_REPLY', text: '', buttons: [] }
                                        : t === 'PRODUCT'
                                                ? { id: newMessageId(), type: 'PRODUCT', text: '', productId: undefined }
                                                : t === 'PRODUCT_LIST'
                                                        ? { id: newMessageId(), type: 'PRODUCT_LIST', text: '', productIds: [] }
                                                        : { id: newMessageId(), type: t, text: '' }
                        return { ...f, messages: [...f.messages, msg] }
                })
        }

        function updateMessage(id: string, patch: Partial<AutomationMessage>) {
                setForm((f) => ({
                        ...f,
                        messages: f.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
                }))
        }

        function removeMessage(id: string) {
                setForm((f) => ({
                        ...f,
                        messages: f.messages.filter((m) => m.id !== id),
                }))
        }

        function moveMessage(id: string, dir: -1 | 1) {
                setForm((f) => {
                        const idx = f.messages.findIndex((m) => m.id === id)
                        if (idx === -1) return f
                        const next = idx + dir
                        if (next < 0 || next >= f.messages.length) return f
                        const arr = f.messages.slice()
                        const [item] = arr.splice(idx, 1)
                        arr.splice(next, 0, item)
                        return { ...f, messages: arr }
                })
        }

        // For COMMENT MULTI_MESSAGE: add/remove a TEXT-only option.
        function addMultiMessageOption() {
                setForm((f) => ({
                        ...f,
                        messages: [...f.messages, emptyTextMessage()],
                }))
        }

        function removeMultiMessageOption(id: string) {
                setForm((f) => {
                        if (f.messages.length <= 1) return f
                        return { ...f, messages: f.messages.filter((m) => m.id !== id) }
                })
        }

        // ── Build payload ─────────────────────────────────────────────────────
        function buildPayload(resolvedPostIds?: string[], keywords: string[] = form.keywords): {
                trigger: AutomationTrigger
                action: AutomationAction
        } {
                // Trigger keywords — empty when filter = ANY (matches all messages).
                const effectiveKeywords = form.keywordFilter === 'SPECIFIC' ? keywords : []
                const effectivePostIds =
                        type === 'COMMENT' && form.mediaFilter === 'SPECIFIC'
                                ? resolvedPostIds ?? parsedPostReferences.ids
                                : []

                // SPECIFIC: only ids that still have a snapshot apply. Picking
                // nothing means "no narrowing" — COMMENT keeps matching every
                // post; STORY falls back to keywords-or-all.
                const isSpecificStory =
                        type === 'STORY' && form.mediaFilter === 'SPECIFIC' && form.storySnapshots.length > 0
                const effectiveStoryIds = isSpecificStory
                        ? form.storySnapshots.map((s) => s.id)
                        : []
                // Expiry = the LATEST expiry among picked stories — until that
                // moment at least one picked story can still match.
                const storyExpiries = form.storySnapshots
                        .map((s) => (s.expiresAt ? new Date(s.expiresAt).getTime() : NaN))
                        .filter((t) => !Number.isNaN(t))
                const effectiveStoryExpiresAt = isSpecificStory && storyExpiries.length > 0
                        ? new Date(Math.max(...storyExpiries)).toISOString()
                        : undefined

                const trigger: AutomationTrigger = {
                        keywords: effectiveKeywords,
                        matchMode: form.matchMode,
                        // STORY scope derives from the unified field:
                        //   SPECIFIC + picks → SPECIFIC_STORY (picked stories only)
                        //   otherwise       → KEYWORD when keywords are set, else ALL
                        storyScope:
                                type === 'STORY'
                                        ? isSpecificStory
                                                ? 'SPECIFIC_STORY'
                                                : form.keywordFilter === 'SPECIFIC'
                                                        ? 'KEYWORD'
                                                        : 'ALL'
                                        : 'KEYWORD',
                        storyIds: isSpecificStory ? effectiveStoryIds : undefined,
                        storyExpiresAt: effectiveStoryExpiresAt,
                        postIds: effectivePostIds,
                        // Round-trip thumbnails for the edit view + the manager card.
                        mediaSnapshots: [...form.postSnapshots, ...form.storySnapshots].slice(0, 12),
                }

                // Build messages based on type + replyMode.
                // COMMENT funnels deliver in the commenter's DM, so the full rich
                // sequence (text/image/voice/video/keys/showcase) is allowed there;
                // public comment replies stay TEXT-only (Instagram API constraint).
                let messages: AutomationMessage[] = []
                if (form.replyMode === 'STATIC' || form.replyMode === 'MULTI_MESSAGE') {
                        if (type === 'DIRECT_MESSAGE' || type === 'STORY') {
                                messages = form.messages
                        } else if (type === 'COMMENT' && form.dmOnComment) {
                                // SEND_DM: the rich sequence goes to the commenter's DM.
                                messages = form.messages
                        } else if (type === 'COMMENT' && form.replyMode === 'MULTI_MESSAGE') {
                                // Public random reply — text only.
                                messages = form.messages.filter((m) => m.text.trim())
                        }
                }

                // Strip client-only fields and clean up empty buttons.
                const cleanedMessages = messages.map((m) => {
                        const out: Record<string, unknown> = {
                                type: m.type,
                        }
                        if (m.text?.trim()) out.text = m.text
                        // Defense-in-depth: NEVER emit a `blob:` URL into the saved
                        // payload — it is browser-session-local and would permanently
                        // break the scenario preview and media delivery. The submit()
                        // gate already blocks this; stripping here ensures no code path
                        // can persist it even if the gate is bypassed.
                        if (m.mediaUrl && !/^blob:/i.test(m.mediaUrl)) out.mediaUrl = m.mediaUrl
                        if (m.productId) out.productId = m.productId
                        // PRODUCT_LIST: cap at 10 (Meta carousel limit), drop empties.
                        if (m.type === 'PRODUCT_LIST' && m.productIds && m.productIds.length > 0) {
                                out.productIds = m.productIds.filter((id) => typeof id === 'string' && !!id).slice(0, 10)
                        }
                        if (m.buttons && m.buttons.length > 0) {
                                // Drop empty-title buttons; keep at most 3 (Instagram limit).
                                // Reply chips cannot open a link, so a link typed before
                                // switching to chips is not saved with them.
                                const cleanButtons = m.buttons
                                        .filter((b) => b && typeof b === 'object' && b.title && b.title.trim())
                                        .slice(0, IG_BUTTONS_PER_MESSAGE)
                                        .map((b) => {
                                                const btn: QuickReplyButton = { title: b.title.trim() }
                                                const url = isLinkButton(m, b) ? normalizeButtonUrl(b.url ?? '') : ''
                                                if (url) btn.url = url
                                                return btn
                                        })
                                if (cleanButtons.length > 0) out.buttons = cleanButtons
                        }
                        if (m.buttonType) out.buttonType = m.buttonType
                        return out as unknown as AutomationMessage
                })

                const action: AutomationAction = {
                        replyMode: form.replyMode,
                        messages: cleanedMessages,
                        replyText:
                                form.replyMode === 'STATIC' && form.messages[0]?.text
                                        ? form.messages[0].text
                                        : '',
                        dmOnComment: type === 'COMMENT' ? form.dmOnComment : false,
                        // Public comment ack — only meaningful for the comment→DM
                        // funnel; the text is always persisted so toggling it back
                        // on later keeps the operator's draft (same as gate fields).
                        commentAckEnabled: type === 'COMMENT' && form.dmOnComment && form.commentAckEnabled,
                        // Up to 3 operator-written variants; the engine posts ONE at
                        // random per comment (looks human instead of a copy-paste).
                        commentAckTexts:
                                type === 'COMMENT' && form.dmOnComment
                                        ? normalizeAckTexts(form.commentAckTexts)
                                        : [],
                        // Legacy single-text field stays in sync (first variant) so
                        // older readers keep rendering the ack.
                        commentAckText:
                                type === 'COMMENT' && form.dmOnComment
                                        ? (normalizeAckTexts(form.commentAckTexts)[0] ?? '')
                                        : '',
                        // Opening button message — kept even while unused so the
                        // operator's wording survives adding/removing messages.
                        dmOpenerText: type === 'COMMENT' && form.dmOnComment ? form.dmOpenerText.trim() : '',
                        dmOpenerButton: type === 'COMMENT' && form.dmOnComment ? form.dmOpenerButton.trim() : '',
                        // Follow gate — save all fields so the engine can build the gate row
                        // and verify fulfillment on the user's reply. When the gate is OFF,
                        // send the fields anyway so re-enabling later keeps the user's draft.
                        followGate: form.followGate,
                        gateMode: form.gateMode,
                        gateButtonType: form.gateButtonType,
                        gatePrompt: form.gatePrompt,
                        gateQuickReply: form.gateQuickReply,
                        gateConfirmKeyword: form.gateConfirmKeyword,
                        contentText: form.contentText,
                }

                return { trigger, action }
        }

        // ── Submit ────────────────────────────────────────────────────────────
        async function submit(e: FormEvent) {
                e.preventDefault()
                if (!form.name.trim()) {
                        setError('نام سناریو را وارد کنید.')
                        nameRef.current?.focus({ preventScroll: true })
                        nameRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
                        return
                }
                // A keyword typed but not yet confirmed with Enter still counts —
                // fold it in so the operator never loses the last word they typed.
                const keywords = mergeKeywords(form.keywords, keywordInput)
                if (keywords.length !== form.keywords.length) {
                        set('keywords', keywords)
                        setKeywordInput('')
                }
                if (form.keywordFilter === 'SPECIFIC' && keywords.length === 0) {
                        setError('حداقل یک کلمه‌کلیدی اضافه کنید یا حالت «هر کلمه‌ای» را انتخاب کنید.')
                        return
                }
                if (type === 'STORY' && form.mediaFilter === 'SPECIFIC' && form.storySnapshots.length > 0) {
                        // Every picked story must still be live — stale picks (kept
                        // from an old edit session) must not silently save as a
                        // scenario that can never fire.
                        const now = Date.now()
                        const expiredPicks = form.storySnapshots.filter(
                                (s) => !s.expiresAt || new Date(s.expiresAt).getTime() <= now,
                        )
                        if (expiredPicks.length === form.storySnapshots.length) {
                                setError('استوری انتخاب‌شده منقضی شده است؛ یک استوری فعال دیگر از پیج انتخاب کنید.')
                                return
                        }
                }
                if (type === 'COMMENT' && form.mediaFilter === 'SPECIFIC' && parsedPostReferences.invalid.length > 0) {
                        setError('یکی از شناسه‌های پست ذخیره‌شده معتبر نیست؛ از «تغییر انتخاب» پست‌ها را دوباره انتخاب کنید.')
                        return
                }
                // For STATIC with no messages, suggest adding one.
                if (
                        form.replyMode === 'STATIC' &&
                        (type === 'DIRECT_MESSAGE' || type === 'STORY') &&
                        form.messages.length === 0
                ) {
                        setError('حداقل یک پیام به دنباله اضافه کنید.')
                        return
                }
                if (
                        type === 'COMMENT' &&
                        form.replyMode === 'MULTI_MESSAGE' &&
                        !form.messages.some((m) => m.text.trim())
                ) {
                        setError('متن حداقل یک گزینهٔ ریپلای را بنویسید.')
                        return
                }
                // The ack switch promises «حداقل یکی»: saving it ON with every
                // variant empty used to store an ack the engine silently skips.
                if (
                        type === 'COMMENT' &&
                        form.dmOnComment &&
                        form.commentAckEnabled &&
                        !form.commentAckTexts.some((t) => t.trim())
                ) {
                        setError('حداقل یک پاسخ ریپلای بنویسید یا «ریپلای عمومی روی کامنت» را خاموش کنید.')
                        return
                }
                // ── MEDIA UPLOAD GATE ──────────────────────────────────────────────
                // A `blob:` mediaUrl means the media upload is still in-flight (or
                // failed). blob: URLs are session-local to the operator's browser —
                // persisting one produces a permanently broken preview (404) and the
                // automation can never deliver the media. Block the save instead and
                // tell the operator to wait for the upload to finish (or retry it).
                const unfinishedMedia = form.messages.find(
                        (m) => !!m.mediaUrl && /^blob:/i.test(m.mediaUrl),
                )
                if (unfinishedMedia) {
                        setError(
                                'آپلود عکس یا ویدیو هنوز تمام نشده یا خطا داده. صبر کنید تا علامت ✓ روی پیش‌نمایش بیاید، بعد ذخیره کنید. اگر خطا داده، «تلاش دوباره» را بزنید یا فایل را حذف کنید.',
                        )
                        return
                }
                // A message Instagram would cut or refuse (too long, a key without
                // its text, a link key without a working link) is never saved.
                const sendsMessages = showBuilder || (type === 'COMMENT' && form.replyMode === 'MULTI_MESSAGE')
                const brokenMessage = sendsMessages ? form.messages.map(messageProblem).find(Boolean) : null
                if (brokenMessage) {
                        setError(brokenMessage)
                        return
                }
                // COMMENT SEND_DM: the funnel delivers the builder sequence in DM —
                // require at least one non-empty message so the scenario can't be
                // saved in a state that silently no-ops.
                if (type === 'COMMENT' && form.dmOnComment) {
                        if (!form.messages.some(hasMessageContent)) {
                                setError('برای «ارسال در دایرکت» حداقل یک پیام اضافه کنید.')
                                return
                        }
                }
                saveState.start()
                setError(null)
                let saved = false
                try {
                        const wantSpecificPosts = type === 'COMMENT' && form.mediaFilter === 'SPECIFIC'
                        // SPECIFIC with nothing picked = no narrowing — the
                        // scenario keeps matching every post's comments.
                        const resolvedPostIds =
                                wantSpecificPosts && form.postIdsText.trim()
                                        ? await resolvePostReferences(true) ?? []
                                        : []
                        const { trigger, action } = buildPayload(resolvedPostIds ?? undefined, keywords)
                        const base = `/api/agents/${agentId}/instagram/automations`
                        const body = {
                                type,
                                name: form.name.trim(),
                                active: form.active,
                                priority: form.priority,
                                trigger,
                                action,
                        }
                        if (mode === 'create') {
                                const res = await fetch(base + channelQuery, {
                                        method: 'POST',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify(body),
                                })
                                const data = await res.json().catch(() => ({}))
                                if (!res.ok || !data.automation) {
                                        setError(
                                                data?.error === 'PLAN_BLOCKED'
                                                        ? 'برای استفاده از اتوماسیون اینستاگرام، دورهٔ آزمایشی یا اشتراک فعال لازم است.'
                                                        : data?.error === 'IG_NOT_CONNECTED'
                                                        ? 'اینستاگرام متصل نیست.'
                                                        : data?.details
                                                                ? 'ذخیره نشد. فیلدها را نگاه کنید.'
                                                                : 'ذخیره ناموفق بود.',
                                        )
                                        return
                                }
                                saved = true
                        } else if (initial) {
                                const res = await fetch(`${base}/${initial.id}`, {
                                        method: 'PATCH',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify(body),
                                })
                                const data = await res.json().catch(() => ({}))
                                if (!res.ok || !data.automation) {
                                        setError(data?.error === 'PLAN_BLOCKED'
                                                ? 'برای استفاده از اتوماسیون اینستاگرام، دورهٔ آزمایشی یا اشتراک فعال لازم است.'
                                                : 'ذخیره ناموفق بود.')
                                        return
                                }
                                saved = true
                        }
                } finally {
                        if (saved) {
                                // Let the button confirm the save before the page moves on.
                                // Return to the SAME family tab the scenario was created
                                // under (operator request: saving a story scenario used to
                                // drop the operator on the دایرکت tab).
                                saveState.done()
                                window.setTimeout(
                                        () => router.push(instagramHref),
                                        SAVED_BEAT_MS,
                                )
                        } else {
                                saveState.fail()
                        }
                }
        }

        // ── Derived flags ─────────────────────────────────────────────────────
        const isDm = type === 'DIRECT_MESSAGE'
        const isComment = type === 'COMMENT'
        const isStory = type === 'STORY'

        // The preview needs the bot's message text and the user-side keyword.
        // When the keyword filter is ANY (match-all), use a placeholder bubble
        // so the iPhone preview still shows something meaningful.
        // Every trigger keyword, separated by « / », so the preview shows all
        // the words that start this scenario (not only the first one).
        const previewUserText =
                form.keywordFilter === 'SPECIFIC'
                        ? form.keywords.map((keyword) => keyword.trim()).filter(Boolean).join(' / ')
                        : 'سلام'
        const previewMessages = useMemo<AutomationMessage[]>(() => {
                if (form.replyMode !== 'STATIC' && form.replyMode !== 'MULTI_MESSAGE') return []
                if (isComment && form.replyMode === 'MULTI_MESSAGE') {
                        return form.messages.filter((m) => m.text.trim())
                }
                if (isComment && form.dmOnComment) {
                        return form.messages
                }
                return form.messages
        }, [form, isComment])

        const HeaderIcon: LucideIcon =
                type === 'DIRECT_MESSAGE' ? MessageCircle : type === 'COMMENT' ? MessageSquare : Circle

        // The rich message builder renders for STATIC sequences — DM, STORY and
        // the comment→DM funnel (SEND_DM), which delivers in the commenter's DM
        // so it supports the full media toolkit. COMMENT public replies
        // (MULTI_MESSAGE) are text-only and use their own section below.
        const showBuilder =
                form.replyMode === 'STATIC' &&
                (isDm || isStory || (isComment && form.dmOnComment))

        // Comment→DM: does this reply need more than Instagram's one private
        // reply? Then it opens with the button message (see CommentOpenerField).
        const needsOpener = isComment && form.dmOnComment && showBuilder && replyNeedsOpener(form.messages)
        // The Direct side exists only for the comment→DM funnel; without a
        // follow gate there is a single Direct path.
        const hasDirectPreview = isComment && form.dmOnComment && showBuilder
        const commentView: CommentPreviewView = !hasDirectPreview
                ? 'comment'
                : previewView === 'dm_new' && !form.followGate
                        ? 'dm_follower'
                        : previewView
        /** Show the side of the funnel the operator is working on. `direct`
         *  keeps the Direct path already on screen. */
        const followPreview = (target: CommentPreviewView | 'direct') => {
                if (!isComment) return
                setPreviewView((current) =>
                        target !== 'direct'
                                ? target
                                : current !== 'comment'
                                        ? current
                                        : form.followGate ? 'dm_new' : 'dm_follower',
                )
        }
        const previewTabs = hasDirectPreview ? (
                <PreviewViewTabs value={commentView} followGate={form.followGate} onChange={setPreviewView} />
        ) : null

        const previewProps: React.ComponentProps<typeof IphonePreview> = {
                mode: type,
                accountUsername: accountUsername || 'vigent.bot',
                accountAvatarUrl,
                userText: previewUserText,
                replyMode: form.replyMode,
                messages: previewMessages,
                // The picked post/story (شرط اجرا) rendered inside the phone —
                // the comment screen shows the post, the story screen the story.
                selectedMedia: [...form.postSnapshots, ...form.storySnapshots]
                        .slice(0, 10)
                        .map((s) => ({ url: s.kind === 'POST' ? igPickedPostSrc(agentId, s, channelId) : s.mediaUrl, kind: s.kind, expiresAt: s.expiresAt })),
                dmOnComment: form.dmOnComment,
                commentAckEnabled: form.commentAckEnabled,
                commentAckText: form.commentAckTexts.find((t) => t.trim()) ?? '',
                followGate: form.followGate,
                gatePrompt: form.gatePrompt,
                gateButton: form.gateQuickReply,
                dmOpener: needsOpener
                        ? {
                                text: form.dmOpenerText.trim() || DEFAULT_OPENER_TEXT,
                                button: form.dmOpenerButton.trim() || DEFAULT_OPENER_BUTTON,
                        }
                        : undefined,
                commentView,
        }

        // ── Readiness — the save button stays disabled until these are done ──
        // Mirrors the submit() gates (a typed-but-unconfirmed keyword counts).
        const ready = ![
                !form.name.trim(),
                form.keywordFilter === 'SPECIFIC' && form.keywords.length === 0 && !keywordInput.trim(),
                isComment &&
                        form.mediaFilter === 'SPECIFIC' &&
                        parsedPostReferences.invalid.length > 0,
                showBuilder && !form.messages.some(hasMessageContent),
                showBuilder && form.messages.some((m) => messageProblem(m) !== null),
                isComment && form.replyMode === 'MULTI_MESSAGE' && !form.messages.some((m) => m.text.trim()),
                form.messages.some((m) => !!m.mediaUrl && /^blob:/i.test(m.mediaUrl)),
        ].some(Boolean)

        // What is still missing, in the order the form asks for it — shown next
        // to the disabled save button so it never looks broken.
        const missingHint = ready
                ? null
                : !form.name.trim()
                        ? 'نام سناریو را بنویسید'
                        : form.keywordFilter === 'SPECIFIC' && form.keywords.length === 0 && !keywordInput.trim()
                                ? 'دست‌کم یک کلمه اضافه کنید'
                                : isComment && form.mediaFilter === 'SPECIFIC' && parsedPostReferences.invalid.length > 0
                                        ? 'لینک پست را اصلاح کنید'
                                        : form.messages.some((m) => !!m.mediaUrl && /^blob:/i.test(m.mediaUrl))
                                                ? 'بارگذاری فایل هنوز تمام نشده'
                                                : showBuilder && form.messages.some((m) => hasMessageContent(m) && messageProblem(m) !== null)
                                                        ? 'یکی از پیام‌ها کامل نیست'
                                                        : 'متن پاسخ را بنویسید'

        const modeLabel = isDm ? 'دایرکت' : isComment ? 'کامنت پست' : 'پاسخ استوری'
        const flowSteps = buildFlowSteps(form, type)
        const keywordMissing = form.keywordFilter === 'SPECIFIC' && form.keywords.length === 0 && !keywordInput.trim()
        const messagesMissing = showBuilder
                ? !form.messages.some(hasMessageContent) || form.messages.some((m) => hasMessageContent(m) && messageProblem(m) !== null)
                : isComment && form.replyMode === 'MULTI_MESSAGE' && !form.messages.some((m) => m.text.trim())
        const formSteps = [
                { key: 'automation-condition', label: 'نام', filled: Boolean(form.name.trim()), incomplete: !form.name.trim() },
                { key: 'automation-trigger', label: 'شرط اجرا', incomplete: keywordMissing },
                { key: 'automation-response', label: 'پاسخ' },
                ...(isComment && form.dmOnComment ? [{ key: 'automation-comment-reply', label: 'پاسخ کامنت' }] : []),
                ...(showBuilder || (isComment && form.replyMode === 'MULTI_MESSAGE')
                        ? [{ key: 'automation-messages', label: isComment && form.dmOnComment ? 'دایرکت' : 'پیام‌ها', incomplete: messagesMissing, filled: messagesMissing ? undefined : true }]
                        : []),
                { key: 'automation-follow-gate', label: 'شرط فالو', filled: form.followGate },
        ]

        // Mobile preview sheet — opened from the top card or the save dock.
        const [previewOpen, setPreviewOpen] = useState(false)
        const previewTriggerRef = useRef<HTMLElement | null>(null)
        const openPreview = (e: React.MouseEvent<HTMLElement>) => {
                previewTriggerRef.current = e.currentTarget
                setPreviewOpen(true)
        }

        // Switch the scenario family (create mode). The form resets to that
        // type's defaults — fields are family-specific, so carrying them over
        // would silently produce an invalid trigger/action payload.
        const switchType = (next: AutomationType) => {
                if (next === activeType) return
                setActiveType(next)
                setForm(toFormState(initial, next))
                setKeywordInput('')
                setError(null)
                setMediaPickerOpen(false)
                setPreviewOpen(false)
        }

        return (
                <div className="mx-auto max-w-none space-y-5">
                        {/* Page header — unified with the rest of the dashboard.
                            The Instagram gradient is preserved on the icon box via inline style. */}
                        <PageHeader
                                icon={HeaderIcon}
                                title={mode === 'create' ? 'افزودن سناریو' : 'ویرایش سناریو'}
                                subtitle={
                                        type === 'DIRECT_MESSAGE' ? 'پاسخ خودکار به پیام‌های مستقیم'
                                        : type === 'COMMENT' ? 'پاسخ خودکار به کامنت پست‌ها'
                                        : 'پاسخ خودکار به استوری‌ها'
                                }
                                back={{ href: instagramHref, label: 'اینستاگرام' }}
                        />

                        {/* Scenario family switcher — create mode only. One tap
                            switches between دایرکت / کامنت / استوری and resets the
                            form to that family's defaults (mobile-first: no need
                            to go back, pick another tab, and tap "new" again). */}
                        {mode === 'create' && (
                                <div className="ui-seg grid-cols-3" role="tablist" aria-label="نوع سناریو">
                                        {TYPE_TABS.map(({ key, label, Icon }) => (
                                                <button
                                                        key={key}
                                                        type="button"
                                                        role="tab"
                                                        aria-selected={key === type}
                                                        onClick={() => switchType(key)}
                                                        className="ui-seg-tab min-h-12 gap-2 px-2 text-[13px]"
                                                >
                                                        <Icon className="h-4 w-4 shrink-0" />
                                                        <span className="truncate">{label}</span>
                                                </button>
                                        ))}
                                  <SegmentIndicator />
                                </div>
                        )}

                        <form onSubmit={submit} className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                                {/* ── LEFT: form fields ────────────────────────────────────── */}
                                <div className="space-y-6">
                                        {/* SC-x5 / SH-I2: the scenario's steps, in the order it runs, as
                                            chips that stick under the header. A tap glides to the step;
                                            green is done, amber is what still blocks saving. */}
                                        <SectionChips
                                                desktop="row"
                                                label="مراحل سناریو"
                                                sections={formSteps}
                                        />
                                        {/* Scenario name */}
                                        <Section id="automation-condition" title="مشخصات سناریو">
                                                <div className="space-y-1.5">
                                                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                نام سناریو
                                                        </label>
                                                        <input
                                                                ref={nameRef}
                                                                value={form.name}
                                                                onChange={(e) => set('name', e.target.value)}
                                                                placeholder="مثلاً پاسخ به سؤال قیمت"
                                                                maxLength={120}
                                                                className="input"
                                                        />
                                                </div>
                                        </Section>

                                        {/* ─── Trigger section ─────────────────────────────────── */}
                                        <Section id="automation-trigger" title="شرط اجرا" Icon={Zap} onFocusCapture={() => followPreview('comment')}>
                                                                                                {/* Unified media field — ONE optional picker, no switch
                                                        (operator request): leave it empty and the scenario
                                                        runs on EVERY post/story of the page; pick anything
                                                        and it runs ONLY on those. The status pill always
                                                        shows which mode is live. STORY scenarios only ever
                                                        see stories, COMMENT scenarios only ever see posts. */}
                                                {(isComment || isStory) && (
                                                        <div className="space-y-2.5">
                                                                <div className="flex flex-wrap items-center justify-between gap-2">
                                                                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                                {isStory ? 'کدام استوری‌ها؟' : 'کدام پست‌ها؟'}
                                                                        </label>
                                                                        <span
                                                                                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[12px] font-bold ${
                                                                                        form.postSnapshots.length > 0 || form.storySnapshots.length > 0
                                                                                                ? 'bg-[color:color-mix(in_srgb,#dd2a7b_10%,transparent)] text-[#b0225f]'
                                                                                                : 'bg-[var(--bg-muted)] text-[var(--text-secondary)]'
                                                                                }`}
                                                                        >
                                                                                <Zap aria-hidden="true" className="h-3 w-3" />
                                                                                {form.postSnapshots.length > 0 || form.storySnapshots.length > 0
                                                                                        ? `فقط ${(
                                                                                                        form.postSnapshots.length + form.storySnapshots.length
                                                                                                ).toLocaleString('fa-IR')} مورد انتخاب‌شده`
                                                                                        : 'همه (پیش‌فرض)'}
                                                                        </span>
                                                                </div>
                                                                {form.postSnapshots.length > 0 || form.storySnapshots.length > 0 ? (
                                                                        <MediaPickStrip
                                                                                agentId={agentId}
                                                                                channelId={channelId}
                                                                                type={type}
                                                                                posts={form.postSnapshots}
                                                                                stories={form.storySnapshots}
                                                                                onOpenPicker={() => setMediaPickerOpen(true)}
                                                                                onRemovePost={removePickedPost}
                                                                                onRemoveStory={removePickedStory}
                                                                                onClearAll={clearMediaSelection}
                                                                        />
                                                                ) : (
                                                                        <button
                                                                                type="button"
                                                                                onClick={() => setMediaPickerOpen(true)}
                                                                                className="spatial-press flex w-full items-center gap-3 rounded-2xl border-[1.5px] border-dashed border-[var(--border-hover)] bg-[var(--bg-muted)]/40 p-4 text-start transition-colors hover:border-[#dd2a7b]/50 hover:bg-[color:color-mix(in_srgb,#dd2a7b_4%,transparent)]"
                                                                        >
                                                                                <span
                                                                                        className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-white shadow-[0_8px_18px_-8px_rgba(221,42,123,0.7)]"
                                                                                        style={{ background: IG_GRADIENT }}
                                                                                >
                                                                                        <ImagePlus aria-hidden="true" className="h-5 w-5" />
                                                                                </span>
                                                                                <span className="min-w-0">
                                                                                        <span className="block text-sm font-bold text-[var(--text-primary)]">
                                                                                                {isStory ? 'انتخاب استوری از پیج' : 'انتخاب پست از پیج'}
                                                                                        </span>
                                                                                        <span className="mt-0.5 block text-[12px] leading-5 text-[var(--text-secondary)]">
                                                                                                {isStory
                                                                                                        ? 'فقط استوری‌های فعال ۲۴ ساعته پیج نمایش داده می‌شود؛ با انتخاب، سناریو فقط روی همان استوری‌ها اجرا می‌شود.'
                                                                                                        : 'پست‌ها، ریلزها و اسلایدهای پیج یکجا با جستجو نمایش داده می‌شوند؛ با انتخاب، سناریو فقط روی همان پست‌ها اجرا می‌شود.'}
                                                                                        </span>
                                                                                </span>
                                                                        </button>
                                                                )}
                                                                {postReferenceFeedback && (
                                                                        <p
                                                                                role="status"
                                                                                className={`flex items-start gap-1.5 text-[12px] leading-5 ${
                                                                                        postReferenceFeedback.kind === 'error' ? 'text-red-700' : 'text-emerald-700'
                                                                                }`}
                                                                        >
                                                                                {postReferenceFeedback.kind === 'ok' ? (
                                                                                        <Check aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                                                ) : (
                                                                                        <AlertCircle aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                                                )}
                                                                                {postReferenceFeedback.text}
                                                                        </p>
                                                                )}
                                                                <p className="text-[12px] leading-5 text-[var(--text-muted)]">
                                                                        {form.postSnapshots.length > 0 || form.storySnapshots.length > 0
                                                                                ? 'انتخاب اختیاری است؛ با حذف همهٔ موارد، سناریو دوباره روی همهٔ موارد پیج اجرا می‌شود.'
                                                                                : isStory
                                                                                        ? 'اگر چیزی انتخاب نکنید، به ریپلای یا منشنِ هر استوری پیج پاسخ داده می‌شود.'
                                                                                        : 'اگر چیزی انتخاب نکنید، به کامنتِ هر پست، ریلز یا اسلایدی پیج پاسخ داده می‌شود.'}
                                                                </p>
                                                        </div>
                                                )}

                                                {/* Keyword filter (ANY / SPECIFIC) — for DM, COMMENT and STORY.
                                                        ANY  = scenario matches ALL messages (no keyword filtering).
                                                        SPECIFIC = scenario matches only when one of `keywords` is present. */}
                                                <SegmentedField
                                                        label="کدام کلمات؟"
                                                        value={form.keywordFilter}
                                                        onChange={(v) => set('keywordFilter', v as KeywordFilter)}
                                                        options={[
                                                                { value: 'ANY', label: 'هر کلمه‌ای' },
                                                                { value: 'SPECIFIC', label: 'کلمات خاص' },
                                                        ]}
                                                />

                                                {/* Keywords tag input — shown only when SPECIFIC is selected.
                                                        For DM/COMMENT/STORY alike. */}
                                                {form.keywordFilter === 'SPECIFIC' && (
                                                        <div className="space-y-1.5">
                                                                <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                        کلمات کلیدی
                                                                </label>
                                                                <TagInput
                                                                        tags={form.keywords}
                                                                        onAdd={addKeyword}
                                                                        onRemove={(k) => setKeywords((arr) => arr.filter((x) => x !== k))}
                                                                        onInput={setKeywordInput}
                                                                        inputValue={keywordInput}
                                                                        onKeyDown={onKeywordKeyDown}
                                                                        placeholder="کلمه را بنویسید و Enter بزنید…"
                                                                />
                                                                <p className="text-[12px] text-[var(--text-muted)]">
                                                                        زمانی که کاربر کلمات زیر را در {isDm ? 'دایرکت' : isComment ? 'کامنت' : 'استوری'} ارسال کند، این سناریو اجرا می‌شود. با Enter یا کاما اضافه کنید.
                                                                </p>
                                                        </div>
                                                )}

                                                {/* Match mode — SEGMENTED CONTROL, for every scenario type
                                                    (only meaningful with SPECIFIC keywords). The engine has
                                                    always honoured it for comments and stories too; the
                                                    control was simply hidden there. */}
                                                {form.keywordFilter === 'SPECIFIC' && (
                                                        <div className="space-y-1.5">
                                                                <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                        نحوه تطبیق کلمه‌کلیدی
                                                                </label>
                                                                <MatchModeSelector
                                                                        value={form.matchMode}
                                                                        onChange={(v) => set('matchMode', v)}
                                                                />
                                                                <p className="text-[12px] leading-5 text-[var(--text-muted)]">
                                                                        {MATCH_MODE_DESC[form.matchMode]}
                                                                        {isStory && form.storySnapshots.length > 0
                                                                                ? ' — فقط روی استوری‌های انتخاب‌شده.'
                                                                                : '.'}
                                                                </p>
                                                        </div>
                                                )}

                                                {/* Meta delivers the first-ever message of some users
                                                    without the story reference, so a story scenario
                                                    cannot recognise it. Said up front so a missed first
                                                    reply is not read as a broken scenario. */}
                                                {isStory && (
                                                        <div className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-amber-950" role="note">
                                                                <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                                                                <p className="text-xs leading-6">
                                                                        یک باگ در اینستاگرام باعث می‌شود اولین ریپلای استوریِ کسی که تا حالا به پیج پیام نداده، گاهی جواب نگیرد؛ چون اینستاگرام آن پیام را بدون نشانهٔ استوری می‌فرستد. ریپلای‌های بعدی همان نفر درست جواب می‌گیرند.
                                                                </p>
                                                        </div>
                                                )}
                                        </Section>

                                        {/* ─── Action section ──────────────────────────────────── */}
                                        <Section id="automation-response" title="سپس" Icon={Sparkles}>
                                                {/* Action selector — depends on type */}
                                                {isDm && (
                                                        <DmActionSelector
                                                                value={form.replyMode}
                                                                onChange={(v) => set('replyMode', v)}
                                                        />
                                                )}
                                                {isComment && (
                                                        <>
                                                                <CommentActionSelector
                                                                        replyMode={form.replyMode}
                                                                        dmOnComment={form.dmOnComment}
                                                                        onReplyModeChange={(v) => set('replyMode', v)}
                                                                        onDmOnCommentChange={(v) => set('dmOnComment', v)}
                                                                />
                                                                {form.dmOnComment && !form.followGate && (
                                                                        <div className="flex flex-col gap-3 rounded-xl border border-amber-300/70 bg-amber-50 p-3 text-amber-950 sm:flex-row sm:items-center" role="status">
                                                                                <div className="flex min-w-0 flex-1 items-start gap-2">
                                                                                        <AlertTriangle aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                                                                                        <p className="text-xs leading-6">
                                                                                                اگر تعامل بالایی دارید، شرط فالو را فعال کنید تا ارسال پیام به افراد غیرفالوور کمتر و ریسک محدودشدن پیج پایین‌تر شود.
                                                                                        </p>
                                                                                </div>
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => {
                                                                                                set('followGate', true)
                                                                                                requestAnimationFrame(() => document.getElementById('automation-follow-gate')?.scrollIntoView({ behavior: 'smooth', block: 'center' }))
                                                                                        }}
                                                                                        className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-btn border border-amber-900/15 bg-white px-3 text-xs font-bold text-amber-950 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/50"
                                                                                >
                                                                                        فعال‌کردن شرط فالو
                                                                                </button>
                                                                        </div>
                                                                )}
                                                        </>
                                                )}
                                                {isStory && (
                                                        <StoryActionSelector
                                                                value={form.replyMode}
                                                                onChange={(v) => set('replyMode', v)}
                                                        />
                                                )}
                                        </Section>

                                        {/* ─── MESSAGE BUILDER (DM/STORY STATIC, COMMENT SEND_DM) ── */}
                                        {showBuilder && (
                                                <Section
                                                        id="automation-messages"
                                                        onFocusCapture={() => followPreview('direct')}
                                                        title={isComment && form.dmOnComment ? 'پیام‌های دایرکت' : 'دنباله پیام‌ها'}
                                                        Icon={isComment && form.dmOnComment ? Send : MessageCircle}
                                                >
                                                        <MessageBuilder
                                                                messages={form.messages}
                                                                onAdd={addMessage}
                                                                onUpdate={updateMessage}
                                                                onRemove={removeMessage}
                                                                onMove={moveMessage}
                                                        />
                                                        <p className="text-[12px] text-[var(--text-muted)]">
                                                                {isComment && form.dmOnComment
                                                                        ? 'به‌جای ریپلای عمومی، این پیام‌ها در دایرکتِ کامنت‌گذار ارسال می‌شوند. می‌توانید متن، عکس، وویس، ویدیو، کلید و ویترین محصول اضافه کنید.'
                                                                        : 'پیام‌ها به‌ترتیب ارسال می‌شوند. می‌توانید متن، عکس، وویس، ویدیو، کلید و ویترین محصول را به دنباله اضافه کنید.'}
                                                        </p>
                                                        {isComment && form.dmOnComment && (
                                                                <CommentOpenerField
                                                                        needed={needsOpener}
                                                                        followGate={form.followGate}
                                                                        text={form.dmOpenerText}
                                                                        button={form.dmOpenerButton}
                                                                        onTextChange={(v) => set('dmOpenerText', v)}
                                                                        onButtonChange={(v) => set('dmOpenerButton', v)}
                                                                        onFocus={() => followPreview('dm_follower')}
                                                                />
                                                        )}
                                                </Section>
                                        )}

                                        {/* ─── COMMENT SEND_DM: public ack on the comment ─────── */}
                                        {/* The DM body must never leak publicly; this only posts a
                                            short operator-configured line under the comment itself
                                            so the comment isn't left unanswered. */}
                                        {isComment && form.dmOnComment && (
                                                <Section id="automation-comment-reply" title="پاسخ روی کامنت" Icon={MessageSquare} onFocusCapture={() => followPreview('comment')}>
                                                        <div className="flex items-start justify-between gap-3">
                                                                <div className="flex min-w-0 items-start gap-2.5">
                                                                        <MessageSquare className="mt-0.5 h-4 w-4 shrink-0 text-[var(--text-secondary)]" />
                                                                        <div className="min-w-0">
                                                                                <p className="text-sm font-medium text-[var(--text-primary)]">
                                                                                        ریپلای عمومی روی کامنت
                                                                                </p>
                                                                                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                                                                                        بعد از ارسال دایرکت، یک پاسخ کوتاه زیر همان کامنت ثبت می‌شود تا کامنت بی‌جواب نماند.
                                                                                </p>
                                                                        </div>
                                                                </div>
                                                                <Switch
                                                                        checked={form.commentAckEnabled}
                                                                        onChange={(v) => {
                                                                                set('commentAckEnabled', v)
                                                                                // Turning the ack on with nothing written yet:
                                                                                // seed the three colloquial defaults.
                                                                                if (v && form.commentAckTexts.every((t) => !t.trim())) {
                                                                                        set('commentAckTexts', [...DEFAULT_COMMENT_ACK_TEXTS])
                                                                                }
                                                                        }}
                                                                        aria-label="ریپلای عمومی روی کامنت"
                                                                />
                                                        </div>
                                                        {form.commentAckEnabled && (
                                                                <div className="space-y-2.5">
                                                                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                                پاسخ‌های ریپلای (حداقل یکی — یکی به‌صورت تصادفی زیر کامنت ثبت می‌شود)
                                                                        </label>
                                                                        {form.commentAckTexts.map((text, idx) => (
                                                                                <div key={idx} className="flex items-start gap-2">
                                                                                        <div className="num-center mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[12px] font-medium text-[var(--text-secondary)]">
                                                                                                {(idx + 1).toLocaleString('fa-IR')}
                                                                                        </div>
                                                                                        <textarea
                                                                                                value={text}
                                                                                                onChange={(e) => {
                                                                                                        const next = form.commentAckTexts.slice()
                                                                                                        next[idx] = e.target.value
                                                                                                        set('commentAckTexts', next)
                                                                                                }}
                                                                                                placeholder={DEFAULT_COMMENT_ACK_TEXTS[idx]}
                                                                                                rows={2}
                                                                                                maxLength={200}
                                                                                                aria-label={`پاسخ ریپلای ${(idx + 1).toLocaleString('fa-IR')}`}
                                                                                                className="input resize-none"
                                                                                        />
                                                                                        {form.commentAckTexts.length > 1 && (
                                                                                                <button
                                                                                                        type="button"
                                                                                                        onClick={() =>
                                                                                                                set(
                                                                                                                        'commentAckTexts',
                                                                                                                        form.commentAckTexts.filter((_, i) => i !== idx),
                                                                                                                )
                                                                                                        }
                                                                                                        aria-label={`حذف پاسخ ${(idx + 1).toLocaleString('fa-IR')}`}
                                                                                                        className="mt-1 grid h-9 w-9 shrink-0 place-items-center rounded-btn text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                                                                                >
                                                                                                        <X className="h-4 w-4" aria-hidden="true" />
                                                                                                </button>
                                                                                        )}
                                                                                </div>
                                                                        ))}
                                                                        {/* A scenario saved with fewer than 3 variants (or a
                                                                            legacy single text) must still be able to grow. */}
                                                                        {form.commentAckTexts.length < MAX_COMMENT_ACK_TEXTS && (
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => set('commentAckTexts', [...form.commentAckTexts, ''])}
                                                                                        className="spatial-press inline-flex min-h-9 items-center gap-1.5 rounded-btn border border-dashed border-[var(--border-default)] px-3 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                                                                >
                                                                                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                                                                                        افزودن پاسخ دیگر
                                                                                </button>
                                                                        )}
                                                                        <div className="flex flex-wrap items-center gap-1.5">
                                                                                <span className="text-[12px] text-[var(--text-muted)]">پیشنهاد:</span>
                                                                                {DEFAULT_COMMENT_ACK_TEXTS.filter(
                                                                                        (s) => !form.commentAckTexts.some((t) => t.trim() === s),
                                                                                ).map((s) => (
                                                                                        <button
                                                                                                key={s}
                                                                                                type="button"
                                                                                                onClick={() => {
                                                                                                        const next = form.commentAckTexts.slice()
                                                                                                        const firstEmpty = next.findIndex((t) => !t.trim())
                                                                                                        if (firstEmpty !== -1) next[firstEmpty] = s
                                                                                                        else if (next.length < MAX_COMMENT_ACK_TEXTS) next.push(s)
                                                                                                        else return
                                                                                                        set('commentAckTexts', next)
                                                                                                }}
                                                                                                className="spatial-press rounded-full border border-[var(--border-default)] bg-[var(--bg-base)] px-3 py-1 text-[12px] font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                                                                                        >
                                                                                                {s}
                                                                                        </button>
                                                                                ))}
                                                                        </div>
                                                                        <p className="text-[12px] text-[var(--text-muted)]">
                                                                                این متن فقط زیر کامنت نمایش داده می‌شود و محتوای دایرکت را فاش نمی‌کند.
                                                                        </p>
                                                                </div>
                                                        )}
                                                </Section>
                                        )}

                                        {/* ─── COMMENT MULTI_MESSAGE: list of reply options ─────── */}
                                        {isComment && form.replyMode === 'MULTI_MESSAGE' && (
                                                <Section id="automation-messages" title="گزینه‌های پاسخ" Icon={MessageSquare}>
                                                        <div className="space-y-2">
                                                                <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                        یکی به‌صورت تصادفی ریپلای می‌شود
                                                                </label>
                                                                {form.messages.map((m, idx) => (
                                                                        <div key={m.id} className="flex items-start gap-2">
                                                                                <div className="num-center mt-2 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-[var(--bg-muted)] text-[12px] font-medium text-[var(--text-secondary)]">
                                                                                        {(idx + 1).toLocaleString('fa-IR')}
                                                                                </div>
                                                                                <textarea
                                                                                        value={m.text}
                                                                                        onChange={(e) => updateMessage(m.id, { text: e.target.value })}
                                                                                        placeholder="مثلاً سلام! لینک در دایرکت ارسال شد."
                                                                                        rows={2}
                                                                                        maxLength={IG_SINGLE_TEXT_LIMIT}
                                                                                        aria-label={`گزینهٔ ریپلای ${(idx + 1).toLocaleString('fa-IR')}`}
                                                                                        className="input resize-none"
                                                                                />
                                                                                {form.messages.length > 1 && (
                                                                                        <button
                                                                                                type="button"
                                                                                                onClick={() => removeMultiMessageOption(m.id)}
                                                                                                className="mt-1 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--danger)]"
                                                                                                aria-label="حذف گزینه"
                                                                                        >
                                                                                                <X className="h-3.5 w-3.5" />
                                                                                        </button>
                                                                                )}
                                                                        </div>
                                                                ))}
                                                                <button
                                                                        type="button"
                                                                        onClick={addMultiMessageOption}
                                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-dashed border-[var(--border-default)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)]"
                                                                >
                                                                        <Plus className="h-3.5 w-3.5" />
                                                                        افزودن گزینه
                                                                </button>
                                                        </div>
                                                </Section>
                                        )}

                                        {/* ─── Follow gate (collapsed by default) ─────────────────── */}
                                        <Section id="automation-follow-gate" title="شرط دنبال کردن" Icon={Shield} onFocusCapture={() => followPreview('dm_new')}>
                                                {/* The section title already names the gate; the row under
                                                    it says what turning it on does, beside the switch. */}
                                                <div className="flex items-start justify-between gap-3">
                                                        <div className="min-w-0">
                                                                <p className="text-sm font-medium text-[var(--text-primary)]">
                                                                        اول فالو، بعد پاسخ
                                                                </p>
                                                                <p className="mt-0.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                                                                        اگر کاربر فالو داشته باشد، پاسخ ارسال می‌شود. در غیر این‌صورت از او می‌خواهیم اول فالو کند.
                                                                </p>
                                                        </div>
                                                        <Switch
                                                                checked={form.followGate}
                                                                onChange={(v) => set('followGate', v)}
                                                                aria-label="اول فالو، بعد پاسخ"
                                                        />
                                                </div>
                                                <p className="rounded-lg border border-amber-300/60 bg-amber-50 px-2.5 py-2 text-[12px] leading-5 text-amber-900">
                                                        برای پیج‌های پرتعامل خوب است؛ پیام کمتری به غیرفالوورها می‌رود و احتمال محدود شدن پیج کم می‌شود.
                                                </p>
                                                {form.followGate && (
                                                        <div className="space-y-3">
                                                                <p className="rounded-lg bg-[var(--bg-base)] px-3 py-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                                                                        وقتی کاربر پیام می‌دهد و فالو نیست، این پیام برایش ارسال می‌شود. بعد از فالو کردن و زدن دکمه «دنبال کردم»، محتوای زیر برایش ارسال می‌شود.
                                                                </p>
                                                                <div className="space-y-1.5">
                                                                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                                پیام درخواست فالو
                                                                        </label>
                                                                        <textarea
                                                                                value={form.gatePrompt}
                                                                                onChange={(e) => set('gatePrompt', e.target.value)}
                                                                                placeholder="لطفاً اول پیج ما را فالو کنید&#10;بعد از فالو، دکمهٔ زیر را بزنید"
                                                                                rows={3}
                                                                                // Sent as a button message — Instagram cuts its body at 640.
                                                                                maxLength={IG_BUTTON_TEXT_LIMIT}
                                                                                className="input resize-none"
                                                                        />
                                                                </div>
                                                                <div className="space-y-1.5">
                                                                        <label className="text-xs font-medium text-[var(--text-secondary)]">
                                                                                متن دکمه
                                                                        </label>
                                                                        <input
                                                                                value={form.gateQuickReply}
                                                                                onChange={(e) => set('gateQuickReply', e.target.value)}
                                                                                placeholder="دنبال کردم"
                                                                                // Instagram cuts a button title at 20 characters.
                                                                                maxLength={IG_BUTTON_TITLE_LIMIT}
                                                                                className="input"
                                                                        />
                                                                </div>
                                                        </div>
                                                )}
                                        </Section>

                                        {error && (
                                                <p className="flex items-start gap-2 rounded-lg bg-[color:color-mix(in_srgb,var(--danger)_10%,transparent)] px-3 py-2 text-xs text-[var(--danger)]">
                                                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                        <span className="leading-relaxed">{error}</span>
                                                </p>
                                        )}

                                        {/* Footer — one compact sticky dock. On phones it also
                                            carries the preview button, beside the save action. */}
                                        <div
                                                id="automation-publish"
                                                data-sticky-actions=""
                                                data-focus-dock=""
                                                className="ui-sticky-actions sticky z-20 scroll-mt-28 [bottom:max(0.75rem,env(safe-area-inset-bottom))] md:bottom-4"
                                        >
                                                <div className="rounded-card border border-black/[0.07] bg-white p-1.5 shadow-[var(--elev-2)] sm:p-2">
                                                        {missingHint && (
                                                                <p className="flex items-center gap-2 px-2 pb-1.5 pt-0.5 text-[12px] font-medium text-[var(--text-muted)] lg:hidden">
                                                                        <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                                                                        {missingHint}
                                                                </p>
                                                        )}
                                                        <div className="flex items-center gap-1.5 sm:gap-2">
                                                                <MobilePreviewButton onOpen={openPreview} />
                                                                {ready ? (
                                                                        <p className="hidden min-w-0 flex-1 items-center gap-2 truncate px-2 text-[12px] font-medium text-[var(--text-muted)] lg:flex">
                                                                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${form.active ? 'bg-success' : 'bg-[var(--text-hint)]'}`} />
                                                                                {`${form.name.trim()} · ${
                                                                                        mode === 'create'
                                                                                                ? 'بلافاصله پس از افزودن فعال می‌شود'
                                                                                                : form.active ? 'فعال' : 'غیرفعال'
                                                                                }`}
                                                                        </p>
                                                                ) : (
                                                                        <p className="hidden min-w-0 flex-1 items-center gap-2 truncate px-2 text-[12px] font-medium text-[var(--text-muted)] lg:flex">
                                                                                <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" />
                                                                                {missingHint}
                                                                        </p>
                                                                )}
                                                                <Link
                                                                        href={instagramHref}
                                                                        className="hidden min-h-11 shrink-0 items-center rounded-control border border-[var(--border-default)] bg-white px-4 text-sm font-semibold text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] sm:inline-flex"
                                                                >
                                                                        انصراف
                                                                </Link>
                                                                <SaveButton
                                                                        type="submit"
                                                                        state={saveState.state}
                                                                        disabled={!ready}
                                                                        label={mode === 'create' ? 'افزودن سناریو' : 'ذخیره تغییرات'}
                                                                        className="flex-1 lg:flex-none"
                                                                />
                                                        </div>
                                                </div>
                                        </div>
                                </div>

                                {/* ── RIGHT: sticky live iPhone preview ──────────────────── */}
                                <div className="hidden lg:block">
                                        <div className="sticky-aside">
                                                <PreviewStage
                                                        modeLabel={modeLabel}
                                                        steps={flowSteps}
                                                        previewProps={previewProps}
                                                        tabs={previewTabs}
                                                />
                                        </div>
                                </div>

                                <MobilePreviewSheet
                                        open={previewOpen}
                                        onClose={() => setPreviewOpen(false)}
                                        triggerRef={previewTriggerRef}
                                        modeLabel={modeLabel}
                                        steps={flowSteps}
                                        previewProps={previewProps}
                                        tabs={previewTabs}
                                />

                        </form>

                        {/* Visual picker — strictly scoped: STORY scenarios pick
                                stories ONLY, COMMENT scenarios pick posts ONLY. */}
                        {(isComment || isStory) && (
                                <InstagramMediaPicker
                                        open={mediaPickerOpen}
                                        onClose={() => setMediaPickerOpen(false)}
                                        agentId={agentId}
                                        channelId={channelId}
                                        kind={isStory ? 'stories' : 'posts'}
                                        accountUsername={accountUsername}
                                        selectedIds={[
                                                ...form.postSnapshots.map((s) => s.id),
                                                ...form.storySnapshots.map((s) => s.id),
                                        ]}
                                        onConfirm={(items) => {
                                                applyPickedMedia(items)
                                                setMediaPickerOpen(false)
                                        }}
                                />
                        )}
                </div>
        )
}

/** Mixed picks preview inside the unified trigger field — posts + stories
 *  side by side, individually removable, with the story countdown/expiry
 *  warning (expired stories stay visible so they can be re-picked later). */
function MediaPickStrip({
        agentId,
        channelId,
        type,
        posts,
        stories,
        onOpenPicker,
        onRemovePost,
        onRemoveStory,
        onClearAll,
}: {
        agentId: string
        channelId: string
        type: AutomationType
        posts: MediaSnapshot[]
        stories: MediaSnapshot[]
        onOpenPicker: () => void
        onRemovePost: (id: string) => void
        onRemoveStory: (id: string) => void
        onClearAll: () => void
}) {
        const [now, setNow] = useState(() => Date.now())
        useEffect(() => {
                const id = window.setInterval(() => setNow(Date.now()), 60_000)
                return () => window.clearInterval(id)
        }, [])
        const nextExpiry = stories
                .map((s) => (s.expiresAt ? new Date(s.expiresAt).getTime() : NaN))
                .filter((t) => !Number.isNaN(t))
                .reduce<number | null>((max, t) => (max === null || t > max ? t : max), null)
        const remaining = storyCountdownLabel(
                nextExpiry !== null ? new Date(nextExpiry).toISOString() : undefined,
                now,
        )
        return (
                <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                                {stories.map((snap) => {
                                        const live = storyCountdownLabel(snap.expiresAt, now) !== null
                                        return (
                                                <div key={snap.id} className="group relative">
                                                        <div
                                                                className="rounded-[0.9rem] p-[2.5px]"
                                                                style={live ? { background: IG_GRADIENT } : { background: 'var(--border-default)' }}
                                                        >
                                                                <div className="relative h-[88px] w-[52px] overflow-hidden rounded-[0.75rem] bg-[var(--bg-muted)]">
                                                                        {snap.mediaUrl ? (
                                                                                // eslint-disable-next-line @next/next/no-img-element
                                                                                <img
                                                                                        src={igProxySrc(snap.mediaUrl)}
                                                                                        alt={`استوری ${snap.id.slice(0, 8)}…`}
                                                                                        loading="lazy"
                                                                                        decoding="async"
                                                                                        referrerPolicy="no-referrer"
                                                                                        className={`h-full w-full object-cover ${live ? '' : 'opacity-55 saturate-50'}`}
                                                                                />
                                                                        ) : (
                                                                                <span className="grid h-full w-full place-items-center text-[var(--text-hint)]">
                                                                                        <Film aria-hidden="true" className="h-5 w-5" />
                                                                                </span>
                                                                        )}
                                                                        {!live && (
                                                                                <span className="absolute inset-x-0 bottom-0 bg-scrim/65 px-1 py-0.5 text-center text-[12px] font-bold text-snow">
                                                                                        منقضی
                                                                                </span>
                                                                        )}
                                                                </div>
                                                        </div>
                                                        <button
                                                                type="button"
                                                                onClick={() => onRemoveStory(snap.id)}
                                                                aria-label={`حذف استوری ${snap.id.slice(0, 8)}…`}
                                                                className="absolute end-0.5 top-0.5 grid h-6 w-6 place-items-center rounded-full bg-scrim/60 text-snow opacity-0 backdrop-blur-sm transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                                        >
                                                                <X aria-hidden="true" className="h-3.5 w-3.5" />
                                                        </button>
                                                </div>
                                        )
                                })}
                                {posts.map((snap) => {
                                        const src = igPickedPostSrc(agentId, snap, channelId)
                                        return (
                                        <div
                                                key={snap.id}
                                                className="group relative overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-muted)]"
                                                style={{ width: 76, height: 76 }}
                                        >
                                                {src ? (
                                                        // eslint-disable-next-line @next/next/no-img-element
                                                        <img
                                                                src={src}
                                                                alt={(snap.caption ?? 'پست').slice(0, 60)}
                                                                loading="lazy"
                                                                decoding="async"
                                                                referrerPolicy="no-referrer"
                                                                className="h-full w-full object-cover"
                                                        />
                                                ) : (
                                                        <span className="grid h-full w-full place-items-center text-[var(--text-hint)]">
                                                                <Link2 aria-hidden="true" className="h-5 w-5" />
                                                        </span>
                                                )}
                                                <span className="absolute start-1 top-1">
                                                        <PostTypeBadge mediaType={snap.mediaType} />
                                                </span>
                                                <button
                                                        type="button"
                                                        onClick={() => onRemovePost(snap.id)}
                                                        aria-label={`حذف پست ${snap.id.slice(0, 8)}…`}
                                                        className="absolute end-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-scrim/60 text-snow opacity-0 backdrop-blur-sm transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                                                >
                                                        <X aria-hidden="true" className="h-3.5 w-3.5" />
                                                </button>
                                        </div>
                                        )
                                })}
                                <button
                                        type="button"
                                        onClick={onOpenPicker}
                                        className="spatial-press ms-auto inline-flex min-h-9 items-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-[var(--bg-base)] px-3 text-xs font-bold text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                                >
                                        <ImagePlus aria-hidden="true" className="h-3.5 w-3.5" />
                                        تغییر انتخاب
                                </button>
                                <button
                                        type="button"
                                        onClick={onClearAll}
                                        title="حذف همهٔ انتخاب‌ها و بازگشت به حالت «همه»"
                                        className={buttonClass('danger-quiet', 'sm', 'gap-1.5 text-xs')}
                                >
                                        <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                                        حذف همه
                                </button>
                        </div>
                        {stories.length > 0 && (
                                <p
                                        className={`flex items-start gap-1.5 rounded-xl px-3 py-2 text-[12px] leading-5 ${
                                                remaining
                                                        ? 'bg-[color:color-mix(in_srgb,#dd2a7b_7%,transparent)] text-[var(--text-secondary)]'
                                                        : 'bg-red-50 text-red-700'
                                        }`}
                                >
                                        <Clock aria-hidden="true" className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${remaining ? 'text-[#dd2a7b]' : 'text-red-500'}`} />
                                        {remaining
                                                ? `متن‌های این سناریو فقط برای استوری‌های انتخاب‌شده ارسال می‌شود؛ ${remaining} دیگر فرصت است.`
                                                : 'استوری انتخاب‌شده منقضی شده است؛ برای فعال‌سازی دوباره، از «تغییر انتخاب» یک استوری جدید بگیرید یا با «حذف همه» سناریو را روی همهٔ استوری‌ها اجرا کنید.'}
                                </p>
                        )}
                        {type === 'STORY' && stories.length === 0 && posts.length > 0 && (
                                <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[12px] leading-5 text-amber-800">
                                        <Clock aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                                        برای سناریوی استوری، استوری انتخاب کنید؛ پست‌ها فقط در سناریوهای کامنت کاربرد دارند.
                                </p>
                        )}
                        {type === 'COMMENT' && posts.length === 0 && stories.length > 0 && (
                                <p className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2 text-[12px] leading-5 text-amber-800">
                                        <Clock aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                                        برای سناریوی کامنت، پست انتخاب کنید؛ استوری‌ها فقط در سناریوهای استوری کاربرد دارند.
                                </p>
                        )}
                </div>
        )
}

// ── Desktop preview stage ─────────────────────────────────────────────────
const IG_GRADIENT = 'linear-gradient(45deg, #f58529 0%, #dd2a7b 50%, #8134af 100%)'

/** Small type badge used on the picked-post chips. */
function PostTypeBadge({ mediaType }: { mediaType: string }) {
        const Icon = mediaType === 'VIDEO' ? Film : mediaType === 'CAROUSEL_ALBUM' ? Layers : ImagePlus
        const label = mediaType === 'VIDEO' ? 'ویدیو' : mediaType === 'CAROUSEL_ALBUM' ? 'اسلایدی' : 'عکس'
        return (
                <span className="inline-flex items-center gap-0.5 rounded-full bg-scrim/55 px-1.5 py-0.5 text-[12px] font-bold text-snow backdrop-blur-sm">
                        <Icon aria-hidden="true" className="h-2.5 w-2.5" />
                        {label}
                </span>
        )
}

/** Persian countdown «۳ ساعت و ۲۲ دقیقه» — null once expired. */
function storyCountdownLabel(expiresAt: string | undefined, nowMs: number): string | null {
        if (!expiresAt) return null
        const diff = new Date(expiresAt).getTime() - nowMs
        if (Number.isNaN(diff) || diff <= 0) return null
        const hours = Math.floor(diff / 3_600_000)
        const minutes = Math.floor((diff % 3_600_000) / 60_000)
        const fa = (n: number) => n.toLocaleString('fa-IR')
        if (hours >= 1) return minutes > 0 ? `${fa(hours)} ساعت و ${fa(minutes)} دقیقه` : `${fa(hours)} ساعت`
        if (minutes >= 1) return `${fa(minutes)} دقیقه`
        return 'کمتر از یک دقیقه'
}

interface FlowStep {
        Icon: LucideIcon
        label: string
        /** Still needs operator input — drawn as a dashed placeholder chip. */
        pending?: boolean
}

/** Plain-language «trigger → … → reply» summary of what the preview shows. */
function buildFlowSteps(form: FormState, type: AutomationType): FlowStep[] {
        const faNum = (n: number) => n.toLocaleString('fa-IR')
        const keywords = form.keywords.map((k) => k.trim()).filter(Boolean)
        const keywordLabel =
                keywords.length === 0 ? null
                : keywords.length === 1 ? `«${keywords[0]}»`
                : `«${keywords[0]}» و ${faNum(keywords.length - 1)} کلمه دیگر`
        const specific = form.keywordFilter === 'SPECIFIC'
        const steps: FlowStep[] = []

        if (type === 'DIRECT_MESSAGE') {
                steps.push({ Icon: MessageCircle, label: specific ? 'پیام دایرکت' : 'هر پیام دایرکت' })
        } else if (type === 'COMMENT') {
                steps.push({
                        Icon: MessageSquare,
                        label: form.mediaFilter === 'SPECIFIC' && form.postSnapshots.length > 0
                                ? `کامنت روی ${faNum(form.postSnapshots.length)} پست انتخابی`
                                : 'کامنت روی هر پست',
                })
        } else {
                steps.push({
                        Icon: Circle,
                        label:
                                form.mediaFilter === 'SPECIFIC' && form.storySnapshots.length > 0
                                        ? `پاسخ به ${faNum(form.storySnapshots.length)} استوری انتخابی`
                                        : 'هر پاسخ به استوری',
                })
        }
        if (specific) {
                steps.push({ Icon: Tag, label: keywordLabel ?? 'کلمه کلیدی؟', pending: !keywordLabel })
        }
        if (form.followGate) steps.push({ Icon: Shield, label: 'بررسی فالو' })

        const count = form.messages.filter(hasMessageContent).length
        if (type === 'COMMENT') {
                if (form.dmOnComment) {
                        if (form.replyMode === 'STATIC' && replyNeedsOpener(form.messages)) {
                                steps.push({ Icon: MousePointerClick, label: 'پیام شروع + دکمه' })
                        }
                        steps.push({ Icon: Send, label: count ? `${faNum(count)} پیام در دایرکت` : 'پیام دایرکت؟', pending: !count })
                        if (form.commentAckEnabled && form.commentAckTexts.some((t) => t.trim())) {
                                steps.push({ Icon: MessageSquare, label: 'ریپلای زیر کامنت' })
                        }
                } else if (form.replyMode === 'MULTI_MESSAGE') {
                        const options = form.messages.filter((m) => m.text.trim()).length
                        steps.push({
                                Icon: MessageSquare,
                                label: options === 0 ? 'متن ریپلای؟'
                                        : options === 1 ? 'ریپلای عمومی'
                                        : `ریپلای تصادفی از ${faNum(options)} گزینه`,
                                pending: options === 0,
                        })
                } else {
                        steps.push({ Icon: Circle, label: 'بدون ریپلای' })
                }
                return steps
        }
        if (form.replyMode === 'AI') steps.push({ Icon: Bot, label: 'پاسخ هوشمند ایجنت' })
        else if (form.replyMode === 'STATIC') steps.push({ Icon: Send, label: count ? `${faNum(count)} پیام سفارشی` : 'پیام سفارشی؟', pending: !count })
        else if (form.replyMode === 'STOP_AI') steps.push({ Icon: Zap, label: 'توقف هوش مصنوعی' })
        else steps.push({ Icon: Circle, label: 'بدون پاسخ' })
        return steps
}

function PreviewStage({
        modeLabel,
        steps,
        previewProps,
        tabs,
}: {
        modeLabel: string
        steps: FlowStep[]
        previewProps: React.ComponentProps<typeof IphonePreview>
        /** View switch of a comment→DM funnel (post / Direct). */
        tabs?: React.ReactNode
}) {
        return (
                <section aria-label="پیش‌نمایش زنده سناریو" className="spatial-surface overflow-hidden rounded-[1.75rem]">
                        <div className="flex items-center justify-between gap-3 px-5 pb-3 pt-4">
                                <div className="flex min-w-0 items-center gap-2.5">
                                        <span
                                                className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white shadow-[0_8px_18px_-8px_rgba(221,42,123,0.7)]"
                                                style={{ background: IG_GRADIENT }}
                                        >
                                                <InstagramGlyph className="h-5 w-5" />
                                        </span>
                                        <div className="min-w-0">
                                                <p className="text-sm font-bold text-[var(--text-primary)]">پیش‌نمایش زنده</p>
                                                <p className="truncate text-[12px] text-[var(--text-muted)]">
                                                        {modeLabel} · همان چیزی که مشتری می‌بیند
                                                </p>
                                        </div>
                                </div>
                                <LivePill />
                        </div>

                        {tabs && <div className="px-3 pb-3">{tabs}</div>}

                        <StageBackdrop className="mx-3 px-3 py-4">
                                {/* Sized from the viewport height so the phone fills the
                                    stage while the column is sticky (17rem ≈ sticky offset
                                    + header + flow summary; the view tabs take 3.75rem more).
                                    The 300px floor keeps the bubbles readable on a short window. */}
                                <div
                                        className="w-full"
                                        style={{ maxWidth: `min(360px, max(300px, calc((100dvh - ${tabs ? '20.75rem' : '17rem'}) / ${PHONE_RATIO})))` }}
                                >
                                        <IphonePreview {...previewProps} frameClassName="max-w-none" />
                                </div>
                        </StageBackdrop>

                        <FlowSummary steps={steps} className="px-5 pb-4 pt-3" />
                </section>
        )
}

/** Framed phone height ÷ width (screen 393×852 plus the 2.1% bezel). */
const PHONE_RATIO = 2.12

function LivePill() {
        return (
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-success/10 px-2.5 py-1 text-[12px] font-bold text-success">
                        <span className="relative flex h-1.5 w-1.5">
                                <span className="ui-live-ring text-success" />
                                <span className="relative h-1.5 w-1.5 rounded-full bg-success" />
                        </span>
                        زنده
                </span>
        )
}

/** Dotted backdrop + a faint iris glow (the app's own accent, not Instagram's pink), so the phone reads as the hero. */
function StageBackdrop({ className, children }: { className?: string; children: React.ReactNode }) {
        return (
                <div
                        className={cn(
                                'relative isolate grid place-items-center overflow-hidden rounded-[1.35rem] border border-black/[0.05] bg-[var(--bg-muted)]',
                                className,
                        )}
                        style={{
                                backgroundImage: 'radial-gradient(circle at 1px 1px, rgba(0,0,0,0.07) 1px, transparent 0)',
                                backgroundSize: '18px 18px',
                        }}
                >
                        <div
                                aria-hidden
                                className="pointer-events-none absolute left-1/2 top-[45%] -z-10 aspect-square w-[80%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--signal)] opacity-[0.12] blur-3xl"
                        />
                        {children}
                </div>
        )
}

/**
 * Which side of a comment→DM funnel the phone shows. Two rows per tab — where
 * («کامنت» / «دایرکت») and what — so three tabs still fit a 320px phone, each
 * a full 44px touch target.
 */
function PreviewViewTabs({
        value,
        followGate,
        onChange,
}: {
        value: CommentPreviewView
        followGate: boolean
        onChange: (view: CommentPreviewView) => void
}) {
        const tabs: Array<{ view: CommentPreviewView; where: string; what: string }> = followGate
                ? [
                        { view: 'comment', where: 'کامنت', what: 'زیر پست' },
                        { view: 'dm_new', where: 'دایرکت', what: 'فالو ندارد' },
                        { view: 'dm_follower', where: 'دایرکت', what: 'فالو دارد' },
                ]
                : [
                        { view: 'comment', where: 'کامنت', what: 'زیر پست' },
                        { view: 'dm_follower', where: 'دایرکت', what: 'پیام‌ها' },
                ]
        return (
                <div
                        role="group"
                        aria-label="کدام بخش پیش‌نمایش نشان داده شود"
                        className={cn('grid gap-1 rounded-2xl bg-[var(--bg-muted)] p-1', tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2')}
                >
                        {tabs.map((tab) => {
                                const active = tab.view === value
                                return (
                                        <button
                                                key={tab.view}
                                                type="button"
                                                aria-pressed={active}
                                                onClick={() => onChange(tab.view)}
                                                className={cn(
                                                        'flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl px-1.5 py-1 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                                                        active
                                                                ? 'bg-white text-[var(--text-primary)] shadow-sm'
                                                                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]',
                                                )}
                                        >
                                                <span className="max-w-full truncate text-[12px] font-medium leading-4 opacity-70">{tab.where}</span>
                                                <span className="max-w-full truncate text-[12px] font-bold leading-5">{tab.what}</span>
                                        </button>
                                )
                        })}
                </div>
        )
}

function FlowSummary({ steps, className }: { steps: FlowStep[]; className?: string }) {
        return (
                <div className={className}>
                        <p className="mb-2 text-[12px] font-bold text-[var(--text-muted)]">مسیر سناریو</p>
                        <ol className="flex flex-wrap items-center gap-x-1 gap-y-1.5">
                                {steps.map((step, i) => (
                                        <li key={`${i}-${step.label}`} className="flex min-w-0 items-center gap-1">
                                                {i > 0 && <ChevronLeft aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-[var(--text-hint)]" />}
                                                <span
                                                        className={cn(
                                                                'inline-flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12px] font-semibold',
                                                                step.pending
                                                                        ? 'border-dashed border-[var(--border-hover)] text-[var(--text-muted)]'
                                                                        : 'border-[var(--border-subtle)] bg-[var(--bg-base)] text-[var(--text-primary)]',
                                                        )}
                                                >
                                                        <step.Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                                                        <span className="max-w-[12rem] truncate">{step.label}</span>
                                                </span>
                                        </li>
                                ))}
                        </ol>
                </div>
        )
}

// ── Mobile preview ────────────────────────────────────────────────────────
// Gradient button in the save dock, right beside «افزودن سناریو»; it opens a
// sheet that mirrors the desktop stage.
function MobilePreviewButton({ onOpen }: { onOpen: (e: React.MouseEvent<HTMLElement>) => void }) {
        return (
                <button
                        type="button"
                        onClick={onOpen}
                        aria-haspopup="dialog"
                        className="spatial-press inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-transparent px-3.5 text-sm font-bold text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] lg:hidden"
                        style={{ background: `linear-gradient(#fff, #fff) padding-box, ${IG_GRADIENT} border-box` }}
                >
                        <span className="grid h-6 w-6 place-items-center rounded-lg text-white" style={{ background: IG_GRADIENT }}>
                                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        پیش‌نمایش
                </button>
        )
}

function MobilePreviewSheet({
        open,
        onClose,
        triggerRef,
        modeLabel,
        steps,
        previewProps,
        tabs,
}: {
        open: boolean
        onClose: () => void
        triggerRef: { current: HTMLElement | null }
        modeLabel: string
        steps: FlowStep[]
        previewProps: React.ComponentProps<typeof IphonePreview>
        tabs?: React.ReactNode
}) {
        return (
                <MobileBottomSheet
                        open={open}
                        title="پیش‌نمایش زنده"
                        description={`${modeLabel} · همان چیزی که مشتری می‌بیند`}
                        closeLabel="بستن پیش‌نمایش"
                        size="large"
                        triggerRef={triggerRef}
                        onClose={onClose}
                        contentClassName="flex flex-col overflow-hidden p-0"
                >
                        {tabs && <div className="shrink-0 px-3 pt-3">{tabs}</div>}
                        <FitPhoneStage previewProps={previewProps} />
                        <FlowSummary steps={steps} className="shrink-0 px-4 pt-3" />
                </MobileBottomSheet>
        )
}

/**
 * Fills whatever height the sheet leaves after its header and the flow
 * summary, and sizes the phone from the measured box — the whole device is
 * always visible, with no inner scroll, on any phone height.
 */
function FitPhoneStage({ previewProps }: { previewProps: React.ComponentProps<typeof IphonePreview> }) {
        const boxRef = useRef<HTMLDivElement>(null)
        const [width, setWidth] = useState(0)
        useEffect(() => {
                const box = boxRef.current
                if (!box) return
                const observer = new ResizeObserver(([entry]) => {
                        const { width: w, height: h } = entry.contentRect
                        setWidth(Math.floor(Math.min(320, w, h / PHONE_RATIO)))
                })
                observer.observe(box)
                return () => observer.disconnect()
        }, [])
        return (
                <StageBackdrop className="mx-3 mt-3 min-h-0 flex-1 px-4 py-4">
                        <div ref={boxRef} className="absolute inset-4" aria-hidden />
                        {width > 0 && (
                                <div style={{ width }}>
                                        <IphonePreview {...previewProps} frameClassName="max-w-none" />
                                </div>
                        )}
                </StageBackdrop>
        )
}

// ── Section wrapper ───────────────────────────────────────────────────────
function Section({
        id,
        title,
        Icon,
        collapsible = false,
        defaultCollapsed = false,
        onFocusCapture,
        children,
}: {
        id?: string
        title: string
        Icon?: LucideIcon
        collapsible?: boolean
        defaultCollapsed?: boolean
        /** Fires when focus enters anything inside — the live preview follows it. */
        onFocusCapture?: () => void
        children: React.ReactNode
}) {
        const [open, setOpen] = useState(!defaultCollapsed)
        if (!collapsible) {
                return (
                        <section id={id} onFocusCapture={onFocusCapture} className="section-anchor spatial-surface space-y-4 rounded-card p-5 sm:p-6">
                                <div className="flex items-center gap-2.5">
                                        {Icon && (
                                                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[color:color-mix(in_srgb,var(--text-primary)_10%,transparent)] text-[var(--text-primary)]">
                                                        <Icon className="h-4 w-4" />
                                                </div>
                                        )}
                                        <h2 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
                                </div>
                                {children}
                        </section>
                )
        }
        return (
                <section id={id} onFocusCapture={onFocusCapture} className="section-anchor spatial-surface overflow-hidden rounded-card">
                        <button
                                type="button"
                                onClick={() => setOpen((v) => !v)}
                                className="flex w-full items-center justify-between gap-2 px-5 py-4 text-start transition-colors hover:bg-[var(--bg-hover)] sm:px-6"
                        >
                                <div className="flex items-center gap-2.5">
                                        {Icon && (
                                                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[color:color-mix(in_srgb,var(--text-primary)_10%,transparent)] text-[var(--text-primary)]">
                                                        <Icon className="h-4 w-4" />
                                                </div>
                                        )}
                                        <h2 className="text-sm font-bold tracking-tight text-[var(--text-primary)]">{title}</h2>
                                </div>
                                <ChevronDown
                                        className={`h-4 w-4 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`}
                                />
                        </button>
                        {open && <div className="space-y-4 border-t border-[var(--border-subtle)] px-5 py-5 sm:px-6">{children}</div>}
                </section>
        )
}

// ── Comment→DM opening message ───────────────────────────────────────────
// Instagram allows ONE message to a commenter who has not written to the page
// in the last 24 hours. A reply that needs more starts with a short button
// message; the tap opens the messaging window and the reply follows. The field
// explains that in place — it is the difference between «the photo never
// arrived» and a funnel the operator understands and words themselves.
function CommentOpenerField({
        needed,
        followGate,
        text,
        button,
        onTextChange,
        onButtonChange,
        onFocus,
}: {
        needed: boolean
        followGate: boolean
        text: string
        button: string
        onTextChange: (v: string) => void
        onButtonChange: (v: string) => void
        /** Focus entered the field — the preview shows the opener's path. */
        onFocus?: () => void
}) {
        if (!needed) {
                return (
                        <p className="flex items-start gap-2 rounded-xl border border-emerald-300/60 bg-emerald-50 px-3 py-2.5 text-[12px] leading-6 text-emerald-900" role="status">
                                <Check aria-hidden="true" className="mt-1 h-3.5 w-3.5 shrink-0" />
                                <span className="min-w-0">
                                        این پاسخ یک پیام متنی است و مستقیم در دایرکت کامنت‌گذار ارسال می‌شود. اگر پیام دوم، عکس، ویدیو یا محصول اضافه کنید، یک «پیام شروع» دکمه‌دار پیش از آن‌ها لازم می‌شود.
                                </span>
                        </p>
                )
        }
        return (
                <div onFocusCapture={onFocus} className="space-y-3 rounded-2xl border border-amber-300/70 bg-amber-50/70 p-3 sm:p-3.5">
                        {/* The title sits beside the icon; the explanation runs the
                            full card width below, so on a phone it is not squeezed
                            into the narrow column next to the icon. */}
                        <div className="flex items-center gap-2.5">
                                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-800">
                                        <MousePointerClick aria-hidden="true" className="h-4 w-4" />
                                </span>
                                <p className="min-w-0 text-sm font-bold text-amber-950">پیام شروع (دکمه‌دار)</p>
                        </div>
                        <p className="text-xs leading-6 text-amber-950">
                                اینستاگرام اجازه می‌دهد به کسی که در ۲۴ ساعت گذشته به پیج پیام نداده، فقط <strong>یک پیام</strong> بفرستیم. پاسخ شما بیشتر از یک پیام سادهٔ متنی است؛ پس اول این پیام با یک دکمه فرستاده می‌شود و به‌محض اینکه کاربر روی دکمه بزند، همهٔ پیام‌های بالا به‌ترتیب برایش ارسال می‌شود.
                        </p>
                        <div className="space-y-1.5">
                                <label htmlFor="dm-opener-text" className="text-xs font-medium text-amber-950">
                                        متن پیام شروع
                                </label>
                                <textarea
                                        id="dm-opener-text"
                                        value={text}
                                        onChange={(e) => onTextChange(e.target.value)}
                                        placeholder={DEFAULT_OPENER_TEXT}
                                        rows={2}
                                        maxLength={IG_BUTTON_TEXT_LIMIT}
                                        className="input resize-none"
                                />
                        </div>
                        <div className="space-y-1.5">
                                <label htmlFor="dm-opener-button" className="text-xs font-medium text-amber-950">
                                        متن دکمه
                                </label>
                                <input
                                        id="dm-opener-button"
                                        value={button}
                                        onChange={(e) => onButtonChange(e.target.value)}
                                        placeholder={DEFAULT_OPENER_BUTTON}
                                        maxLength={IG_BUTTON_TITLE_LIMIT}
                                        className="input"
                                />
                                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                        <span className="text-[12px] text-amber-900/80">پیشنهاد:</span>
                                        {OPENER_BUTTON_SUGGESTIONS.map((label) => (
                                                <button
                                                        key={label}
                                                        type="button"
                                                        onClick={() => onButtonChange(label)}
                                                        aria-pressed={(button.trim() || DEFAULT_OPENER_BUTTON) === label}
                                                        className="spatial-press inline-flex min-h-9 items-center rounded-full border border-amber-900/15 bg-white px-3.5 text-[12px] font-medium text-amber-950 transition-colors hover:bg-amber-100 aria-pressed:border-amber-900/40 aria-pressed:bg-amber-100"
                                                >
                                                        {label}
                                                </button>
                                        ))}
                                </div>
                        </div>
                        <ul className="list-disc space-y-1 ps-4 text-[12px] leading-6 text-amber-900 marker:text-amber-700/70">
                                <li>اگر کاربر در ۲۴ ساعت اخیر به پیج پیام داده باشد، پیام‌ها مستقیم و بدون این مرحله ارسال می‌شوند.</li>
                                {followGate && (
                                        <li>این پیام برای کسانی است که از قبل پیج را فالو دارند؛ بقیه ابتدا «درخواست فالو» را می‌گیرند و با زدن دکمهٔ آن، پیام‌ها ارسال می‌شود.</li>
                                )}
                                <li>اگر خالی بگذارید، متن و دکمهٔ پیش‌فرض استفاده می‌شود.</li>
                        </ul>
                </div>
        )
}

// ── Match mode segmented control ─────────────────────────────────────────
function MatchModeSelector({
        value,
        onChange,
}: {
        value: MatchMode
        onChange: (v: MatchMode) => void
}) {
        const opts: { value: MatchMode; label: string; desc: string }[] = [
                { value: 'EXACT', label: 'دقیق', desc: MATCH_MODE_DESC.EXACT },
                { value: 'CONTAINS', label: 'شامل', desc: MATCH_MODE_DESC.CONTAINS },
                { value: 'STARTS_WITH', label: 'شروع با', desc: MATCH_MODE_DESC.STARTS_WITH },
        ]
        // Single choice → the same segmented control as "which words?" above it.
        return (
                <div className="ui-seg w-full grid-flow-col [grid-auto-columns:minmax(0,1fr)]" role="radiogroup" aria-label="کلمهٔ کلیدی چطور پیدا شود؟">
                        {opts.map(({ value: v, label, desc }) => (
                                <button
                                        key={v}
                                        type="button"
                                        role="radio"
                                        aria-checked={value === v}
                                        data-active={value === v}
                                        onClick={() => onChange(v)}
                                        title={desc}
                                        className="ui-seg-tab min-h-9 px-3 text-xs"
                                >
                                        {label}
                                </button>
                        ))}
                  <SegmentIndicator />
                </div>
        )
}

// ── DM action selector (2x2 grid) ─────────────────────────────────────────
function DmActionSelector({
        value,
        onChange,
}: {
        value: ReplyMode
        onChange: (v: ReplyMode) => void
}) {
        const opts: { value: ReplyMode; label: string; desc: string; Icon: LucideIcon }[] = [
                {
                        value: 'AI',
                        label: 'پاسخ هوشمند (ایجنت)',
                        desc: 'ایجنت هوش مصنوعی پاسخ می‌دهد',
                        Icon: Bot,
                },
                {
                        value: 'SILENT',
                        label: 'جواب نده',
                        desc: 'پیام بی‌جواب می‌ماند',
                        Icon: Circle,
                },
                {
                        value: 'STOP_AI',
                        label: 'توقف پاسخ‌گویی هوش مصنوعی',
                        desc: 'پاسخ‌گویی AI برای این کاربر متوقف شود',
                        Icon: Zap,
                },
                {
                        value: 'STATIC',
                        label: 'پیام سفارشی',
                        desc: 'دنباله‌ای از پیام‌های ثابت ارسال شود',
                        Icon: MessageCircle,
                },
        ]
        return (
                <div className="grid grid-cols-2 gap-2">
                        {opts.map(({ value: v, label, desc, Icon }) => {
                                const active = value === v
                                return (
                                        <button
                                                key={v}
                                                type="button"
                                                onClick={() => onChange(v)}
                                                className={`group flex flex-col items-start gap-2 rounded-xl border p-3 text-start transition-[background-color,border-color,box-shadow,color] ${
                                                        active
                                                                ? 'border-[var(--signal)] bg-[var(--signal-soft)]'
                                                                : 'border-[var(--border-default)] bg-white hover:border-[var(--border-hover)]'
                                                }`}
                                        >
                                                <div
                                                        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                                                                active
                                                                        ? 'bg-[var(--signal)] text-white'
                                                                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                                        }`}
                                                >
                                                        <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                        <p className="text-xs font-medium text-[var(--text-primary)] leading-tight">
                                                                {label}
                                                        </p>
                                                        <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                                                                {desc}
                                                        </p>
                                                </div>
                                                {active && <Check className="absolute end-2 top-2 h-3.5 w-3.5 text-[var(--text-primary)]" />}
                                        </button>
                                )
                        })}
                </div>
        )
}

// ── COMMENT action selector (3 options) ─────────────────────────────────
function CommentActionSelector({
        replyMode,
        dmOnComment,
        onReplyModeChange,
        onDmOnCommentChange,
}: {
        replyMode: ReplyMode
        dmOnComment: boolean
        onReplyModeChange: (v: ReplyMode) => void
        onDmOnCommentChange: (v: boolean) => void
}) {
        // Map UI state to (replyMode, dmOnComment) — three discrete options.
        const picked = dmOnComment ? 'SEND_DM' : replyMode === 'SILENT' ? 'SILENT' : 'MULTI_MESSAGE'
        function pick(v: 'SILENT' | 'MULTI_MESSAGE' | 'SEND_DM') {
                if (v === 'SILENT') {
                        onReplyModeChange('SILENT')
                        onDmOnCommentChange(false)
                } else if (v === 'MULTI_MESSAGE') {
                        onReplyModeChange('MULTI_MESSAGE')
                        onDmOnCommentChange(false)
                } else {
                        // SEND_DM is a STATIC sequence delivered in the commenter's DM —
                        // NOT 'SILENT'. (Older builds stored SILENT here, which made the
                        // engine skip the reply entirely — the "commented the keyword
                        // but nothing was sent" bug.)
                        onReplyModeChange('STATIC')
                        onDmOnCommentChange(true)
                }
        }
        const opts: { value: 'SILENT' | 'MULTI_MESSAGE' | 'SEND_DM'; label: string; desc: string; Icon: LucideIcon }[] = [
                { value: 'SILENT', label: 'ریپلای نکن', desc: 'کامنت بدون پاسخ رها می‌شود', Icon: Circle },
                { value: 'MULTI_MESSAGE', label: 'یکی از پیام‌ها', desc: 'به‌صورت تصادفی یکی از گزینه‌ها', Icon: MessageSquare },
                { value: 'SEND_DM', label: 'ارسال در دایرکت', desc: 'به‌جای ریپلای عمومی، پیام‌ها در دایرکت ارسال می‌شود', Icon: Send },
        ]
        return (
                <div className="grid grid-cols-1 gap-2">
                        {opts.map(({ value: v, label, desc, Icon }) => {
                                const active = picked === v
                                return (
                                        <button
                                                key={v}
                                                type="button"
                                                onClick={() => pick(v)}
                                                className={`flex items-start gap-3 rounded-xl border p-3 text-start transition-[background-color,border-color,box-shadow,color] ${
                                                        active
                                                                ? 'border-[var(--signal)] bg-[var(--signal-soft)]'
                                                                : 'border-[var(--border-default)] bg-white hover:border-[var(--border-hover)]'
                                                }`}
                                        >
                                                <div
                                                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                                                active
                                                                        ? 'bg-[var(--signal)] text-white'
                                                                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                                        }`}
                                                >
                                                        <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0 flex-1">
                                                        <p className="text-sm font-medium text-[var(--text-primary)]">{label}</p>
                                                        <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">{desc}</p>
                                                </div>
                                                {active && <Check className="mt-1 h-4 w-4 shrink-0 text-[var(--text-primary)]" />}
                                        </button>
                                )
                        })}
                </div>
        )
}

// ── STORY action selector (2x2 grid) ──────────────────────────────────────
function StoryActionSelector({
        value,
        onChange,
}: {
        value: ReplyMode
        onChange: (v: ReplyMode) => void
}) {
        const opts: { value: ReplyMode; label: string; desc: string; Icon: LucideIcon }[] = [
                { value: 'AI', label: 'پاسخ هوشمند', desc: 'ایجنت هوش مصنوعی پاسخ می‌دهد', Icon: Bot },
                { value: 'STATIC', label: 'پیام سفارشی', desc: 'دنباله‌ای از پیام‌های ثابت', Icon: MessageCircle },
                { value: 'SILENT', label: 'بدون پاسخ', desc: 'استوری بدون پاسخ رها می‌شود', Icon: Circle },
                { value: 'STOP_AI', label: 'توقف هوش مصنوعی', desc: 'پاسخ‌گویی AI برای این کاربر متوقف شود', Icon: Zap },
        ]
        return (
                <div className="grid grid-cols-2 gap-2">
                        {opts.map(({ value: v, label, desc, Icon }) => {
                                const active = value === v
                                return (
                                        <button
                                                key={v}
                                                type="button"
                                                onClick={() => onChange(v)}
                                                className={`group flex flex-col items-start gap-2 rounded-xl border p-3 text-start transition-[background-color,border-color,box-shadow,color] ${
                                                        active
                                                                ? 'border-[var(--signal)] bg-[var(--signal-soft)]'
                                                                : 'border-[var(--border-default)] bg-white hover:border-[var(--border-hover)]'
                                                }`}
                                        >
                                                <div
                                                        className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                                                                active
                                                                        ? 'bg-[var(--signal)] text-white'
                                                                        : 'bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                                                        }`}
                                                >
                                                        <Icon className="h-4 w-4" />
                                                </div>
                                                <div className="min-w-0">
                                                        <p className="text-xs font-medium text-[var(--text-primary)] leading-tight">
                                                                {label}
                                                        </p>
                                                        <p className="mt-0.5 text-[12px] leading-relaxed text-[var(--text-secondary)]">
                                                                {desc}
                                                        </p>
                                                </div>
                                                {active && <Check className="absolute end-2 top-2 h-3.5 w-3.5 text-[var(--text-primary)]" />}
                                        </button>
                                )
                        })}
                </div>
        )
}

// ── Message Builder (the key feature) ────────────────────────────────────
function MessageBuilder({
        messages,
        onAdd,
        onUpdate,
        onRemove,
        onMove,
        }: {
                messages: AutomationMessage[]
        onAdd: (t: MessageType) => void
        onUpdate: (id: string, patch: Partial<AutomationMessage>) => void
        onRemove: (id: string) => void
        onMove: (id: string, dir: -1 | 1) => void
}) {
        // All six message types the builder supports. AUDIO and VIDEO are now
        // first-class options (previously only IMAGE existed, with a misleading
        // "عکس، وویس، ویدیو" label that only ever created an IMAGE entry).
        //
        // Note: PRODUCT (single-card) is intentionally NOT in this list anymore.
        // PRODUCT_LIST handles both cases — when the user picks a single product
        // the engine sends a regular product card (no carousel chrome), and when
        // they pick 2+ it sends a horizontal carousel. This collapses two
        // near-identical buttons into one and removes a recurring source of
        // confusion ("which one do I pick?").
        // The legacy PRODUCT type is still rendered in MessageCard (and still
        // round-trips through the API/engine) so existing scenarios that use it
        // remain editable — only NEW PRODUCT entries can't be created from the UI.
        const addOptions: { value: MessageType; label: string; Icon: LucideIcon }[] = [
                { value: 'TEXT', label: 'متن', Icon: Type },
                { value: 'IMAGE', label: 'عکس', Icon: ImagePlus },
                { value: 'AUDIO', label: 'صوت', Icon: Mic },
                { value: 'VIDEO', label: 'ویدیو', Icon: Film },
                { value: 'QUICK_REPLY', label: 'کلید', Icon: KeyRound },
                { value: 'PRODUCT_LIST', label: 'ویترین محصولات', Icon: Layers },
        ]

        return (
                <div className="space-y-3">
                        {/* Header: count badge + hint — makes it OBVIOUS the user can stack messages. */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--bg-base)] px-2.5 py-1 text-[12px] font-medium text-[var(--text-secondary)]">
                                        <MessageCircle className="h-3 w-3" />
                                        {messages.length > 0
                                                ? `${messages.length.toLocaleString('fa-IR')} پیام`
                                                : 'بدون پیام'}
                                </span>
                                <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                                        چند پیام پشت‌سر هم — به‌ترتیب ارسال می‌شوند.
                                </p>
                        </div>

                        {messages.length === 0 && (
                                <div className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--bg-base)] p-6 text-center">
                                        <MessageCircle className="mx-auto h-6 w-6 text-[var(--text-muted)]" />
                                        <p className="mt-2 text-xs text-[var(--text-secondary)]">
                                                هنوز پیامی اضافه نشده. با یکی از دکمه‌های زیر شروع کنید.
                                        </p>
                                </div>
                        )}

                        {messages.map((m, idx) => (
                                <MessageCard
                                        key={m.id}
                                        message={m}
                                        index={idx}
                                        total={messages.length}
                                        onUpdate={(patch) => onUpdate(m.id, patch)}
                                        onRemove={() => onRemove(m.id)}
                                        onMoveUp={() => onMove(m.id, -1)}
                                        onMoveDown={() => onMove(m.id, 1)}
                                />
                        ))}

                        {/* Add-message buttons — one per type, always visible. Each button
                            is a self-contained pill with the type's icon + label, so the user
                            sees at a glance every kind of message they can add. No hidden
                            dropdown, no guessing. */}
                        {/* White tiles straight on the card (no grey frame around grey
                            tiles, which read as disabled fields); the "+" says each one
                            adds something. */}
                        <div>
                                <p className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">
                                        افزودن پیام
                                </p>
                                <div className="grid grid-cols-3 gap-2">
                                        {addOptions.map(({ value, label, Icon }) => (
                                                <button
                                                        key={value}
                                                        type="button"
                                                        onClick={() => onAdd(value)}
                                                        className="spatial-press spatial-press--flat group relative flex flex-col items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-2 py-2.5 text-[12px] font-medium text-[var(--text-secondary)] shadow-[var(--shadow-xs)] transition-[border-color,box-shadow,color,transform] hover:border-[var(--signal)] hover:text-[var(--text-primary)] hover:shadow-[0_0_0_3px_var(--signal-soft)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                                >
                                                        <Plus aria-hidden className="absolute end-1.5 top-1.5 h-3 w-3 text-[var(--text-hint)] transition-colors group-hover:text-[var(--signal)]" />
                                                        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--bg-muted)] text-[var(--text-secondary)] transition-colors group-hover:bg-[var(--signal-soft)] group-hover:text-[var(--signal-strong)]">
                                                                <Icon className="h-3.5 w-3.5" />
                                                        </span>
                                                        {label}
                                                </button>
                                        ))}
                                </div>
                        </div>
                </div>
        )
}

function MessageCard({
        message,
        index,
        total,
        onUpdate,
        onRemove,
        onMoveUp,
        onMoveDown,
}: {
        message: AutomationMessage
        index: number
        total: number
        onUpdate: (patch: Partial<AutomationMessage>) => void
        onRemove: () => void
        onMoveUp: () => void
        onMoveDown: () => void
}) {
        // Voice-recorder upload state — local to this card so each card tracks
        // its own upload independently.
        const [voiceUploading, setVoiceUploading] = useState(false)
        const [voiceProgress, setVoiceProgress] = useState(0)
        const [voiceError, setVoiceError] = useState<string | null>(null)
        const problem = messageProblem(message)

        const typeLabel =
                message.type === 'TEXT'
                        ? 'متن'
                        : message.type === 'IMAGE'
                                ? 'عکس'
                                : message.type === 'AUDIO'
                                        ? 'وویس'
                                        : message.type === 'VIDEO'
                                                ? 'ویدیو'
                                                : message.type === 'QUICK_REPLY'
                                                        ? 'کلید'
                                                        : 'ویترین محصولات'
        const TypeIcon =
                message.type === 'TEXT'
                        ? Type
                        : message.type === 'IMAGE'
                                ? ImagePlus
                                : message.type === 'AUDIO'
                                        ? Mic
                                        : message.type === 'VIDEO'
                                                ? Film
                                                : message.type === 'QUICK_REPLY'
                                                        ? KeyRound
                                                        : ShoppingBag

        // Synthesize a MediaItem[] from the existing `message.mediaUrl` so the
        // MediaUploader shows a preview on edit instead of rendering empty.
        // Per the updated MediaItem contract: `file` is null for `initial`
        // items reconstructed from an existing S3 URL, and `remoteUrl` carries
        // the real S3 URL (so `item.remoteUrl ?? item.url` is the saved URL).
        const initialItems: MediaItem[] | undefined = useMemo((): MediaItem[] | undefined => {
                if (!message.mediaUrl) return undefined
                const kind: MediaItem['kind'] =
                        message.type === 'AUDIO' ? 'AUDIO' : message.type === 'VIDEO' ? 'VIDEO' : 'IMAGE'
                const item: MediaItem = {
                        id: `existing-${message.id}`,
                        kind,
                        file: null,
                        url: message.mediaUrl,
                        remoteUrl: message.mediaUrl,
                        uploaded: true,
                        progress: 100,
                        error: null,
                }
                return [item]
        }, [message.id, message.mediaUrl, message.type])

        // Upload a recorded voice blob to S3 via the shared IG uploads endpoint,
        // then store the returned HTTPS URL in `message.mediaUrl`.
        async function uploadVoice(blob: Blob) {
                setVoiceUploading(true)
                setVoiceProgress(0)
                setVoiceError(null)
                try {
                        const formData = new FormData()
                        formData.append(
                                'files',
                                new File([blob], `voice-${Date.now()}.webm`, { type: blob.type || 'audio/webm' }),
                        )
                        // XHR so the row shows real progress, like every other upload.
                        const { response } = await uploadFileWithProgress('/api/uploads/instagram', formData, setVoiceProgress)
                        const url = (response as { files?: Array<{ url?: string }> } | null)?.files?.[0]?.url
                        if (!url) {
                                setVoiceError('آپلود صوت ناموفق بود.')
                                return
                        }
                        onUpdate({ mediaUrl: url })
                } catch (error) {
                        const code = error instanceof Error ? error.message : ''
                        setVoiceError(code === 'PLAN_BLOCKED'
                                ? 'برای آپلود رسانهٔ اتوماسیون، دورهٔ آزمایشی یا اشتراک فعال لازم است.'
                                : 'آپلود صوت ناموفق بود.')
                } finally {
                        setVoiceUploading(false)
                }
        }

        return (
                <div className="rounded-xl border border-[var(--border-default)] bg-[var(--bg-base)] p-3">
                        {/* Card header */}
                        <div className="mb-2.5 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                        <span className="num-center flex h-5 w-5 items-center justify-center rounded-md bg-[var(--bg-muted)] text-[12px] font-medium text-[var(--text-secondary)]">
                                                {(index + 1).toLocaleString('fa-IR')}
                                        </span>
                                        <div className="flex h-6 w-6 items-center justify-center rounded-md bg-[var(--bg-surface)] text-[var(--text-secondary)]">
                                                <TypeIcon className="h-3 w-3" />
                                        </div>
                                        <span className="text-[12px] font-medium text-[var(--text-secondary)]">{typeLabel}</span>
                                </div>
                                <div className="flex items-center gap-0.5">
                                        <button
                                                type="button"
                                                onClick={onMoveUp}
                                                disabled={index === 0}
                                                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 lg:h-7 lg:w-7"
                                                aria-label="بالا"
                                        >
                                                <ArrowUp className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                                type="button"
                                                onClick={onMoveDown}
                                                disabled={index === total - 1}
                                                className="inline-flex h-9 w-9 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] disabled:opacity-30 lg:h-7 lg:w-7"
                                                aria-label="پایین"
                                        >
                                                <ArrowDown className="h-3.5 w-3.5" />
                                        </button>
                                        <button
                                                type="button"
                                                onClick={onRemove}
                                                className={cn(DANGER_ICON_BUTTON, 'size-9 rounded-md lg:size-7')}
                                                aria-label="حذف"
                                        >
                                                <Trash2 className="h-3.5 w-3.5" />
                                        </button>
                                </div>
                        </div>

                        {/* Card body — by type */}
                        {message.type === 'TEXT' && (
                                <div className="space-y-1">
                                        <textarea
                                                value={message.text}
                                                onChange={(e) => onUpdate({ text: e.target.value })}
                                                placeholder="مثلاً سلام! برای مشاهده قیمت‌ها به دایرکت مراجعه کنید."
                                                rows={3}
                                                maxLength={IG_SINGLE_TEXT_LIMIT}
                                                aria-label="متن پیام"
                                                className="input resize-none"
                                        />
                                        <div className="flex justify-end">
                                                <CharCount length={message.text.length} limit={IG_SINGLE_TEXT_LIMIT} />
                                        </div>
                                </div>
                        )}

                        {(message.type === 'IMAGE' ||
                                message.type === 'AUDIO' ||
                                message.type === 'VIDEO') && (
                                <div className="space-y-3">
                                        {/* AUDIO: show EITHER the recorder OR the uploaded-file preview,
                                            never both at once. When a file is already uploaded
                                            (message.mediaUrl set), show the audio player + a "حذف"
                                            button. Otherwise show the recorder + the upload fallback. */}
                                        {message.type === 'AUDIO' && message.mediaUrl ? (
                                                <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                                                        <p className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
                                                                <Mic className="h-3.5 w-3.5" />
                                                                ویس ضبط‌شده
                                                        </p>
                                                        <audio src={message.mediaUrl} controls className="h-9 w-full" />
                                                        <button
                                                                type="button"
                                                                onClick={() => onUpdate({ mediaUrl: undefined })}
                                                                className={cn('inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[12px] transition-colors', DANGER_QUIET_TONE, 'shadow-none')}
                                                        >
                                                                <Trash2 className="h-3 w-3" />
                                                                حذف و ضبط دوباره
                                                        </button>
                                                </div>
                                        ) : message.type === 'AUDIO' ? (
                                                <div className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-3">
                                                        <p className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
                                                                <Mic className="h-3.5 w-3.5" />
                                                                ضبط صدا
                                                        </p>
                                                        <VoiceRecorder
                                                                onRecorded={(blob) => void uploadVoice(blob)}
                                                                onCleared={() => onUpdate({ mediaUrl: undefined })}
                                                                maxSeconds={60}
                                                        />
                                                        {voiceUploading && (
                                                                <p className="ui-upload-enter inline-flex items-center gap-2 text-[12px] text-[var(--text-muted)]">
                                                                        <UploadProgressBadge state="uploading" progress={voiceProgress} size={20} label="صوت" />
                                                                        <span className="tabular-nums">{voiceProgress > 0 ? `در حال آپلود… ${Math.round(voiceProgress).toLocaleString('fa-IR')}٪` : 'در حال آپلود…'}</span>
                                                                </p>
                                                        )}
                                                        {voiceError && (
                                                                <p className="inline-flex items-center gap-1.5 text-[12px] text-[var(--danger)]">
                                                                        <AlertCircle className="h-3 w-3" />
                                                                        {voiceError}
                                                                </p>
                                                        )}
                                                </div>
                                        ) : null}

                                        {/* MediaUploader only for IMAGE/VIDEO. For AUDIO, the recorder
                                            above handles file capture; no duplicate uploader. */}
                                        {message.type !== 'AUDIO' && (
                                                <div className="space-y-2">
                                                        <MediaUploader
                                                                kind={message.type}
                                                                maxImages={1}
                                                                initial={initialItems}
                                                                onChange={(items: MediaItem[]) => {
                                                                        if (items.length === 0) {
                                                                                onUpdate({ mediaUrl: undefined })
                                                                                return
                                                                        }
                                                                        const first = items[0]
                                                                // Per the MediaUploader contract: prefer `remoteUrl`
                                                                // (the real S3 URL) and fall back to `url` (which
                                                                // may be a blob: URL while still uploading).
                                                                const savedUrl = first.remoteUrl ?? first.url
                                                                onUpdate({
                                                                        mediaUrl: savedUrl,
                                                                        text: first.caption ?? message.text,
                                                                })
                                                        }}
                                                />
                                                </div>
                                        )}

                                        {message.type === 'IMAGE' && (
                                                <div className="space-y-1.5">
                                                        <div className="flex items-center justify-between gap-2">
                                                                <label
                                                                        htmlFor={`${message.id}-caption`}
                                                                        className="text-[12px] font-medium text-[var(--text-secondary)]"
                                                                >
                                                                        کپشن (اختیاری)
                                                                </label>
                                                                {message.text.length > 0 && (
                                                                        <CharCount length={message.text.length} limit={IG_SINGLE_TEXT_LIMIT} />
                                                                )}
                                                        </div>
                                                        <input
                                                                id={`${message.id}-caption`}
                                                                value={message.text}
                                                                onChange={(e) => onUpdate({ text: e.target.value })}
                                                                placeholder="مثلاً تخفیف ویژه تا پایان هفته"
                                                                maxLength={IG_SINGLE_TEXT_LIMIT}
                                                                className="input"
                                                        />
                                                </div>
                                        )}

                                        {/* Instagram delivers a video without a caption — say so
                                            instead of offering a field that is never sent. */}
                                        {message.type === 'VIDEO' && (
                                                <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                                                        ویدیو در دایرکت بدون کپشن فرستاده می‌شود؛ توضیح آن را با یک پیام «متن» بعد از ویدیو بنویسید.
                                                </p>
                                        )}
                                </div>
                        )}

                        {message.type === 'QUICK_REPLY' && (
                                <KeyMessageFields message={message} onUpdate={onUpdate} />
                        )}

                        {message.type === 'PRODUCT' && (
                                <div className="space-y-3">
                                        <ProductPicker
                                                selectedId={message.productId}
                                                onSelect={(p) =>
                                                        onUpdate({
                                                                productId: p.id,
                                                        })
                                                }
                                        />
                                        {message.productId && (
                                                <div className="space-y-1.5">
                                                        <label className="text-[12px] font-medium text-[var(--text-secondary)]">
                                                                متن همراه (اختیاری)
                                                        </label>
                                                        <input
                                                                value={message.text}
                                                                onChange={(e) => onUpdate({ text: e.target.value })}
                                                                placeholder="مثلاً این محصول رو دیدی؟"
                                                                className="input"
                                                        />
                                                </div>
                                        )}
                                </div>
                        )}

                        {message.type === 'PRODUCT_LIST' && (
                                <div className="space-y-3">
                                        <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                                                یک محصول به‌شکل یک کارت می‌رود؛ دو تا یا بیشتر، ویترینی که افقی ورق می‌خورد. ترتیب را با فلش‌های بالا و پایین عوض کنید. حداکثر ۱۰ محصول.
                                        </p>
                                        <MultiProductPicker
                                                selectedIds={message.productIds ?? []}
                                                onChange={(ids) => onUpdate({ productIds: ids })}
                                        />
                                </div>
                        )}

                        {problem && (
                                <p role="status" className="mt-2.5 flex items-start gap-1.5 text-[12px] leading-relaxed text-[var(--amber)]">
                                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                        {problem}
                                </p>
                        )}
                </div>
        )
}

/** «۱۲ / ۶۴۰» beside a field — red once the text passes Instagram's limit. */
function CharCount({ length, limit }: { length: number; limit: number }) {
        return (
                <span
                        className={cn(
                                'shrink-0 text-[12px] tabular-nums',
                                length > limit ? 'font-semibold text-[var(--danger)]' : 'text-[var(--text-muted)]',
                        )}
                >
                        {length.toLocaleString('fa-IR')} / {limit.toLocaleString('fa-IR')}
                </span>
        )
}

// ── Key message (text + up to 3 keys) ─────────────────────────────────────
//
// Instagram has two places for keys, and they are not interchangeable:
//   inside the bubble — stays in the chat; a key sends text OR opens a link.
//   reply chips       — above the keyboard, gone after one tap; text only.
// The form asks for the place first and offers the link choice only where
// Instagram can honour it.
function KeyMessageFields({
        message,
        onUpdate,
}: {
        message: AutomationMessage
        onUpdate: (patch: Partial<AutomationMessage>) => void
}) {
        const chips = message.buttonType === 'quick_reply'
        const textLimit = igKeyTextLimit(message.buttonType)
        const buttons = message.buttons ?? []
        const unsentLinks = chips ? buttons.filter((b) => b.url?.trim()).length : 0
        const places: Array<{ value: 'button' | 'quick_reply'; title: string; note: string }> = [
                { value: 'button', title: 'داخل حباب پیام', note: 'می‌ماند · متن یا لینک' },
                { value: 'quick_reply', title: 'دکمهٔ پاسخ سریع', note: 'محو می‌شود · فقط متن' },
        ]

        return (
                <div className="space-y-4">
                        <div className="space-y-1.5">
                                <div className="flex items-center justify-between gap-2">
                                        <label
                                                htmlFor={`${message.id}-text`}
                                                className="text-[12px] font-medium text-[var(--text-secondary)]"
                                        >
                                                متن پیام
                                        </label>
                                        <CharCount length={message.text.length} limit={textLimit} />
                                </div>
                                <textarea
                                        id={`${message.id}-text`}
                                        value={message.text}
                                        onChange={(e) => onUpdate({ text: e.target.value })}
                                        placeholder="مثلاً چه اطلاعاتی نیاز داری؟"
                                        rows={2}
                                        maxLength={textLimit}
                                        className="input resize-none"
                                />
                        </div>

                        <div className="space-y-1.5">
                                <span id={`${message.id}-place`} className="block text-[12px] font-medium text-[var(--text-secondary)]">
                                        جای کلیدها
                                </span>
                                <div className="ui-seg grid-cols-2" role="radiogroup" aria-labelledby={`${message.id}-place`}>
                                        {places.map((place) => {
                                                const active = chips ? place.value === 'quick_reply' : place.value === 'button'
                                                return (
                                                        <button
                                                                key={place.value}
                                                                type="button"
                                                                role="radio"
                                                                aria-checked={active}
                                                                data-active={active}
                                                                onClick={() => onUpdate({ buttonType: place.value })}
                                                                className="ui-seg-tab flex-col gap-0 px-2 py-1.5 text-center"
                                                        >
                                                                <span className="text-[13px] font-semibold leading-5">{place.title}</span>
                                                                <span className="text-[12px] leading-4 text-[var(--text-muted)]">{place.note}</span>
                                                        </button>
                                                )
                                        })}
                                  <SegmentIndicator />
                                </div>
                                <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                                        {chips
                                                ? 'دکمه‌های پاسخ سریع بالای کادر نوشتن می‌آیند و با اولین لمس یا پیام بعدی محو می‌شوند.'
                                                : 'کلیدها زیر متن، داخل همان حباب می‌مانند و در «درخواست‌های پیام» هم دیده می‌شوند.'}
                                </p>
                                {unsentLinks > 0 && (
                                        <p className="flex items-start gap-1.5 text-[12px] leading-relaxed text-[var(--amber)]">
                                                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                                                دکمهٔ پاسخ سریع لینک باز نمی‌کند؛ لینک {unsentLinks.toLocaleString('fa-IR')} کلید ذخیره نمی‌شود. برای کلید لینک‌دار «داخل حباب پیام» را انتخاب کنید.
                                        </p>
                                )}
                        </div>

                        <ButtonBuilder
                                buttons={buttons}
                                allowLinks={!chips}
                                onChange={(next) => onUpdate({ buttons: next })}
                        />
                </div>
        )
}

// ── Button Builder ────────────────────────────────────────────────────────
//
// One card per key: its title (≤ 20 characters — Instagram cuts the rest),
// what a tap does («متن» / «لینک») and, for a link key, the
// address. `url` present on a button — even empty — means «link key»; absent
// means the key sends its title back as the customer's message.
function ButtonBuilder({
        buttons,
        allowLinks,
        onChange,
}: {
        buttons: QuickReplyButton[]
        /** False for reply chips — Instagram only lets them send text. */
        allowLinks: boolean
        onChange: (b: QuickReplyButton[]) => void
}) {
        // A link typed and then switched off comes back if the operator switches
        // on again (a mis-tap on a phone must not cost a pasted address).
        const stashedUrls = useRef<Record<number, string>>({})

        function update(idx: number, patch: Partial<QuickReplyButton>) {
                onChange(buttons.map((b, i) => (i === idx ? { ...b, ...patch } : b)))
        }

        function setLink(idx: number, link: boolean) {
                const button = buttons[idx]
                if (link === (button.url !== undefined)) return
                if (link) {
                        update(idx, { url: stashedUrls.current[idx] ?? '' })
                } else {
                        stashedUrls.current[idx] = button.url ?? ''
                        onChange(buttons.map((b, i) => (i === idx ? { title: b.title } : b)))
                }
        }

        function remove(idx: number) {
                stashedUrls.current = {}
                onChange(buttons.filter((_, i) => i !== idx))
        }

        function move(idx: number, dir: -1 | 1) {
                const target = idx + dir
                if (target < 0 || target >= buttons.length) return
                stashedUrls.current = {}
                const next = buttons.slice()
                const [item] = next.splice(idx, 1)
                next.splice(target, 0, item)
                onChange(next)
        }

        function add() {
                if (buttons.length >= IG_BUTTONS_PER_MESSAGE) return
                onChange([...buttons, { title: '' }])
        }

        const iconButton =
                'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-30'

        return (
                <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                                <span className="text-[12px] font-medium text-[var(--text-secondary)]">کلیدها</span>
                                <span className="text-[12px] tabular-nums text-[var(--text-muted)]">
                                        {buttons.length.toLocaleString('fa-IR')} از {IG_BUTTONS_PER_MESSAGE.toLocaleString('fa-IR')}
                                </span>
                        </div>

                        {buttons.map((b, idx) => {
                                const number = (idx + 1).toLocaleString('fa-IR')
                                const isLink = allowLinks && b.url !== undefined
                                const url = b.url ?? ''
                                const badUrl = isLink && url.trim() !== '' && !isValidButtonUrl(url)
                                return (
                                        <div
                                                key={idx}
                                                role="group"
                                                aria-label={`کلید ${number}`}
                                                className="space-y-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5"
                                        >
                                                {/* Title + its counter, then reorder / delete. */}
                                                <div className="flex items-center gap-1.5">
                                                        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[var(--bg-muted)] text-[12px] font-medium text-[var(--text-secondary)]">
                                                                {number}
                                                        </span>
                                                        <input
                                                                value={b.title}
                                                                onChange={(e) => update(idx, { title: e.target.value.slice(0, IG_BUTTON_TITLE_LIMIT) })}
                                                                placeholder="عنوان کلید — مثلاً قیمت‌ها"
                                                                maxLength={IG_BUTTON_TITLE_LIMIT}
                                                                dir="auto"
                                                                aria-label={`عنوان کلید ${number}`}
                                                                className="input min-w-0 flex-1 !px-3 text-sm"
                                                        />
                                                        <CharCount length={b.title.length} limit={IG_BUTTON_TITLE_LIMIT} />
                                                </div>

                                                {allowLinks && (
                                                        <div className="ui-seg grid-cols-2" role="radiogroup" aria-label={`کار کلید ${number}`}>
                                                                <button
                                                                        type="button"
                                                                        role="radio"
                                                                        aria-checked={!isLink}
                                                                        data-active={!isLink}
                                                                        onClick={() => setLink(idx, false)}
                                                                        className="ui-seg-tab text-[13px]"
                                                                >
                                                                        <Type className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                                        متن
                                                                </button>
                                                                <button
                                                                        type="button"
                                                                        role="radio"
                                                                        aria-checked={isLink}
                                                                        data-active={isLink}
                                                                        onClick={() => setLink(idx, true)}
                                                                        className="ui-seg-tab text-[13px]"
                                                                >
                                                                        <Link2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                                        لینک
                                                                </button>
                                                          <SegmentIndicator />
                                                        </div>
                                                )}

                                                {isLink && (
                                                        <div className="space-y-1">
                                                                <input
                                                                        // Not type="url": the browser's own bubble would
                                                                        // fight the hint below. The keyboard still is.
                                                                        type="text"
                                                                        inputMode="url"
                                                                        autoCapitalize="none"
                                                                        autoCorrect="off"
                                                                        spellCheck={false}
                                                                        value={url}
                                                                        onChange={(e) => update(idx, { url: e.target.value })}
                                                                        // «example.com» becomes «https://example.com» on leaving the field.
                                                                        onBlur={() => update(idx, { url: normalizeButtonUrl(url) })}
                                                                        placeholder="https://example.com/page"
                                                                        dir="ltr"
                                                                        aria-label={`لینک کلید ${number}`}
                                                                        aria-invalid={badUrl}
                                                                        className={cn('input !px-3 text-sm', badUrl && '!border-[var(--danger)]')}
                                                                />
                                                                {badUrl && (
                                                                        <p className="text-[12px] text-[var(--danger)]">
                                                                                این آدرس معتبر نیست. نمونه: https://example.com/page
                                                                        </p>
                                                                )}
                                                        </div>
                                                )}

                                                <div className="flex items-center justify-between gap-2">
                                                        <p className="min-w-0 text-[12px] leading-relaxed text-[var(--text-muted)]">
                                                                {isLink
                                                                        ? 'با لمس، این صفحه برای مشتری باز می‌شود.'
                                                                        : 'با لمس، همین عنوان به‌جای مشتری فرستاده می‌شود.'}
                                                        </p>
                                                        <div className="flex shrink-0 items-center">
                                                                {buttons.length > 1 && (
                                                                        <>
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => move(idx, -1)}
                                                                                        disabled={idx === 0}
                                                                                        className={iconButton}
                                                                                        aria-label={`بالا بردن کلید ${number}`}
                                                                                >
                                                                                        <ArrowUp className="h-4 w-4" />
                                                                                </button>
                                                                                <button
                                                                                        type="button"
                                                                                        onClick={() => move(idx, 1)}
                                                                                        disabled={idx === buttons.length - 1}
                                                                                        className={iconButton}
                                                                                        aria-label={`پایین بردن کلید ${number}`}
                                                                                >
                                                                                        <ArrowDown className="h-4 w-4" />
                                                                                </button>
                                                                        </>
                                                                )}
                                                                <button
                                                                        type="button"
                                                                        onClick={() => remove(idx)}
                                                                        className={cn(DANGER_ICON_BUTTON, 'size-9 rounded-lg')}
                                                                        aria-label={`حذف کلید ${number}`}
                                                                >
                                                                        <Trash2 className="h-4 w-4" />
                                                                </button>
                                                        </div>
                                                </div>
                                        </div>
                                )
                        })}

                        {buttons.length < IG_BUTTONS_PER_MESSAGE ? (
                                <button
                                        type="button"
                                        onClick={add}
                                        className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-btn border border-dashed border-[var(--border-default)] px-3 text-[13px] font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                                >
                                        <Plus className="h-4 w-4" />
                                        {buttons.length === 0 ? 'افزودن اولین کلید' : 'افزودن کلید'}
                                </button>
                        ) : (
                                <p className="text-[12px] text-[var(--text-muted)]">
                                        اینستاگرام در هر پیام حداکثر {IG_BUTTONS_PER_MESSAGE.toLocaleString('fa-IR')} کلید نشان می‌دهد.
                                </p>
                        )}

                        {buttons.length > 0 && (
                                <p className="text-[12px] leading-relaxed text-[var(--text-muted)]">
                                        لمسِ کلیدِ «متن» مثل پیام خود مشتری است؛ سناریوی دایرکتی که همین عنوان را کلمهٔ کلیدی دارد به آن جواب می‌دهد.
                                </p>
                        )}
                </div>
        )
}

// ── Product picker (search + select from /api/products) ──────────────────
interface ProductLite {
        id: string
        name: string
        price: number | null
        images: string[]
}

// ── Shared paged product list (v3.3) ────────────────────────────────────
// Pickers used to load the FULL product list on open — with hundreds of
// products that meant a slow first paint and a heavy payload. Now the first
// page is the 10 NEWEST products ("۱۰ تا آخر"), search runs server-side, and
// more pages stream in via infinite scroll (or the "نمایش بیشتر" button).
const PICKER_PAGE_SIZE = 10

interface PagedProductList {
        items: ProductLite[]
        total: number
        loading: boolean
        loadingMore: boolean
        hasMore: boolean
        loadMore: () => void
        handleListScroll: (e: UIEvent<HTMLDivElement>) => void
}

function useProductPickerPages(open: boolean, q: string): PagedProductList {
        const [items, setItems] = useState<ProductLite[]>([])
        const [total, setTotal] = useState(0)
        const [loading, setLoading] = useState(false)
        const [loadingMore, setLoadingMore] = useState(false)
        const [hasMore, setHasMore] = useState(false)
        // Request sequence — guards against an older page-1 response arriving
        // after a newer one (typing while a fetch is in flight).
        const seqRef = useRef(0)
        // Latest items/query for the imperative loadMore (avoids stale closure).
        const stateRef = useRef({ items: [] as ProductLite[], q: '' })
        stateRef.current = { items, q: q.trim() }

        // (Re)load the FIRST page: immediately when the picker opens or the
        // query is cleared, debounced 300 ms while the user is typing.
        useEffect(() => {
                if (!open) return
                let cancelled = false
                const run = () => {
                        const seq = ++seqRef.current
                        setLoading(true)
                        const params = new URLSearchParams({
                                sort: 'newest',
                                limit: String(PICKER_PAGE_SIZE),
                        })
                        if (q.trim()) params.set('q', q.trim())
                        fetch(`/api/products?${params.toString()}`)
                                .then((r) => r.json())
                                .then((d: { products?: ProductLite[]; total?: number }) => {
                                        if (cancelled || seq !== seqRef.current) return
                                        const list = (d.products ?? []) as ProductLite[]
                                        const t = d.total ?? list.length
                                        setItems(list)
                                        setTotal(t)
                                        setHasMore(list.length < t)
                                })
                                .catch(() => {})
                                .finally(() => {
                                        if (!cancelled && seq === seqRef.current) setLoading(false)
                                })
                }
                if (q.trim()) {
                        const timer = setTimeout(run, 300)
                        return () => {
                                cancelled = true
                                clearTimeout(timer)
                        }
                }
                run()
                return () => {
                        cancelled = true
                }
        }, [open, q])

        // Append the next page (called by the scroll handler / "نمایش بیشتر").
        async function loadMore() {
                const { items: current, q: query } = stateRef.current
                if (loading || loadingMore || !hasMore || current.length === 0) return
                const seq = ++seqRef.current
                setLoadingMore(true)
                const params = new URLSearchParams({
                        sort: 'newest',
                        limit: String(PICKER_PAGE_SIZE),
                        offset: String(current.length),
                })
                if (query) params.set('q', query)
                try {
                        const r = await fetch(`/api/products?${params.toString()}`)
                        const d = (await r.json()) as { products?: ProductLite[]; total?: number }
                        if (seq !== seqRef.current) return
                        const list = (d.products ?? []) as ProductLite[]
                        const seen = new Set(current.map((x) => x.id))
                        const merged = [...current, ...list.filter((x) => x.id && !seen.has(x.id))]
                        const newTotal = d.total ?? merged.length
                        setItems(merged)
                        setTotal(newTotal)
                        setHasMore(merged.length < newTotal)
                } catch {
                        // Keep the current page; scrolling again retries.
                } finally {
                        if (seq === seqRef.current) setLoadingMore(false)
                }
        }

        // Infinite scroll: fetch the next page when the list nears its bottom.
        function handleListScroll(e: UIEvent<HTMLDivElement>) {
                const el = e.currentTarget
                if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) void loadMore()
        }

        return { items, total, loading, loadingMore, hasMore, loadMore, handleListScroll }
}

/** Footer chip: "x از y محصول" + load-more affordance for paged pickers. */
function PickerListFooter({ loadingMore, hasMore, shown, total, onMore }: { loadingMore: boolean; hasMore: boolean; shown: number; total: number; onMore: () => void }) {
        if (total <= 0 && !hasMore) return null
        return (
                <div className="flex items-center justify-center gap-2 border-t border-[var(--border-subtle)] px-3 py-2 text-[12px] text-[var(--text-muted)]">
                        {loadingMore ? (
                                <>
                                        <Spinner size={12} />
                                        در حال بارگذاری…
                                </>
                        ) : hasMore ? (
                                <button
                                        type="button"
                                        onClick={onMore}
                                        className="transition-colors hover:text-[var(--text-secondary)]"
                                >
                                        نمایش بیشتر ({shown.toLocaleString('fa-IR')} از {total.toLocaleString('fa-IR')})
                                </button>
                        ) : (
                                <span>
                                        {shown.toLocaleString('fa-IR')} از {total.toLocaleString('fa-IR')} محصول
                                </span>
                        )}
                </div>
        )
}

function ProductPicker({
        selectedId,
        onSelect,
}: {
        selectedId?: string
        onSelect: (p: ProductLite) => void
}) {
        const [open, setOpen] = useState(false)
        const [q, setQ] = useState('')
        const [selected, setSelected] = useState<ProductLite | null>(null)
        const { items, total, loading, loadingMore, hasMore, loadMore, handleListScroll } =
                useProductPickerPages(open, q)

        // Resolve the selected product (for the chip display).
        useEffect(() => {
                if (!selectedId) {
                        setSelected(null)
                        return
                }
                // Try from the already-loaded items first, then fetch.
                const found = items.find((p) => p.id === selectedId)
                if (found) {
                        setSelected(found)
                        return
                }
                fetch(`/api/products/${selectedId}`)
                        .then((r) => r.json())
                        .then((d) => (d as { product?: ProductLite }).product && setSelected((d as { product: ProductLite }).product))
                        .catch(() => {})
                // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [selectedId])

        return (
                <div className="space-y-2">
                        {selected ? (
                                <div className="flex items-center gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2.5">
                                        <ProductThumb product={selected} />
                                        <div className="min-w-0 flex-1">
                                                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                                        {selected.name}
                                                </p>
                                                <p className="text-[12px] text-[var(--text-secondary)]">
                                                        {selected.price != null
                                                                ? `${selected.price.toLocaleString('fa-IR')} تومان`
                                                                : 'بدون قیمت'}
                                                </p>
                                        </div>
                                        <button
                                                type="button"
                                                onClick={() => {
                                                        setSelected(null)
                                                        onSelect({ id: '', name: '', price: null, images: [] })
                                                }}
                                                className="text-[var(--text-muted)] hover:text-[var(--danger)]"
                                                aria-label="حذف انتخاب"
                                        >
                                                <X className="h-4 w-4" />
                                        </button>
                                </div>
                        ) : (
                                <button
                                        type="button"
                                        onClick={() => setOpen((v) => !v)}
                                        className="flex w-full items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)]"
                                >
                                        <span className="inline-flex items-center gap-2">
                                                <Search className="h-3.5 w-3.5" />
                                                انتخاب محصول
                                        </span>
                                        <ChevronDown className="h-3.5 w-3.5" />
                                </button>
                        )}

                        {open && !selected && (
                                <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-base)] shadow-lg">
                                        <div className="border-b border-[var(--border-subtle)] p-2">
                                                <div className="search-box flex h-9 items-center gap-2 px-3 text-[var(--text-muted)]">
                                                        <SearchLine />
                                                        <input
                                                                value={q}
                                                                onChange={(e) => setQ(e.target.value)}
                                                                placeholder="جستجوی محصول…"
                                                                className="flex-1 bg-transparent text-base text-[var(--text-primary)] outline-none sm:text-xs"
                                                                autoFocus
                                                        />
                                                </div>
                                        </div>
                                        <div className="max-h-56 overflow-y-auto" onScroll={handleListScroll}>
                                                {loading && (
                                                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
                                                                <Spinner size={14} />
                                                                در حال بارگذاری…
                                                        </div>
                                                )}
                                                {!loading && items.length === 0 && (
                                                        <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                                                                محصولی پیدا نشد.
                                                        </p>
                                                )}
                                                {!loading &&
                                                        items.map((p) => (
                                                                <button
                                                                        key={p.id}
                                                                        type="button"
                                                                        onClick={() => {
                                                                                setSelected(p)
                                                                                onSelect(p)
                                                                                setOpen(false)
                                                                        }}
                                                                        className="flex w-full items-center gap-2.5 border-b border-[var(--border-subtle)] px-3 py-2 text-start transition-colors last:border-0 hover:bg-[var(--bg-hover)]"
                                                                >
                                                                        <ProductThumb product={p} />
                                                                        <div className="min-w-0 flex-1">
                                                                                <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                                                                        {p.name}
                                                                                </p>
                                                                                <p className="text-[12px] text-[var(--text-secondary)]">
                                                                                        {p.price != null
                                                                                                ? `${p.price.toLocaleString('fa-IR')} تومان`
                                                                                                : 'بدون قیمت'}
                                                                                </p>
                                                                        </div>
                                                                </button>
                                                        ))}
                                                {!loading && (
                                                        <PickerListFooter
                                                                loadingMore={loadingMore}
                                                                hasMore={hasMore}
                                                                shown={items.length}
                                                                total={total}
                                                                onMore={() => void loadMore()}
                                                        />
                                                )}
                                        </div>
                                </div>
                        )}
                </div>
        )
}

function ProductThumb({ product }: { product: ProductLite }) {
        const img = product.images?.[0]
        if (img) {
                // eslint-disable-next-line @next/next/no-img-element
                return <ProductImage src={img} alt={product.name} width={36} height={36} loading="lazy" decoding="async" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
        }
        return (
                <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-white"
                        style={{ background: 'linear-gradient(45deg, #f58529, #dd2a7b, #8134af)' }}
                >
                        <Tag className="h-4 w-4" />
                </div>
        )
}

// ── Multi-product picker (carousel builder for PRODUCT_LIST messages) ─────
// Up to 10 products (Meta's Generic Template Carousel limit). Search + add,
// drag-free reorder via up/down arrows, click X to remove. Same API as the
// single ProductPicker above so the data shape (`ProductLite`) is shared.
function MultiProductPicker({
        selectedIds,
        onChange,
}: {
        selectedIds: string[]
        onChange: (ids: string[]) => void
}) {
        const MAX = 10
        const [open, setOpen] = useState(false)
        const [q, setQ] = useState('')
        // Cache of {id -> ProductLite} for the selected rows so the UI shows
        // thumbnails/names without re-fetching on every render.
        const [cache, setCache] = useState<Record<string, ProductLite>>({})
        const { items, total, loading, loadingMore, hasMore, loadMore, handleListScroll } =
                useProductPickerPages(open, q)

        // Resolve any selected ids that aren't in the cache yet (e.g. on form load).
        useEffect(() => {
                const missing = selectedIds.filter((id) => id && !cache[id])
                if (missing.length === 0) return
                let cancelled = false
                Promise.all(
                        missing.map((id) =>
                                fetch(`/api/products/${id}`)
                                        .then((r) => r.json())
                                        .then((d) => (d as { product?: ProductLite }).product ?? null)
                                        .catch(() => null),
                        ),
                ).then((rows) => {
                        if (cancelled) return
                        setCache((prev) => {
                                const next = { ...prev }
                                for (const p of rows) {
                                        if (p) next[p.id] = p
                                }
                                return next
                        })
                })
                return () => {
                        cancelled = true
                }
                // eslint-disable-next-line react-hooks/exhaustive-deps
        }, [selectedIds.join(',')])

        // Keep the cache warm from whatever page the list has loaded.
        useEffect(() => {
                if (items.length === 0) return
                setCache((prev) => {
                        const next = { ...prev }
                        for (const p of items) next[p.id] = p
                        return next
                })
        }, [items])

        function add(id: string) {
                if (selectedIds.includes(id)) return
                if (selectedIds.length >= MAX) return
                onChange([...selectedIds, id])
        }

        function remove(id: string) {
                onChange(selectedIds.filter((x) => x !== id))
        }

        function move(idx: number, dir: -1 | 1) {
                const next = idx + dir
                if (next < 0 || next >= selectedIds.length) return
                const arr = selectedIds.slice()
                const [item] = arr.splice(idx, 1)
                arr.splice(next, 0, item)
                onChange(arr)
        }

        return (
                <div className="space-y-2">
                        {/* Selected rows (reorderable) */}
                        {selectedIds.length > 0 && (
                                <div className="space-y-1.5">
                                        {selectedIds.map((id, idx) => {
                                                const p = cache[id]
                                                return (
                                                        <div
                                                                key={id}
                                                                className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] p-2"
                                                        >
                                                                {p ? <ProductThumb product={p} /> : (
                                                                        <Skeleton className="h-9 w-9 shrink-0 rounded-lg" />
                                                                )}
                                                                <div className="min-w-0 flex-1">
                                                                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                                                                {p?.name ?? '…'}
                                                                        </p>
                                                                        <p className="text-[12px] text-[var(--text-secondary)]">
                                                                                {p?.price != null
                                                                                        ? `${p.price.toLocaleString('fa-IR')} تومان`
                                                                                        : 'بدون قیمت'}
                                                                        </p>
                                                                </div>
                                                                {/* Reorder arrows (LTR for stable arrow direction) */}
                                                                <div className="flex flex-col" dir="ltr">
                                                                        <button
                                                                                type="button"
                                                                                onClick={() => move(idx, -1)}
                                                                                disabled={idx === 0}
                                                                                className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-30"
                                                                                aria-label="بالا"
                                                                        >
                                                                                <ArrowUp className="h-3 w-3" />
                                                                        </button>
                                                                        <button
                                                                                type="button"
                                                                                onClick={() => move(idx, 1)}
                                                                                disabled={idx === selectedIds.length - 1}
                                                                                className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)] disabled:opacity-30"
                                                                                aria-label="پایین"
                                                                        >
                                                                                <ArrowDown className="h-3 w-3" />
                                                                        </button>
                                                                </div>
                                                                <button
                                                                        type="button"
                                                                        onClick={() => remove(id)}
                                                                        className="text-[var(--text-muted)] transition-colors hover:text-[var(--danger)]"
                                                                        aria-label="حذف"
                                                                >
                                                                        <X className="h-4 w-4" />
                                                                </button>
                                                        </div>
                                                )
                                        })}
                                </div>
                        )}

                        {/* Add button (disabled when at the carousel limit) */}
                        {selectedIds.length < MAX ? (
                                <button
                                        type="button"
                                        onClick={() => setOpen((v) => !v)}
                                        className="flex w-full items-center justify-between rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2.5 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--border-hover)]"
                                >
                                        <span className="inline-flex items-center gap-2">
                                                <Plus className="h-3.5 w-3.5" />
                                                افزودن محصول ({selectedIds.length.toLocaleString('fa-IR')} از {MAX.toLocaleString('fa-IR')})
                                        </span>
                                        <ChevronDown className="h-3.5 w-3.5" />
                                </button>
                        ) : (
                                <p className="text-center text-[12px] text-[var(--text-muted)]">
                                        حداکثر {MAX.toLocaleString('fa-IR')} محصول در هر ویترین.
                                </p>
                        )}

                        {open && selectedIds.length < MAX && (
                                <div className="overflow-hidden rounded-xl border border-[var(--border-default)] bg-[var(--bg-base)] shadow-lg">
                                        <div className="border-b border-[var(--border-subtle)] p-2">
                                                <div className="search-box flex h-9 items-center gap-2 px-3 text-[var(--text-muted)]">
                                                        <SearchLine />
                                                        <input
                                                                value={q}
                                                                onChange={(e) => setQ(e.target.value)}
                                                                placeholder="جستجوی محصول…"
                                                                className="flex-1 bg-transparent text-base text-[var(--text-primary)] outline-none sm:text-xs"
                                                                autoFocus
                                                        />
                                                </div>
                                        </div>
                                        <div className="max-h-56 overflow-y-auto" onScroll={handleListScroll}>
                                                {loading && (
                                                        <div className="flex items-center justify-center gap-2 py-6 text-xs text-[var(--text-muted)]">
                                                                <Spinner size={14} />
                                                                در حال بارگذاری…
                                                        </div>
                                                )}
                                                {!loading && items.length === 0 && (
                                                        <p className="py-6 text-center text-xs text-[var(--text-muted)]">
                                                                محصولی پیدا نشد.
                                                        </p>
                                                )}
                                                {!loading &&
                                                        items.map((p) => {
                                                                const isSelected = selectedIds.includes(p.id)
                                                                return (
                                                                        <button
                                                                                key={p.id}
                                                                                type="button"
                                                                                disabled={isSelected}
                                                                                onClick={() => add(p.id)}
                                                                                className={`flex w-full items-center gap-2.5 px-3 py-2 text-right transition-colors ${
                                                                                        isSelected
                                                                                                ? 'cursor-not-allowed opacity-40'
                                                                                                : 'hover:bg-[var(--bg-muted)]'
                                                                                }`}
                                                                        >
                                                                                <ProductThumb product={p} />
                                                                                <div className="min-w-0 flex-1">
                                                                                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                                                                                {p.name}
                                                                                        </p>
                                                                                        <p className="text-[12px] text-[var(--text-secondary)]">
                                                                                                {p.price != null
                                                                                                        ? `${p.price.toLocaleString('fa-IR')} تومان`
                                                                                                        : 'بدون قیمت'}
                                                                                        </p>
                                                                                </div>
                                                                                {isSelected && <Check className="h-3.5 w-3.5 text-[var(--text-muted)]" />}
                                                                        </button>
                                                                )
                                                        })}
                                                {!loading && (
                                                        <PickerListFooter
                                                                loadingMore={loadingMore}
                                                                hasMore={hasMore}
                                                                shown={items.length}
                                                                total={total}
                                                                onMore={() => void loadMore()}
                                                        />
                                                )}
                                        </div>
                                </div>
                        )}
                </div>
        )
}

// ── Reusable: segmented control ──────────────────────────────────────────
function SegmentedField<T extends string>({
        label,
        value,
        onChange,
        options,
}: {
        label?: string
        value: T
        onChange: (v: T) => void
        options: { value: T; label: string }[]
}) {
        return (
                <div className="space-y-1.5">
                        {label && (
                                <label className="text-xs font-medium text-[var(--text-secondary)]">{label}</label>
                        )}
                        <div className="ui-seg w-full grid-flow-col [grid-auto-columns:minmax(0,1fr)]" role="radiogroup">
                                {options.map((o) => (
                                        <button
                                                key={o.value}
                                                type="button"
                                                role="radio"
                                                aria-checked={value === o.value}
                                                data-active={value === o.value}
                                                onClick={() => onChange(o.value)}
                                                className="ui-seg-tab min-h-9 px-3 text-xs"
                                        >
                                                {o.label}
                                        </button>
                                ))}
                          <SegmentIndicator />
                        </div>
                </div>
        )
}

// ── Tag input (keywords) ─────────────────────────────────────────────────
function TagInput({
        tags,
        onAdd,
        onRemove,
        onInput,
        inputValue,
        onKeyDown,
        placeholder,
}: {
        tags: string[]
        onAdd: (raw: string) => void
        onRemove: (k: string) => void
        onInput: (v: string) => void
        inputValue: string
        onKeyDown: (e: KeyboardEvent<HTMLInputElement>) => void
        placeholder?: string
}) {
        return (
                <div className="input flex h-auto min-h-11 flex-wrap items-center gap-1.5 px-2.5 py-2">
                        {tags.map((k) => (
                                <span
                                        key={k}
                                        className="inline-flex items-center gap-1 rounded-md bg-[var(--bg-muted)] px-2 py-0.5 text-xs text-[var(--text-primary)]"
                                >
                                        {k}
                                        <button
                                                type="button"
                                                onClick={() => onRemove(k)}
                                                className="text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
                                                aria-label={`حذف ${k}`}
                                        >
                                                <X className="h-3 w-3" />
                                        </button>
                                </span>
                        ))}
                        <input
                                value={inputValue}
                                onChange={(e) => onInput(e.target.value)}
                                onKeyDown={onKeyDown}
                                onBlur={() => onAdd(inputValue)}
                                placeholder={tags.length ? '' : placeholder}
                                className="min-w-[120px] flex-1 bg-transparent px-1 py-0.5 text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-hint)]"
                        />
                </div>
        )
}

// ── Helpers ─────────────────────────────────────────────────────────────
