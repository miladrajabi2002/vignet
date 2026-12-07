'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  BellRing,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  RefreshCw,
} from '@/components/ui/icons'
import { MobileBottomSheet } from '@/components/ui/mobile-bottom-sheet'
import { LoadingBlock } from '@/components/ui/spinner'
import { cn } from '@/lib/utils'
import {
  INSTALL_AVAILABLE_EVENT,
  PUSH_STATE_EVENT,
  installPromptAvailable,
  promptInstall,
  readDeviceStatus,
  sendTestPush,
  subscribePush,
} from '@/lib/push/client'
import {
  chooseGuide,
  deviceLabel,
  type BrowserKind,
  type DesktopOs,
  type DeviceProfile,
  type DeviceStatus,
  type GuideKind,
} from '@/lib/push/platform'
import { DevicePreview, Glyph, type GlyphName, type PreviewDevice, type PreviewOs, type Scene } from './install-guide-preview'

/**
 * «نصب ویجنت + روشن کردن اعلان‌ها»: one step at a time. Each step is a
 * picture of this device's screen with a ring on the control to tap
 * (install-guide-preview), one sentence, and one button. The steps follow
 * this device (lib/push/platform); the chip at the top shows the same guide
 * for another device without acting on this one.
 *
 * Every action that needs a user gesture (the permission request on iOS, the
 * browser's install dialog) runs from a tap on the sheet's button.
 *
 * Browser and OS labels are written the way that UI shows them: English on
 * iOS and desktop, both languages on Android.
 */

export type GuideStatus = DeviceStatus & { kind: GuideKind }

type Outcome = 'subscribed' | 'granted' | 'dismissed' | 'blocked' | 'tested' | 'test-failed' | null
type Action = 'install' | 'enable' | 'recheck' | 'test' | 'copy'

interface Step {
  text: ReactNode
  hint?: ReactNode
  scene: Scene
  /** The sheet's button runs this on this step (otherwise «بعدی»). */
  action?: Action
  /** Draw this step on another browser (the guide ends in Safari, say). */
  device?: PreviewDevice
}

interface Guide {
  title: string
  lead?: string
  device: PreviewDevice
  steps: Step[]
  /** A quiet link under the button that jumps to this step («فقط اعلان‌ها»). */
  skipTo?: number
  /** A quiet «کپی نشانی پنل» under the button. */
  copyLink?: boolean
}

/* ---------- inline labels ---------- */

const chip =
  'mx-0.5 inline-flex min-h-[1.625rem] items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 align-middle text-[13px] font-semibold leading-5 text-[var(--text-primary)]'

/** A label as it appears in the browser or OS (always left-to-right). */
function K({ children, glyph }: { children?: ReactNode; glyph?: GlyphName }) {
  return (
    <bdi dir="ltr" className={cn(chip, 'font-sans', !children && 'px-1')}>
      {glyph && <Glyph name={glyph} className="h-[15px] w-[15px]" />}
      {children}
    </bdi>
  )
}

/** Persian label · English label in one chip, for Android whose UI may be either. */
function K2({ fa, en }: { fa: string; en: string }) {
  return (
    <span className={cn(chip, 'gap-1.5 whitespace-nowrap')}>
      <bdi>{fa}</bdi>
      <span aria-hidden="true" className="h-3 w-px bg-[var(--border-subtle)]" />
      <bdi dir="ltr" className="font-sans">{en}</bdi>
    </span>
  )
}

/* ---------- which picture fits this device ---------- */

function previewOs(desktopOs: DesktopOs | null): PreviewOs {
  if (desktopOs === 'mac') return 'mac'
  if (desktopOs === 'linux' || desktopOs === 'chromeos') return 'linux'
  return 'windows'
}

export function previewDevice(device: DeviceProfile): PreviewDevice {
  if (device.os === 'ios') {
    if (device.browser === 'in-app') return { os: 'ios', ui: 'ios-inapp' }
    if (device.browser !== 'safari') return { os: 'ios', ui: 'ios-chrome' }
    if (device.tablet) return { os: 'ios', ui: 'ios-safari-top' }
    // Unknown version: draw the current Safari; the step's hint covers the older bar.
    return { os: 'ios', ui: device.safariVersion !== null && device.safariVersion < 26 ? 'ios-safari-classic' : 'ios-safari' }
  }
  if (device.os === 'android') {
    const ui = device.browser === 'in-app'
      ? 'android-inapp'
      : device.browser === 'samsung'
        ? 'android-samsung'
        : device.browser === 'edge'
          ? 'android-edge'
          : device.browser === 'firefox'
            ? 'android-firefox'
            : 'android-chrome'
    return { os: 'android', ui }
  }
  const os = previewOs(device.desktopOs)
  const ui = device.browser === 'edge'
    ? 'desktop-edge'
    : device.browser === 'firefox'
      ? 'desktop-firefox'
      : device.browser === 'safari' && os === 'mac'
        ? 'mac-safari'
        : 'desktop-chrome'
  return { os, ui }
}

const SAFARI: PreviewDevice = { os: 'ios', ui: 'ios-safari' }

/* ---------- scenes shared by several guides ---------- */

function allowScene(device: PreviewDevice, app: boolean): Scene {
  if (device.os === 'ios') {
    return {
      type: 'dialog',
      app: true,
      title: '“Vigent” Would Like to Send You Notifications',
      body: 'Notifications may include alerts, sounds and icon badges.',
      buttons: ['Don’t Allow', 'Allow'],
      target: 1,
    }
  }
  if (device.os === 'android') {
    return { type: 'dialog', app, title: 'Allow Vigent to send you notifications?', buttons: ['Allow', 'Don’t allow'], target: 0, stacked: true }
  }
  if (device.ui === 'mac-safari') {
    return { type: 'dialog', app, title: 'The website “vigent.ir” would like to show notifications', buttons: ['Don’t Allow', 'Allow'], target: 1 }
  }
  if (device.ui === 'desktop-firefox') {
    return { type: 'dialog', placement: 'popover-start', title: 'Allow vigent.ir to send notifications?', buttons: ['Block', 'Allow'], target: 1 }
  }
  return { type: 'dialog', app, placement: 'popover-start', title: 'vigent.ir wants to', body: 'Show notifications', buttons: ['Block', 'Allow'], target: 1 }
}

function notificationScene(fa: boolean): Scene {
  return { type: 'notification', text: fa ? 'گفتگوی تازه‌ای به شما سپرده شد.' : 'A chat was just handed to you.' }
}

/* ---------- the guides ---------- */

function buildGuide(status: GuideStatus, fa: boolean, installReady: boolean, host: string, installed: boolean): Guide {
  const { device, standalone } = status
  const dev = previewDevice(device)
  const ipad = device.tablet && device.os === 'ios'
  const phone = ipad ? (fa ? 'آی‌پد' : 'iPad') : (fa ? 'آیفون' : 'iPhone')
  const enable = fa ? '«روشن کردن اعلان‌ها»' : '“Turn on notifications”'

  switch (status.kind) {
    case 'ios-install': {
      const modern = dev.ui === 'ios-safari'
      const share: Step[] = dev.ui === 'ios-safari'
        ? [
            {
              text: fa
                ? <>پایین صفحه، دکمهٔ <K glyph="pageMenu" /> کنار نشانی سایت را بزنید.</>
                : <>At the bottom, tap <K glyph="pageMenu" /> next to the address.</>,
              hint: fa
                ? <>اگر دکمهٔ <K glyph="share" /> پایین صفحه پیداست، همان را بزنید و یک مرحله جلو بروید.</>
                : <>If you can see <K glyph="share" /> at the bottom, tap it and skip a step.</>,
              scene: { type: 'browser', target: 'page-menu' },
            },
            {
              text: fa ? <>در فهرستی که باز شد <K glyph="share">Share</K> را بزنید.</> : <>In the menu that opens, tap <K glyph="share">Share</K>.</>,
              scene: {
                type: 'menu',
                placement: 'popup',
                items: [
                  { label: 'Share', glyph: 'share' },
                  { label: 'Add Bookmark', glyph: 'bookmark' },
                  { label: 'Find on Page', glyph: 'search' },
                  { label: 'Hide Toolbar', glyph: 'eye' },
                ],
                target: 0,
              },
            },
          ]
        : [
            {
              text: fa
                ? <>{ipad ? 'بالای صفحه' : 'در نوار پایین Safari'}، دکمهٔ <K glyph="share" /> را بزنید.</>
                : <>Tap <K glyph="share" /> {ipad ? 'at the top of the screen' : 'in Safari’s bottom toolbar'}.</>,
              hint: ipad ? undefined : fa ? 'نوار را نمی‌بینید؟ یک بار روی نشانی سایت پایین صفحه بزنید.' : 'No toolbar? Tap the address at the bottom once.',
              scene: { type: 'browser', target: 'share' },
            },
          ]
      return {
        title: fa ? `نصب ویجنت روی ${phone}` : `Install Vigent on your ${phone}`,
        lead: fa ? `در ${phone}، اعلان فقط به ویجنتِ نصب‌شده روی صفحهٔ اصلی می‌رسد.` : `On ${phone}, notifications only reach Vigent on the Home Screen.`,
        device: dev,
        steps: [
          ...share,
          {
            text: fa ? <>کمی پایین بروید و <K>Add to Home Screen</K> را بزنید.</> : <>Scroll down and tap <K>Add to Home Screen</K>.</>,
            hint: fa ? <>نیست؟ پایین فهرست <K>Edit Actions…</K> را بزنید و اضافه‌اش کنید.</> : <>Missing? Tap <K>Edit Actions…</K> at the end and add it.</>,
            scene: {
              type: 'menu',
              placement: 'sheet',
              title: 'Vigent',
              items: [
                { label: 'Copy', glyph: 'copy' },
                { label: 'Add Bookmark', glyph: 'bookmark' },
                { label: 'Add to Favorites', glyph: 'star' },
                { label: 'Add to Home Screen', glyph: 'plusSquare' },
                { label: 'Find on Page', glyph: 'search' },
              ],
              target: 3,
            },
          },
          {
            text: fa ? <><K>Add</K> را بزنید.</> : <>Tap <K>Add</K>.</>,
            hint: modern ? (fa ? <>گزینهٔ <K>Open as Web App</K> روشن بماند.</> : <>Leave <K>Open as Web App</K> on.</>) : undefined,
            scene: { type: 'dialog', title: 'Add to Home Screen', appRow: true, toggle: modern ? 'Open as Web App' : undefined, buttons: ['Cancel', 'Add'], target: 1 },
          },
          {
            text: fa ? <>Safari را ببندید و ویجنت را از آیکونش روی صفحهٔ اصلی باز کنید.</> : <>Close Safari and open Vigent from its Home Screen icon.</>,
            scene: { type: 'home' },
          },
          {
            text: fa
              ? <>در برنامه {enable} را بزنید و <K>Allow</K> را انتخاب کنید.</>
              : <>In the app, tap {enable} and choose <K>Allow</K>.</>,
            hint: fa ? 'اعلان در آیفون و آی‌پد از iOS 16.4 به بعد کار می‌کند.' : 'Notifications need iOS 16.4 or later.',
            scene: allowScene(dev, true),
          },
        ],
      }
    }

    case 'open-in-safari': {
      const inApp = device.browser === 'in-app'
      const appName = device.inAppName ?? (fa ? 'این برنامه' : 'this app')
      const inSafari: Step = {
        text: fa
          ? <>در Safari وارد حساب‌تان شوید؛ همین راهنما مراحل نصب را نشان می‌دهد.</>
          : <>Sign in in Safari; this guide shows the install steps there.</>,
        scene: { type: 'browser', target: 'address' },
        device: SAFARI,
      }
      return {
        title: fa ? 'پنل را در Safari باز کنید' : 'Open the panel in Safari',
        lead: inApp
          ? (fa ? `مرورگر داخل ${appName} نمی‌تواند ویجنت را نصب کند یا اعلان بفرستد.` : `The browser inside ${appName} can’t install Vigent or show notifications.`)
          : (fa ? `در ${phone}، ویجنت فقط از Safari نصب می‌شود.` : `On ${phone}, Vigent installs from Safari only.`),
        device: dev,
        copyLink: inApp,
        steps: inApp
          ? [
              {
                text: fa ? <>منوی <K glyph="dotsH" /> بالای صفحه را بزنید.</> : <>Tap the <K glyph="dotsH" /> menu at the top.</>,
                scene: { type: 'browser', target: 'menu' },
              },
              {
                text: fa ? <><K>Open in Safari</K> یا <K>Open in browser</K> را بزنید.</> : <>Tap <K>Open in Safari</K> or <K>Open in browser</K>.</>,
                hint: fa ? 'این گزینه نبود؟ نشانی پنل را با دکمهٔ پایین کپی کنید و در Safari باز کنید.' : 'Not there? Copy the panel link below and open it in Safari.',
                scene: {
                  type: 'menu',
                  placement: 'dropdown',
                  items: [{ label: 'Copy link', glyph: 'copy' }, { label: 'Open in Safari', glyph: 'globe' }, { label: 'Share via…', glyph: 'share' }],
                  target: 1,
                },
              },
              inSafari,
            ]
          : [
              {
                text: fa ? <>نشانی پنل را کپی کنید.</> : <>Copy the panel link.</>,
                scene: { type: 'browser', target: 'address' },
                action: 'copy',
              },
              {
                text: fa
                  ? <><K>Safari</K> را باز کنید، نشانی را در نوار آدرس بچسبانید و وارد شوید.</>
                  : <>Open <K>Safari</K>, paste the link into the address bar and sign in.</>,
                scene: { type: 'browser', target: 'address' },
                device: SAFARI,
              },
            ],
      }
    }

    case 'ios-update': {
      const version = device.iosVersion ? `${device.iosVersion[0]}.${device.iosVersion[1]}` : null
      return {
        title: fa ? 'برای اعلان، iOS را به‌روز کنید' : 'Update iOS to get notifications',
        lead: fa
          ? `اعلان در ${phone} از iOS 16.4 به بعد کار می‌کند${version ? `؛ نسخهٔ این دستگاه ${version} است` : ''}.`
          : `Notifications on ${phone} need iOS 16.4 or later${version ? `; this device has ${version}` : ''}.`,
        device: dev,
        steps: [
          {
            text: fa
              ? <><K>Settings</K> ← <K>General</K> ← <K>Software Update</K> را باز کنید و iOS را به‌روز کنید.</>
              : <>Open <K>Settings</K> → <K>General</K> → <K>Software Update</K> and update iOS.</>,
            scene: {
              type: 'settings',
              placement: 'screen',
              title: 'General',
              rows: [{ label: 'About' }, { label: 'Software Update' }, { label: 'AirDrop' }, { label: 'Background App Refresh' }],
              target: 1,
            },
          },
          {
            text: fa ? <>بعد پنل را در Safari باز کنید؛ این راهنما مراحل نصب را نشان می‌دهد.</> : <>Then open the panel in Safari; this guide shows the install steps.</>,
            scene: { type: 'browser', target: 'address' },
          },
        ],
      }
    }

    case 'open-in-browser': {
      const appName = device.inAppName ?? (fa ? 'این برنامه' : 'this app')
      return {
        title: fa ? 'پنل را در مرورگر باز کنید' : 'Open the panel in your browser',
        lead: fa ? `مرورگر داخل ${appName} نمی‌تواند ویجنت را نصب کند یا اعلان بفرستد.` : `The browser inside ${appName} can’t install Vigent or show notifications.`,
        device: dev,
        copyLink: true,
        steps: [
          {
            text: fa ? <>منوی <K glyph="dotsV" /> بالای صفحه را بزنید.</> : <>Tap the <K glyph="dotsV" /> menu at the top.</>,
            scene: { type: 'browser', target: 'menu' },
          },
          {
            text: fa ? <><K2 fa="باز کردن در مرورگر" en="Open in browser" /> را بزنید.</> : <>Tap <K>Open in browser</K> (or <K>Open in Chrome</K>).</>,
            hint: fa ? 'در مرورگر وارد حساب‌تان شوید؛ همین راهنما مراحل نصب را نشان می‌دهد.' : 'Sign in there; this guide shows the install steps.',
            scene: {
              type: 'menu',
              placement: 'dropdown',
              items: [{ label: 'Copy link', glyph: 'copy' }, { label: 'Open in browser', glyph: 'globe' }, { label: 'Share', glyph: 'share' }],
              target: 1,
            },
          },
        ],
      }
    }

    case 'android-install': {
      const allow: Step = {
        text: fa
          ? <>{enable} را بزنید و <K2 fa="مجاز" en="Allow" /> را انتخاب کنید.</>
          : <>Tap {enable} and choose <K>Allow</K>.</>,
        scene: allowScene(dev, installed),
        action: 'enable',
      }
      const home: Step = {
        text: fa ? <>ویجنت حالا روی صفحهٔ اصلی است و مثل یک برنامه باز می‌شود.</> : <>Vigent is on your Home screen now and opens like an app.</>,
        scene: { type: 'home' },
      }
      const confirm = (label: string): Step => ({
        text: fa ? <><K2 fa="نصب" en={label} /> را بزنید.</> : <>Tap <K>{label}</K>.</>,
        scene: { type: 'dialog', title: 'Install app', appRow: true, buttons: ['Cancel', label], target: 1 },
      })
      let install: Step[]
      if (installed) install = []
      else if (installReady) {
        install = [{
          text: fa
            ? <>دکمهٔ «نصب برنامه» را بزنید و در پیام مرورگر <K2 fa="نصب" en="Install" /> را تأیید کنید.</>
            : <>Tap “Install app” and confirm <K>Install</K>.</>,
          scene: { type: 'dialog', title: 'Install app', appRow: true, buttons: ['Cancel', 'Install'], target: 1 },
          action: 'install',
        }]
      } else if (device.browser === 'samsung') {
        install = [
          {
            text: fa ? <>منوی <K glyph="menu" /> پایین صفحه را بزنید.</> : <>Tap the <K glyph="menu" /> menu at the bottom.</>,
            scene: { type: 'browser', target: 'menu' },
          },
          {
            text: fa ? <><K2 fa="افزودن صفحه به" en="Add page to" /> را بزنید.</> : <>Tap <K>Add page to</K>.</>,
            scene: {
              type: 'menu',
              placement: 'sheet',
              items: [{ label: 'Bookmarks', glyph: 'star' }, { label: 'History', glyph: 'reload' }, { label: 'Add page to', glyph: 'plusSquare' }, { label: 'Settings', glyph: 'gear' }],
              target: 2,
            },
          },
          {
            text: fa ? <><K2 fa="صفحهٔ اصلی" en="Home screen" /> را انتخاب کنید و <K2 fa="افزودن" en="Add" /> را بزنید.</> : <>Choose <K>Home screen</K>, then <K>Add</K>.</>,
            scene: {
              type: 'menu',
              placement: 'sheet',
              items: [{ label: 'Bookmarks', glyph: 'star' }, { label: 'Quick access', glyph: 'plus' }, { label: 'Home screen', glyph: 'home' }, { label: 'Saved pages', glyph: 'bookmark' }],
              target: 2,
            },
          },
        ]
      } else if (device.browser === 'edge') {
        install = [
          {
            text: fa ? <>منوی <K glyph="dotsH" /> پایین صفحه را بزنید.</> : <>Tap the <K glyph="dotsH" /> menu at the bottom.</>,
            scene: { type: 'browser', target: 'menu' },
          },
          {
            text: fa ? <><K>Add to phone</K> را بزنید.</> : <>Tap <K>Add to phone</K>.</>,
            hint: fa ? <>در بعضی نسخه‌ها: <K>Add to Home screen</K></> : <>Some versions say <K>Add to Home screen</K>.</>,
            scene: {
              type: 'menu',
              placement: 'sheet',
              items: [{ label: 'Add to favorites', glyph: 'star' }, { label: 'Share', glyph: 'share' }, { label: 'Add to phone', glyph: 'plusSquare' }, { label: 'Settings', glyph: 'gear' }],
              target: 2,
            },
          },
          confirm('Install'),
        ]
      } else {
        install = [
          {
            text: fa ? <>منوی <K glyph="dotsV" /> بالای صفحه را بزنید.</> : <>Tap the <K glyph="dotsV" /> menu at the top.</>,
            scene: { type: 'browser', target: 'menu' },
          },
          {
            text: fa
              ? <><K2 fa="نصب برنامه" en="Install app" /> یا <K2 fa="افزودن به صفحهٔ اصلی" en="Add to Home screen" /> را بزنید.</>
              : <>Tap <K>Install app</K> or <K>Add to Home screen</K>.</>,
            scene: {
              type: 'menu',
              placement: 'dropdown',
              items: [{ label: 'New tab', glyph: 'plus' }, { label: 'History', glyph: 'reload' }, { label: 'Bookmarks', glyph: 'star' }, { label: 'Add to Home screen', glyph: 'plusSquare' }, { label: 'Settings', glyph: 'gear' }],
              target: 3,
            },
          },
          confirm('Install'),
        ]
      }
      const steps = [...install, ...(install.length > 1 ? [home] : []), allow]
      return {
        title: fa ? 'نصب ویجنت روی اندروید' : 'Install Vigent on Android',
        device: dev,
        steps,
        skipTo: install.length > 0 ? steps.length - 1 : undefined,
      }
    }

    case 'desktop-install': {
      const edge = device.browser === 'edge'
      const os = dev.os
      const allow: Step = {
        text: fa ? <>{enable} را بزنید و <K>Allow</K> را انتخاب کنید.</> : <>Click {enable} and choose <K>Allow</K>.</>,
        scene: allowScene(dev, installed),
        action: 'enable',
      }
      const where = os === 'mac' ? 'Dock' : os === 'linux' ? (fa ? 'فهرست برنامه‌ها' : 'your app list') : 'Taskbar'
      const opened: Step = {
        text: fa ? <>ویجنت در پنجرهٔ خودش باز می‌شود و در {where} می‌ماند.</> : <>Vigent opens in its own window and stays in {where}.</>,
        scene: { type: 'home' },
      }
      let install: Step[]
      if (installed) install = []
      else if (installReady) {
        install = [{
          text: fa ? <>دکمهٔ «نصب برنامه» را بزنید و در پیام مرورگر <K>Install</K> را تأیید کنید.</> : <>Click “Install app” and confirm <K>Install</K>.</>,
          scene: { type: 'dialog', placement: 'popover', title: edge ? 'Install Vigent app' : 'Install app?', appRow: true, buttons: ['Cancel', 'Install'], target: 1 },
          action: 'install',
        }]
      } else {
        install = [
          edge
            ? {
                text: fa ? <>روی آیکون <K glyph="install">App available</K> در نوار آدرس کلیک کنید.</> : <>Click <K glyph="install">App available</K> in the address bar.</>,
                hint: fa
                  ? <>نیست؟ منوی <K glyph="dotsH" /> ← <K>Apps</K> ← <K>Install this site as an app</K></>
                  : <>Not there? <K glyph="dotsH" /> → <K>Apps</K> → <K>Install this site as an app</K></>,
                scene: { type: 'browser', target: 'install' },
              }
            : {
                text: fa ? <>در انتهای نوار آدرس روی آیکون نصب <K glyph="install" /> کلیک کنید.</> : <>Click the install icon <K glyph="install" /> at the end of the address bar.</>,
                hint: fa
                  ? <>نیست؟ منوی <K glyph="dotsV" /> ← <K>Cast, save, and share</K> ← <K>Install page as app…</K></>
                  : <>Not there? <K glyph="dotsV" /> → <K>Cast, save, and share</K> → <K>Install page as app…</K></>,
                scene: { type: 'browser', target: 'install' },
              },
          {
            text: fa ? <><K>Install</K> را بزنید.</> : <>Click <K>Install</K>.</>,
            scene: { type: 'dialog', placement: 'popover', title: edge ? 'Install Vigent app' : 'Install app?', appRow: true, buttons: ['Cancel', 'Install'], target: 1 },
          },
          opened,
        ]
      }
      const steps = [...install, allow]
      return {
        title: fa ? 'نصب ویجنت روی کامپیوتر' : 'Install Vigent on your computer',
        device: dev,
        steps,
        skipTo: install.length > 0 ? steps.length - 1 : undefined,
      }
    }

    case 'blocked':
      return blockedGuide(status, dev, fa, host)

    case 'done':
      return {
        title: fa ? 'اعلان‌ها روشن است' : 'Notifications are on',
        device: dev,
        steps: [{
          text: fa ? <>گفتگوی سپرده‌شده، سفارش، پرداخت و رزرو تازه روی همین دستگاه خبر داده می‌شود.</> : <>Handed-over chats, orders, payments and bookings are announced on this device.</>,
          hint: fa ? 'برای اطمینان یک اعلان آزمایشی بفرستید. خاموش کردن: تنظیمات ← اعلان‌ها.' : 'Send a test to make sure. Turn them off in Settings → Notifications.',
          scene: notificationScene(fa),
          action: 'test',
        }],
      }

    case 'unsupported':
      return {
        title: fa ? 'این مرورگر اعلان ندارد' : 'This browser can’t show notifications',
        device: dev,
        steps: [{
          text: fa ? <>برای گرفتن اعلان، پنل را در Chrome، Edge، Safari یا Firefox باز کنید.</> : <>To get notifications, open the panel in Chrome, Edge, Safari or Firefox.</>,
          scene: { type: 'browser', target: 'address' },
        }],
      }

    case 'enable':
    default: {
      const macSafari = dev.ui === 'mac-safari' && !standalone
      return {
        title: fa ? 'اعلان‌ها را روشن کنید' : 'Turn on notifications',
        lead: fa
          ? 'گفتگویی که به شما سپرده می‌شود، سفارش، پرداخت و رزرو تازه را همان لحظه خبر می‌دهیم.'
          : 'We’ll tell you the moment a chat is handed to you or an order, payment or booking comes in.',
        device: dev,
        steps: [{
          text: device.os === 'android'
            ? (fa ? <>{enable} را بزنید و <K2 fa="مجاز" en="Allow" /> را انتخاب کنید.</> : <>Tap {enable} and choose <K>Allow</K>.</>)
            : (fa ? <>{enable} را بزنید و <K>Allow</K> را انتخاب کنید.</> : <>Tap {enable} and choose <K>Allow</K>.</>),
          hint: macSafari
            ? (fa ? <>برای آیکون ویجنت در Dock: <K>File</K> ← <K>Add to Dock…</K></> : <>For a Dock icon: <K>File</K> → <K>Add to Dock…</K></>)
            : (fa ? 'یک اعلان آزمایشی می‌فرستیم تا ببینید می‌رسد.' : 'We send a test notification so you can see it arrive.'),
          scene: allowScene(dev, standalone),
          action: 'enable',
        }],
      }
    }
  }
}

function blockedGuide(status: GuideStatus, dev: PreviewDevice, fa: boolean, host: string): Guide {
  const { device, standalone } = status
  const recheck = fa ? '«بررسی دوباره»' : '“Check again”'
  const base = {
    title: fa ? 'اعلان‌های ویجنت مسدود است' : 'Vigent’s notifications are blocked',
    lead: fa ? 'اجازهٔ اعلان قبلاً رد شده و فقط از تنظیمات دوباره روشن می‌شود.' : 'Notifications were declined earlier and can only be turned back on in settings.',
    device: dev,
  }
  const back = (text: ReactNode, scene: Scene): Step => ({ text, scene, action: 'recheck' })

  if (device.os === 'ios') {
    return {
      ...base,
      steps: [
        {
          text: fa ? <>برنامهٔ <K>Settings</K> را باز کنید و <K>Notifications</K> را بزنید.</> : <>Open <K>Settings</K> and tap <K>Notifications</K>.</>,
          scene: { type: 'settings', placement: 'screen', title: 'Settings', rows: [{ label: 'Notifications' }, { label: 'Sounds & Haptics' }, { label: 'Focus' }, { label: 'Screen Time' }], target: 0 },
        },
        {
          text: fa ? <>در فهرست برنامه‌ها <K>Vigent</K> را بزنید.</> : <>Tap <K>Vigent</K> in the list.</>,
          scene: { type: 'settings', placement: 'screen', title: 'Notifications', rows: [{ label: 'Calendar' }, { label: 'Mail' }, { label: 'Vigent', app: true, value: 'Off' }, { label: 'Messages' }], target: 2 },
        },
        back(
          fa ? <><K>Allow Notifications</K> را روشن کنید، برگردید و {recheck} را بزنید.</> : <>Turn on <K>Allow Notifications</K>, come back and tap {recheck}.</>,
          { type: 'settings', placement: 'screen', title: 'Vigent', rows: [{ label: 'Allow Notifications', toggle: false }, { label: 'Lock Screen' }, { label: 'Banners' }, { label: 'Sounds' }], target: 0 },
        ),
      ],
    }
  }

  if (device.os === 'android') {
    if (standalone) {
      return {
        ...base,
        steps: [
          {
            text: fa ? <>آیکون ویجنت را روی صفحهٔ اصلی نگه دارید و <K2 fa="اطلاعات برنامه" en="App info" /> را بزنید.</> : <>Long-press the Vigent icon and tap <K>App info</K>.</>,
            scene: { type: 'menu', placement: 'icon', items: [{ label: 'App info', glyph: 'info' }, { label: 'Remove', glyph: 'trash' }], target: 0 },
          },
          back(
            fa ? <><K2 fa="اعلان‌ها" en="Notifications" /> را روشن کنید، برگردید و {recheck} را بزنید.</> : <>Turn on <K>Notifications</K>, come back and tap {recheck}.</>,
            { type: 'settings', placement: 'screen', title: 'App info', rows: [{ label: 'Vigent', app: true }, { label: 'Notifications', toggle: false }, { label: 'Permissions' }, { label: 'Storage' }], target: 1 },
          ),
        ],
      }
    }
    if (device.browser === 'samsung') {
      return {
        ...base,
        steps: [
          {
            text: fa
              ? <>منوی <K glyph="menu" /> ← <K2 fa="تنظیمات" en="Settings" /> ← <K2 fa="سایت‌ها و دانلودها" en="Sites and downloads" /> را باز کنید.</>
              : <>Open <K glyph="menu" /> → <K>Settings</K> → <K>Sites and downloads</K>.</>,
            scene: { type: 'browser', target: 'menu' },
          },
          back(
            fa ? <><K2 fa="اعلان‌ها" en="Notifications" /> را بزنید و <bdi dir="ltr">{host}</bdi> را مجاز کنید.</> : <>Tap <K>Notifications</K> and allow <bdi dir="ltr">{host}</bdi>.</>,
            { type: 'settings', placement: 'screen', title: 'Notifications', rows: [{ label: host, toggle: false }, { label: 'news.example', toggle: true }], target: 0 },
          ),
        ],
      }
    }
    return {
      ...base,
      steps: [
        {
          text: fa ? <>روی آیکون <K glyph={device.browser === 'chrome' ? 'siteInfo' : 'lock'} /> کنار نشانی سایت بزنید.</> : <>Tap <K glyph={device.browser === 'chrome' ? 'siteInfo' : 'lock'} /> next to the address.</>,
          scene: { type: 'browser', target: 'site-info' },
        },
        back(
          fa ? <><K2 fa="اعلان‌ها" en="Notifications" /> را روشن کنید و {recheck} را بزنید.</> : <>Turn on <K>Notifications</K> and tap {recheck}.</>,
          { type: 'settings', placement: 'sheet', title: host, rows: [{ label: 'Notifications', toggle: false }, { label: 'Location', value: 'Ask' }, { label: 'Cookies and site data' }], target: 0 },
        ),
      ],
    }
  }

  if (device.browser === 'safari') {
    return {
      ...base,
      steps: [
        {
          text: fa ? <>از نوار منوی بالا <K>Safari</K> ← <K>Settings…</K> را باز کنید.</> : <>From the menu bar open <K>Safari</K> → <K>Settings…</K>.</>,
          scene: { type: 'menu', placement: 'menubar', items: [{ label: 'About Safari' }, { label: 'Settings…', glyph: 'gear' }, { label: 'Privacy Report' }, { label: 'Hide Safari' }], target: 1 },
        },
        back(
          fa ? <>در <K>Websites</K> ← <K>Notifications</K>، کنار <bdi dir="ltr">{host}</bdi> گزینهٔ <K>Allow</K> را بگذارید.</> : <>In <K>Websites</K> → <K>Notifications</K>, set <bdi dir="ltr">{host}</bdi> to <K>Allow</K>.</>,
          { type: 'settings', placement: 'popover', title: 'Notifications', rows: [{ label: host, value: 'Deny ▾' }, { label: 'news.example', value: 'Allow ▾' }], target: 0 },
        ),
      ],
    }
  }

  if (device.browser === 'firefox') {
    return {
      ...base,
      steps: [
        {
          text: fa ? <>روی آیکون <K glyph="lock" /> کنار نشانی سایت کلیک کنید.</> : <>Click <K glyph="lock" /> next to the address.</>,
          scene: { type: 'browser', target: 'site-info' },
        },
        back(
          fa ? <>کنار <K>Send Notifications</K> روی <K>×</K> بزنید، صفحه را تازه کنید و {recheck} را بزنید.</> : <>Next to <K>Send Notifications</K>, click <K>×</K>, reload and click {recheck}.</>,
          { type: 'settings', placement: 'popover', title: host, rows: [{ label: 'Send Notifications', value: 'Blocked ×' }], target: 0 },
        ),
      ],
    }
  }

  const edge = device.browser === 'edge'
  return {
    ...base,
    steps: [
      standalone
        ? {
            text: fa
              ? <>در پنجرهٔ ویجنت منوی <K glyph={edge ? 'dotsH' : 'dotsV'} /> ← <K>App info</K> را باز کنید.</>
              : <>In Vigent’s window open <K glyph={edge ? 'dotsH' : 'dotsV'} /> → <K>App info</K>.</>,
            scene: { type: 'menu', placement: 'dropdown', app: true, items: [{ label: 'App info', glyph: 'info' }, { label: 'Copy URL', glyph: 'copy' }, { label: 'Uninstall Vigent…', glyph: 'trash' }], target: 0 },
          }
        : {
            text: fa ? <>روی آیکون <K glyph="siteInfo" /> سمت چپ نشانی سایت کلیک کنید.</> : <>Click <K glyph="siteInfo" /> to the left of the address.</>,
            scene: { type: 'browser', target: 'site-info' },
          },
      back(
        fa ? <><K>Notifications</K> را روشن کنید، صفحه را تازه کنید و {recheck} را بزنید.</> : <>Turn on <K>Notifications</K>, reload and click {recheck}.</>,
        { type: 'settings', placement: 'popover', app: standalone, title: host, rows: [{ label: 'Notifications', toggle: false }, { label: 'Location', value: 'Ask' }], target: 0 },
      ),
    ],
  }
}

/* ---------- other devices ---------- */

interface SampleOs {
  id: PreviewOs
  fa: string
  en: string
  browsers: Array<{ id: BrowserKind; label: string }>
}

const SAMPLES: SampleOs[] = [
  { id: 'ios', fa: 'آیفون', en: 'iPhone', browsers: [{ id: 'safari', label: 'Safari' }, { id: 'chrome', label: 'Chrome' }] },
  { id: 'android', fa: 'اندروید', en: 'Android', browsers: [{ id: 'chrome', label: 'Chrome' }, { id: 'samsung', label: 'Samsung' }, { id: 'edge', label: 'Edge' }] },
  { id: 'windows', fa: 'ویندوز', en: 'Windows', browsers: [{ id: 'chrome', label: 'Chrome' }, { id: 'edge', label: 'Edge' }, { id: 'firefox', label: 'Firefox' }] },
  { id: 'mac', fa: 'مک', en: 'Mac', browsers: [{ id: 'safari', label: 'Safari' }, { id: 'chrome', label: 'Chrome' }, { id: 'edge', label: 'Edge' }] },
  { id: 'linux', fa: 'لینوکس', en: 'Linux', browsers: [{ id: 'chrome', label: 'Chrome' }, { id: 'firefox', label: 'Firefox' }] },
]

interface Sample {
  os: PreviewOs
  browser: BrowserKind
}

/** A fresh, not-yet-installed device of this kind, for reading its guide here. */
function sampleStatus({ os, browser }: Sample): GuideStatus {
  const mobile = os === 'ios' || os === 'android'
  const device: DeviceProfile = {
    os: os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'desktop',
    browser,
    desktopOs: mobile ? null : os === 'mac' ? 'mac' : os === 'linux' ? 'linux' : 'windows',
    iosVersion: null,
    safariVersion: null,
    tablet: false,
    inAppName: null,
  }
  const status: DeviceStatus = { device, standalone: false, permission: 'default', pushSupported: true, subscribed: false }
  return { ...status, kind: chooseGuide(status) }
}

/* ---------- the sheet ---------- */

const primaryButton = 'spatial-press inline-flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-full bg-black px-5 text-[14.5px] font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60'
const backButton = 'spatial-press grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[var(--bg-surface)] text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-35'
const quietLink = 'mx-auto mt-2 block rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-[var(--text-muted)] underline decoration-[var(--border-subtle)] underline-offset-4 hover:text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]'
const option = 'spatial-press rounded-full px-3 py-1.5 text-[12.5px] font-semibold text-[var(--text-secondary)] transition-colors hover:bg-black/[0.05] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] aria-pressed:bg-black aria-pressed:text-white'

export function InstallGuideSheet({
  open,
  fa,
  triggerRef,
  onClose,
}: {
  open: boolean
  fa: boolean
  triggerRef?: { current: HTMLElement | null }
  onClose: () => void
}) {
  const reduceMotion = useReducedMotion()
  const [status, setStatus] = useState<GuideStatus | null>(null)
  const [installReady, setInstallReady] = useState(false)
  // The owner accepted the browser's install dialog in this tab (which is
  // still the browser tab, not the installed window).
  const [installed, setInstalled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [copied, setCopied] = useState(false)
  const [host, setHost] = useState('vigent.ir')
  const [sample, setSample] = useState<Sample | null>(null)
  const [picking, setPicking] = useState(false)
  // The step is remembered per guide: a different guide (the device was
  // switched, or install/allow moved the state on) starts at its first step.
  const [position, setPosition] = useState({ guide: '', index: 0 })
  const [direction, setDirection] = useState(1)

  const refresh = useCallback(async () => {
    setStatus(await readDeviceStatus())
    setInstallReady(installPromptAvailable())
  }, [])

  useEffect(() => {
    if (!open) return
    setOutcome(null)
    setCopied(false)
    setSample(null)
    setPicking(false)
    setPosition({ guide: '', index: 0 })
    setHost(window.location.host)
    void refresh()
    const onChange = () => void refresh()
    window.addEventListener(PUSH_STATE_EVENT, onChange)
    window.addEventListener(INSTALL_AVAILABLE_EVENT, onChange)
    const onInstalled = () => {
      setInstalled(true)
      onChange()
    }
    window.addEventListener('appinstalled', onInstalled)
    document.addEventListener('visibilitychange', onChange)
    return () => {
      window.removeEventListener(PUSH_STATE_EVENT, onChange)
      window.removeEventListener(INSTALL_AVAILABLE_EVENT, onChange)
      window.removeEventListener('appinstalled', onInstalled)
      document.removeEventListener('visibilitychange', onChange)
    }
  }, [open, refresh])

  const shown = sample ? sampleStatus(sample) : status
  const guide = shown ? buildGuide(shown, fa, sample ? false : installReady, host, sample ? false : installed) : null
  const guideId = `${sample ? `${sample.os}-${sample.browser}` : 'this'}:${shown?.kind}:${installed}`

  const steps = guide?.steps ?? []
  const index = position.guide === guideId ? position.index : 0
  const current = Math.min(index, Math.max(steps.length - 1, 0))
  const step = steps[current]
  const last = current === steps.length - 1

  function go(to: number) {
    setDirection(to > current ? 1 : -1)
    setPosition({ guide: guideId, index: Math.max(0, Math.min(steps.length - 1, to)) })
  }

  async function enable() {
    setBusy(true)
    try {
      const state = await subscribePush()
      if (state === 'subscribed') setOutcome((await sendTestPush()) ? 'tested' : 'subscribed')
      else if (state === 'granted') setOutcome('granted')
      else if (state === 'default') setOutcome('dismissed')
      else if (state === 'denied') setOutcome('blocked')
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  async function install() {
    setBusy(true)
    try {
      if (await promptInstall()) setInstalled(true)
      await refresh()
    } finally {
      setBusy(false)
    }
  }

  async function test() {
    setBusy(true)
    try {
      setOutcome((await sendTestPush()) ? 'tested' : 'test-failed')
    } finally {
      setBusy(false)
    }
  }

  async function copyLink(advance: boolean) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/overview`)
      setCopied(true)
      if (advance) go(current + 1)
    } catch {
      setCopied(false)
    }
  }

  // On another device's guide nothing acts on this one: the button only moves on.
  const action = sample ? undefined : step?.action
  let primary: { label: string; icon?: ReactNode; run: () => void }
  if (action === 'install') primary = { label: fa ? 'نصب برنامه' : 'Install app', icon: <Download className="h-4 w-4" aria-hidden="true" />, run: () => void install() }
  else if (action === 'enable') primary = { label: fa ? 'روشن کردن اعلان‌ها' : 'Turn on notifications', icon: <BellRing className="h-4 w-4" aria-hidden="true" />, run: () => void enable() }
  else if (action === 'recheck') primary = { label: fa ? 'بررسی دوباره' : 'Check again', icon: <RefreshCw className="h-4 w-4" aria-hidden="true" />, run: () => void enable() }
  else if (action === 'test') primary = { label: fa ? 'ارسال اعلان آزمایشی' : 'Send a test notification', icon: <BellRing className="h-4 w-4" aria-hidden="true" />, run: () => void test() }
  else if (action === 'copy') primary = {
    label: copied ? (fa ? 'نشانی کپی شد' : 'Link copied') : (fa ? 'کپی نشانی پنل' : 'Copy panel link'),
    icon: copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />,
    run: () => void copyLink(true),
  }
  else if (!last) primary = { label: fa ? 'بعدی' : 'Next', run: () => go(current + 1) }
  else if (sample) primary = { label: fa ? 'راهنمای همین دستگاه' : 'Back to this device', run: () => setSample(null) }
  else primary = { label: fa ? 'متوجه شدم' : 'Got it', run: onClose }

  const outcomeText: Record<Exclude<Outcome, null>, { ok: boolean; text: string }> = {
    tested: { ok: true, text: fa ? 'اعلان‌ها روشن شد؛ اعلان آزمایشی تا چند ثانیهٔ دیگر می‌رسد.' : 'Notifications are on; the test arrives in a few seconds.' },
    subscribed: { ok: true, text: fa ? 'اعلان‌ها روی این دستگاه روشن شد.' : 'Notifications are on for this device.' },
    granted: { ok: true, text: fa ? 'اجازه داده شد؛ تا وقتی پنل باز است اعلان‌ها را نشان می‌دهیم.' : 'Allowed: you’ll be alerted while the panel is open.' },
    dismissed: { ok: false, text: fa ? 'پنجرهٔ اجازه بسته شد. دوباره بزنید و این بار «Allow» را انتخاب کنید.' : 'The prompt was closed. Try again and choose “Allow”.' },
    blocked: { ok: false, text: fa ? 'هنوز مسدود است. مراحل را انجام دهید و دوباره بررسی کنید.' : 'Still blocked. Follow the steps, then check again.' },
    'test-failed': { ok: false, text: fa ? 'اعلان آزمایشی فرستاده نشد. چند دقیقهٔ دیگر دوباره امتحان کنید.' : 'The test couldn’t be sent. Try again in a few minutes.' },
  }

  const num = (value: number) => value.toLocaleString(fa ? 'fa-IR' : 'en-US')
  const shownLabel = shown ? deviceLabel(shown.device, fa) : ''
  const pickedOs = SAMPLES.find((item) => item.id === sample?.os)
  const slide = reduceMotion ? 0 : 14 * direction * (fa ? -1 : 1)

  const footer = guide && step ? (
    <div className="w-full">
      <div className="flex items-center gap-2">
        {steps.length > 1 && (
          <button type="button" className={backButton} disabled={current === 0 || busy} onClick={() => go(current - 1)} aria-label={fa ? 'مرحلهٔ قبل' : 'Previous step'}>
            {fa ? <ChevronRight className="h-5 w-5" aria-hidden="true" /> : <ChevronLeft className="h-5 w-5" aria-hidden="true" />}
          </button>
        )}
        <button type="button" className={primaryButton} disabled={busy} onClick={primary.run}>
          {primary.icon}
          <span className="truncate">{primary.label}</span>
          {!primary.icon && !last && (fa ? <ChevronLeft className="h-4 w-4" aria-hidden="true" /> : <ChevronRight className="h-4 w-4" aria-hidden="true" />)}
        </button>
      </div>
      {!sample && guide.skipTo !== undefined && current < guide.skipTo && (
        <button type="button" className={quietLink} onClick={() => go(guide.skipTo ?? 0)}>
          {fa ? 'بدون نصب، فقط اعلان‌ها را روشن کن' : 'Skip installing, just turn on notifications'}
        </button>
      )}
      {!sample && guide.copyLink && (
        <button type="button" className={quietLink} onClick={() => void copyLink(false)}>
          {copied ? (fa ? 'نشانی پنل کپی شد' : 'Panel link copied') : (fa ? 'کپی نشانی پنل' : 'Copy panel link')}
        </button>
      )}
    </div>
  ) : undefined

  return (
    <MobileBottomSheet
      open={open}
      mobileOnly={false}
      size="auto"
      title={guide?.title ?? (fa ? 'نصب ویجنت' : 'Install Vigent')}
      closeLabel={fa ? 'بستن' : 'Close'}
      triggerRef={triggerRef}
      onClose={onClose}
      footer={footer}
    >
      {guide && step && shown ? (
        <div data-guide-kind={shown.kind} data-guide-step={current}>
          <div className="-mt-1 mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
            <button
              type="button"
              aria-expanded={picking}
              onClick={() => setPicking((value) => !value)}
              className="spatial-press inline-flex max-w-full items-center gap-1.5 rounded-full bg-[var(--bg-surface)] py-1.5 pe-2.5 ps-3 text-[12.5px] font-semibold text-[var(--text-secondary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
            >
              {!sample && <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--ok-ink,#1d7a4c)]" />}
              <span className="truncate">
                {sample ? (fa ? 'راهنمای ' : 'Guide for ') : (fa ? 'این دستگاه · ' : 'This device · ')}
                <bdi>{shownLabel}</bdi>
              </span>
              <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform duration-200', picking && 'rotate-180')} aria-hidden="true" />
            </button>
          </div>

          {picking && (
            <div className="mb-3 space-y-2 rounded-[20px] bg-[var(--bg-surface)] p-2.5">
              <div className="flex flex-wrap gap-1" role="group" aria-label={fa ? 'دستگاه' : 'Device'}>
                <button type="button" className={option} aria-pressed={!sample} onClick={() => setSample(null)}>
                  {fa ? 'این دستگاه' : 'This device'}
                </button>
                {SAMPLES.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={option}
                    aria-pressed={sample?.os === item.id}
                    onClick={() => setSample({ os: item.id, browser: item.browsers[0].id })}
                  >
                    {fa ? item.fa : item.en}
                  </button>
                ))}
              </div>
              {pickedOs && (
                <div className="flex flex-wrap gap-1 border-t border-[var(--border-subtle)] pt-2" role="group" aria-label={fa ? 'مرورگر' : 'Browser'}>
                  {pickedOs.browsers.map((browser) => (
                    <button
                      key={browser.id}
                      type="button"
                      className={cn(option, 'font-sans')}
                      aria-pressed={sample?.browser === browser.id}
                      onClick={() => setSample({ os: pickedOs.id, browser: browser.id })}
                    >
                      {browser.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {guide.lead && current === 0 && !picking && (
            <p className="mb-3 text-[13px] leading-6 text-[var(--text-muted)]">{guide.lead}</p>
          )}

          <DevicePreview
            device={step.device ?? guide.device}
            scene={step.scene}
            sceneKey={`${guideId}-${current}`}
            label={fa ? `مرحلهٔ ${num(current + 1)}: تصویر صفحهٔ دستگاه` : `Step ${current + 1}: the device screen`}
          />

          {steps.length > 1 && (
            <div className="mt-4 flex items-center gap-3">
              <span className="shrink-0 text-[12px] font-semibold tabular-nums text-[var(--text-muted)]">
                {fa ? `${num(current + 1)} از ${num(steps.length)}` : `${current + 1} of ${steps.length}`}
              </span>
              <div className="flex flex-1 gap-1">
                {steps.map((_, stepIndex) => (
                  <button
                    key={stepIndex}
                    type="button"
                    onClick={() => go(stepIndex)}
                    aria-label={fa ? `مرحلهٔ ${num(stepIndex + 1)}` : `Step ${stepIndex + 1}`}
                    aria-current={stepIndex === current ? 'step' : undefined}
                    className="group flex h-5 flex-1 items-center focus-visible:outline-none"
                  >
                    <span
                      className={cn(
                        'h-1 w-full rounded-full transition-colors duration-300 group-focus-visible:ring-2 group-focus-visible:ring-[var(--focus-ring)]',
                        stepIndex <= current ? 'bg-[var(--text-primary)]' : 'bg-[var(--border-subtle)]',
                      )}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}

          {outcome && !sample && (
            <p
              role="status"
              className={cn(
                'mt-3 flex items-start gap-2 rounded-2xl px-3 py-2.5 text-[13px] leading-6',
                outcomeText[outcome].ok ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
              )}
            >
              {outcomeText[outcome].ok ? <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" /> : <BellRing className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />}
              {outcomeText[outcome].text}
            </p>
          )}

          <div className="relative mt-3 min-h-[7.5rem]" aria-live="polite">
            <AnimatePresence mode="wait" initial={false} custom={slide}>
              <motion.div
                key={`${guideId}-${current}`}
                initial={{ opacity: 0, x: slide }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -slide }}
                transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: [0.23, 1, 0.32, 1] }}
              >
                <p className="text-[16px] font-semibold leading-8 text-[var(--text-primary)] [text-wrap:pretty]">{step.text}</p>
                {step.hint && <p className="mt-1.5 text-[13px] leading-7 text-[var(--text-muted)]">{step.hint}</p>}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      ) : (
        // What comes next depends on this device (install steps, a done
        // state or "not supported"), so a spinner, not a guessed list.
        <LoadingBlock minHeight={168} label={fa ? 'در حال بررسی این دستگاه…' : 'Checking this device…'} />
      )}
    </MobileBottomSheet>
  )
}
