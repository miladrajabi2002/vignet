import crypto from 'node:crypto'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { getRedis } from '@/lib/redis'
import { checkWorkspaceActive } from '@/lib/billing/entitlements'
import { invalidateWidgetConfig } from '@/lib/widget/cache'
import { AGENT_MAX_RESPONSE_TOKENS, AGENT_RESPONSE_TEMPERATURE } from '@/lib/ai/agent-runtime'
import { agentUpdateSchema, promptConfigSchema } from '@/lib/validations/agent'
import { PROMPT_SCOPE_RULE_MAX_CHARS } from '@/lib/agents/prompt-config-limits'
import {
  instagramAutomationCreateSchema,
  type InstagramAutomationCreateInput,
} from '@/lib/instagram/automation-schema'
import { IG_BUTTON_TITLE_LIMIT, isValidButtonUrl, normalizeButtonUrl } from '@/lib/instagram/limits'
import { fitsOnePrivateReply, IG_BUTTON_TEXT_LIMIT } from '@/lib/instagram/comment-opener'
import { normalizeMatchText } from '@/lib/instagram/match-text'
import type { WorkspaceVigentoContext } from '@/lib/vigento/access'

/**
 * Vigento's write path for the workspace owner.
 *
 * The model never changes anything. A `prepare_*` tool validates the request
 * against the same contracts the dashboard forms use and returns a signed,
 * short-lived token plus a card the server wrote from the validated values.
 * Only POST /api/vigento/assistant/actions — the owner's «تأیید و اجرا» —
 * runs it, after re-checking the session, single use and ownership.
 */

type Lang = 'fa' | 'en'
type Tone = 'default' | 'warning' | 'danger'

export interface UserActionRow {
  label: string
  before?: string | null
  after: string
}

/** What the confirmation card shows. Every string is built here, never by the model. */
export interface UserActionProposal {
  token: string
  kind: 'scenario' | 'agent' | 'scenario_toggle'
  title: string
  summary: string
  tone: Tone
  rows: UserActionRow[]
  warnings: string[]
}

type AgentSettingsSet = {
  name?: string
  active?: boolean
  welcomeMessage?: string | null
  fallbackMessage?: string | null
  handoffMessage?: string | null
  requireCustomerInfo?: boolean
  voiceInputEnabled?: boolean
  imageInputEnabled?: boolean
  restockAlertsEnabled?: boolean
  orderUpdatesEnabled?: boolean
}

type PromptPatch = {
  formality?: 'formal' | 'balanced' | 'casual'
  emoji?: boolean
  length?: 'short' | 'medium' | 'long'
  addDoSay?: string[]
  addDontSay?: string[]
  addExamples?: Array<{ question: string; answer: string }>
}

type ActionBody =
  | { kind: 'CREATE_IG_SCENARIO'; agentId: string; channelId: string; scenario: InstagramAutomationCreateInput }
  | { kind: 'UPDATE_AGENT'; agentId: string; set: AgentSettingsSet; addHandoffKeywords: string[]; removeHandoffKeywords: string[]; prompt: PromptPatch | null }
  | { kind: 'SET_SCENARIO_ACTIVE'; automationId: string; agentId: string; active: boolean }

type ActionPayload = ActionBody & {
  v: 1
  workspaceId: string
  actorId: string
  language: Lang
  expiresAt: number
  nonce: string
}

const TOKEN_TTL_MS = 15 * 60_000
// Signed under its own label, so an admin action token can never verify here
// and a workspace token can never verify in the admin executor.
const TOKEN_LABEL = 'vigento-workspace-action:v1:'

function secret(): string {
  const value = process.env.AUTH_SECRET || process.env.ADMIN_SESSION_SECRET
  if (!value) throw new Error('ACTION_SECRET_NOT_SET')
  return value
}

function sign(encoded: string): string {
  return crypto.createHmac('sha256', secret()).update(`${TOKEN_LABEL}${encoded}`).digest('base64url')
}

/** @internal exported for tests; tools reach it through the prepare_* functions. */
export function createToken(context: WorkspaceVigentoContext, language: Lang, body: ActionBody): string {
  const payload: ActionPayload = {
    ...body,
    v: 1,
    workspaceId: context.workspaceId,
    actorId: context.actorId,
    language,
    expiresAt: Date.now() + TOKEN_TTL_MS,
    nonce: crypto.randomUUID(),
  }
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url')
  return `${encoded}.${sign(encoded)}`
}

export function verifyUserActionToken(token: string, context: WorkspaceVigentoContext): ActionPayload {
  const [encoded, supplied, extra] = token.split('.')
  if (!encoded || !supplied || extra !== undefined) throw new Error('INVALID_ACTION_TOKEN')
  const expected = Buffer.from(sign(encoded))
  const actual = Buffer.from(supplied)
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new Error('INVALID_ACTION_TOKEN')
  }
  let payload: ActionPayload
  try {
    payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as ActionPayload
  } catch {
    throw new Error('INVALID_ACTION_TOKEN')
  }
  if (!payload || payload.v !== 1 || !payload.nonce) throw new Error('INVALID_ACTION_TOKEN')
  // Bound to the session that drafted it: another owner, or this owner in
  // another workspace, cannot run it.
  if (payload.workspaceId !== context.workspaceId || payload.actorId !== context.actorId) {
    throw new Error('ACTION_NOT_YOURS')
  }
  if (payload.expiresAt < Date.now()) throw new Error('ACTION_TOKEN_EXPIRED')
  return payload
}

// ── helpers ────────────────────────────────────────────────────────────────

const idSchema = z.string().trim().min(8).max(80)

/** Models often send `null` for an optional field; treat it as absent. */
function dropNulls(value: unknown): unknown {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return value
  return Object.fromEntries(Object.entries(value).filter(([, child]) => child !== null))
}

function parseArgs(rawArgs: string): unknown {
  return dropNulls(JSON.parse(rawArgs || '{}') as unknown)
}

function t(language: Lang, fa: string, en: string): string {
  return language === 'fa' ? fa : en
}

function quote(language: Lang, text: string): string {
  return language === 'fa' ? `«${text}»` : `“${text}”`
}

function list(language: Lang, items: readonly string[]): string {
  return items.map((item) => quote(language, item)).join(language === 'fa' ? '، ' : ', ')
}

function onOff(language: Lang, value: boolean): string {
  return value ? t(language, 'روشن', 'On') : t(language, 'خاموش', 'Off')
}

/** The engine's own folding, so an overlap warning means the engine would collide too. */
const normalizeKeyword = normalizeMatchText

function uniqueStrings(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const value of values) {
    const clean = value.replace(/\s+/g, ' ').trim()
    const key = normalizeKeyword(clean)
    if (!clean || seen.has(key)) continue
    seen.add(key)
    out.push(clean)
  }
  return out
}

type AgentChoice = { id: string; name: string; igChannelId: string | null }

/**
 * The owner's agent for this action: the id the model gave, or the only
 * candidate. Anything else is an error the model turns into a question.
 */
async function resolveAgent(
  context: WorkspaceVigentoContext,
  agentId: string | undefined,
  needsInstagram: boolean,
): Promise<{ ok: true; agent: AgentChoice } | { ok: false; result: unknown }> {
  const rows = await prisma.agent.findMany({
    where: { workspaceId: context.workspaceId },
    orderBy: [{ active: 'desc' }, { updatedAt: 'desc' }],
    take: 30,
    select: { id: true, name: true, channels: { where: { type: 'INSTAGRAM', accountKey: 'primary' }, select: { id: true }, take: 1 } },
  })
  const agents: AgentChoice[] = rows.map((row) => ({ id: row.id, name: row.name, igChannelId: row.channels[0]?.id ?? null }))
  const candidates = needsInstagram ? agents.filter((agent) => agent.igChannelId) : agents
  if (agentId) {
    const match = agents.find((agent) => agent.id === agentId)
    if (!match) return { ok: false, result: { error: 'AGENT_NOT_FOUND', agents: candidates.map(({ id, name }) => ({ id, name })) } }
    if (needsInstagram && !match.igChannelId) return { ok: false, result: { error: 'INSTAGRAM_NOT_CONNECTED', agent: match.name } }
    return { ok: true, agent: match }
  }
  if (candidates.length === 1) return { ok: true, agent: candidates[0] }
  if (!candidates.length) {
    return { ok: false, result: { error: needsInstagram ? 'NO_INSTAGRAM_AGENT' : 'NO_AGENT', hint: needsInstagram ? 'Instagram must be connected to an agent first (Channels page).' : 'Create an agent first.' } }
  }
  return { ok: false, result: { error: 'AGENT_REQUIRED', hint: 'Ask the owner which agent, then call again with its agentId.', agents: candidates.map(({ id, name }) => ({ id, name })) } }
}

export type PrepareOutcome = { result: unknown; proposal?: UserActionProposal }

function ready(proposal: UserActionProposal, extra: Record<string, unknown> = {}): PrepareOutcome {
  return {
    // The model only learns that a card is waiting — not the token.
    result: { readyForOwnerConfirmation: true, changed: false, ...extra, cardTitle: proposal.title },
    proposal,
  }
}

// ── read: existing scenarios ───────────────────────────────────────────────

export async function listOwnInstagramScenarios(context: WorkspaceVigentoContext) {
  const agents = await prisma.agent.findMany({
    where: { workspaceId: context.workspaceId },
    orderBy: [{ active: 'desc' }, { updatedAt: 'desc' }],
    take: 20,
    select: {
      id: true,
      name: true,
      active: true,
      channels: { where: { type: 'INSTAGRAM', accountKey: 'primary' }, select: { id: true, active: true }, take: 1 },
      instagramAutomations: {
        orderBy: [{ active: 'desc' }, { priority: 'desc' }, { updatedAt: 'desc' }],
        take: 40,
        select: { id: true, name: true, type: true, active: true, trigger: true, action: true, _count: { select: { runs: true } } },
      },
    },
  })
  return agents.map((agent) => ({
    agentId: agent.id,
    agentName: agent.name.slice(0, 120),
    agentActive: agent.active,
    instagramConnected: agent.channels.length > 0,
    scenarios: agent.instagramAutomations.map((row) => {
      const trigger = (row.trigger ?? {}) as { keywords?: unknown; matchMode?: unknown; storyScope?: unknown }
      const action = (row.action ?? {}) as { replyMode?: unknown; dmOnComment?: unknown; messages?: unknown; replyText?: unknown }
      const first = Array.isArray(action.messages)
        ? (action.messages as Array<{ text?: unknown }>).find((m) => typeof m?.text === 'string')?.text
        : action.replyText
      return {
        id: row.id,
        name: row.name.slice(0, 120),
        type: row.type,
        active: row.active,
        keywords: Array.isArray(trigger.keywords) ? (trigger.keywords as unknown[]).filter((k): k is string => typeof k === 'string').slice(0, 15) : [],
        matchMode: typeof trigger.matchMode === 'string' ? trigger.matchMode : 'CONTAINS',
        storyScope: typeof trigger.storyScope === 'string' ? trigger.storyScope : undefined,
        replyMode: typeof action.replyMode === 'string' ? action.replyMode : 'STATIC',
        sendsInDirect: action.dmOnComment === true,
        replyPreview: typeof first === 'string' ? first.replace(/\s+/g, ' ').slice(0, 160) : null,
        timesRun: row._count.runs,
      }
    }),
  }))
}

// ── prepare: Instagram scenario ────────────────────────────────────────────

const scenarioDraftSchema = z.object({
  agentId: idSchema.optional(),
  type: z.enum(['DIRECT_MESSAGE', 'COMMENT', 'STORY']),
  name: z.string().trim().min(2).max(120),
  keywords: z.array(z.string().trim().min(1).max(60)).max(15).default([]),
  matchMode: z.enum(['EXACT', 'CONTAINS', 'STARTS_WITH']).default('CONTAINS'),
  replyMode: z.enum(['STATIC', 'AI']).default('STATIC'),
  messages: z.array(z.string().trim().min(1).max(900)).max(3).default([]),
  linkButton: z.object({
    title: z.string().trim().min(1).max(IG_BUTTON_TITLE_LIMIT),
    url: z.string().trim().min(4).max(500),
  }).strict().optional(),
  productIds: z.array(idSchema).max(5).default([]),
  sendInDirect: z.boolean().default(true),
  commentReplies: z.array(z.string().trim().min(1).max(300)).max(3).default([]),
  followUpMessage: z.string().trim().min(1).max(900).optional(),
  followUpDelayMin: z.number().int().min(5).max(1440).optional(),
  active: z.boolean().default(true),
}).strict()

const TYPE_LABEL: Record<'DIRECT_MESSAGE' | 'COMMENT' | 'STORY', { fa: string; en: string }> = {
  DIRECT_MESSAGE: { fa: 'دایرکت', en: 'Direct message' },
  COMMENT: { fa: 'کامنت', en: 'Comment' },
  STORY: { fa: 'استوری', en: 'Story reply' },
}

const MATCH_LABEL: Record<'EXACT' | 'CONTAINS' | 'STARTS_WITH', { fa: string; en: string }> = {
  EXACT: { fa: 'دقیقاً همین کلمه', en: 'exactly this' },
  CONTAINS: { fa: 'هر جای پیام', en: 'anywhere in the message' },
  STARTS_WITH: { fa: 'اول پیام', en: 'at the start' },
}

export async function prepareInstagramScenario(
  context: WorkspaceVigentoContext,
  rawArgs: string,
  language: Lang,
): Promise<PrepareOutcome> {
  const input = scenarioDraftSchema.parse(parseArgs(rawArgs))
  const resolved = await resolveAgent(context, input.agentId, true)
  if (!resolved.ok) return { result: resolved.result }
  const agent = resolved.agent
  const channelId = agent.igChannelId!

  const keywords = uniqueStrings(input.keywords)
  const messages = input.messages.map((m) => m.trim()).filter(Boolean)
  const isComment = input.type === 'COMMENT'
  // Exactly the shapes the scenario form can save:
  //   DM / story → a fixed message sequence (STATIC) or the AI agent (AI);
  //   comment    → a sequence in the commenter's DM (STATIC + dmOnComment), or
  //                one of 1-3 public text replies at random (MULTI_MESSAGE).
  const dmOnComment = isComment && input.sendInDirect
  const publicComment = isComment && !dmOnComment
  if (isComment && input.replyMode === 'AI') {
    return { result: { error: 'AI_NOT_AVAILABLE_FOR_COMMENTS', hint: 'For comments use STATIC with sendInDirect true (DM), or sendInDirect false for a public reply.' } }
  }
  const replyMode: 'STATIC' | 'AI' | 'MULTI_MESSAGE' = publicComment ? 'MULTI_MESSAGE' : input.replyMode
  const sequence = replyMode === 'STATIC'

  if (replyMode !== 'AI' && !messages.length && !input.productIds.length) {
    return { result: { error: 'REPLY_REQUIRED', hint: 'Write the reply text (or pick products), or use replyMode AI.' } }
  }
  if (!sequence && (input.linkButton || input.productIds.length || input.followUpMessage)) {
    return {
      result: publicComment
        ? { error: 'PUBLIC_COMMENT_REPLY_IS_TEXT_ONLY', hint: 'Buttons, products and follow-ups go in DM: set sendInDirect true.' }
        : { error: 'AI_REPLY_TAKES_NO_BUTTON_PRODUCTS_OR_FOLLOW_UP' },
    }
  }
  if (publicComment && messages.some((m) => m.length > 300)) {
    return { result: { error: 'PUBLIC_COMMENT_REPLY_TOO_LONG', limit: 300 } }
  }
  if (input.linkButton && !messages.length) {
    return { result: { error: 'BUTTON_NEEDS_MESSAGE_TEXT', hint: 'A link button sits under a message; write that message.' } }
  }
  if (input.linkButton && messages[messages.length - 1].length > IG_BUTTON_TEXT_LIMIT) {
    return { result: { error: 'BUTTON_MESSAGE_TOO_LONG', limit: IG_BUTTON_TEXT_LIMIT, hint: 'Shorten the last message, or split it into two messages.' } }
  }

  // Products must be in this agent's catalog — the engine resolves them there.
  let products: Array<{ id: string; name: string }> = []
  if (input.productIds.length) {
    const rows = await prisma.agentCatalog.findMany({
      where: { agentId: agent.id, productId: { in: input.productIds }, product: { workspaceId: context.workspaceId } },
      select: { product: { select: { id: true, name: true } } },
    })
    const found = new Map(rows.map((row) => [row.product.id, row.product]))
    const missing = input.productIds.filter((id) => !found.has(id))
    if (missing.length) return { result: { error: 'PRODUCT_NOT_IN_AGENT_CATALOG', missing } }
    products = input.productIds.map((id) => found.get(id)!)
  }

  let button: { title: string; url: string } | null = null
  if (input.linkButton) {
    const url = normalizeButtonUrl(input.linkButton.url)
    if (!isValidButtonUrl(url)) return { result: { error: 'BUTTON_URL_INVALID' } }
    button = { title: input.linkButton.title, url }
  }

  type Entry = InstagramAutomationCreateInput['action']['messages'][number]
  const entries: Entry[] = []
  if (replyMode !== 'AI') {
    messages.forEach((text, index) => {
      const last = index === messages.length - 1
      entries.push(last && button
        ? { type: 'QUICK_REPLY', text, buttons: [{ title: button.title, url: button.url }], buttonType: 'button' }
        : { type: 'TEXT', text })
    })
    if (products.length === 1) entries.push({ type: 'PRODUCT', productId: products[0].id })
    if (products.length > 1) entries.push({ type: 'PRODUCT_LIST', productIds: products.map((p) => p.id) })
  }

  const commentReplies = dmOnComment ? uniqueStrings(input.commentReplies).slice(0, 3) : []
  const followUp = sequence && input.followUpMessage
    ? { message: input.followUpMessage, delay: input.followUpDelayMin ?? 60 }
    : null

  const scenario = instagramAutomationCreateSchema.parse({
    type: input.type,
    name: input.name,
    active: input.active,
    priority: 0,
    trigger: {
      keywords,
      matchMode: input.matchMode,
      ...(input.type === 'STORY' ? { storyScope: keywords.length ? 'KEYWORD' : 'ALL' } : {}),
    },
    action: {
      replyMode,
      replyText: sequence ? (messages[0] ?? '') : '',
      messages: entries,
      dmOnComment,
      commentAckEnabled: commentReplies.length > 0,
      commentAckText: commentReplies[0] ?? '',
      commentAckTexts: commentReplies,
      followUpEnabled: Boolean(followUp),
      followUpDelayMin: followUp?.delay ?? 60,
      followUpMessage: followUp?.message ?? '',
    },
  })

  // Overlap with the agent's live scenarios of the same kind: the owner should
  // know before two scenarios fight over one word.
  const existing = await prisma.instagramAutomation.findMany({
    where: { agentId: agent.id, channelId, type: input.type, active: true },
    select: { id: true, name: true, trigger: true },
    take: 60,
  })
  const wanted = new Set(keywords.map(normalizeKeyword))
  const conflicts = existing.flatMap((row) => {
    const theirs = Array.isArray((row.trigger as { keywords?: unknown })?.keywords)
      ? ((row.trigger as { keywords: unknown[] }).keywords.filter((k): k is string => typeof k === 'string'))
      : []
    const overlap = theirs.filter((k) => wanted.has(normalizeKeyword(k)))
    const catchAll = theirs.length === 0 || keywords.length === 0
    return overlap.length || catchAll ? [{ id: row.id, name: row.name, overlap, catchAll }] : []
  })

  const typeLabel = TYPE_LABEL[input.type][language]
  const rows: UserActionRow[] = [
    { label: t(language, 'ایجنت', 'Agent'), after: agent.name },
    { label: t(language, 'کجا', 'Where'), after: typeLabel },
    {
      label: t(language, 'وقتی کسی بنویسد', 'When someone writes'),
      after: keywords.length
        ? `${list(language, keywords)} — ${MATCH_LABEL[input.matchMode][language]}`
        : input.type === 'COMMENT'
          ? t(language, 'هر کامنتی، روی همهٔ پست‌ها', 'any comment, on every post')
          : input.type === 'STORY'
            ? t(language, 'هر جواب یا منشن استوری', 'any story reply or mention')
            : t(language, 'هر پیام دایرکتی', 'any direct message'),
    },
  ]
  if (replyMode === 'AI') {
    rows.push({ label: t(language, 'پاسخ', 'Reply'), after: t(language, 'ایجنت هوش مصنوعی خودش جواب می‌دهد', 'the AI agent answers') })
  } else if (replyMode === 'MULTI_MESSAGE') {
    messages.forEach((text, index) => rows.push({
      label: messages.length > 1
        ? t(language, `جواب عمومی زیر کامنت — گزینهٔ ${(index + 1).toLocaleString('fa-IR')} (یکی به‌تصادف)`, `Public reply — option ${index + 1} (one at random)`)
        : t(language, 'جواب عمومی زیر کامنت', 'Public reply on the comment'),
      after: text,
    }))
  } else {
    messages.forEach((text, index) => rows.push({
      label: messages.length > 1 ? t(language, `پیام ${(index + 1).toLocaleString('fa-IR')}`, `Message ${index + 1}`) : t(language, 'پاسخ', 'Reply'),
      after: text,
    }))
  }
  if (button) rows.push({ label: t(language, 'دکمه', 'Button'), after: `${button.title} → ${button.url}` })
  if (products.length) rows.push({ label: t(language, 'کارت محصول', 'Product card'), after: list(language, products.map((p) => p.name)) })
  if (dmOnComment) {
    rows.push({ label: t(language, 'جواب کجا می‌رود', 'Reply goes to'), after: t(language, 'دایرکتِ کامنت‌گذار', 'the commenter’s DM') })
    if (commentReplies.length) rows.push({ label: t(language, 'جواب عمومی زیر کامنت (یکی به‌تصادف)', 'Public reply on the comment (one at random)'), after: commentReplies.join('\n') })
  }
  if (followUp) {
    rows.push({ label: t(language, `پیگیری بعد از ${followUp.delay.toLocaleString('fa-IR')} دقیقه بی‌جوابی`, `Follow-up after ${followUp.delay} min without reply`), after: followUp.message })
  }
  rows.push({ label: t(language, 'وضعیت', 'Status'), after: input.active ? t(language, 'بلافاصله فعال', 'active right away') : t(language, 'ذخیره، خاموش', 'saved, off') })

  const warnings: string[] = []
  if (dmOnComment && !fitsOnePrivateReply(entries)) {
    warnings.push(t(language,
      'اینستاگرام به کامنت‌گذار فقط یک پیام اول اجازه می‌دهد؛ برای همین اول یک پیام کوتاه با دکمهٔ «مشاهده» می‌رود و بقیه بعد از زدن دکمه.',
      'Instagram allows one first message to a commenter, so a short message with a «View» button goes first and the rest follows the tap.'))
  }
  if (!keywords.length) {
    warnings.push(t(language, 'بدون کلمهٔ کلیدی، این سناریو به همهٔ موارد این نوع جواب می‌دهد.', 'With no keyword, this scenario answers every one of these.'))
  }
  for (const conflict of conflicts.slice(0, 3)) {
    warnings.push(conflict.overlap.length
      ? t(language, `سناریوی فعال «${conflict.name}» هم به ${list(language, conflict.overlap)} جواب می‌دهد.`, `Active scenario “${conflict.name}” also answers ${list(language, conflict.overlap)}.`)
      : t(language, `سناریوی فعال «${conflict.name}» هم ممکن است به همین پیام‌ها جواب دهد.`, `Active scenario “${conflict.name}” may answer the same messages.`))
  }

  const token = createToken(context, language, { kind: 'CREATE_IG_SCENARIO', agentId: agent.id, channelId, scenario })
  return ready({
    token,
    kind: 'scenario',
    title: t(language, `ساخت سناریوی ${typeLabel}: ${input.name}`, `New ${typeLabel.toLowerCase()} scenario: ${input.name}`),
    summary: t(language, 'با تأیید شما این سناریو روی اینستاگرام ایجنت ذخیره می‌شود. بعداً از صفحهٔ سناریوها قابل ویرایش است.', 'Once you confirm, this scenario is saved on the agent’s Instagram. You can edit it later from the scenarios page.'),
    tone: conflicts.length || !keywords.length ? 'warning' : 'default',
    rows,
    warnings,
  }, { conflicts: conflicts.map(({ name, overlap, catchAll }) => ({ name, overlap, catchAll })) })
}

// ── prepare: scenario on/off ───────────────────────────────────────────────

const scenarioToggleSchema = z.object({ scenarioId: idSchema, active: z.boolean() }).strict()

export async function prepareScenarioToggle(
  context: WorkspaceVigentoContext,
  rawArgs: string,
  language: Lang,
): Promise<PrepareOutcome> {
  const input = scenarioToggleSchema.parse(parseArgs(rawArgs))
  const row = await prisma.instagramAutomation.findFirst({
    where: { id: input.scenarioId, agent: { workspaceId: context.workspaceId } },
    select: { id: true, name: true, active: true, type: true, agentId: true, agent: { select: { name: true } } },
  })
  if (!row) return { result: { error: 'NOT_FOUND' } }
  if (row.active === input.active) return { result: { error: 'NO_CHANGE', active: row.active } }
  const token = createToken(context, language, { kind: 'SET_SCENARIO_ACTIVE', automationId: row.id, agentId: row.agentId, active: input.active })
  return ready({
    token,
    kind: 'scenario_toggle',
    title: input.active
      ? t(language, `روشن کردن سناریوی «${row.name}»`, `Turn on “${row.name}”`)
      : t(language, `خاموش کردن سناریوی «${row.name}»`, `Turn off “${row.name}”`),
    summary: t(language, `سناریوی ${TYPE_LABEL[row.type][language]} ایجنت «${row.agent.name}».`, `${TYPE_LABEL[row.type][language]} scenario of “${row.agent.name}”.`),
    tone: input.active ? 'default' : 'warning',
    rows: [{ label: t(language, 'وضعیت', 'Status'), before: onOff(language, row.active), after: onOff(language, input.active) }],
    warnings: [],
  })
}

// ── prepare: agent settings ────────────────────────────────────────────────

const ruleSchema = z.string().trim().min(2).max(PROMPT_SCOPE_RULE_MAX_CHARS)
const messageSchema = z.string().trim().max(500)

const agentDraftSchema = z.object({
  agentId: idSchema.optional(),
  name: z.string().trim().min(1).max(80).optional(),
  active: z.boolean().optional(),
  welcomeMessage: messageSchema.optional(),
  fallbackMessage: messageSchema.optional(),
  handoffMessage: messageSchema.optional(),
  addHandoffKeywords: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
  removeHandoffKeywords: z.array(z.string().trim().min(1).max(50)).max(10).optional(),
  requireCustomerInfo: z.boolean().optional(),
  voiceInputEnabled: z.boolean().optional(),
  imageInputEnabled: z.boolean().optional(),
  restockAlertsEnabled: z.boolean().optional(),
  orderUpdatesEnabled: z.boolean().optional(),
  formality: z.enum(['formal', 'balanced', 'casual']).optional(),
  emoji: z.boolean().optional(),
  replyLength: z.enum(['short', 'medium', 'long']).optional(),
  addDoSay: z.array(ruleSchema).max(5).optional(),
  addDontSay: z.array(ruleSchema).max(5).optional(),
  addExamples: z.array(z.object({
    question: z.string().trim().min(2).max(500),
    answer: z.string().trim().min(2).max(2000),
  }).strict()).max(5).optional(),
}).strict()

const FORMALITY_LABEL = {
  formal: { fa: 'رسمی', en: 'formal' },
  balanced: { fa: 'متعادل', en: 'balanced' },
  casual: { fa: 'خودمانی', en: 'casual' },
} as const

const LENGTH_LABEL = {
  short: { fa: 'کوتاه', en: 'short' },
  medium: { fa: 'متوسط', en: 'medium' },
  long: { fa: 'مفصل', en: 'detailed' },
} as const

const TOGGLE_LABELS: Record<'requireCustomerInfo' | 'voiceInputEnabled' | 'imageInputEnabled' | 'restockAlertsEnabled' | 'orderUpdatesEnabled' | 'active', { fa: string; en: string }> = {
  active: { fa: 'ایجنت فعال', en: 'Agent active' },
  requireCustomerInfo: { fa: 'گرفتن نام و شماره در شروع گفتگو', en: 'Ask name and phone first' },
  voiceInputEnabled: { fa: 'فهمیدن پیام صوتی', en: 'Understand voice notes' },
  imageInputEnabled: { fa: 'فهمیدن عکس مشتری', en: 'Understand customer photos' },
  restockAlertsEnabled: { fa: '«موجود شد خبرم کن»', en: 'Back-in-stock alerts' },
  orderUpdatesEnabled: { fa: 'خبر دادن تغییر وضعیت سفارش', en: 'Order status updates' },
}

function textOrEmpty(language: Lang, value: string | null | undefined): string {
  return value && value.trim() ? value.trim() : t(language, '(خالی)', '(empty)')
}

export async function prepareAgentSettings(
  context: WorkspaceVigentoContext,
  rawArgs: string,
  language: Lang,
): Promise<PrepareOutcome> {
  const input = agentDraftSchema.parse(parseArgs(rawArgs))
  const resolved = await resolveAgent(context, input.agentId, false)
  if (!resolved.ok) return { result: resolved.result }
  const agent = await prisma.agent.findFirst({
    where: { id: resolved.agent.id, workspaceId: context.workspaceId },
    select: {
      id: true, name: true, active: true, welcomeMessage: true, fallbackMessage: true, handoffMessage: true,
      handoffKeywords: true, requireCustomerInfo: true, voiceInputEnabled: true, imageInputEnabled: true,
      restockAlertsEnabled: true, orderUpdatesEnabled: true, promptConfig: true,
    },
  })
  if (!agent) return { result: { error: 'AGENT_NOT_FOUND' } }

  const rows: UserActionRow[] = []
  const warnings: string[] = []
  const set: AgentSettingsSet = {}

  if (input.name !== undefined && input.name !== agent.name) {
    set.name = input.name
    rows.push({ label: t(language, 'نام ایجنت', 'Agent name'), before: agent.name, after: input.name })
  }
  for (const key of ['welcomeMessage', 'fallbackMessage', 'handoffMessage'] as const) {
    const next = input[key]
    if (next === undefined) continue
    const value = next.trim() ? next.trim() : null
    if ((agent[key] ?? null) === value) continue
    set[key] = value
    const label = key === 'welcomeMessage'
      ? t(language, 'پیام خوش‌آمد', 'Welcome message')
      : key === 'fallbackMessage'
        ? t(language, 'پیام وقتی جواب را نمی‌داند', 'When it doesn’t know')
        : t(language, 'پیام انتقال به اپراتور', 'Handoff message')
    rows.push({ label, before: textOrEmpty(language, agent[key]), after: textOrEmpty(language, value) })
  }
  for (const key of ['active', 'requireCustomerInfo', 'voiceInputEnabled', 'imageInputEnabled', 'restockAlertsEnabled', 'orderUpdatesEnabled'] as const) {
    const next = input[key]
    if (next === undefined || next === agent[key]) continue
    set[key] = next
    rows.push({ label: TOGGLE_LABELS[key][language], before: onOff(language, agent[key]), after: onOff(language, next) })
  }
  if (set.imageInputEnabled === true) {
    warnings.push(t(language, 'تحلیل هر عکس جداگانه از اعتبار هوش مصنوعی کم می‌شود.', 'Each analysed photo is billed from AI credit.'))
  }
  if (set.active === false) {
    warnings.push(t(language, 'با خاموش شدن ایجنت، به هیچ پیامی در هیچ کانالی جواب داده نمی‌شود.', 'With the agent off, no message on any channel gets a reply.'))
  }

  const currentKeywords = agent.handoffKeywords
  const currentKeys = new Set(currentKeywords.map(normalizeKeyword))
  const addHandoffKeywords = uniqueStrings(input.addHandoffKeywords ?? []).filter((k) => !currentKeys.has(normalizeKeyword(k)))
  const removeKeys = new Set((input.removeHandoffKeywords ?? []).map(normalizeKeyword))
  const removeHandoffKeywords = currentKeywords.filter((k) => removeKeys.has(normalizeKeyword(k)))
  if (addHandoffKeywords.length || removeHandoffKeywords.length) {
    const next = [...currentKeywords.filter((k) => !removeKeys.has(normalizeKeyword(k))), ...addHandoffKeywords]
    rows.push({
      label: t(language, 'کلمه‌های انتقال به اپراتور', 'Handoff keywords'),
      before: currentKeywords.length ? list(language, currentKeywords) : t(language, '(هیچ)', '(none)'),
      after: next.length ? list(language, next) : t(language, '(هیچ)', '(none)'),
    })
  }

  // Prompt-layer edits only for agents built on the layered prompt: writing a
  // promptConfig onto a free-form agent would replace its whole instruction.
  const wantsPrompt = input.formality !== undefined || input.emoji !== undefined || input.replyLength !== undefined
    || Boolean(input.addDoSay?.length || input.addDontSay?.length || input.addExamples?.length)
  let prompt: PromptPatch | null = null
  if (wantsPrompt) {
    const parsedConfig = agent.promptConfig ? promptConfigSchema.safeParse(agent.promptConfig) : null
    if (!parsedConfig?.success) {
      return { result: { error: 'PROMPT_LAYERS_NOT_AVAILABLE', hint: 'This agent uses a free-form instruction; tone, rules and examples must be edited on its settings page.' } }
    }
    const config = parsedConfig.data
    prompt = {}
    if (input.formality && input.formality !== config.conversation.formality) {
      prompt.formality = input.formality
      rows.push({ label: t(language, 'لحن', 'Tone'), before: FORMALITY_LABEL[config.conversation.formality][language], after: FORMALITY_LABEL[input.formality][language] })
    }
    if (input.emoji !== undefined && input.emoji !== config.format.emoji) {
      prompt.emoji = input.emoji
      rows.push({ label: t(language, 'ایموجی', 'Emoji'), before: onOff(language, config.format.emoji), after: onOff(language, input.emoji) })
    }
    if (input.replyLength && input.replyLength !== config.format.length) {
      prompt.length = input.replyLength
      rows.push({ label: t(language, 'طول جواب‌ها', 'Reply length'), before: LENGTH_LABEL[config.format.length][language], after: LENGTH_LABEL[input.replyLength][language] })
    }
    const doSay = uniqueStrings(input.addDoSay ?? []).filter((r) => !config.doSay.some((x) => normalizeKeyword(x) === normalizeKeyword(r)))
    const dontSay = uniqueStrings(input.addDontSay ?? []).filter((r) => !config.dontSay.some((x) => normalizeKeyword(x) === normalizeKeyword(r)))
    if (doSay.length) {
      prompt.addDoSay = doSay
      doSay.forEach((rule) => rows.push({ label: t(language, 'قانون تازه: انجام بده', 'New rule: do'), after: rule }))
    }
    if (dontSay.length) {
      prompt.addDontSay = dontSay
      dontSay.forEach((rule) => rows.push({ label: t(language, 'قانون تازه: نگو', 'New rule: don’t'), after: rule }))
    }
    const examples = (input.addExamples ?? []).filter((e) => !config.qaPairs.some((q) => normalizeKeyword(q.question) === normalizeKeyword(e.question)))
    if (examples.length) {
      if (config.qaPairs.length + examples.length > 20) return { result: { error: 'TOO_MANY_EXAMPLES', limit: 20, current: config.qaPairs.length } }
      prompt.addExamples = examples
      examples.forEach((e) => rows.push({ label: t(language, 'نمونه پرسش و پاسخ', 'Example Q&A'), after: `${e.question}\n→ ${e.answer}` }))
    }
    if (!Object.keys(prompt).length) prompt = null
  }

  if (!rows.length) return { result: { error: 'NO_CHANGE', hint: 'Everything asked for is already set this way.' } }

  const token = createToken(context, language, { kind: 'UPDATE_AGENT', agentId: agent.id, set, addHandoffKeywords, removeHandoffKeywords, prompt })
  return ready({
    token,
    kind: 'agent',
    title: t(language, `تغییر تنظیمات ایجنت «${agent.name}»`, `Update “${agent.name}” settings`),
    summary: t(language, 'این تغییرها با تأیید شما روی همین ایجنت ذخیره می‌شوند و از پیام بعدی مشتری اثر دارند.', 'Once you confirm, these changes are saved on this agent and apply from the next customer message.'),
    tone: set.active === false ? 'danger' : warnings.length ? 'warning' : 'default',
    rows,
    warnings,
  })
}

// ── execute (only from the confirm route) ──────────────────────────────────

export interface UserActionResult {
  message: string
  href?: string
}

/** One run per token. Redis down → the client's single-submit guard still holds. */
async function claimNonce(nonce: string): Promise<boolean> {
  try {
    const result = await getRedis().set(`vigento-user-action:${nonce}`, '1', 'EX', Math.ceil(TOKEN_TTL_MS / 1000) + 60, 'NX')
    return result === 'OK'
  } catch (error) {
    console.error('[vigento/actions] nonce claim failed, continuing:', error)
    return true
  }
}

async function releaseNonce(nonce: string): Promise<void> {
  await getRedis().del(`vigento-user-action:${nonce}`).catch(() => undefined)
}

export async function executeUserAction(
  context: WorkspaceVigentoContext,
  token: string,
): Promise<UserActionResult> {
  const payload = verifyUserActionToken(token, context)
  // An admin's support session looks but does not change the owner's setup.
  if (context.impersonated) throw new Error('SUPPORT_SESSION_READ_ONLY')
  if (!(await claimNonce(payload.nonce))) throw new Error('ACTION_ALREADY_DONE')
  try {
    return await runAction(context, payload)
  } catch (error) {
    // Nothing was written, so the same card may be confirmed again.
    await releaseNonce(payload.nonce)
    throw error
  }
}

async function runAction(context: WorkspaceVigentoContext, payload: ActionPayload): Promise<UserActionResult> {
  const language = payload.language
  if (payload.kind === 'CREATE_IG_SCENARIO') {
    if (!(await checkWorkspaceActive(context.workspaceId)).allowed) throw new Error('PLAN_BLOCKED')
    const agent = await prisma.agent.findFirst({
      where: { id: payload.agentId, workspaceId: context.workspaceId },
      select: { id: true, channels: { where: { type: 'INSTAGRAM', accountKey: 'primary' }, select: { id: true }, take: 1 } },
    })
    if (!agent) throw new Error('AGENT_NOT_FOUND')
    const channelId = agent.channels[0]?.id
    if (!channelId) throw new Error('IG_NOT_CONNECTED')
    const scenario = instagramAutomationCreateSchema.parse(payload.scenario)
    const created = await prisma.instagramAutomation.create({
      data: {
        agentId: agent.id,
        channelId,
        type: scenario.type,
        name: scenario.name,
        active: scenario.active,
        priority: scenario.priority,
        trigger: scenario.trigger as Prisma.InputJsonValue,
        action: scenario.action as Prisma.InputJsonValue,
      },
      select: { id: true, name: true, active: true },
    })
    const href = `/agents/${agent.id}/instagram/${created.id}/edit`
    return {
      href,
      message: t(language,
        `سناریوی «${created.name}» ساخته شد و ${created.active ? 'از همین الان فعاله' : 'فعلاً خاموشه'}. [باز کردن سناریو](${href})`,
        `Scenario “${created.name}” was created and is ${created.active ? 'live now' : 'off for now'}. [Open scenario](${href})`),
    }
  }

  if (payload.kind === 'SET_SCENARIO_ACTIVE') {
    const row = await prisma.instagramAutomation.findFirst({
      where: { id: payload.automationId, agentId: payload.agentId, agent: { workspaceId: context.workspaceId } },
      select: { id: true, name: true },
    })
    if (!row) throw new Error('NOT_FOUND')
    await prisma.instagramAutomation.update({ where: { id: row.id }, data: { active: payload.active } })
    const href = `/agents/${payload.agentId}/instagram/${row.id}/edit`
    return {
      href,
      message: t(language,
        `سناریوی «${row.name}» ${payload.active ? 'روشن' : 'خاموش'} شد. [باز کردن سناریو](${href})`,
        `Scenario “${row.name}” is now ${payload.active ? 'on' : 'off'}. [Open scenario](${href})`),
    }
  }

  // UPDATE_AGENT — same side effects as PATCH /api/agents/[agentId].
  const agent = await prisma.agent.findFirst({
    where: { id: payload.agentId, workspaceId: context.workspaceId },
    select: { id: true, name: true, handoffKeywords: true, promptConfig: true },
  })
  if (!agent) throw new Error('AGENT_NOT_FOUND')
  const data: Record<string, unknown> = { ...payload.set }
  if (payload.addHandoffKeywords.length || payload.removeHandoffKeywords.length) {
    const remove = new Set(payload.removeHandoffKeywords.map(normalizeKeyword))
    const kept = agent.handoffKeywords.filter((k) => !remove.has(normalizeKeyword(k)))
    const keptKeys = new Set(kept.map(normalizeKeyword))
    data.handoffKeywords = [...kept, ...payload.addHandoffKeywords.filter((k) => !keptKeys.has(normalizeKeyword(k)))]
  }
  if (payload.prompt) {
    const current = promptConfigSchema.safeParse(agent.promptConfig)
    if (!agent.promptConfig || !current.success) throw new Error('PROMPT_LAYERS_NOT_AVAILABLE')
    const config = current.data
    const patch = payload.prompt
    data.promptConfig = promptConfigSchema.parse({
      ...config,
      doSay: [...config.doSay, ...(patch.addDoSay ?? [])],
      dontSay: [...config.dontSay, ...(patch.addDontSay ?? [])],
      qaPairs: [...config.qaPairs, ...(patch.addExamples ?? []).map((e) => ({ ...e, enabled: true }))],
      format: { ...config.format, ...(patch.emoji !== undefined ? { emoji: patch.emoji } : {}), ...(patch.length ? { length: patch.length } : {}) },
      conversation: { ...config.conversation, ...(patch.formality ? { formality: patch.formality } : {}) },
    })
  }
  // Validate with the dashboard's own contract, then keep only the keys being
  // changed: the schema fills defaults (e.g. systemPrompt) even in .partial(),
  // and those must never overwrite the agent.
  const validated = agentUpdateSchema.parse(data) as Record<string, unknown>
  const changes = Object.fromEntries(Object.keys(data).map((key) => [key, validated[key]]))
  const updated = await prisma.agent.update({
    where: { id: agent.id },
    data: {
      ...(changes as Prisma.AgentUpdateInput),
      ...(changes.promptConfig ? { promptConfig: changes.promptConfig as Prisma.InputJsonValue } : {}),
      temperature: AGENT_RESPONSE_TEMPERATURE,
      maxTokens: AGENT_MAX_RESPONSE_TOKENS,
    },
    select: { id: true, name: true },
  })
  await invalidateWidgetConfig(updated.id).catch(() => undefined)
  const href = `/agents/${updated.id}/settings`
  return {
    href,
    message: t(language,
      `تنظیمات ایجنت «${updated.name}» ذخیره شد و از پیام بعدی مشتری اعمال می‌شه. [دیدن تنظیمات](${href})`,
      `“${updated.name}” settings were saved and apply from the next customer message. [View settings](${href})`),
  }
}
