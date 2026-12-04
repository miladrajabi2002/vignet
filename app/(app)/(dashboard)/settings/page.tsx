import { getLocale, getTranslations } from 'next-intl/server'
import { SlidersHorizontal } from '@/components/ui/icons'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import { NotificationSettings, type PushDeviceRow } from '@/components/settings/notification-settings'
import { webPushConfigured } from '@/lib/notifications/web-push'
import { notificationPreferences, notificationPreferenceSelect, type NotificationPreferences } from '@/lib/notifications/preferences'
import { AccountSettings } from '@/components/settings/account-settings'
import { getDashboardModules } from '@/lib/verticals/registry'
import { BusinessSettings } from '@/components/settings/business-settings'
import { readBusinessProfile, workspaceCapabilities } from '@/lib/verticals/profile'
import { getCapabilityReadiness } from '@/lib/verticals/readiness'
import type { BusinessTypeValue } from '@/lib/verticals/registry'
import { PageHeader } from '@/components/dashboard/page-header'
import { SettingsMobileTabs } from '@/components/settings/settings-mobile-tabs'
import { canSwitchUsers } from '@/lib/admin/user-switcher'
import { inUserView } from '@/lib/admin/user-view'
import { dashboardTitle } from '@/lib/dashboard/page-title'

export const generateMetadata = dashboardTitle('تنظیمات', 'Settings')

export default async function SettingsPage() {
  const t = await getTranslations()
  const locale = (await getLocale()) === 'en' ? 'en' : 'fa'
  const user = await requireUser()

  const [workspace, subscriptions] = await Promise.all([
    prisma.workspace.findUnique({
      where: { id: user.workspaceId },
      select: {
        name: true,
        ...notificationPreferenceSelect,
        businessType: true,
        businessProfile: true,
        payGatewayEnabled: true,
        _count: { select: { storeIntegrations: true } },
      },
    }),
    // This user's devices with push turned on (Settings → Notifications).
    prisma.pushSubscription.findMany({
      where: { userId: user.id, workspaceId: user.workspaceId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, endpoint: true, userAgent: true, createdAt: true, lastSentAt: true },
      take: 20,
    }),
  ])
  const pushDevices: PushDeviceRow[] = subscriptions.map((row) => ({
    id: row.id,
    userAgent: row.userAgent,
    endpointTail: row.endpoint.slice(-32),
    createdAt: row.createdAt.toISOString(),
    lastSentAt: row.lastSentAt?.toISOString() ?? null,
  }))
  const preferences = Object.fromEntries(
    notificationPreferences.map((field) => [field, workspace?.[field] ?? true]),
  ) as NotificationPreferences

  const businessProfile = workspace ? readBusinessProfile(workspace.businessProfile, workspace.businessType) : null
  const readiness = await getCapabilityReadiness(user.workspaceId, workspaceCapabilities(workspace))
  const modules = getDashboardModules(workspaceCapabilities(workspace))
  // Offer topics this business can receive.
  const sells = modules.includes('products') || modules.includes('store') || (workspace?._count.storeIntegrations ?? 0) > 0
  const takesPayments = Boolean(workspace?.payGatewayEnabled) || modules.includes('payments')
  const notificationTopics = notificationPreferences.filter((topic) => {
    // A topic that was turned off stays visible so it can be turned back on.
    if (!preferences[topic]) return true
    if (topic === 'orderNotifications') return sells
    if (topic === 'paymentNotifications') return takesPayments
    if (topic === 'bookingNotifications') return modules.includes('appointments') || modules.includes('courses')
    return true
  })

  return (
    <div className="mx-auto max-w-none space-y-6">
      <PageHeader
        icon={SlidersHorizontal}
        title={t('settings.title')}
        subtitle={locale === 'fa' ? 'کسب‌وکار، اعلان‌ها و حساب شما.' : 'Your business, notifications and your account.'}
      />
      <SettingsMobileTabs
        userViewExit={canSwitchUsers(user) && (await inUserView())}
        navigationLabel={locale === 'fa' ? 'بخش‌های تنظیمات' : 'Settings sections'}
        labels={{
          business: locale === 'fa' ? 'کسب‌وکار' : 'Business',
          capabilities: locale === 'fa' ? 'قابلیت‌ها' : 'Capabilities',
          notifications: locale === 'fa' ? 'اعلان‌ها' : 'Notifications',
          account: locale === 'fa' ? 'حساب' : 'Account',
        }}
        business={workspace ? (
          <BusinessSettings
            workspaceName={workspace.name}
            initialType={workspace.businessType as BusinessTypeValue}
            initialProfile={businessProfile}
            readiness={readiness}
          />
        ) : null}
        notifications={(
          <NotificationSettings
            fa={locale === 'fa'}
            devices={pushDevices}
            pushConfigured={webPushConfigured()}
            preferences={preferences}
            topics={notificationTopics}
          />
        )}
        account={<AccountSettings name={user.name ?? null} phone={user.phone ?? null} email={user.email ?? null} payments={Boolean(workspace?.payGatewayEnabled) || modules.includes('payments')} store={(workspace?._count.storeIntegrations ?? 0) > 0} />}
      />
    </div>
  )
}
