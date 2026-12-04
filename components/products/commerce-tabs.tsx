'use client'

import type { ReactNode } from 'react'
import { MessageSquareText, Package, ShoppingBag } from '@/components/ui/icons'
import { SectionHead } from '@/components/dashboard/section-head'
import { LiveDot } from '@/components/dashboard/page-header'
import { SectionTabs } from '@/components/ui/section-tabs'

/**
 * SL-A2 — «فروش»: one head card for products, orders and chat requests that
 * stays the same from tab to tab (only the content under the tabs changes),
 * with what waits today as its summary. The tabs stick under the header
 * (SH-E2); each tab brings its own buttons to the card's end. The payment
 * gateway and the WooCommerce store keep their own rows in the main menu.
 */
export function CommerceTabs({
  active,
  productsLabel,
  ordersLabel,
  requestsLabel,
  attention,
  locale = 'fa',
  actions,
  live,
}: {
  active: 'products' | 'orders' | 'requests'
  productsLabel: string
  ordersLabel: string
  /** In-chat pre-orders and back-in-stock waiting list. */
  requestsLabel?: string
  /** What waits for the owner on each tab (lib/commerce/attention). */
  attention?: { orders: number; requests: number }
  locale?: string
  /** This tab's own buttons, at the end of the head card. */
  actions?: ReactNode
  /** The tab refreshes itself. */
  live?: boolean
}) {
  const fa = locale !== 'en'
  const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
  const orders = attention?.orders ?? 0
  const requests = attention?.requests ?? 0
  const summary = orders || requests
    ? [
        orders ? (fa ? `${nf.format(orders)} سفارش منتظر رسیدگی` : `${orders} orders to handle`) : null,
        requests ? (fa ? `${nf.format(requests)} درخواست منتظر شما` : `${requests} requests for you`) : null,
      ].filter(Boolean).join(' · ')
    : (fa ? 'همهٔ سفارش‌ها و درخواست‌ها رسیدگی شده‌اند' : 'Every order and request is handled')

  return (
    <>
      <SectionHead
        icon={<ShoppingBag aria-hidden="true" />}
        light={orders || requests ? 'warn' : undefined}
        title={fa ? 'فروش' : 'Sales'}
        titleExtra={live ? <LiveDot label={fa ? 'به‌روزرسانی زنده' : 'Live updates'} /> : undefined}
        summary={summary}
        actions={actions}
      />
      <SectionTabs
        tight
        active={active}
        label={fa ? 'بخش‌های فروش' : 'Sales sections'}
        items={[
          { key: 'products', href: '/products', exact: true, label: productsLabel, icon: Package },
          { key: 'orders', href: '/products/orders', label: ordersLabel, icon: ShoppingBag, badge: orders },
          ...(requestsLabel ? [{ key: 'requests', href: '/products/requests', label: requestsLabel, icon: MessageSquareText, badge: requests }] : []),
        ]}
      />
    </>
  )
}
