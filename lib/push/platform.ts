/**
 * Which device and browser the panel is open in, and therefore which «install
 * the app + turn on notifications» guide fits (components/pwa/install-guide).
 * Pure: reads only the strings it is given, so it is unit-tested with a table
 * of real user agents (tests/push-platform.test.ts).
 *
 * Platform facts this encodes:
 *   • iPhone/iPad: Web Push exists only in an app added to the Home Screen,
 *     iOS/iPadOS 16.4+. Only Safari is offered for that here; other iOS
 *     browsers and in-app browsers are sent to Safari first.
 *   • Android: push works in Chrome, Samsung Internet, Edge and Firefox even
 *     without installing; installing gives the icon and a standalone window.
 *   • Desktop Chrome/Edge can install the panel; Firefox and Safari on the Mac
 *     get push in a normal tab.
 */

export type DeviceOs = 'ios' | 'android' | 'desktop'
export type BrowserKind = 'safari' | 'chrome' | 'edge' | 'samsung' | 'firefox' | 'opera' | 'in-app' | 'other'
export type DesktopOs = 'mac' | 'windows' | 'linux' | 'chromeos' | 'other'

export interface DeviceProfile {
  os: DeviceOs
  browser: BrowserKind
  /** Desktop only: which desktop OS (for labels). */
  desktopOs: DesktopOs | null
  /** iOS/iPadOS version as [major, minor], when the user agent tells it. */
  iosVersion: [number, number] | null
  /**
   * iOS Safari's own major version («Version/26.0»). Safari 26 freezes the
   * OS token at 18_6 but moved Share behind the page menu, so the install
   * guide picks its pictures from this, not from iosVersion.
   */
  safariVersion: number | null
  /** iPad (including iPadOS that reports itself as a Mac). */
  tablet: boolean
  /** In-app browser name (Instagram, Telegram …) when recognisable. */
  inAppName: string | null
}

const IN_APP: Array<[RegExp, string]> = [
  [/Instagram/i, 'Instagram'],
  [/FBAN|FBAV|FB_IAB/i, 'Facebook'],
  [/Telegram/i, 'Telegram'],
  [/WhatsApp/i, 'WhatsApp'],
  [/Line\//i, 'LINE'],
  [/Twitter/i, 'X'],
  [/LinkedInApp/i, 'LinkedIn'],
  [/Snapchat/i, 'Snapchat'],
  [/\bGSA\//, 'Google'],
]

function inAppName(ua: string): string | null {
  for (const [pattern, name] of IN_APP) if (pattern.test(ua)) return name
  return null
}

export function detectDevice(ua: string, maxTouchPoints = 0, standalone = false): DeviceProfile {
  const ipadAsMac = /Macintosh/.test(ua) && maxTouchPoints > 1
  const ios = /iPad|iPhone|iPod/.test(ua) || ipadAsMac
  const android = !ios && /Android/i.test(ua)
  const app = inAppName(ua)

  if (ios) {
    const osMatch = ua.match(/OS (\d+)[_.](\d+)/)
    // iPadOS in desktop mode only carries Safari's own version.
    const versionMatch = osMatch ?? (ipadAsMac ? ua.match(/Version\/(\d+)\.(\d+)/) : null)
    const iosVersion: [number, number] | null = versionMatch ? [Number(versionMatch[1]), Number(versionMatch[2])] : null
    let browser: BrowserKind
    if (app) browser = 'in-app'
    else if (/CriOS/.test(ua)) browser = 'chrome'
    else if (/EdgiOS/.test(ua)) browser = 'edge'
    else if (/FxiOS/.test(ua)) browser = 'firefox'
    else if (/OPiOS|OPT\//.test(ua)) browser = 'opera'
    else if (/YaBrowser|DuckDuckGo|Ddg\/|Brave/i.test(ua)) browser = 'other'
    // A WKWebView inside an app has no «Safari/» token; neither has the
    // Home Screen app, which is Safari's.
    else if (/Safari\//.test(ua) || standalone) browser = 'safari'
    else browser = 'in-app'
    const safariMatch = browser === 'safari' ? ua.match(/Version\/(\d+)/) : null
    return {
      os: 'ios',
      browser,
      desktopOs: null,
      iosVersion,
      safariVersion: safariMatch ? Number(safariMatch[1]) : null,
      tablet: /iPad/.test(ua) || ipadAsMac,
      inAppName: app,
    }
  }

  if (android) {
    let browser: BrowserKind
    if (app || /; wv\)/.test(ua)) browser = 'in-app'
    else if (/SamsungBrowser/i.test(ua)) browser = 'samsung'
    else if (/EdgA\//.test(ua)) browser = 'edge'
    else if (/OPR\/|Opera/.test(ua)) browser = 'opera'
    else if (/Firefox\//.test(ua)) browser = 'firefox'
    else if (/Chrome\//.test(ua)) browser = 'chrome'
    else browser = 'other'
    return { os: 'android', browser, desktopOs: null, iosVersion: null, safariVersion: null, tablet: !/Mobile/.test(ua), inAppName: app }
  }

  const desktopOs: DesktopOs = /Macintosh|Mac OS X/.test(ua)
    ? 'mac'
    : /Windows/.test(ua)
      ? 'windows'
      : /CrOS/.test(ua)
        ? 'chromeos'
        : /Linux/.test(ua)
          ? 'linux'
          : 'other'
  let browser: BrowserKind
  if (/Edg\//.test(ua)) browser = 'edge'
  else if (/OPR\/|Opera/.test(ua)) browser = 'opera'
  else if (/Firefox\//.test(ua)) browser = 'firefox'
  else if (/Chrome\//.test(ua)) browser = 'chrome'
  else if (/Safari\//.test(ua) && /Version\//.test(ua)) browser = 'safari'
  else browser = 'other'
  return { os: 'desktop', browser, desktopOs, iosVersion: null, safariVersion: null, tablet: false, inAppName: null }
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported'

export interface DeviceStatus {
  device: DeviceProfile
  /** Opened from the Home Screen / as an installed app window. */
  standalone: boolean
  permission: NotificationPermissionState
  /** Service worker + PushManager + Notification exist here. */
  pushSupported: boolean
  /** This browser already holds a push subscription. */
  subscribed: boolean
}

/**
 * Which guide this device needs:
 *   ios-install      Safari on iPhone/iPad, not on the Home Screen yet
 *   open-in-safari   another iOS browser or an in-app browser
 *   ios-update       iOS older than 16.4 (no Web Push at all)
 *   open-in-browser  an Android in-app browser (no push there)
 *   android-install  Android browser: install, then allow
 *   desktop-install  desktop Chrome/Edge, alerts already on: offer the app install
 *   enable           installed (or push works in this tab): just allow
 *   blocked          permission denied: re-enable in settings
 *   unsupported      nothing to offer
 *   done             subscribed on this device
 */
export type GuideKind =
  | 'ios-install'
  | 'open-in-safari'
  | 'ios-update'
  | 'open-in-browser'
  | 'android-install'
  | 'desktop-install'
  | 'enable'
  | 'blocked'
  | 'unsupported'
  | 'done'

export function iosSupportsPush(version: [number, number] | null): boolean {
  // Unknown version: assume a current phone rather than nag about updates.
  if (!version) return true
  return version[0] > 16 || (version[0] === 16 && version[1] >= 4)
}

export function chooseGuide(status: DeviceStatus): GuideKind {
  const { device, standalone, permission, pushSupported, subscribed } = status
  if (subscribed) return 'done'
  if (permission === 'denied') return 'blocked'

  if (device.os === 'ios') {
    if (!standalone) {
      if (device.browser !== 'safari') return 'open-in-safari'
      if (!iosSupportsPush(device.iosVersion)) return 'ios-update'
      return 'ios-install'
    }
    return pushSupported ? 'enable' : 'ios-update'
  }

  if (device.os === 'android' && device.browser === 'in-app') return 'open-in-browser'
  if (!pushSupported) return 'unsupported'
  if (standalone) return 'enable'
  if (device.os === 'android') return 'android-install'
  // Desktop browsers show notifications from a normal tab: ask for them first.
  // Installing is offered afterwards, on its own (pwa-runtime: 'desktop-install').
  return 'enable'
}

/** Short, human name for this device and browser («آیفون · Safari»). */
export function deviceLabel(device: DeviceProfile, fa: boolean): string {
  const browserName: Record<BrowserKind, string> = {
    safari: 'Safari',
    chrome: 'Chrome',
    edge: 'Edge',
    samsung: 'Samsung Internet',
    firefox: 'Firefox',
    opera: 'Opera',
    'in-app': device.inAppName ?? (fa ? 'مرورگر داخل برنامه' : 'in-app browser'),
    other: fa ? 'مرورگر' : 'Browser',
  }
  const browser = browserName[device.browser]
  if (device.os === 'ios') return `${device.tablet ? (fa ? 'آی‌پد' : 'iPad') : (fa ? 'آیفون' : 'iPhone')} · ${browser}`
  if (device.os === 'android') return `${fa ? 'اندروید' : 'Android'} · ${browser}`
  const osName: Record<DesktopOs, string> = {
    mac: 'Mac',
    windows: 'Windows',
    linux: 'Linux',
    chromeos: 'ChromeOS',
    other: fa ? 'کامپیوتر' : 'Computer',
  }
  return `${osName[device.desktopOs ?? 'other']} · ${browser}`
}
