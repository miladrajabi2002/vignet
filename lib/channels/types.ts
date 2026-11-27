import type { CheckoutCard } from '@/lib/commerce/checkout-link'
import type { CardPayView } from '@/lib/payments/card/pay-card'
import type { ChannelType } from '@prisma/client'

/**
 * Adapter pattern for messenger platforms (Telegram, Bale, Rubika, …).
 *
 * The core inbound pipeline never imports a platform SDK directly — it only
 * talks to this interface. This isolates unstable APIs (notably Rubika) behind
 * a single, swappable implementation.
 */

/** A normalized inbound message, platform-agnostic. */
export interface InboundMessage {
  /** Platform chat/user id used to address replies and key the contact. */
  chatId: string
  /** Sender's external user id (often === chatId for 1:1 chats). */
  senderId: string
  /** Display name of the sender, when available. */
  senderName?: string
  /** Sender's public handle/username (e.g. Telegram @username, IG @handle). Stored separately from the display name so the CRM can show both. */
  senderUsername?: string
  /** Sender's profile picture URL (best-effort, fetched via a platform API call). null/undefined when unavailable. */
  senderAvatarUrl?: string
  /** Sender phone number, when the platform exposes it (e.g. Rubika). */
  senderPhone?: string
  /** Plain text body (empty for pure voice/media messages). */
  text: string
  /** Platform-native id of this inbound message (Instagram `mid`, etc.). */
  platformMessageId?: string
  /** Opaque file id for an attached voice message, if any. */
  voiceFileId?: string
  /**
   * True when the inbound carried a media attachment (photo, video, sticker,
   * file…), with or without caption text (A13). The handler answers media-only
   * turns with a configurable fixed reply BEFORE any automation or AI turn so
   * the model never guesses media content; captioned media keeps its AI turn
   * with a verified media-kind signal for visual-reference grounding.
   */
  hasMedia?: boolean
  /** Coarse media classification used for the inbox placeholder label. */
  mediaKind?: 'photo' | 'video' | 'voice' | 'sticker' | 'file' | 'audio'
  /**
   * Platform-provided direct URL for the attachment (Instagram webhook CDN
   * URL). Stored as a view-time reference in message metadata and proxied on
   * demand by the conversation media route — the file itself is never
   * persisted on this server.
   */
  mediaUrl?: string
  /**
   * Opaque platform file id for the attachment (Telegram/Bale photo/video/
   * voice). Resolved back to a downloadable URL via getFile at view time by
   * the conversation media route; no bytes are stored locally.
   */
  mediaFileId?: string
  /** When the inbound is itself a reply to another message (e.g. Telegram reply_to_message), the platform message id being quoted. */
  replyToMessageId?: string
  /**
   * True when the message arrived in a "pending" / "message request" folder
   * (Instagram & Messenger: DMs from non-followers). The reply (if any) will
   * likely be refused by the platform until the recipient accepts the request.
   * The shared inbound pipeline uses this to skip a doomed auto-reply and
   * instead surface the inbound so an operator can accept it manually.
   */
  pendingFolder?: boolean
  /**
   * Logical message kind — primarily for Instagram automation routing. Other
   * channels default to 'DM'. Instagram sets COMMENT for public post/reel
   * comments, STORY_REPLY for a DM that quotes a story, and STORY_MENTION when
   * the account is mentioned in a user's story.
   */
  kind?: 'DM' | 'COMMENT' | 'REACTION' | 'STORY_REPLY' | 'STORY_REACTION' | 'STORY_MENTION'
  /**
   * Instagram only: the text is the title of a button the customer tapped
   * (a postback or a quick-reply chip), not something they typed.
   */
  buttonTap?: boolean
  /** Instagram only: the post/reel media id a comment was left on. */
  postId?: string
  /** Instagram only: the comment id (for public replies). */
  commentId?: string
  /** Instagram only: the story id a reply/mention refers to. */
  storyId?: string
  /** Instagram only: story media type ('IMAGE' | 'VIDEO'). */
  storyMediaType?: string
  /** Instagram only: story media URL (expires quickly). */
  storyUrl?: string
}

/**
 * Optional extras for an outbound text reply. Adapters use what their platform
 * supports and silently ignore the rest, so callers can always pass them.
 */
export interface SendOptions {
  /**
   * Suggested-question buttons shown with the reply. Tapping one sends its
   * text back as a normal user message (no callback handling needed).
   */
  quickReplies?: string[]
}

/**
 * A best-effort live preview of a generated text reply.
 *
 * `update` never blocks model generation; adapters throttle provider calls and
 * retain only the newest snapshot. `finish` is the durable final delivery and
 * must either deliver the complete text or reject so the inbound job can retry.
 */
export interface OutboundTextStream {
  update(text: string): void
  finish(text: string, opts?: SendOptions): Promise<void>
  cancel(): Promise<void>
}

/**
 * A single product card to render in messenger channels that support rich
 * media (Telegram sendPhoto + inline keyboard, Rubika sendPhoto, …).
 *
 * Adapters that do NOT support rich media will simply ignore this and the
 * caller falls back to plain text via `sendText`.
 */
export interface ProductCard {
  /** Product display name (already localized). */
  name: string
  /** Optional product description / short pitch (already localized, plain text). */
  description?: string | null
  /** Optional formatted price string (already localized, e.g. "۲۵۰٬۰۰۰ تومان"). */
  price?: string | null
  /** Optional badge text (e.g. "موجود" / "Available"). */
  badge?: string | null
  /** Optional list of spec rows (e.g. ["رنگ: سرمه‌ای", "سایز: M"]). */
  specs?: string[]
  /** Optional product image URL (https preferred; adapters may skip if unreachable). */
  imageUrl?: string | null
  /** Optional product URL (e.g. the WooCommerce product page). */
  productUrl?: string | null
  /** Optional CTA button label (e.g. "خرید" / "Buy"). */
  ctaLabel?: string | null
}

export interface MessengerAdapter {
  readonly channel: ChannelType
  /** Parse a raw webhook body into normalized messages (0..n). */
  parseUpdate(body: unknown): InboundMessage[]
  /**
   * Read receipts in a webhook body: the customer (chatId) had read everything
   * we sent up to `at`. Only for platforms that report reads (Instagram's
   * `messaging_seen`); never produces a turn.
   */
  parseSeen?(body: unknown): Array<{ chatId: string; at: Date }>
  /** Send a plain text reply (with optional platform extras). */
  sendText(chatId: string, text: string, opts?: SendOptions): Promise<void>
  /** Stream an in-progress AI reply when the provider supports drafts/edits. */
  startTextStream?(chatId: string): OutboundTextStream
  /**
   * Show a "typing…" indicator while the reply is being generated. Optional and
   * best-effort — platforms that don't support it simply omit this method, and
   * callers must not let its failure block the actual reply.
   */
  sendTyping?(chatId: string, signal?: AbortSignal): Promise<void>
  /** Explicitly clear a typing state when the provider supports it. */
  stopTyping?(chatId: string): Promise<void>
  /** Resolve a downloadable URL for an inbound voice file. Optional. */
  getVoiceUrl?(fileId: string): Promise<string | null>
  /**
   * Fetch the sender's profile picture URL (best-effort). Used to backfill the
   * contact's per-channel avatar in the CRM. Platforms that don't expose
   * customer avatars (such as Rubika) omit this method. Returns null when the
   * user has no photo or the platform refuses.
   */
  getAvatarUrl?(userId: string): Promise<string | null>
  /**
   * Fetch the sender's full profile (display name, username, avatar URL) in one
   * call. Used to backfill the contact's per-channel identity in the CRM —
   * Instagram DM webhooks only carry the sender id + username (no display name
   * or avatar), so we make a separate Graph API call to enrich the contact.
   * Returns null when the platform doesn't support it or the API refuses.
   */
  getSenderProfile?(
    userId: string,
  ): Promise<{ name?: string; username?: string; avatarUrl?: string } | null>
  /** Best-effort reaction to an inbound platform message. */
  reactToMessage?(messageId: string, recipientId: string): Promise<void>
  /** Best-effort like of a public comment. */
  likeComment?(commentId: string): Promise<void>
  /**
   * Send a single product card as rich media. Adapters that don't support rich
   * media omit this method, and callers fall back to plain text. Failure to
   * send the card MUST be caught by the caller and trigger the text fallback.
   *
   * Implementations should:
   *   - Prefer sending the image with a caption (HTML/Markdown per platform)
   *   - Add an inline keyboard / button row with the CTA + product URL
   *   - Skip the image when `imageUrl` is null/empty or the platform can't
   *     fetch it, but still send the text caption + button
   */
  sendProductCard?(chatId: string, card: ProductCard): Promise<void>
  /**
   * Send an in-chat checkout card: cart lines, total and a pay button that
   * opens the store's own payment page. Optional; callers fall back to the
   * text summary + link (`composeCheckoutFallback`) when absent or failing.
   */
  sendCheckoutCard?(chatId: string, card: CheckoutCard): Promise<void>
  /**
   * Send a payment-gateway card: the business's bank card and the exact
   * amount, copyable. Optional; callers fall back to `sendCardPay` messages
   * (lib/channels/card-pay-delivery.ts) when absent or failing.
   */
  sendCardPayCard?(chatId: string, card: CardPayView): Promise<void>
  /**
   * Send a payment-gateway invoice whose button opens the hosted payment
   * page (the business chose link delivery). Optional; callers fall back to
   * the invoice text with the URL.
   */
  sendCardPayLink?(chatId: string, card: CardPayView): Promise<void>
}
