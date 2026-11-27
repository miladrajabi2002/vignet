/**
 * Deliver a payment-gateway card on a messenger. The business picks how
 * (gateway settings → «پرداخت در دایرکت»):
 *   link → a short invoice with a «تکمیل سفارش» button to the hosted page;
 *   card → the adapter's own card (copy buttons on Telegram), otherwise the
 *          card number and the amount as separate, copyable messages.
 */
import type { MessengerAdapter } from '@/lib/channels/types'
import { cardPayLinkFallback, cardPaySplitMessages, type CardPayView } from '@/lib/payments/card/pay-card'

export async function sendCardPay(adapter: Pick<MessengerAdapter, 'sendText' | 'sendCardPayCard' | 'sendCardPayLink'>, chatId: string, card: CardPayView): Promise<void> {
  if (card.delivery === 'link') {
    if (adapter.sendCardPayLink) {
      try {
        await adapter.sendCardPayLink(chatId, card)
        return
      } catch (error) {
        console.error('[card-pay] channel link failed, sending text:', error)
      }
    }
    await adapter.sendText(chatId, cardPayLinkFallback(card))
    return
  }
  if (adapter.sendCardPayCard) {
    try {
      await adapter.sendCardPayCard(chatId, card)
      return
    } catch (error) {
      console.error('[card-pay] channel card failed, sending text:', error)
    }
  }
  for (const text of cardPaySplitMessages(card)) await adapter.sendText(chatId, text)
}
