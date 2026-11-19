import { captureError } from '@/lib/errors/capture'
import { notifyWorkspace } from '@/lib/notifications/create'
import { prisma } from '@/lib/prisma'

/** Notify the workspace after a new customer message in an operator-owned chat is saved. */
export async function notifyOperatorMessage(workspaceId: string, conversationId: string): Promise<void> {
  try {
    const workspace = await prisma.workspace.findUnique({
      where: { id: workspaceId },
      select: { operatorMessageNotifications: true, language: true },
    })
    if (!workspace?.operatorMessageNotifications) return

    await notifyWorkspace({
      workspaceId,
      type: 'NEW_MESSAGE',
      title: workspace.language === 'en' ? 'New message in a handed-off chat' : 'پیام جدید در گفتگوی سپرده‌شده به اپراتور',
      link: `/conversations/${conversationId}`,
    })
  } catch (error) {
    captureError('notify:operator-message', error, { workspaceId, metadata: { conversationId } })
  }
}
