// Opening hours of a chat link, on Tehran wall-clock time.

function minutes(value: string): number {
  const [h, m] = value.split(':').map(Number)
  return h * 60 + m
}

/** Tehran wall-clock minutes of the day. */
export function tehranMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tehran' }).formatToParts(now)
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? 0) % 24
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? 0)
  return hour * 60 + minute
}

/** Open right now? null when no hours are set. Handles past-midnight closing. */
export function openState(settings: { openAt?: string | null; closeAt?: string | null }, now: Date): { open: boolean; until: string } | null {
  if (!settings.openAt || !settings.closeAt) return null
  const current = tehranMinutes(now)
  const start = minutes(settings.openAt)
  const end = minutes(settings.closeAt)
  const open = start === end ? true : start < end ? current >= start && current < end : current >= start || current < end
  return { open, until: open ? settings.closeAt : settings.openAt }
}
