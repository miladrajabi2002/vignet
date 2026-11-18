'use client'

import { useEffect, useState } from 'react'
import { CheckCircle2 } from 'lucide-react'

/**
 * Meta sends people who asked for deletion to /data-deletion?code=<code>.
 * The page is static, so the code is read in the browser and confirmed here.
 */
export function DeletionCodeNotice({ locale }: { locale: 'fa' | 'en' }) {
	const [code, setCode] = useState<string | null>(null)
	useEffect(() => {
		const value = new URLSearchParams(window.location.search).get('code')
		if (value && /^[A-Z0-9]{6,32}$/i.test(value)) setCode(value.toUpperCase())
	}, [])
	if (!code) return null
	return (
		<div role="status" className="flex items-start gap-3 rounded-card border border-emerald-200 bg-emerald-50 p-4 text-[14px] leading-7 text-emerald-900">
			<CheckCircle2 aria-hidden className="mt-1 size-5 shrink-0" strokeWidth={2} />
			<p>
				{locale === 'fa' ? 'درخواست حذف داده با کد پیگیری ' : 'Deletion request '}
				<bdi dir="ltr" className="font-mono font-semibold">{code}</bdi>
				{locale === 'fa'
					? ' دریافت و انجام شد: اتصال اینستاگرام، توکن‌ها و گفتگوهای اینستاگرامِ آن حساب حذف شده‌اند.'
					: ' was received and completed: the Instagram connection, its access tokens and the Instagram conversations from that account have been deleted.'}
			</p>
		</div>
	)
}
