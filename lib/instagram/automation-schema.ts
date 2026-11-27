import { z } from 'zod'
import { IG_BUTTON_TITLE_LIMIT, isValidButtonUrl } from '@/lib/instagram/limits'

/**
 * The contract every Instagram scenario is saved under — the scenario form
 * (POST /api/agents/[agentId]/instagram/automations) and Vigento's
 * confirmed «سناریو بساز» both validate against it, so a scenario Vigento
 * drafts can never hold anything the form could not have saved.
 */
const mediaSnapshotSchema = z.object({
  id: z.string(),
  kind: z.enum(['POST', 'STORY']),
  mediaType: z.string(),
  mediaUrl: z.string().optional(),
  permalink: z.string().optional(),
  caption: z.string().optional(),
  timestamp: z.string(),
  expiresAt: z.string().optional(),
})

const triggerSchema = z.object({
  keywords: z.array(z.string()).default([]),
  matchMode: z.enum(['EXACT', 'CONTAINS', 'STARTS_WITH']).default('CONTAINS'),
  storyScope: z.enum(['ALL', 'KEYWORD', 'SPECIFIC_STORY']).default('KEYWORD'),
  // SPECIFIC_STORY: the picked stories' media ids (webhook story ids).
  storyIds: z.array(z.string()).default([]),
  // SPECIFIC_STORY: when the story disappears (story timestamp + 24h).
  // The scheduler sweep deactivates the scenario after this moment.
  storyExpiresAt: z
    .string()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'storyExpiresAt must be an ISO datetime' })
    .optional(),
  postIds: z.array(z.string()).default([]),
  // Visual picker thumbnails (edit-view preview; IG CDN urls may expire —
  // the UI degrades to a gradient placeholder when they do).
  mediaSnapshots: z.array(mediaSnapshotSchema).max(12).optional(),
})

// A quick-reply button can be a plain string (postback — title is sent back as
// the user's message when tapped) OR an object {title, url?} (web_url button —
// tapping opens the URL). The form's ButtonBuilder submits the object form.
const buttonSchema = z.union([
  z.string(),
  z.object({
    title: z.string().min(1).max(IG_BUTTON_TITLE_LIMIT),
    // Empty, or an absolute http(s) link — Instagram rejects the whole button
    // message when one button's link has no scheme.
    url: z
      .string()
      .refine((v) => v === '' || (/^https?:\/\//i.test(v) && isValidButtonUrl(v)), {
        message: 'BUTTON_URL_INVALID: must be an absolute http(s) URL',
      })
      .optional(),
    payload: z.string().optional(),
  }),
])

/**
 * mediaUrl must be either empty or a publicly fetchable http(s) URL.
 * `blob:`/`data:` URLs are browser-session-local — persisting one silently
 * breaks the scenario preview (404) and media delivery (Meta's crawler can
 * never fetch it). Observed in production: operators saved a scenario while
 * an image upload was still in-flight, storing `blob:https://…` in the
 * action JSON. The form now blocks this client-side; this server-side guard
 * protects against any other client or race.
 */
const mediaUrlSchema = z
        .string()
        .refine(
                (v) => v === '' || /^https?:\/\//i.test(v),
                { message: 'MEDIA_URL_INVALID: must be an empty string or an absolute http(s) URL — blob:/data: URLs cannot be persisted' },
        )

const messageEntrySchema = z.object({
        type: z
                .enum(['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'QUICK_REPLY', 'PRODUCT', 'PRODUCT_LIST'])
                .default('TEXT'),
        text: z.string().optional(),
        mediaUrl: mediaUrlSchema.optional(),
        productId: z.string().optional(),
        productIds: z.array(z.string()).max(10).optional(),
        buttons: z.array(buttonSchema).max(3).optional(),
        buttonType: z.enum(['button', 'quick_reply']).optional(),
})

const actionSchema = z.object({
        replyMode: z
                .enum(['STATIC', 'AI', 'SILENT', 'STOP_AI', 'MULTI_MESSAGE'])
                .default('STATIC'),
        replyText: z.string().default(''),
        messages: z.array(messageEntrySchema).default([]),
        mediaType: z
                .enum(['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'QUICK_REPLY', 'PRODUCT'])
                .default('TEXT'),
        mediaUrl: mediaUrlSchema.default(''),
        productId: z.string().default(''),
        dmOnComment: z.boolean().default(false),
        // COMMENT + dmOnComment: short public reply posted on the comment
        // itself (e.g. «تو دایرکت فرستادم») so it isn't left unanswered.
        commentAckEnabled: z.boolean().default(false),
        commentAckText: z.string().default(''),
        commentAckTexts: z.array(z.string().max(300)).max(3).default([]),
        // COMMENT + dmOnComment: the opening button message of a reply that
        // needs more than Instagram's one private reply (640 / 20 are Meta's
        // button-message limits).
        dmOpenerText: z.string().max(640).default(''),
        dmOpenerButton: z.string().max(20).default(''),
        followGate: z.boolean().default(false),
        gateMode: z.enum(['SOFT', 'STORY_MENTION']).default('SOFT'),
        gateButtonType: z.enum(['button', 'quick_reply']).default('button'),
        gatePrompt: z.string().default(''),
        gateConfirmKeyword: z.string().default(''),
        gateQuickReply: z.string().default(''),
        contentText: z.string().default(''),
        aiAgentEnabled: z.boolean().default(false),
        followUpEnabled: z.boolean().default(false),
        followUpDelayMin: z.number().int().min(1).default(60),
        followUpMessage: z.string().default(''),
})

export const instagramAutomationCreateSchema = z.object({
  type: z.enum(['DIRECT_MESSAGE', 'COMMENT', 'STORY']),
  name: z.string().min(1).max(120),
  active: z.boolean().default(true),
  priority: z.number().int().default(0),
  trigger: triggerSchema,
  action: actionSchema,
})

export type InstagramAutomationCreateInput = z.infer<typeof instagramAutomationCreateSchema>
