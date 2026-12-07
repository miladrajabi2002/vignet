import { UNIFIED_GRAPH_BASE } from '@/lib/instagram/unified-account'
import { checkoutCardText, type CheckoutCard } from '@/lib/commerce/checkout-link'
import { cardPayInvoiceText, cardPayLinkLabel, type CardPayView } from '@/lib/payments/card/pay-card'
import type { InboundMessage, MessengerAdapter, SendOptions } from '@/lib/channels/types'
import { IG_SINGLE_TEXT_LIMIT } from '@/lib/instagram/comment-opener'
import { isEmojiOnly } from '@/lib/instagram/emoji'
import { isInstagramActionBlockedError } from '@/lib/channels/delivery-errors'
import {
        PRIVATE_REPLY_PREFIX,
        parsePrivateReplyTarget,
} from '@/lib/instagram/private-reply'

/**
 * Instagram Messaging adapter (Meta Graph APIs).
 *
 * Instagram access tokens come in two, host-incompatible flavors — both are
 * accepted here:
 *
 *  1. Page Access Token (graph.facebook.com) — issued from a Facebook Page that
 *     is linked to the Instagram professional account. This is the "full"
 *     token: it can both send/receive DMs (Messenger Platform /me/messages) AND
 *     reply publicly to post/reel comments.
 *
 *  2. Instagram User Access Token (graph.instagram.com, commonly prefixed
 *     "IGAA" or "IGQ") — issued by the Instagram Graph API Explorer / login
 *     flow. It can read the account profile and reply to comments, but it
 *     CANNOT send arbitrary DMs: the Messenger Platform /me/messages endpoint
 *     only exists on graph.facebook.com and requires a Page token.
 *
 * {@link resolveInstagramHost} probes both hosts so either token type connects
 * successfully. The inbound webhook is configured in the Meta App dashboard,
 * using the channel's webhookToken as the verify token.
 *
 * Two inbound kinds are handled:
 *   - Direct messages   (entry[].messaging[])      → reply as a DM
 *   - Post/Reel comments (entry[].changes[] field 'comments') → reply publicly
 *
 * Comment replies are routed by encoding the target in the chatId as
 * `comment:<commentId>`; {@link sendText} detects that prefix and posts a public
 * reply instead of a DM. This keeps the shared inbound pipeline untouched.
 *
 * Message-request folder: Instagram routes DMs from non-followers into a
 * "Message Requests" folder; the recipient must accept (move to primary) before
 * the conversation is considered active. Meta still delivers these via webhook
 * (field `message` with `is_unsupported_message: true` on some payloads, or
 * with `tag: "folder"` / a `delivery` field carrying the `folder` value). They
 * are parsed here so the dashboard can surface them; {@link sendText} will
 * surface a clear error if a reply is attempted with an IG-user token.
 */
const COMMENT_PREFIX = 'comment:'
// Instagram's messaging API rejects message[text] around 1,000 UTF-16 code
// units (Messenger's 2,000 does NOT apply to IG DMs). Split at ~900 with
// headroom at sentence/paragraph boundaries so Persian replies stay readable
// and every chunk stays safely under the platform cap (A14).
const INSTAGRAM_TEXT_CHUNK_LIMIT = IG_SINGLE_TEXT_LIMIT
// Pause between consecutive chunks so burst sends respect the messaging
// rate limit instead of tripping Meta's throttling (A14).
const INSTAGRAM_CHUNK_DELAY_MS = 1_000

/** Typed error: Meta refused the send because the 24h reply window closed. */
export class Instagram24hWindowError extends Error {
        constructor(detail: string) {
                super(`INSTAGRAM_24H_WINDOW_CLOSED: ${detail}`)
                this.name = 'Instagram24hWindowError'
        }
}

function is24hWindowError(detail: string): boolean {
        // Meta signals a closed messaging window with error subcodes/messages that
        // vary by API version. Observed in production logs: code 10 with
        // error_subcode 2534022 and message "This message is sent outside of
        // allowed window." (Instagram Send API).
        return /2534022|outside of allowed window|allowed window|24[- ]?hour|24h|messaging window|window.*closed/i.test(detail)
}

function sleep(ms: number): Promise<void> {
        return new Promise((resolve) => setTimeout(resolve, ms))
}

export function splitInstagramText(
        value: string,
        limit = INSTAGRAM_TEXT_CHUNK_LIMIT,
): string[] {
        const text = value.trim()
        if (!text) return []
        const chunkLimit = Math.max(
                100,
                Math.min(990, Number.isFinite(limit) ? Math.floor(limit) : INSTAGRAM_TEXT_CHUNK_LIMIT),
        )
        const chunks: string[] = []
        let start = 0

        while (start < text.length) {
                let end = Math.min(text.length, start + chunkLimit)
                // Never cut between a UTF-16 surrogate pair (emoji, some symbols).
                if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1] ?? '')) end--

                if (end < text.length) {
                        const window = text.slice(start, end)
                        const candidates = [
                                window.lastIndexOf('\n\n'),
                                window.lastIndexOf('\n'),
                                window.lastIndexOf('。'),
                                window.lastIndexOf('. '),
                                window.lastIndexOf(' '),
                        ]
                        const boundary = Math.max(...candidates)
                        if (boundary >= Math.floor(chunkLimit * 0.55)) end = start + boundary + 1
                }

                const chunk = text.slice(start, end).trim()
                if (chunk) chunks.push(chunk)
                start = end
                while (start < text.length && /\s/.test(text[start])) start++
        }

        return chunks
}

/** Facebook Graph API base — used by Page Access Tokens (DMs + comments). */
const FB_BASE = 'https://graph.facebook.com/v21.0'
/** Instagram Graph API base — used by Instagram User Access Tokens ("IGAA…"). */
const IG_BASE = 'https://graph.instagram.com/v21.0'

type IgHost = 'facebook' | 'instagram'

interface ResolvedHost {
        host: IgHost
        base: string
        username: string
}

/**
 * Detect which Meta Graph host a given Instagram token works against, and read
 * the linked account's display name. Returns null when the token is rejected by
 * both hosts (i.e. truly invalid).
 *
 * The probe order is biased by the token prefix so the likely-correct host is
 * tried first, keeping the happy path to a single network request:
 *   - tokens starting with "IGAA"/"IGQ" → try graph.instagram.com first
 *   - anything else                     → try graph.facebook.com first
 */
export async function resolveInstagramHost(token: string, accountId?: string): Promise<ResolvedHost | null> {
        if (!token) return null

        const looksLikeIgToken = /^(IGAA|IGQ)/i.test(token)
        const order: IgHost[] = accountId ? ['facebook'] : looksLikeIgToken ? ['instagram', 'facebook'] : ['facebook', 'instagram']

        for (const host of order) {
                const base = accountId ? UNIFIED_GRAPH_BASE : host === 'facebook' ? FB_BASE : IG_BASE
                try {
                        const res = await fetch(`${base}/${accountId ?? 'me'}?fields=username,name`, {
                                headers: { Authorization: `Bearer ${token}` },
                        })
                        if (!res.ok) continue
                        const json = (await res.json()) as { username?: string; name?: string }
                        const username = json.username || json.name
                        if (username) return { host, base, username }
                } catch {
                        /* network / transient error — fall through to the other host */
                }
        }
        return null
}

/** Graph error codes that mean the token itself is no longer valid. */
const IG_AUTH_ERROR_CODES = new Set([102, 190])

export type InstagramTokenProbe =
        | { status: 'ok' }
        | { status: 'rejected' }
        | { status: 'unreachable'; detail: string }

/**
 * Health-check probe for an Instagram token. Unlike resolveInstagramHost, it
 * tells a token Meta actually rejected (Graph error 190 on every host) apart
 * from a check that merely failed: a timeout, a network error, throttling or
 * a Meta outage. Only the first means the owner has to reconnect.
 *
 * The wrong host always rejects a valid token, so one host succeeding is
 * enough for `ok`, and a single host that could not be checked makes the
 * whole probe inconclusive (`unreachable`), never `rejected`.
 */
export async function probeInstagramToken(token: string, accountId?: string): Promise<InstagramTokenProbe> {
        let inconclusive: string | null = null
        for (const base of accountId ? [UNIFIED_GRAPH_BASE] : [FB_BASE, IG_BASE]) {
                try {
                        const res = await fetch(`${base}/${accountId ?? 'me'}?fields=username,name`, {
                                headers: { Authorization: `Bearer ${token}` },
                                signal: AbortSignal.timeout(10_000),
                        })
                        const json = (await res.json().catch(() => ({}))) as {
                                username?: string
                                name?: string
                                error?: { code?: number }
                        }
                        if (res.ok && (json.username || json.name)) return { status: 'ok' }
                        const code = json.error?.code
                        if (code === undefined || !IG_AUTH_ERROR_CODES.has(code)) {
                                inconclusive ??= `HTTP ${res.status}${code !== undefined ? ` code ${code}` : ''}`
                        }
                } catch (e) {
                        inconclusive ??= e instanceof Error ? e.message.slice(0, 200) : 'probe failed'
                }
        }
        return inconclusive ? { status: 'unreachable', detail: inconclusive } : { status: 'rejected' }
}

export function instagramAdapter(token: string, accountId?: string): MessengerAdapter {
        const messageTarget = accountId ?? 'me'
        // Lazily resolve the working host on the first outbound call, then cache it
        // for the adapter's lifetime so we don't re-probe /me on every message.
        let resolved: ResolvedHost | null | undefined

        async function host(): Promise<ResolvedHost | null> {
                if (resolved !== undefined) return resolved
                resolved = await resolveInstagramHost(token, accountId)
                return resolved
        }

        return {
                channel: 'INSTAGRAM',

                parseSeen(body: unknown): Array<{ chatId: string; at: Date }> {
                        // `messaging_seen`: { sender: customer, recipient: us, timestamp,
                        // read: { mid } }. The event time is the watermark — every
                        // reply we stored before it has been read.
                        const out: Array<{ chatId: string; at: Date }> = []
                        for (const entry of (body as IgWebhook)?.entry ?? []) {
                                for (const m of entry.messaging ?? []) {
                                        if (!m.read || !m.sender?.id) continue
                                        if (entry.id && m.sender.id === entry.id) continue
                                        const at = typeof m.timestamp === 'number' ? new Date(m.timestamp) : new Date()
                                        if (!Number.isNaN(at.getTime())) out.push({ chatId: m.sender.id, at })
                                }
                        }
                        return out
                },

                parseUpdate(body: unknown): InboundMessage[] {
                        const entries = (body as IgWebhook)?.entry
                        if (!entries?.length) return []
                        const out: InboundMessage[] = []
                        for (const entry of entries) {
                                // For Instagram, entry.id is the connected account's own id — used to
                                // skip echoes of our own DMs and our own comment replies (loop guard).
                                const selfId = entry.id

                                for (const m of entry.messaging ?? []) {
                                        if (m.message?.is_echo) continue

                                        const senderId = m.sender?.id
                                        if (!senderId) continue

                                                // A reaction webhook is separate from `message`. `unreact`
                                                // only removes a previous reaction and must not create a turn.
                                                if (m.reaction) {
                                                        if (m.reaction.action !== 'react' || !m.reaction.mid) continue
                                                        out.push({
                                                                chatId: senderId,
                                                                senderId,
                                                                senderName: m.sender?.username,
                                                                senderUsername: m.sender?.username,
                                                                text: m.reaction.emoji || m.reaction.reaction || '[reaction]',
                                                                kind: 'REACTION',
                                                                platformMessageId: m.reaction.mid,
                                                        })
                                                        continue
                                                }
                                        const text = m.message?.text ?? ''
                                        const platformMessageId = m.message?.mid

                                        // ─── Story mention ───
                                        // When a user mentions the connected IG account in their story,
                                        // Meta delivers a messaging event whose message has an attachment
                                        // of type 'story_mention' (carrying the story id/media). There is
                                        // usually no text, so we synthesize a marker the automation engine
                                        // can match on for the STORY_MENTION kind.
                                        const mention = m.message?.attachments?.find(
                                                (a) => a?.type === 'story_mention',
                                        )
                                        if (mention) {
                                                out.push({
                                                        chatId: senderId,
                                                        senderId,
                                                        senderName: m.sender?.username, senderUsername: m.sender?.username,
                                                        text: text || '[story mention]',
                                                        platformMessageId,
                                                        kind: 'STORY_MENTION',
                                                        storyId: mention.payload?.story_id,
                                                        storyMediaType: mention.payload?.media_type,
                                                        storyUrl: mention.payload?.url,
                                                })
                                                continue
                                        }

                                        // ─── Story reply ───
                                        // A DM that quotes one of the account's stories carries
                                        // `message.reply_to.story` with the story id + media. We tag it
                                        // STORY_REPLY so the automation engine can run story scenarios.
                                        const story = m.message?.reply_to?.story
                                        if (story?.id) {
                                                if (!text) continue
                                                out.push({
                                                        chatId: senderId,
                                                        senderId,
                                                        senderName: m.sender?.username, senderUsername: m.sender?.username,
                                                        text,
                                                        kind: isEmojiOnly(text) ? 'STORY_REACTION' : 'STORY_REPLY',
                                                        platformMessageId,
                                                        storyId: story.id,
                                                        storyMediaType: story.media_type,
                                                        storyUrl: story.url,
                                                })
                                                continue
                                        }

                                        // Meta can deliver a `delivery` or `read` or `postback`/`referral`
                                        // event instead of a real message; only `message` with text is a
                                        // reply-able inbound. Empty text → skip, but it is NOT an error.
                                        if (!text) {
                                                // ─── Postback (quick-reply button tap) ───
                                                // When a user taps a quick-reply button, Meta sends a `postback`
                                                // event (no `message.text`). We surface the button's title as the
                                                // inbound text so the automation engine + AI can match it against
                                                // scenarios/keywords — previously postbacks were silently dropped,
                                                // which made button taps look like they "didn't work".
                                                // Idempotency (follow-gate killer): postbacks carry no `message.mid`,
                                                // so the event id fell back to a CONTENT hash — every repeat tap of
                                                // the same button by the same user collapsed into the FIRST tap's
                                                // completed InboundEvent and was silently swallowed. The follow gate
                                                // then looked dead: no message on follow, none without follow.
                                                // Derive the id from the per-event messaging timestamp (Meta
                                                // redeliveries keep the same timestamp → deduped; a NEW tap gets a
                                                // new timestamp → processed). Use postback.mid when Meta provides it.
                                                const postback = (m as { postback?: { title?: string; payload?: string; mid?: string } }).postback
                                                if (postback?.title) {
                                                        const postbackMessageId =
                                                                postback.mid ?? (m.timestamp ? `pb:${m.timestamp}:${senderId}` : undefined)
                                                        out.push({
                                                                chatId: senderId,
                                                                senderId,
                                                                senderName: m.sender?.username, senderUsername: m.sender?.username,
                                                                text: postback.title,
                                                                kind: 'DM',
                                                                platformMessageId: postbackMessageId,
                                                                buttonTap: true,
                                                        })
                                                }
                                                // ─── Media-only DM (A13) ───
                                                // image/video/sticker/audio/file attachments carry no `text`.
                                                // Mark them so the shared handler answers with the configurable
                                                // fixed reply BEFORE any AI turn (the model never sees the
                                                // placeholder and never guesses the content). IG voice notes are
                                                // `audio` attachments; the shared handler downloads their CDN URL
                                                // for STT only when voice input is enabled for the agent.
                                                const mediaAttachment = m.message?.attachments?.find((a) => {
                                                        const t = a?.type
                                                        return t === 'image' || t === 'video' || t === 'sticker'
                                                                || t === 'audio' || t === 'file' || t === 'media_share'
                                                })
                                                if (mediaAttachment) {
                                                        const t = mediaAttachment.type as string
                                                        out.push({
                                                                chatId: senderId,
                                                                senderId,
                                                                senderName: m.sender?.username, senderUsername: m.sender?.username,
                                                                text: '',
                                                                kind: 'DM',
                                                                platformMessageId,
                                                                hasMedia: true,
                                                                mediaKind: t === 'image' ? 'photo'
                                                                        : t === 'audio' ? 'audio'
                                                                        : t === 'media_share' ? 'photo'
                                                                        : (t as 'video' | 'sticker' | 'file'),
                                                                // Platform CDN URL (short-lived): kept as a view-time
                                                                // reference; the media proxy re-fetches on demand and
                                                                // the file is never stored on this server.
                                                                mediaUrl: typeof mediaAttachment.payload?.url === 'string'
                                                                        ? mediaAttachment.payload.url
                                                                        : undefined,
                                                        })
                                                }
                                                continue
                                        }

                                        // IMPORTANT: do NOT skip messages based on folder flags.
                                        // Instagram delivers messages from ALL folders (Primary, General,
                                        // Message Requests) via the same webhook payload shape — the
                                        // folder is a UI concept, not a payload flag. The webhook may
                                        // include `is_unsupported_message` for content the API can't fully
                                        // represent (a like, sticker, share) — but if `text` is present we
                                        // still process it; if text is absent we already skipped above.
                                        // Replying to a message-request via the API auto-accepts it and
                                        // moves it to Primary, so we WANT to attempt the reply (the handler
                                        // captures any send failure gracefully).
                                        // A captioned media DM (photo/video/… + text) previously
                                        // dropped the attachment entirely: the model then had no
                                        // verified media signal and could claim «عکسی نفرستادید».
                                        // Keep the trusted attachment reference next to the caption.
                                        const captionedMedia = m.message?.attachments?.find((a) => {
                                                const t = a?.type
                                                return t === 'image' || t === 'video' || t === 'sticker'
                                                        || t === 'audio' || t === 'file' || t === 'media_share'
                                        })
                                        out.push({
                                                chatId: senderId,
                                                senderId,
                                                senderName: m.sender?.username, senderUsername: m.sender?.username,
                                                text,
                                                kind: 'DM',
                                                platformMessageId,
                                                // A tapped quick-reply chip arrives as a normal text
                                                // message that also carries `quick_reply`.
                                                ...(m.message?.quick_reply ? { buttonTap: true } : {}),
                                                ...(captionedMedia
                                                        ? {
                                                                hasMedia: true,
                                                                mediaKind: (captionedMedia.type === 'image' || captionedMedia.type === 'media_share'
                                                                        ? 'photo'
                                                                        : captionedMedia.type === 'audio'
                                                                                ? 'audio'
                                                                                : (captionedMedia.type as 'video' | 'sticker' | 'file')) as 'photo' | 'video' | 'sticker' | 'file' | 'audio',
                                                                mediaUrl: typeof captionedMedia.payload?.url === 'string'
                                                                        ? captionedMedia.payload.url
                                                                        : undefined,
                                                        }
                                                        : {}),
                                        })
                                }

                                for (const change of entry.changes ?? []) {
                                        // ─── Comments: public reply to a post/reel comment ───
                                        if (change.field === 'comments') {
                                                const v = change.value
                                                const commentId = v?.id
                                                const text = v?.text
                                                if (!commentId || !text) continue
                                                // Skip the account's own comments/replies to avoid an answer loop.
                                                if (v?.from?.id && selfId && v.from.id === selfId) continue
                                                out.push({
                                                        chatId: `${COMMENT_PREFIX}${commentId}`,
                                                        senderId: v?.from?.id ?? commentId,
                                                        senderName: v?.from?.username, senderUsername: v?.from?.username,
                                                        text,
                                                        kind: 'COMMENT',
                                                        commentId,
                                                        platformMessageId: commentId,
                                                        postId: v?.media?.id,
                                                })
                                                continue
                                        }
                                        // ─── Mentions: account mentioned in a comment ───
                                        if (change.field === 'mentions') {
                                                const v = change.value
                                                const commentId = v?.comment_id ?? v?.id
                                                const text = v?.text ?? ''
                                                if (!commentId) continue
                                                if (v?.from?.id && selfId && v.from.id === selfId) continue
                                                out.push({
                                                        chatId: `${COMMENT_PREFIX}${commentId}`,
                                                        senderId: v?.from?.id ?? commentId,
                                                        senderName: v?.from?.username, senderUsername: v?.from?.username,
                                                        text: text || '[mention]',
                                                        kind: 'COMMENT',
                                                        commentId,
                                                        platformMessageId: commentId,
                                                        postId: v?.media?.id,
                                                })
                                                continue
                                        }
                                        // ─── Messages via changes[] format ───
                                        // Normally DMs arrive in entry[].messaging[]. But Meta's "Test"
                                        // button for the `messages` field sends a synthetic payload in
                                        // entry[].changes[] with field="messages" and value.message.text.
                                        // Some API versions / configurations may also deliver real DMs in
                                        // this shape. Extract the text so the message isn't silently
                                        // dropped — BUT skip the obvious test placeholders (id "0",
                                        // "random_mid", "random_text") so a Test click doesn't create a
                                        // fake conversation row in the CRM.
                                        if (change.field === 'messages') {
                                                const v = change.value
                                                const msg = v?.message
                                                const text = msg?.text
                                                const senderId = v?.sender?.id
                                                if (!senderId || !text) continue
                                                // Skip synthetic Test-button payloads.
                                                const isTest =
                                                        entry.id === '0' ||
                                                        msg?.mid === 'random_mid' ||
                                                        text === 'random_text'
                                                if (isTest) continue
                                                out.push({
                                                        chatId: senderId,
                                                        senderId,
                                                        text,
                                                        kind: 'DM',
                                                        platformMessageId: msg.mid,
                                                })
                                        }
                                }
                        }
                        return out
                },

                async sendText(chatId: string, text: string, opts?: SendOptions): Promise<void> {
                        if (!token) throw new Error('INSTAGRAM invalid credentials')
                        const h = await host()
                        if (!h) {
                                throw new Error('INSTAGRAM invalid credentials (token rejected by both Meta Graph hosts)')
                        }

                        // Public reply to a post/reel comment. Both hosts expose
                        // `/{comment-id}/replies`, so comment replies work with either token type.
                        if (chatId.startsWith(COMMENT_PREFIX)) {
                                const commentId = chatId.slice(COMMENT_PREFIX.length)
                                const commentChunks = splitInstagramText(text)
                                const commentText = commentChunks.length > 1
                                        ? `${commentChunks[0].replace(/[.…]?$/, '')}…`
                                        : commentChunks[0] ?? ''
                                const res = await fetch(`${h.base}/${commentId}/replies`, {
                                        method: 'POST',
                                        headers: {
                                                'Content-Type': 'application/json',
                                                Authorization: `Bearer ${token}`,
                                        },
                                        body: JSON.stringify({ message: commentText }),
                                })
                                if (!res.ok) {
                                        const detail = await res.text().catch(() => '')
                                        throw new Error(`INSTAGRAM comment reply failed (${res.status}): ${detail}`)
                                }
                                return
                        }

                        // Direct message reply. The `/me/messages` endpoint exists on BOTH
                        // hosts:
                        //   - graph.facebook.com/me/messages  (Messenger Platform, Page token)
                        //   - graph.instagram.com/me/messages  (Instagram Messaging API, IG token)
                        //
                        // With Instagram Login (Business Login for Instagram, July 2024+), the
                        // IG User Access Token (graph.instagram.com) CAN send DMs as long as the
                        // app has the instagram_business_manage_messages permission. This is the
                        // same flow Vardast uses.
                        //
                        // Quick replies (tappable suggestion chips) are supported on IG DMs;
                        // tapping one sends its title as a normal message. Platform limits:
                        // max 13 replies, titles ≤20 chars.
                        //
                        // Private replies (comment→DM funnels): a commenter with no prior
                        // thread is only reachable via recipient.comment_id — allowed ONCE
                        // per comment. The first chunk claims it; later chunks fall back to
                        // a normal DM by IGSID when known (works once a thread exists).
                        const privateReply = parsePrivateReplyTarget(chatId)
                        const chunks = splitInstagramText(text)
                        for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
                                // A14: pace consecutive chunks so a multi-part reply reads as a
                                // natural sequence instead of tripping Meta's rate limiter.
                                if (chunkIndex > 0) await sleep(INSTAGRAM_CHUNK_DELAY_MS)
                                const message: Record<string, unknown> = { text: chunks[chunkIndex] }
                                // Suggested replies belong only to the final text part.
                                if (chunkIndex === chunks.length - 1 && opts?.quickReplies?.length) {
                                        message.quick_replies = opts.quickReplies.slice(0, 13).map((q, i) => ({
                                                content_type: 'text',
                                                title: q.slice(0, 20),
                                                payload: `qr_${i}`,
                                        }))
                                }
                                let recipient: Record<string, string>
                                if (privateReply) {
                                        if (chunkIndex === 0) {
                                                recipient = { comment_id: privateReply.commentId }
                                        } else if (privateReply.userId) {
                                                recipient = { id: privateReply.userId }
                                        } else {
                                                // One private reply per comment and no IGSID to continue
                                                // the thread with — the remainder cannot be delivered.
                                                break
                                        }
                                } else {
                                        recipient = { id: chatId }
                                }
                                let res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                        method: 'POST',
                                        headers: {
                                                'Content-Type': 'application/json',
                                                Authorization: `Bearer ${token}`,
                                        },
                                        body: JSON.stringify({
                                                recipient,
                                                message,
                                                messaging_type: 'RESPONSE',
                                        }),
                                })
                                // A14: respect Meta's rate limiting — on 429 wait politely and
                                // retry the SAME chunk once before failing the delivery.
                                if (res.status === 429) {
                                        const retryAfter = Number(res.headers.get('retry-after'))
                                        await sleep(Number.isFinite(retryAfter) && retryAfter > 0
                                                ? Math.min(retryAfter * 1000, 5_000)
                                                : 3_000)
                                        res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                                method: 'POST',
                                                headers: {
                                                        'Content-Type': 'application/json',
                                                        Authorization: `Bearer ${token}`,
                                                },
                                                body: JSON.stringify({
                                                        recipient,
                                                        message,
                                                        messaging_type: 'RESPONSE',
                                                }),
                                        })
                                }
                                // The comment's single private reply may already be spent (e.g.
                                // an earlier automation message claimed it). If we know the
                                // IGSID, retry as a normal DM — succeeds when a thread exists.
                                // Not when Meta's spam guard blocked the send (code 368): a
                                // second send only extends the block, so fail with this body.
                                let blockedDetail: string | null = null
                                if (!res.ok && privateReply?.userId && recipient.comment_id) {
                                        const firstDetail = await res.text().catch(() => '')
                                        if (isInstagramActionBlockedError(firstDetail)) blockedDetail = firstDetail
                                }
                                if (blockedDetail === null && !res.ok && privateReply?.userId && recipient.comment_id) {
                                        res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                                method: 'POST',
                                                headers: {
                                                        'Content-Type': 'application/json',
                                                        Authorization: `Bearer ${token}`,
                                                },
                                                body: JSON.stringify({
                                                        recipient: { id: privateReply.userId },
                                                        message,
                                                        messaging_type: 'RESPONSE',
                                                }),
                                        })
                                }
                                if (blockedDetail === null && res.ok) continue

                                const detail = blockedDetail ?? (await res.text().catch(() => ''))
                                // Meta's anti-spam action block is checked first: its body
                                // carries an opaque blob the loose 24h-window regex could match.
                                if (isInstagramActionBlockedError(detail)) {
                                        throw new Error(
                                                `INSTAGRAM sendText failed (${res.status}): ${detail}.` +
                                                        ' [راه‌حل: متا به‌خاطر حجم بالای ارسال، این اکانت اینستاگرام را موقتاً محدود کرده (ضدِ اسپم، کد 368). ' +
                                                        'این محدودیت معمولاً چند ساعت طول می‌کشد و هر ارسال تازه آن را طولانی‌تر می‌کند؛ ' +
                                                        'تا رفع آن تعداد اتوماسیون‌های کامنت→دایرکت یا پیام‌های پشت‌سرهم را کم کنید.]',
                                        )
                                }
                                // A14: a closed 24-hour messaging window is NOT a retryable
                                // delivery failure — escalate it as a typed error so the
                                // handler can hand the thread to an operator instead of a
                                // silent FAILED loop.
                                if (is24hWindowError(detail)) {
                                        throw new Instagram24hWindowError(detail.slice(0, 300))
                                }
                                // Map the most common Meta error codes to actionable Persian hints so
                                // the operator sees "what to do" in /admin/errors, not just an opaque
                                // OAuthException JSON. The code is parsed from the error body.
                                let hint = ''
                                if (/"code"\s*:\s*230/.test(detail)) {
                                        hint =
                                                ' [راه‌حل: اپ شما در Development Mode است و فقط Standard Access به instagram_manage_messages دارد. ' +
                                                'برای پاسخ به DM باید App Review بزنید و Advanced Access بگیرید. ' +
                                                'developers.facebook.com → اپ → App Review → Permissions and Features → ' +
                                                'instagram_manage_messages → Request Advanced Access. تا Approval، فقط اکانت‌های tester/admin می‌توانند پیام بفرستند/بگیرند.]'
                                } else if (/"code"\s*:\s*10\b/.test(detail) || /permission.*denied/i.test(detail)) {
                                        hint =
                                                ' [راه‌حل: توکن دسترسی لازم را ندارد. در Graph API Explorer، تیک instagram_manage_messages و pages_messaging را بزنید و توکن جدید بسازید، سپس کانال را disconnect و دوباره وصل کنید.]'
                                } else if (/length of param message\[text\]/i.test(detail)) {
                                        hint =
                                                ' [راه‌حل: متن پاسخ از سقف اینستاگرام عبور کرده است؛ پاسخ باید به بخش‌های حداکثر ۲۰۰۰ کاراکتری تقسیم شود.]'
                                } else if (/"code"\s*:\s*100/.test(detail)) {
                                        hint =
                                                ' [راه‌حل: گیرنده هنوز مکالمه را accept نکرده (در request folder)، یا پنجره ۲۴ساعته پاسخ‌دهی بسته شده است.]'
                                } else if (/"code"\s*:\s*613/.test(detail)) {
                                        hint = ' [راه‌حل: اکانت اینستاگرام قابلیت پاسخ‌دهی از طریق API را ندارد — مطمئن شوید Business/Creator است.]'
                                } else if (/"code"\s*:\s*4\b|rate.*limit/i.test(detail)) {
                                        hint = ' [راه‌حل: محدودیت نرخ API — چند ثانیه صبر کنید و دوباره تلاش کنید.]'
                                }
                                // 10 (permission), 200-299 (permission/rate), 613 (capability) — the
                                // most common causes of a "valid token but reply refused" failure.
                                throw new Error(
                                        `INSTAGRAM sendText failed (${res.status}): ${detail}.${hint}`,
                                )
                        }
                },

                                /**
                                 * Cart summary + a web_url button (Instagram «button template»).
                                 * Meta limits: text ≤ 640 chars, button title ≤ 20 chars.
                                 */
                                async sendCheckoutCard(chatId: string, card: CheckoutCard): Promise<void> {
                                                if (!token) throw new Error('INSTAGRAM invalid credentials')
                                                const h = await host()
                                                if (!h) throw new Error('INSTAGRAM invalid credentials (token rejected by both Meta Graph hosts)')
                                                const res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                        body: JSON.stringify({
                                                                recipient: { id: chatId },
                                                                messaging_type: 'RESPONSE',
                                                                message: {
                                                                        attachment: {
                                                                                type: 'template',
                                                                                payload: {
                                                                                        template_type: 'button',
                                                                                        text: checkoutCardText(card).slice(0, 640),
                                                                                        buttons: [{ type: 'web_url', url: card.url, title: card.lang === 'en' ? 'Pay now' : 'پرداخت آنلاین' }],
                                                                                },
                                                                        },
                                                                },
                                                        }),
                                                })
                                                if (!res.ok) {
                                                        const detail = await res.text().catch(() => '')
                                                        if (is24hWindowError(detail)) throw new Instagram24hWindowError(detail.slice(0, 300))
                                                        throw new Error(`INSTAGRAM sendCheckoutCard failed (${res.status}): ${detail.slice(0, 300)}`)
                                                }
                                },

                                /**
                                 * Payment-gateway invoice + a web_url button to the hosted
                                 * payment page (link delivery). Same limits as above.
                                 */
                                async sendCardPayLink(chatId: string, card: CardPayView): Promise<void> {
                                                if (!token) throw new Error('INSTAGRAM invalid credentials')
                                                const h = await host()
                                                if (!h) throw new Error('INSTAGRAM invalid credentials (token rejected by both Meta Graph hosts)')
                                                const res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                        body: JSON.stringify({
                                                                recipient: { id: chatId },
                                                                messaging_type: 'RESPONSE',
                                                                message: {
                                                                        attachment: {
                                                                                type: 'template',
                                                                                payload: {
                                                                                        template_type: 'button',
                                                                                        text: cardPayInvoiceText(card).slice(0, 640),
                                                                                        buttons: [{ type: 'web_url', url: card.url, title: cardPayLinkLabel(card).slice(0, 20) }],
                                                                                },
                                                                        },
                                                                },
                                                        }),
                                                })
                                                if (!res.ok) {
                                                        const detail = await res.text().catch(() => '')
                                                        if (is24hWindowError(detail)) throw new Instagram24hWindowError(detail.slice(0, 300))
                                                        throw new Error(`INSTAGRAM sendCardPayLink failed (${res.status}): ${detail.slice(0, 300)}`)
                                                }
                                },

                                async reactToMessage(messageId: string, recipientId: string): Promise<void> {
                                                if (!token) throw new Error('INSTAGRAM invalid credentials')
                                                const h = await host()
                                                if (!h) throw new Error('INSTAGRAM invalid credentials (token rejected by both Meta Graph hosts)')
                                                const res = await fetch(`${h.base}/${messageTarget}/messages`, {
                                                        method: 'POST',
                                                        headers: {
                                                                'Content-Type': 'application/json',
                                                                Authorization: `Bearer ${token}`,
                                                        },
                                                        body: JSON.stringify({
                                                                recipient: { id: recipientId },
                                                                sender_action: 'react',
                                                                payload: { message_id: messageId, reaction: 'love' },
                                                        }),
                                                })
                                                if (!res.ok) {
                                                        const detail = await res.text().catch(() => '')
                                                        throw new Error(`INSTAGRAM message reaction failed (${res.status}): ${detail}`)
                                                }
                                },

                async sendTyping(chatId: string, signal?: AbortSignal): Promise<void> {
                        // Comments have no typing state. The typing_on sender action works
                        // on both graph.facebook.com (Messenger Platform) and
                        // graph.instagram.com (Instagram Messaging API).
                        if (!token || chatId.startsWith(COMMENT_PREFIX) || chatId.startsWith(PRIVATE_REPLY_PREFIX)) return
                        const h = await host()
                        if (!h) return
                        await fetch(`${h.base}/${messageTarget}/messages`, {
                                method: 'POST',
                                headers: {
                                        'Content-Type': 'application/json',
                                        Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({
                                        recipient: { id: chatId },
                                        sender_action: 'typing_on',
                                }),
                                signal: signal
                                        ? AbortSignal.any([signal, AbortSignal.timeout(5_000)])
                                        : AbortSignal.timeout(5_000),
                        })
                },

                async stopTyping(chatId: string): Promise<void> {
                        if (!token || chatId.startsWith(COMMENT_PREFIX) || chatId.startsWith(PRIVATE_REPLY_PREFIX)) return
                        const h = await host()
                        if (!h) return
                        await fetch(`${h.base}/${messageTarget}/messages`, {
                                method: 'POST',
                                headers: {
                                        'Content-Type': 'application/json',
                                        Authorization: `Bearer ${token}`,
                                },
                                body: JSON.stringify({
                                        recipient: { id: chatId },
                                        sender_action: 'typing_off',
                                }),
                                signal: AbortSignal.timeout(5_000),
                        })
                },

                async getAvatarUrl(userId: string): Promise<string | null> {
                        // Best-effort fetch of the DM sender's profile picture. Instagram's
                        // graph API exposes `profile_picture_url` on a user node; with a Page
                        // token (graph.facebook.com) this works for messaging senders, while
                        // with an Instagram-Login user token (graph.instagram.com) it may be
                        // restricted to the connected account. We probe the resolved host and
                        // return null on any failure — avatars are a CRM nicety, not critical.
                        if (!userId || userId.startsWith(COMMENT_PREFIX) || userId.startsWith(PRIVATE_REPLY_PREFIX)) return null
                        try {
                                const h = await host()
                                if (!h) return null
                                const res = await fetch(`${h.base}/${userId}?fields=profile_picture_url,username`, {
                                        headers: { Authorization: `Bearer ${token}` },
                                })
                                if (!res.ok) return null
                                const json = (await res.json()) as { profile_picture_url?: string }
                                return json.profile_picture_url ?? null
                        } catch {
                                return null
                        }
                },

                async getSenderProfile(
                        userId: string,
                ): Promise<{ name?: string; username?: string; avatarUrl?: string } | null> {
                        // Delegate to the dedicated profile fetcher which tries every
                        // token × host × fields combination and logs each attempt.
                        // The adapter only has ONE token (resolved via host()), but
                        // the fetcher reads ALL tokens from the channel config.
                        // We can't pass channelConfig here (the adapter doesn't see it),
                        // so we fall back to the single resolved token on graph.facebook.com
                        // — the host Meta uses for fetching OTHER users' profiles.
                        if (!userId || userId.startsWith(COMMENT_PREFIX) || userId.startsWith(PRIVATE_REPLY_PREFIX)) return null
                        // Try graph.facebook.com first (the only host that can fetch
                        // other users' profiles with a Page token).
                        const fieldSets = [
                                'name,username,profile_pic',
                                'name,username,profile_picture_url',
                                'username,profile_picture_url',
                        ]
                        for (const fields of fieldSets) {
                                try {
                                        console.log(
                                                `[ig-adapter] getSenderProfile(${userId}) → graph.facebook.com/v23.0 fields=${fields}`,
                                        )
                                        const res = await fetch(
                                                `https://graph.facebook.com/v23.0/${userId}?fields=${fields}`,
                                                { headers: { Authorization: `Bearer ${token}` } },
                                        )
                                        const bodyText = await res.text().catch(() => '')
                                        if (!res.ok) {
                                                console.warn(
                                                        `[ig-adapter] ✗ fields=${fields} → ${res.status}: ${bodyText.slice(0, 300)}`,
                                                )
                                                continue
                                        }
                                        let json: Record<string, unknown>
                                        try {
                                                json = JSON.parse(bodyText) as Record<string, unknown>
                                        } catch {
                                                continue
                                        }
                                        if (json.error) {
                                                console.warn(
                                                        `[ig-adapter] ✗ fields=${fields} → error: ${JSON.stringify(json.error).slice(0, 300)}`,
                                                )
                                                continue
                                        }
                                        const name = typeof json.name === 'string' ? json.name : undefined
                                        const username =
                                                typeof json.username === 'string' ? json.username : undefined
                                        const avatarUrl =
                                                (typeof json.profile_pic === 'string'
                                                        ? json.profile_pic
                                                        : undefined) ??
                                                (typeof json.profile_picture_url === 'string'
                                                        ? json.profile_picture_url
                                                        : undefined)
                                        console.log(
                                                `[ig-adapter] ✓ fields=${fields} → name=${name ?? '∅'} username=${username ?? '∅'} avatar=${avatarUrl ? 'yes' : 'no'}`,
                                        )
                                        if (name || username || avatarUrl) {
                                                return { name, username, avatarUrl }
                                        }
                                } catch (e) {
                                        console.warn(
                                                `[ig-adapter] ✗ fields=${fields} → exception: ${(e as Error).message}`,
                                        )
                                }
                        }
                        // Fall back to graph.instagram.com (works only for the connected
                        // account itself, but worth trying).
                        try {
                                const h = await host()
                                if (h) {
                                        console.log(
                                                `[ig-adapter] getSenderProfile(${userId}) → ${h.base} (fallback)`,
                                        )
                                        const res = await fetch(
                                                `${h.base}/${userId}?fields=name,username,profile_picture_url`,
                                                { headers: { Authorization: `Bearer ${token}` } },
                                        )
                                        if (res.ok) {
                                                const json = (await res.json()) as {
                                                        name?: string
                                                        username?: string
                                                        profile_picture_url?: string
                                                        error?: unknown
                                                }
                                                if (!json.error) {
                                                        return {
                                                                name: json.name || undefined,
                                                                username: json.username || undefined,
                                                                avatarUrl: json.profile_picture_url || undefined,
                                                        }
                                                }
                                        }
                                }
                        } catch {
                                /* ignore */
                        }
                        return null
                },
        }
}

/**
 * Validate an Instagram token by reading the linked account username from
 * whichever Meta Graph host accepts it — graph.facebook.com for Page Access
 * Tokens, graph.instagram.com for Instagram User Access Tokens (e.g. "IGAA…").
 * Returns null when neither host recognizes the token.
 */
export async function getInstagramInfo(
        token: string,
): Promise<{ username: string } | null> {
        const resolved = await resolveInstagramHost(token)
        return resolved ? { username: resolved.username } : null
}

// ─── INSTAGRAM CONNECTION WIZARD ────────────────────────────────────
//
// The Instagram channel needs a Page Access Token (EAA…) to send DMs. Most
// operators only have a User Access Token (also EAA…, but issued to their
// Facebook user, not to a Page) from the Graph API Explorer. The wizard below
// bridges that gap:
//
//   1. operator pastes a User Access Token (EAA…)
//   2. listFacebookPagesWithInstagram() → GET /me/accounts returns the Pages
//      they administer, plus each Page's Page Access Token
//   3. for each Page, GET /{page-id}?fields=instagram_business_account tells
//      us whether an Instagram account is linked
//   4. for each linked IG account, GET /{ig-id}?fields=username,name,... gives
//      a human-readable label so the operator can confirm "yes, that's my page"
//   5. the operator picks a Page → we store that Page's Page Access Token
//
// This removes the #1 source of "my Instagram DMs don't work" reports: using
// the wrong token type.

export interface InstagramPageOption {
        pageId: string
        pageName: string
        pageAccessToken: string // EAA… — the token to store for DM replies
        pageCategory?: string
        instagram: {
                igBusinessAccountId: string
                username: string
                name?: string
                profilePictureUrl?: string
                followersCount?: number
                biography?: string
        } | null
        /** Why we couldn't read the IG account for this page, when applicable. */
        instagramError?: string
}

export interface FacebookPagesResult {
        tokenType:
                | 'PAGE' // already a Page token — /me/accounts will still work
                | 'USER' // a User token — exactly what the wizard is for
                | 'INSTAGRAM_USER' // IGAA… — wrong host entirely, can't list FB pages
                | 'UNKNOWN'
        pages: InstagramPageOption[]
        /** Present when the token is fundamentally wrong for this flow. */
        error?: string
        /** What the token resolved to (for display). */
        resolvedUsername?: string
        resolvedHost?: IgHost
}

/**
 * List the Facebook Pages the token-holder can administer, enriched with the
 * Instagram account linked to each page (if any). This is the data behind the
 * page-picker step of the connection wizard.
 *
 * Accepts either a User Access Token (EAA… from Graph API Explorer, the
 * intended use) or an already-issued Page Access Token (also EAA… — /me/accounts
 * still works, returning the same page). Rejects IGAA… tokens with a clear
 * error since those live on graph.instagram.com and can't see FB pages at all.
 *
 * Required permissions on the token (the wizard shows these in the UI):
 *   pages_show_list, pages_read_engagement, instagram_basic,
 *   instagram_manage_messages (for DM), instagram_manage_comments (for comments)
 */
export async function listFacebookPagesWithInstagram(
        token: string,
): Promise<FacebookPagesResult> {
        if (!token) {
                return { tokenType: 'UNKNOWN', pages: [], error: 'توکن خالی است.' }
        }

        // Reject IGAA/IGQ tokens upfront — they can't reach /me/accounts at all.
        if (/^(IGAA|IGQ)/i.test(token)) {
                return {
                        tokenType: 'INSTAGRAM_USER',
                        pages: [],
                        error:
                                'این توکن از نوع Instagram User (graph.instagram.com) است و نمی‌تواند صفحه‌های فیسبوک را ببیند. ' +
                                'برای اتصال اینستاگرام، یک User Access Token از Graph API Explorer (با پیشوند EAA) وارد کنید — ' +
                                'راهنما در کادر راه‌اندازی.',
                }
        }

        // Resolve the host (should be facebook for any EAA token) and read /me so we
        // can show who the token belongs to. We don't fail the whole call if /me
        // 401s — /me/accounts might still work for a Page token whose /me is
        // restricted; surface whatever we can.
        const resolved = await resolveInstagramHost(token)
        const tokenType: FacebookPagesResult['tokenType'] = resolved
                ? resolved.host === 'facebook'
                        ? /^(EAA)/i.test(token)
                                ? 'USER' // could be PAGE — /me/accounts below disambiguates; treat as USER for UI
                                : 'UNKNOWN'
                        : 'INSTAGRAM_USER'
                : 'UNKNOWN'

        // Step 1: list Pages the token-holder administers.
        let pagesRaw: Array<{
                id: string
                name: string
                access_token: string
                category?: string
                tasks?: string[]
        }> = []
        try {
                const res = await fetch(
                        `${FB_BASE}/me/accounts?fields=id,name,access_token,category,tasks&limit=100`,
                        { headers: { Authorization: `Bearer ${token}` } },
                )
                if (!res.ok) {
                        const detail = await res.text().catch(() => '')
                        return {
                                tokenType,
                                pages: [],
                                resolvedHost: resolved?.host,
                                resolvedUsername: resolved?.username,
                                error: `GET /me/accounts ناموفق (${res.status}): ${detail.slice(0, 400)}. ` +
                                        'علل رایج: توکن دسترسی pages_show_list ندارد، یا منقضی شده. ' +
                                        'در Graph API Explorer، قبل از Generate Token، تیک pages_show_list و pages_read_engagement را بزنید.',
                        }
                }
                const json = (await res.json()) as { data?: typeof pagesRaw }
                pagesRaw = json.data ?? []
        } catch (e) {
                return {
                        tokenType,
                        pages: [],
                        error: `خطای شبکه در GET /me/accounts: ${e instanceof Error ? e.message : String(e)}`,
                }
        }

        if (!pagesRaw.length) {
                return {
                        tokenType,
                        pages: [],
                        resolvedHost: resolved?.host,
                        resolvedUsername: resolved?.username,
                        error:
                                'هیچ صفحه‌ی فیسبوکی برای این توکن پیدا نشد. مطمئن شوید: ۱) اکانت فیسبوک شما admin یک Page است، ' +
                                '۲) توکن دسترسی pages_show_list دارد. برای ساخت Page: facebook.com/pages/create.',
                }
        }

        // Step 2: for each Page, find the linked Instagram Business/Creator account
        // and read its public profile. Parallelized for speed.
        const pages: InstagramPageOption[] = await Promise.all(
                pagesRaw.map(async (p): Promise<InstagramPageOption> => {
                        // We use the PAGE's access token for the IG lookup so we get the IG id
                        // even when the User token's permissions are narrower.
                        const pageToken = p.access_token
                        // 2a) instagram_business_account on the Page node.
                        let igAccountId: string | null = null
                        try {
                                const r = await fetch(
                                        `${FB_BASE}/${p.id}?fields=instagram_business_account`,
                                        { headers: { Authorization: `Bearer ${pageToken}` } },
                                )
                                if (r.ok) {
                                        const j = (await r.json()) as {
                                                instagram_business_account?: { id?: string }
                                        }
                                        igAccountId = j.instagram_business_account?.id ?? null
                                }
                        } catch {
                                /* fall through to "no IG linked" */
                        }

                        if (!igAccountId) {
                                return {
                                        pageId: p.id,
                                        pageName: p.name,
                                        pageAccessToken: pageToken,
                                        pageCategory: p.category,
                                        instagram: null,
                                        instagramError:
                                                'این Page هیچ اکانت اینستاگرام Business/Creator متصل ندارد. ' +
                                                'برای وصل کردن: اپ اینستاگرام → Settings → Business → Connect a Facebook Page.',
                                }
                        }

                        // 2b) read the IG account profile (username, name, followers, avatar).
                        try {
                                const r = await fetch(
                                        `${FB_BASE}/${igAccountId}?fields=username,name,profile_picture_url,followers_count,biography`,
                                        { headers: { Authorization: `Bearer ${pageToken}` } },
                                )
                                if (!r.ok) {
                                        const detail = await r.text().catch(() => '')
                                        return {
                                                pageId: p.id,
                                                pageName: p.name,
                                                pageAccessToken: pageToken,
                                                pageCategory: p.category,
                                                instagram: {
                                                        igBusinessAccountId: igAccountId,
                                                        username: '(unknown)',
                                                },
                                                instagramError: `خواندن پروفایل IG ناموفق (${r.status}): ${detail.slice(0, 300)}`,
                                        }
                                }
                                const j = (await r.json()) as {
                                        username?: string
                                        name?: string
                                        profile_picture_url?: string
                                        followers_count?: number
                                        biography?: string
                                        id?: string
                                }
                                return {
                                        pageId: p.id,
                                        pageName: p.name,
                                        pageAccessToken: pageToken,
                                        pageCategory: p.category,
                                        instagram: {
                                                igBusinessAccountId: igAccountId,
                                                username: j.username ?? '(unknown)',
                                                name: j.name,
                                                profilePictureUrl: j.profile_picture_url,
                                                followersCount: j.followers_count,
                                                biography: j.biography,
                                        },
                                }
                        } catch (e) {
                                return {
                                        pageId: p.id,
                                        pageName: p.name,
                                        pageAccessToken: pageToken,
                                        pageCategory: p.category,
                                        instagram: {
                                                igBusinessAccountId: igAccountId,
                                                username: '(unknown)',
                                        },
                                        instagramError: `خطای شبکه در خواندن پروفایل IG: ${e instanceof Error ? e.message : String(e)}`,
                                }
                        }
                }),
        )

        return {
                tokenType,
                pages,
                resolvedHost: resolved?.host,
                resolvedUsername: resolved?.username,
        }
}

/**
 * Instagram webhooks are registered in the Meta App dashboard, not via API.
 * No-op so the shared create flow can still call it uniformly.
 */
export async function setInstagramWebhook(): Promise<boolean> {
        return true
}

interface IgWebhook {
        entry?: {
                id?: string
                messaging?: {
                        sender?: { id?: string; username?: string }
                        recipient?: { id?: string }
                        // Per-event epoch-ms — unique per inbound event (Meta redeliveries
                        // reuse it); the postback idempotency id derives from it.
                        timestamp?: number
                        /** `messaging_seen`: the customer read up to this message. */
                        read?: { mid?: string; watermark?: number }
                                reaction?: {
                                        mid?: string
                                        action?: 'react' | 'unreact' | string
                                        reaction?: string
                                        emoji?: string
                                }
                                message?: {
                                text?: string
                                mid?: string
                                is_echo?: boolean
                                is_unsupported_message?: boolean
                                quick_reply?: { payload?: string }
                                tag?: string
                                folder?: string
                                reply_to?: {
                                        story?: {
                                                id?: string
                                                url?: string
                                                media_type?: string
                                        }
                                }
                                attachments?: Array<{
                                        type?: string
                                        payload?: {
                                                story_id?: string
                                                media_type?: string
                                                url?: string
                                        }
                                }>
                        }
                        delivery?: { folder?: string }
                }[]
                changes?: {
                        field?: string
                        value?: {
                                // Comment fields
                                id?: string
                                comment_id?: string
                                text?: string
                                from?: { id?: string; username?: string }
                                media?: { id?: string; media_product_type?: string }
                                // Messages-via-changes fields (Test button + some API shapes)
                                sender?: { id?: string }
                                recipient?: { id?: string }
                                timestamp?: string
                                message?: { mid?: string; text?: string }
                        }
                }[]
        }[]
}
