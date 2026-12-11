/* Vigent Web Widget loader — embed with:
   <script src="https://your-domain/widget/loader.js" data-agent-id="AGENT_ID"></script>
   Zero dependencies. Themeable from the dashboard (color, light/dark, position,
   font, icon, subtitle, corners, header style, quick replies, lead capture).
   Renders rich product cards from [[product:{…}]] tokens in the AI reply. */
;(function () {
        'use strict'

        var script = document.currentScript
        if (!script) return
        var agentId = script.getAttribute('data-agent-id')
        if (!agentId) {
                console.error('[vigent] missing data-agent-id')
                return
        }

        // Optional clearance for host sites with a fixed mobile bottom nav.
        // Values are unitless CSS pixels, e.g. data-mobile-bottom-offset="88".
        // Keep the value bounded so a typo cannot push the launcher off-screen.
        function readMobileBottomOffset() {
                var raw = script.getAttribute('data-mobile-bottom-offset')
                if (raw == null || raw.trim() === '') return 0
                var parsed = Number(raw)
                if (!isFinite(parsed)) return 0
                return Math.min(320, Math.max(0, parsed))
        }
        var mobileBottomOffset = readMobileBottomOffset()

        if (window.__vigentWidgetLoaded) return
        window.__vigentWidgetLoaded = true

        var base = script.getAttribute('data-base-url') || new URL(script.src).origin

        // ---- Mobile viewport (scoped, never at load time) ----
        // We used to rewrite the host page's <meta name="viewport"> the moment
        // the script loaded. That silently reflowed legacy fixed-width sites
        // (e.g. a deliberate width=980 layout) even if the visitor never
        // touched the chat — an unacceptable side effect for an embed script.
        // Now the host page is left completely untouched while the widget is
        // idle; only while the full-screen mobile sheet is open (and covering
        // the whole screen anyway) do we swap in a device-width viewport so
        // the mobile breakpoint and keyboard math work, restoring the exact
        // previous state the moment the sheet closes.
        var WIDGET_VIEWPORT = 'width=device-width, initial-scale=1, viewport-fit=cover'
        var viewportSwap = null // { meta, prevContent, injected }
        function isPhoneScreen() {
                // Physical-screen check (independent of the layout viewport, which
                // is 980px on legacy sites — the very thing we may need to swap).
                var w = window.screen && window.screen.width ? window.screen.width : window.innerWidth
                var h = window.screen && window.screen.height ? window.screen.height : window.innerHeight
                return Math.min(w, h) <= 768
        }
        function applyWidgetViewport() {
                if (viewportSwap) return
                var meta = document.querySelector('meta[name="viewport"]')
                if (meta && /width\s*=\s*device-width/i.test(meta.content || '')) return
                if (meta) {
                        viewportSwap = { meta: meta, prevContent: meta.getAttribute('content'), injected: false }
                        meta.setAttribute('content', WIDGET_VIEWPORT)
                } else {
                        var head = document.head || document.getElementsByTagName('head')[0]
                        if (!head) return
                        var created = document.createElement('meta')
                        created.setAttribute('name', 'viewport')
                        created.setAttribute('content', WIDGET_VIEWPORT)
                        head.appendChild(created)
                        viewportSwap = { meta: created, prevContent: null, injected: true }
                }
        }
        function restoreHostViewport() {
                if (!viewportSwap) return
                if (viewportSwap.injected) {
                        if (viewportSwap.meta.parentNode) viewportSwap.meta.parentNode.removeChild(viewportSwap.meta)
                } else if (viewportSwap.prevContent == null) {
                        viewportSwap.meta.removeAttribute('content')
                } else {
                        viewportSwap.meta.setAttribute('content', viewportSwap.prevContent)
                }
                viewportSwap = null
        }

        // ---- Persisted conversation id — survives page refresh so visitors don't
        //      get a brand-new empty thread on every navigation/refresh. ----
        var CONV_STORAGE_KEY = 'vgt:c:' + agentId
        var RECENT_STORAGE_KEY = 'vgt:recent:' + agentId
        var CONVERSATION_MAX_AGE = 7 * 24 * 60 * 60 * 1000
        function loadRecentChats() {
                try {
                        var saved = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]')
                        return Array.isArray(saved) ? saved.filter(function (chat) {
                                return chat && typeof chat.id === 'string' && typeof chat.token === 'string' &&
                                        typeof chat.title === 'string' && Number.isFinite(chat.ts) &&
                                        chat.ts <= Date.now() && Date.now() - chat.ts < CONVERSATION_MAX_AGE
                        }).slice(0, 10) : []
                } catch (e) {
                        return []
                }
        }
        var recentChats = loadRecentChats()
        function saveRecentChats(chats) {
                recentChats = chats.slice(0, 10)
                try { localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(recentChats)) } catch (e) {}
                updateChatTabs()
        }
        function rememberConversation(id, token, title, timestamp) {
                if (!token) return
                var previous = recentChats.find(function (chat) { return chat.id === id })
                var chat = { id: id, token: token, title: (previous && previous.title) || title.slice(0, 120), ts: timestamp }
                saveRecentChats([chat].concat(recentChats.filter(function (entry) {
                        return entry.id !== id
                })).sort(function (a, b) { return b.ts - a.ts }))
        }
        function loadStoredConv() {
                try {
                        var raw = localStorage.getItem(CONV_STORAGE_KEY)
                        if (!raw) return null
                        // Validate cuid-ish shape, max age 7d.
                        var parsed = JSON.parse(raw)
                        if (!parsed || typeof parsed.id !== 'string') return null
                        var ageMs = Date.now() - (parsed.ts || 0)
                        if (ageMs > CONVERSATION_MAX_AGE) {
                                localStorage.removeItem(CONV_STORAGE_KEY)
                                return null
                        }
                        return { id: parsed.id, token: typeof parsed.token === 'string' ? parsed.token : null, ts: parsed.ts }
                } catch (e) {
                        return null
                }
        }
        function saveStoredConv(id, token, timestamp) {
                try {
                        localStorage.setItem(CONV_STORAGE_KEY, JSON.stringify({ id: id, token: token, ts: timestamp }))
                } catch (e) {
                        /* localStorage may be unavailable (private mode); fail silently */
                }
        }

        var storedConversation = loadStoredConv()
        var conversationId = storedConversation && storedConversation.id
        var conversationToken = storedConversation && storedConversation.token
        if (conversationId && conversationToken && !recentChats.some(function (chat) { return chat.id === conversationId })) {
                rememberConversation(conversationId, conversationToken, '', storedConversation.ts)
        }
        var recentView = false
        var openingRecent = null
        var recentError = ''
        var conversationView = 0
        var isOpen = false
        // Operator-message polling timer. Started when the panel opens,
        // cleared when it closes. Polls GET history for new messages from
        // the dashboard operator (no WebSocket in this app).
        var pollTimer = null
        var streaming = false
        var introVisible = false
        var teaserShown = false
        var welcomeShown = false
        var leadCaptured = false
        var historyLoaded = false
        // How many of the visitor's latest messages are still unread on our side
        // (one tick); every earlier one shows two. Set by the server
        // (history, poll, live stream) and locally while a reply streams in.
        // null = the server has not said (or is too old to say): one tick,
        // unless a reply already came after the message.
        var unseenCount = null
        // Identity from the pre-chat lead form; sent with the first message.
        var visitorName = null
        var visitorPhone = null
        var config = {
                name: 'Vigent',
                welcomeMessage: '',
                language: 'fa',
                theme: 'light',
                primaryColor: '#0F0F10',
                position: 'right',
                launcherLabel: null,
                avatar: null,
                font: 'vazirmatn',
                icon: 'chat',
                subtitle: null,
                headerStyle: 'gradient',
                quickReplies: [],
                corners: 'soft',
                cornerRadius: 0,
                autoGreet: false,
                autoGreetDelayMs: 4000,
                leadCapture: false,
                leadCaptureRequired: false,
                leadCaptureMessage: null,
                // Off until the live settings say the owner left voice on.
                voiceInput: false,
        }

        // ---- Settings: last known copy first, live copy right behind ----
        // The launcher used to stay hidden until /api/widget/<id> answered
        // (up to 2.5s on a slow phone link) on every page view. The last
        // settings this browser saw are kept, so a returning visitor gets the
        // launcher as soon as the page has a body; the live answer still
        // arrives and re-themes it if the owner changed anything.
        var CFG_STORAGE_KEY = 'vgt:cfg:' + agentId
        function mergeConfig(cfg) {
                Object.keys(config).forEach(function (k) {
                        if (cfg[k] != null) config[k] = cfg[k]
                })
        }
        var cachedConfig = null
        try {
                cachedConfig = JSON.parse(localStorage.getItem(CFG_STORAGE_KEY) || 'null')
        } catch (e) {
                cachedConfig = null
        }
        if (cachedConfig && typeof cachedConfig === 'object') mergeConfig(cachedConfig)
        else cachedConfig = null
        // Sent now, before the ~3,000 lines below run, so the request and the
        // widget's own setup overlap. Resolves to the settings, false for a
        // deleted agent, or null when the network failed.
        var configRequest = fetch(base + '/api/widget/' + agentId)
                .then(function (r) {
                        return r.ok ? r.json() : r.status === 404 ? false : null
                })
                .catch(function () {
                        return null
                })

        function isRtl() {
                return config.language === 'fa'
        }
        // Three layout tiers, each MUST stay in sync with its @media rule in
        // injectStyles(). matchMedia keeps JS and CSS agreeing at the exact
        // boundary widths (an `innerWidth <` check does not).
        //   isMobile()  ≤768px        touch sizing (phones and small tablets)
        //   isSheet()   phones in portrait or landscape use a full-screen sheet
        //   isDocked()  601–1024px    the panel is docked beside the page
        var SHEET_QUERY = '(max-width:600px), (max-width:960px) and (max-height:500px) and (orientation:landscape) and (pointer:coarse)'
        function isMobile() {
                return window.matchMedia
                        ? window.matchMedia('(max-width: 768px)').matches
                        : window.innerWidth <= 768
        }
        function isSheet() {
                return window.matchMedia
                        ? window.matchMedia(SHEET_QUERY).matches
                        : window.innerWidth <= 600
        }
        function isDocked() {
                return window.matchMedia
                        ? window.matchMedia('(min-width: 601px) and (max-width: 1024px)').matches
                        : window.innerWidth > 600 && window.innerWidth <= 1024
        }
        function t(fa, en) {
                return isRtl() ? fa : en
        }

        // Convert Persian (۰-۹) and Arabic (٠-٩) digits to ASCII 0-9.
        // Vanilla-JS mirror of lib/phone.ts#toEnglishDigits — the lead-form
        // phone input runs this live so the submit gate (which counts \d) does
        // not reject Persian-digit phone numbers.
        function toEnglishDigits(input) {
                var PERSIAN = '۰۱۲۳۴۵۶۷۸۹'
                var ARABIC = '٠١٢٣٤٥٦٧٨٩'
                return String(input).replace(/[۰-۹٠-٩]/g, function (d) {
                        var p = PERSIAN.indexOf(d)
                        if (p > -1) return String(p)
                        var a = ARABIC.indexOf(d)
                        if (a > -1) return String(a)
                        return d
                })
        }

        // ---- Color helpers ----
        function rgb(hex) {
                var h = (hex || '#000').replace('#', '')
                if (h.length === 3)
                        h = h
                                .split('')
                                .map(function (x) {
                                        return x + x
                                })
                                .join('')
                return {
                        r: parseInt(h.slice(0, 2), 16) || 0,
                        g: parseInt(h.slice(2, 4), 16) || 0,
                        b: parseInt(h.slice(4, 6), 16) || 0,
                }
        }
        function contrast(hex) {
                var c = rgb(hex)
                return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255 > 0.6 ? '#000000' : '#ffffff'
        }
        function soft(hex, a) {
                var c = rgb(hex)
                return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + a + ')'
        }
        /** Shift a hex color toward black (pct<0) or white (pct>0). pct in [-1,1]. */
        function shade(hex, pct) {
                var c = rgb(hex)
                var target = pct < 0 ? 0 : 255
                var p = Math.abs(pct)
                function mix(v) {
                        return Math.round(v + (target - v) * p)
                }
                return 'rgb(' + mix(c.r) + ',' + mix(c.g) + ',' + mix(c.b) + ')'
        }

        // ---- Icons ----
        var ICONS = {
                clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
                // Recent chats (lucide history) and new chat (lucide plus).
                history: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/>',
                plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
                tick: '<path d="M20 6 9 17l-5-5"/>',
                ticks: '<path d="M18 6 7 17l-5-5"/><path d="m22 10-7.5 7.5L13 16"/>',
                chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
                bot: '<path d="M12 8V4H8"/><rect width="16" height="12" x="4" y="8" rx="2"/><path d="M2 14h2"/><path d="M20 14h2"/><path d="M15 13v2"/><path d="M9 13v2"/>',
                headset:
                        '<path d="M3 11h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H4a1 1 0 0 1-1-1v-5a9 9 0 0 1 18 0v5a1 1 0 0 1-1 1h-2a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3"/><path d="M21 16v2a4 4 0 0 1-4 4h-5"/>',
                sparkles:
                        '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .962 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.962 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
                bag: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
                help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
                close: '<path d="M18 6 6 18M6 6l12 12"/>',
                // Send icon — the up-arrow of the shared React composer (lucide
                // arrow-up). Stroke-only so svg()'s currentColor stroke applies; the
                // 2.5 weight comes from the .vgt-send svg rule.
                arrowUp: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
                // Streaming spinner (lucide loader-2), rotated by CSS.
                spinner: '<path d="M21 12a9 9 0 1 1-6.219-8.56"/>',
                // Voice: lucide mic.
                mic: '<path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/>',
                phone:
                        '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
                box: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
                arrow: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
                // Product-rail navigation (lucide chevron-left / chevron-right) and
                // the layout toggle icons (grid-2x2 / rows-3).
                chevronL: '<path d="m15 18-6-6 6-6"/>',
                chevronR: '<path d="m9 18 6-6-6-6"/>',
                grid:
                        '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/>' +
                        '<rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
                rows: '<rect width="18" height="7" x="3" y="3" rx="1"/><rect width="18" height="7" x="3" y="14" rx="1"/>',
        }
        function svg(name, extraClass) {
                return (
                        '<svg class="' +
                        (extraClass || '') +
                        '" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
                        'stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
                        (ICONS[name] || ICONS.chat) +
                        '</svg>'
                )
        }
        function iconKey() {
                return ICONS[config.icon] ? config.icon : 'chat'
        }

        function el(tag, cls, html) {
                var n = document.createElement(tag)
                if (cls) n.className = cls
                if (html != null) n.innerHTML = html
                return n
        }

        // The widget renders inside its own Shadow DOM so host-page selectors
        // (`button:hover`, `svg`, `*`, theme resets, etc.) cannot restyle it.
        // Keep an old-browser light-DOM fallback, but modern browsers always use
        // the isolated path. The inline !important reset protects the shadow host
        // itself, which is the one node that still lives in the host document.
        var widgetHost = document.createElement('vigent-widget')
        widgetHost.setAttribute('data-vigent-widget-host', '')
        widgetHost.style.cssText =
                'all:initial!important;display:block!important;position:fixed!important;top:0!important;left:0!important;' +
                'width:0!important;height:0!important;margin:0!important;padding:0!important;border:0!important;' +
                'overflow:visible!important;visibility:visible!important;opacity:1!important;z-index:2147483000!important;'
        var widgetShadow = null
        if (widgetHost.attachShadow) {
                try {
                        // Open mode keeps the widget inspectable in DevTools while retaining
                        // the exact same CSS encapsulation as a closed shadow root.
                        widgetShadow = widgetHost.attachShadow({ mode: 'open' })
                } catch (e) {
                        widgetShadow = null
                }
        }

        function widgetAssetExists(id) {
                return widgetShadow ? !!widgetShadow.querySelector('#' + id) : !!document.getElementById(id)
        }

        function appendWidgetAsset(node) {
                if (widgetShadow) widgetShadow.appendChild(node)
                else document.head.appendChild(node)
        }

        // ---- Fonts ----
        var FONT_LINKS = {
                // Self-hosted (one variable file for every weight): the default
                // font no longer waits on a third-party CDN that is slow or
                // filtered for many visitors in Iran.
                vazirmatn: base + '/widget/fonts/vazirmatn.css',
                samim: 'https://cdn.jsdelivr.net/gh/rastikerdar/samim-font@v4.0.5/dist/font-face.css',
                yekan:
                        'https://cdn.jsdelivr.net/gh/rastikerdar/vazir-font@v30.1.0/dist/font-face.css',
        }
        var FONT_FAMILY = {
                vazirmatn:
                        "'Vazirmatn',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif",
                samim:
                        "'Samim',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif",
                yekan:
                        "'Vazir',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif",
                inherit: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,system-ui,sans-serif",
        }
        function resolvedFontFamily() {
                if (config.font !== 'inherit') return FONT_FAMILY[config.font] || FONT_FAMILY.vazirmatn
                // "Site font" remains an explicit setting: copy only the body's
                // computed font family, without inheriting any other host styles
                // across the Shadow DOM boundary.
                try {
                        var siteFont = document.body && window.getComputedStyle(document.body).fontFamily
                        if (siteFont) return siteFont
                } catch (e) {
                        /* Fall through to the isolated system stack. */
                }
                return FONT_FAMILY.inherit
        }
        function injectFont() {
                // @font-face rules are ignored inside a shadow tree, so the font
                // stylesheet goes in the host document's <head>; it only
                // declares faces and cannot restyle the host page.
                if (config.font === 'inherit' || document.getElementById('vgt-font')) return
                var link = document.createElement('link')
                link.id = 'vgt-font'
                link.rel = 'stylesheet'
                var href = FONT_LINKS[config.font] || FONT_LINKS.vazirmatn
                link.href = href
                document.head.appendChild(link)
        }

        // ---- Stylesheet ----
        function injectStyles() {
                if (widgetAssetExists('vgt-styles')) return
                var css =
                        // Reset every inherited host-page value at the shadow boundary.
                        // Custom properties are deliberately defined on .vgt-root below by
                        // applyConfig(), so the host cannot supply theme tokens either.
                        ':host{all:initial!important;display:block!important;position:fixed!important;top:0!important;left:0!important;' +
                        'width:0!important;height:0!important;margin:0!important;padding:0!important;border:0!important;' +
                        'overflow:visible!important;visibility:visible!important;opacity:1!important;z-index:2147483000!important;' +
                        '-webkit-text-size-adjust:100%!important;text-size-adjust:100%!important;}' +
                        // Use env(safe-area-inset-*) so the launcher clears the
                        // iPhone home indicator and notches on rotated devices.
                        '.vgt-root{position:fixed;bottom:max(16px,env(safe-area-inset-bottom));z-index:2147483000;direction:ltr;visibility:hidden;opacity:0;' +
                        'transition:opacity var(--vgt-motion-surface) ease;font-family:var(--vgt-font);font-size:13px;}' +
                        '.vgt-root.vgt-ready{visibility:visible;opacity:1;}' +
                        '.vgt-root.vgt-right{inset-inline-end:max(20px,env(safe-area-inset-right));}' +
                        '.vgt-root.vgt-left{inset-inline-start:max(20px,env(safe-area-inset-left));}' +
                        '.vgt-root,.vgt-root *,.vgt-root *::before,.vgt-root *::after{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}' +
                        // touch-action:manipulation removes the legacy 300ms tap delay and
                        // accidental double-tap zoom on every widget button (mobile).
                        // Avoid the `font` shorthand here: its higher-specificity
                        // textarea selector would override .vgt-input's 16px iOS
                        // zoom guard. Only the family should be shared.
                        '.vgt-root button,.vgt-root textarea,.vgt-root input{margin:0;font-family:inherit;letter-spacing:normal;text-transform:none;touch-action:manipulation;}' +
                        '.vgt-root button{appearance:none;}' +
                        '.vgt-root svg{display:block;fill:none;stroke:currentColor;}' +
                        // launcher
                        '.vgt-launcher{position:relative;display:flex;align-items:center;gap:8px;height:58px;padding:0 7px;border:none;cursor:pointer;' +
                        'border-radius:30px;background:linear-gradient(135deg,var(--vgt-accent) 0%,var(--vgt-accent-deep) 100%);' +
                        'color:var(--vgt-on-accent);box-shadow:0 1px 2px rgba(17,17,17,.16),0 10px 24px -10px var(--vgt-accent-shadow),inset 0 1px 0 rgba(255,255,255,.14);' +
                        'font-family:var(--vgt-font);' +
                        'transition:transform var(--vgt-motion-control) var(--vgt-ease),box-shadow var(--vgt-motion-control) var(--vgt-ease);}' +
                        '.vgt-launcher:hover{transform:translateY(-2px) scale(1.03);box-shadow:0 1px 2px rgba(17,17,17,.16),0 14px 30px -10px var(--vgt-accent-shadow),inset 0 1px 0 rgba(255,255,255,.14);}' +
                        '.vgt-launcher:active{transform:scale(.95);}' +
                        '.vgt-launcher-ico{width:44px;height:44px;flex:0 0 44px;display:flex;align-items:center;justify-content:center;position:relative;}' +
                        '.vgt-launcher-ico svg{width:25px;height:25px;position:absolute;transition:transform .35s cubic-bezier(.34,1.5,.64,1),opacity .25s ease;}' +
                        '.vgt-launcher:not(.vgt-open) .vgt-l-close{transform:rotate(-90deg) scale(.5);opacity:0;}' +
                        '.vgt-launcher.vgt-open .vgt-l-main{transform:rotate(90deg) scale(.5);opacity:0;}' +
                        '.vgt-launcher-label{font-family:var(--vgt-font);font-size:13px;font-weight:600;padding-inline-end:12px;white-space:nowrap;letter-spacing:0;}' +
                        // launcher ping (online presence)
                        '.vgt-launcher:not(.vgt-open)::after{content:"";position:absolute;top:6px;' +
                        'inset-inline-end:6px;width:10px;height:10px;border-radius:50%;background:#10b981;' +
                        'border:2px solid var(--vgt-accent);box-shadow:0 0 0 0 rgba(16,185,129,.55);' +
                        'animation:vgt-ping 2.4s cubic-bezier(.66,0,.34,1) 3;}' +
                        // panel — 100dvh avoids the iOS Safari URL-bar jump that 100vh causes;
                        // box-sizing:border-box so padding/border don't blow out the height.
                        '.vgt-panel{position:absolute;bottom:74px;width:392px;max-width:calc(100vw - 32px);height:620px;' +
                        'max-height:calc(100dvh - 96px);box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;border-radius:var(--vgt-r-panel);' +
                        'background:var(--vgt-bg);color:var(--vgt-text);border:1px solid var(--vgt-border);' +
                        'box-shadow:0 1px 2px rgba(17,17,17,.06),0 12px 32px -12px rgba(17,17,17,.22),0 28px 56px -24px rgba(17,17,17,.28);' +
                        'opacity:0;transform:translateY(14px) scale(.97);transform-origin:bottom right;pointer-events:none;' +
                        'transition:opacity var(--vgt-motion-surface) ease,transform var(--vgt-motion-surface) var(--vgt-ease);}' +
                        '.vgt-root.vgt-left .vgt-panel{transform-origin:bottom left;right:auto;left:0;}' +
                        '.vgt-root.vgt-right .vgt-panel{right:0;}' +
                        '.vgt-panel.vgt-show{opacity:1;transform:translateY(0) scale(1);pointer-events:auto;}' +
                        // header (flat)
                        '.vgt-head{position:relative;display:flex;align-items:center;gap:12px;padding:15px 16px;background:var(--vgt-head-bg);' +
                        'border-bottom:1px solid var(--vgt-border);}' +
                        '.vgt-ava{position:relative;width:42px;height:42px;flex:0 0 42px;border-radius:14px;display:flex;align-items:center;' +
                        'justify-content:center;background:var(--vgt-accent-soft);color:var(--vgt-accent);overflow:visible;}' +
                        '.vgt-ava img{width:100%;height:100%;object-fit:cover;border-radius:14px;}' +
                        '.vgt-ava svg{width:22px;height:22px;}' +
                        '.vgt-head-meta{flex:1;min-width:0;}' +
                        '.vgt-head-title{font-weight:700;font-size:15px;line-height:1.25;color:var(--vgt-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
                        '.vgt-head-sub{display:flex;align-items:center;gap:6px;font-size:12px;color:var(--vgt-muted);margin-top:2px;min-width:0;}' +
                        '.vgt-sub-text{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}' +
                        // Same green as the panel's «آنلاین» chip and the chat link (emerald-500).
                        '.vgt-sub-dot{flex:0 0 6px;width:6px;height:6px;border-radius:50%;background:#10b981;}' +
                        // ≥44px touch target (Apple HIG). display:flex already set.
                        '.vgt-close{background:transparent;border:none;color:var(--vgt-muted);cursor:pointer;padding:7px;border-radius:50%;' +
                        'min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;transition:background .15s,color .15s;}' +
                        '.vgt-close:hover{background:var(--vgt-surface);color:var(--vgt-text);}' +
                        '.vgt-close svg{width:18px;height:18px;}' +
                        // header (gradient / branded)
                        '.vgt-head.vgt-head-grad{background:linear-gradient(135deg,var(--vgt-accent) 0%,var(--vgt-accent-deep) 100%);border-bottom:none;}' +
                        '.vgt-head.vgt-head-grad .vgt-head-title{color:var(--vgt-on-accent);}' +
                        '.vgt-head.vgt-head-grad .vgt-head-sub{color:var(--vgt-on-accent);opacity:.72;}' +
                        '.vgt-head.vgt-head-grad .vgt-ava{background:rgba(255,255,255,.16);color:var(--vgt-on-accent);' +
                        'box-shadow:inset 0 0 0 1px rgba(255,255,255,.22);}' +
                        '.vgt-head.vgt-head-grad .vgt-close{color:var(--vgt-on-accent);opacity:.75;z-index:1;}' +
                        '.vgt-head.vgt-head-grad .vgt-close:hover{background:rgba(255,255,255,.15);opacity:1;}' +
                        // Recent chats: one quiet icon in the header (only once this browser
                        // has a saved chat) instead of a permanent tab strip.
                        '.vgt-hbtn{background:transparent;border:none;color:var(--vgt-muted);cursor:pointer;padding:0;border-radius:50%;' +
                        'min-width:44px;min-height:44px;display:flex;align-items:center;justify-content:center;transition:background .15s,color .15s;}' +
                        '.vgt-hbtn[hidden]{display:none;}' +
                        '.vgt-hbtn:not([hidden])+.vgt-close{margin-inline-start:-8px;}' +
                        '.vgt-hbtn:hover,.vgt-hbtn[aria-pressed="true"]{background:var(--vgt-surface);color:var(--vgt-text);}' +
                        '.vgt-hbtn svg{width:19px;height:19px;}' +
                        '.vgt-hbtn .vgt-i-back,.vgt-hbtn[aria-pressed="true"] .vgt-i-hist{display:none;}' +
                        '.vgt-hbtn[aria-pressed="true"] .vgt-i-back{display:block;}' +
                        '.vgt-panel[dir="ltr"] .vgt-i-back{transform:scaleX(-1);}' +
                        '.vgt-hbtn:disabled{opacity:.45;cursor:default;}' +
                        '.vgt-hbtn:focus-visible,.vgt-close:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:1px;}' +
                        '.vgt-head.vgt-head-grad .vgt-hbtn{color:var(--vgt-on-accent);opacity:.75;}' +
                        '.vgt-head.vgt-head-grad .vgt-hbtn:hover,.vgt-head.vgt-head-grad .vgt-hbtn[aria-pressed="true"]{background:rgba(255,255,255,.15);opacity:1;}' +
                        '.vgt-recent{display:none;flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding:18px 16px 22px;background:var(--vgt-bg);}' +
                        '.vgt-panel.vgt-recent-active>.vgt-recent{display:block;animation:vgt-recent-in .2s cubic-bezier(.2,.8,.2,1);}' +
                        '@keyframes vgt-recent-in{from{opacity:0;transform:translateY(6px);}to{opacity:1;transform:none;}}' +
                        '@media (prefers-reduced-motion:reduce){.vgt-panel.vgt-recent-active>.vgt-recent{animation:none;}}' +
                        '.vgt-panel.vgt-recent-active>.vgt-body,.vgt-panel.vgt-recent-active>.vgt-foot{display:none!important;}' +
                        '.vgt-recent-h{margin:0 4px 12px;font-size:12px;font-weight:600;color:var(--vgt-muted);}' +
                        '.vgt-recent-new,.vgt-recent-row{width:100%;display:flex;align-items:center;gap:12px;border:0;background:transparent;' +
                        'color:var(--vgt-text);font:inherit;text-align:start;cursor:pointer;transition:background .15s;}' +
                        '.vgt-recent-new{min-height:52px;padding:0 12px;border:1px solid var(--vgt-border);border-radius:var(--vgt-r-input);font-size:13px;font-weight:600;}' +
                        '.vgt-recent-new:hover{background:var(--vgt-surface);}' +
                        '.vgt-recent-ic{width:34px;height:34px;flex:none;border-radius:50%;display:flex;align-items:center;justify-content:center;' +
                        'background:var(--vgt-surface);color:var(--vgt-muted);}' +
                        '.vgt-recent-new .vgt-recent-ic{background:var(--vgt-accent-soft);color:var(--vgt-accent-ink);}' +
                        '.vgt-recent-ic svg{width:17px;height:17px;}' +
                        '.vgt-recent-list{display:grid;gap:2px;margin:16px 0 0;padding:0;list-style:none;}' +
                        '.vgt-recent-row{min-height:60px;padding:8px 12px;border-radius:var(--vgt-r-input);}' +
                        '.vgt-recent-row:hover,.vgt-recent-row[aria-current="true"]{background:var(--vgt-surface);}' +
                        '.vgt-recent-row[aria-current="true"] .vgt-recent-ic{background:var(--vgt-accent-soft);color:var(--vgt-accent-ink);}' +
                        '.vgt-recent-copy{min-width:0;flex:1;display:flex;flex-direction:column;gap:3px;}' +
                        '.vgt-recent-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;font-weight:600;line-height:1.35;}' +
                        '.vgt-recent-meta{display:flex;align-items:center;gap:6px;color:var(--vgt-muted);font-size:12px;line-height:1.3;}' +
                        '.vgt-recent-now{color:var(--vgt-accent-ink);font-weight:600;}' +
                        '.vgt-recent-go{width:16px;height:16px;flex:none;color:var(--vgt-muted);opacity:.6;}' +
                        '.vgt-recent-new:focus-visible,.vgt-recent-row:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:-2px;}' +
                        '.vgt-recent-new:disabled,.vgt-recent-row:disabled{opacity:.55;cursor:default;}' +
                        '.vgt-recent-empty,.vgt-recent-error{margin:14px 4px;font-size:12px;line-height:1.7;text-align:center;}' +
                        '.vgt-recent-empty{color:var(--vgt-muted);}' +
                        '.vgt-recent-error{color:#b42318;}' +
                        // body
                        '.vgt-body{flex:1;min-height:0;overflow-y:auto;padding:16px;display:flex;flex-direction:column;gap:14px;scroll-behavior:smooth;background:var(--vgt-bg);' +
                        // Contain scroll so reaching the top/bottom of the thread never
                        // scroll-chains into the host page (iOS rubber-band / Android glow).
                        'overscroll-behavior:contain;-webkit-overflow-scrolling:touch;' +
                        // Force LTR on the messages container so align-self:flex-end (user)
                        // = RIGHT and align-self:flex-start (bot) = LEFT — matching the
                        // chat link page and Telegram/WhatsApp Persian convention. The
                        // panel keeps dir="rtl" for header/footer; bubble text uses
                        // unicode-bidi:plaintext (below) to auto-detect Persian RTL.
                        'direction:ltr;}' +
                        '.vgt-body::-webkit-scrollbar{width:6px;}' +
                        '.vgt-body::-webkit-scrollbar-thumb{background:var(--vgt-border);border-radius:3px;}' +
                        // word-break:keep-all prevents mid-word breaks for Persian/Arabic
                        // (cursive) text — without it, "سلام" can break into "سلا" + "م".
                        // overflow-wrap:normal (NOT break-word) ensures words never break
                        // mid-character even when the bubble is 1px too narrow (a common
                        // subpixel rounding issue). The trade-off: extremely long
                        // unbreakable strings (URLs) may overflow, but that's far better
                        // than breaking Persian words. Text still wraps at spaces via
                        // white-space:pre-wrap.
                        // ── Bubble base — optimized to match the chat link page ──
                        // Matches: px-4 py-2.5 text-[15px] leading-7 (Tailwind)
                        // = padding 10px 16px, font-size 15px, line-height 1.75
                        '.vgt-msg{max-width:84%;padding:10px 16px;font-size:15px;line-height:1.75;white-space:pre-wrap;overflow-wrap:normal;word-break:keep-all;' +
                        // unicode-bidi:plaintext = CSS dir="auto". Each paragraph's
                        // direction is auto-detected from its first strong character,
                        // so Persian renders RTL (right-aligned) and English LTR inside
                        // the LTR-positioned bubble container.
                        'unicode-bidi:plaintext;text-align:start;' +
                        'border-radius:var(--vgt-r-bubble);animation:vgt-in .28s cubic-bezier(.2,.7,.3,1) both;}' +
                        // User bubble: solid accent, 6px tail (rounded-br-md), no shadow.
                        '.vgt-msg.vgt-user{align-self:flex-end;background:var(--vgt-accent);' +
                        'color:var(--vgt-on-accent);border-bottom-right-radius:6px;}' +
                        // Bot bubble: filled with the surface tone, so it reads against the
                        // panel without a border or shadow. Product cards stay the only framed
                        // objects in the thread. The transparent 1px border keeps the box size.
                        '.vgt-msg.vgt-bot{align-self:flex-start;background:var(--vgt-surface);color:var(--vgt-text);' +
                        'border:1px solid transparent;border-bottom-left-radius:6px;}' +
                        '.vgt-msg.vgt-err{background:var(--vgt-danger-soft);color:var(--vgt-danger);border:1px solid var(--vgt-danger-line);align-self:stretch;max-width:100%;text-align:center;font-size:13px;display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;}' +
                        '.vgt-retry{min-height:36px;border:1px solid var(--vgt-danger-line);border-radius:var(--vgt-r-ctl);background:var(--vgt-surface);color:var(--vgt-danger);padding:6px 10px;font:inherit;font-weight:700;cursor:pointer;}' +
                        '.vgt-retry:focus-visible{outline:2px solid var(--vgt-danger);outline-offset:2px;}' +
                        // assistant group (chip + bubble + cards + actions)
                        // width:fit-content + max-width:100% lets the group size to content
                        // (same fix as .vgt-bubble-wrap — prevents mid-word breaks).
                        '.vgt-group{display:flex;flex-direction:column;align-items:flex-start;gap:8px;max-width:100%;width:fit-content;}' +
                        '.vgt-group.vgt-has-cards{width:100%;}' +
                        '.vgt-group .vgt-msg{animation:none;max-width:84%;}' +
                        '.vgt-group:empty{display:none;}' +
                        // source chip ("از کاتالوگ محصول")
                        '.vgt-source{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;' +
                        'border:1px solid var(--vgt-border);background:var(--vgt-bg);color:var(--vgt-muted);font-size:12px;font-weight:600;' +
                        'animation:vgt-in .3s ease both;}' +
                        '.vgt-source svg{width:12px;height:12px;}' +
                        // product card
                        // A bare horizontal scroller hid every card past the second one:
                        // desktop mice have no horizontal wheel and the thin scrollbar
                        // reads as decoration. The shell adds prev/next buttons, a scroll
                        // progress bar and a "see all" grid toggle. Mirrors
                        // components/products/product-showcase-rail.tsx.
                        '.vgt-rail-shell{display:flex;flex-direction:column;gap:6px;width:min(660px,calc(100vw - 88px));max-width:100%;}' +
                        // .vgt-body is LTR only to pin the two bubble sides. The rail must
                        // follow the language again: its JS (step, progress thumb, chevrons)
                        // already assumes an RTL scroller for Persian, and card text would
                        // otherwise be left-aligned.
                        '.vgt-root.vgt-rtl .vgt-rail-shell{direction:rtl;}' +
                        '.vgt-rail-bar{display:flex;align-items:center;flex-wrap:wrap;gap:6px;padding:0 2px;}' +
                        // The label truncates so the controls survive a 320px screen.
                        '.vgt-rail-count{display:inline-flex;align-items:center;gap:5px;min-width:0;color:var(--vgt-muted);font-size:12px;font-weight:600;' +
                        'overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}' +
                        '.vgt-rail-count svg{width:12px;height:12px;flex:0 0 auto;}' +
                        '.vgt-rail-nav{display:flex;align-items:center;gap:4px;margin-inline-start:auto;}' +
                        '.vgt-rail-btn{display:grid;place-items:center;width:34px;height:34px;flex:0 0 auto;padding:0;cursor:pointer;' +
                        'border:1px solid var(--vgt-border);border-radius:999px;background:var(--vgt-bg);color:var(--vgt-text);' +
                        'font-family:inherit;transition:border-color .18s,opacity .18s;}' +
                        '.vgt-rail-btn svg{width:16px;height:16px;}' +
                        '.vgt-rail-btn:hover:not(:disabled){border-color:var(--vgt-accent);color:var(--vgt-accent-ink);}' +
                        '.vgt-rail-btn:disabled{opacity:.32;cursor:default;}' +
                        '.vgt-rail-btn:focus-visible,.vgt-rail-toggle:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:2px;}' +
                        '.vgt-rail-toggle{display:inline-flex;align-items:center;gap:5px;min-height:34px;flex:0 0 auto;padding:0 11px;cursor:pointer;' +
                        'border:1px solid var(--vgt-border);border-radius:999px;background:var(--vgt-bg);color:var(--vgt-text);' +
                        'font-family:inherit;font-size:12px;font-weight:700;transition:border-color .18s,background .18s;}' +
                        '.vgt-rail-toggle:hover{border-color:var(--vgt-accent);color:var(--vgt-accent-ink);background:var(--vgt-accent-soft);}' +
                        '.vgt-rail-toggle svg{width:13px;height:13px;flex:0 0 auto;}' +
                        '.vgt-rail-progress{height:4px;margin:0 2px;border-radius:999px;background:var(--vgt-border);overflow:hidden;}' +
                        // No transition: the thumb tracks the live scroll offset and easing
                        // it would visibly lag behind a finger swipe.
                        '.vgt-rail-thumb{height:100%;border-radius:999px;background:var(--vgt-accent);opacity:.7;}' +
                        '.vgt-card-rail{display:flex;gap:12px;max-width:100%;overflow-x:auto;' +
                        // The custom progress track above is the one visual scroll
                        // affordance. Keep native scrolling, but hide its second track.
                        'padding:2px 2px 10px;scroll-snap-type:x mandatory;scrollbar-width:none;overscroll-behavior-inline:contain;}' +
                        '.vgt-card-rail::-webkit-scrollbar{display:none;}' +
                        '.vgt-card-rail.vgt-draggable{cursor:grab;user-select:none;-webkit-user-select:none;}' +
                        '.vgt-card-rail.vgt-dragging{cursor:grabbing;scroll-snap-type:none;}' +
                        // "See all" layout: the same cards reflow into a fluid grid, so
                        // every product is reachable without any horizontal gesture.
                        '.vgt-card-rail.vgt-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));' +
                        'overflow:visible;scroll-snap-type:none;padding-bottom:2px;}' +
                        '.vgt-card-rail.vgt-grid .vgt-card{width:auto!important;flex-basis:auto!important;min-width:0;}' +
                        '.vgt-card{width:min(250px,78vw);flex:0 0 min(250px,78vw);display:flex;flex-direction:column;overflow:hidden;scroll-snap-align:start;border-radius:var(--vgt-r-bubble);border:1px solid var(--vgt-border);' +
                        'background:var(--vgt-bg);box-shadow:var(--vgt-elev-1);animation:vgt-card-in .4s cubic-bezier(.2,.8,.3,1) both;' +
                        'transition:transform .2s ease,box-shadow .2s ease;}' +
                        '.vgt-card:hover{transform:translateY(-2px);box-shadow:var(--vgt-elev-2);}' +
                        '.vgt-card-image{display:block;width:100%;height:132px;object-fit:cover;background:var(--vgt-surface);}' +
                        '.vgt-card-placeholder{display:flex;align-items:center;justify-content:center;color:var(--vgt-muted);}' +
                        '.vgt-card-placeholder svg{width:30px;height:30px;opacity:.5;}' +
                        // No photo: a short strip, so the name and price stay in view.
                        '.vgt-card-image.vgt-card-placeholder{height:64px;}' +
                        '.vgt-card-row{display:flex;align-items:flex-start;gap:12px;padding:12px 14px 10px;}' +
                        '.vgt-card-thumb{width:58px;height:58px;flex:0 0 58px;display:flex;align-items:center;justify-content:center;' +
                        'border-radius:14px;background:linear-gradient(135deg,var(--vgt-accent) 0%,var(--vgt-accent-deep) 100%);' +
                        'color:var(--vgt-on-accent);font-size:22px;font-weight:700;box-shadow:0 6px 16px -6px var(--vgt-accent-shadow);}' +
                        '.vgt-card-main{display:flex;flex:1;min-width:0;flex-direction:column;}' +
                        '.vgt-card-top{display:flex;align-items:flex-start;gap:6px;min-width:0;}' +
                        '.vgt-card-name{display:-webkit-box;font-size:13px;font-weight:750;line-height:1.55;color:var(--vgt-text);overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical;}' +
                        '.vgt-card-badge{flex:0 0 auto;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:600;' +
                        'color:var(--vgt-accent-ink);background:var(--vgt-accent-soft);border:1px solid var(--vgt-accent-line);}' +
                        '.vgt-card-desc{display:-webkit-box;margin-top:5px;font-size:12px;line-height:1.7;color:var(--vgt-muted);overflow:hidden;-webkit-line-clamp:2;-webkit-box-orient:vertical;}' +
                        '.vgt-card-specs{display:flex;flex-wrap:wrap;gap:4px;margin-top:7px;}' +
                        '.vgt-card-spec{max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:3px 7px;border-radius:6px;background:var(--vgt-surface);color:var(--vgt-muted);font-size:12px;}' +
                        '.vgt-card-price{margin-top:10px;font-size:15px;font-weight:800;color:var(--vgt-text);font-variant-numeric:tabular-nums;}' +
                        '.vgt-card-link{display:flex;align-items:center;justify-content:center;min-height:44px;margin:auto 14px 14px;border-radius:var(--vgt-r-ctl);' +
                        'background:var(--vgt-accent);color:var(--vgt-on-accent);font-size:13px;font-weight:700;text-decoration:none;' +
                        'transition:opacity .18s,transform .15s;}' +
                        '.vgt-card-no-link{display:flex;align-items:center;min-height:44px;margin:auto 14px 10px;color:var(--vgt-muted);font-size:12px;}' +
                        '.vgt-card-link:hover{opacity:.9;transform:translateY(-1px);}' +
                        '.vgt-card-link:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:2px;}' +
                        '.vgt-card-actions{display:flex;gap:8px;margin:auto 14px 14px;}' +
                        '.vgt-card-actions .vgt-card-link{margin:0;flex:1 1 0;min-width:0;padding:0 8px;text-align:center;}' +
                        '.vgt-card-cart{flex-grow:1.6 !important;border:0;font-family:inherit;cursor:pointer;}' +
                        '.vgt-card-cart[data-state="busy"]{opacity:.7;cursor:progress;}' +
                        '.vgt-card-cart[data-state="done"]{background:var(--vgt-accent-soft);color:var(--vgt-accent-ink);box-shadow:inset 0 0 0 1px var(--vgt-accent-line);}' +
                        '.vgt-card-ghost{background:transparent;color:var(--vgt-text);box-shadow:inset 0 0 0 1px var(--vgt-border);}' +
                        // in-chat checkout card
                        '.vgt-checkout{max-width:min(320px,86vw);border:1px solid var(--vgt-border);border-radius:var(--vgt-r-bubble);background:var(--vgt-bg);' +
                        'box-shadow:var(--vgt-elev-1);padding:12px 14px 14px;animation:vgt-card-in .4s cubic-bezier(.2,.8,.3,1) both;}' +
                        '.vgt-co-head{display:flex;flex-direction:column;gap:2px;margin-bottom:8px;}' +
                        '.vgt-co-title{font-size:13px;font-weight:800;color:var(--vgt-text);}' +
                        '.vgt-co-host{font-size:12px;color:var(--vgt-muted);}' +
                        '.vgt-co-row{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-top:1px solid var(--vgt-border);font-size:13px;line-height:1.6;color:var(--vgt-text);}' +
                        '.vgt-co-label{min-width:0;overflow-wrap:anywhere;}' +
                        '.vgt-co-value{flex:0 0 auto;font-variant-numeric:tabular-nums;white-space:nowrap;}' +
                        '.vgt-co-muted{color:var(--vgt-muted);}' +
                        '.vgt-co-total{font-weight:800;font-size:15px;}' +
                        '.vgt-co-pay{display:flex;align-items:center;justify-content:center;min-height:46px;margin-top:10px;border-radius:var(--vgt-r-ctl);' +
                        'background:var(--vgt-accent);color:var(--vgt-on-accent);font-size:13px;font-weight:800;text-decoration:none;transition:opacity .18s,transform .15s;}' +
                        '.vgt-co-pay:hover{opacity:.92;transform:translateY(-1px);}' +
                        '.vgt-co-pay:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:2px;}' +
                        // payment-gateway card (bank card, exact amount, live state)
                        '.vgt-cardpay{max-width:min(320px,86vw);display:flex;flex-direction:column;gap:9px;border:1px solid var(--vgt-border);border-radius:var(--vgt-r-bubble);background:var(--vgt-bg);' +
                        'box-shadow:var(--vgt-elev-1);padding:12px;animation:vgt-card-in .4s cubic-bezier(.2,.8,.3,1) both;}' +
                        '.vgt-cp-head{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:13px;font-weight:800;color:var(--vgt-text);}' +
                        '.vgt-cp-tag{font-size:12px;font-weight:500;color:var(--vgt-muted);background:var(--vgt-surface);border-radius:999px;padding:2px 10px;}' +
                        '.vgt-cp-face{position:relative;overflow:hidden;aspect-ratio:1.586;border-radius:16px;padding:14px 16px;color:#fff;display:flex;flex-direction:column;justify-content:space-between;' +
                        'box-shadow:inset 0 1px 0 rgba(255,255,255,.18);}' +
                        '.vgt-cp-face[data-off="1"]{filter:grayscale(1);opacity:.6;}' +
                        '.vgt-cp-bank{display:flex;align-items:center;gap:8px;font-size:13px;font-weight:800;}' +
                        '.vgt-cp-bank img{width:28px;height:28px;flex:0 0 auto;}' +
                        '.vgt-cp-pan{direction:ltr;text-align:left;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:clamp(15px,5vw,19px);letter-spacing:.07em;font-variant-numeric:tabular-nums;white-space:nowrap;}' +
                        '.vgt-cp-holder{font-size:12px;min-height:1.5em;opacity:.92;}' +
                        '.vgt-cp-row{display:flex;align-items:center;justify-content:space-between;gap:8px;border:1px solid var(--vgt-border);border-radius:var(--vgt-r-ctl);padding:7px 8px 7px 11px;}' +
                        '[dir="rtl"] .vgt-cp-row{padding:7px 11px 7px 8px;}' +
                        '.vgt-cp-row small{display:block;font-size:12px;color:var(--vgt-muted);line-height:1.5;}' +
                        '.vgt-cp-row b{display:block;direction:ltr;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:15px;font-variant-numeric:tabular-nums;color:var(--vgt-text);white-space:nowrap;}' +
                        '.vgt-cp-copy{flex:0 0 auto;min-height:34px;padding:0 11px;border-radius:10px;border:1px solid var(--vgt-border);background:transparent;color:var(--vgt-text);font:inherit;font-size:12px;cursor:pointer;}' +
                        '.vgt-cp-copy[data-done="1"]{background:var(--vgt-accent-soft);color:var(--vgt-accent-ink);border-color:transparent;}' +
                        '.vgt-cp-note{font-size:12px;line-height:1.75;color:var(--vgt-muted);}' +
                        // The live state, in the same colours as the chat-link card (components/commerce/card-pay-view.tsx):
                        // amber with a live dot while waiting, red while checking or rejected, grey when closed.
                        '.vgt-cp-state{display:flex;align-items:center;justify-content:center;gap:8px;border-radius:var(--vgt-r-ctl);padding:10px 12px;text-align:center;font-size:13px;font-weight:500;background:var(--vgt-warn-soft);color:var(--vgt-warn);}' +
                        '.vgt-cp-state[data-s="CLAIMED"],.vgt-cp-state[data-s="FAILED"]{background:var(--vgt-danger-soft);color:var(--vgt-danger);}' +
                        '.vgt-cp-state[data-s="EXPIRED"],.vgt-cp-state[data-s="CANCELLED"]{background:var(--vgt-surface);color:var(--vgt-muted);}' +
                        '.vgt-cp-state[data-s="PAID"]{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap;}' +
                        '.vgt-cp-dot{position:relative;flex:0 0 auto;width:8px;height:8px;border-radius:999px;background:currentColor;}' +
                        '.vgt-cp-dot::before{content:"";position:absolute;inset:-4px;border-radius:999px;border:2px solid currentColor;opacity:0;animation:vgt-live 1.8s ease-out infinite;}' +
                        '@keyframes vgt-live{from{transform:scale(.5);opacity:.7;}to{transform:scale(1.5);opacity:0;}}' +
                        // Paid: a green panel takes the bank card's place, as on the chat link.
                        '.vgt-cp-paid{display:grid;justify-items:center;gap:6px;border-radius:var(--vgt-r-ctl);background:var(--vgt-ok-soft);padding:20px 12px;text-align:center;color:var(--vgt-ok);}' +
                        '.vgt-cp-paid i{display:grid;place-items:center;width:48px;height:48px;border-radius:999px;background:#059669;color:#fff;box-shadow:0 0 0 6px rgba(16,185,129,.15);}' +
                        '.vgt-cp-paid i svg{width:24px;height:24px;stroke-width:3;}' +
                        '.vgt-cp-paid b{margin-top:4px;font-size:15px;font-weight:800;}' +
                        '.vgt-cp-paid span{font-size:13px;line-height:1.7;opacity:.85;}' +
                        '.vgt-cp-paid em{font-style:normal;font-weight:700;direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums;}' +
                        // «پرداخت کردم»: an outline button that shows three minutes after the card, as on the payment page.
                        '.vgt-cp-claim{min-height:44px;padding:0 12px;border:1px solid var(--vgt-border-strong);border-radius:var(--vgt-r-ctl);background:transparent;color:var(--vgt-text);font:inherit;font-size:13px;font-weight:700;cursor:pointer;}' +
                        '.vgt-cp-claim:hover{background:var(--vgt-accent-soft);}' +
                        '.vgt-cp-claim[disabled]{opacity:.6;cursor:progress;}' +
                        '.vgt-cp-copy:focus-visible,.vgt-cp-claim:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:2px;}' +
                        // action chips under a bot reply — ≥44px touch height (11px*2 + ~22px line)
                        '.vgt-actions{display:flex;flex-wrap:wrap;gap:7px;animation:vgt-in .35s .1s ease both;}' +
                        '.vgt-action{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--vgt-border);cursor:pointer;' +
                        'background:var(--vgt-bg);color:var(--vgt-text);border-radius:999px;padding:11px 16px;font-family:inherit;' +
                        'font-size:13px;font-weight:600;transition:border-color .18s,background .18s,transform .15s;}' +
                        '.vgt-action:hover{border-color:var(--vgt-accent);color:var(--vgt-accent-ink);background:var(--vgt-accent-soft);transform:translateY(-1px);}' +
                        '.vgt-action svg{width:12px;height:12px;}' +
                        '.vgt-root.vgt-rtl .vgt-action svg{transform:scaleX(-1);}' +
                        // intro
                        '.vgt-intro{display:flex;flex-direction:column;align-items:center;text-align:center;gap:14px;margin:auto;padding:24px 12px;animation:vgt-in .35s ease both;}' +
                        '.vgt-intro-ava{width:64px;height:64px;border-radius:20px;display:flex;align-items:center;justify-content:center;' +
                        'background:linear-gradient(135deg,var(--vgt-accent-soft) 0%,transparent 140%);color:var(--vgt-accent);' +
                        'box-shadow:inset 0 0 0 1px var(--vgt-accent-line);}' +
                        '.vgt-intro-ava svg{width:32px;height:32px;}' +
                        '.vgt-intro-text{font-size:15px;font-weight:500;line-height:1.6;color:var(--vgt-text);max-width:290px;unicode-bidi:plaintext;}' +
                        // quick replies
                        '.vgt-qr{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;max-width:300px;}' +
                        '.vgt-qr .vgt-action{animation:vgt-in .35s ease both;}' +
                        '.vgt-qr .vgt-action:nth-child(2){animation-delay:.06s;}' +
                        '.vgt-qr .vgt-action:nth-child(3){animation-delay:.12s;}' +
                        '.vgt-qr .vgt-action:nth-child(4){animation-delay:.18s;}' +
                        // lead capture
                        '.vgt-lead{display:flex;flex:none;flex-direction:column;align-items:center;text-align:center;gap:28px;margin:auto;' +
                        'width:100%;max-width:360px;padding:8px 0;}' +
                        '.vgt-root.vgt-rtl .vgt-lead{direction:rtl;}' +
                        '.vgt-lead-content{display:flex;flex-direction:column;align-items:center;gap:16px;width:100%;}' +
                        '.vgt-lead-ava{width:52px;height:52px;border-radius:16px;display:flex;align-items:center;justify-content:center;' +
                        'background:var(--vgt-accent-soft);color:var(--vgt-accent);}' +
                        '.vgt-lead-ava svg{width:26px;height:26px;}' +
                        '.vgt-lead-copy{display:grid;gap:6px;width:100%;min-width:0;}' +
                        '.vgt-lead-text{font-size:13px;line-height:1.65;color:var(--vgt-text);unicode-bidi:plaintext;overflow-wrap:anywhere;}' +
                        '.vgt-lead-copy-compact{display:none;}' +
                        '.vgt-lead-required{font-size:12px;line-height:1.4;color:var(--vgt-muted);font-weight:600;}' +
                        '.vgt-lead-fields{width:100%;display:flex;flex-direction:column;gap:12px;text-align:start;}' +
                        // A visible label per field: a placeholder disappears with the first keystroke.
                        '.vgt-lead-field{display:grid;align-content:start;min-width:0;gap:5px;}' +
                        '.vgt-lead-label{display:block;font-size:13px;line-height:1.4;font-weight:600;color:var(--vgt-text);}' +
                        // font-size:16px prevents iOS Safari auto-zoom on focus (inputs <16px trigger it).
                        '.vgt-lead-input{width:100%;min-width:0;height:48px;border:1px solid var(--vgt-border);background:var(--vgt-bg);color:var(--vgt-text);' +
                        'border-radius:var(--vgt-r-input);padding:0 12px;font-family:inherit;font-size:16px;outline:none;transition:border-color .18s,box-shadow .18s;' +
                        'text-align:start;}' +
                        '.vgt-lead-input:focus{border-color:var(--vgt-focus-line);box-shadow:0 0 0 3px var(--vgt-accent-soft);}' +
                        '.vgt-lead-actions{display:grid;gap:4px;width:100%;}' +
                        '.vgt-lead-btn{min-height:48px;border:none;cursor:pointer;border-radius:var(--vgt-r-input);padding:0 11px;' +
                        'background:var(--vgt-accent);' +
                        'color:var(--vgt-on-accent);font-family:inherit;font-size:15px;font-weight:600;transition:background .15s,transform .15s,opacity .15s;}' +
                        '.vgt-lead-btn:hover:not(:disabled){background:var(--vgt-accent-deep);}.vgt-lead-btn:active{transform:scale(.99);}' +
                        '.vgt-lead-btn:disabled{opacity:.38;cursor:default;}' +
                        '.vgt-lead-skip{min-height:44px;border:none;background:transparent;cursor:pointer;color:var(--vgt-muted);' +
                        'font-family:inherit;font-size:12px;padding:0 6px;transition:color .15s;}' +
                        '.vgt-lead-skip:hover{color:var(--vgt-text);}' +
                        // Measure the form's available space, including in docked panels and above the keyboard.
                        '.vgt-lead-body{container-type:size;padding-block:8px;scroll-behavior:auto;}' +
                        '@container (max-height:455px){' +
                        '.vgt-lead{gap:16px;padding:4px 0;}' +
                        '.vgt-lead-content{gap:10px;}' +
                        '.vgt-lead-ava{width:40px;height:40px;border-radius:13px;}' +
                        '.vgt-lead-ava svg{width:22px;height:22px;}' +
                        '.vgt-lead-fields{gap:8px;}' +
                        '.vgt-lead-input,.vgt-lead-btn{height:44px;min-height:44px;}' +
                        '}' +
                        '@container (max-height:425px){' +
                        '.vgt-lead-ava{display:none;}' +
                        '}' +
                        '@container (max-height:365px){' +
                        '.vgt-lead{max-width:460px;}' +
                        '.vgt-lead-text{line-height:1.5;}' +
                        '}' +
                        '@container (min-width:240px) and (max-height:365px){' +
                        '.vgt-lead-actions.vgt-lead-actions-optional{grid-template-columns:minmax(0,1fr) auto;gap:10px;}' +
                        '}' +
                        '@container (max-height:310px){' +
                        '.vgt-lead-copy.vgt-lead-default{display:none;}' +
                        '.vgt-lead-copy-compact{display:block;}' +
                        '.vgt-lead{gap:14px;padding-top:0;}' +
                        '.vgt-lead-content{gap:8px;}' +
                        '.vgt-lead-copy{gap:2px;}' +
                        '.vgt-lead-text{line-height:1.4;}' +
                        '.vgt-lead-fields{gap:6px;}' +
                        '.vgt-lead-field{gap:3px;}' +
                        '}' +
                        // markdown rendering inside bot bubbles
                        '.vgt-msg strong,.vgt-msg b{font-weight:700;}' +
                        '.vgt-msg em,.vgt-msg i{font-style:italic;}' +
                        '.vgt-msg code{background:var(--vgt-bg);border:1px solid var(--vgt-border);border-radius:4px;padding:1px 5px;font-family:monospace;font-size:.88em;}' +
                        '.vgt-msg ul,.vgt-msg ol{margin:4px 0;padding-inline-start:20px;}' +
                        '.vgt-msg li{margin:2px 0;}' +
                        '.vgt-msg.vgt-bot ul,.vgt-msg.vgt-bot ol{white-space:normal;}' +
                        // typing
                        // Same rhythm as the panel and chat link: a compact bot bubble
                        // with three 7px dots (1.2s wave, 2px lift), no text inside; a
                        // quiet note appears under it only when the reply takes long.
                        '.vgt-typing-wrap{align-self:flex-start;display:flex;flex-direction:column;align-items:flex-start;gap:4px;max-width:84%;' +
                        'animation:vgt-typing-in .18s cubic-bezier(.23,1,.32,1) both;}' +
                        '.vgt-typing-wrap .vgt-msg.vgt-typing{display:flex!important;align-items:center;max-width:none;padding:14px 16px;animation:none;}' +
                        '.vgt-typing-dots{display:flex;direction:ltr;align-items:center;gap:4px;height:16px;color:var(--vgt-accent);}' +
                        '.vgt-typing-dot{width:7px;height:7px;border-radius:50%;background:currentColor;opacity:.32;animation:vgt-typing-wave 1.2s cubic-bezier(.45,0,.2,1) infinite;}' +
                        '.vgt-typing-dot:nth-child(2){animation-delay:.15s;}.vgt-typing-dot:nth-child(3){animation-delay:.3s;}' +
                        '.vgt-typing-note{padding:0 4px;color:var(--vgt-muted);font-size:12px;line-height:20px;animation:vgt-typing-note-in .4s cubic-bezier(.2,.7,.3,1) both;}' +
                        // input
                        '.vgt-foot{padding:10px 12px;border-top:1px solid var(--vgt-border);background:var(--vgt-bg);}' +
                        // Composer pill. The geometry MUST stay in sync with
                        // COMPOSER_GEOMETRY in components/chat/chat-composer.tsx — the
                        // React composer every in-app surface uses. This file can't
                        // import it (vanilla JS, zero deps), so the numbers are mirrored
                        // by hand: 40px send button, 40/132px textarea, 1.5rem radius,
                        // 8px gap between the textarea and the button.
                        '.vgt-inputwrap{position:relative;display:flex;align-items:flex-end;gap:8px;background:var(--vgt-surface);' +
                        'border:1.5px solid var(--vgt-border);border-radius:var(--vgt-r-pill);padding:6px 8px;' +
                        'transition:border-color .18s,box-shadow .18s,background .18s;}' +
                        '.vgt-inputwrap:focus-within{border-color:var(--vgt-focus-line);box-shadow:0 0 0 3px var(--vgt-accent-soft);background:var(--vgt-bg);}' +
                        // row-reverse inside the RTL panel lays the children out
                        // left-to-right, which keeps the send button on the visual RIGHT
                        // in every language — the same guarantee the React composer gets
                        // from pinning its control row to dir="ltr".
                        '.vgt-root.vgt-rtl .vgt-inputwrap{flex-direction:row-reverse;}' +
                        // font-size:16px — see .vgt-lead-input (iOS auto-zoom guard).
                        // 16px text on a 24px line + 8px padding = the 40px min height,
                        // so the pill never jumps between empty and one line of text.
                        '.vgt-input{flex:1;background:transparent;border:none;outline:none;resize:none;color:var(--vgt-text);font-family:inherit;' +
                        'font-size:16px;line-height:1.5;max-height:132px;min-height:40px;padding:8px;margin:0;}' +
                        '.vgt-input::placeholder{color:var(--vgt-muted);opacity:1;}' +
                        // Send button: a flat 40px circle sitting inside the pill,
                        // bottom-aligned with the textarea once it grows. flex-shrink:0
                        // keeps it from squishing. No box-shadow.
                        // `!important` is intentional here. This is third-party embed CSS,
                        // and host themes commonly ship broad rules such as
                        // `button:hover { border-radius: 5px }` after their component CSS.
                        // Without an isolated radius the circular control turns square on
                        // hover (observed on haftmin.shop). Keep the reset limited to the
                        // send control instead of disturbing every button on the host page.
                        '.vgt-root .vgt-send{appearance:none;flex:0 0 40px;width:40px;height:40px;min-width:40px;max-width:40px;' +
                        'margin:0;padding:0;border:0;border-radius:50%!important;cursor:pointer;overflow:hidden;' +
                        'background:var(--vgt-accent);' +
                        'color:var(--vgt-on-accent);display:flex;align-items:center;justify-content:center;flex-shrink:0;' +
                        'transition:transform .15s ease,opacity .15s,background .15s;}' +
                        '.vgt-root .vgt-send:hover:not(:disabled){border-radius:50%!important;background:var(--vgt-accent-deep);}' +
                        '.vgt-root .vgt-send:active:not(:disabled){transform:scale(.94);}' +
                        '.vgt-root .vgt-send:focus-visible{outline:2px solid var(--vgt-focus);outline-offset:2px;}' +
                        // Disabled covers both "nothing typed yet" and "reply streaming".
                        // Do not fade the entire button: that blends the white arrow into
                        // the panel background and makes the send affordance disappear.
                        '.vgt-root .vgt-send:disabled{opacity:1;cursor:not-allowed;transform:none;' +
                        'background:var(--vgt-accent-soft);color:var(--vgt-accent-ink);}' +
                        // stroke-width here overrides the 2 that svg() writes as an
                        // attribute, matching the shared button's 2.5 arrow.
                        // Explicit paint/display values protect the icon from generic host
                        // rules such as `button svg { fill: currentColor; width: 1em }`.
                        '.vgt-root .vgt-send svg{width:18px;height:18px;flex:none;' +
                        'fill:none;stroke:currentColor;stroke-width:2.5;opacity:1;pointer-events:none;}' +
                        // While streaming, the arrow is swapped for a spinner.
                        '.vgt-send .vgt-send-spin{display:none!important;animation:vgt-spin .9s linear infinite;}' +
                        '.vgt-send.vgt-busy .vgt-send-arrow{display:none!important;}' +
                        '.vgt-send.vgt-busy .vgt-send-spin{display:block!important;}' +
                        // G-6 voice (design option A): with nothing typed the main button is
                        // a mic; while recording it keeps the accent with an arrow and a thin
                        // ring that fills toward the time limit, and the recording bar
                        // (cancel | dot + clock | symmetric wave) takes the textarea's place.
                        '.vgt-send .vgt-send-mic{display:none!important;}' +
                        '.vgt-send.vgt-mic:not(.vgt-busy) .vgt-send-arrow{display:none!important;}' +
                        '.vgt-send.vgt-mic:not(.vgt-busy):not(.vgt-rec) .vgt-send-mic{display:block!important;}' +
                        '.vgt-root .vgt-send.vgt-rec{position:relative;overflow:visible;}' +
                        '.vgt-root .vgt-send svg.vgt-ring{display:none;position:absolute;top:-4px;left:-4px;width:calc(100% + 8px);height:calc(100% + 8px);' +
                        'transform:rotate(-90deg);overflow:visible;}' +
                        '.vgt-root .vgt-send.vgt-rec svg.vgt-ring{display:block!important;}' +
                        '.vgt-root .vgt-ring circle{fill:none;stroke-width:2;vector-effect:non-scaling-stroke;}' +
                        '.vgt-root .vgt-ring .vgt-ring-track{stroke:var(--vgt-accent-soft);}' +
                        '.vgt-root .vgt-ring .vgt-ring-bar{stroke:var(--vgt-accent-ink);stroke-linecap:round;stroke-dasharray:100;stroke-dashoffset:100;transition:stroke-dashoffset .3s linear;}' +
                        '.vgt-recbar{display:none;flex:1;min-width:0;min-height:40px;align-items:center;gap:8px;padding:0 2px;color:var(--vgt-text);font-size:15px;}' +
                        '.vgt-inputwrap.vgt-recording .vgt-input{display:none;}' +
                        // RTL reverses the input row; reverse the bar too so cancel stays on the far side from send.
                        '.vgt-root.vgt-rtl .vgt-recbar{flex-direction:row-reverse;}' +
                        '.vgt-inputwrap.vgt-recording .vgt-recbar{display:flex;}' +
                        '.vgt-recdot{width:9px;height:9px;border-radius:50%;background:#dc2626;flex:none;animation:vgt-recpulse 1.2s ease-in-out infinite;}' +
                        '@keyframes vgt-recpulse{50%{opacity:.35;}}' +
                        '.vgt-rectime{min-width:34px;font-weight:700;font-variant-numeric:tabular-nums;direction:ltr;}' +
                        // Silence is a row of round 3px dots; louder bars grow and darken (--l, 0–1).
                        '.vgt-wave{flex:1;min-width:0;height:28px;display:flex;align-items:center;justify-content:center;gap:3px;overflow:hidden;direction:ltr;color:var(--vgt-accent-ink);}' +
                        '.vgt-wbar{width:3px;flex:none;border-radius:3px;background:currentColor;height:calc(3px + var(--l,0) * 22px);opacity:calc(.3 + var(--l,0) * 2.4);transition:height 90ms linear,opacity 90ms linear;}' +
                        // Nothing heard: the dots breathe from the middle outward.
                        '.vgt-wave.vgt-silent .vgt-wbar{animation:vgt-breathe 1.8s ease-in-out infinite;animation-delay:calc(var(--i,0) * 90ms - 1.8s);}' +
                        '@keyframes vgt-breathe{0%,100%{opacity:.25;transform:scale(1);}50%{opacity:.8;transform:scale(1.35);}}' +
                        // After sending a voice question: its words are on the way.
                        '.vgt-transline{display:none;flex:1;min-width:0;min-height:40px;align-items:center;gap:8px;padding:0 10px;color:var(--vgt-muted);font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;}' +
                        '.vgt-inputwrap.vgt-transcribing .vgt-input{display:none;}' +
                        '.vgt-inputwrap.vgt-transcribing .vgt-transline{display:flex;}' +
                        '.vgt-root .vgt-transline svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2;stroke-linejoin:round;}' +
                        '.vgt-shim{background:linear-gradient(90deg,currentColor 0%,currentColor 40%,var(--vgt-text) 50%,currentColor 60%,currentColor 100%);background-size:250% 100%;' +
                        '-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;animation:vgt-shim 1.8s linear infinite;}' +
                        '@keyframes vgt-shim{from{background-position:100% 0;}to{background-position:-150% 0;}}' +
                        // Voice failure capsule (owner's pick P2, same as the React composer): a dark
                        // one-line pill springs out of the send button and folds back into it.
                        '.vgt-island{position:absolute;right:4px;bottom:calc(100% + 10px);z-index:6;display:flex;align-items:center;gap:6px;height:40px;' +
                        'max-width:calc(100% - 8px);padding:0 6px;border-radius:999px;background:rgba(17,17,17,.94);color:#fff;direction:ltr;' +
                        'box-shadow:0 12px 30px -12px rgba(0,0,0,.55),inset 0 0 0 1px rgba(255,255,255,.08);transform-origin:right center;' +
                        'animation:vgt-island-in 460ms cubic-bezier(.34,1.45,.64,1) both;}' +
                        '.vgt-island.vgt-out{animation:vgt-island-out 240ms cubic-bezier(.4,0,.2,1) forwards;}' +
                        '.vgt-island-text{min-width:0;padding:0 6px;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;' +
                        'animation:vgt-island-text 260ms 140ms cubic-bezier(.23,1,.32,1) both;}' +
                        '.vgt-island-ic{width:28px;height:28px;flex:none;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(255,255,255,.14);}' +
                        '.vgt-root .vgt-island-ic svg{width:15px;height:15px;flex:none;fill:none;stroke:currentColor;stroke-width:2.25;stroke-linecap:round;stroke-linejoin:round;}' +
                        '.vgt-root .vgt-island-btn{appearance:none;flex:none;margin:0;border:0;height:28px;padding:0 12px;border-radius:999px!important;' +
                        'background:#fff;color:#111;font-family:inherit;font-size:13px;font-weight:700;cursor:pointer;}' +
                        '.vgt-root .vgt-island-x{appearance:none;flex:none;margin:0;border:0;width:28px;height:28px;padding:0;border-radius:50%!important;' +
                        'background:transparent;color:rgba(255,255,255,.65);display:flex;align-items:center;justify-content:center;cursor:pointer;}' +
                        '.vgt-root .vgt-island-x svg{width:16px;height:16px;flex:none;fill:none;stroke:currentColor;stroke-width:2.25;stroke-linecap:round;}' +
                        '@keyframes vgt-island-in{from{opacity:0;transform:translateY(8px) scale(.6);}}' +
                        '@keyframes vgt-island-out{to{opacity:0;transform:translateY(8px) scale(.6);}}' +
                        '@keyframes vgt-island-text{from{opacity:0;transform:translateX(6px);}}' +
                        '.vgt-root .vgt-reccancel{appearance:none;flex:0 0 40px;width:40px;height:40px;margin:0;padding:0;border:0;display:flex;align-items:center;justify-content:center;' +
                        'background:var(--vgt-accent-soft);color:var(--vgt-muted);cursor:pointer;border-radius:50%!important;transition:background .15s,color .15s;}' +
                        '.vgt-root .vgt-reccancel svg{width:18px;height:18px;flex:none;fill:none;stroke:currentColor;stroke-width:2;}' +
                        '.vgt-root .vgt-reccancel:hover{color:var(--vgt-danger);background:var(--vgt-danger-soft);}' +
                        '.vgt-root .vgt-msg svg.vgt-voice-ic{display:inline-block!important;width:13px;height:13px;vertical-align:-2px;margin-inline-end:5px;opacity:.75;}' +
                        // direction:ltr forces "Powered by Vigent" left-to-right even
                        // on RTL (Persian) pages, so the brand reads naturally instead
                        // of appearing as "Vigent by Powered".
                        '.vgt-brand{text-align:center;font-size:12px;color:var(--vgt-muted);padding-top:8px;direction:ltr;}' +
                        '.vgt-brand a{color:var(--vgt-muted);text-decoration:none;font-weight:600;letter-spacing:.2px;}' +
                        // teaser (auto-greet)
                        '.vgt-teaser{position:absolute;bottom:76px;width:max-content;max-width:260px;background:var(--vgt-bg);color:var(--vgt-text);' +
                        'border:1px solid var(--vgt-border);border-radius:16px;padding:13px 15px;padding-inline-end:36px;font-size:13px;line-height:1.6;text-align:start;cursor:pointer;' +
                        'box-shadow:var(--vgt-elev-2);animation:vgt-teaser-in var(--vgt-motion-surface) var(--vgt-ease) both;' +
                        'transition:transform var(--vgt-motion-control) var(--vgt-ease);}' +
                        '.vgt-teaser:hover{transform:translateY(-2px);}' +
                        '.vgt-root.vgt-right .vgt-teaser{right:4px;}.vgt-root.vgt-left .vgt-teaser{left:4px;}' +
                        '.vgt-root.vgt-rtl .vgt-teaser{direction:rtl;}' +
                        // 32px touch target (was 20px) — teaser close is a frequent tap on mobile.
                        '.vgt-teaser-x{position:absolute;top:4px;inset-inline-end:4px;width:32px;height:32px;border-radius:50%;border:none;' +
                        'background:transparent;color:var(--vgt-muted);cursor:pointer;display:flex;align-items:center;justify-content:center;' +
                        'transition:background .15s,color .15s;}' +
                        '.vgt-teaser-x:hover{background:var(--vgt-surface);color:var(--vgt-text);}' +
                        '.vgt-teaser-x svg{width:11px;height:11px;}' +
                        // keyframes
                        '@keyframes vgt-in{from{opacity:0;transform:translateY(8px);}to{opacity:1;transform:translateY(0);}}' +
                        '@keyframes vgt-card-in{from{opacity:0;transform:translateY(10px) scale(.97);}to{opacity:1;transform:translateY(0) scale(1);}}' +
                        '@keyframes vgt-teaser-in{from{opacity:0;transform:translateY(12px) scale(.92);}to{opacity:1;transform:translateY(0) scale(1);}}' +
                        '@keyframes vgt-bounce{0%,60%,100%{transform:translateY(0);opacity:.5;}30%{transform:translateY(-5px);opacity:1;}}' +
                        '@keyframes vgt-typing-in{from{opacity:0;transform:translateY(5px) scale(.98);}to{opacity:1;transform:translateY(0) scale(1);}}' +
                        '@keyframes vgt-typing-wave{0%,60%,100%{transform:translateY(0) scale(.86);opacity:.3;}30%{transform:translateY(-2px) scale(1);opacity:1;}}' +
                        '@keyframes vgt-typing-note-in{from{opacity:0;transform:translateY(-3px);}to{opacity:1;transform:none;}}' +
                        '@keyframes vgt-ping{0%{box-shadow:0 0 0 0 rgba(16,185,129,.55);}70%{box-shadow:0 0 0 7px rgba(16,185,129,0);}100%{box-shadow:0 0 0 0 rgba(16,185,129,0);}}' +
                        '@keyframes vgt-float{0%,100%{transform:translateY(0);}50%{transform:translateY(-5px);}}' +
                        '@keyframes vgt-spin{to{transform:rotate(360deg);}}' +
                        // ---- Reply-to (quote) UI ----
                        // Bubble wrapper holds the optional quote block + bubble + reply button.
                        '.vgt-bubble-wrap{position:relative;display:flex;flex-direction:column;gap:3px;max-width:84%;animation:vgt-in .28s cubic-bezier(.2,.7,.3,1) both;}' +
                        '.vgt-bubble-wrap.vgt-user{align-self:flex-end;align-items:flex-end;}' +
                        // Ticks under the visitor's own message: one = it reached us,
                        // two = the assistant (or the person it was handed to) read it.
                        '.vgt-ticks{display:inline-flex;margin:-1px 4px 0;color:var(--vgt-muted);line-height:0;}' +
                        '.vgt-ticks svg{width:15px;height:15px;}' +
                        '.vgt-ticks.vgt-seen{color:var(--vgt-accent-ink);}' +
                        '.vgt-bubble-wrap.vgt-bot{align-self:flex-start;align-items:flex-start;}' +
                        // Override .vgt-msg max-width:84% so the bubble fills its wrapper.
                        '.vgt-bubble-wrap .vgt-msg{max-width:100%;animation:none;}' +
                        '.vgt-backdrop{position:fixed;inset:0;background:rgba(17,17,17,.24);display:none;z-index:0;touch-action:none;}' +
                        '@media (max-width:768px){' +
                        // Phones and small tablets: touch sizing. Whether the panel is the
                        // full-screen sheet or the docked tablet panel is decided by the two
                        // narrower blocks below.
                        // Let each host site clear its own fixed bottom navigation.
                        // The extra offset applies only to the closed launcher; the
                        // open panel/backdrop remain fixed to the full viewport.
                        '.vgt-root{bottom:calc(max(16px,env(safe-area-inset-bottom)) + var(--vgt-mobile-bottom-offset,0px));}' +
                        // Make the close button bigger and always visible.
                        '.vgt-close{padding:10px!important;min-width:44px!important;min-height:44px!important;' +
                        'display:flex!important;align-items:center!important;justify-content:center!important;}' +
                        '.vgt-close svg{width:22px!important;height:22px!important;}' +
                        '.vgt-hbtn svg{width:21px;height:21px;}' +
                        // Slightly larger touch targets for action chips.
                        '.vgt-action{padding:12px 18px!important;font-size:13px!important;}' +
                        // Product-rail controls follow the same touch-target rule.
                        '.vgt-rail-btn{width:40px!important;height:40px!important;}' +
                        '.vgt-rail-toggle{min-height:40px!important;padding:0 13px!important;font-size:12px!important;}' +
                        '.vgt-rail-shell{width:100%!important;}' +
                        // Messages use a bit more of the width.
                        '.vgt-msg,.vgt-bubble-wrap,.vgt-group .vgt-msg{max-width:88%!important;}' +
                        // Cards can stretch wider on narrow screens.
                        '.vgt-card{width:min(76vw,252px)!important;flex-basis:min(76vw,252px)!important;}' +
                        // Keep the chat intro reachable when the keyboard opens.
                        '.vgt-intro{flex:1 1 auto!important;margin:0!important;' +
                        'justify-content:flex-start!important;overflow-y:auto!important;' +
                        'padding-top:20px!important;}' +
                        // Send control reaches the 44px touch target on phones and small tablets.
                        '.vgt-root .vgt-send{flex:0 0 44px;width:44px;height:44px;min-width:44px;max-width:44px;}' +
                        '.vgt-intro-ava{width:52px!important;height:52px!important;}' +
                        '.vgt-intro-ava svg{width:26px!important;height:26px!important;}' +
                        // Instant (non-smooth) scrolling — smooth-scrolling on every SSE
                        // delta while streaming feels laggy on phone browsers.
                        '.vgt-body{scroll-behavior:auto!important;}' +
                        // Teaser: never wider than the screen; bigger close target.
                        '.vgt-teaser{max-width:calc(100vw - 40px)!important;padding-inline-end:44px!important;}' +
                        '.vgt-teaser-x{width:38px!important;height:38px!important;}' +
                        '}' +
                        // ── PHONES: FULL-SCREEN SHEET ─────────────────────────────
                        // On phones the chat panel becomes a full-screen sheet.
                        // We use position:fixed with ALL
                        // FOUR sides pinned to 0 and NO explicit height, so the panel fills
                        // whatever is between top and bottom — the full viewport when the
                        // keyboard is closed, and the visible area above the keyboard when
                        // applyViewportHeight() adjusts `bottom`. We deliberately do NOT
                        // use height:100vh/100dvh here: an explicit height + top:0 +
                        // bottom:0 conflicts (height wins, bottom is ignored) and leaves
                        // the host site showing under the panel.
                        '@media ' + SHEET_QUERY + '{' +
                        '.vgt-panel{position:fixed!important;z-index:1;' +
                        'top:0!important;left:0!important;right:0!important;bottom:0!important;' +
                        'width:100vw!important;max-width:100vw!important;' +
                        'height:auto!important;max-height:none!important;' +
                        'border-radius:0!important;border:none!important;box-shadow:none!important;' +
                        'opacity:1;transform:translateY(100%);visibility:hidden;' +
                        'transition:transform var(--vgt-motion-surface) cubic-bezier(.32,.72,0,1),visibility 0s var(--vgt-motion-surface);}' +
                        '.vgt-panel.vgt-show{transform:translateY(0);visibility:visible;transition-delay:0s;}' +
                        // Header: respect the notch / Dynamic Island and side safe-areas.
                        '.vgt-head{padding-top:max(12px,env(safe-area-inset-top))!important;' +
                        'padding-left:max(16px,env(safe-area-inset-left))!important;' +
                        'padding-right:max(16px,env(safe-area-inset-right))!important;' +
                        'min-height:56px!important;}' +
                        // Body fills the available space; respect side safe-areas.
                        '.vgt-body{flex:1!important;min-height:0!important;' +
                        'padding-left:max(16px,env(safe-area-inset-left))!important;' +
                        'padding-right:max(16px,env(safe-area-inset-right))!important;}' +
                        // Keep the form scrollable in short viewports, with its actions at the bottom when there is room.
                        '.vgt-lead{flex:1 0 auto;gap:20px;padding-bottom:max(8px,env(safe-area-inset-bottom,0px));}' +
                        '.vgt-lead-content{margin-block:auto;}' +
                        // Footer clears the home indicator and side safe-areas.
                        '.vgt-foot{padding-bottom:max(10px,env(safe-area-inset-bottom))!important;' +
                        'padding-left:max(14px,env(safe-area-inset-left))!important;' +
                        'padding-right:max(14px,env(safe-area-inset-right))!important;}' +
                        // Hide the launcher while the full-screen panel is open so it
                        // doesn't float over the conversation.
                        '.vgt-root.vgt-open .vgt-launcher{display:none!important;}' +
                        '.vgt-backdrop{display:block;opacity:0;pointer-events:none;transition:opacity var(--vgt-motion-surface) ease;}' +
                        '.vgt-root.vgt-open .vgt-backdrop{opacity:1;pointer-events:auto;}' +
                        '}' +
                        '@media (max-height:420px){' +
                        '.vgt-head{padding-top:max(6px,env(safe-area-inset-top))!important;padding-bottom:6px;}' +
                        '.vgt-lead-body{padding-block:5px;}' +
                        '}' +
                        '@media (max-width:340px){' +
                        '.vgt-head{gap:8px;padding-left:max(8px,env(safe-area-inset-left))!important;' +
                        'padding-right:max(8px,env(safe-area-inset-right))!important;}' +
                        '.vgt-ava{width:38px;height:38px;flex-basis:38px;}' +
                        '.vgt-head-title{font-size:13px;white-space:normal;display:-webkit-box;' +
                        '-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow-wrap:anywhere;}' +
                        '.vgt-body{padding-left:max(12px,env(safe-area-inset-left))!important;' +
                        'padding-right:max(12px,env(safe-area-inset-right))!important;}' +
                        '}' +
                        // ── TABLETS: DOCKED PANEL ─────────────────────────────────
                        // From 601px to 1024px a full-screen sheet wastes the screen (675px
                        // bubbles on a portrait iPad) and the 620px desktop panel floats in
                        // a corner. The panel is docked instead: 420px wide, full height
                        // above the launcher, which stays visible as the close control.
                        // MUST stay in sync with isDocked().
                        '@media (min-width:601px) and (max-width:1024px){' +
                        '.vgt-panel{position:fixed;top:max(16px,env(safe-area-inset-top));' +
                        'bottom:calc(max(16px,env(safe-area-inset-bottom)) + 74px);' +
                        'width:420px;max-width:calc(100vw - 40px);height:auto;max-height:none;}' +
                        '.vgt-root.vgt-right .vgt-panel{right:max(20px,env(safe-area-inset-right));left:auto;}' +
                        '.vgt-root.vgt-left .vgt-panel{left:max(20px,env(safe-area-inset-left));right:auto;}' +
                        '}' +
                        // Below 769px the launcher also clears the host's bottom navigation,
                        // so the docked panel has to sit above that same offset.
                        '@media (min-width:601px) and (max-width:768px){' +
                        '.vgt-panel{bottom:calc(max(16px,env(safe-area-inset-bottom)) + 74px + var(--vgt-mobile-bottom-offset,0px));}' +
                        '}' +
                        '@media (prefers-reduced-motion:reduce){.vgt-root *,.vgt-root{animation:none!important;transition:none!important;}.vgt-typing-dot{opacity:.55!important;}.vgt-typing-dot:nth-child(2){opacity:.75!important;}}'
                var st = document.createElement('style')
                st.id = 'vgt-styles'
                st.textContent = css
                appendWidgetAsset(st)
        }

        // ---- Build DOM ----
        injectStyles()
        var root = el('div', 'vgt-root')
        root.style.setProperty('--vgt-mobile-bottom-offset', mobileBottomOffset + 'px')
        // Solid backdrop — sits behind the panel, covers the full viewport on
        // mobile so the host site is never visible through gaps or during the
        // keyboard open transition. On desktop it stays hidden (display:none).
        var backdrop = el('div', 'vgt-backdrop')
        // Swallow touch panning on the backdrop so the host page can never
        // scroll behind the full-screen mobile sheet (iOS scroll-chaining).
        backdrop.addEventListener(
                'touchmove',
                function (e) {
                        e.preventDefault()
                },
                { passive: false },
        )
        var panel = el('div', 'vgt-panel')
        panel.setAttribute('role', 'dialog')
        panel.setAttribute('aria-label', 'chat')
        panel.setAttribute('inert', '')

        var head = el('div', 'vgt-head')
        var ava = el('div', 'vgt-ava')
        var headMeta = el('div', 'vgt-head-meta')
        var headTitle = el('div', 'vgt-head-title')
        var headSub = el('div', 'vgt-head-sub')
        headMeta.appendChild(headTitle)
        headMeta.appendChild(headSub)
        var closeBtn = el('button', 'vgt-close', svg('close'))
        closeBtn.setAttribute('aria-label', 'close')
        // Recent chats ↔ back to the chat. Hidden until this browser has a
        // saved chat, so a first-time visitor sees only the conversation.
        var historyBtn = el('button', 'vgt-hbtn', svg('history', 'vgt-i-hist') + svg('arrow', 'vgt-i-back'))
        historyBtn.type = 'button'
        historyBtn.hidden = true
        head.appendChild(ava)
        head.appendChild(headMeta)
        head.appendChild(historyBtn)
        head.appendChild(closeBtn)

        var recentPanel = el('section', 'vgt-recent')

        var body = el('div', 'vgt-body')

        var foot = el('div', 'vgt-foot')
        var inputWrap = el('div', 'vgt-inputwrap')
        var input = el('textarea', 'vgt-input')
        input.rows = 1
        // Mobile keyboards: label the return key "send" — matches the existing
        // Enter-to-send behavior in the keydown handler below.
        input.setAttribute('enterkeyhint', 'send')
        // Both icons ship in the button; CSS shows the arrow or the spinner
        // depending on the .vgt-busy class (see updateSendState).
        var sendBtn = el(
                'button',
                'vgt-send',
                svg('arrowUp', 'vgt-send-arrow') + svg('spinner', 'vgt-send-spin') +
                        svg('mic', 'vgt-send-mic') +
                        '<svg class="vgt-ring" viewBox="0 0 100 100" aria-hidden="true">' +
                        '<circle class="vgt-ring-track" cx="50" cy="50" r="49"/>' +
                        '<circle class="vgt-ring-bar" cx="50" cy="50" r="49" pathLength="100"/></svg>',
        )
        var recRing = sendBtn.querySelector('.vgt-ring-bar')
        sendBtn.setAttribute('aria-label', 'send')
        // Recording bar (G-6): replaces the textarea while the mic is live:
        // cancel on the far side from send, then dot + clock, then the wave.
        var recBar = el('div', 'vgt-recbar')
        var recTime = el('span', 'vgt-rectime', '0:00')
        var recCancel = el('button', 'vgt-reccancel', svg('close'))
        recCancel.type = 'button'
        var recWave = el('span', 'vgt-wave vgt-silent')
        recWave.setAttribute('aria-hidden', 'true')
        var REC_BARS = 22
        var recBars = []
        for (var rb = 0; rb < REC_BARS; rb++) {
                var bar = recWave.appendChild(el('span', 'vgt-wbar'))
                bar.style.setProperty('--i', String(Math.abs(rb - (REC_BARS - 1) / 2)))
                recBars.push(bar)
        }
        recBar.appendChild(recCancel)
        recBar.appendChild(el('span', 'vgt-recdot'))
        recBar.appendChild(recTime)
        recBar.appendChild(recWave)
        var transLine = el(
                'div',
                'vgt-transline',
                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
        )
        transLine.setAttribute('role', 'status')
        var transText = transLine.appendChild(el('span', 'vgt-shim'))
        inputWrap.appendChild(input)
        inputWrap.appendChild(recBar)
        inputWrap.appendChild(transLine)
        inputWrap.appendChild(sendBtn)
        foot.appendChild(inputWrap)
        foot.appendChild(
                el(
                        'div',
                        'vgt-brand',
                        'Powered by <a href="https://vigent.ir" target="_blank" rel="noopener">Vigent</a>',
                ),
        )

        panel.appendChild(head)
        panel.appendChild(recentPanel)
        panel.appendChild(body)
        panel.appendChild(foot)

        var launcher = el('button', 'vgt-launcher')
        launcher.setAttribute('aria-label', 'open chat')
        launcher.setAttribute('aria-expanded', 'false')
        var launcherIco = el(
                'span',
                'vgt-launcher-ico',
                svg('chat', 'vgt-l-main') + svg('close', 'vgt-l-close'),
        )
        launcher.appendChild(launcherIco)

        // Backdrop first (lowest in DOM order → paints behind panel & launcher)
        root.appendChild(backdrop)
        root.appendChild(panel)
        root.appendChild(launcher)

        // ---- Apply config ----
        function resolveCornerRadii() {
                if (config.cornerRadius > 0) {
                        return [
                                Math.min(32, config.cornerRadius + 6) + 'px',
                                config.cornerRadius + 'px',
                                Math.max(8, config.cornerRadius - 2) + 'px',
                        ]
                }
                if (config.corners === 'round') return ['28px', '20px', '24px']
                if (config.corners === 'sharp') return ['12px', '9px', '11px']
                return ['22px', '17px', '18px']
        }

        function applyConfig() {
                var dark = config.theme !== 'light'
                var accent = config.primaryColor || '#0F0F10'
                var onAccent = contrast(accent)
                var s = root.style
                s.setProperty('--vgt-accent', accent)
                s.setProperty('--vgt-accent-deep', shade(accent, -0.22))
                s.setProperty('--vgt-on-accent', onAccent)
                s.setProperty('--vgt-accent-soft', soft(accent, 0.13))
                s.setProperty('--vgt-accent-line', soft(accent, 0.3))
                // Accent used as *text/ink* on the panel surface: a very light accent on the
                // light theme (or very dark accent on the dark theme) is illegible — fall
                // back to the regular text color in that case.
                var accentIsLight = contrast(accent) === '#000000'
                s.setProperty(
                        '--vgt-accent-ink',
                        dark ? (accentIsLight ? accent : '#f3f4f6') : accentIsLight ? '#1a1a1e' : accent,
                )
                s.setProperty('--vgt-accent-shadow', soft(accent, dark ? 0.5 : 0.4))
                // Focus ring colour is the app's own focus token (#0a84ff), so it stays
                // visible on dark themes where a black accent would disappear.
                s.setProperty('--vgt-focus', '#0a84ff')
                // The composer and lead fields mark "typing here" in the brand's
                // own ink instead: the same resolved ink as --vgt-accent-ink, so it
                // stays visible when a black accent meets the dark theme.
                var inkHex = dark ? (accentIsLight ? accent : '#f3f4f6') : accentIsLight ? '#1a1a1e' : accent
                s.setProperty('--vgt-focus-line', soft(inkHex, 0.6))
                // Error colours per theme: the light-theme red is ~3:1 on dark panels.
                s.setProperty('--vgt-danger', dark ? '#fecaca' : '#b91c1c')
                s.setProperty('--vgt-danger-soft', dark ? 'rgba(239,68,68,.16)' : 'rgba(239,68,68,.12)')
                s.setProperty('--vgt-danger-line', dark ? 'rgba(248,113,113,.36)' : 'rgba(239,68,68,.3)')
                // Payment states (the chat-link card's amber and green), per theme.
                s.setProperty('--vgt-warn', dark ? '#fcd34d' : '#92400e')
                s.setProperty('--vgt-warn-soft', dark ? 'rgba(245,158,11,.14)' : '#fffbeb')
                s.setProperty('--vgt-ok', dark ? '#6ee7b7' : '#065f46')
                s.setProperty('--vgt-ok-soft', dark ? 'rgba(16,185,129,.14)' : '#ecfdf5')
                // Elevation: resting cards / floating surfaces, one neutral tint.
                s.setProperty('--vgt-elev-1', '0 1px 2px rgba(17,17,17,.06)')
                s.setProperty('--vgt-elev-2', '0 2px 4px -1px rgba(17,17,17,.06),0 12px 28px -10px rgba(17,17,17,.18)')
                s.setProperty('--vgt-bg', dark ? '#111111' : '#ffffff')
                s.setProperty('--vgt-head-bg', dark ? '#171717' : '#f8f8f7')
                s.setProperty('--vgt-surface', dark ? '#202020' : '#f5f5f3')
                s.setProperty('--vgt-text', dark ? '#f5f5f3' : '#111111')
                s.setProperty('--vgt-muted', dark ? '#a1a1aa' : '#6b7280')
                s.setProperty('--vgt-border', dark ? 'rgba(255,255,255,.10)' : 'rgba(17,17,17,.09)')
                s.setProperty('--vgt-border-strong', dark ? 'rgba(255,255,255,.22)' : 'rgba(17,17,17,.2)')
                s.setProperty('--vgt-font', resolvedFontFamily())
                s.setProperty('--vgt-motion-control', '180ms')
                s.setProperty('--vgt-motion-surface', '280ms')
                s.setProperty('--vgt-ease', 'cubic-bezier(.23,1,.32,1)')

                var r = resolveCornerRadii()
                s.setProperty('--vgt-r-panel', r[0])
                s.setProperty('--vgt-r-bubble', r[1])
                s.setProperty('--vgt-r-input', r[2])
                // Buttons inside cards sit one step inside the bubble radius, so they
                // follow the owner's corner setting instead of a fixed 12px.
                s.setProperty('--vgt-r-ctl', Math.max(6, parseInt(r[1], 10) - 5) + 'px')
                // The composer pill keeps the shared composer's 1.5rem radius
                // (COMPOSER_GEOMETRY.pillRadius) by default; once the owner picks
                // their own corner style it follows the theme like every other
                // rounded surface.
                var ownCorners = config.cornerRadius > 0 || config.corners !== 'soft'
                s.setProperty('--vgt-r-pill', ownCorners ? r[2] : '1.5rem')

                root.classList.toggle('vgt-right', config.position !== 'left')
                root.classList.toggle('vgt-left', config.position === 'left')
                root.classList.toggle('vgt-rtl', isRtl())
                panel.setAttribute('dir', isRtl() ? 'rtl' : 'ltr')

                head.classList.toggle('vgt-head-grad', config.headerStyle === 'gradient')

                headTitle.textContent = config.name || 'Vigent'
                // One online dot, next to the status line (as on the chat link and in
                // the panel), not a second one on the avatar.
                headSub.textContent = ''
                headSub.appendChild(el('span', 'vgt-sub-dot'))
                headSub.appendChild(el('span', 'vgt-sub-text'))
                headSub.lastChild.textContent =
                        config.subtitle || t('آنلاین — پاسخ فوری', 'Online — instant replies')
                ava.innerHTML = ''
                if (config.avatar) {
                        var img = el('img')
                        img.src = config.avatar
                        img.alt = ''
                        ava.appendChild(img)
                } else {
                        ava.innerHTML = svg(iconKey())
                }

                // launcher icon mirrors the chosen icon
                launcherIco.innerHTML = svg(iconKey(), 'vgt-l-main') + svg('close', 'vgt-l-close')
                var existingLabel = launcher.querySelector('.vgt-launcher-label')
                if (config.launcherLabel) {
                        if (!existingLabel) {
                                existingLabel = el('span', 'vgt-launcher-label', '')
                                launcher.appendChild(existingLabel)
                        }
                        existingLabel.textContent = config.launcherLabel
                } else if (existingLabel) {
                        existingLabel.remove()
                }

                input.placeholder = t('پیام خود را بنویسید…', 'Type a message…')
                // Localized, meaningful a11y labels (screen readers on the host site).
                closeBtn.setAttribute('aria-label', t('بستن گفتگو', 'Close chat'))
                sendBtn.setAttribute('aria-label', t('ارسال', 'Send'))
                recBar.setAttribute('role', 'status')
                recBar.setAttribute('aria-label', t('در حال ضبط', 'Recording'))
                recCancel.setAttribute('aria-label', t('لغو ضبط', 'Cancel recording'))
                transText.textContent = t('در حال تبدیل صدا به متن…', 'Turning your voice into text…')
                updateSendState()
                launcher.setAttribute('aria-label', t('باز کردن گفتگو', 'Open chat'))
                panel.setAttribute(
                        'aria-label',
                        t('گفتگو با ' + (config.name || 'Vigent'), 'Chat with ' + (config.name || 'Vigent')),
                )
                recentPanel.setAttribute('aria-label', t('گفتگوهای اخیر', 'Recent chats'))
                updateChatTabs()
                if (recentView) renderRecentChats()
                injectFont()
        }

        // ---- Intro / empty state ----
        function renderIntro() {
                if (introVisible) return
                var hasQr = config.quickReplies && config.quickReplies.length > 0
                if (!config.welcomeMessage && !hasQr) return
                introVisible = true
                var intro = el('div', 'vgt-intro')
                intro.appendChild(el('div', 'vgt-intro-ava', svg(iconKey())))
                if (config.welcomeMessage) {
                        var txt = el('div', 'vgt-intro-text')
                        txt.textContent = config.welcomeMessage
                        intro.appendChild(txt)
                }
                if (hasQr) {
                        var qr = el('div', 'vgt-qr')
                        config.quickReplies.forEach(function (q) {
                                var chip = el('button', 'vgt-action')
                                chip.type = 'button'
                                chip.textContent = q
                                chip.addEventListener('click', function () {
                                        send(q)
                                })
                                qr.appendChild(chip)
                        })
                        intro.appendChild(qr)
                }
                intro.setAttribute('data-vgt-intro', '1')
                body.appendChild(intro)
        }
        function clearIntro() {
                var intro = body.querySelector('[data-vgt-intro]')
                if (intro) intro.remove()
                introVisible = false
        }

        // ---- Lead capture (pre-chat form: introduce the assistant, ask name + phone) ----
        function leadStorageKey() {
                return 'vgt:lead:' + agentId
        }
        function loadStoredLead() {
                try {
                        var raw = localStorage.getItem(leadStorageKey())
                        if (!raw) return null
                        return JSON.parse(raw)
                } catch (e) {
                        return null
                }
        }
        function saveStoredLead(lead) {
                try {
                        localStorage.setItem(leadStorageKey(), JSON.stringify(lead))
                } catch (e) {
                        /* private mode */
                }
        }

        function renderLeadCapture() {
                if (leadCaptured || !config.leadCapture) return false
                var stored = loadStoredLead()
                if (stored) {
                        // Returning visitor — don't ask again.
                        visitorName = stored.name || null
                        visitorPhone = stored.phone || null
                        leadCaptured = true
                        updateSendState()
                        return false
                }
                // Hide the chat input bar while the lead form is showing so the
                // visitor can't type/send until they've introduced themselves.
                if (foot) foot.style.display = 'none'
                body.innerHTML = ''
                body.classList.add('vgt-lead-body')
                var form = el('form', 'vgt-lead')
                var content = el('div', 'vgt-lead-content')
                content.appendChild(el('div', 'vgt-lead-ava', svg('bot')))
                var msg =
                        config.leadCaptureMessage ||
                        t(
                                'سلام! من ' +
                                        config.name +
                                        ' هستم، دستیار هوش مصنوعی این مجموعه و آماده‌ام به سؤالات شما پاسخ بدهم. برای شروع گفتگو لطفاً نام و شماره موبایل خود را وارد کنید.',
                                "Hi! I'm " +
                                        config.name +
                                        ', the AI assistant here, ready to answer your questions. To start, please enter your name and mobile number.',
                        )
                var copy = el('div', 'vgt-lead-copy')
                copy.appendChild(el('div', 'vgt-lead-text', msg))
                if (config.leadCaptureRequired) {
                        var required = el('div', 'vgt-lead-required')
                        required.textContent = t('برای شروع چت الزامی است', 'Required to start chat')
                        copy.appendChild(required)
                }
                content.appendChild(copy)
                if (!config.leadCaptureMessage) {
                        copy.classList.add('vgt-lead-default')
                        var compactCopy = config.leadCaptureRequired
                                ? t('برای شروع، وارد کردن نام و شماره موبایل الزامی است.', 'Your name and mobile number are required to start.')
                                : t('برای شروع، نام و شماره موبایل‌تان را وارد کنید.', 'To start, enter your name and mobile number.')
                        content.appendChild(el('div', 'vgt-lead-text vgt-lead-copy-compact', compactCopy))
                }
                var fields = el('div', 'vgt-lead-fields')
                var nameField = el('div', 'vgt-lead-field')
                var nameLabel = el('label', 'vgt-lead-label')
                nameLabel.htmlFor = 'vgt-lead-name'
                nameLabel.textContent = t('نام و نام خانوادگی', 'Full name')
                var nameInput = el('input', 'vgt-lead-input')
                nameInput.id = 'vgt-lead-name'
                nameInput.type = 'text'
                nameInput.placeholder = t('مثلاً سارا احمدی', 'e.g. Sara Ahmadi')
                nameInput.autocomplete = 'name'
                nameInput.maxLength = 60
                var phoneField = el('div', 'vgt-lead-field')
                var phoneLabel = el('label', 'vgt-lead-label')
                phoneLabel.htmlFor = 'vgt-lead-phone'
                phoneLabel.textContent = t('شماره موبایل', 'Mobile number')
                var phoneInput = el('input', 'vgt-lead-input')
                phoneInput.id = 'vgt-lead-phone'
                phoneInput.type = 'tel'
                // Same as the chat link: Persian digits in a Persian widget, LTR-isolated.
                phoneInput.placeholder = t('\u2066۰۹۱۲ ۳۴۵ ۶۷۸۹\u2069', '0912 345 6789')
                phoneInput.inputMode = 'tel'
                phoneInput.autocomplete = 'tel'
                phoneInput.dir = 'ltr'
                // Live-convert Persian/Arabic digits → ASCII so the permissive
                // submit gate (which counts \d) doesn't reject localized numbers.
                phoneInput.addEventListener('input', function (e) {
                        var converted = toEnglishDigits(e.target.value)
                        if (converted !== e.target.value) e.target.value = converted
                })
                var submit = el('button', 'vgt-lead-btn', t('شروع گفتگو', 'Start chat'))
                submit.type = 'submit'
                nameField.appendChild(nameLabel)
                nameField.appendChild(nameInput)
                phoneField.appendChild(phoneLabel)
                phoneField.appendChild(phoneInput)
                fields.appendChild(nameField)
                fields.appendChild(phoneField)
                content.appendChild(fields)
                form.appendChild(content)
                var actions = el('div', 'vgt-lead-actions')
                actions.appendChild(submit)
                form.appendChild(actions)
                // Optional "skip" button — only when the agent hasn't forced the form.
                // Skipping lets the visitor chat right away; the AI then tries to pull
                // name/phone out of the conversation (smart identification).
                var skipBtn = null
                if (!config.leadCaptureRequired) {
                        actions.classList.add('vgt-lead-actions-optional')
                        skipBtn = el('button', 'vgt-lead-skip', t('رد کردن و شروع گفتگو', 'Skip & start chat'))
                        skipBtn.type = 'button'
                        skipBtn.addEventListener('click', function () {
                                visitorName = null
                                visitorPhone = null
                                leadCaptured = true
                                updateSendState()
                                if (foot) foot.style.display = ''
                                body.classList.remove('vgt-lead-body')
                                body.innerHTML = ''
                                introVisible = false
                                renderIntro()
                        })
                        actions.appendChild(skipBtn)
                }
                body.appendChild(form)
                // Auto-focus only on desktop; on mobile it would pop the keyboard
                // over the just-opened sheet before the visitor has seen the form.
                if (!isMobile() && !isSheet()) {
                        setTimeout(function () {
                                if (isOpen) nameInput.focus({ preventScroll: true })
                        }, 80)
                }

                form.addEventListener('submit', function (e) {
                        e.preventDefault()
                        var name = (nameInput.value || '').trim()
                        // Run the phone through toEnglishDigits before validating
                        // so Persian-digit numbers (۰۹۱۲…) pass the digit-count gate.
                        var phone = toEnglishDigits(phoneInput.value || '').trim()
                        phoneInput.value = phone
                        var ok = true
                        if (name.length < 2) {
                                nameInput.style.borderColor = '#ef4444'
                                ok = false
                        } else {
                                nameInput.style.borderColor = ''
                        }
                        // Unified with the chat-link page: require at least 10 digits
                        // (a valid mobile number). Accepts digits, +, spaces, dashes.
                        var digits = phone.replace(/\D/g, '')
                        if (digits.length < 10) {
                                phoneInput.style.borderColor = '#ef4444'
                                ok = false
                        } else {
                                phoneInput.style.borderColor = ''
                        }
                        if (!ok) {
                                ;(name.length < 2 ? nameInput : phoneInput).focus()
                                return
                        }
                        visitorName = name
                        visitorPhone = phone
                        saveStoredLead({ name: name, phone: phone, ts: Date.now() })
                        leadCaptured = true
                        updateSendState()
                        if (foot) foot.style.display = ''
                        body.classList.remove('vgt-lead-body')
                        body.innerHTML = ''
                        introVisible = false
                        renderIntro()
                })
                return true
        }

        // ---- Messages ----

        /**
         * Minimal, safe Markdown → HTML converter for bot replies.
         * Escapes HTML first (XSS-safe), then applies inline + block markers:
         *   **bold**  __bold__  *italic*  _italic_  `code`
         *   # / ## / ### headings  → <strong>
         *   - / * / • unordered lists  → <ul><li>
         *   1. ordered lists  → <ol><li>
         * Newlines are preserved by the container's white-space:pre-wrap.
         */
        function renderMarkdown(text) {
                var s = String(text == null ? '' : text)
                // Escape HTML entities first.
                s = s
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;')
                        .replace(/"/g, '&quot;')
                // Headings → bold (single line, ^#...)
                s = s.replace(/^#{1,6}\s+(.+)$/gm, '<strong>$1</strong>')
                // Bold
                s = s.replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
                s = s.replace(/__([^_]+?)__/g, '<strong>$1</strong>')
                // Inline code (do before italic so `*` inside code is untouched)
                s = s.replace(/`([^`]+?)`/g, '<code>$1</code>')
                // Italic
                s = s.replace(/\*([^*\n]+?)\*/g, '<em>$1</em>')
                s = s.replace(/_([^_\n]+?)_/g, '<em>$1</em>')
                // List items (capture consecutive lines into <ul>)
                s = s.replace(/^[-*•]\s+(.+)$/gm, '\u0001LI\u0001$1')
                s = s.replace(/^\d+[.)]\s+(.+)$/gm, '\u0001LI\u0001$1')
                // Wrap consecutive list-item markers in <ul>…</ul>
                s = s.replace(/(\u0001LI\u0001[^\n]*(\n|$))+/g, function (block) {
                        var items = block
                                .trim()
                                .split('\n')
                                .map(function (l) {
                                        return '<li>' + l.replace(/^\u0001LI\u0001/, '') + '</li>'
                                })
                                .join('')
                        return '<ul>' + items + '</ul>'
                })
                return s
        }

        function bubble(role, text, opts) {
                opts = opts || {}
                var cls =
                        role === 'user'
                                ? 'vgt-msg vgt-user'
                                : role === 'error'
                                        ? 'vgt-msg vgt-err'
                                        : 'vgt-msg vgt-bot'
                var b = el('div', cls)
                if (role === 'bot') {
                        b.innerHTML = renderMarkdown(text)
                } else {
                        b.textContent = text
                }
                // Error banners are full-width stretch toasts — no wrapper.
                if (role === 'error') {
                        if (opts.retryText) {
                                var retry = el('button', 'vgt-retry')
                                retry.type = 'button'
                                retry.textContent = t('تلاش مجدد', 'Retry')
                                retry.addEventListener('click', function () {
                                        if (streaming) return
                                        if (b.parentNode) b.remove()
                                        send(opts.retryText, true)
                                })
                                b.appendChild(retry)
                        }
                        body.appendChild(b)
                        scrollDown(true)
                        return b
                }
                // Wrap user/bot bubbles in a container that carries the server-side
                // message id (used for dedup in operator-message polling).
                var side = role === 'user' ? 'user' : 'bot'
                var wrap = el('div', 'vgt-bubble-wrap vgt-' + side)
                if (opts.id) wrap.setAttribute('data-message-id', opts.id)
                wrap.appendChild(b)
                if (role === 'user') wrap.appendChild(el('span', 'vgt-ticks'))
                body.appendChild(wrap)
                if (role === 'user') renderTicks()
                scrollDown(true)
                // ── Fix: explicitly set bubble width to fit text ──────────
                // The flexbox layout has a circular sizing dependency
                // (bubble-wrap sizes to msg, msg's max-width:100% sizes to
                // bubble-wrap) that resolves to a value between min-content
                // and max-content — often a few px too narrow, causing Persian
                // words to wrap mid-character. We break the cycle by measuring
                // the actual text width and setting an explicit width on the
                // msg element. Only applied when the text fits within the
                // max-width budget; long messages are handled by CSS wrapping.
                if (role === 'user' || role === 'bot') fitBubble(b, text)
                return b
        }
        // Draw the ticks on every visitor message: two once a reply came after it
        // or it is older than the last `unseenCount`, otherwise one. Cheap: only
        // rewrites a tick whose state changed.
        function renderTicks() {
                // Visitor messages and assistant replies, in thread order.
                var items = body.querySelectorAll('.vgt-bubble-wrap.vgt-user, .vgt-group')
                var answered = false
                var fromEnd = 0
                for (var i = items.length - 1; i >= 0; i--) {
                        if (items[i].className.indexOf('vgt-group') !== -1) {
                                // A reply after a message means it was read.
                                answered = true
                                continue
                        }
                        var mark = items[i].querySelector('.vgt-ticks')
                        if (!mark) continue
                        var seen = answered || (unseenCount !== null && fromEnd >= unseenCount)
                        fromEnd++
                        paintTick(mark, seen)
                }
        }
        function paintTick(mark, seen) {
                var state = seen ? 'seen' : 'sent'
                if (mark.getAttribute('data-state') === state) return
                mark.setAttribute('data-state', state)
                mark.className = 'vgt-ticks' + (seen ? ' vgt-seen' : '')
                mark.setAttribute('role', 'img')
                mark.setAttribute('aria-label', seen ? t('خوانده شد', 'Read') : t('ارسال شد', 'Sent'))
                mark.innerHTML = svg(seen ? 'ticks' : 'tick')
        }
        function setUnseen(n) {
                if (typeof n !== 'number' || n < 0) return
                unseenCount = n
                renderTicks()
        }

        // Measure the text and pin the bubble's width (see the note above);
        // called again when a voice bubble's transcript replaces its placeholder.
        function fitBubble(b, text, extraPx) {
                        requestAnimationFrame(function () {
                                try {
                                        var span = document.createElement('span')
                                        var bcs = window.getComputedStyle(b)
                                        span.style.cssText =
                                                'font-size:' + bcs.fontSize +
                                                ';font-family:' + bcs.fontFamily +
                                                ';font-weight:' + bcs.fontWeight +
                                                ';line-height:' + bcs.lineHeight +
                                                ';white-space:pre;visibility:hidden;position:absolute;'
                                        // Measure inside the Shadow DOM so even broad host
                                        // span/text rules cannot distort the bubble width.
                                        root.appendChild(span)
                                        var maxLineWidth = 0
                                        var lines = (text || '').split('\n')
                                        for (var i = 0; i < lines.length; i++) {
                                                span.textContent = lines[i] || ' '
                                                var w = span.getBoundingClientRect().width
                                                if (w > maxLineWidth) maxLineWidth = w
                                        }
                                        span.remove()
                                        // ideal = text + horizontal padding (28px) + 2px buffer
                                        var idealWidth = maxLineWidth + 30 + (extraPx || 0)
                                        // max allowed = 88% of body on mobile, 84% on desktop
                                        var bodyWidth = body.getBoundingClientRect().width
                                        var maxAllowed = bodyWidth * (isMobile() ? 0.88 : 0.84)
                                        if (idealWidth <= maxAllowed) {
                                                // Text fits — set explicit width to prevent
                                                // the circular dependency from shrinking the bubble.
                                                // Use !important to override the mobile media query's
                                                // max-width:88%!important which is relative to the
                                                // bubble-wrap (circular) and would cap the width.
                                                b.style.setProperty('width', idealWidth + 'px', 'important')
                                                b.style.setProperty('max-width', 'none', 'important')
                                        }
                                        // else: text is too long — let CSS handle wrapping
                                } catch (e) {
                                        /* measurement failed — fall back to CSS */
                                }
                        })
        }
        // force=true always jumps to the bottom (right after the visitor sends).
        // Without force we respect a reader who scrolled up: streaming deltas and
        // polled operator messages won't yank them back down mid-read.
        function scrollDown(force) {
                if (!force) {
                        var gap = body.scrollHeight - body.scrollTop - body.clientHeight
                        if (gap > 120) return
                }
                body.scrollTop = body.scrollHeight
        }
        // The bubble that stands for a reply being written. `who` is the
        // name read to screen readers; `caption` is a fixed line under it
        // (the operator's «پشتیبانی در حال نوشتن…»); without one, a slow AI
        // reply gets a patient line after 5 s and another after 15 s.
        function showTyping(who, caption) {
                var label = (who || config.name) + ' ' + t('در حال نوشتن است', 'is typing')
                var node = el('div', 'vgt-typing-wrap', '')
                var bubbleNode = el(
                        'div',
                        'vgt-msg vgt-bot vgt-typing',
                        '<span class="vgt-typing-dots" aria-hidden="true"><span class="vgt-typing-dot"></span><span class="vgt-typing-dot"></span><span class="vgt-typing-dot"></span></span>',
                )
                node.appendChild(bubbleNode)
                node.setAttribute('role', 'status')
                node.setAttribute('aria-live', 'polite')
                node.setAttribute('aria-label', label)
                function note(text) {
                        if (!node.parentNode) return
                        var line = node.querySelector('.vgt-typing-note')
                        if (line) line.remove()
                        line = el('span', 'vgt-typing-note', '')
                        line.setAttribute('aria-hidden', 'true')
                        line.setAttribute('dir', 'auto')
                        line.textContent = text
                        node.appendChild(line)
                        scrollDown()
                }
                if (caption) {
                        node.appendChild(el('span', 'vgt-typing-note', ''))
                        node.lastChild.setAttribute('aria-hidden', 'true')
                        node.lastChild.setAttribute('dir', 'auto')
                        node.lastChild.textContent = caption
                } else {
                        setTimeout(function () { note(t('دارد دقیق جواب می‌دهد…', 'Working on a careful answer…')) }, 5000)
                        setTimeout(function () { note(t('کمی بیشتر طول می‌کشد…', 'Taking a little longer…')) }, 15000)
                }
                body.appendChild(node)
                scrollDown(true)
                return node
        }
        // The operator is typing in the panel (real state from the server).
        var operatorTypingNode = null
        function setOperatorTyping(on) {
                on = on === true && !streaming && !recentView
                if (on && !operatorTypingNode) {
                        operatorTypingNode = showTyping(t('پشتیبانی', 'Support'), t('پشتیبانی در حال نوشتن…', 'Support is typing…'))
                } else if (on && operatorTypingNode && operatorTypingNode !== body.lastChild) {
                        // Keep it last when a message lands while they go on typing.
                        body.appendChild(operatorTypingNode)
                } else if (!on && operatorTypingNode) {
                        if (operatorTypingNode.parentNode) operatorTypingNode.remove()
                        operatorTypingNode = null
                }
        }
        // Tell the operator's panel the visitor is typing (best effort,
        // at most once every 3 seconds, only for a known conversation).
        var lastTypingPing = 0
        function pingTyping() {
                if (!conversationId || !conversationToken || !input.value.trim()) return
                var now = Date.now()
                if (now - lastTypingPing < 3000) return
                lastTypingPing = now
                try {
                        fetch(base + '/api/widget/' + agentId + '/chat/typing', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ conversationId: conversationId, conversationToken: conversationToken }),
                                keepalive: true,
                        }).catch(function () {})
                } catch (e) {}
        }
        function setStreaming(on) {
                streaming = on
                updateSendState()
                if (!on) {
                        if (pendingLive.length) {
                                var queued = pendingLive
                                pendingLive = []
                                applyServerMessages({ messages: queued })
                        }
                        // The first message creates the conversation: start listening.
                        openLive()
                }
        }
        // Mirrors the shared composer's send button: it is disabled whenever there
        // is nothing to send (empty/whitespace input) as well as while a reply is
        // still streaming, and carries the spinner only in the streaming case.
        function updateSendState() {
                var micMode = !streaming && !input.value.trim() && voiceAvailable()
                updateChatTabs()
                sendBtn.disabled = !recorder && !micMode && (streaming || !input.value.trim())
                sendBtn.classList.toggle('vgt-busy', streaming)
                sendBtn.classList.toggle('vgt-mic', micMode && !recorder)
                sendBtn.classList.toggle('vgt-rec', !!recorder)
                sendBtn.setAttribute(
                        'aria-label',
                        recorder ? t('پایان ضبط و ارسال', 'Stop and send') : micMode ? t('ضبط پیام صوتی', 'Record a voice message') : t('ارسال', 'Send'),
                )
        }

        // ---- Voice (G-6) ----
        // Tap the mic to record, tap again to send; the server turns the voice
        // into text, shows it in the visitor's bubble and answers in text.
        var recorder = null
        var recChunks = []
        var recStartedAt = 0
        var recTimer = null
        var recCancelled = false
        var recStream = null
        var VOICE_MAX_MS = 60000

        function voiceAvailable() {
                return !!(config.voiceInput && window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
                        !(config.leadCapture && !leadCaptured && !conversationToken)
        }
        function pickMime() {
                var types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
                for (var i = 0; i < types.length; i++) {
                        try {
                                if (MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(types[i])) return types[i]
                        } catch (e) {}
                }
                return ''
        }
        function stopTracks() {
                if (recStream) {
                        recStream.getTracks().forEach(function (track) {
                                track.stop()
                        })
                }
                recStream = null
        }
        // Live level for the wave: newest in the middle, older ones rippling outward.
        var recMeter = null
        function startMeter(stream) {
                var Ctx = window.AudioContext || window.webkitAudioContext
                if (!Ctx) return
                try {
                        var ctx = new Ctx()
                        if (ctx.state === 'suspended' && ctx.resume) ctx.resume().catch(function () {})
                        var analyser = ctx.createAnalyser()
                        analyser.fftSize = 512
                        ctx.createMediaStreamSource(stream).connect(analyser)
                        var buf = new Uint8Array(analyser.fftSize)
                        var levels = []
                        for (var i = 0; i < REC_BARS; i++) levels.push(0)
                        var mid = (REC_BARS - 1) / 2
                        var last = 0
                        recMeter = { ctx: ctx, raf: 0 }
                        var tick = function (now) {
                                if (!recMeter) return
                                recMeter.raf = requestAnimationFrame(tick)
                                if (now - last < 80) return
                                last = now
                                analyser.getByteTimeDomainData(buf)
                                var sum = 0
                                for (var k = 0; k < buf.length; k++) sum += Math.pow((buf[k] - 128) / 128, 2)
                                // Room noise below the gate stays flat, so silence reads as still dots.
                                var lvl = Math.min(1, Math.sqrt(sum / buf.length) * 4.5)
                                levels.shift()
                                levels.push(lvl < 0.08 ? 0 : (lvl - 0.08) / 0.92)
                                var quiet = true
                                for (var q = REC_BARS - 6; q < REC_BARS; q++) if (levels[q] >= 0.04) quiet = false
                                recWave.classList.toggle('vgt-silent', quiet)
                                for (var b = 0; b < REC_BARS; b++) {
                                        var off = Math.abs(b - mid)
                                        var l = levels[REC_BARS - 1 - Math.round(off)] || 0
                                        recBars[b].style.setProperty('--l', (l * (1 - (off / mid) * 0.5)).toFixed(3))
                                }
                        }
                        recMeter.raf = requestAnimationFrame(tick)
                } catch (e) {
                        recMeter = null
                }
        }
        function stopMeter() {
                if (recMeter) {
                        cancelAnimationFrame(recMeter.raf)
                        try {
                                recMeter.ctx.close()
                        } catch (e) {}
                }
                recMeter = null
                recWave.classList.add('vgt-silent')
                for (var i = 0; i < recBars.length; i++) recBars[i].style.removeProperty('--l')
        }
        function showRecClock(ms) {
                var sec = Math.floor(ms / 1000)
                var txt = Math.floor(sec / 60) + ':' + (sec % 60 < 10 ? '0' : '') + (sec % 60)
                recTime.textContent = isRtl() ? faDigits(txt) : txt
                if (recRing) recRing.style.strokeDashoffset = String(100 * (1 - Math.min(1, ms / VOICE_MAX_MS)))
        }
        function setTranscribing(on) {
                inputWrap.classList.toggle('vgt-transcribing', !!on)
        }
        // A voice question that failed before its words arrived says why here, not
        // as a chat row. A retryable one keeps the recording and waits to be used
        // or closed; the rest fold away after 3.2s. Removal runs on a timer, so
        // reduced motion (animation:none) still leaves and arrives correctly.
        var island = null
        var islandTimer = null
        function hideIsland(now) {
                if (!island) return
                clearTimeout(islandTimer)
                var node = island
                island = null
                if (now) return void (node.parentNode && node.parentNode.removeChild(node))
                node.classList.add('vgt-out')
                setTimeout(function () {
                        if (node.parentNode) node.parentNode.removeChild(node)
                }, 240)
        }
        function showIsland(failure, audio) {
                hideIsland(true)
                var node = el('div', 'vgt-island')
                node.setAttribute('role', 'status')
                node.setAttribute('aria-live', 'polite')
                if (failure.retry) {
                        var close = el('button', 'vgt-island-x', '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>')
                        close.type = 'button'
                        close.setAttribute('aria-label', t('بستن', 'Close'))
                        close.addEventListener('click', function () {
                                hideIsland()
                        })
                        var again = el('button', 'vgt-island-btn')
                        again.type = 'button'
                        again.textContent = t('دوباره', 'Retry')
                        again.addEventListener('click', function () {
                                if (streaming) return
                                hideIsland(true)
                                send(null, false, audio)
                        })
                        node.appendChild(close)
                        node.appendChild(again)
                }
                var label = node.appendChild(el('span', 'vgt-island-text'))
                label.setAttribute('dir', 'auto')
                label.textContent = failure.message
                node.appendChild(
                        el(
                                'span',
                                'vgt-island-ic',
                                '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 2l20 20M18.89 13.23A7 7 0 0 0 19 12v-2M5 10v2a7 7 0 0 0 12 5M15 9.34V5a3 3 0 0 0-5.68-1.33M9 9v3a3 3 0 0 0 5.12 2.12M12 19v3"/></svg>',
                        ),
                )
                inputWrap.appendChild(node)
                island = node
                if (!failure.retry) islandTimer = setTimeout(function () {
                        hideIsland()
                }, 3200)
        }
        // Null = not a voice fault: it stays a chat row. No code = the request
        // itself failed, so the same recording can go again.
        function voiceFailure(code) {
                if (code === 'EMPTY_TRANSCRIPT') return { message: t('متوجه نشدم، دوباره بگویید', 'Didn\u2019t catch that, try again') }
                if (code === 'STT_FAILED') return { message: t('تبدیل صدا انجام نشد', 'Couldn\u2019t read that voice message'), retry: true }
                if (code === 'TOO_LARGE') return { message: t('پیام صوتی خیلی طولانی بود', 'That voice message was too long') }
                if (code === 'VOICE_DISABLED' || code === 'NO_CREDIT')
                        return { message: t('پیام صوتی الان در دسترس نیست', 'Voice messages aren\u2019t available right now') }
                if (!code) return { message: t('پیام صوتی ارسال نشد', 'Voice message wasn\u2019t sent'), retry: true }
                return null
        }
        function endRecordingUi() {
                if (recTimer) clearInterval(recTimer)
                recTimer = null
                stopMeter()
                inputWrap.classList.remove('vgt-recording')
                recorder = null
                updateSendState()
        }
        function startRecording() {
                if (recorder || streaming) return
                hideIsland(true)
                navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
                        recStream = stream
                        var mime = pickMime()
                        try {
                                recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream)
                        } catch (e) {
                                stopTracks()
                                bubble('error', t('ضبط صدا در این مرورگر ممکن نیست.', 'Recording is not supported in this browser.'))
                                return
                        }
                        recChunks = []
                        recCancelled = false
                        recorder.ondataavailable = function (e) {
                                if (e.data && e.data.size) recChunks.push(e.data)
                        }
                        recorder.onstop = function () {
                                var type = (recorder && recorder.mimeType) || mime || 'audio/webm'
                                var elapsed = Date.now() - recStartedAt
                                stopTracks()
                                endRecordingUi()
                                if (recCancelled) return
                                if (elapsed < 700 || !recChunks.length) {
                                        bubble('error', t('صدا خیلی کوتاه بود؛ دوباره امتحان کنید.', 'That was too short; try again.'))
                                        return
                                }
                                send(null, false, new Blob(recChunks, { type: type }))
                        }
                        recStartedAt = Date.now()
                        recorder.start()
                        inputWrap.classList.add('vgt-recording')
                        showRecClock(0)
                        startMeter(stream)
                        recTimer = setInterval(function () {
                                showRecClock(Date.now() - recStartedAt)
                                if (Date.now() - recStartedAt >= VOICE_MAX_MS) stopRecording(false)
                        }, 250)
                        updateSendState()
                }).catch(function () {
                        bubble('error', t('اجازهٔ میکروفون داده نشد.', 'Microphone permission was denied.'))
                })
        }
        function stopRecording(cancel) {
                if (!recorder) return
                recCancelled = !!cancel
                try {
                        recorder.stop()
                } catch (e) {
                        stopTracks()
                        endRecordingUi()
                }
        }
        recCancel.addEventListener('click', function () {
                stopRecording(true)
        })

        // ---- Product cards ([[product:{…}]] tokens in the AI reply) ----
        var PRODUCT_PREFIX = '[[product:'
        var MAX_SHOWCASE_PRODUCTS = 10

        function safeHttpUrl(value) {
                if (typeof value !== 'string' || !value) return ''
                try {
                        var parsed = new URL(value)
                        return parsed.protocol === 'https:' || parsed.protocol === 'http:'
                                ? parsed.toString()
                                : ''
                } catch (e) {
                        return ''
                }
        }

        function compactProductText(value, max) {
                return typeof value === 'string'
                        ? value.replace(/\s+/g, ' ').trim().slice(0, max)
                        : ''
        }

        function productSpecs(product) {
                var raw = product.specs || product.attributes
                var specs = []
                if (Array.isArray(raw)) {
                        for (var i = 0; i < raw.length && specs.length < 4; i++) {
                                var item = compactProductText(raw[i], 70)
                                if (item) specs.push(item)
                        }
                } else if (raw && typeof raw === 'object') {
                        Object.keys(raw).some(function (key) {
                                var value = raw[key]
                                if (typeof value !== 'string' && typeof value !== 'number') return false
                                var label = compactProductText(key, 28)
                                var detail = compactProductText(String(value), 38)
                                if (label && detail) specs.push(label + ': ' + detail)
                                return specs.length >= 4
                        })
                }
                return specs
        }

        function productTokenBounds(raw, jsonStart) {
                var depth = 0
                var quoted = false
                var escaped = false
                for (var index = jsonStart; index < raw.length; index++) {
                        var char = raw.charAt(index)
                        if (quoted) {
                                if (escaped) escaped = false
                                else if (char === '\\') escaped = true
                                else if (char === '"') quoted = false
                                continue
                        }
                        if (char === '"') {
                                quoted = true
                                continue
                        }
                        if (char === '{') depth++
                        else if (char === '}') {
                                depth--
                                if (depth === 0 && raw.slice(index + 1, index + 3) === ']]') {
                                        return { jsonEnd: index + 1, tokenEnd: index + 3 }
                                }
                        }
                }
                return null
        }

        /** Split raw assistant content into clean text + at most ten cards.
            A prefix/end scanner is used instead of a brace regex so escaped
            JSON and future optional fields remain backward-compatible. */
        // ---- In-chat checkout card ([[checkout:{…}]] in a reply) ----
        var CHECKOUT_PREFIX = '[[checkout:'

        /** Strip checkout markers; keep the first complete one as a card. */
        function extractCheckout(raw, done) {
                var checkout = null
                var out = []
                var cursor = 0
                while (cursor < raw.length) {
                        var start = raw.indexOf(CHECKOUT_PREFIX, cursor)
                        if (start === -1) {
                                out.push(raw.slice(cursor))
                                break
                        }
                        out.push(raw.slice(cursor, start))
                        var jsonStart = start + CHECKOUT_PREFIX.length
                        var bounds = productTokenBounds(raw, jsonStart)
                        if (!bounds) break // still streaming: hide the partial marker
                        if (done && !checkout) {
                                try {
                                        var c = JSON.parse(raw.slice(jsonStart, bounds.jsonEnd))
                                        var url = safeHttpUrl(c && c.url)
                                        if (url) {
                                                checkout = {
                                                        code: compactProductText(c.code, 16),
                                                        url: url,
                                                        host: compactProductText(c.storeHost, 80),
                                                        items: Array.isArray(c.items) ? c.items.slice(0, 20) : [],
                                                        shipping: c.shipping && typeof c.shipping === 'object' ? c.shipping : null,
                                                        discount: typeof c.discount === 'number' ? c.discount : null,
                                                        total: typeof c.total === 'number' ? c.total : null,
                                                        lang: c.lang === 'en' ? 'en' : 'fa',
                                                }
                                        }
                                } catch (e) {
                                        /* malformed marker is removed, never displayed */
                                }
                        }
                        cursor = bounds.tokenEnd
                }
                return { raw: out.join(''), checkout: checkout }
        }

        function money(value, lang) {
                return Math.round(value).toLocaleString(lang === 'en' ? 'en-US' : 'fa-IR') + (lang === 'en' ? ' Toman' : ' تومان')
        }

        /**
         * WooCommerce Store API of the page the widget is embedded in. WordPress
         * advertises its REST root in <link rel="https://api.w.org/">; only a
         * same-origin root counts, so a card for another site never touches
         * this site's cart.
         */
        var siteStore = (function () {
                var root = null
                var probed = false
                var nonce = ''
                function apiRoot() {
                        if (probed) return root
                        probed = true
                        try {
                                var tag = document.querySelector('link[rel="https://api.w.org/"]')
                                if (tag && tag.href) {
                                        var url = new URL(tag.href, location.href)
                                        if (url.origin === location.origin) root = url.href.indexOf('rest_route=') > -1 ? url.href : url.href.replace(/\/?$/, '/')
                                }
                        } catch (e) {
                                root = null
                        }
                        return root
                }
                function siteBase() {
                        var r = apiRoot()
                        if (!r) return ''
                        var at = r.indexOf('wp-json/')
                        if (at > -1) return r.slice(0, at)
                        var q = r.indexOf('?')
                        return q > -1 ? r.slice(0, q) : r
                }
                function endpoint(path) {
                        return apiRoot() + path
                }
                function owns(url) {
                        var base = siteBase()
                        return !!(base && typeof url === 'string' && url.indexOf(base) === 0)
                }
                function readNonce(res) {
                        var fresh = res.headers.get('Nonce') || res.headers.get('X-WC-Store-API-Nonce')
                        if (fresh) nonce = fresh
                }
                function ensureNonce() {
                        if (nonce) return Promise.resolve(nonce)
                        return fetch(endpoint('wc/store/v1/cart'), { credentials: 'same-origin' }).then(function (res) {
                                readNonce(res)
                                if (!res.ok) throw new Error('')
                                return nonce
                        })
                }
                function plain(text) {
                        var box = document.createElement('textarea')
                        box.innerHTML = String(text || '').replace(/<[^>]*>/g, ' ')
                        return box.value.replace(/\s+/g, ' ').trim().slice(0, 160)
                }
                function addOnce(id) {
                        return ensureNonce().then(function (n) {
                                return fetch(endpoint('wc/store/v1/cart/add-item'), {
                                        method: 'POST',
                                        credentials: 'same-origin',
                                        headers: { 'Content-Type': 'application/json', Nonce: n, 'X-WC-Store-API-Nonce': n },
                                        body: JSON.stringify({ id: id, quantity: 1 }),
                                })
                        }).then(function (res) {
                                readNonce(res)
                                return res.json().catch(function () { return {} }).then(function (body) {
                                        if (res.ok) return body
                                        var err = new Error(plain(body && body.message))
                                        err.nonce = !!(body && /nonce/.test(String(body.code || '')))
                                        throw err
                                })
                        })
                }
                function add(id) {
                        return addOnce(id).catch(function (err) {
                                if (!err || !err.nonce) throw err
                                nonce = ''
                                return addOnce(id)
                        }).then(function (body) {
                                // Let the theme's mini-cart (block or classic) pick up the new line.
                                try {
                                        document.body.dispatchEvent(new CustomEvent('wc-blocks_added_to_cart', { bubbles: true, cancelable: true }))
                                } catch (e) { /* old browsers */ }
                                try {
                                        if (window.jQuery) window.jQuery(document.body).trigger('wc_fragment_refresh')
                                } catch (e) { /* theme without cart fragments */ }
                                return body
                        })
                }
                function cartUrl() {
                        var url = ''
                        try {
                                url = (window.wc_add_to_cart_params && window.wc_add_to_cart_params.cart_url) ||
                                        (window.wcSettings && window.wcSettings.storePages && window.wcSettings.storePages.cart && window.wcSettings.storePages.cart.permalink) || ''
                                if (url && new URL(url, location.href).origin !== location.origin) url = ''
                        } catch (e) {
                                url = ''
                        }
                        return url
                }
                return { owns: owns, add: add, cartUrl: cartUrl }
        })()

        function siteCartButton(id) {
                var btn = el('button', 'vgt-card-link vgt-card-cart')
                btn.type = 'button'
                btn.textContent = t('افزودن به سبد', 'Add to cart')
                btn.setAttribute('aria-live', 'polite')
                btn.addEventListener('click', function () {
                        if (btn.getAttribute('data-state') === 'busy') return
                        if (btn.getAttribute('data-state') === 'done') {
                                var go = siteStore.cartUrl()
                                if (go) location.href = go
                                return
                        }
                        btn.setAttribute('data-state', 'busy')
                        btn.textContent = t('در حال افزودن…', 'Adding…')
                        siteStore.add(id).then(function () {
                                btn.setAttribute('data-state', 'done')
                                btn.textContent = siteStore.cartUrl()
                                        ? t('✓ در سبد · مشاهده سبد', '✓ In cart · View cart')
                                        : t('✓ به سبد اضافه شد', '✓ Added to cart')
                        }).catch(function (err) {
                                btn.removeAttribute('data-state')
                                btn.textContent = (err && err.message) || t('افزودن نشد؛ دوباره بزنید', 'Could not add; try again')
                                setTimeout(function () {
                                        if (!btn.getAttribute('data-state')) btn.textContent = t('افزودن به سبد', 'Add to cart')
                                }, 4000)
                        })
                })
                return btn
        }

        function renderCheckout(c) {
                var fa = c.lang !== 'en'
                var box = el('div', 'vgt-checkout')
                box.setAttribute('dir', fa ? 'rtl' : 'ltr')
                var head = el('div', 'vgt-co-head')
                var title = el('span', 'vgt-co-title')
                title.textContent = (fa ? 'سفارش ' : 'Order ') + c.code
                head.appendChild(title)
                var lock = el('span', 'vgt-co-host')
                lock.textContent = (fa ? 'پرداخت امن روی ' : 'Secure payment on ') + (c.host || '')
                head.appendChild(lock)
                box.appendChild(head)
                function row(label, value, cls) {
                        var r = el('div', 'vgt-co-row' + (cls ? ' ' + cls : ''))
                        var a = el('span', 'vgt-co-label')
                        a.textContent = label
                        var b = el('span', 'vgt-co-value')
                        b.textContent = value
                        r.appendChild(a)
                        r.appendChild(b)
                        box.appendChild(r)
                }
                for (var i = 0; i < c.items.length; i++) {
                        var it = c.items[i] || {}
                        var name = compactProductText(it.name, 120) + (it.variant ? ' — ' + compactProductText(it.variant, 60) : '')
                        var qty = typeof it.quantity === 'number' ? it.quantity : 1
                        row(name + ' × ' + qty.toLocaleString(fa ? 'fa-IR' : 'en-US'), typeof it.lineTotal === 'number' ? money(it.lineTotal, c.lang) : '')
                }
                if (c.shipping && typeof c.shipping.label === 'string') {
                        var cost = Number(c.shipping.cost) || 0
                        row((fa ? 'ارسال — ' : 'Shipping — ') + compactProductText(c.shipping.label, 60), cost > 0 ? money(cost, c.lang) : (fa ? 'بدون هزینه در این پرداخت' : 'nothing added to this payment'), 'vgt-co-muted')
                }
                if (c.discount) row(fa ? 'تخفیف' : 'Discount', '−' + money(c.discount, c.lang), 'vgt-co-muted')
                if (c.total != null) row(fa ? 'قابل پرداخت' : 'To pay', money(c.total, c.lang), 'vgt-co-total')
                var pay = document.createElement('a')
                pay.className = 'vgt-co-pay'
                pay.href = c.url
                if (siteStore.owns(c.url)) {
                        pay.target = '_self' // already on the store: pay in this tab, the widget follows
                } else {
                        pay.target = '_blank'
                        pay.rel = 'noopener noreferrer'
                }
                pay.textContent = fa ? 'پرداخت و ثبت سفارش' : 'Pay and place order'
                box.appendChild(pay)
                return box
        }

        // ---- Payment-gateway card ([[cardpay:{…}]] in a reply) ----
        var CARDPAY_PREFIX = '[[cardpay:'

        /** Strip payment-card markers; keep the first complete one as a card. */
        function extractCardPay(raw, done) {
                var card = null
                var out = []
                var cursor = 0
                while (cursor < raw.length) {
                        var start = raw.indexOf(CARDPAY_PREFIX, cursor)
                        if (start === -1) {
                                out.push(raw.slice(cursor))
                                break
                        }
                        out.push(raw.slice(cursor, start))
                        var jsonStart = start + CARDPAY_PREFIX.length
                        var bounds = productTokenBounds(raw, jsonStart)
                        if (!bounds) break // still streaming: hide the partial marker
                        if (done && !card) {
                                try {
                                        var c = JSON.parse(raw.slice(jsonStart, bounds.jsonEnd))
                                        var pan = String((c && c.pan) || '').replace(/\D/g, '')
                                        if (pan.length === 16 && typeof c.amount === 'number' && c.amount > 0 && /^[\w-]{8,80}$/.test(String(c.authority || ''))) {
                                                var bank = c.bank && typeof c.bank === 'object' ? c.bank : {}
                                                card = {
                                                        code: compactProductText(c.code, 40),
                                                        authority: String(c.authority),
                                                        bankKey: /^[a-z0-9]{1,24}$/.test(String(c.bankKey || '')) ? String(c.bankKey) : '',
                                                        bankName: compactProductText(bank.name, 60),
                                                        deep: /^#[0-9a-f]{3,8}$/i.test(String(bank.deep || '')) ? bank.deep : '#2b2b30',
                                                        light: /^#[0-9a-f]{3,8}$/i.test(String(bank.light || '')) ? bank.light : '#4a4a52',
                                                        logo: bank.logo === true,
                                                        pan: pan,
                                                        holder: compactProductText(c.holder, 80),
                                                        amount: Math.round(c.amount),
                                                        expiresAt: typeof c.expiresAt === 'string' ? c.expiresAt : '',
                                                        claim: c.claim === true,
                                                        status: typeof c.status === 'string' ? c.status : 'PENDING',
                                                        lang: c.lang === 'en' ? 'en' : 'fa',
                                                        // Pay first: the shipping details are asked right after.
                                                        needsDetails: c.needsDetails === true,
                                                }
                                        }
                                } catch (e) {
                                        /* malformed marker is removed, never displayed */
                                }
                        }
                        cursor = bounds.tokenEnd
                }
                return { raw: out.join(''), cardPay: card }
        }

        function copyToClipboard(text, done) {
                function fallback() {
                        try {
                                var area = document.createElement('textarea')
                                area.value = text
                                // 16px + readonly: iOS zooms the page into a focused field under 16px.
                                area.setAttribute('readonly', '')
                                area.style.cssText = 'position:fixed;opacity:0;top:0;left:0;font-size:16px'
                                document.body.appendChild(area)
                                area.select()
                                area.setSelectionRange(0, area.value.length)
                                if (document.execCommand('copy')) done()
                                document.body.removeChild(area)
                        } catch (e) {
                                /* the number stays visible to copy by hand */
                        }
                }
                if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, fallback)
                else fallback()
        }

        var CARDPAY_LABELS = {
                fa: { PENDING: 'منتظر واریز شما', CLAIMED: 'در حال بررسی واریز', PAID: 'پرداخت تأیید شد', EXPIRED: 'مهلت پرداخت تمام شد', FAILED: 'واریزی پیدا نشد', CANCELLED: 'لغو شد' },
                en: { PENDING: 'Waiting for your transfer', CLAIMED: 'Checking your transfer', PAID: 'Payment confirmed', EXPIRED: 'This payment has expired', FAILED: 'No transfer was found', CANCELLED: 'Cancelled' },
        }

        /** The business's bank card, the exact amount, copy buttons and the live state. */
        function renderCardPay(c) {
                var fa = c.lang !== 'en'
                var grouped = function (n) { return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',') }
                var box = el('div', 'vgt-cardpay')
                box.setAttribute('dir', fa ? 'rtl' : 'ltr')
                var head = el('div', 'vgt-cp-head')
                var title = el('span')
                title.textContent = c.title || ((fa ? 'سفارش ' : 'Order ') + c.code)
                var tag = el('span', 'vgt-cp-tag')
                tag.textContent = fa ? 'کارت‌به‌کارت' : 'Card transfer'
                head.appendChild(title)
                head.appendChild(tag)
                box.appendChild(head)

                var face = el('div', 'vgt-cp-face')
                face.style.background = 'linear-gradient(140deg,' + c.light + ',' + c.deep + ' 78%)'
                var bank = el('div', 'vgt-cp-bank')
                if (c.logo && c.bankKey) {
                        var img = document.createElement('img')
                        img.alt = ''
                        img.loading = 'lazy'
                        img.src = base + '/brands/banks/' + c.bankKey + '-mono.svg'
                        bank.appendChild(img)
                }
                var bankName = el('span')
                bankName.textContent = c.bankName
                bank.appendChild(bankName)
                var panEl = el('div', 'vgt-cp-pan')
                panEl.textContent = c.pan.replace(/(\d{4})(?=\d)/g, '$1 ')
                var holder = el('div', 'vgt-cp-holder')
                holder.textContent = c.holder || ''
                face.appendChild(bank)
                face.appendChild(panEl)
                face.appendChild(holder)
                box.appendChild(face)

                // Paid: a green panel in the bank card's place (and the address ask, pay first).
                var paid = el('div', 'vgt-cp-paid', '<i>' + svg('tick') + '</i>')
                var paidTitle = el('b')
                paidTitle.textContent = fa ? 'پرداخت تأیید شد' : 'Payment confirmed'
                var paidAmount = el('span')
                var paidFigure = el('em')
                paidFigure.textContent = grouped(c.amount)
                paidAmount.appendChild(paidFigure)
                paidAmount.appendChild(document.createTextNode(fa ? ' تومان' : ' Toman'))
                paid.appendChild(paidTitle)
                paid.appendChild(paidAmount)
                if (c.needsDetails) {
                        var after = el('span')
                        after.textContent = fa
                                ? 'حالا نام، شماره و آدرس ارسال رو همین‌جا بفرستید.'
                                : 'Now send your name, phone and shipping address right here.'
                        paid.appendChild(after)
                }
                box.appendChild(paid)

                var details = el('div')
                details.style.cssText = 'display:flex;flex-direction:column;gap:9px;'
                function copyRow(label, shown, value) {
                        var row = el('div', 'vgt-cp-row')
                        var text = el('span')
                        var small = el('small')
                        small.textContent = label
                        var strong = el('b')
                        strong.textContent = shown
                        text.appendChild(small)
                        text.appendChild(strong)
                        var btn = el('button', 'vgt-cp-copy')
                        btn.type = 'button'
                        btn.textContent = fa ? 'کپی' : 'Copy'
                        btn.addEventListener('click', function () {
                                copyToClipboard(value, function () {
                                        btn.setAttribute('data-done', '1')
                                        btn.textContent = fa ? 'کپی شد' : 'Copied'
                                        setTimeout(function () {
                                                btn.removeAttribute('data-done')
                                                btn.textContent = fa ? 'کپی' : 'Copy'
                                        }, 1500)
                                })
                        })
                        row.appendChild(text)
                        row.appendChild(btn)
                        details.appendChild(row)
                }
                copyRow(fa ? 'شماره کارت' : 'Card number', c.pan.replace(/(\d{4})(?=\d)/g, '$1 '), c.pan)
                // Bank apps take rials; a toman figure pasted there sends a tenth of the money.
                copyRow(fa ? 'مبلغ دقیق (ریال)' : 'Exact amount (Rial)', grouped(c.amount * 10), String(c.amount * 10))
                var note = el('div', 'vgt-cp-note')
                // Rials only: a second figure in tomans gets typed into the bank app by mistake.
                note.textContent = fa
                        ? 'همین عدد را به ریال، بدون رُند کردن واریز کنید.'
                        : 'Transfer exactly this many rials, not rounded.'
                details.appendChild(note)
                box.appendChild(details)

                var state = el('div', 'vgt-cp-state')
                state.setAttribute('role', 'status')
                state.setAttribute('aria-live', 'polite')
                var stateDot = el('span', 'vgt-cp-dot')
                stateDot.setAttribute('aria-hidden', 'true')
                var stateText = el('span')
                state.appendChild(stateDot)
                state.appendChild(stateText)
                box.appendChild(state)
                var claim = null
                if (c.claim) {
                        claim = el('button', 'vgt-cp-claim')
                        claim.type = 'button'
                        claim.textContent = fa ? 'واریز کردم ولی تأیید نشد' : 'I paid, but it is not confirmed'
                        box.appendChild(claim)
                }
                // Three minutes after the card was sent (its deadline minus the fixed twenty):
                // most transfers are matched by the bank SMS before that.
                var claimAt = new Date(c.expiresAt).getTime() - 17 * 60000
                if (claim && claimAt > Date.now()) setTimeout(function () { paint() }, claimAt - Date.now() + 50)

                var status = c.status
                var timer = null
                function paint() {
                        var open = status === 'PENDING' || status === 'CLAIMED'
                        var label = CARDPAY_LABELS[fa ? 'fa' : 'en'][status] || status
                        if (status === 'PENDING') {
                                var left = Math.max(0, Math.ceil((new Date(c.expiresAt).getTime() - Date.now()) / 60000))
                                if (left) label += fa ? ' · ' + left.toLocaleString('fa-IR') + ' دقیقه مهلت' : ' · ' + left + ' min left'
                        }
                        stateText.textContent = label
                        stateDot.style.display = status === 'PENDING' ? '' : 'none'
                        state.setAttribute('data-s', status)
                        details.style.display = open ? 'flex' : 'none'
                        face.style.display = status === 'PAID' ? 'none' : ''
                        paid.style.display = status === 'PAID' ? '' : 'none'
                        if (open) face.removeAttribute('data-off')
                        else face.setAttribute('data-off', '1')
                        if (claim) claim.style.display = status === 'PENDING' && Date.now() >= claimAt ? '' : 'none'
                }
                function poll() {
                        // The card left the page (conversation cleared): stop asking.
                        if (!box.isConnected && timer !== null) return
                        fetch(base + '/api/pay/status/' + c.authority, { cache: 'no-store' })
                                .then(function (r) { return r.ok ? r.json() : null })
                                .then(function (data) {
                                        if (data && data.status) {
                                                status = data.status
                                                paint()
                                        }
                                })
                                .catch(function () {})
                                .then(function () {
                                        if (status === 'PENDING' || status === 'CLAIMED') timer = setTimeout(poll, document.hidden ? 15000 : 5000)
                                })
                }
                if (claim) {
                        claim.addEventListener('click', function () {
                                claim.disabled = true
                                fetch(base + '/api/pay/status/' + c.authority, { method: 'POST' })
                                        .then(function (r) { return r.json() })
                                        .then(function (data) {
                                                if (data && data.status) status = data.status
                                        })
                                        .catch(function () {})
                                        .then(function () {
                                                claim.disabled = false
                                                paint()
                                        })
                        })
                }
                paint()
                poll()
                return box
        }

        function parseAssistant(raw, done) {
                var cp = extractCardPay(raw, done)
                var co = extractCheckout(cp.raw, done)
                raw = co.raw
                var cards = []
                var visible = []
                var seen = {}
                var cursor = 0
                while (cursor < raw.length) {
                        var start = raw.indexOf(PRODUCT_PREFIX, cursor)
                        if (start === -1) {
                                visible.push(raw.slice(cursor))
                                break
                        }
                        visible.push(raw.slice(cursor, start))
                        var jsonStart = start + PRODUCT_PREFIX.length
                        var bounds = productTokenBounds(raw, jsonStart)
                        if (!bounds) break

                        if (done && cards.length < MAX_SHOWCASE_PRODUCTS) {
                                try {
                                        var p = JSON.parse(raw.slice(jsonStart, bounds.jsonEnd))
                                        var name = compactProductText(p && p.name, 120)
                                        var identity = compactProductText(p && p.id, 80) || name.toLocaleLowerCase()
                                        if (name && !seen[identity]) {
                                                seen[identity] = true
                                                cards.push({
                                                        id: compactProductText(p.id, 80),
                                                        name: name,
                                                        price: p.price != null ? compactProductText(String(p.price), 60) : '',
                                                        desc: compactProductText(p.desc || p.description, 240),
                                                        badge: compactProductText(p.badge, 28),
                                                        image: safeHttpUrl(p.image || p.imageUrl),
                                                        url: safeHttpUrl(p.url || p.productUrl),
                                                        specs: productSpecs(p),
                                                        cart: typeof p.cart === 'number' && p.cart > 0 && p.cart < 1e12 ? Math.floor(p.cart) : 0,
                                                })
                                        }
                                } catch (e) {
                                        /* malformed marker is removed, never displayed */
                                }
                        }
                        cursor = bounds.tokenEnd
                }
                var text = visible.join('')
                return { text: text.replace(/\n{3,}/g, '\n\n').trim(), cards: cards, checkout: co.checkout, cardPay: cp.cardPay }
        }

        function renderCard(p) {
                var card = el('article', 'vgt-card')
                if (p.image) {
                        var image = document.createElement('img')
                        image.className = 'vgt-card-image'
                        image.src = p.image
                        image.alt = p.name
                        image.loading = 'lazy'
                        image.decoding = 'async'
                        image.width = 320
                        image.height = 240
                        card.appendChild(image)
                } else {
                        card.appendChild(el('div', 'vgt-card-image vgt-card-placeholder', svg('box')))
                }
                var row = el('div', 'vgt-card-row')
                var main = el('div', 'vgt-card-main')
                var top = el('div', 'vgt-card-top')
                var name = el('div', 'vgt-card-name')
                name.textContent = p.name
                top.appendChild(name)
                if (p.badge) {
                        var badge = el('span', 'vgt-card-badge')
                        badge.textContent = p.badge
                        top.appendChild(badge)
                }
                main.appendChild(top)
                if (p.desc) {
                        var desc = el('div', 'vgt-card-desc')
                        desc.textContent = p.desc
                        main.appendChild(desc)
                }
                if (p.specs && p.specs.length) {
                        var specs = el('div', 'vgt-card-specs')
                        for (var i = 0; i < p.specs.length; i++) {
                                var spec = el('span', 'vgt-card-spec')
                                spec.textContent = p.specs[i]
                                specs.appendChild(spec)
                        }
                        main.appendChild(specs)
                }
                if (p.price) {
                        var price = el('div', 'vgt-card-price')
                        price.textContent = p.price
                        main.appendChild(price)
                }
                row.appendChild(main)
                card.appendChild(row)
                if (p.url) {
                        var link = el('a', 'vgt-card-link')
                        link.href = p.url
                        link.target = '_blank'
                        link.rel = 'noopener noreferrer'
                        link.textContent = t('مشاهده محصول', 'View product')
                        if (p.cart && siteStore.owns(p.url)) {
                                // The widget sits on the store's own site: «افزودن به سبد» goes
                                // straight into the visitor's real WooCommerce cart.
                                var actions = el('div', 'vgt-card-actions')
                                link.className = 'vgt-card-link vgt-card-ghost'
                                link.target = '_self'
                                link.removeAttribute('rel')
                                link.textContent = t('مشاهده', 'View')
                                actions.appendChild(siteCartButton(p.cart))
                                actions.appendChild(link)
                                card.appendChild(actions)
                        } else {
                                card.appendChild(link)
                        }
                } else {
                        var noLink = el('div', 'vgt-card-no-link')
                        noLink.textContent = t('برای اطلاعات بیشتر پیام دهید', 'Message us for details')
                        card.appendChild(noLink)
                }
                return card
        }

        /** ASCII digits → Persian, so the card count matches the rest of the RTL UI. */
        function faDigits(value) {
                return String(value).replace(/[0-9]/g, function (digit) {
                        return '۰۱۲۳۴۵۶۷۸۹'.charAt(Number(digit))
                })
        }

        function prefersReducedMotion() {
                return !!(
                        window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches
                )
        }

        /**
         * Build the product-rail shell: a control bar (count + prev/next + "see all"
         * grid toggle), the snapping scroller itself and a scroll progress bar.
         *
         * Controls stay hidden while every card already fits, so a single-product
         * reply looks exactly as before. `shell.vgtSync` is the remeasure hook the
         * card rebuild and the shared resize listener call.
         */
        function createRailShell() {
                var rtl = isRtl()
                var shell = el('div', 'vgt-rail-shell')
                var bar = el('div', 'vgt-rail-bar')
                var count = el('span', 'vgt-rail-count', svg('box') + '<span></span>')
                var countLabel = count.querySelector('span')
                var nav = el('div', 'vgt-rail-nav')
                var prev = el('button', 'vgt-rail-btn', svg(rtl ? 'chevronR' : 'chevronL'))
                prev.type = 'button'
                prev.setAttribute('aria-label', t('محصول قبلی', 'Previous product'))
                prev.title = prev.getAttribute('aria-label')
                var next = el('button', 'vgt-rail-btn', svg(rtl ? 'chevronL' : 'chevronR'))
                next.type = 'button'
                next.setAttribute('aria-label', t('محصول بعدی', 'Next product'))
                next.title = next.getAttribute('aria-label')
                var toggle = el('button', 'vgt-rail-toggle')
                toggle.type = 'button'
                nav.appendChild(prev)
                nav.appendChild(next)
                bar.appendChild(count)
                bar.appendChild(nav)
                bar.appendChild(toggle)

                var rail = el('div', 'vgt-card-rail')
                rail.tabIndex = 0
                rail.setAttribute('role', 'region')
                rail.setAttribute('aria-label', t('ویترین محصولات پیشنهادی', 'Recommended products'))

                var track = el('div', 'vgt-rail-progress')
                track.setAttribute('aria-hidden', 'true')
                var thumb = el('div', 'vgt-rail-thumb')
                track.appendChild(thumb)

                shell.appendChild(bar)
                shell.appendChild(rail)
                shell.appendChild(track)

                var expanded = false

                function paintToggle() {
                        toggle.innerHTML = expanded ? svg('rows') : svg('grid')
                        var span = document.createElement('span')
                        span.textContent = expanded
                                ? t('نمایش کشویی', 'Carousel')
                                : t('همه محصولات', 'See all')
                        toggle.appendChild(span)
                        toggle.setAttribute('aria-expanded', expanded ? 'true' : 'false')
                }

                function sync() {
                        var total = rail.children.length
                        countLabel.textContent = total
                                ? t(
                                          faDigits(total) + ' محصول',
                                          total + (total === 1 ? ' product' : ' products'),
                                  )
                                : ''
                        // In grid mode every card is already visible, so only the way back
                        // to the carousel stays on screen.
                        var max = Math.max(0, rail.scrollWidth - rail.clientWidth)
                        var pos = Math.min(Math.abs(rail.scrollLeft), max)
                        var overflowing = !expanded && max > 4
                        if (overflowing) rail.classList.add('vgt-draggable')
                        else rail.classList.remove('vgt-draggable')
                        nav.style.display = overflowing ? '' : 'none'
                        track.style.display = overflowing ? '' : 'none'
                        // Once expanded the toggle is the only way back, so it never hides.
                        toggle.style.display = expanded || max > 4 ? '' : 'none'
                        if (!overflowing) return
                        prev.disabled = pos <= 4
                        next.disabled = max - pos <= 4
                        var ratio = rail.scrollWidth > 0 ? Math.min(1, rail.clientWidth / rail.scrollWidth) : 1
                        var width = Math.max(18, Math.round(ratio * 100))
                        var offset = (pos / max) * (100 - width)
                        thumb.style.width = width + '%'
                        // margin-inline-start by hand: keeps old WebKit in RTL correct.
                        thumb.style.marginLeft = isRtl() ? '' : offset + '%'
                        thumb.style.marginRight = isRtl() ? offset + '%' : ''
                }

                function step(towardEnd) {
                        var card = rail.firstElementChild
                        var amount = Math.min(
                                (card ? card.offsetWidth : rail.clientWidth * 0.8) + 12,
                                Math.max(rail.clientWidth, 1),
                        )
                        var delta = amount * (towardEnd ? 1 : -1) * (isRtl() ? -1 : 1)
                        // Older Safari ignores the options form of scrollBy() instead of
                        // throwing, so feature-detect smooth scrolling and step directly
                        // when it is missing.
                        var smooth =
                                !prefersReducedMotion() &&
                                document.documentElement &&
                                'scrollBehavior' in document.documentElement.style &&
                                typeof rail.scrollBy === 'function'
                        if (smooth) {
                                rail.scrollBy({ left: delta, behavior: 'smooth' })
                        } else {
                                rail.scrollLeft += delta
                        }
                }

                // `sync` reads layout, and touch scrolling fires far more often than a
                // frame, so coalesce scroll-driven remeasurement into one frame.
                var pending = null
                function scheduleSync() {
                        if (pending !== null) return
                        if (!window.requestAnimationFrame) {
                                sync()
                                return
                        }
                        pending = window.requestAnimationFrame(function () {
                                pending = null
                                sync()
                        })
                }

                prev.addEventListener('click', function () {
                        step(false)
                })
                next.addEventListener('click', function () {
                        step(true)
                })
                toggle.addEventListener('click', function () {
                        expanded = !expanded
                        // Assigning className avoids classList.toggle()'s two-argument form,
                        // which older mobile browsers do not implement.
                        rail.className = expanded ? 'vgt-card-rail vgt-grid' : 'vgt-card-rail'
                        if (!expanded) rail.scrollLeft = 0
                        paintToggle()
                        sync()
                })
                rail.addEventListener('scroll', scheduleSync)

                // Touch/pen keep native momentum scrolling. Desktop mouse users can
                // grab anywhere on the cards and drag the rail with 1:1 tracking.
                var drag = null
                var suppressClick = false
                var clickResetTimer = null
                rail.addEventListener('pointerdown', function (event) {
                        if (
                                event.pointerType !== 'mouse' ||
                                event.button !== 0 ||
                                expanded ||
                                rail.scrollWidth - rail.clientWidth <= 4
                        ) return
                        if (clickResetTimer !== null) {
                                clearTimeout(clickResetTimer)
                                clickResetTimer = null
                        }
                        suppressClick = false
                        drag = {
                                pointerId: event.pointerId,
                                startX: event.clientX,
                                startScrollLeft: rail.scrollLeft,
                                moved: false,
                        }
                })
                rail.addEventListener('pointermove', function (event) {
                        if (!drag || drag.pointerId !== event.pointerId) return
                        var delta = event.clientX - drag.startX
                        if (!drag.moved && Math.abs(delta) < 8) return
                        if (!drag.moved) {
                                drag.moved = true
                                if (rail.setPointerCapture) rail.setPointerCapture(event.pointerId)
                                rail.classList.add('vgt-dragging')
                        }
                        event.preventDefault()
                        rail.scrollLeft = drag.startScrollLeft - delta
                })
                function finishDrag(event) {
                        if (!drag || drag.pointerId !== event.pointerId) return
                        if (rail.hasPointerCapture && rail.hasPointerCapture(event.pointerId)) {
                                rail.releasePointerCapture(event.pointerId)
                        }
                        var moved = drag.moved
                        drag = null
                        rail.classList.remove('vgt-dragging')
                        if (!moved || event.type === 'pointercancel') return
                        // Suppress only the click emitted by this drag, then immediately
                        // restore normal product CTA clicks.
                        suppressClick = true
                        clickResetTimer = setTimeout(function () {
                                suppressClick = false
                                clickResetTimer = null
                        }, 0)
                }
                rail.addEventListener('pointerup', finishDrag)
                rail.addEventListener('pointercancel', finishDrag)
                rail.addEventListener('dragstart', function (event) {
                        event.preventDefault()
                })
                rail.addEventListener(
                        'click',
                        function (event) {
                                if (!suppressClick) return
                                event.preventDefault()
                                event.stopPropagation()
                                suppressClick = false
                        },
                        true,
                )

                paintToggle()
                shell.vgtSync = sync
                return shell
        }

        // One shared resize listener for every rail on screen — a per-message
        // listener would leak for the lifetime of a long conversation.
        var railResizeBound = false
        function bindRailResize() {
                if (railResizeBound) return
                railResizeBound = true
                window.addEventListener('resize', function () {
                        var shells = root.querySelectorAll('.vgt-rail-shell')
                        for (var i = 0; i < shells.length; i++) {
                                if (shells[i].vgtSync) shells[i].vgtSync()
                        }
                })
        }

        function actionChip(label, message) {
                var btn = el('button', 'vgt-action', svg('arrow'))
                btn.type = 'button'
                var span = document.createElement('span')
                span.textContent = label
                btn.insertBefore(span, btn.firstChild)
                btn.addEventListener('click', function () {
                        send(message)
                })
                return btn
        }

        /**
         * (Re)render one assistant turn from its raw streamed text into `group`:
         * source chip (catalog) + text bubble + product cards + action chips.
         * Called on every delta — cheap because it only appends what's new.
         */
        function renderAssistantGroup(group, raw, done) {
                var parsed = parseAssistant(raw, done)

                // text bubble
                var msg = group.querySelector('.vgt-msg')
                if (parsed.text) {
                        if (!msg) {
                                msg = el('div', 'vgt-msg vgt-bot')
                                group.appendChild(msg)
                        }
                        // Render markdown (bold, italic, lists, headings) — safe because
                        // renderMarkdown() escapes HTML before applying markers.
                        var html = renderMarkdown(parsed.text)
                        if (msg.getAttribute('data-raw') !== parsed.text) {
                                msg.innerHTML = html
                                msg.setAttribute('data-raw', parsed.text)
                        }
                } else if (done && msg) {
                        msg.remove()
                }

                // source chip — appears once the first card is complete
                if (parsed.cards.length > 0 && !group.querySelector('.vgt-source')) {
                        var chip = el('div', 'vgt-source', svg('box') + '<span>' + '</span>')
                        chip.querySelector('span').textContent = t(
                                'از کاتالوگ محصول',
                                'From the product catalog',
                        )
                        group.insertBefore(chip, group.firstChild)
                }
                if (parsed.cards.length > 0) group.classList.add('vgt-has-cards')

                // Cards are rebuilt only when their trusted identity changes.
                // This keeps SSE replacement deterministic without doing DOM work
                // for every text delta.
                var shell = group.querySelector('.vgt-rail-shell')
                if (parsed.cards.length > 0 && !shell) {
                        shell = createRailShell()
                        group.appendChild(shell)
                        bindRailResize()
                }
                var rail = shell ? shell.querySelector('.vgt-card-rail') : null
                var signature = parsed.cards.map(function (card) {
                        return card.id || card.name
                }).join('|')
                if (rail && group.getAttribute('data-card-signature') !== signature) {
                        while (rail.firstChild) rail.removeChild(rail.firstChild)
                        for (var i = 0; i < parsed.cards.length; i++) {
                                rail.appendChild(renderCard(parsed.cards[i]))
                        }
                        group.setAttribute('data-card-signature', signature)
                        // Cards land asynchronously (images still loading), so measure once
                        // now for the button state and again after layout settles.
                        if (shell.vgtSync) {
                                shell.vgtSync()
                                setTimeout(shell.vgtSync, 60)
                        }
                }

                // checkout card — once, when the reply carries a payment link
                if (done && parsed.checkout && !group.querySelector('.vgt-checkout')) {
                        group.appendChild(renderCheckout(parsed.checkout))
                }

                // payment-gateway card — once, when the reply carries the business's card
                if (done && parsed.cardPay && !group.querySelector('.vgt-cardpay')) {
                        group.appendChild(renderCardPay(parsed.cardPay))
                }

                // action chips — once, after streaming finished, for the first card
                if (done && parsed.cards.length > 0 && !group.querySelector('.vgt-actions')) {
                        var name = parsed.cards[0].name
                        var actions = el('div', 'vgt-actions')
                        actions.appendChild(
                                actionChip(
                                        t('دیدن مشخصات', 'View specs'),
                                        t(
                                                'مشخصات کامل «' + name + '» را بگو',
                                                'Show me the full specs of "' + name + '"',
                                        ),
                                ),
                        )
                        actions.appendChild(
                                actionChip(
                                        t('مقایسه', 'Compare'),
                                        t(
                                                '«' + name + '» را با گزینه‌های مشابه مقایسه کن',
                                                'Compare "' + name + '" with similar options',
                                        ),
                                ),
                        )
                        actions.appendChild(
                                actionChip(
                                        t('موجودیه؟', 'In stock?'),
                                        t('موجودی «' + name + '» چطوره؟', 'Is "' + name + '" in stock?'),
                                ),
                        )
                        group.appendChild(actions)
                }

                scrollDown()
        }

        function errorText(code) {
		// OPERATOR_ACTIVE means the message WAS delivered — a human took over.
		// Showing "failed, try again" made visitors resend, filling the
		// operator inbox with duplicates of the same question.
		if (code === 'OPERATOR_ACTIVE')
			return t(
				'پیام شما ثبت شد و همکار ما به‌زودی پاسخ می‌دهد.',
				'Your message was received — a team member will reply shortly.',
			)
		if (code === 'WIDGET_DISABLED')
			return t(
				'گفتگوی آنلاین این سایت در حال حاضر غیرفعال است.',
				'Live chat is currently disabled for this site.',
			)
		if (code === 'LEAD_REQUIRED')
			return t(
				'برای شروع گفتگو لطفاً نام و شماره تماس خود را وارد کنید.',
				'Please enter your name and phone number to start the chat.',
			)
		if (code === 'PLAN_BLOCKED')
			return t(
				'گفتگوی آنلاین این سایت موقتاً در دسترس نیست.',
				'Live chat is temporarily unavailable for this site.',
			)
                if (code === 'RATE_LIMIT')
                        return t(
                                'پیام‌های زیادی ارسال شد. لطفاً چند لحظه صبر کنید.',
                                'Too many messages. Please wait a moment.',
                        )
                if (code === 'FORBIDDEN_ORIGIN')
                        return t(
                                'این ویجت برای نمایش روی این دامنه مجاز نیست.',
                                'This widget is not allowed on this domain.',
                        )
                return t(
                        'خطا در دریافت پاسخ. دوباره تلاش کنید.',
                        'Failed to get a response. Please try again.',
                )
        }

        function isRetryableError(code) {
                return ['OPERATOR_ACTIVE', 'WIDGET_DISABLED', 'LEAD_REQUIRED', 'PLAN_BLOCKED', 'FORBIDDEN_ORIGIN']
                        .indexOf(code || '') === -1
        }

        function send(preset, retrying, audio) {
                var text = audio ? '' : (preset != null ? preset : input.value).trim()
                if ((!text && !audio) || streaming || recentView) return
                // Block sending until the lead-capture form is filled (when required).
                if (config.leadCapture && !leadCaptured && !conversationToken) return
                if (preset == null) {
                        input.value = ''
                        autoGrow()
                }
                clearIntro()
                // A voice question gets no bubble until the server sends its words:
                // the input says it is turning speech into text, then the text goes out.
                var userBubble = !retrying && !audio ? bubble('user', text) : null
                if (audio) setTranscribing(true)
                // This message is unread until the assistant answers (one tick). A
                // retry puts back the tick its failed attempt took away.
                var tickMark = null
                if (userBubble) {
                        tickMark = userBubble.parentNode.querySelector('.vgt-ticks')
                } else if (retrying) {
                        var userWraps = body.querySelectorAll('.vgt-bubble-wrap.vgt-user')
                        var lastWrap = userWraps[userWraps.length - 1]
                        if (lastWrap && !lastWrap.querySelector('.vgt-ticks')) {
                                tickMark = lastWrap.appendChild(el('span', 'vgt-ticks'))
                        }
                }
                if (tickMark) {
                        if (unseenCount !== null) unseenCount += 1
                        renderTicks()
                }
                // A message that never reached us shows no tick (the error row says
                // why) and must not shift the count onto the messages before it.
                // OPERATOR_ACTIVE is not a failure: the message waits for a person.
                function dropTick(code) {
                        if (code === 'OPERATOR_ACTIVE' || !tickMark) return
                        if (tickMark.parentNode) tickMark.parentNode.removeChild(tickMark)
                        tickMark = null
                        if (unseenCount !== null) unseenCount = Math.max(0, unseenCount - 1)
                        renderTicks()
                }
                setStreaming(true)
                setOperatorTyping(false)
                // A voice question shows the typing dots only once its words are in.
                var typing = audio ? null : showTyping()
                var heardWords = false
                // The voice question's capsule, or null when this failure is a chat row.
                function voiceFault(code) {
                        var f = audio && !heardWords ? voiceFailure(code) : null
                        if (f) showIsland(f, audio)
                        return !!f
                }
                var group = null
                var raw = ''
                function dropTyping() {
                        if (typing && typing.parentNode) typing.remove()
                }
                // The voice question's words arrived: they go out as the visitor's text.
                function heard(words) {
                        heardWords = true
                        setTranscribing(false)
                        if (!words || retrying || userBubble) return
                        text = words
                        userBubble = bubble('user', words)
                        userBubble.insertAdjacentHTML('afterbegin', svg('mic', 'vgt-voice-ic'))
                        userBubble.style.removeProperty('width')
                        userBubble.style.removeProperty('max-width')
                        // +22px leaves room for the mic icon before the text.
                        fitBubble(userBubble, words, 22)
                        tickMark = userBubble.parentNode.querySelector('.vgt-ticks')
                        if (tickMark) {
                                if (unseenCount !== null) unseenCount += 1
                                renderTicks()
                        }
                        if (!group) typing = showTyping()
                }

                function ensureGroup() {
                        if (!group) {
                                dropTyping()
                                group = el('div', 'vgt-group')
                                body.appendChild(group)
                        }
                        return group
                }

                var payload = { message: text }
                if (conversationId && conversationToken) {
                        payload.conversationId = conversationId
                        payload.conversationToken = conversationToken
                }
                // Attach the lead-form identity until a conversation exists, so the
                // server can create/attach the CRM contact and greet by name.
                //
                // Keyed on conversationId, NOT on a flag latched at request time: a
                // first message that failed transiently (429, network blip, 5xx) left
                // the old `visitorSent` flag true with no conversation created, so
                // every retry arrived with neither conversationId nor lead fields and
                // the server answered LEAD_REQUIRED forever — an unrecoverable
                // deadlock until a full page reload.
                if (!conversationId && (visitorName || visitorPhone)) {
                        if (visitorName) payload.visitorName = visitorName
                        if (visitorPhone) payload.visitorPhone = visitorPhone
                }
                var request
                if (audio) {
                        var form = new FormData()
                        form.append('audio', audio, 'voice.' + (audio.type.indexOf('mp4') !== -1 ? 'm4a' : audio.type.indexOf('ogg') !== -1 ? 'ogg' : 'webm'))
                        Object.keys(payload).forEach(function (key) {
                                if (key !== 'message' && payload[key]) form.append(key, payload[key])
                        })
                        request = { method: 'POST', body: form }
                } else {
                        request = {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify(payload),
                        }
                }
                fetch(base + '/api/widget/' + agentId + '/chat', request)
                        .then(function (res) {
                                if (!res.ok || !res.body) setTranscribing(false)
                                if (!res.ok || !res.body) {
                                        return res
                                                .json()
                                                .catch(function () {
                                                        return {}
                                                })
                                                .then(function (d) {
                                                        dropTyping()
                                                        var code = d && d.error
                                                        dropTick(code)
                                                        if (code === 'VOICE_DISABLED') config.voiceInput = false
                                                        if (!voiceFault(code))
                                                                bubble('error', errorText(code), {
                                                                        retryText: !audio && isRetryableError(code) ? text : null,
                                                                })
                                                        setStreaming(false)
                                                })
                                }
                                var issuedToken = res.headers.get('x-vigent-conversation-token')
                                var reader = res.body.getReader()
                                var decoder = new TextDecoder()
                                var buf = ''
                                function pump() {
                                        return reader.read().then(function (r) {
                                                if (r.done) {
                                                        setTranscribing(false)
                                                        dropTyping()
                                                        if (group) renderAssistantGroup(group, raw, true)
                                                        setStreaming(false)
                                                        return
                                                }
                                                buf += decoder.decode(r.value, { stream: true })
                                                var parts = buf.split('\n\n')
                                                buf = parts.pop()
                                                parts.forEach(function (p) {
                                                        var line = p.trim()
                                                        if (line.indexOf('data:') !== 0) return
                                                        try {
                                                                var evt = JSON.parse(line.slice(5).trim())
                                                                if (evt.type === 'transcript' && typeof evt.text === 'string') {
                                                                        heard(evt.text)
                                                                } else if (evt.type === 'meta') {
                                                                        if (evt.conversationId) {
                                                                                if (evt.conversationId !== conversationId) {
                                                                                        closeLive()
                                                                                        pendingLive = []
                                                                                        conversationView++
                                                                                        conversationToken = null
                                                                                }
                                                                                conversationId = evt.conversationId
                                                                                conversationToken = issuedToken || conversationToken
                                                                                if (conversationToken) {
                                                                                        var now = Date.now()
                                                                                        rememberConversation(conversationId, conversationToken, text || t('پیام صوتی', 'Voice message'), now)
                                                                                        saveStoredConv(conversationId, conversationToken, now)
                                                                                }
                                                                        }
                                                                } else if (evt.type === 'delta') {
                                                                        raw += evt.text
                                                                        // The assistant is answering: it has read everything.
                                                                        if (unseenCount) setUnseen(0)
                                                                        renderAssistantGroup(ensureGroup(), raw, false)
                                                                } else if (evt.type === 'replace' && typeof evt.text === 'string') {
                                                                        raw = evt.text
                                                                        if (unseenCount) setUnseen(0)
                                                                        renderAssistantGroup(ensureGroup(), raw, true)
                                                                } else if (evt.type === 'done') {
                                                                        dropTyping()
                                                                        if (group) renderAssistantGroup(group, raw, true)
                                                                        // The server emits the persisted assistant message id on
                                                                        // `done`; bind it to the group so operator-message polling
                                                                        // can dedup it (data-message-id).
                                                                        if (group && evt.messageId) {
                                                                                group.setAttribute('data-message-id', evt.messageId)
                                                                        }
                                                                } else if (evt.type === 'error' && !group) {
                                                                        setTranscribing(false)
                                                                        dropTyping()
                                                                        dropTick(evt.error)
                                                                        if (!voiceFault(evt.error))
                                                                                bubble('error', errorText(evt.error), {
                                                                                        retryText: isRetryableError(evt.error) ? text : null,
                                                                                })
                                                                }
                                                        } catch (e) {}
                                                })
                                                return pump()
                                        })
                                }
                                return pump()
                        })
                        .catch(function () {
                                setTranscribing(false)
                                dropTyping()
                                dropTick()
                                if (!voiceFault()) bubble('error', errorText(), { retryText: audio ? null : text })
                                setStreaming(false)
                        })
        }

        // 132px = COMPOSER_GEOMETRY.textareaMaxHeight; past it the textarea scrolls.
        function autoGrow() {
                input.style.height = 'auto'
                input.style.height = Math.min(input.scrollHeight, 132) + 'px'
        }

        // ---- Teaser (auto-greet) ----
        function showTeaser() {
                if (isOpen || teaserShown || !config.welcomeMessage) return
                teaserShown = true
                var tz = el('div', 'vgt-teaser')
                tz.textContent = config.welcomeMessage
                var x = el('button', 'vgt-teaser-x', svg('close'))
                x.setAttribute('aria-label', 'close')
                x.addEventListener('click', function (e) {
                        e.stopPropagation()
                        tz.remove()
                })
                tz.appendChild(x)
                tz.addEventListener('click', function () {
                        tz.remove()
                        toggle(true)
                })
                root.appendChild(tz)
        }

        function updateChatTabs() {
                // Also runs while the script is still starting up, before the header exists.
                if (!historyBtn) return
                var label = recentView ? t('بازگشت به گفتگو', 'Back to chat') : t('گفتگوهای اخیر', 'Recent chats')
                // Also whenever a chat is on screen: the list is where «گفتگوی جدید» lives.
                historyBtn.hidden = !recentView && !recentChats.length && !conversationId &&
                        !(body && body.querySelector('.vgt-msg'))
                historyBtn.setAttribute('aria-pressed', recentView ? 'true' : 'false')
                historyBtn.setAttribute('aria-label', label)
                historyBtn.title = label
                historyBtn.disabled = !!openingRecent || (!recentView && (streaming || !!recorder))
        }

        function showRecentChats(show) {
                recentView = show
                panel.classList.toggle('vgt-recent-active', show)
                updateChatTabs()
                if (show) {
                        closeLive()
                        recentError = ''
                        renderRecentChats()
                        recentPanel.scrollTop = 0
                } else {
                        autoGrow()
                        scrollDown(true)
                        openLive()
                }
        }

        // «۱۴:۳۰» today, «دیروز», then a short date — enough to tell chats apart.
        function recentWhen(ts) {
                var locale = t('fa-IR', 'en-US')
                var now = new Date()
                var today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
                try {
                        if (ts >= today) return new Date(ts).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })
                        if (ts >= today - 864e5) return t('دیروز', 'Yesterday')
                        return new Date(ts).toLocaleDateString(locale, { month: 'short', day: 'numeric' })
                } catch (e) {
                        return new Date(ts).toLocaleDateString()
                }
        }

        function renderRecentChats() {
                recentPanel.replaceChildren()
                var heading = el('h2', 'vgt-recent-h')
                heading.textContent = t('گفتگوهای اخیر', 'Recent chats')
                recentPanel.appendChild(heading)
                var start = el('button', 'vgt-recent-new', '<span class="vgt-recent-ic">' + svg('plus') + '</span>')
                start.type = 'button'
                start.appendChild(document.createTextNode(t('گفتگوی جدید', 'New chat')))
                start.disabled = !!openingRecent
                start.addEventListener('click', startNewChat)
                recentPanel.appendChild(start)
                if (recentError) {
                        var error = el('p', 'vgt-recent-error')
                        error.textContent = recentError
                        error.setAttribute('role', 'alert')
                        recentPanel.appendChild(error)
                }
                var chats = recentChats.filter(function (chat) { return Date.now() - chat.ts < CONVERSATION_MAX_AGE })
                if (!chats.length) {
                        var empty = el('p', 'vgt-recent-empty')
                        empty.textContent = t('گفتگوهای این مرورگر تا ۷ روز اینجا می‌مانند.', 'Chats from this browser stay here for 7 days.')
                        recentPanel.appendChild(empty)
                        return
                }
                var list = el('ul', 'vgt-recent-list')
                chats.forEach(function (chat) {
                        var row = el('li')
                        var current = chat.id === conversationId
                        var button = el('button', 'vgt-recent-row', '<span class="vgt-recent-ic">' + svg('chat') + '</span>')
                        button.type = 'button'
                        button.disabled = !!openingRecent
                        if (current) button.setAttribute('aria-current', 'true')
                        var copy = el('span', 'vgt-recent-copy')
                        var title = el('bdi', 'vgt-recent-title')
                        title.textContent = chat.title || t('گفتگو', 'Chat')
                        var meta = el('span', 'vgt-recent-meta')
                        var date = el('time')
                        date.dateTime = new Date(chat.ts).toISOString()
                        date.textContent = openingRecent === chat.id ? t('در حال باز کردن…', 'Opening…') : recentWhen(chat.ts)
                        meta.appendChild(date)
                        if (current) {
                                meta.appendChild(document.createTextNode('·'))
                                meta.appendChild(el('span', 'vgt-recent-now', t('گفتگوی فعلی', 'Current')))
                        }
                        copy.appendChild(title)
                        copy.appendChild(meta)
                        button.appendChild(copy)
                        button.insertAdjacentHTML('beforeend', svg(isRtl() ? 'chevronL' : 'chevronR', 'vgt-recent-go'))
                        button.addEventListener('click', function () { reopenChat(chat) })
                        row.appendChild(button)
                        list.appendChild(row)
                })
                recentPanel.appendChild(list)
        }

        function clearChat() {
                closeLive()
                conversationView++
                pendingLive = []
                historyLoaded = false
                unseenCount = null
                introVisible = false
                body.replaceChildren()
                body.classList.remove('vgt-lead-body')
                foot.style.display = ''
                input.value = ''
                autoGrow()
                updateSendState()
        }

        function startNewChat() {
                if (streaming || recorder || openingRecent) return
                conversationId = null
                conversationToken = null
                try { localStorage.removeItem(CONV_STORAGE_KEY) } catch (e) {}
                clearChat()
                showRecentChats(false)
                welcomeShown = true
                if (config.leadCaptureRequired && !visitorName && !visitorPhone) leadCaptured = false
                if (!renderLeadCapture()) renderIntro()
                if (isOpen) historyBtn.focus({ preventScroll: true })
        }

        function reopenChat(chat) {
                if (streaming || recorder || openingRecent) return
                // The chat on screen is already loaded: just go back to it.
                if (chat.id === conversationId && body.querySelector('.vgt-msg')) {
                        showRecentChats(false)
                        if (isOpen) historyBtn.focus({ preventScroll: true })
                        return
                }
                openingRecent = chat.id
                recentError = ''
                updateChatTabs()
                renderRecentChats()
                fetchHistory(chat.id, chat.token)
                        .then(function (res) {
                                if (res.status === 403 || res.status === 404) {
                                        saveRecentChats(recentChats.filter(function (entry) { return entry.id !== chat.id }))
                                        recentError = t('این گفتگو دیگر در دسترس نیست.', 'This chat is no longer available.')
                                        return null
                                }
                                if (!res.ok) throw new Error('HISTORY_UNAVAILABLE')
                                return res.json()
                        })
                        .then(function (data) {
                                if (!data) return
                                conversationId = chat.id
                                conversationToken = chat.token
                                saveStoredConv(chat.id, chat.token, chat.ts)
                                clearChat()
                                historyLoaded = true
                                renderHistory(data)
                                showRecentChats(false)
                        })
                        .catch(function () {
                                recentError = t('گفتگو باز نشد. دوباره تلاش کنید.', 'Could not open the chat. Try again.')
                        })
                        .finally(function () {
                                openingRecent = null
                                updateChatTabs()
                                if (recentView) renderRecentChats()
                                if (isOpen && !historyBtn.hidden) historyBtn.focus({ preventScroll: true })
                        })
        }

        function fetchHistory(id, token) {
                return fetch(base + '/api/widget/' + agentId + '/chat?conversationId=' + encodeURIComponent(id), {
                        cache: 'no-store',
                        headers: { Accept: 'application/json', 'X-Vigent-Conversation-Token': token },
                })
        }

        function renderHistory(data) {
                if (!data || !Array.isArray(data.messages) || !data.messages.length) return
                clearIntro()
                welcomeShown = true
                data.messages.forEach(function (m) {
                        if (m.role === 'user') {
                                bubble('user', m.content, { id: m.id })
                        } else {
                                var group = el('div', 'vgt-group')
                                body.appendChild(group)
                                renderAssistantGroup(group, m.content, true)
                                if (m.id) group.setAttribute('data-message-id', m.id)
                        }
                })
                setUnseen(data.unseen)
                setOperatorTyping(data.operatorTyping)
                scrollDown(true)
        }

        // Restore the last active thread when the visitor reopens the widget.
        function loadHistory() {
                if (historyLoaded || !conversationId || !conversationToken) return
                historyLoaded = true
                var view = conversationView
                fetchHistory(conversationId, conversationToken)
                        .then(function (res) { return res.ok ? res.json() : null })
                        .then(function (data) {
                                if (view !== conversationView || !data || body.querySelector('.vgt-msg,.vgt-lead')) return
                                var chat = recentChats.find(function (entry) { return entry.id === conversationId })
                                var first = Array.isArray(data.messages) && data.messages.find(function (message) { return message.role === 'user' })
                                if (chat && first && !chat.title) rememberConversation(chat.id, chat.token, first.content, chat.ts)
                                renderHistory(data)
                        })
                        .catch(function () {})
        }

        // Poll fallback for operator replies when the live connection is unavailable.
        function pollForNewMessages() {
                if (document.hidden || recentView || !conversationId || !conversationToken || streaming) return
                var view = conversationView
                fetchHistory(conversationId, conversationToken)
                        .then(function (res) { return res.ok ? res.json() : null })
                        .then(function (data) {
                                if (view === conversationView && !recentView) applyServerMessages(data)
                        })
                        .catch(function () {})
        }

        // Append server messages the visitor does not see yet (operator replies,
        // a reply that finished while the tab was away). Shared by the live
        // connection (W-2) and the slow safety poll.
        var pendingLive = []
        function applyServerMessages(data) {
                                if (!data || !Array.isArray(data.messages)) return
                                // A reply is streaming: wait for it to finish so it is not drawn twice.
                                // (Its own stream sets the ticks meanwhile.)
                                if (streaming) {
                                        pendingLive = pendingLive.concat(data.messages)
                                        return
                                }
                                // ── Dedup: collect every server message id already in the DOM ──
                                // Assistant messages live in .vgt-group containers (data-message-id
                                // set on the group); user messages live in .vgt-bubble-wrap
                                // containers (data-message-id set by bubble() when opts.id is
                                // present). We query BOTH classes so we don't miss either.
                                var seenIds = {}
                                var idd = body.querySelectorAll('[data-message-id]')
                                for (var i = 0; i < idd.length; i++) {
                                        seenIds[idd[i].getAttribute('data-message-id')] = true
                                }
                                // User bubbles typed locally have NO data-message-id, so dedup them
                                // by text content (first 80 chars). This prevents re-appending the
                                // visitor's own messages that the server echoes back.
                                var userTexts = {}
                                var userBubbles = body.querySelectorAll('.vgt-msg.vgt-user')
                                for (var j = 0; j < userBubbles.length; j++) {
                                        // NB: named `txt` (not `t`) so it can never shadow the t()
                                        // translation helper in this scope.
                                        var txt = (userBubbles[j].textContent || '').slice(0, 80)
                                        userTexts[txt] = true
                                }
                                var appended = false
                                data.messages.forEach(function (m) {
                                        // Skip user echoes — we already show what the visitor typed.
                                        if (m.role === 'user') {
                                                var key = (m.content || '').slice(0, 80)
                                                if (userTexts[key]) return
                                                // If we somehow missed a user bubble, render it.
                                                bubble('user', m.content, {
                                                        id: m.id,
                                                })
                                                appended = true
                                                return
                                        }
                                        // Assistant message — skip if we already have this server id.
                                        // This is the critical dedup that prevents flicker: without it,
                                        // every poll cycle would re-append ALL assistant messages.
                                        if (m.id && seenIds[m.id]) return
                                        var g = el('div', 'vgt-group')
                                        body.appendChild(g)
                                        renderAssistantGroup(g, m.content, true)
                                        if (m.id) g.setAttribute('data-message-id', m.id)
                                        appended = true
                                })
                                if (appended) scrollDown()
                                setUnseen(data.unseen)
                                setOperatorTyping(data.operatorTyping)
        }

        // ── W-2: live connection ──────────────────────────────────────────
        var liveSource = null
        // After a refused connection (an older server without /live), plain
        // polling carries on and the stream is tried again a minute later.
        var liveRetryAt = 0
        // True only once the stream really answered; until then (or after it
        // drops) the 8 s poll keeps running.
        var liveOpened = false
        function openLive() {
                if (liveSource || !window.EventSource || !isOpen || document.hidden || recentView) return
                if (Date.now() < liveRetryAt) return
                if (!conversationId || !conversationToken) return
                try {
                        liveSource = new EventSource(
                                base + '/api/widget/' + agentId + '/chat/live?conversationId=' +
                                        encodeURIComponent(conversationId) + '&token=' + encodeURIComponent(conversationToken),
                        )
                } catch (e) {
                        liveSource = null
                        return
                }
                liveOpened = false
                var source = liveSource
                liveSource.onopen = function () {
                        if (source !== liveSource) return
                        liveOpened = true
                }
                liveSource.onmessage = function (event) {
                        if (source !== liveSource) return
                        try {
                                applyServerMessages(JSON.parse(event.data))
                        } catch (e) {}
                }
                liveSource.onerror = function () {
                        if (source !== liveSource) return
                        // A stream that never opened (an older server answering 404,
                        // a proxy that blocks streams) is dropped and tried again in a
                        // minute; an open one that blipped reconnects by itself while
                        // the poll covers the gap.
                        var wasOpen = liveOpened
                        liveOpened = false
                        if (!liveSource) return
                        if (!wasOpen || liveSource.readyState === 2) {
                                try {
                                        liveSource.close()
                                } catch (e) {}
                                liveSource = null
                                liveRetryAt = Date.now() + 60000
                        }
                }
        }
        function closeLive() {
                if (!liveSource) return
                try {
                        liveSource.close()
                } catch (e) {}
                liveSource = null
                liveOpened = false
        }
        // Catch-up poll the moment the visitor returns to the tab (polling is
        // paused while the tab is hidden).
        document.addEventListener('visibilitychange', function () {
                if (document.hidden) return closeLive()
                if (isOpen) {
                        pollForNewMessages()
                        openLive()
                }
        })

        // ── iOS-proof body scroll lock ─────────────────────────────────
        // overflow:hidden alone does NOT stop background scrolling on iOS
        // Safari — the page behind the sheet still pans with touch and the
        // scroll position can jump. The reliable technique is position:fixed
        // on <body> pinned at the current scroll offset, restored on unlock.
        var bodyLocked = false
        var bodyLockY = 0
        function lockBodyScroll() {
                if (bodyLocked || !document.body) return
                bodyLocked = true
                bodyLockY = window.pageYOffset || document.documentElement.scrollTop || 0
                var bs = document.body.style
                bs.position = 'fixed'
                bs.top = -bodyLockY + 'px'
                bs.left = '0'
                bs.right = '0'
                bs.width = '100%'
                bs.overflow = 'hidden'
        }
        function unlockBodyScroll() {
                if (!bodyLocked || !document.body) return
                bodyLocked = false
                var bs = document.body.style
                bs.position = ''
                bs.top = ''
                bs.left = ''
                bs.right = ''
                bs.width = ''
                bs.overflow = ''
                window.scrollTo(0, bodyLockY)
        }

        // ── Android Back button closes the chat ────────────────────────
        // On phones the panel is a full-screen sheet; users instinctively hit
        // the hardware/gesture Back to leave it. Without this, Back navigates
        // the host page away (losing the chat). We push ONE history entry when
        // the sheet opens and close the sheet on popstate instead.
        var historyPushed = false
        function pushCloseHistory() {
                try {
                        history.pushState({ vgtChat: 1 }, '')
                        historyPushed = true
                } catch (e) {
                        /* history API unavailable — Back simply navigates */
                }
        }
        function popCloseHistory() {
                // Consume our history entry when the sheet is closed via the UI
                // (✕ button / Escape) so a later Back doesn't need two presses.
                if (!historyPushed) return
                historyPushed = false
                try {
                        history.back()
                } catch (e) {}
        }
        window.addEventListener('popstate', function () {
                if (historyPushed) {
                        historyPushed = false
                        if (isOpen) toggle(false)
                }
        })

        var viewportRestoreTimer = null
        function toggle(force) {
                var nextOpen = force != null ? force : !isOpen
                if (nextOpen === isOpen) return
                clearTimeout(viewportRestoreTimer)
                if (nextOpen) {
                        // Legacy embeds may need the phone viewport before the sheet's
                        // offscreen position is measured. This also gives an auto-opened
                        // lite widget a starting style on its very first paint.
                        if (isPhoneScreen()) applyWidgetViewport()
                        if (isSheet()) panel.getBoundingClientRect()
                }
                isOpen = nextOpen
                panel.toggleAttribute('inert', !isOpen)
                panel.classList.toggle('vgt-show', isOpen)
                launcher.classList.toggle('vgt-open', isOpen)
                // Also toggle on root so mobile CSS can hide the launcher when
                // the full-screen panel is open.
                root.classList.toggle('vgt-open', isOpen)
                launcher.setAttribute(
                        'aria-label',
                        isOpen ? t('بستن گفتگو', 'Close chat') : t('باز کردن گفتگو', 'Open chat'),
                )
                launcher.setAttribute('aria-expanded', isOpen ? 'true' : 'false')
                if (isOpen) {
                        // Lock body scroll under the full-screen sheet so the host page
                        // can't scroll/peek behind it (iOS needs position:fixed — see
                        // lockBodyScroll). Also arm the Android Back-button close. The
                        // docked tablet panel leaves the page beside it usable.
                        if (isSheet()) {
                                lockBodyScroll()
                                pushCloseHistory()
                                closeBtn.focus({ preventScroll: true })
                        }
                        var tz = root.querySelector('.vgt-teaser')
                        if (tz) tz.remove()
                        // Show lead-capture form first if enabled and not yet captured.
                        var showedLead = !conversationToken && renderLeadCapture()
                        if (!showedLead && !welcomeShown) {
                                welcomeShown = true
                                renderIntro()
                        }
                        // If the lead form isn't showing and we have a prior conversation,
                        // restore its transcript from the server.
                        if (!showedLead) loadHistory()
                        // W-2: new messages arrive over one open connection. Without
                        // it (stream blocked, older server) the 8 s poll takes over.
                        openLive()
                        if (!pollTimer) {
                                pollTimer = setInterval(function () {
                                        if (!liveOpened) {
                                                pollForNewMessages()
                                                openLive()
                                        }
                                }, 8000)
                        }
                        // Auto-focus only on desktop — on mobile it would instantly pop
                        // the soft keyboard over the just-opened sheet (jarring double
                        // layout jump before the visitor has even seen the conversation).
                        if (!showedLead && !isMobile() && !isSheet()) {
                                setTimeout(function () {
                                        if (isOpen && !recentView) input.focus({ preventScroll: true })
                                }, 80)
                        }
                } else {
                        // Stop listening when the panel closes.
                        closeLive()
                        if (pollTimer) {
                                clearInterval(pollTimer)
                                pollTimer = null
                        }
                        // Retain a legacy host's device-width viewport through the exit
                        // transition so the sheet doesn't switch to the docked layout.
                        if (viewportSwap && isSheet() &&
                                !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
                                viewportRestoreTimer = setTimeout(function () {
                                        restoreHostViewport()
                                        unlockBodyScroll()
                                }, 300)
                        } else {
                                restoreHostViewport()
                                unlockBodyScroll()
                        }
                        popCloseHistory()
                        launcher.focus({ preventScroll: true })
                }
                applyViewportHeight()
        }

        // ---- Events ----
        sendBtn.addEventListener('click', function () {
                if (recorder) return stopRecording(false)
                if (!streaming && !input.value.trim() && voiceAvailable()) return startRecording()
                send()
        })
        input.addEventListener('input', function () {
                hideIsland()
                autoGrow()
                updateSendState()
                pingTyping()
        })
        input.addEventListener('keydown', function (e) {
                // Don't send mid-IME-composition (emoji/CJK keyboards).
                if (e.isComposing) return
                if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault()
                        send()
                }
        })
        // The input starts empty, so the button starts disabled.
        updateSendState()
        launcher.addEventListener('click', function () {
                toggle()
        })
        historyBtn.addEventListener('click', function () { showRecentChats(!recentView) })
        closeBtn.addEventListener('click', function () {
                toggle(false)
        })
        document.addEventListener('keydown', function (e) {
                if (e.key !== 'Escape' || !isOpen) return
                // Esc steps back from the recent list first, then closes.
                if (recentView && !openingRecent) {
                        showRecentChats(false)
                        historyBtn.focus({ preventScroll: true })
                } else toggle(false)
        })

        // ---- Mobile keyboard / viewport handling ----
        // When the soft keyboard opens on mobile, `visualViewport.height`
        // shrinks and `visualViewport.offsetTop` may change. We do NOT set
        // a fixed height on the panel — that would conflict with top:0 and
        // leave the bottom of the screen empty (showing the host site).
        // Instead, the mobile CSS uses top:0 + bottom:0 + height:auto so
        // the panel stretches naturally, and here we only adjust `bottom`
        // (and `top` when needed) so the panel's bottom edge sits right
        // above the keyboard. This keeps the panel filling the ENTIRE
        // visible area at all times. The docked tablet panel only lifts its
        // bottom edge above the keyboard; desktop is a no-op. The breakpoints
        // MUST stay in sync with isSheet()/isDocked() and their @media rules.
        function applyViewportHeight() {
                // Always clear inline overrides first so CSS takes over by default.
                panel.style.height = ''
                panel.style.maxHeight = ''
                panel.style.bottom = ''
                panel.style.top = ''

                var sheet = isSheet()
                if (!isOpen || !(sheet || isDocked()) || !window.visualViewport) {
                        // Desktop or closed — CSS-defined size takes over.
                        return
                }

                // Mobile — compute how much space the keyboard occupies.
                // visualViewport.height = visible area height.
                // visualViewport.offsetTop = how far the visible area is
                //   scrolled relative to the layout viewport (usually 0,
                //   but can be > 0 when the browser chrome shrinks).
                // Keyboard height = innerHeight - offsetTop - height.
                var vv = window.visualViewport
                // A zoomed page (the visitor pinched the host site) also shrinks
                // vv.height; that is not a keyboard, so leave the CSS size alone.
                if (vv.scale > 1.05) return
                var kbHeight = window.innerHeight - vv.offsetTop - vv.height

                if (kbHeight > 20) {
                        // Keyboard is open — lift the panel's bottom edge so it
                        // sits just above the keyboard. With top:0 still set,
                        // the sheet stretches from the top of the screen to the
                        // top of the keyboard = exactly the visible area. The
                        // docked panel keeps a small gap above the keyboard.
                        panel.style.setProperty('bottom', kbHeight + (sheet ? 0 : 12) + 'px', 'important')
                }
                if (sheet && vv.offsetTop > 0) {
                        // The visual viewport is scrolled down (e.g. browser
                        // chrome). Adjust top to match.
                        panel.style.setProperty('top', vv.offsetTop + 'px', 'important')
                }
                // Keep the latest message visible without pulling the lead form away
                // from the field the visitor is editing.
                if (foot.style.display !== 'none') scrollDown(true)
        }
        if (window.visualViewport) {
                window.visualViewport.addEventListener('resize', applyViewportHeight)
                window.visualViewport.addEventListener('scroll', applyViewportHeight)
        }
        window.addEventListener('resize', applyViewportHeight)
        window.addEventListener('orientationchange', function () {
                setTimeout(applyViewportHeight, 200)
        })

        // ---- Init ----
        var mounted = false
        var configReady = false
        var openOnLoadQueued = false

        function reveal() {
                if (!mounted || !configReady) return
                applyConfig()
                root.classList.add('vgt-ready')
                // W-1: loaded by lite.js — take over its launcher, and open at once
                // when the visitor already tapped it.
                var lite = document.querySelector('vigent-lite-launcher')
                if (lite && lite.parentNode) lite.parentNode.removeChild(lite)
                if (script.getAttribute('data-vigent-open') === '1' && !isOpen && !openOnLoadQueued) {
                        // Open with the live settings (welcome message, lead form),
                        // not the cached copy: after the settings request settles.
                        openOnLoadQueued = true
                        configRequest
                                .then(function () {})
                                .then(function () {
                                        if (!isOpen) toggle(true)
                                })
                        return
                }
                if (!isOpen && config.autoGreet) {
                        var delay =
                                typeof config.autoGreetDelayMs === 'number' && config.autoGreetDelayMs > 0
                                        ? config.autoGreetDelayMs
                                        : 4000
                        setTimeout(showTeaser, delay)
                }
        }
        function mount() {
                if (mounted) return
                mounted = true
                if (widgetShadow) {
                        widgetShadow.appendChild(root)
                        document.body.appendChild(widgetHost)
                } else {
                        document.body.appendChild(root)
                }
                reveal()
        }
        function markReady() {
                configReady = true
                reveal()
        }
        if (document.body) mount()
        else document.addEventListener('DOMContentLoaded', mount)

        // A returning visitor already has settings; a first visit waits for
        // them, but never longer than 2.5s.
        var readyTimer = cachedConfig ? null : setTimeout(markReady, 2500)
        if (cachedConfig) markReady()

        configRequest.then(function (cfg) {
                if (cfg) {
                        mergeConfig(cfg)
                        try {
                                localStorage.setItem(CFG_STORAGE_KEY, JSON.stringify(cfg))
                        } catch (e) {
                                /* private mode: the next visit just waits for the network */
                        }
                } else if (cfg === false) {
                        try {
                                localStorage.removeItem(CFG_STORAGE_KEY)
                        } catch (e) {
                                /* ignore */
                        }
                }
                clearTimeout(readyTimer)
                // Already showing the cached copy: re-theme with the live one.
                if (configReady && mounted && cfg) applyConfig()
                markReady()
        })
})()
