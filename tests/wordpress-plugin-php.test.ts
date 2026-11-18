import { execFileSync, spawnSync } from 'node:child_process'
import { describe, expect, it } from 'vitest'
import { verifyWooWebhookSignature } from '@/lib/integrations/woocommerce'

/**
 * P-2: the WordPress plugin's own PHP, run against WordPress stubs. Skipped
 * where no PHP CLI is installed.
 */
const php = spawnSync('php', ['--version']).status === 0

describe.skipIf(!php)('WordPress plugin PHP', () => {
  it('signs every push so the Vigent server accepts it, and only it', () => {
    const out = JSON.parse(execFileSync('php', ['wordpress-plugin/tests/signing-harness.php'], { encoding: 'utf8' })) as {
      secret: string
      storedEncrypted: boolean
      roundTrip: boolean
      success: boolean
      requests: { url: string; headers: Record<string, string>; body: string }[]
      widget: { success: boolean; tag: string; tagOff: string }
    }
    expect(out.storedEncrypted).toBe(true)
    expect(out.roundTrip).toBe(true)
    expect(out.success).toBe(true)
    const [request] = out.requests
    const signature = request.headers['X-WC-Webhook-Signature']
    expect(verifyWooWebhookSignature(request.body, signature, out.secret)).toBe(true)
    // A changed body, a changed secret or a missing signature are refused.
    expect(verifyWooWebhookSignature(request.body.replace('450000', '1'), signature, out.secret)).toBe(false)
    expect(verifyWooWebhookSignature(request.body, signature, `${out.secret}x`)).toBe(false)
    expect(verifyWooWebhookSignature(request.body, '', out.secret)).toBe(false)
    // Persian text goes out unescaped, exactly as it was signed.
    expect(request.body).toContain('گلدان سفید')

    // P-1: the widget switch is signed the same way, and the footer tag is escaped.
    const widgetCall = out.requests.find((item) => item.url.endsWith('/api/integrations/woo-widget'))!
    expect(verifyWooWebhookSignature(widgetCall.body, widgetCall.headers['X-WC-Webhook-Signature'], out.secret)).toBe(true)
    expect(JSON.parse(widgetCall.body)).toEqual({ site_url: 'https://shop.test', enable: true })
    expect(out.widget.success).toBe(true)
    expect(out.widget.tag).toContain('src="https://vigent.test/widget/lite.js"')
    expect(out.widget.tag).not.toContain('<script>x')
    expect(out.widget.tagOff).toBe('')
  })

  it('keeps the delta queue rules (hash skip, priorities, batched flush)', () => {
    const run = spawnSync('php', ['wordpress-plugin/tests/delta-queue-harness.php'], { encoding: 'utf8', timeout: 120_000 })
    expect(run.stdout).toContain('ALL PASSED')
    expect(run.status).toBe(0)
  }, 130_000)
})
