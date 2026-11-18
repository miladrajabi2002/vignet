/**
 * One-off: switch off every Telegram «manager bot» (OperatorChannel) now that
 * the feature is retired in favour of the installed panel + Web Push.
 *
 * For each row with a bot token it:
 *   1. calls Telegram deleteWebhook (dropping pending updates), so Telegram
 *      stops delivering the owner's taps and messages to Vigent;
 *   2. optionally (--notify) sends one last message to the owner's chat
 *      pointing to the panel's notifications — only for bots that were
 *      still active, and only once;
 *   3. sets active = false and stamps lastError with RETIRED_MARK.
 *
 * Safe to run more than once: a bot already stamped is not messaged again,
 * deleteWebhook is idempotent, and a token Telegram no longer accepts (401,
 * 404) counts as already off. The table and its data stay (see the
 * DEPRECATED note in prisma/schema.prisma).
 *
 *   npx tsx -r dotenv/config scripts/retire-operator-bots.ts            # dry run: lists what it would do
 *   npx tsx -r dotenv/config scripts/retire-operator-bots.ts --apply    # do it
 *   npx tsx -r dotenv/config scripts/retire-operator-bots.ts --apply --notify
 *
 * Run it right after the release that removes the bot is live: before that,
 * the old settings page can still turn a bot back on.
 */
import { prisma } from '@/lib/prisma'
import { decrypt } from '@/lib/crypto'

const RETIRED_MARK = 'retired: replaced by panel push notifications'
const TELEGRAM = 'https://api.telegram.org'

const apply = process.argv.includes('--apply')
const notify = process.argv.includes('--notify')

const FAREWELL = [
  '👋 <b>ربات مدیریت ویجنت از امروز خاموش است.</b>',
  '',
  'گفتگوهای سپرده‌شده، سفارش‌ها، پرداخت‌ها و رزروها حالا با اعلان خودِ پنل ویجنت روی گوشی یا کامپیوترتان می‌رسد.',
  '',
  'برای روشن کردنش، پنل را باز کنید و از «تنظیمات ← اعلان‌ها» راهنمای نصب را دنبال کنید.',
].join('\n')

type TelegramResult = { ok: boolean; status: number; description?: string }

async function telegram(token: string, method: string, body: Record<string, unknown>): Promise<TelegramResult> {
  try {
    const response = await fetch(`${TELEGRAM}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    })
    const json = (await response.json().catch(() => ({}))) as { ok?: boolean; description?: string }
    return { ok: response.ok && json.ok !== false, status: response.status, description: json.description }
  } catch (error) {
    return { ok: false, status: 0, description: error instanceof Error ? error.message : String(error) }
  }
}

/** Telegram no longer knows this token: nothing left to switch off. */
function tokenGone(result: TelegramResult): boolean {
  return result.status === 401 || result.status === 404
}

async function main() {
  const rows = await prisma.operatorChannel.findMany({
    select: { id: true, workspaceId: true, botToken: true, operatorChatId: true, botUsername: true, active: true, lastError: true },
    orderBy: { createdAt: 'asc' },
  })
  console.log(`${rows.length} operator bot row(s). Mode: ${apply ? 'APPLY' : 'dry run'}${notify ? ' + notify' : ''}`)

  let switched = 0
  let failed = 0
  for (const row of rows) {
    const label = `${row.workspaceId} @${row.botUsername ?? '?'}`
    const alreadyRetired = row.lastError === RETIRED_MARK && !row.active
    let token: string | null = null
    try {
      token = row.botToken ? decrypt(row.botToken) : null
    } catch {
      token = null
    }

    if (!apply) {
      console.log(`- ${label}: active=${row.active} chat=${row.operatorChatId ? 'set' : 'none'} token=${token ? 'ok' : 'unreadable'}${alreadyRetired ? ' (already retired)' : ''}`)
      continue
    }

    let webhookOff = !token
    if (token) {
      if (notify && row.active && !alreadyRetired && row.operatorChatId) {
        const sent = await telegram(token, 'sendMessage', { chat_id: row.operatorChatId, text: FAREWELL, parse_mode: 'HTML' })
        if (!sent.ok && !tokenGone(sent)) console.warn(`  ${label}: farewell not sent (${sent.status} ${sent.description ?? ''})`)
      }
      const result = await telegram(token, 'deleteWebhook', { drop_pending_updates: true })
      webhookOff = result.ok || tokenGone(result)
      if (!webhookOff) console.warn(`  ${label}: deleteWebhook failed (${result.status} ${result.description ?? ''}); will retry on the next run`)
    }

    // Deactivate even when Telegram could not be reached: no code reads the
    // row any more, and the next run retries the webhook. The mark is only
    // set once the webhook is confirmed off.
    await prisma.operatorChannel.update({
      where: { id: row.id },
      data: { active: false, ...(webhookOff ? { lastError: RETIRED_MARK } : {}) },
    })
    if (webhookOff) switched++
    else failed++
    console.log(`- ${label}: ${webhookOff ? 'off' : 'deactivated, webhook still pending'}`)
  }

  if (apply) console.log(`Done: ${switched} switched off, ${failed} to retry.`)
  else console.log('Dry run only. Re-run with --apply to switch them off.')
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
