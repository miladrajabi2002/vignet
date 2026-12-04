import Link from 'next/link'
import { ExternalLink, Mail, Sparkles, UserRound } from '@/components/ui/icons'
import { AdminPhoneTitle, AdminQuickFind } from './admin-header-parts'

const nf = new Intl.NumberFormat('fa-IR')

function MailCount({ count }: { count: number }) {
  if (count <= 0) return null
  return <span className="shell-count" aria-hidden="true">{count > 99 ? `${nf.format(99)}+` : nf.format(count)}</span>
}

/**
 * The console's top bar: the user panel's (components/dashboard/header.tsx,
 * `.topbar` / `.mhead` in app/panel.css), with the owner's tools in it.
 *
 * Desktop: quick find at the start (⌘K); at the end the mailbox, the public
 * site and the way back to the user panel. The rail carries the rest.
 *
 * Phones: the open page's name on one side, Vigento AI and the mailbox as
 * quiet round buttons on the other. The bottom bar and its sheet do the rest.
 */
export function AdminHeader({ mailUnreadCount }: { mailUnreadCount: number }) {
  const mailLabel = mailUnreadCount > 0 ? `صندوق ایمیل، ${nf.format(mailUnreadCount)} خوانده‌نشده` : 'صندوق ایمیل'

  return (
    <>
      {/* Phones */}
      <header className="mhead md:hidden">
        <div className="min-w-0 flex-1">
          <AdminPhoneTitle />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link href="/admin/vigento" className="shell-qbtn gold" aria-label="Vigento AI" title="Vigento AI">
            <Sparkles className="h-[18px] w-[18px]" aria-hidden="true" />
          </Link>
          <Link href="/admin/mail" className="shell-qbtn" aria-label={mailLabel} title="صندوق ایمیل">
            <Mail className="h-[18px] w-[18px]" aria-hidden="true" />
            <MailCount count={mailUnreadCount} />
          </Link>
        </div>
      </header>

      {/* Desktop and tablets */}
      <header className="topbar dashboard-shell-content hidden md:flex">
        <AdminQuickFind />
        <span className="flex-1" />
        <Link href="/admin/mail" className="shell-ibtn" aria-label={mailLabel} title="صندوق ایمیل">
          <Mail className="h-[17px] w-[17px]" aria-hidden="true" />
          <MailCount count={mailUnreadCount} />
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
