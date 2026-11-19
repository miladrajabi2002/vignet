import type { NotificationType } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { dispatchNotification } from '@/lib/queue/jobs'
import { webPushConfigured } from '@/lib/notifications/web-push'
import { captureError } from '@/lib/errors/capture'
import { notificationPreferenceByType, notificationPreferenceSelect, type NotificationPreference } from '@/lib/notifications/preferences'

export interface NotifyParams {
  workspaceId: string
  type: NotificationType
  /** Overrides the preference when this event shares another topic's bell icon. */
  preference?: NotificationPreference
  title: string
  body?: string
  /** In-app deep link, e.g. /conversations/<id>. */
  link?: string
  /** Also send an ops email to ALERT_EMAIL (platform monitoring). */
  opsEmail?: boolean
}

/**
 * Create an in-app notification (the dashboard bell), push it to the owner's
 * devices that turned on notifications (the installed panel, see
 * lib/notifications/web-push) and optionally fan out to an ops email. Never throws — a failed notification must not break the action
 * that triggered it.
 *
 * Email is reserved for ALERT_EMAIL ops alerts.
 */
export async function notifyWorkspace(params: NotifyParams): Promise<void> {
  const preference = params.preference ?? notificationPreferenceByType[params.type]
  let enabled = true
  if (preference) {
    try {
      const workspace = await prisma.workspace.findUnique({
        where: { id: params.workspaceId },
        select: notificationPreferenceSelect,
      })
      enabled = workspace?.[preference] === true
    } catch (e) {
      enabled = false
      captureError('notify:preference', e, { workspaceId: params.workspaceId })
    }
  }

  if (enabled) await deliverWorkspaceNotification(params, preference)

  if (params.opsEmail) {
    const text = params.body ? `${params.title}\n${params.body}` : params.title
    try {
      await dispatchNotification({ kind: 'ops', subject: params.title, body: text })
    } catch (e) {
      captureError('notify:ops', e, { workspaceId: params.workspaceId })
    }
  }
}

async function deliverWorkspaceNotification(params: NotifyParams, preference?: NotificationPreference) {
  try {
    await prisma.notification.create({
      data: {
        workspaceId: params.workspaceId,
        type: params.type,
        title: params.title,
        body: params.body ?? null,
        link: params.link ?? null,
      },
    })
  } catch (e) {
    captureError('notify:create', e, { workspaceId: params.workspaceId })
  }

  // The installed panel's lock-screen alert (sent by the worker).
  if (webPushConfigured()) {
    try {
      await dispatchNotification({
        kind: 'push',
        workspaceId: params.workspaceId,
        type: params.type,
        ...(preference ? { preference } : {}),
        title: params.title,
        body: params.body ?? null,
        link: params.link ?? null,
      })
    } catch (e) {
      captureError('notify:push', e, { workspaceId: params.workspaceId })
    }
  }
}
