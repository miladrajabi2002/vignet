import { readUnifiedInstagramAccountId } from '@/lib/instagram/unified-account'
import type { ChannelType, Prisma } from '@prisma/client'
import type { MessengerAdapter } from '@/lib/channels/types'
import {
  telegramAdapter,
  setTelegramWebhook,
  getTelegramBotInfo,
} from '@/lib/channels/telegram'
import { baleAdapter, setBaleWebhook, getBaleBotInfo } from '@/lib/channels/bale'
import {
  rubikaAdapter,
  setRubikaWebhook,
  getRubikaBotInfo,
} from '@/lib/channels/rubika'
import {
  instagramAdapter,
  setInstagramWebhook,
  getInstagramInfo,
} from '@/lib/channels/instagram'

/** Channel types that are bot-token messenger channels (vs. web widget/api). */
export const MESSENGER_TYPES = [
  'TELEGRAM',
  'BALE',
  'RUBIKA',
  'INSTAGRAM',
] as const
export type MessengerType = (typeof MESSENGER_TYPES)[number]

export function isMessengerType(type: ChannelType): type is MessengerType {
  return (MESSENGER_TYPES as readonly string[]).includes(type)
}

/** Build the adapter for a messenger channel from its decrypted bot token. */
export function getAdapter(
  type: MessengerType,
  token: string,
  config?: Prisma.JsonValue,
): MessengerAdapter {
  switch (type) {
    case 'TELEGRAM':
      return telegramAdapter(token)
    case 'BALE':
      return baleAdapter(token)
    case 'RUBIKA':
      return rubikaAdapter(token)
    case 'INSTAGRAM':
      return instagramAdapter(token, readUnifiedInstagramAccountId(config ?? null))
  }
}

/** Register the platform webhook pointing at our public route. */
export function setWebhook(
  type: MessengerType,
  token: string,
  url: string,
): Promise<boolean> {
  switch (type) {
    case 'TELEGRAM':
      return setTelegramWebhook(token, url)
    case 'BALE':
      return setBaleWebhook(token, url)
    case 'RUBIKA':
      return setRubikaWebhook(token, url)
    case 'INSTAGRAM':
      return setInstagramWebhook()
  }
}

/** Verify a bot token, returning its username when valid. */
export function getBotInfo(
  type: MessengerType,
  token: string,
): Promise<{ username: string } | null> {
  switch (type) {
    case 'TELEGRAM':
      return getTelegramBotInfo(token)
    case 'BALE':
      return getBaleBotInfo(token)
    case 'RUBIKA':
      return getRubikaBotInfo(token)
    case 'INSTAGRAM':
      return getInstagramInfo(token)
  }
}
