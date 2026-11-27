import { isInstagramCommentThread } from '@/lib/channels/delivery-errors'
import type { ChannelType, Prisma } from '@prisma/client'
import type { InboundMessage } from '@/lib/channels/types'

export type InboundSourceKind =
  | 'DM'
  | 'COMMENT'
  | 'REACTION'
  | 'STORY_REPLY'
  | 'STORY_REACTION'
  | 'STORY_MENTION'
  | 'MESSAGE'

export type InboundSource = {
  channel: ChannelType
  kind: InboundSourceKind
  platformMessageId?: string
  replyToMessageId?: string
  postId?: string
  commentId?: string
  storyId?: string
  storyMediaType?: string
  pendingFolder?: boolean
  /** The text is the title of a button the customer tapped, not typed. */
  buttonTap?: boolean
  /**
   * Verified attachment reference (view-time only, never a stored file):
   * `mediaKind` + `mediaUrl` (Instagram CDN URL) or `mediaFileId`
   * (Telegram/Bale file id resolved via getFile on demand).
   */
  mediaKind?: 'photo' | 'video' | 'voice' | 'sticker' | 'file' | 'audio'
  mediaUrl?: string
  mediaFileId?: string
  audioTranscribed?: boolean
  /** True when the attached photo was analysed by the vision model (A14). */
  imageAnalyzed?: boolean
}

/** Stable metadata written on every messenger USER message. */
export function inboundMessageMetadata(
  channel: ChannelType,
  message: InboundMessage,
  options?: { audioTranscribed?: boolean; imageAnalyzed?: boolean },
): Prisma.InputJsonObject {
  const source: Record<string, Prisma.InputJsonValue> = {
    channel,
    kind: channel === 'INSTAGRAM' ? (message.kind ?? 'DM') : 'MESSAGE',
  }
  if (message.platformMessageId) source.platformMessageId = message.platformMessageId
  if (message.replyToMessageId) source.replyToMessageId = message.replyToMessageId
  if (message.postId) source.postId = message.postId
  if (message.commentId) source.commentId = message.commentId
  if (message.storyId) source.storyId = message.storyId
  if (message.storyMediaType) source.storyMediaType = message.storyMediaType
  if (message.pendingFolder) source.pendingFolder = true
  if (message.buttonTap) source.buttonTap = true
  // Verified channel attachment reference for view-time media display. The
  // URL/id is a channel-scoped pointer only — the media proxy route resolves
  // it live and the file is never persisted on this server.
  const mediaKind = message.voiceFileId && !message.mediaKind ? 'voice' : message.mediaKind
  if (mediaKind) source.mediaKind = mediaKind
  if (message.mediaUrl) source.mediaUrl = message.mediaUrl
  const mediaFileId = message.mediaFileId ?? message.voiceFileId
  if (mediaFileId) source.mediaFileId = mediaFileId
  if (options?.audioTranscribed) source.audioTranscribed = true
  if (options?.imageAnalyzed) source.imageAnalyzed = true
  return { vigentoInbound: source as Prisma.InputJsonObject }
}

export function readInboundSource(metadata: unknown): InboundSource | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null
  const raw = (metadata as Record<string, unknown>).vigentoInbound
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const row = raw as Record<string, unknown>
  if (typeof row.channel !== 'string' || typeof row.kind !== 'string') return null
  return row as InboundSource
}

export function inboundSourceLabel(source: InboundSource | null, locale: 'fa' | 'en'): string | null {
  if (!source) return null
  if (source.channel !== 'INSTAGRAM') return null
  if (source.buttonTap) return locale === 'fa' ? 'روی دکمه زد' : 'Tapped a button'
  const fa: Record<InboundSourceKind, string> = {
    DM: 'دایرکت اینستاگرام',
    COMMENT: 'کامنت اینستاگرام',
    REACTION: 'ری‌اکشن اینستاگرام',
    STORY_REPLY: 'پاسخ به استوری',
    STORY_REACTION: 'ری‌اکشن استوری',
    STORY_MENTION: 'منشن در استوری',
    MESSAGE: 'پیام اینستاگرام',
  }
  const en: Record<InboundSourceKind, string> = {
    DM: 'Instagram DM',
    COMMENT: 'Instagram comment',
    REACTION: 'Instagram reaction',
    STORY_REPLY: 'Story reply',
    STORY_REACTION: 'Story reaction',
    STORY_MENTION: 'Story mention',
    MESSAGE: 'Instagram message',
  }
  return (locale === 'fa' ? fa : en)[source.kind] ?? (locale === 'fa' ? 'پیام اینستاگرام' : 'Instagram message')
}

const INSTAGRAM_TAGS: Record<InboundSourceKind, string> = {
  DM: 'Instagram Direct',
  COMMENT: 'Instagram Comment',
  REACTION: 'Instagram Reaction',
  STORY_REPLY: 'Instagram Story',
  STORY_REACTION: 'Instagram Story',
  STORY_MENTION: 'Instagram Mention',
  MESSAGE: 'Instagram',
}

/**
 * The app badge text for a conversation, in English like every app name:
 * Instagram says which entry the customer used (Direct, Comment, Story…);
 * other apps have one entry, so the plain channel badge says it all (null).
 * A comment answered in Direct is filed under the DM thread, so a comment in
 * a thread whose externalId is not `comment:<id>` reads as Direct.
 */
export function inboundSourceTag(
  source: InboundSource | null,
  threadExternalId?: string | null,
): string | null {
  if (!source || source.channel !== 'INSTAGRAM') return null
  if (source.kind === 'COMMENT' && threadExternalId && !isInstagramCommentThread(threadExternalId)) {
    return INSTAGRAM_TAGS.DM
  }
  return INSTAGRAM_TAGS[source.kind] ?? 'Instagram'
}
