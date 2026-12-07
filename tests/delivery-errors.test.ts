import { describe, expect, it } from 'vitest'
import {
  classifyProviderFailure,
  deliveryReasonDetail,
  deliveryReasonLabel,
  isInstagramCommentThread,
  isInstagram24hWindowError,
  isInstagramActionBlockedError,
  isInstagramCommentGoneError,
  isTemporaryDeliveryError,
  isTransientProviderError,
} from '@/lib/channels/delivery-errors'

describe('classifyProviderFailure', () => {
  it('reads a deleted Instagram comment as comment_unavailable', () => {
    const error = new Error(
      'INSTAGRAM comment reply failed (400): {"error":{"message":"Unsupported post request. Object with ID \'18469174690118109\' does not exist, cannot be loaded due to missing permissions, or does not support this operation","type":"IGApiException","code":100,"error_subcode":33}}',
    )
    expect(classifyProviderFailure(error)).toBe('comment_unavailable')
  })

  it('separates Instagram DM failures by cause', () => {
    const window = new Error('x')
    window.name = 'Instagram24hWindowError'
    expect(classifyProviderFailure(window)).toBe('reply_window_closed')
    expect(classifyProviderFailure(new Error('INSTAGRAM invalid credentials'))).toBe('token_invalid')
    expect(classifyProviderFailure(new Error('INSTAGRAM sendText failed (400): {"error":{"code":190,"type":"OAuthException"}}'))).toBe('token_invalid')
    expect(classifyProviderFailure(new Error('INSTAGRAM sendText failed (400): {"error":{"code":10,"type":"OAuthException"}}'))).toBe('permission_missing')
    expect(classifyProviderFailure(new Error('INSTAGRAM sendText failed (400): {"error":{"code":613,"type":"OAuthException"}}'))).toBe('rate_limited')
    expect(classifyProviderFailure(new Error('INSTAGRAM sendText failed (400): {"error":{"message":"No matching user found","code":100,"error_subcode":2534014}}'))).toBe('recipient_unreachable')
  })

  it('reads Telegram-style Bot API failures', () => {
    expect(classifyProviderFailure(new Error('TELEGRAM sendMessage failed (403): {"ok":false,"description":"Forbidden: bot was blocked by the user"}'))).toBe('recipient_unreachable')
    expect(classifyProviderFailure(new Error('BALE sendMessage failed (401): {"ok":false,"description":"Unauthorized"}'))).toBe('token_invalid')
    expect(classifyProviderFailure(new Error('TELEGRAM sendMessage failed (429): {"ok":false,"description":"Too Many Requests: retry after 5"}'))).toBe('rate_limited')
    expect(classifyProviderFailure(new Error('TELEGRAM sendMessage failed (400): {"ok":false,"description":"Bad Request: message is too long"}'))).toBe('message_rejected')
  })

  it('reads network failures and falls back to provider_error', () => {
    expect(classifyProviderFailure(new TypeError('fetch failed'))).toBe('network_error')
    expect(classifyProviderFailure(new Error('RUBIKA sendMessage failed (500)'))).toBe('provider_error')
  })
})

describe('delivery reason copy', () => {
  it('has a label and a detail for every reason the panel can show', () => {
    for (const reason of ['comment_unavailable', 'reply_window_closed', 'recipient_unreachable', 'token_invalid', 'permission_missing', 'rate_limited', 'network_error', 'message_rejected', 'products_need_dm', 'missing_thread', 'channel_inactive', 'credentials_missing', 'channel_retired']) {
      expect(deliveryReasonLabel(reason, true)).toBeTruthy()
      expect(deliveryReasonDetail(reason, false)).toBeTruthy()
    }
    expect(deliveryReasonLabel('provider_error', true)).toBeNull()
  })

  it('detects comment threads', () => {
    expect(isInstagramCommentThread('comment:18469174690118109')).toBe(true)
    expect(isInstagramCommentThread('1784')).toBe(false)
    expect(isInstagramCommentThread(null)).toBe(false)
  })
})

describe('isInstagram24hWindowError', () => {
  it('matches the typed error, the raw subcode and the API message', () => {
    const typed = new Error('INSTAGRAM_24H_WINDOW_CLOSED: {"error":{"code":10,"error_subcode":2534022}}')
    typed.name = 'Instagram24hWindowError'
    expect(isInstagram24hWindowError(typed)).toBe(true)
    expect(isInstagram24hWindowError(new Error('{"error":{"message":"This message is sent outside of allowed window.","code":10,"error_subcode":2534022,"type":"IGApiException"}}'))).toBe(true)
    expect(isInstagram24hWindowError(new Error('This message is sent outside of allowed window.'))).toBe(true)
    expect(isInstagram24hWindowError(new Error('no open thread'))).toBe(false)
    expect(isInstagram24hWindowError(null)).toBe(false)
    expect(isInstagram24hWindowError(undefined)).toBe(false)
  })
})

describe('isTransientProviderError', () => {
  it('matches Meta is_transient bodies and adapter 5xx failures', () => {
    expect(isTransientProviderError(new Error('INSTAGRAM message reaction failed (500): {"error":{"message":"Service temporarily unavailable","type":"IGApiException","is_transient":true,"code":2}}'))).toBe(true)
    expect(isTransientProviderError(new Error('INSTAGRAM message reaction failed (503): <html>'))).toBe(true)
  })

  it('does not match permanent failures', () => {
    expect(isTransientProviderError(new Error('INSTAGRAM message reaction failed (400): {"error":{"code":100,"is_transient":false}}'))).toBe(false)
    expect(isTransientProviderError(new Error('INSTAGRAM invalid credentials'))).toBe(false)
  })
})

describe('isInstagramCommentGoneError', () => {
  it('matches a reply to a deleted or hidden comment', () => {
    expect(isInstagramCommentGoneError(new Error('INSTAGRAM comment reply failed (400): {"error":{"message":"Unsupported post request. Object with ID \'18648841687009143\' does not exist, cannot be loaded due to missing permissions, or does not support this operation.","type":"IGApiException","code":100,"error_subcode":33}}'))).toBe(true)
  })

  it('does not treat a bare invalid-parameter 100 or a DM failure as a gone comment', () => {
    expect(isInstagramCommentGoneError(new Error('INSTAGRAM comment reply failed (400): {"error":{"message":"Invalid parameter","code":100}}'))).toBe(false)
    expect(isInstagramCommentGoneError(new Error('INSTAGRAM sendText failed (400): {"error":{"message":"Object does not exist","code":100}}'))).toBe(false)
  })
})

// Production body (Dec 2026): Meta's anti-spam action block on a comment→DM send.
const ACTION_BLOCKED = new Error(
  'INSTAGRAM sendText failed (400): {"error":{"message":"We limit how often you can post, comment or do other things in a given amount of time in order to help protect the community from spam. You can try again later. Learn More","type":"OAuthException","code":368,"error_data":{"sentry_block_data":"Aeu38E9yOqIyo4HjKgNrERR92A7BxIahqpU48VVy4Fr4aLhe2i99SXz13ECJzNj8VaVntGc2koyLde51wEAxGBW050nF38UhkblFNHKwGmKkGPvBpo4_80mNAudliJDKP95XqFKb2RjF90vxV1SUVfrYvADTwZXD_UpGGT04dQOst6u3byYNxkJFZf_M5-xIYXfYtWD2Za-X33vzlv2ZAn3Epv3KE0Jl-Rwx5i-6wIiLOsaWXVwycRe_92FaG9lnHNVOZXtKr8wcX4LtFC69_GcfsyOMq-BEXi7a3EI3FsU3ORnq7kbEqgKpEytUVf-jFuOGEuZuVkIhyvhGHDOgSjrboGeR_NAAydWr3FxvTEC2j2eVW9rL-eObhtJTXrd0qMkhZNC1bNH_Th8VUiTCzoxD1N1dd5V8k0U8htzVx0_sAq-9_uNSocbqypNU46gu0vhGnC-6L1DuhoI9vags-VcKLg","help_center_id":0,"is_silent":false},"error_subcode":1390008,"error_user_msg":"","fbtrace_id":"A48PXzWuuTZ-iBdpjh11X27"}}.',
)

describe('isInstagramActionBlockedError', () => {
  it('matches the anti-spam block in both adapter shapes', () => {
    expect(isInstagramActionBlockedError(ACTION_BLOCKED)).toBe(true)
    expect(isInstagramActionBlockedError(new Error('INSTAGRAM sendButtonMessage failed (400, code=368): We limit how often you can post'))).toBe(true)
    expect(classifyProviderFailure(ACTION_BLOCKED)).toBe('rate_limited')
  })

  it('is not read as a closed window or a gone comment', () => {
    expect(isInstagram24hWindowError(ACTION_BLOCKED)).toBe(false)
    expect(isInstagramCommentGoneError(ACTION_BLOCKED)).toBe(false)
  })

  it('does not match other codes that merely contain 368', () => {
    expect(isInstagramActionBlockedError(new Error('INSTAGRAM sendText failed (400): {"error":{"code":3680}}'))).toBe(false)
    expect(isInstagramActionBlockedError(new Error('INSTAGRAM sendText failed (400): {"error":{"code":100,"error_subcode":2534014}}'))).toBe(false)
  })
})

describe('isTemporaryDeliveryError', () => {
  it('treats dropped connections, throttling and transient errors as temporary', () => {
    const reset = new TypeError('fetch failed', { cause: new Error('read ECONNRESET') })
    expect(isTemporaryDeliveryError(reset)).toBe(true)
    expect(isTemporaryDeliveryError(ACTION_BLOCKED)).toBe(true)
    expect(isTemporaryDeliveryError(new Error('INSTAGRAM sendText failed (503): upstream'))).toBe(true)
  })

  it('keeps real failures as errors', () => {
    expect(isTemporaryDeliveryError(new Error('INSTAGRAM sendText failed (400): {"error":{"code":10,"type":"OAuthException"}}'))).toBe(false)
    expect(isTemporaryDeliveryError(new Error('INSTAGRAM invalid credentials'))).toBe(false)
    expect(isTemporaryDeliveryError(new TypeError("Cannot read properties of undefined (reading 'id')"))).toBe(false)
  })
})
