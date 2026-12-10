/**
 * HANDOFF ALERT
 * =============
 *
 * When an agent escalates a conversation to a human, this module:
 *   1. Creates a HandoffAlert row (snapshot of customer identity + summary).
 *   2. Fires the workspace notification (panel bell + Web Push to the
 *      installed panel, see lib/notifications/create).
 *   3. Detects which messenger channels the agent is connected to
 *      (Telegram/Bale/Rubika/Instagram) so the panel can offer "go to that
 *      channel" links.
 *
 * Staff reply inside the dashboard conversations panel
 * (/api/conversations/[id]/reply).
 */

import type { ChannelType } from '@prisma/client'
import { channelLabel } from '@/lib/channels/labels'
import { cleanContactName, contactDisplayName } from '@/lib/crm/display'
import { prisma } from '@/lib/prisma'
import { notifyWorkspace } from '@/lib/notifications/create'
import { captureError } from '@/lib/errors/capture'
import { ensureConversationSummary } from '@/lib/conversations/summary'
import { recordConversationActivity } from '@/lib/conversations/activity'

export interface HandoffContext {
  workspaceId: string
  conversationId: string
  agentId: string
  agentName: string
  channel: ChannelType
  contactId: string | null
  contactName: string | null
  contactPhone: string | null
  reason: string
  summary?: string | null
  /** 'order' = an in-chat pre-order the customer confirmed. */
  kind?: 'handoff' | 'order'
  /**
   * false when staff hand the chat over themselves: they already know,
   * so no bell notification and no push. Default true.
   */
  notify?: boolean
}

/**
 * Connected messenger channels for the agent — used by the UI to show
 * "go to Telegram/Bale/Rubika" buttons when handoff happens.
 */
export async function getConnectedMessengerChannels(agentId: string): Promise<ChannelType[]> {
  const channels = await prisma.agentChannel.findMany({
    where: { agentId, active: true },
    select: { type: true },
  })
  const messengerTypes: ChannelType[] = ['TELEGRAM', 'BALE', 'RUBIKA', 'INSTAGRAM']
  return channels
    .map((c) => c.type)
    .filter((t): t is ChannelType => (messengerTypes as string[]).includes(t))
}

/**
 * Create a HandoffAlert row and fire the workspace notification (bell +
 * push). Returns the alert id.
 */
export async function createHandoffAlert(ctx: HandoffContext): Promise<string | null> {
  try {
    // A test chat from the dashboard shows the handoff inline; it never
    // queues an alert or a notification for real staff.
    const playground = await prisma.conversation.count({
      where: { id: ctx.conversationId, isPlayground: true },
    })
    if (playground > 0) return null

    // Snapshot the conversation summary if not provided.
    let summary = ctx.summary ?? null
    if (!summary) {
      // Persist a deterministic summary on the synchronous path.
      // Provider-backed enhancement happens after the alert exists.
      summary = (
        await ensureConversationSummary(ctx.conversationId, {
          preferAi: false,
          replaceExisting: true,
        })
      ).summary
    }

    const alert = await prisma.$transaction(async (tx) => {
      const created = await tx.handoffAlert.create({
        data: {
          workspaceId: ctx.workspaceId,
          conversationId: ctx.conversationId,
          agentId: ctx.agentId,
          contactName: ctx.contactName,
          contactPhone: ctx.contactPhone,
          channel: ctx.channel,
          reason: ctx.reason,
          summary,
          state: 'open',
        },
        select: { id: true },
      })
      await recordConversationActivity(tx, ctx.conversationId, {
        kind: 'handoff_ready',
        summaryReady: Boolean(summary),
        source: 'agent',
      })
      return created
    })

    // Improve the fallback with the platform's economical model out
    // of band. No prompt/customer text is added to admin telemetry.
    void ensureConversationSummary(ctx.conversationId, {
      preferAi: true,
      replaceExisting: true,
    })
      .then((result) => {
        if (result.source !== 'ai' || !result.summary) return
        return prisma.handoffAlert.update({
          where: { id: alert.id },
          data: { summary: result.summary },
        })
      })
      .catch(() => {})

    if (ctx.notify === false) return alert.id

    const contactName = cleanContactName(ctx.contactName)
    const customer = contactDisplayName({
      name: contactName,
      channel: ctx.channel,
      channelId: ctx.channel,
      anonymousLabel: 'مشتری',
      locale: 'fa',
    })
    // External fan-out must not delay the customer's chat response.
    // The database alert, activity, and fallback summary are durable.
    void notifyWorkspace({
      workspaceId: ctx.workspaceId,
      type: 'HANDOFF',
      ...(ctx.kind === 'order' ? { preference: 'orderNotifications' } : {}),
      title: ctx.kind === 'order' ? '🛒 پیش‌سفارش جدید از چت' : customer,
      body: ctx.kind === 'order'
        ? `مشتری سفارش را در چت تأیید کرد؛ پرداخت و ارسال را هماهنگ کنید.${ctx.contactName ? ` مشتری: ${ctx.contactName}` : ''}`
        : contactName
          ? `منتظر پاسخ شما در ${channelLabel(ctx.channel, 'fa')}`
          : 'منتظر پاسخ شما',
      link: `/conversations/${ctx.conversationId}`,
    }).catch(() => {})

    return alert.id
  } catch (e) {
    captureError('handoff-alert:create', e, {
      workspaceId: ctx.workspaceId,
      metadata: { conversationId: ctx.conversationId },
    })
    return null
  }
}
