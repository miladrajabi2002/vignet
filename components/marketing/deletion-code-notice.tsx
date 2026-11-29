'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2, Info } from 'lucide-react'
import { CONTACT_EMAIL } from '@/lib/marketing/contact'

/**
 * Meta sends people who asked for deletion to /data-deletion?code=<code>.
 * The page is static, so it can display the reference from the URL.
 */
export function DeletionCodeNotice({ locale }: { locale: 'fa' | 'en' }) {
	const [code, setCode] = useState<string | null>(null)
	useEffect(() => {
		const value = new URLSearchParams(window.location.search).get('code')
		if (value && /^[A-Z0-9]{6,32}$/i.test(value)) setCode(value.toUpperCase())
	}, [])
	if (!code) return null
	if (locale === 'en') {
		return (
			<div role="status" className="flex items-start gap-3 rounded-card border border-zinc-200 bg-zinc-50 p-4 text-[14px] leading-7 text-zinc-800">
				<Info aria-hidden className="mt-1 size-5 shrink-0" strokeWidth={2} />
				<p>
					Your deletion reference is <bdi dir="ltr" className="font-mono font-semibold">{code}</bdi>.
					{' '}Include it when you email <a className="underline underline-offset-4" href={`mailto:${CONTACT_EMAIL.en}`}>{CONTACT_EMAIL.en}</a> to ask about your request.
				</p>
			</div>
		)
	}
	return (
		<div role="status" className="flex items-start gap-3 rounded-card border border-emerald-200 bg-emerald-50 p-4 text-[14px] leading-7 text-emerald-900">
			<CheckCircle2 aria-hidden className="mt-1 size-5 shrink-0" strokeWidth={2} />
			<p>
				{'درخواست حذف داده با کد پیگیری '}
				<bdi dir="ltr" className="font-mono font-semibold">{code}</bdi>
				{' دریافت و انجام شد: اتصال اینستاگرام، توکن‌ها و گفتگوهای اینستاگرامِ آن حساب حذف شده‌اند.'}
			</p>
		</div>
	)
}
