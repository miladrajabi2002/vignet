import type { Metadata, Viewport } from 'next'
import { getLocale, getTranslations } from 'next-intl/server'
import { AuthFeedback } from '@/components/auth/auth-feedback'
import { AppToaster } from '@/components/ui/toast'
import { dirForLocale, type Locale } from '@/lib/locale'
import { RootDocument, rootMetadata, rootViewport } from '../root-document'
import '../app.css'

// Root for every per-request page: dashboard, admin, login, public chat/menu/pay
// pages. The public marketing site has its own root (app/(marketing)).
export const viewport: Viewport = rootViewport

export async function generateMetadata(): Promise<Metadata> {
        return rootMetadata(await getLocale())
}

export default async function AppRootLayout({
        children,
}: Readonly<{ children: React.ReactNode }>) {
        const [locale, auth] = await Promise.all([getLocale(), getTranslations('auth')])
        return (
                <RootDocument locale={locale as Locale}>
                        {children}
                        <AppToaster dir={dirForLocale(locale as Locale)} label={locale === 'en' ? 'Notifications' : 'اعلان‌ها'} />
                        <AuthFeedback signedIn={auth('signedIn')} />
                </RootDocument>
        )
}
