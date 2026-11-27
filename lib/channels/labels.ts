import type { ChannelType } from '@prisma/client'

export const CHANNEL_LABELS: Record<ChannelType, string> = {
  WEB_WIDGET: 'Widget',
  TELEGRAM: 'Telegram',
  BALE: 'Bale',
  RUBIKA: 'Rubika',
  WHATSAPP: 'WhatsApp',
  INSTAGRAM: 'Instagram',
  API: 'API',
  CHAT_LINK: 'Link',
}

export const CHANNEL_LABELS_FA: Record<ChannelType, string> = {
  WEB_WIDGET: 'ویجت سایت',
  TELEGRAM: 'تلگرام',
  BALE: 'بله',
  RUBIKA: 'روبیکا',
  WHATSAPP: 'واتساپ',
  INSTAGRAM: 'اینستاگرام',
  API: 'اتصال مستقیم',
  CHAT_LINK: 'چت لینک',
}

/** Channel name in the panel's language; unknown values fall back to the raw key. */
export function channelLabel(type: string, locale: string): string {
  const labels: Record<string, string> = locale === 'en' ? CHANNEL_LABELS : CHANNEL_LABELS_FA
  return labels[type] ?? type
}
