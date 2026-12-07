'use client'

import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'
import styles from './install-guide-preview.module.css'

/**
 * The picture above each install-guide step: this device's browser or OS
 * screen, drawn in CSS, with a ring on the one control the step names. The
 * phone and the window stay mounted between steps and the "camera" glides to
 * the part that matters (the toolbar, a menu, a dialog), so moving through
 * the steps reads as one continuous demonstration.
 *
 * Everything inside is the OS's own UI, so it is English and left-to-right,
 * and it keeps the device's light look in the panel's dark theme too.
 */

export type GlyphName =
  | 'pageMenu' | 'share' | 'dotsV' | 'dotsH' | 'menu' | 'install' | 'siteInfo' | 'lock'
  | 'plusSquare' | 'bookmark' | 'search' | 'eye' | 'star' | 'globe' | 'copy' | 'gear' | 'bell'
  | 'chevL' | 'chevR' | 'close' | 'tabs' | 'home' | 'reload' | 'book' | 'plus' | 'info' | 'pin' | 'trash'

const GLYPHS: Record<GlyphName, ReactNode> = {
  pageMenu: <><path d="M4 6.5h16" /><path d="M4 12h16" /><path d="M4 17.5h10" /></>,
  share: <><path d="M12 3v12" /><path d="m8 7 4-4 4 4" /><path d="M6 11H5.5A1.5 1.5 0 0 0 4 12.5v7A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H18" /></>,
  dotsV: <><circle cx="12" cy="5" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="19" r="1.5" fill="currentColor" stroke="none" /></>,
  dotsH: <><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none" /><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none" /></>,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  install: <><rect x="2.5" y="3.5" width="19" height="13" rx="2" /><path d="M8 20.5h8M12 16.5v4M12 6.5v6M9.5 10l2.5 2.5 2.5-2.5" /></>,
  siteInfo: <><path d="M4 7.5h9M17.5 7.5H20M4 16.5h3.5M11.5 16.5H20" /><circle cx="15.2" cy="7.5" r="2.2" /><circle cx="9.5" cy="16.5" r="2.2" /></>,
  lock: <><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7.5a4 4 0 0 1 8 0V11" /></>,
  plusSquare: <><rect x="3.5" y="3.5" width="17" height="17" rx="4" /><path d="M12 8.5v7M8.5 12h7" /></>,
  bookmark: <path d="M6.5 3.5h11v17l-5.5-3.8-5.5 3.8z" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  star: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.8z" />,
  globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  copy: <><rect x="8.5" y="8.5" width="12" height="12" rx="2" /><path d="M15.5 8.5V5a1.5 1.5 0 0 0-1.5-1.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8" /></>,
  bell: <><path d="M6.5 9a5.5 5.5 0 0 1 11 0c0 6 2.5 8 2.5 8H4s2.5-2 2.5-8" /><path d="M10.3 20.5a1.9 1.9 0 0 0 3.4 0" /></>,
  chevL: <path d="m14.5 18-6-6 6-6" />,
  chevR: <path d="m9.5 18 6-6-6-6" />,
  close: <path d="M17.5 6.5l-11 11M6.5 6.5l11 11" />,
  tabs: <><rect x="7.5" y="7.5" width="12.5" height="12.5" rx="2.5" /><path d="M4 16V6.5A2.5 2.5 0 0 1 6.5 4H16" /></>,
  home: <path d="M3.5 10.5 12 3.5l8.5 7v9a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />,
  reload: <><path d="M20.5 12a8.5 8.5 0 1 1-2.8-6.3L20.5 8" /><path d="M20.5 3.5V8H16" /></>,
  book: <><path d="M12 6.5C10 5 7 4.5 3.5 5v13.5c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z" /><path d="M12 6.5V20" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  info: <><circle cx="12" cy="12" r="9" /><path d="M12 16.5v-5M12 8h.01" /></>,
  pin: <><path d="M12 16.5V21" /><path d="M8.5 3.5h7l-1 6 3 3h-11l3-3z" /></>,
  trash: <><path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13" /></>,
}

/** An OS/browser glyph, for the picture and for the step text. */
export function Glyph({ name, className }: { name: GlyphName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {GLYPHS[name]}
    </svg>
  )
}

export type PreviewOs = 'ios' | 'android' | 'windows' | 'mac' | 'linux'
export type BrowserUi =
  | 'ios-safari' // Safari 26: floating bar, Share behind the page menu
  | 'ios-safari-classic' // Safari 15–18: Share in the bottom toolbar
  | 'ios-safari-top' // iPad: Share in the top toolbar
  | 'ios-chrome'
  | 'ios-inapp'
  | 'android-chrome'
  | 'android-samsung'
  | 'android-edge'
  | 'android-firefox'
  | 'android-inapp'
  | 'desktop-chrome'
  | 'desktop-edge'
  | 'desktop-firefox'
  | 'mac-safari'

export interface PreviewDevice {
  os: PreviewOs
  ui: BrowserUi
}

export type Target = 'page-menu' | 'share' | 'menu' | 'install' | 'site-info' | 'address'

export interface MenuItem {
  label: string
  glyph?: GlyphName
}

export interface SettingsRow {
  label: string
  /** A value on the trailing side («Off», «Ask»). */
  value?: string
  /** A switch, drawn on or off. */
  toggle?: boolean
  /** Draw the Vigent icon before the label. */
  app?: boolean
}

export type Scene =
  | { type: 'browser'; target?: Target }
  | {
      type: 'menu'
      items: MenuItem[]
      target: number
      /** sheet: from the bottom · popup: above the iOS 26 bar · dropdown: under the top-end button · tab: a tab's context menu · menubar: the Mac menu bar · icon: a long-press menu on the Home Screen icon */
      placement: 'sheet' | 'popup' | 'dropdown' | 'tab' | 'menubar' | 'icon'
      title?: string
      /** Over the installed app instead of the browser. */
      app?: boolean
    }
  | {
      type: 'dialog'
      title: string
      body?: string
      /** Over the installed app instead of the browser. */
      app?: boolean
      /** Show the Vigent icon and address, as install dialogs do. */
      appRow?: boolean
      toggle?: string
      buttons: string[]
      target: number
      stacked?: boolean
      placement?: 'center' | 'popover' | 'popover-start'
    }
  | { type: 'settings'; title: string; rows: SettingsRow[]; target: number; placement: 'screen' | 'sheet' | 'popover'; app?: boolean }
  | { type: 'home' }
  | { type: 'notification'; text: string }

type Focus = 'top' | 'center' | 'bottom'
type Origin = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | 'bottom' | 'center'

const BOTTOM_BAR_UIS: BrowserUi[] = ['ios-safari', 'ios-safari-classic']
const BOTTOM_MENU_UIS: BrowserUi[] = ['android-samsung', 'android-edge']

function phoneFocus(scene: Scene, ui: BrowserUi): Focus {
  switch (scene.type) {
    case 'browser':
      if (!scene.target) return 'center'
      if (BOTTOM_BAR_UIS.includes(ui) && scene.target !== 'address') return 'bottom'
      if (ui === 'ios-safari' && scene.target === 'address') return 'bottom'
      if (BOTTOM_MENU_UIS.includes(ui) && scene.target === 'menu') return 'bottom'
      return 'top'
    case 'menu':
      if (scene.placement === 'sheet' || scene.placement === 'popup') return 'bottom'
      if (scene.placement === 'icon') return 'center'
      return 'top'
    case 'settings':
      return scene.placement === 'sheet' ? 'bottom' : 'top'
    case 'notification':
      return 'top'
    default:
      return 'center'
  }
}

function desktopOrigin(scene: Scene, os: PreviewOs): { origin: Origin; zoom: number } {
  switch (scene.type) {
    case 'browser':
      if (scene.target === 'site-info' || scene.target === 'address') return { origin: 'top-left', zoom: 1.45 }
      if (scene.target) return { origin: 'top-right', zoom: 1.45 }
      return { origin: 'center', zoom: 1 }
    case 'menu':
      return scene.placement === 'tab' || scene.placement === 'menubar' ? { origin: 'top-left', zoom: 1.35 } : { origin: 'top-right', zoom: 1.35 }
    case 'dialog':
      if (scene.placement === 'popover') return { origin: 'top-right', zoom: 1.35 }
      if (scene.placement === 'popover-start') return { origin: 'top-left', zoom: 1.35 }
      return { origin: 'center', zoom: 1.2 }
    case 'settings':
      return { origin: 'top-left', zoom: 1.35 }
    case 'home':
      return os === 'linux' ? { origin: 'bottom-left', zoom: 1.3 } : { origin: 'bottom', zoom: 1.3 }
    case 'notification':
      return os === 'windows' ? { origin: 'bottom-right', zoom: 1.4 } : { origin: 'top-right', zoom: 1.4 }
  }
}

/* ---------- shared pieces ---------- */

const ring = (on: boolean | undefined) => (on ? styles.target : undefined)

function Btn({ glyph, on, className }: { glyph: GlyphName; on?: boolean; className?: string }) {
  return (
    <span className={cn(styles.btn, className, ring(on))}>
      <Glyph name={glyph} />
    </span>
  )
}

function Logo({ className }: { className?: string }) {
  return <span className={cn(styles.logo, className)}>V</span>
}

/** The panel itself, as a quiet sketch behind the browser chrome. */
function PanelSketch({ wide }: { wide?: boolean }) {
  if (wide) {
    return (
      <div className={cn(styles.page, styles.pageWide)}>
        <div className={styles.side}>
          <div className={styles.pageHead}><Logo /><i className={styles.line} style={{ width: '58%' }} /></div>
          <i className={styles.line} />
          <i className={styles.line} style={{ width: '78%' }} />
          <i className={styles.line} style={{ width: '66%' }} />
        </div>
        <div className={styles.cols}>
          <div className={styles.card}><i className={styles.line} style={{ width: '38%' }} /><i className={styles.line} /><i className={styles.line} style={{ width: '70%' }} /></div>
          <div className={styles.card}><i className={styles.line} style={{ width: '52%' }} /><i className={styles.line} /></div>
          <div className={styles.card}><i className={styles.line} style={{ width: '30%' }} /><i className={styles.line} style={{ width: '88%' }} /></div>
        </div>
      </div>
    )
  }
  return (
    <div className={styles.page}>
      <div className={styles.pageHead}><Logo /><i className={styles.line} style={{ width: '42%' }} /></div>
      <div className={styles.card}><i className={styles.line} style={{ width: '48%' }} /><i className={styles.line} /><i className={styles.line} style={{ width: '74%' }} /></div>
      <div className={styles.card}><i className={styles.line} style={{ width: '34%' }} /><i className={styles.line} /></div>
      <div className={styles.card}><i className={styles.line} style={{ width: '58%' }} /><i className={styles.line} style={{ width: '84%' }} /></div>
      <div className={styles.card}><i className={styles.line} style={{ width: '44%' }} /></div>
    </div>
  )
}

function Url({ on, children, className }: { on?: boolean; children?: ReactNode; className?: string }) {
  return (
    <span className={cn(styles.url, className, ring(on))}>
      {children ?? <><Glyph name="lock" className={styles.urlLock} />vigent.ir</>}
    </span>
  )
}

/* ---------- phone ---------- */

function PhoneBrowser({ ui, target }: { ui: BrowserUi; target?: Target }) {
  const t = (name: Target) => target === name
  switch (ui) {
    case 'ios-safari':
      return (
        <>
          <PanelSketch />
          <div className={styles.floatBar}>
            <span className={cn(styles.glass, styles.circle)}><Glyph name="chevL" /></span>
            <span className={cn(styles.glass, styles.pill, ring(t('address')))}>
              <span className={cn(styles.pillBtn, ring(t('page-menu')))}><Glyph name="pageMenu" /></span>
              <span className={styles.pillText}>vigent.ir</span>
            </span>
            <span className={cn(styles.glass, styles.circle)}><Glyph name="dotsH" /></span>
          </div>
        </>
      )
    case 'ios-safari-classic':
      return (
        <>
          <PanelSketch />
          <div className={styles.iosBottom}>
            <Url on={t('address')} className={styles.urlTall}>vigent.ir</Url>
            <div className={styles.toolbar}>
              <Btn glyph="chevL" className={styles.blue} />
              <Btn glyph="chevR" className={styles.muted} />
              <Btn glyph="share" on={t('share')} className={styles.blue} />
              <Btn glyph="book" className={styles.blue} />
              <Btn glyph="tabs" className={styles.blue} />
            </div>
          </div>
        </>
      )
    case 'ios-safari-top':
      return (
        <>
          <div className={styles.topBar}>
            <Btn glyph="chevL" className={styles.blue} />
            <Url on={t('address')} />
            <Btn glyph="share" on={t('share')} className={styles.blue} />
            <Btn glyph="plus" className={styles.blue} />
          </div>
          <PanelSketch />
        </>
      )
    case 'ios-chrome':
      return (
        <>
          <div className={styles.topBar}>
            <span className={cn(styles.url, styles.urlStart, ring(t('address')))}>
              vigent.ir
              <span className={cn(styles.btn, styles.urlEnd, ring(t('share')))}><Glyph name="share" /></span>
            </span>
          </div>
          <PanelSketch />
          <div className={styles.toolbar}>
            <Btn glyph="chevL" /><Btn glyph="chevR" /><Btn glyph="plus" /><Btn glyph="tabs" /><Btn glyph="dotsH" />
          </div>
        </>
      )
    case 'ios-inapp':
    case 'android-inapp':
      return (
        <>
          <div className={cn(styles.topBar, styles.plain)}>
            <Btn glyph="close" />
            <span className={styles.inAppTitle}>vigent.ir</span>
            <Btn glyph={ui === 'ios-inapp' ? 'dotsH' : 'dotsV'} on={t('menu')} />
          </div>
          <PanelSketch />
        </>
      )
    case 'android-chrome':
      return (
        <>
          <div className={cn(styles.topBar, styles.plain)}>
            <Btn glyph="home" />
            <Url on={t('address')}>
              <span className={cn(styles.siteBtn, ring(t('site-info')))}><Glyph name="siteInfo" /></span>vigent.ir
            </Url>
            <Btn glyph="tabs" />
            <Btn glyph="dotsV" on={t('menu')} />
          </div>
          <PanelSketch />
        </>
      )
    case 'android-firefox':
      return (
        <>
          <div className={cn(styles.topBar, styles.plain)}>
            <Url on={t('address')}>
              <span className={cn(styles.siteBtn, ring(t('site-info')))}><Glyph name="lock" /></span>vigent.ir
            </Url>
            <Btn glyph="tabs" />
            <Btn glyph="dotsV" on={t('menu')} />
          </div>
          <PanelSketch />
        </>
      )
    case 'android-samsung':
      return (
        <>
          <div className={cn(styles.topBar, styles.plain)}>
            <Url on={t('address')}>
              <span className={cn(styles.siteBtn, ring(t('site-info')))}><Glyph name="lock" /></span>vigent.ir
            </Url>
          </div>
          <PanelSketch />
          <div className={cn(styles.toolbar, styles.plain)}>
            <Btn glyph="chevL" /><Btn glyph="chevR" /><Btn glyph="home" /><Btn glyph="star" /><Btn glyph="tabs" /><Btn glyph="menu" on={t('menu')} />
          </div>
        </>
      )
    case 'android-edge':
      return (
        <>
          <div className={cn(styles.topBar, styles.plain)}>
            <Url on={t('address')}>
              <span className={cn(styles.siteBtn, ring(t('site-info')))}><Glyph name="lock" /></span>vigent.ir
            </Url>
          </div>
          <PanelSketch />
          <div className={cn(styles.toolbar, styles.plain)}>
            <Btn glyph="chevL" /><Btn glyph="chevR" /><Btn glyph="dotsH" on={t('menu')} /><Btn glyph="tabs" /><Btn glyph="plus" />
          </div>
        </>
      )
    default:
      return <PanelSketch />
  }
}

function PhoneHome({ withMenu }: { withMenu?: ReactNode }) {
  const tiles = Array.from({ length: 15 }, (_, index) => index)
  return (
    <div className={styles.home}>
      <div className={styles.grid}>
        {tiles.map((index) =>
          index === 9 ? (
            <span key={index} className={cn(styles.tile, styles.tileVigent)}>
              <i className={ring(!withMenu)}>V</i>
              Vigent
            </span>
          ) : (
            <span key={index} className={styles.tile}><i /></span>
          ),
        )}
      </div>
      <div className={styles.dock}><i /><i /><i /><i /></div>
      {withMenu}
    </div>
  )
}

/* ---------- desktop ---------- */

function TitleControls({ os }: { os: PreviewOs }) {
  if (os === 'mac') return <span className={styles.lights}><i /><i /><i /></span>
  return null
}

function WindowControls({ os }: { os: PreviewOs }) {
  if (os === 'mac') return null
  return <span className={styles.winCtl}><i>—</i><i>▢</i><i>✕</i></span>
}

function DesktopBrowser({ os, ui, target }: { os: PreviewOs; ui: BrowserUi; target?: Target }) {
  const t = (name: Target) => target === name
  if (ui === 'mac-safari') {
    return (
      <>
        <div className={styles.safariBar}>
          <TitleControls os={os} />
          <Btn glyph="chevL" className={styles.muted} />
          <span className={cn(styles.url, styles.safariUrl, ring(t('address')))}><Glyph name="lock" className={styles.urlLock} />vigent.ir</span>
          <Btn glyph="share" on={t('share')} />
          <Btn glyph="plus" />
          <Btn glyph="tabs" />
        </div>
        <PanelSketch wide />
      </>
    )
  }
  const menuGlyph: GlyphName = ui === 'desktop-edge' ? 'dotsH' : ui === 'desktop-firefox' ? 'menu' : 'dotsV'
  return (
    <>
      <div className={styles.tabStrip}>
        <TitleControls os={os} />
        <span className={styles.tab}><Logo className={styles.tabLogo} />Vigent</span>
        <WindowControls os={os} />
      </div>
      <div className={styles.navBar}>
        <Btn glyph="chevL" className={styles.muted} />
        <Btn glyph="reload" className={styles.muted} />
        <span className={cn(styles.url, styles.deskUrl, ring(t('address')))}>
          <span className={cn(styles.siteBtn, ring(t('site-info')))}><Glyph name={ui === 'desktop-firefox' ? 'lock' : 'siteInfo'} /></span>
          vigent.ir
          {ui !== 'desktop-firefox' && <span className={cn(styles.siteBtn, styles.urlEnd, ring(t('install')))}><Glyph name="install" /></span>}
        </span>
        <Btn glyph={menuGlyph} on={t('menu')} />
      </div>
      <PanelSketch wide />
    </>
  )
}

function AppWindowBar({ os }: { os: PreviewOs }) {
  return (
    <div className={styles.appBar}>
      <TitleControls os={os} />
      <Logo className={styles.tabLogo} />
      <span>Vigent</span>
      <WindowControls os={os} />
    </div>
  )
}

function Taskbar({ os, highlight }: { os: PreviewOs; highlight?: boolean }) {
  if (os === 'mac') {
    return (
      <div className={styles.macDock}>
        <i /><i /><i /><i className={cn(styles.dockVigent, ring(highlight))}>V</i><i />
      </div>
    )
  }
  return (
    <div className={cn(styles.taskbar, os === 'linux' && styles.taskbarStart)}>
      {os === 'windows' && <i className={styles.startBtn} />}
      <i /><i />
      <i className={cn(styles.dockVigent, ring(highlight))}>V</i>
    </div>
  )
}

/* ---------- overlays ---------- */

function MenuOverlay({ scene }: { scene: Extract<Scene, { type: 'menu' }> }) {
  return (
    <>
      <div className={cn(styles.scrim, scene.placement === 'sheet' && styles.scrimDark)} />
      <div className={cn(styles.menu, styles[`menu_${scene.placement}`])}>
        {scene.placement === 'sheet' && <i className={styles.grabber} />}
        {scene.title && (
          <div className={styles.menuTitle}>
            <Logo className={styles.menuLogo} />
            <span>{scene.title}<small>vigent.ir</small></span>
          </div>
        )}
        {scene.items.map((item, index) => (
          <div key={item.label} className={cn(styles.menuItem, index === scene.target && styles.menuItemOn)}>
            {item.glyph ? <Glyph name={item.glyph} /> : <i className={styles.menuSpacer} />}
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function DialogOverlay({ scene }: { scene: Extract<Scene, { type: 'dialog' }> }) {
  const placement = scene.placement ?? 'center'
  return (
    <>
      <div className={cn(styles.scrim, placement === 'center' && styles.scrimDark)} />
      <div className={cn(styles.dialog, styles[`dialog_${placement}`])}>
        <div className={styles.dialogTitle}>{scene.title}</div>
        {scene.body && (
          <div className={styles.dialogBody}>
            {placement === 'popover-start' && <Glyph name="bell" />}
            {scene.body}
          </div>
        )}
        {scene.appRow && (
          <div className={styles.appRow}>
            <Logo className={styles.appRowLogo} />
            <span><b>Vigent</b><small>vigent.ir</small></span>
          </div>
        )}
        {scene.toggle && (
          <div className={styles.toggleRow}>
            <span>{scene.toggle}</span>
            <i className={cn(styles.switch, styles.switchOn)} />
          </div>
        )}
        <div className={cn(styles.dialogButtons, scene.stacked && styles.stacked)}>
          {scene.buttons.map((label, index) => (
            <span key={label} className={cn(styles.dialogButton, index === scene.target && styles.dialogButtonOn)}>{label}</span>
          ))}
        </div>
      </div>
    </>
  )
}

function SettingsOverlay({ scene }: { scene: Extract<Scene, { type: 'settings' }> }) {
  const rows = scene.rows.map((row, index) => (
    <div key={row.label} className={cn(styles.setRow, index === scene.target && styles.setRowOn)}>
      {row.app && <Logo className={styles.setLogo} />}
      <span className={styles.setLabel}>{row.label}</span>
      {row.value && <span className={styles.setValue}>{row.value}</span>}
      {row.toggle !== undefined ? <i className={cn(styles.switch, row.toggle && styles.switchOn)} /> : !row.value && <Glyph name="chevR" className={styles.setChev} />}
    </div>
  ))
  if (scene.placement === 'screen') {
    return (
      <div className={styles.settingsScreen}>
        <div className={styles.setHeader}>{scene.title}</div>
        <div className={styles.setGroup}>{rows}</div>
      </div>
    )
  }
  return (
    <>
      <div className={cn(styles.scrim, scene.placement === 'sheet' && styles.scrimDark)} />
      <div className={cn(styles.setPanel, styles[`set_${scene.placement}`])}>
        {scene.placement === 'sheet' && <i className={styles.grabber} />}
        <div className={styles.setPanelTitle}>{scene.title}</div>
        {rows}
      </div>
    </>
  )
}

function Notification({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn(styles.toast, className)}>
      <Logo className={styles.toastLogo} />
      <div>
        <div className={styles.toastHead}><b>Vigent</b><span>now</span></div>
        <div className={styles.toastText} dir="auto">{text}</div>
      </div>
    </div>
  )
}

/* ---------- the stage ---------- */

function onInstalledApp(scene: Scene): boolean {
  if (scene.type === 'notification') return true
  return (scene.type === 'dialog' || scene.type === 'menu' || scene.type === 'settings') && Boolean(scene.app)
}

function phoneScreen(device: PreviewDevice, scene: Scene) {
  if (scene.type === 'home') return <PhoneHome />
  if (scene.type === 'menu' && scene.placement === 'icon') {
    return (
      <PhoneHome
        withMenu={
          <>
            <div className={styles.scrim} />
            <div className={cn(styles.menu, styles.menu_icon)}>
              {scene.items.map((item, index) => (
                <div key={item.label} className={cn(styles.menuItem, index === scene.target && styles.menuItemOn)}>
                  {item.glyph ? <Glyph name={item.glyph} /> : <i className={styles.menuSpacer} />}
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </>
        }
      />
    )
  }
  const onApp = onInstalledApp(scene)
  const target = scene.type === 'browser' ? scene.target : undefined
  return (
    <>
      {onApp ? <PanelSketch /> : <PhoneBrowser ui={device.ui} target={target} />}
      {scene.type === 'menu' && <MenuOverlay scene={scene} />}
      {scene.type === 'dialog' && <DialogOverlay scene={scene} />}
      {scene.type === 'settings' && <SettingsOverlay scene={scene} />}
      {scene.type === 'notification' && <Notification text={scene.text} className={styles.toastPhone} />}
    </>
  )
}

function desktopScreen(device: PreviewDevice, scene: Scene) {
  const { os } = device
  if (scene.type === 'home') {
    return (
      <>
        {os === 'mac' && <div className={styles.menuBar}><b>Vigent</b><span>File</span><span>Edit</span><span>Window</span></div>}
        <div className={styles.desktopArea}>
          <div className={styles.floatWindow}><AppWindowBar os={os} /><PanelSketch wide /></div>
        </div>
        <Taskbar os={os} highlight />
      </>
    )
  }
  const onApp = onInstalledApp(scene)
  const target = scene.type === 'browser' ? scene.target : undefined
  const menubar = scene.type === 'menu' && scene.placement === 'menubar'
  return (
    <>
      {os === 'mac' && (
        <div className={styles.menuBar}>
          <b className={menubar ? styles.menuBarOpen : undefined}>{onApp ? 'Vigent' : device.ui === 'mac-safari' ? 'Safari' : 'Chrome'}</b>
          <span>File</span><span>Edit</span><span>View</span>
        </div>
      )}
      <div className={styles.window}>
        {onApp ? <><AppWindowBar os={os} /><PanelSketch wide /></> : <DesktopBrowser os={os} ui={device.ui} target={target} />}
        {scene.type === 'menu' && <MenuOverlay scene={scene} />}
        {scene.type === 'dialog' && <DialogOverlay scene={scene} />}
        {scene.type === 'settings' && <SettingsOverlay scene={scene} />}
      </div>
      {os !== 'mac' && <Taskbar os={os} />}
      {scene.type === 'notification' && <Notification text={scene.text} className={os === 'windows' ? styles.toastCorner : styles.toastTop} />}
    </>
  )
}

export function DevicePreview({ device, scene, sceneKey, label }: { device: PreviewDevice; scene: Scene; sceneKey: string; label: string }) {
  const phone = device.os === 'ios' || device.os === 'android'
  if (phone) {
    const focus = phoneFocus(scene, device.ui)
    return (
      <div className={styles.stage} role="img" aria-label={label}>
        <div className={cn(styles.phone, device.os === 'android' && styles.android, styles[`focus_${focus}`])}>
          <div className={styles.screen}>
            <div className={styles.status}>
              <span>9:41</span>
              <i className={styles.island} />
              <span className={styles.battery}><i /></span>
            </div>
            <div className={styles.screenBody} key={sceneKey}>
              {phoneScreen(device, scene)}
            </div>
          </div>
        </div>
      </div>
    )
  }
  const { origin, zoom } = desktopOrigin(scene, device.os)
  return (
    <div className={cn(styles.stage, styles.stageDesk)} role="img" aria-label={label}>
      <div className={cn(styles.desk, styles[`origin_${origin.replace('-', '_')}`])} style={{ ['--zoom' as string]: zoom }}>
        <div className={styles.deskScreen} key={sceneKey}>
          {desktopScreen(device, scene)}
        </div>
      </div>
    </div>
  )
}
