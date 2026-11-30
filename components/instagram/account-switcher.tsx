'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Plus, RefreshCw } from 'lucide-react'
import { requestInstagramOAuth } from '@/components/channels/instagram-connect-wizard'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { PRIVATE_INSTAGRAM_ACCOUNT_LIMIT, PRIVATE_INSTAGRAM_EXTRA_SLOTS, PRIVATE_INSTAGRAM_MONTHLY_CHARGE_IRR, type InstagramConnectChoice } from '@/lib/instagram/accounts'

export function InstagramAccountSwitcher({
  accounts, selectedId, agentId, returnTo, fa, testerApprovalRequired, showReconnect,
}: {
  accounts: { id: string; username: string; active: boolean; disconnected: boolean }[]
  selectedId?: string
  agentId: string
  returnTo: string
  fa: boolean
  testerApprovalRequired: boolean
  showReconnect: boolean
}) {
  const router = useRouter()
  const [choice, setChoice] = useState<InstagramConnectChoice | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const selected = accounts.find((account) => account.id === selectedId)
  const activeCount = accounts.filter((account) => account.active).length
  const full = activeCount >= PRIVATE_INSTAGRAM_ACCOUNT_LIMIT
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const fee = nf.format(PRIVATE_INSTAGRAM_MONTHLY_CHARGE_IRR / 10)
  const extraSlots = nf.format(PRIVATE_INSTAGRAM_EXTRA_SLOTS)
  const label = fa ? 'اتصال پیج جدید' : 'Connect another account'

  function open(next: InstagramConnectChoice) {
    setError(undefined)
    setChoice(next)
  }

  async function connect() {
    if (!choice || busy) return
    setBusy(true)
    setError(undefined)
    const result = await requestInstagramOAuth(agentId, returnTo, choice)
    if ('url' in result) {
      window.location.assign(result.url)
      return
    }
    setError(result.error)
    setBusy(false)
  }

  return (
    <section aria-label={fa ? 'پیج‌های اینستاگرام' : 'Instagram accounts'} className="flex flex-wrap items-center gap-2">
      {accounts.length > 0 && (
        <select
          aria-label={fa ? 'انتخاب پیج' : 'Select account'}
          dir="auto"
          className="min-h-11 min-w-40 rounded-xl border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 text-sm font-medium"
          value={selectedId}
          onChange={(event) => {
            const query = new URLSearchParams({ account: event.target.value })
            const tab = new URLSearchParams(window.location.search).get('tab')
            if (tab) query.set('tab', tab)
            router.push(returnTo + '?' + query.toString(), { scroll: false })
          }}
        >
          {accounts.map((account) => (
            <option key={account.id} value={account.id}>
              {account.username}{account.disconnected ? (fa ? ' · قطع‌شده' : ' · Disconnected') : ''}
            </option>
          ))}
        </select>
      )}
      <button type="button" disabled={full} className="flex min-h-11 items-center gap-1 rounded-xl border border-[var(--border-default)] px-3 text-sm font-medium disabled:opacity-50" onClick={() => open({ mode: 'add' })}>
        <Plus className="size-4" aria-hidden="true" />{label}
      </button>
      {selected && showReconnect && (
        <button type="button" disabled={full && !selected.active} className="flex min-h-11 items-center gap-1 rounded-xl px-3 text-sm font-medium disabled:opacity-50" onClick={() => open({ mode: 'reconnect', channelId: selected.id })}>
          <RefreshCw className="size-4" aria-hidden="true" />{fa ? 'اتصال مجدد' : 'Reconnect'}
        </button>
      )}
      <p className="basis-full text-xs text-[var(--text-secondary)]">
        {fa
          ? `${nf.format(activeCount)} از ${nf.format(PRIVATE_INSTAGRAM_ACCOUNT_LIMIT)} پیج متصل`
          : `${nf.format(activeCount)} of ${nf.format(PRIVATE_INSTAGRAM_ACCOUNT_LIMIT)} pages connected`}
        {full && (fa ? ' · برای اتصال پیج دیگری، اول یکی را قطع کنید.' : ' · Disconnect a page to connect another.')}
      </p>
      <ConfirmDialog
        open={!!choice}
        title={choice?.mode === 'reconnect' ? (fa ? 'اتصال مجدد به ' : 'Reconnect ') + (selected?.username ?? '') : label}
        description={[
          fa ? 'در اینستاگرام همان پیجی را انتخاب کنید که می‌خواهید وصل شود.' : 'Sign in to the Instagram account you want to connect.',
          fa ? `هزینهٔ ثابت ${extraSlots} جای اضافه در هر تمدید ${fee} تومان است.` : `The ${extraSlots} extra slots cost a fixed ${fee} toman at each renewal.`,
          testerApprovalRequired && choice?.mode === 'add' ? (fa ? 'پیج جدید باید دعوت تستر اپ ویجنت را در اینستاگرام پذیرفته باشد.' : 'The new account must have accepted Vigent’s Instagram tester invitation.') : null,
        ].filter(Boolean).join(' ')}
        tone="primary"
        confirmLabel={fa ? 'ادامه در اینستاگرام' : 'Continue to Instagram'}
        cancelLabel={fa ? 'انصراف' : 'Cancel'}
        busy={busy}
        error={error}
        onConfirm={connect}
        onClose={() => setChoice(null)}
      />
    </section>
  )
}
