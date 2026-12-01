/**
 * Window events between the dashboard header and pages that hide it.
 *
 * On a phone the conversation page covers the panel header with its own bar,
 * but the header stays mounted (the bell keeps polling and raising toasts).
 * The bar's ⋯ menu reaches the header's controls through these events.
 */

/** Open the notification panel (handled by NotificationBell). */
export const OPEN_NOTIFICATIONS_EVENT = 'vg:open-notifications'
/** Open the support sheet (handled by SupportButton). */
export const OPEN_SUPPORT_EVENT = 'vg:open-support'
/** NotificationBell's unread count changed; `detail` is the count. */
export const NOTIFICATIONS_UNREAD_EVENT = 'vg:notifications-unread'
/** The bell also mirrors the count here, for a component that mounts later. */
export const NOTIFICATIONS_UNREAD_ATTR = 'data-notif-unread'

export function readUnreadNotifications(): number {
	if (typeof document === 'undefined') return 0
	const value = Number(document.documentElement.getAttribute(NOTIFICATIONS_UNREAD_ATTR) ?? 0)
	return Number.isFinite(value) ? value : 0
}
