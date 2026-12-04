'use client'

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import {
  BellRing,
  Check,
  CheckCircle2,
  Compass,
  Copy,
  Download,
  Lock,
  Menu,
  Monitor,
  MonitorDown,
  MoreHorizontal,
  MoreVertical,
  PlusSquare,
  RefreshCw,
  Settings,
  Share,
  SlidersHorizontal,
  Smartphone,
  type LucideIcon,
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
import { deviceLabel, type DeviceStatus, type GuideKind } from '@/lib/push/platform'

/**
 * «نصب ویجنت + روشن کردن اعلان‌ها»: one sheet whose steps follow this device
 * (lib/push/platform). Every action that needs a user gesture (the permission
 * request on iOS, the browser's install dialog) runs from a tap in here.
 *
 * Browser and OS labels the owner has to find on screen are written the way
 * that UI shows them: English on iOS and desktop, both languages on Android.
 */

export type GuideStatus = DeviceStatus & { kind: GuideKind }

type Outcome = 'subscribed' | 'granted' | 'dismissed' | 'blocked' | 'tested' | 'test-failed' | null

/** A label as it appears in the browser or OS (always left-to-right). */
function K({ children }: { children: ReactNode }) {
  return (
    <bdi dir="ltr" className="mx-0.5 inline-flex min-h-[1.5rem] items-center rounded-md border border-black/[0.09] bg-[var(--bg-surface)] px-1.5 align-baseline font-sans text-[12.5px] font-semibold leading-5 text-[var(--text-primary)] shadow-[0_1px_0_rgba(17,17,17,0.06)]">
      {children}
    </bdi>
  )
}

/** Persian label · English label in one chip, for Android whose UI may be either. */
function K2({ fa, en }: { fa: string; en: string }) {
  return (
    <span className="mx-0.5 inline-flex min-h-[1.5rem] items-center gap-1.5 whitespace-nowrap rounded-md border border-black/[0.09] bg-[var(--bg-surface)] px-1.5 align-baseline text-[12.5px] font-semibold leading-5 text-[var(--text-primary)] shadow-[0_1px_0_rgba(17,17,17,0.06)]">
      <bdi>{fa}</bdi>
      <span aria-hidden="true" className="h-3 w-px bg-black/[0.15]" />
      <bdi dir="ltr" className="font-sans">{en}</bdi>
    </span>
  )
}

interface Step {
  icon: LucideIcon
  text: ReactNode
  /** A quieter line under the step (an alternative path). */
  hint?: ReactNode
}

interface GuideCopy {
  title: string
  description: string
  steps: Step[]
  note?: ReactNode
}

function guideCopy(status: GuideStatus, fa: boolean, installReady: boolean, host: string, installed = false): GuideCopy {
  const { device, standalone } = status
  const ipad = device.tablet && device.os === 'ios'
  const phone = ipad ? (fa ? 'آی‌پد' : 'iPad') : (fa ? 'آیفون' : 'iPhone')
  const enableButton = fa ? '«روشن کردن اعلان‌ها»' : '“Turn on notifications”'

  switch (status.kind) {
    case 'ios-install':
      return {
        title: fa ? `نصب ویجنت روی ${phone}` : `Install Vigent on your ${phone}`,
        description: fa
          ? `در ${phone}، اعلان فقط برای برنامه‌ای می‌آید که روی صفحهٔ اصلی نصب شده باشد.`
          : `On ${phone}, notifications only arrive for apps added to the Home Screen.`,
        steps: [
          {
            icon: Share,
            text: fa
              ? <>{ipad ? 'بالای صفحه' : 'در نوار پایین'} Safari، دکمهٔ <K>Share</K> را بزنید.</>
              : <>In Safari, tap <K>Share</K> {ipad ? 'at the top of the screen' : 'in the bottom toolbar'}.</>,
            hint: fa
              ? <>اگر نوار را نمی‌بینید، اول دکمهٔ <K>⋯</K> را بزنید.</>
              : <>Don’t see the toolbar? Tap <K>⋯</K> first.</>,
          },
          {
            icon: PlusSquare,
            text: fa
              ? <>کمی پایین بروید و <K>Add to Home Screen</K> را بزنید.</>
              : <>Scroll down and tap <K>Add to Home Screen</K>.</>,
          },
          {
            icon: Check,
            text: fa
              ? <>در صفحهٔ بعد <K>Add</K> را بزنید.</>
              : <>On the next screen, tap <K>Add</K>.</>,
            hint: fa
              ? <>اگر گزینهٔ <K>Open as Web App</K> را دیدید، روشن بماند.</>
              : <>If you see <K>Open as Web App</K>, leave it on.</>,
          },
          {
            icon: Smartphone,
            text: fa
              ? <>Safari را ببندید و ویجنت را از آیکونش روی صفحهٔ اصلی باز کنید.</>
              : <>Close Safari and open Vigent from its Home Screen icon.</>,
          },
          {
            icon: BellRing,
            text: fa
              ? <>در برنامه، {enableButton} را بزنید و در پیام iOS گزینهٔ <K>Allow</K> را انتخاب کنید.</>
              : <>In the app, tap {enableButton} and choose <K>Allow</K>.</>,
          },
        ],
        note: fa
          ? 'اعلان در آیفون و آی‌پد از iOS 16.4 به بعد کار می‌کند.'
          : 'Notifications work on iPhone and iPad with iOS 16.4 or later.',
      }

    case 'open-in-safari': {
      const inApp = device.browser === 'in-app'
      return {
        title: fa ? 'پنل را در Safari باز کنید' : 'Open the panel in Safari',
        description: inApp
          ? (fa
              ? `مرورگر داخل ${device.inAppName ?? 'این برنامه'} نمی‌تواند ویجنت را نصب کند یا اعلان بفرستد.`
              : `The browser inside ${device.inAppName ?? 'this app'} can’t install Vigent or show notifications.`)
          : (fa
              ? `در ${phone}، ویجنت را از Safari نصب کنید تا اعلان‌ها برسد.`
              : `On ${phone}, install Vigent from Safari to get notifications.`),
        steps: [
          inApp
            ? {
                icon: MoreHorizontal,
                text: fa
                  ? <>منوی <K>⋯</K> را بزنید و <K>Open in Safari</K> یا <K>Open in browser</K> را انتخاب کنید.</>
                  : <>Tap the <K>⋯</K> menu and choose <K>Open in Safari</K> or <K>Open in browser</K>.</>,
                hint: fa ? 'اگر این گزینه نبود، نشانی پنل را کپی کنید.' : 'No such option? Copy the panel link instead.',
              }
            : {
                icon: Copy,
                text: fa ? <>نشانی پنل را با دکمهٔ پایین کپی کنید.</> : <>Copy the panel link with the button below.</>,
              },
          {
            icon: Compass,
            text: fa
              ? <><K>Safari</K> را باز کنید، نشانی را در نوار آدرس بچسبانید و وارد حساب‌تان شوید.</>
              : <>Open <K>Safari</K>, paste the link into the address bar and sign in.</>,
          },
          {
            icon: Share,
            text: fa
              ? <>در Safari همین راهنما دوباره باز می‌شود و قدم‌های نصب را نشان می‌دهد.</>
              : <>In Safari this guide opens again with the install steps.</>,
          },
        ],
      }
    }

    case 'ios-update': {
      const version = device.iosVersion ? `${device.iosVersion[0]}.${device.iosVersion[1]}` : null
      return {
        title: fa ? 'برای اعلان، iOS را به‌روز کنید' : 'Update iOS to get notifications',
        description: fa
          ? `اعلان وب در ${phone} از iOS 16.4 به بعد کار می‌کند${version ? `؛ نسخهٔ این دستگاه ${version} است` : ''}.`
          : `Web notifications on ${phone} need iOS 16.4 or later${version ? `; this device has ${version}` : ''}.`,
        steps: [
          {
            icon: Settings,
            text: fa
              ? <><K>Settings</K> ← <K>General</K> ← <K>Software Update</K> را باز کنید و iOS را به‌روز کنید.</>
              : <>Open <K>Settings</K> → <K>General</K> → <K>Software Update</K> and update iOS.</>,
          },
          {
            icon: Compass,
            text: fa
              ? <>بعد پنل را در Safari باز کنید؛ این راهنما قدم‌های نصب را نشان می‌دهد.</>
              : <>Then open the panel in Safari; this guide shows the install steps.</>,
          },
        ],
      }
    }

    case 'open-in-browser':
      return {
        title: fa ? 'پنل را در مرورگر باز کنید' : 'Open the panel in your browser',
        description: fa
          ? `مرورگر داخل ${device.inAppName ?? 'این برنامه'} نمی‌تواند ویجنت را نصب کند یا اعلان بفرستد.`
          : `The browser inside ${device.inAppName ?? 'this app'} can’t install Vigent or show notifications.`,
        steps: [
          {
            icon: MoreVertical,
            text: fa
              ? <>منوی <K>⋮</K> را بزنید و <K2 fa="باز کردن در مرورگر" en="Open in browser" /> را انتخاب کنید.</>
              : <>Tap the <K>⋮</K> menu and choose <K>Open in browser</K> (or <K>Open in Chrome</K>).</>,
            hint: fa ? 'اگر این گزینه نبود، نشانی پنل را کپی کنید و در Chrome باز کنید.' : 'No such option? Copy the panel link and open it in Chrome.',
          },
          {
            icon: Download,
            text: fa
              ? <>در مرورگر وارد حساب‌تان شوید؛ همین راهنما قدم‌های نصب را نشان می‌دهد.</>
              : <>Sign in there; this guide shows the install steps.</>,
          },
        ],
      }

    case 'android-install': {
      const samsung = device.browser === 'samsung'
      const edge = device.browser === 'edge'
      const allowStep: Step = {
        icon: BellRing,
        text: fa
          ? <>ویجنت را از صفحهٔ اصلی باز کنید، {enableButton} را بزنید و <K2 fa="مجاز" en="Allow" /> را انتخاب کنید.</>
          : <>Open Vigent from the Home screen, tap {enableButton} and choose <K>Allow</K>.</>,
      }
      const installSteps: Step[] = installed
        ? []
        : installReady
        ? [{
            icon: Download,
            text: fa
              ? <>دکمهٔ «نصب برنامه» را در پایین همین صفحه بزنید و در پیام مرورگر <K2 fa="نصب" en="Install" /> را تأیید کنید.</>
              : <>Tap “Install app” below and confirm <K>Install</K> in the browser’s dialog.</>,
          }]
        : samsung
          ? [
              {
                icon: Menu,
                text: fa ? <>منوی <K>≡</K> پایین صفحه را بزنید.</> : <>Tap the <K>≡</K> menu at the bottom.</>,
              },
              {
                icon: PlusSquare,
                text: fa
                  ? <><K2 fa="افزودن صفحه به" en="Add page to" /> ← <K2 fa="صفحهٔ اصلی" en="Home screen" /> را بزنید و <K2 fa="افزودن" en="Add" /> را تأیید کنید.</>
                  : <>Tap <K>Add page to</K> → <K>Home screen</K>, then <K>Add</K>.</>,
                hint: fa
                  ? <>اگر آیکون <K>⬇</K> در نوار آدرس دیده می‌شود، همان را هم می‌توانید بزنید.</>
                  : <>If a <K>⬇</K> icon shows in the address bar, you can tap that instead.</>,
              },
            ]
          : [
              {
                icon: edge ? MoreHorizontal : MoreVertical,
                text: fa
                  ? <>منوی {edge ? <K>⋯</K> : <K>⋮</K>} {edge ? 'پایین' : 'بالای'} صفحه را بزنید.</>
                  : <>Tap the {edge ? <K>⋯</K> : <K>⋮</K>} menu {edge ? 'at the bottom' : 'at the top'}.</>,
              },
              {
                icon: PlusSquare,
                text: fa
                  ? <><K2 fa="نصب برنامه" en="Install app" /> یا <K2 fa="افزودن به صفحهٔ اصلی" en="Add to Home screen" /> را انتخاب کنید و <K2 fa="نصب" en="Install" /> را بزنید.</>
                  : <>Choose <K>Install app</K> or <K>Add to Home screen</K>, then <K>Install</K>.</>,
              },
            ]
      return {
        title: fa ? 'نصب ویجنت روی اندروید' : 'Install Vigent on Android',
        description: fa
          ? 'پنل مثل یک برنامه از صفحهٔ اصلی باز می‌شود و اعلان‌ها حتی با برنامهٔ بسته می‌رسند.'
          : 'The panel opens like an app from your Home screen, and alerts arrive even when it’s closed.',
        steps: [...installSteps, allowStep],
      }
    }

    case 'desktop-install': {
      const edge = device.browser === 'edge'
      return {
        title: fa ? 'نصب ویجنت روی کامپیوتر' : 'Install Vigent on your computer',
        description: fa
          ? 'پنل در پنجرهٔ جداگانهٔ خودش باز می‌شود و کارهای تازه را با اعلان سیستم خبر می‌دهد.'
          : 'The panel opens in its own window and announces new work with system notifications.',
        steps: [
          ...(installed ? [] : [installReady
            ? {
                icon: Download,
                text: fa
                  ? <>دکمهٔ «نصب برنامه» را در پایین همین صفحه بزنید.</>
                  : <>Click “Install app” below.</>,
              }
            : edge
              ? {
                  icon: MonitorDown,
                  text: fa
                    ? <>در انتهای نوار آدرس، روی آیکون <K>App available</K> کلیک کنید.</>
                    : <>Click the <K>App available</K> icon at the end of the address bar.</>,
                  hint: fa
                    ? <>آیکون را نمی‌بینید؟ منوی <K>⋯</K> ← <K>Apps</K> ← <K>Install this site as an app</K>.</>
                    : <>No icon? Menu <K>⋯</K> → <K>Apps</K> → <K>Install this site as an app</K>.</>,
                }
              : {
                  icon: MonitorDown,
                  text: fa
                    ? <>در انتهای نوار آدرس، روی آیکون نصب (نمایشگر با فلش رو به پایین) کلیک کنید.</>
                    : <>Click the install icon (a monitor with a down arrow) at the end of the address bar.</>,
                  hint: fa
                    ? <>آیکون را نمی‌بینید؟ منوی <K>⋮</K> ← <K>Cast, save, and share</K> ← <K>Install page as app…</K></>
                    : <>No icon? Menu <K>⋮</K> → <K>Cast, save, and share</K> → <K>Install page as app…</K></>,
                },
          {
            icon: Monitor,
            text: fa
              ? <>در پنجرهٔ مرورگر <K>Install</K> را بزنید؛ ویجنت در پنجرهٔ خودش باز می‌شود.</>
              : <>Click <K>Install</K> in the browser’s dialog; Vigent opens in its own window.</>,
          }]),
          {
            icon: BellRing,
            text: fa
              ? <>{enableButton} را بزنید و در پیام مرورگر <K>Allow</K> را انتخاب کنید.</>
              : <>Click {enableButton} and choose <K>Allow</K>.</>,
          },
        ],
      }
    }

    case 'blocked':
      return blockedCopy(status, fa, host)

    case 'done':
      return {
        title: fa ? 'اعلان‌ها روشن است' : 'Notifications are on',
        description: fa
          ? 'گفتگوی سپرده‌شده، سفارش، پرداخت و رزرو تازه روی همین دستگاه خبر داده می‌شود.'
          : 'Handed-over chats, orders, payments and bookings are announced on this device.',
        steps: [],
      }

    case 'unsupported':
      return {
        title: fa ? 'این مرورگر اعلان ندارد' : 'This browser can’t show notifications',
        description: fa
          ? 'برای گرفتن اعلان، پنل را در Chrome، Edge، Safari یا Firefox باز کنید.'
          : 'To get notifications, open the panel in Chrome, Edge, Safari or Firefox.',
        steps: [],
      }

    case 'enable':
    default: {
      const allow = device.os === 'android' ? <K2 fa="مجاز" en="Allow" /> : <K>Allow</K>
      return {
        title: fa ? 'اعلان‌ها را روشن کنید' : 'Turn on notifications',
        description: fa
          ? 'گفتگویی که به شما سپرده می‌شود، سفارش، پرداخت و رزرو تازه را همان لحظه خبر می‌دهیم.'
          : 'We’ll tell you the moment a chat is handed to you or an order, payment or booking comes in.',
        steps: [
          {
            icon: BellRing,
            text: fa ? <>{enableButton} را بزنید.</> : <>Tap {enableButton}.</>,
          },
          {
            icon: Check,
            text: fa
              ? <>در پیامی که {standalone && device.os === 'ios' ? 'iOS' : device.os === 'desktop' ? 'مرورگر' : 'گوشی'} نشان می‌دهد، {allow} را انتخاب کنید.</>
              : <>When {device.os === 'ios' ? 'iOS' : 'the browser'} asks, choose {allow}.</>,
          },
          {
            icon: CheckCircle2,
            text: fa ? <>یک اعلان آزمایشی می‌فرستیم تا ببینید می‌رسد.</> : <>We send a test notification so you can see it arrive.</>,
          },
        ],
      }
    }
  }
}

function blockedCopy(status: GuideStatus, fa: boolean, host: string): GuideCopy {
  const { device, standalone } = status
  const recheck = fa ? '«بررسی دوباره»' : '“Check again”'
  const base = {
    title: fa ? 'اعلان‌های ویجنت مسدود است' : 'Vigent’s notifications are blocked',
    description: fa
      ? 'اجازهٔ اعلان قبلاً رد شده و فقط از تنظیمات دوباره روشن می‌شود.'
      : 'Notifications were declined earlier and can only be turned back on in settings.',
  }

  if (device.os === 'ios') {
    return {
      ...base,
      steps: [
        { icon: Settings, text: fa ? <>برنامهٔ <K>Settings</K> را باز کنید.</> : <>Open the <K>Settings</K> app.</> },
        {
          icon: BellRing,
          text: fa
            ? <><K>Notifications</K> را بزنید و در فهرست برنامه‌ها <K>Vigent</K> را پیدا کنید.</>
            : <>Tap <K>Notifications</K> and find <K>Vigent</K> in the list.</>,
        },
        {
          icon: Check,
          text: fa
            ? <><K>Allow Notifications</K> را روشن کنید، به ویجنت برگردید و {recheck} را بزنید.</>
            : <>Turn on <K>Allow Notifications</K>, come back to Vigent and tap {recheck}.</>,
        },
      ],
    }
  }

  if (device.os === 'android') {
    if (standalone) {
      return {
        ...base,
        steps: [
          {
            icon: Smartphone,
            text: fa
              ? <>آیکون ویجنت را روی صفحهٔ اصلی نگه دارید و <K2 fa="اطلاعات برنامه" en="App info" /> را بزنید.</>
              : <>Long-press the Vigent icon on your Home screen and tap <K>App info</K>.</>,
          },
          {
            icon: BellRing,
            text: fa
              ? <><K2 fa="اعلان‌ها" en="Notifications" /> را باز کنید و روشنش کنید.</>
              : <>Open <K>Notifications</K> and turn them on.</>,
          },
          { icon: RefreshCw, text: fa ? <>به ویجنت برگردید و {recheck} را بزنید.</> : <>Come back to Vigent and tap {recheck}.</> },
        ],
      }
    }
    if (device.browser === 'samsung') {
      return {
        ...base,
        steps: [
          {
            icon: Menu,
            text: fa
              ? <>منوی <K>≡</K> ← <K2 fa="تنظیمات" en="Settings" /> ← <K2 fa="سایت‌ها و دانلودها" en="Sites and downloads" /> را باز کنید.</>
              : <>Open <K>≡</K> → <K>Settings</K> → <K>Sites and downloads</K>.</>,
          },
          {
            icon: BellRing,
            text: fa
              ? <><K2 fa="اعلان‌ها" en="Notifications" /> را بزنید و اجازهٔ <bdi dir="ltr">{host}</bdi> را روشن کنید.</>
              : <>Tap <K>Notifications</K> and allow <bdi dir="ltr">{host}</bdi>.</>,
          },
          { icon: RefreshCw, text: fa ? <>به ویجنت برگردید و {recheck} را بزنید.</> : <>Come back and tap {recheck}.</> },
        ],
      }
    }
    return {
      ...base,
      steps: [
        {
          icon: SlidersHorizontal,
          text: fa
            ? <>روی آیکون کنار نشانی سایت، سمت چپ نوار آدرس، بزنید.</>
            : <>Tap the icon to the left of the address in the address bar.</>,
        },
        {
          icon: BellRing,
          text: fa
            ? <><K2 fa="مجوزها" en="Permissions" /> ← <K2 fa="اعلان‌ها" en="Notifications" /> را روشن کنید.</>
            : <>Open <K>Permissions</K> and turn on <K>Notifications</K>.</>,
          hint: fa
            ? <>یا: منوی <K>⋮</K> ← <K2 fa="تنظیمات" en="Settings" /> ← <K2 fa="تنظیمات سایت" en="Site settings" /> ← <K2 fa="اعلان‌ها" en="Notifications" /></>
            : <>Or: menu <K>⋮</K> → <K>Settings</K> → <K>Site settings</K> → <K>Notifications</K></>,
        },
        { icon: RefreshCw, text: fa ? <>صفحه را دوباره باز کنید و {recheck} را بزنید.</> : <>Reload the page and tap {recheck}.</> },
      ],
    }
  }

  if (device.browser === 'safari') {
    return {
      ...base,
      steps: [
        {
          icon: Settings,
          text: fa
            ? <>از نوار منوی بالا، <K>Safari</K> ← <K>Settings…</K> ← <K>Websites</K> را باز کنید.</>
            : <>From the menu bar open <K>Safari</K> → <K>Settings…</K> → <K>Websites</K>.</>,
        },
        {
          icon: BellRing,
          text: fa
            ? <>در بخش <K>Notifications</K>، کنار <bdi dir="ltr">{host}</bdi> گزینهٔ <K>Allow</K> را انتخاب کنید.</>
            : <>Under <K>Notifications</K>, set <bdi dir="ltr">{host}</bdi> to <K>Allow</K>.</>,
        },
        { icon: RefreshCw, text: fa ? <>به ویجنت برگردید و {recheck} را بزنید.</> : <>Come back to Vigent and click {recheck}.</> },
      ],
    }
  }

  if (device.browser === 'firefox') {
    return {
      ...base,
      steps: [
        { icon: Lock, text: fa ? <>روی آیکون قفل کنار نشانی سایت کلیک کنید.</> : <>Click the lock icon next to the address.</> },
        {
          icon: BellRing,
          text: fa
            ? <>کنار <K>Send Notifications</K> روی <K>×</K> بزنید تا مسدودی برداشته شود.</>
            : <>Next to <K>Send Notifications</K>, click <K>×</K> to clear the block.</>,
        },
        { icon: RefreshCw, text: fa ? <>صفحه را دوباره بارگذاری کنید و {recheck} را بزنید.</> : <>Reload the page and click {recheck}.</> },
      ],
    }
  }

  const edge = device.browser === 'edge'
  return {
    ...base,
    steps: [
      standalone
        ? {
            icon: MoreVertical,
            text: fa
              ? <>در پنجرهٔ ویجنت، منوی {edge ? <K>⋯</K> : <K>⋮</K>} بالای پنجره ← <K>App info</K> را باز کنید.</>
              : <>In Vigent’s window, open the {edge ? <K>⋯</K> : <K>⋮</K>} menu → <K>App info</K>.</>,
          }
        : {
            icon: SlidersHorizontal,
            text: fa
              ? <>روی آیکون سمت چپ نشانی سایت در نوار آدرس کلیک کنید.</>
              : <>Click the icon to the left of the address in the address bar.</>,
            hint: fa
              ? <>نام این آیکون در مرورگر: <K>View site information</K></>
              : <>Its tooltip reads <K>View site information</K>.</>,
          },
      {
        icon: BellRing,
        text: fa
          ? <>کنار <K>Notifications</K> گزینهٔ <K>Allow</K> را انتخاب کنید{edge ? <> (در Edge داخل <K>Permissions for this site</K>)</> : null}.</>
          : <>Set <K>Notifications</K> to <K>Allow</K>{edge ? <> (in Edge, under <K>Permissions for this site</K>)</> : null}.</>,
      },
      { icon: RefreshCw, text: fa ? <>صفحه را دوباره بارگذاری کنید و {recheck} را بزنید.</> : <>Reload the page and click {recheck}.</> },
    ],
  }
}

function StepList({ steps, fa }: { steps: Step[]; fa: boolean }) {
  return (
    <ol className="relative space-y-0">
      {steps.map((step, index) => {
        const Icon = step.icon
        const last = index === steps.length - 1
        return (
          <li key={index} className="relative flex gap-3 pb-4 last:pb-0">
            {!last && <span aria-hidden="true" className="absolute start-[1.125rem] top-10 bottom-1 w-px bg-black/[0.08]" />}
            <span className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-black/[0.07] bg-white text-[var(--text-primary)] shadow-[0_1px_2px_rgba(17,17,17,0.06)]">
              <Icon className="h-[17px] w-[17px]" aria-hidden="true" />
              <span className="absolute -end-1.5 -top-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-black px-1 text-[10px] font-bold tabular-nums leading-none text-white">
                {(index + 1).toLocaleString(fa ? 'fa-IR' : 'en-US')}
              </span>
            </span>
            <div className="min-w-0 flex-1 pt-1.5">
              <p className="text-[14px] leading-7 text-[var(--text-secondary)]">{step.text}</p>
              {step.hint && <p className="mt-1 text-[12.5px] leading-6 text-[var(--text-muted)]">{step.hint}</p>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Two milestones: on the Home Screen / installed, and notifications on. */
function Progress({ status, fa, installed = false }: { status: GuideStatus; fa: boolean; installed?: boolean }) {
  const installRelevant = status.device.os !== 'desktop' || status.device.browser === 'chrome' || status.device.browser === 'edge'
  const items = [
    ...(installRelevant
      ? [{ label: status.device.os === 'ios' ? (fa ? 'روی صفحهٔ اصلی' : 'On Home Screen') : (fa ? 'نصب برنامه' : 'App installed'), done: status.standalone || installed }]
      : []),
    { label: fa ? 'اعلان روشن' : 'Notifications on', done: status.subscribed },
  ]
  const Icon = status.device.os === 'desktop' ? Monitor : Smartphone
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-[var(--bg-surface)] px-3 py-2.5">
      <span className="inline-flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold text-[var(--text-secondary)]">
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{fa ? 'این دستگاه: ' : 'This device: '}<bdi>{deviceLabel(status.device, fa)}</bdi></span>
      </span>
      <span className="ms-auto flex flex-wrap items-center gap-1.5">
        {items.map((item) => (
          <span key={item.label} className={cn('ui-chip', item.done ? 'ui-chip-ok' : 'ui-chip-neutral')}>
            {item.done ? <Check className="h-3 w-3" aria-hidden="true" /> : <span className="ui-chip-dot opacity-40" />}
            {item.label}
          </span>
        ))}
      </span>
    </div>
  )
}

const primaryButton = 'spatial-press inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-black px-5 text-[14px] font-bold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] focus-visible:ring-offset-2 disabled:opacity-60'
const secondaryButton = 'spatial-press inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-5 text-[13px] font-bold text-[var(--text-secondary)] hover:bg-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-60'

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
  const [status, setStatus] = useState<GuideStatus | null>(null)
  const [installReady, setInstallReady] = useState(false)
  // The owner accepted the browser's install dialog in this tab (which is
  // still the browser tab, not the installed window).
  const [installed, setInstalled] = useState(false)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome>(null)
  const [copied, setCopied] = useState(false)
  const [host, setHost] = useState('vigent.ir')

  const refresh = useCallback(async () => {
    setStatus(await readDeviceStatus())
    setInstallReady(installPromptAvailable())
  }, [])

  useEffect(() => {
    if (!open) return
    setOutcome(null)
    setCopied(false)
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

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/overview`)
      setCopied(true)
    } catch {
      setCopied(false)
    }
  }

  const copy = status ? guideCopy(status, fa, installReady, host, installed) : null
  const kind = status?.kind

  let actions: ReactNode = null
  if (status && kind) {
    if (kind === 'enable') {
      actions = (
        <button type="button" className={primaryButton} disabled={busy} onClick={() => void enable()}>
          <BellRing className="h-4 w-4" aria-hidden="true" />
          {fa ? 'روشن کردن اعلان‌ها' : 'Turn on notifications'}
        </button>
      )
    } else if (kind === 'android-install' || kind === 'desktop-install') {
      actions = (
        <div className="space-y-1.5">
          {installReady && (
            <button type="button" className={primaryButton} disabled={busy} onClick={() => void install()}>
              <Download className="h-4 w-4" aria-hidden="true" />
              {fa ? 'نصب برنامه' : 'Install app'}
            </button>
          )}
          <button type="button" className={installReady ? secondaryButton : primaryButton} disabled={busy} onClick={() => void enable()}>
            <BellRing className="h-4 w-4" aria-hidden="true" />
            {installReady
              ? (fa ? 'فعلاً فقط اعلان‌ها را روشن کن' : 'Just turn on notifications for now')
              : (fa ? 'روشن کردن اعلان‌ها' : 'Turn on notifications')}
          </button>
        </div>
      )
    } else if (kind === 'open-in-safari' || kind === 'open-in-browser') {
      actions = (
        <button type="button" className={primaryButton} onClick={() => void copyLink()}>
          {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied ? (fa ? 'نشانی کپی شد' : 'Link copied') : (fa ? 'کپی نشانی پنل' : 'Copy panel link')}
        </button>
      )
    } else if (kind === 'blocked') {
      actions = (
        <button type="button" className={primaryButton} disabled={busy} onClick={() => void enable()}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" />
          {fa ? 'بررسی دوباره' : 'Check again'}
        </button>
      )
    } else if (kind === 'done') {
      actions = (
        <button type="button" className={primaryButton} disabled={busy} onClick={() => void test()}>
          <BellRing className="h-4 w-4" aria-hidden="true" />
          {fa ? 'ارسال اعلان آزمایشی' : 'Send a test notification'}
        </button>
      )
    } else {
      actions = (
        <button type="button" className={primaryButton} onClick={onClose}>
          {fa ? 'متوجه شدم' : 'Got it'}
        </button>
      )
    }
  }

  const outcomeText: Record<Exclude<Outcome, null>, { ok: boolean; text: string }> = {
    tested: {
      ok: true,
      text: fa ? 'اعلان‌ها روشن شد. یک اعلان آزمایشی فرستادیم؛ تا چند ثانیهٔ دیگر روی همین دستگاه می‌رسد.' : 'Notifications are on. We sent a test; it should arrive on this device in a few seconds.',
    },
    subscribed: { ok: true, text: fa ? 'اعلان‌ها روی این دستگاه روشن شد.' : 'Notifications are on for this device.' },
    granted: {
      ok: true,
      text: fa ? 'اجازهٔ اعلان داده شد؛ تا وقتی پنل باز است اعلان‌ها را نشان می‌دهیم.' : 'Allowed: you’ll be alerted while the panel is open.',
    },
    dismissed: {
      ok: false,
      text: fa ? 'پنجرهٔ اجازه بسته شد. دوباره امتحان کنید و این بار «Allow» را بزنید.' : 'The permission prompt was closed. Try again and choose “Allow”.',
    },
    blocked: {
      ok: false,
      text: fa ? 'هنوز مسدود است. قدم‌های زیر را انجام دهید و دوباره بررسی کنید.' : 'Still blocked. Follow the steps below, then check again.',
    },
    'test-failed': {
      ok: false,
      text: fa ? 'اعلان آزمایشی فرستاده نشد. چند دقیقهٔ دیگر دوباره امتحان کنید.' : 'The test notification couldn’t be sent. Try again in a few minutes.',
    },
  }

  return (
    <MobileBottomSheet
      open={open}
      mobileOnly={false}
      size="large"
      largeTitle
      title={copy?.title ?? (fa ? 'نصب ویجنت و روشن کردن اعلان‌ها' : 'Install Vigent and turn on notifications')}
      closeLabel={fa ? 'بستن' : 'Close'}
      triggerRef={triggerRef}
      onClose={onClose}
      footer={status ? <div className="w-full">{actions}</div> : undefined}
    >
      {status && copy ? (
        <div data-guide-kind={status.kind}>
          <p className="-mt-1 mb-4 text-[13.5px] leading-7 text-[var(--text-secondary)]">{copy.description}</p>
          {status.kind !== 'unsupported' && <Progress status={status} fa={fa} installed={installed} />}
          {outcome && (
            <p
              role="status"
              className={cn(
                'mb-4 flex items-start gap-2 rounded-2xl px-3 py-2.5 text-[13px] leading-6',
                outcomeText[outcome].ok ? 'bg-[var(--ok-soft)] text-[var(--ok-ink)]' : 'bg-[var(--warn-soft)] text-[var(--warn-ink)]',
              )}
            >
              {outcomeText[outcome].ok ? <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" /> : <BellRing className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />}
              {outcomeText[outcome].text}
            </p>
          )}
          {copy.steps.length > 0 && <StepList steps={copy.steps} fa={fa} />}
          {status.kind === 'done' && !outcome && (
            <div className="flex items-start gap-3 rounded-2xl border border-[var(--border-subtle)] p-4">
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--ok-soft)] text-[var(--ok-ink)]">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              </span>
              <p className="pt-1 text-[13.5px] leading-7 text-[var(--text-secondary)]">
                {fa
                  ? 'برای اطمینان می‌توانید یک اعلان آزمایشی بفرستید. اعلان‌ها را هر وقت خواستید از تنظیمات ویجنت، بخش «اعلان‌ها»، خاموش کنید.'
                  : 'Send a test to make sure. You can turn notifications off any time in Settings → Notifications.'}
              </p>
            </div>
          )}
          {copy.note && <p className="mt-4 border-t border-[var(--border-subtle)] pt-3 text-[12.5px] leading-6 text-[var(--text-muted)]">{copy.note}</p>}
        </div>
      ) : (
        // What comes next depends on this device (install steps, a done
        // state or "not supported"), so a spinner, not a guessed list.
        <LoadingBlock minHeight={168} label={fa ? 'در حال بررسی این دستگاه…' : 'Checking this device…'} />
      )}
    </MobileBottomSheet>
  )
}
