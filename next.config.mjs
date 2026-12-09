import createNextIntlPlugin from 'next-intl/plugin'

const withNextIntl = createNextIntlPlugin('./i18n/request.ts')

// ── Static public site routing ───────────────────────────────────────────
// Public pages are prerendered once per locale × signed-in state under
// /vg-site/<variant> (lib/marketing/site-variant.ts). The public path picks
// the locale. The session cookie picks the signed-in variant.
// Keep these paths in sync with MARKETING_ROOTS in lib/marketing/site-variant.ts.
const SITE_PATHS = ['/', '/pricing', '/privacy', '/terms', '/about', '/data-deletion', '/status', '/solutions/:path*', '/docs/:path*', '/blog/:path*']
// Any Auth.js session cookie (a large session is split into .0, .1 …).
const SESSION_COOKIES = ['authjs.session-token', 'authjs.session-token.0', '__Secure-authjs.session-token', '__Secure-authjs.session-token.0']

const siteOrigin = (value, fallback) => (value?.trim() || fallback).replace(/\/+$/, '')
const SITE_ORIGIN = siteOrigin(process.env.NEXT_PUBLIC_EN_SITE_URL, 'https://vigent.me')
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// vigent.me, www.vigent.me and panel.vigent.me (lib/marketing/site-urls.ts isEnglishHost).
const EN_DOMAIN = new URL(SITE_ORIGIN).hostname.split('.').slice(-2).join('.')
const EN_HOST = { type: 'host', value: `(?:.+\\.)?${escapeRegex(EN_DOMAIN)}` }
const LEGACY_HOST = { type: 'host', value: '(?:www\\.)?vigent\\.ir' }
const enPath = (path) => path === '/' ? '/en' : `/en${path}`

function siteRewrites() {
        const target = (variant, path) => `/vg-site/${variant}${path === '/' ? '' : path}`
        const forVariant = (source, locale, path, condition = []) => [
                // Signed in: any one session cookie is enough.
                ...SESSION_COOKIES.map((key) => ({ source, destination: target(`${locale}-member`, path), has: [...condition, { type: 'cookie', key }] })),
                { source, destination: target(locale, path), has: condition.length ? condition : undefined, missing: SESSION_COOKIES.map((key) => ({ type: 'cookie', key })) },
        ].map((rule) => (rule.has ? rule : { source: rule.source, destination: rule.destination, missing: rule.missing }))
        return [
                ...SITE_PATHS.flatMap((path) => forVariant(enPath(path), 'en', path, [EN_HOST])),
                ...SITE_PATHS.flatMap((path) => forVariant(path, 'fa', path)),
                // One shared card; /og-image-en.png stays reachable for previews that cached it.
                ...['/opengraph-image', '/twitter-image', '/og-image-en.png'].map((source) => ({ source, destination: '/og-image.png' })),
                { source: '/onboarding-videos/:path*', destination: '/uploads/onboarding-videos/:path*' },
        ]
}

// Preserve indexed links from vigent.ir and the old /fa prefix. The old
// .ir/en blog posts and status page served Persian content.
function domainRedirects() {
        return [
                { source: '/en/blog/:slug', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/blog/:slug`, permanent: true },
                { source: '/en/status', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/status`, permanent: true },
                { source: '/en/:path*', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/en/:path*`, permanent: true },
                ...SITE_PATHS.map((path) => ({ source: path, has: [LEGACY_HOST], destination: `${SITE_ORIGIN}${path}`, permanent: true })),
                { source: '/fa/:path*', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/:path*`, permanent: true },
                { source: '/fa', has: [EN_HOST], destination: '/', permanent: true },
                { source: '/fa/:path+', has: [EN_HOST], destination: '/:path+', permanent: true },
                { source: '/sitemap.xml', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/sitemap.xml`, permanent: true },
                { source: '/c/:slug', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/c/:slug`, permanent: true },
                { source: '/pay/:authority', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/pay/:authority`, permanent: true },
                // Images indexed by Google Images and shared link previews. /api, /widget and
                // /uploads/instagram stay on vigent.ir for webhooks, embeds and Meta fetches.
                { source: '/uploads/blog/:path*', has: [LEGACY_HOST], destination: `${SITE_ORIGIN}/uploads/blog/:path*`, permanent: true },
                ...['/og-image.png', '/og-image-en.png', '/social-avatar.png', '/logo.svg', '/logo-white.svg'].map((path) => ({
                        source: path, has: [LEGACY_HOST], destination: `${SITE_ORIGIN}${path}`, permanent: true,
                })),
        ]
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
        // Production deploys build into a release-specific directory. The running
        // server keeps reading its own immutable build until PM2 is restarted with
        // the new directory, so `next build` can never remove live CSS/JS chunks.
        distDir: process.env.VIGENT_NEXT_DIST_DIR || '.next',
        // Appended to asset URLs so proxies and long-lived browser tabs never mix
        // files from two production releases. deploy/deploy.sh supplies the commit.
        deploymentId: process.env.VIGENT_DEPLOYMENT_ID,
        poweredByHeader: false,
        async rewrites() {
                return { beforeFiles: siteRewrites() }
        },
        async redirects() {
                const redirects = [
                        ...domainRedirects(),
                        { source: '/en/signup', destination: '/en/login', permanent: true },
                        {
                                source: '/signup',
                                destination: '/login',
                                permanent: true,
                        },
                        {
                                source: '/blog/sakht-chatbot-telegram',
                                destination: '/blog/telegram-chatbot-for-business-in-10-minutes',
                                permanent: true,
                        },
                        {
                                source: '/blog/automation-pashtibani-moshtari',
                                destination: '/blog/reduce-customer-support-cost-with-ai-chatbot',
                                permanent: true,
                        },
                        {
                                source: '/blog/ai-agent-chist',
                                destination: '/blog/ai-agent-chist-va-taghir-kasb-o-kar-irani',
                                permanent: true,
                        },
                        {
                                source: '/blog/automation-forosh',
                                destination: '/blog/woocommerce-ai-sales-automation',
                                permanent: true,
                        },
                        // SEO: reclaim URLs that still have GSC history but currently 404.
                        // Smart WhatsApp+Telegram article -> closest topic (unified inbox).
                        {
                                source: '/blog/smart-whatsapp-telegram-chatbot-for-business',
                                destination: '/blog/unified-inbox-instagram-whatsapp-telegram',
                                permanent: true,
                        },
                        // Instagram automation safety: had GSC history before being deleted.
                        // Redirect to the Instagram solution page until a dedicated safety
                        // article is published (see SEO plan, item 15).
                        {
                                source: '/blog/instagram-automation-safety',
                                destination: '/solutions/instagram',
                                permanent: true,
                        },
                ]
                return [
                        ...redirects.filter(({ source, destination }) => source.startsWith('/blog/') && destination.startsWith('/')).map((rule) => ({
                                ...rule, source: enPath(rule.source), destination: enPath(rule.destination),
                        })),
                        ...redirects,
                ]
        },
        async headers() {
                // Baseline browser hardening for every response. Kept pragmatic:
                // - script-src 'unsafe-inline' is unavoidable without nonce-based
                //   CSP (Next.js inlines its bootstrap + our JSON-LD blocks);
                //   a nonce upgrade is a separate, larger change.
                // - img-src https: stays open because product images, avatars and
                //   blog covers legitimately come from Instagram/Supabase CDNs.
                // - frame-ancestors 'none' / X-Frame-Options DENY: nothing frames
                //   this app (the web widget runs inside customer pages via a
                //   loader script + CORS fetch, never an iframe back to us).
                const securityHeaders = [
                        { key: 'X-Content-Type-Options', value: 'nosniff' },
                        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
                        { key: 'X-Frame-Options', value: 'DENY' },
                        { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(), payment=(), usb=()' },
                        // All subdomains are HTTPS-only today; preload submission
                        // is deliberately left for later (removal is slow).
                        { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
                ]
                if (process.env.NODE_ENV === 'production') {
                        securityHeaders.push({
                                key: 'Content-Security-Policy',
                                value: [
                                        "default-src 'self'",
                                        "script-src 'self' 'unsafe-inline'",
                                        "style-src 'self' 'unsafe-inline'",
                                        "img-src 'self' data: blob: https:",
                                        "font-src 'self' data:",
                                        "connect-src 'self'",
                                        "media-src 'self' blob:",
                                        "worker-src 'self' blob:",
                                        "object-src 'none'",
                                        "base-uri 'self'",
                                        "form-action 'self'",
                                        "frame-ancestors 'none'",
                                ].join('; '),
                        })
                }
                return [
                        {
                                source: '/:path*',
                                headers: securityHeaders,
                        },
                        // Existing embeds use this stable URL. Revalidate it on each request so a
                        // release takes effect for returning visitors, while ETags let browsers
                        // reuse the stored file when its content is unchanged.
                        {
                                source: '/widget/loader.js',
                                headers: [
                                        { key: 'Cache-Control', value: 'public, no-cache' },
                                ],
                        },
                        // The widget's self-hosted font, loaded by customer sites: @font-face
                        // across origins needs CORS. The file name carries the font version,
                        // so it never changes in place.
                        {
                                source: '/widget/fonts/:file*.woff2',
                                headers: [
                                        { key: 'Access-Control-Allow-Origin', value: '*' },
                                        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
                                ],
                        },
                        {
                                source: '/widget/fonts/:file*.css',
                                headers: [
                                        { key: 'Access-Control-Allow-Origin', value: '*' },
                                        { key: 'Cache-Control', value: 'public, max-age=86400, stale-while-revalidate=604800' },
                                ],
                        },
                        // Font files: content only changes alongside a CSS/code release.
                        {
                                source: '/fonts/:path*',
                                headers: [
                                        { key: 'Cache-Control', value: 'public, max-age=2592000, stale-while-revalidate=86400' },
                                ],
                        },
                        // Uploaded media (blog covers, product & instagram images).
                        // Every file name is a unique timestamp+uuid — content is
                        // immutable, so browsers and proxies can cache for a year.
                        // Without this rule a 1-2 MB blog PNG was re-downloaded
                        // (max-age=0 revalidation) on every single page view.
                        {
                                source: '/uploads/:path*',
                                headers: [
                                        { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
                                ],
                        },
                        // Brand SVGs and static logos.
                        {
                                source: '/brands/:path*',
                                headers: [
                                        { key: 'Cache-Control', value: 'public, max-age=604800, stale-while-revalidate=86400' },
                                ],
                        },
                        {
                                source: '/logo-:file',
                                headers: [
                                        { key: 'Cache-Control', value: 'public, max-age=86400' },
                                ],
                        },
                ]
        },
  // Keep production builds reliable on the small-memory hosts used for
  // deployment. This only limits build-time workers; runtime concurrency is
  // unaffected.
  experimental: {
    cpus: 1,
    // Two root layouts (app/(app) and the static public site) leave no single
    // root for a not-found page; app/global-not-found.tsx renders unmatched URLs.
    globalNotFound: true,
  },
  // scripts/safe-next-build.mjs runs `tsc --noEmit` as a separate step first
  // (type errors still fail the build); skipping the duplicate in-build check
  // keeps the checker off the bundler's heap (webpack OOM-killed builds on this host).
  typescript: {
    ignoreBuildErrors: process.env.VIGENT_TYPES_CHECKED === '1',
  },
  // ffmpeg-static resolves its binary path at runtime; bundling it would break that.
  // (Turbopack has no webpack hook; this key is the only externalisation needed.)
  // @sentry/node loads OpenTelemetry hooks at runtime; keep it out of the bundle.
  serverExternalPackages: ['ffmpeg-static', '@sentry/node'],
  images: {
    // AVIF first (≈30-50% smaller than WebP for blog covers), WebP fallback.
    formats: ['image/avif', 'image/webp'],
    // Next 16 raised the default to 4 hours; keep the 15.x behaviour so a
    // re-uploaded product image at the same URL is not served stale for hours.
    minimumCacheTTL: 60,
    remotePatterns: [
      // Supabase Storage signed URLs (product images, avatars)
      { protocol: 'https', hostname: '*.supabase.co' },
    ],
  },
}

export default withNextIntl(nextConfig)
