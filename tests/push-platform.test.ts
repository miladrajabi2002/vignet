import { describe, expect, it } from 'vitest'
import { chooseGuide, detectDevice, deviceLabel, type DeviceStatus } from '@/lib/push/platform'

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphoneHomeScreen: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
  iphoneOld: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.3 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/123.0.6312.52 Mobile/15E148 Safari/604.1',
  iphoneFirefox: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/124.0 Mobile/15E148 Safari/605.1.15',
  iphoneInstagram: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 325.0.0.0 (iPhone14,5; iOS 17_4; fa_IR)',
  ipadDesktop: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  androidChrome: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
  androidSamsung: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/25.0 Chrome/121.0.0.0 Mobile Safari/537.36',
  androidWebView: 'Mozilla/5.0 (Linux; Android 14; SM-S918B; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/124.0.0.0 Mobile Safari/537.36',
  windowsChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  windowsEdge: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36 Edg/124.0.0.0',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  linuxFirefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:125.0) Gecko/20100101 Firefox/125.0',
}

function status(ua: string, overrides: Partial<Omit<DeviceStatus, 'device'>> & { touch?: number } = {}): DeviceStatus {
  const { touch = 0, ...rest } = overrides
  const standalone = rest.standalone ?? false
  return {
    device: detectDevice(ua, touch, standalone),
    standalone,
    permission: 'default',
    pushSupported: true,
    subscribed: false,
    ...rest,
  }
}

describe('detectDevice', () => {
  it('tells iOS browsers apart', () => {
    expect(detectDevice(UA.iphoneSafari)).toMatchObject({ os: 'ios', browser: 'safari', iosVersion: [17, 4], tablet: false })
    expect(detectDevice(UA.iphoneChrome).browser).toBe('chrome')
    expect(detectDevice(UA.iphoneFirefox).browser).toBe('firefox')
    expect(detectDevice(UA.iphoneInstagram)).toMatchObject({ browser: 'in-app', inAppName: 'Instagram' })
  })
  it('reads Safari’s own version, which iOS 26 keeps apart from the frozen OS token', () => {
    const ios26 = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'
    expect(detectDevice(ios26)).toMatchObject({ browser: 'safari', iosVersion: [18, 6], safariVersion: 26 })
    expect(detectDevice(UA.iphoneSafari).safariVersion).toBe(17)
    expect(detectDevice(UA.iphoneChrome).safariVersion).toBeNull()
    expect(detectDevice(UA.androidChrome).safariVersion).toBeNull()
  })
  it('reads the Home Screen app as Safari', () => {
    expect(detectDevice(UA.iphoneHomeScreen).browser).toBe('in-app')
    expect(detectDevice(UA.iphoneHomeScreen, 5, true).browser).toBe('safari')
  })
  it('recognises an iPad that reports itself as a Mac', () => {
    expect(detectDevice(UA.ipadDesktop, 5)).toMatchObject({ os: 'ios', browser: 'safari', tablet: true, iosVersion: [17, 4] })
    expect(detectDevice(UA.ipadDesktop, 0)).toMatchObject({ os: 'desktop', browser: 'safari', desktopOs: 'mac' })
  })
  it('tells Android browsers apart', () => {
    expect(detectDevice(UA.androidChrome)).toMatchObject({ os: 'android', browser: 'chrome' })
    expect(detectDevice(UA.androidSamsung).browser).toBe('samsung')
    expect(detectDevice(UA.androidWebView).browser).toBe('in-app')
  })
  it('tells desktop browsers apart', () => {
    expect(detectDevice(UA.windowsChrome)).toMatchObject({ os: 'desktop', browser: 'chrome', desktopOs: 'windows' })
    expect(detectDevice(UA.windowsEdge).browser).toBe('edge')
    expect(detectDevice(UA.macSafari)).toMatchObject({ browser: 'safari', desktopOs: 'mac' })
    expect(detectDevice(UA.linuxFirefox)).toMatchObject({ browser: 'firefox', desktopOs: 'linux' })
  })
  it('labels the device', () => {
    expect(deviceLabel(detectDevice(UA.iphoneSafari), true)).toBe('آیفون · Safari')
    expect(deviceLabel(detectDevice(UA.androidSamsung), false)).toBe('Android · Samsung Internet')
    expect(deviceLabel(detectDevice(UA.windowsEdge), false)).toBe('Windows · Edge')
  })
})

describe('chooseGuide', () => {
  it('iPhone: Safari installs, other browsers go to Safari first, old iOS updates', () => {
    expect(chooseGuide(status(UA.iphoneSafari, { pushSupported: false, permission: 'unsupported' }))).toBe('ios-install')
    expect(chooseGuide(status(UA.iphoneChrome, { pushSupported: false, permission: 'unsupported' }))).toBe('open-in-safari')
    expect(chooseGuide(status(UA.iphoneInstagram, { pushSupported: false, permission: 'unsupported' }))).toBe('open-in-safari')
    expect(chooseGuide(status(UA.iphoneOld, { pushSupported: false, permission: 'unsupported' }))).toBe('ios-update')
  })
  it('iPhone Home Screen app: allow, or fix a block', () => {
    expect(chooseGuide(status(UA.iphoneHomeScreen, { standalone: true, touch: 5 }))).toBe('enable')
    expect(chooseGuide(status(UA.iphoneHomeScreen, { standalone: true, touch: 5, permission: 'denied' }))).toBe('blocked')
    expect(chooseGuide(status(UA.iphoneHomeScreen, { standalone: true, touch: 5, subscribed: true, permission: 'granted' }))).toBe('done')
  })
  it('Android: install in the browser, allow once installed', () => {
    expect(chooseGuide(status(UA.androidChrome))).toBe('android-install')
    expect(chooseGuide(status(UA.androidSamsung))).toBe('android-install')
    expect(chooseGuide(status(UA.androidChrome, { standalone: true }))).toBe('enable')
    expect(chooseGuide(status(UA.androidWebView, { pushSupported: false }))).toBe('open-in-browser')
  })
  it('desktop: every browser asks for notifications first (install is offered later)', () => {
    expect(chooseGuide(status(UA.windowsChrome))).toBe('enable')
    expect(chooseGuide(status(UA.windowsEdge))).toBe('enable')
    expect(chooseGuide(status(UA.windowsChrome, { standalone: true }))).toBe('enable')
    expect(chooseGuide(status(UA.macSafari))).toBe('enable')
    expect(chooseGuide(status(UA.linuxFirefox))).toBe('enable')
    expect(chooseGuide(status(UA.windowsChrome, { permission: 'denied' }))).toBe('blocked')
  })
  it('nothing to offer without push', () => {
    expect(chooseGuide(status(UA.linuxFirefox, { pushSupported: false, permission: 'unsupported' }))).toBe('unsupported')
  })
})
