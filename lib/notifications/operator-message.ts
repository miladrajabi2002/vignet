import { channelLabel } from '@/lib/channels/labels'
import { channelHandleFor, cleanContactName, contactDisplayName } from '@/lib/crm/display'
import { captureError } from '@/lib/errors/capture'
import { notifyWorkspace } from '@/lib/notifications/create'
import { prisma } from '@/lib/prisma'

/** Notify the workspace after a new customer message in an operator-owned chat is saved. */
export async function notifyOperatorMessage(workspaceId: string, conversationId: string): Promise<void> {
  try {
    const conversation = await prisma.conversation.findUnique({
      where: {
        id: conversationId,
        workspaceId,
        workspace: { operatorMessageNotifications: true },
        OR: [{ handedOff: true }, { status: 'HANDED_OFF' }],
      },
      select: {
        channel: true,
        workspace: { select: { language: true } },
        contact: {
          select: {
            name: true,
            deletedAt: true,
            telegramUsername: true,
            baleUsername: true,
            rubikaUsername: true,
            whatsappName: true,
            instagramUsername: true,
          },
        },
      },
    })
    if (!conversation) return

    const { channel, workspace } = conversation
    const english = workspace.language === 'en'
    const label = channelLabel(channel, workspace.language)
    const contact = conversation.contact?.deletedAt ? null : conversation.contact
    const handle = cleanContactName(channelHandleFor({ channel, ...contact }))
    const name = cleanContactName(contact?.name) ?? (handle && channel !== 'WHATSAPP' ? `@${handle.replace(/^@+/, '')}` : handle)
    const anonymous = english ? 'New message' : contactDisplayName({
      channel,
      channelId: channel,
      anonymousLabel: 'مشتری',
      locale: 'fa',
    })
    const title = (name ?? anonymous).replace(/\s+/g, ' ')
    const body = english
      ? (name ? `New message via ${label}` : label)
      : (name ? `پیام جدید در ${label}` : 'پیام جدید')

    await notifyWorkspace({
      workspaceId,
      type: 'NEW_MESSAGE',
      title,
      body,
      link: `/conversations/${conversationId}`,
    })
  } catch (error) {
    captureError('notify:operator-message', error, { workspaceId, metadata: { conversationId } })
  }
}
