/** How an agent takes payment for a confirmed chat order, in the owner's words. */
export function paymentMethodLabel(
  agent: { orderCaptureEnabled: boolean; cardPayEnabled: boolean; payLinkEnabled: boolean },
  fa: boolean,
): string {
  if (!agent.orderCaptureEnabled) return fa ? 'سفارش در چت خاموش' : 'No orders in chat'
  if (agent.cardPayEnabled && agent.payLinkEnabled) return fa ? 'هر دو؛ مشتری انتخاب می‌کند' : 'Both; the customer chooses'
  if (agent.cardPayEnabled) return fa ? 'درگاه پرداخت ویجنت' : 'Vigent payment gateway'
  if (agent.payLinkEnabled) return fa ? 'پرداخت روی سایت' : 'Payment on the site'
  return fa ? 'هماهنگی توسط شما' : 'Arranged by you'
}
