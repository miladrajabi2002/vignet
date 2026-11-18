/** The public marketing origin (no trailing slash), e.g. https://vigent.ir. */
export function publicSiteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://vigent.ir').replace(/\/$/, '')
}
