/**
 * Instagram tester access, the parts the browser needs too (no server
 * imports). See lib/instagram/access.ts for the rules.
 */

export type InstagramAccessStatus = 'none' | 'pending' | 'approved' | 'needs_correction'
export type InstagramAccessReviewAction = 'approve' | 'request_correction'

export interface InstagramAccess {
  status: InstagramAccessStatus
  /** The page username that was sent (without «@»), if any. */
  username: string | null
}

export const INSTAGRAM_CORRECTION_COPY = {
  fa: {
    title: 'نام کاربری پیج را اصلاح کنید',
    description: 'پشتیبانی نتوانست پیج قبلی را ثبت کند. آیدی درست پیج را وارد کنید تا دوباره بررسی شود.',
  },
  en: {
    title: 'Correct your Instagram username',
    description: 'Support couldn’t add the previous page. Enter the correct username to send it for review again.',
  },
}

/** The refusal /api/instagram/oauth/start gives until the page is approved. */
export const INSTAGRAM_NOT_APPROVED = 'INSTAGRAM_NOT_APPROVED'

/** Same rule as INSTAGRAM_HANDLE_RE in lib/verticals/profile.ts. */
export const INSTAGRAM_USERNAME_RE = /^[A-Za-z0-9._]{1,30}$/

/** «@page» or an instagram.com link → «page». */
export function cleanInstagramHandle(value: string): string {
  return value.trim().replace(/^@+/, '').replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '')
}

/**
 * What the owner does once their page is added to the app's testers.
 * Instagram only shows tester invites on the desktop site.
 */
export const INSTAGRAM_TESTER_STEPS: { fa: string; en: string }[] = [
  {
    fa: 'با کامپیوتر وارد پیج اینستاگرامتان شوید (حتماً نسخهٔ دسکتاپ؛ این بخش در اپ موبایل نیست).',
    en: 'Log in to your Instagram page on a computer (the desktop site; the phone app does not have this section).',
  },
  {
    fa: 'به Settings بروید، بعد Website permissions و بعد Apps and websites.',
    en: 'Open Settings, then Website permissions, then Apps and websites.',
  },
  {
    fa: 'تب Tester invites را باز کنید و دعوت ویجنت را Accept کنید.',
    en: 'Open the Tester invites tab and accept Vigent’s invite.',
  },
  {
    fa: 'به ویجنت برگردید و «اتصال اینستاگرام» را بزنید.',
    en: 'Come back to Vigent and press “Connect Instagram”.',
  },
]
