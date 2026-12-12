import Link from 'next/link'
import { Camera, ExternalLink, Sparkles, UserRound } from '@/components/ui/icons'
import { AdminPhoneTitle, AdminQuickFind } from './admin-header-parts'

const nf = new Intl.NumberFormat('fa-IR')

function PendingCount({ count }: { count: number }) {
  if (count <= 0) return null
  return <span className="shell-count" aria-hidden="true">{count > 99 ? `${nf.format(99)}+` : nf.format(count)}</span>
}

/**
 * The console's top bar: the user panel's (components/dashboard/header.tsx,
 * `.topbar` / `.mhead` in app/panel.css), with the owner's tools in it.
 *
 * Received mail is forwarded to the owner's own inbox, so the bar carries no
 * mail count. Its one count is the Instagram access requests waiting on the
 * owner (/admin/instagram).
 *
 * Desktop: quick find at the start (⌘K); at the end the waiting requests, the
 * public site and the way back to the user panel. The rail carries the rest.
 *
 * Phones: the open page's name on one side; on the other, quiet round
 * buttons: Vigento AI, the waiting requests (only while there are any) and
 * the way back to the user panel. The bottom bar and its sheet do the rest.
 */
export function AdminHeader({ instagramPendingCount }: { instagramPendingCount: number }) {
  const pendingLabel = instagramPendingCount > 0
    ? `درخواست‌های اینستاگرام، ${nf.format(instagramPendingCount)} در انتظار`
    : 'درخواست‌های اینستاگرام'

  return (
    <>
      {/* Phones */}
      <header className="mhead md:hidden">
        <div className="min-w-0 flex-1">
          <AdminPhoneTitle />
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Link href="/admin/vigento" className="shell-qbtn gold" aria-label="Vigento AI" title="Vigento AI">
            <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
          {instagramPendingCount > 0 && (
            <Link href="/admin/instagram" className="shell-qbtn" aria-label={pendingLabel} title="درخواست‌های اینستاگرام">
              <Camera className="h-[18px] w-[18px]" aria-hidden="true" />
              <PendingCount count={instagramPendingCount} />
            </Link>
          )}
          <Link href="/overview" className="shell-qbtn" aria-label="بازگشت به پنل کاربر" title="پنل کاربر">
            <UserRound className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
        </div>
      </header>

      {/* Desktop and tablets */}
      <header className="topbar dashboard-shell-content hidden md:flex">
        <AdminQuickFind />
        <span className="flex-1" />
        <Link href="/admin/instagram" className="shell-ibtn" aria-label={pendingLabel} title="درخواست‌های اینستاگرام">
          <Camera className="h-[17px] w-[17px]" aria-hidden="true" />
          <PendingCount count={instagramPendingCount} />
        </Link>
        <Link href="/" target="_blank" rel="noreferrer" className="shell-ibtn" aria-label="مشاهده سایت (در زبانهٔ تازه)" title="مشاهده سایت">
          <ExternalLink className="h-[17px] w-[17px]" aria-hidden="true" />
        </Link>
        {/* The owner reaches /admin from the user panel; this is the way back. */}
        <Link href="/overview" className="shell-pill" title="بازگشت به پنل کاربر">
          <UserRound aria-hidden="true" />
          <span className="hidden lg:inline">پنل کاربر</span>
        </Link>
      </header>
    </>
  )
}
