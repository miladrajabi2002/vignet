'use client'

import { formatPhone } from '@/lib/phone'
import Link from 'next/link'
import { useLocale } from 'next-intl'
import { ArrowLeft, Languages, LogOut, Store, WalletCards } from '@/components/ui/icons'
import { LanguageSwitcher } from '@/components/ui/language-switcher'
import { logout } from '@/app/actions/auth'

/**
 * «حساب»: who is signed in, the panel language and signing out, plus the
 * two modules that keep their own settings (they are linked, not copied).
 */
export function AccountSettings({
  name,
  phone,
  email,
  payments,
  store,
}: {
  name: string | null
  phone: string | null
  email: string | null
  payments: boolean
  store: boolean
}) {
  const fa = useLocale() !== 'en'
  const rows = [
    { label: fa ? 'نام' : 'Name', value: name },
    { label: fa ? 'شمارهٔ ورود' : 'Sign-in number', value: formatPhone(phone, fa ? 'fa' : 'en'), ltr: true },
    { label: fa ? 'ایمیل' : 'Email', value: email, ltr: true },
  ].filter((row) => row.value)
  const links = [
    ...(payments ? [{ href: '/payments/settings', icon: WalletCards, title: fa ? 'تنظیمات درگاه پرداخت' : 'Payment gateway settings', desc: fa ? 'کلید اصلی، گوشی پیامک و رفتار درگاه' : 'Master switch, SMS phone and behavior' }] : []),
    ...(store ? [{ href: '/store', icon: Store, title: fa ? 'ووکامرس' : 'WooCommerce', desc: fa ? 'اتصال و همگام‌سازی فروشگاه' : 'Store connection and sync' }] : []),
  ]

  return (
    <div className="space-y-4">
      <section className="spatial-surface rounded-card p-4 sm:p-6" aria-labelledby="account-title">
        <h2 id="account-title" className="ui-h3">{fa ? 'حساب کاربری' : 'Your account'}</h2>
        {rows.length > 0 && (
          <dl className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-4 px-3.5 py-2.5 text-[13px]">
                <dt className="text-[var(--text-secondary)]">{row.label}</dt>
                <dd dir={row.ltr ? 'ltr' : undefined} className="min-w-0 truncate font-medium text-[var(--text-primary)]">{row.value}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-4 flex flex-wrap gap-2">
          <LanguageSwitcher className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border-default)] bg-white px-3.5 text-[13px] font-semibold text-[var(--text-primary)]">
            <Languages className="h-4 w-4" aria-hidden="true" />
            {fa ? 'English' : 'فارسی'}
          </LanguageSwitcher>
          <form action={async () => window.location.assign(await logout())}>
            <button type="submit" className="inline-flex min-h-11 items-center gap-1.5 rounded-btn border border-[var(--border-default)] bg-white px-3.5 text-[13px] font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
              <LogOut className="h-4 w-4 rtl:rotate-180" aria-hidden="true" />
              {fa ? 'خروج از حساب' : 'Sign out'}
            </button>
          </form>
        </div>
      </section>

      {links.length > 0 && (
        <section className="spatial-surface rounded-card p-4 sm:p-6" aria-labelledby="modules-title">
          <h2 id="modules-title" className="ui-h3">{fa ? 'تنظیمات بخش‌های دیگر' : 'Other sections’ settings'}</h2>
          <ul className="mt-3 divide-y divide-[var(--border-subtle)] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-white">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="flex min-h-14 items-center gap-3 px-3.5 py-2.5 hover:bg-[var(--bg-hover)]">
                  <link.icon className="h-4 w-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-bold text-[var(--text-primary)]">{link.title}</span>
                    <span className="block text-[12px] text-[var(--text-secondary)]">{link.desc}</span>
                  </span>
                  <ArrowLeft className="h-4 w-4 text-[var(--text-muted)] ltr:rotate-180" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
