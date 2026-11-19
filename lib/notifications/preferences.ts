import type { NotificationType, Prisma } from '@prisma/client'

export const notificationPreferenceSelect = {
  handoffNotifications: true,
  operatorMessageNotifications: true,
  orderNotifications: true,
  paymentNotifications: true,
  bookingNotifications: true,
  lowStockNotifications: true,
  billingNotifications: true,
  connectionNotifications: true,
} as const satisfies Prisma.WorkspaceSelect

export type NotificationPreference = keyof typeof notificationPreferenceSelect
export type NotificationPreferences = Record<NotificationPreference, boolean>

export const notificationPreferences = Object.keys(notificationPreferenceSelect) as NotificationPreference[]

// Some senders use the same bell icon and urgency for different preferences.
export const notificationPreferenceByType: Partial<Record<NotificationType, NotificationPreference>> = {
  HANDOFF: 'handoffNotifications',
  NEW_MESSAGE: 'operatorMessageNotifications',
  APPOINTMENT: 'bookingNotifications',
  CHANNEL_DOWN: 'connectionNotifications',
}
