'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { TriangleAlert, Unplug } from '@/components/ui/icons'
import { InstagramReconnectButton } from '@/components/instagram/reconnect-button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { StatusChip } from '@/components/ui/status-chip'

type RelativeTimestamp = { dateTime: string; label: string }

export function InstagramReconnectCard({
  agentId, channelId, username, returnTo, checked, lastMessage, canDisconnect, unifiedLogin, fa,
}: {
  agentId: string
  channelId: string
  username?: string
  returnTo: string
  checked?: RelativeTimestamp
  lastMessage?: RelativeTimestamp
  canDisconnect: boolean
  unifiedLogin: boolean
  fa: boolean
}) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [disconnecting, setDisconnecting] = useState(false)
  const [disconnectError, setDisconnectError] = useState<string>()
  const disconnectLabel = fa ? 'قطع اتصال' : 'Disconnect'
  const reconnectHint = unifiedLogin
    ? (fa ? 'در صفحهٔ ورود متا، گزینهٔ Continue with Instagram را بزنید و دسترسی همین پیج را تأیید کنید.' : 'On the Meta login page, choose Continue with Instagram and grant access to this account.')
    : (fa ? 'برای ادامهٔ اتوماسیون، همین حساب را در اینستاگرام انتخاب کنید و دسترسی ویجنت را دوباره تأیید کنید.' : 'To resume automations, select this same account on Instagram and grant Vigent access again.')

  function confirmDisconnect() {
    setDisconnectError(undefined)
    setConfirmOpen(true)
  }

  async function disconnect() {
    if (disconnecting) return
    setDisconnecting(true)
    setDisconnectError(undefined)
    try {
      const response = await fetch(`/api/agents/${agentId}/channels/${channelId}`, { method: 'DELETE' })
      if (!response.ok) throw new Error('Could not disconnect Instagram')
      setConfirmOpen(false)
      router.refresh()
    } catch {
      setDisconnectError(fa ? 'قطع اتصال نشد. دوباره امتحان کنید.' : 'Could not disconnect. Try again.')
    } finally {
      setDisconnecting(false)
    }
  }

  return (
    <section aria-label={fa ? 'وضعیت اتصال پیج' : 'Account connection status'} className="rounded-card border border-[var(--border-default)] bg-white p-5 shadow-[var(--shadow-card)] sm:p-6">
      <header>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <h2 className="min-w-0 break-words text-base font-bold text-[var(--text-primary)]">
            {username ? <bdi dir="ltr">@{username}</bdi> : fa ? 'پیج اینستاگرام' : 'Instagram account'}
          </h2>
          <StatusChip tone={canDisconnect ? 'danger' : 'neutral'} dot={canDisconnect}>
            {canDisconnect ? (fa ? 'نیاز به رسیدگی' : 'Needs attention') : (fa ? 'وصل نشده' : 'Not connected')}
          </StatusChip>
        </div>
        {checked && (
          <p className="mt-1 text-xs text-[var(--text-muted)]">
            {fa ? 'آخرین بررسی ' : 'Last checked '}
            <time dateTime={checked.dateTime}>{checked.label}</time>
          </p>
        )}
      </header>
      <div className="mx-auto max-w-2xl px-1 pb-3 pt-6 text-center sm:pb-4 sm:pt-7">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5">
          <h3 className="inline-flex items-center justify-center gap-1.5 text-sm font-bold text-red-800">
            <TriangleAlert aria-hidden className="size-4 shrink-0" />
            {fa ? 'اتصال این پیج قطع شده است' : 'This account is disconnected'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] sm:border-s sm:border-[var(--border-subtle)] sm:ps-3">
            {fa ? 'آخرین پیام: ' : 'Last message: '}
            {lastMessage
              ? <time dateTime={lastMessage.dateTime}>{lastMessage.label}</time>
              : fa ? 'هنوز دریافت نشده' : 'None received yet'}
          </p>
        </div>
        <p className="mt-2.5 text-[13px] leading-6 text-[var(--text-secondary)]">
          {reconnectHint}
        </p>
        <div className="mt-4 flex flex-wrap items-start justify-center gap-2">
          <InstagramReconnectButton agentId={agentId} channelId={channelId} returnTo={returnTo} unifiedLogin={unifiedLogin} />
          {canDisconnect && (
            <button
              type="button"
              onClick={confirmDisconnect}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-btn border border-danger/30 bg-white px-4 text-sm font-semibold text-danger hover:bg-danger/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              <Unplug aria-hidden className="size-4" />
              {disconnectLabel}
            </button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmOpen}
        title={fa ? 'اتصال این پیج قطع شود؟' : 'Disconnect this Instagram account?'}
        description={fa ? 'با تأیید، این پیج از اتصال‌های ویجنت جدا می‌شود.' : 'This account will be disconnected from Vigent.'}
        confirmLabel={disconnectLabel}
        cancelLabel={fa ? 'انصراف' : 'Cancel'}
        busy={disconnecting}
        error={disconnectError}
        icon={<Unplug className="size-5" aria-hidden />}
        onConfirm={() => void disconnect()}
        onClose={() => { if (!disconnecting) setConfirmOpen(false) }}
      />
    </section>
  )
}
