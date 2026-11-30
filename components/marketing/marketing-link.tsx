'use client'

import Link from 'next/link'
import { useLocale } from 'next-intl'
import type { ComponentProps } from 'react'
import { isMarketingPath } from '@/lib/marketing/site-variant'

export default function MarketingLink({ href, ...props }: ComponentProps<typeof Link>) {
  const locale = useLocale()
  if (typeof href === 'string' && href.startsWith('/') && !href.startsWith('//')) {
    const url = new URL(href, 'https://vigent.me')
    if (locale === 'en' && (url.pathname === '/login' || isMarketingPath(url.pathname))) {
      href = `/en${url.pathname === '/' ? '' : url.pathname}${url.search}${url.hash}`
    }
  }
  return <Link {...props} href={href} />
}
