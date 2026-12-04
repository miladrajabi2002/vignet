'use client'

import { useMemo, useState, type ReactNode } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { AnimatePresence } from 'framer-motion'
import {
  Bell, Bot, CalendarDays, ChartNoAxesCombined, ChevronLeft, LayoutDashboard, MessagesSquare,
  Search, SlidersHorizontal, Store, Users,
} from '@/components/ui/icons'
import { SideSheet } from '@/components/ui/side-sheet'
import { ChannelGlyph } from '@/components/crm/channel-badge'
import { normalizePersian } from '@/lib/search/persian'
import {
  activityLabel, channelName, dateLabel, dayLabel, makeReport, nf, periods, sections, stages, statuses,
  type AgentPreview, type ChannelFilter, type ContactPreview, type ConversationFilter, type ConversationPreview,
  type Period, type PreviewData, type PreviewSection,
} from './model'
import {
  ArrowAction, ChannelsPanel, MetricGrid, OutcomePanel, Panel, PeakPanel, reportMetrics, TrendPanel,
} from './report-view'
import './preview.css'

const navigation = {
  overview: { label: 'نمای کلی', icon: LayoutDashboard },
  analytics: { label: 'تحلیل‌ها', icon: ChartNoAxesCombined },
  conversations: { label: 'گفتگوها', icon: MessagesSquare },
  agents: { label: 'ایجنت‌ها', icon: Bot },
  contacts: { label: 'مشتریان', icon: Users },
} satisfies Record<PreviewSection, { label: string; icon: typeof LayoutDashboard }>

const href = (section: PreviewSection) => section === 'overview' ? '/design-preview' : `/design-preview/${section}`

type Overlay =
  | { kind: 'notifications' | 'filters' | 'trend' }
  | { kind: 'conversation'; row: ConversationPreview }
  | { kind: 'contact'; row: ContactPreview }
  | { kind: 'agent'; row: AgentPreview }

export function WorkspacePreview({ data, page, initialStatus }: {
  data: PreviewData
  page: PreviewSection
  initialStatus: ConversationFilter
}) {
  const [overlay, setOverlay] = useState<Overlay | null>(null)
  const [period, setPeriod] = useState<Period>('month')
  const [channel, setChannel] = useState<ChannelFilter>('all')
  const week = useMemo(() => makeReport(data, 'week'), [data])
  const [weeklyVolume, weeklyRate, weeklyHandoff] = reportMetrics(week)
  const report = useMemo(() => makeReport(data, period, channel), [channel, data, period])
  const channels = [...new Set(data.days.map((row) => row.channel))]
  const unread = data.notices.filter((notice) => !notice.read).length
  const close = () => setOverlay(null)
  const openConversation = (row: ConversationPreview) => setOverlay({ kind: 'conversation', row })

  function navItem(section: PreviewSection, mobile = false) {
    const { label, icon: Icon } = navigation[section]
    return (
      <Link key={section} className="vp-nav-link" href={href(section)} aria-current={page === section ? 'page' : undefined}>
        <Icon size={19} aria-hidden="true" /><span>{label}</span>
        {section === 'conversations' && !mobile && data.conversations.some((row) => row.status === 'HANDED_OFF') && <i aria-hidden="true" />}
      </Link>
    )
  }

  return (
    <div className="vg-preview" dir="rtl" lang="fa" data-design-preview>
      <a className="vp-skip" href="#preview-main">رفتن به محتوای صفحه</a>
      <aside className="vp-rail">
        <Link href={href('overview')} className="vp-brand" aria-label="ویجنت، نمای کلی"><Image src="/logo.svg" alt="ویجنت" width={104} height={26} unoptimized /></Link>
        <div className="vp-workspace"><span className="vp-workspace-icon"><Store size={17} aria-hidden="true" /></span><span><b>{data.workspace}</b><small>فضای کاری</small></span></div>
        <nav aria-label="منوی فضای کاری" className="vp-desktop-nav">
          <div className="vp-nav-group"><p>گزارش‌ها</p>{sections.slice(0, 2).map((section) => navItem(section))}</div>
          <div className="vp-nav-group"><p>مدیریت</p>{sections.slice(2).map((section) => navItem(section))}</div>
        </nav>
        <div className="vp-rail-footer"><span className="vp-avatar">{data.account.charAt(0)}</span><span><b>{data.account}</b><small>{data.demo ? 'حساب نمونه' : data.workspace}</small></span></div>
      </aside>

      <div className="vp-canvas">
        <header className="vp-header">
          <div className="vp-header-inner">
            <div className="vp-header-context">
              <Link href={href('overview')} className="vp-phone-brand" aria-label="ویجنت، نمای کلی"><Image src="/favicon-32x32.png" alt="" width={27} height={27} /></Link>
              <nav aria-label="مسیر صفحه" className="vp-crumb"><Link href={href('overview')}>فضای کاری</Link><ChevronLeft size={14} aria-hidden="true" /><span aria-current="page">{navigation[page].label}</span></nav>
            </div>
            <div className="vp-header-actions">
              <span className="vp-preview-label">{data.demo ? 'دادهٔ نمونه' : 'پیش‌نمایش طرح'}</span>
              <button type="button" className="vp-bell" aria-label={unread ? `اعلان‌ها، ${nf(unread)} خوانده‌نشده` : 'اعلان‌ها'} onClick={() => setOverlay({ kind: 'notifications' })}>
                <Bell size={19} aria-hidden="true" />{unread > 0 && <i aria-hidden="true">{nf(unread)}</i>}
              </button>
            </div>
          </div>
        </header>

        <main id="preview-main" tabIndex={-1} className="vp-main">
          {page === 'overview' && (
            <>
              <PageHeading title="نمای کلی" subtitle={`گفتگوها و وضعیت پشتیبانی ${data.workspace}`} action={<span className="vp-date"><CalendarDays size={17} />{dateLabel(data.today)}</span>} />
              <MetricGrid metrics={[
                { ...weeklyVolume, label: 'گفتگوهای هفته', note: 'نسبت به هفتهٔ قبل' },
                weeklyRate,
                { ...weeklyHandoff, note: 'از گفتگوهای این هفته' },
                { label: 'ایجنت‌های فعال', value: nf(data.agents.filter((agent) => agent.active).length), note: `از ${nf(data.agents.length)} ایجنت`, icon: Bot },
              ]} />
              <div className="vp-split">
                <TrendPanel report={week} href={href('analytics')} />
                <Panel title="نیازمند رسیدگی" subtitle="گفتگوهای سپرده‌شده به شما" action={<ArrowAction href={`${href('conversations')}?status=HANDED_OFF`}>مشاهده</ArrowAction>}>
                  <WaitingList data={data} onOpen={openConversation} />
                </Panel>
              </div>
              <Panel title="آخرین گفتگوها" subtitle="آخرین پیام‌ها از کانال‌های پشتیبانی" action={<ArrowAction href={href('conversations')}>همهٔ گفتگوها</ArrowAction>}>
                <ConversationRows rows={data.conversations.slice(0, 4)} today={data.today} onOpen={openConversation} />
              </Panel>
            </>
          )}

          {page === 'analytics' && (
            <>
              <PageHeading title="تحلیل گفتگوها" subtitle="حجم گفتگوها، وضعیت پاسخ‌گویی و سهم هر کانال" />
              <div className="vp-toolbar vp-toolbar-report">
                <div className="vp-segment" role="group" aria-label="بازهٔ گزارش">{(Object.entries(periods) as [Period, string][]).map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>{label}</button>
                ))}</div>
                <div className="vp-range-actions">
                  <button type="button" className="vp-button" onClick={() => setOverlay({ kind: 'filters' })}><SlidersHorizontal size={16} />{channel === 'all' ? 'فیلترها' : channelName(channel)}{channel !== 'all' && <i className="vp-filter-dot" />}</button>
                  <span className="vp-date" title={`${dateLabel(report.start)} تا ${dateLabel(report.end)}`}><CalendarDays size={16} />{dayLabel(report.start)} تا {dayLabel(report.end)}</span>
                </div>
              </div>
              <MetricGrid metrics={reportMetrics(report)} />
              <div className="vp-split"><TrendPanel report={report} onDetail={() => setOverlay({ kind: 'trend' })} /><ChannelsPanel report={report} onFilter={() => setOverlay({ kind: 'filters' })} /></div>
              <div className="vp-split vp-split-even"><OutcomePanel report={report} /><PeakPanel report={report} /></div>
            </>
          )}

          {page === 'conversations' && <ConversationsPage data={data} initialStatus={initialStatus} onOpen={openConversation} />}
          {page === 'agents' && <AgentsPage rows={data.agents} onOpen={(row) => setOverlay({ kind: 'agent', row })} />}
          {page === 'contacts' && <ContactsPage data={data} onOpen={(row) => setOverlay({ kind: 'contact', row })} />}
        </main>
      </div>

      <nav aria-label="منوی موبایل" className="vp-phone-nav">{sections.map((section) => navItem(section, true))}</nav>

      <AnimatePresence>
        {overlay?.kind === 'notifications' && <PreviewSheet key="notices" title="اعلان‌ها" onClose={close}><Notices data={data} /></PreviewSheet>}
        {overlay?.kind === 'filters' && <FilterSheet key="filters" channel={channel} channels={channels} onClose={close} onApply={(value) => { setChannel(value); close() }} />}
        {overlay?.kind === 'trend' && (
          <PreviewSheet key="trend" title="جزئیات روند گفتگوها" subtitle={`${dateLabel(report.start)} تا ${dateLabel(report.end)}`} onClose={close}>
            <div className="vp-sheet-stats"><span><small>این دوره</small><b>{nf(report.total)}</b></span><span><small>دورهٔ قبل</small><b>{nf(report.previous)}</b></span></div>
            <table className="vp-detail-table"><thead><tr><th scope="col">تاریخ</th><th scope="col">این دوره</th><th scope="col">دورهٔ قبل</th><th scope="col">حل‌شده</th></tr></thead>
              <tbody>{report.points.map((point) => <tr key={point.day}><th scope="row">{point.tick}{point.end !== point.day && ` تا ${dayLabel(point.end)}`}</th><td>{nf(point.total)}</td><td>{nf(point.previous)}</td><td>{nf(point.resolved)}</td></tr>)}</tbody>
            </table>
          </PreviewSheet>
        )}
        {overlay?.kind === 'conversation' && <ConversationSheet key={overlay.row.id} row={overlay.row} demo={data.demo} onClose={close} />}
        {overlay?.kind === 'agent' && <AgentSheet key={overlay.row.id} row={overlay.row} demo={data.demo} onClose={close} />}
        {overlay?.kind === 'contact' && <ContactSheet key={overlay.row.id} row={overlay.row} data={data} onClose={close} />}
      </AnimatePresence>
    </div>
  )
}

function PageHeading({ title, subtitle, action }: { title: string; subtitle: string; action?: ReactNode }) {
  return <div className="vp-heading"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function SearchField({ value, label, onChange }: { value: string; label: string; onChange: (value: string) => void }) {
  return <label className="vp-search"><Search size={17} aria-hidden="true" /><input type="search" aria-label={label} placeholder={label} value={value} onChange={(event) => onChange(event.target.value)} /></label>
}

function ChannelMark({ channel }: { channel: ConversationPreview['channel'] }) {
  return <span className="vp-channel-tag"><ChannelGlyph type={channel} />{channelName(channel)}</span>
}

function StatusMark({ status }: { status: ConversationPreview['status'] }) {
  return <span className="vp-status" data-status={status}><i aria-hidden="true" />{statuses[status]}</span>
}

function ConversationRows({ rows, today, onOpen }: { rows: ConversationPreview[]; today: string; onOpen: (row: ConversationPreview) => void }) {
  if (!rows.length) return <p className="vp-empty">گفتگویی با این گزینه‌ها پیدا نشد.</p>
  return <div className="vp-directory">
    <div className="vp-table-head" aria-hidden="true"><span>گفتگو</span><span>کانال</span><span>وضعیت</span><span>آخرین پیام</span><span /></div>
    <ul>{rows.map((row) => <li key={row.id}>
      <button type="button" className="vp-directory-row" onClick={() => onOpen(row)}>
        <span className="vp-person"><span className="vp-avatar" data-tint={row.channel}>{row.name.charAt(0)}</span><span><b>{row.name}</b><small>{row.messages.at(-1)?.text ?? 'بدون پیام'}</small></span></span>
        <span className="vp-cell-channel"><ChannelMark channel={row.channel} /></span><span className="vp-cell-status"><StatusMark status={row.status} /></span>
        <time dateTime={row.at}>{activityLabel(row.at, today)}</time><ChevronLeft size={15} aria-hidden="true" />
      </button>
    </li>)}</ul>
  </div>
}

function WaitingList({ data, onOpen }: { data: PreviewData; onOpen: (row: ConversationPreview) => void }) {
  const waiting = data.conversations.filter((row) => row.status === 'HANDED_OFF').slice(0, 4)
  return waiting.length ? <ul className="vp-waiting">
    {waiting.map((row) => <li key={row.id}><button type="button" onClick={() => onOpen(row)}>
      <span className="vp-waiting-mark"><MessagesSquare size={16} /></span><span><b>{row.name}</b><small>{row.messages.at(-1)?.text ?? channelName(row.channel)}</small></span><ChevronLeft size={15} aria-hidden="true" />
    </button></li>)}
  </ul> : <p className="vp-empty">گفتگویی در صف رسیدگی نیست.</p>
}

function ConversationsPage({ data, initialStatus, onOpen }: { data: PreviewData; initialStatus: ConversationFilter; onOpen: (row: ConversationPreview) => void }) {
  const [status, setStatus] = useState<ConversationFilter>(initialStatus)
  const [channel, setChannel] = useState<ChannelFilter>('all')
  const [query, setQuery] = useState('')
  const term = normalizePersian(query)
  const byStatus = (row: ConversationPreview) => status === 'all' || row.status === status
  const channels = [...new Set(data.conversations.map((row) => row.channel))]
  const rows = data.conversations.filter((row) => byStatus(row) && (channel === 'all' || row.channel === channel)
    && normalizePersian(`${row.name} ${row.agent} ${row.messages.at(-1)?.text ?? ''}`).includes(term))

  return <>
    <PageHeading title="گفتگوها" subtitle="آخرین پیام‌ها و گفتگوهایی که به پیگیری نیاز دارند" />
    <div className="vp-toolbar vp-toolbar-list">
      <div className="vp-segment" role="group" aria-label="وضعیت گفتگو">{(['all', 'HANDED_OFF', 'OPEN', 'RESOLVED'] as const).map((key) => <button type="button" key={key} aria-pressed={status === key} onClick={() => setStatus(key)}>{key === 'all' ? 'همه' : statuses[key]}</button>)}</div>
      <div className="vp-list-controls"><SearchField value={query} label="جستجوی گفتگو" onChange={setQuery} />
        <select className="vp-select" aria-label="کانال گفتگو" value={channel} onChange={(event) => setChannel(event.target.value as ChannelFilter)}><option value="all">همهٔ کانال‌ها</option>{channels.map((key) => <option key={key} value={key}>{channelName(key)}</option>)}</select></div>
    </div>
    <Panel title="صندوق گفتگو" subtitle={`${nf(rows.length)} از ${nf(data.conversations.length)} گفتگوی اخیر`}><ConversationRows rows={rows} today={data.today} onOpen={onOpen} /></Panel>
  </>
}

function AgentsPage({ rows, onOpen }: { rows: AgentPreview[]; onOpen: (row: AgentPreview) => void }) {
  const [filter, setFilter] = useState<'all' | 'active' | 'inactive'>('all')
  const [query, setQuery] = useState('')
  const agents = rows.filter((row) => (filter === 'all' || row.active === (filter === 'active')) && normalizePersian(row.name).includes(normalizePersian(query)))
  return <>
    <PageHeading title="ایجنت‌ها" subtitle="وضعیت، کانال‌ها و منابع دانش دستیارهای شما" />
    <div className="vp-toolbar vp-toolbar-list">
      <div className="vp-segment" role="group" aria-label="وضعیت ایجنت">{(['all', 'active', 'inactive'] as const).map((key) => <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>{{ all: 'همه', active: 'فعال', inactive: 'غیرفعال' }[key]}</button>)}</div>
      <SearchField value={query} label="جستجوی ایجنت" onChange={setQuery} />
    </div>
    {agents.length ? <div className="vp-agents">{agents.map((agent) => <section key={agent.id} className="vp-agent">
      <div className="vp-agent-head"><span className="vp-agent-icon"><Bot size={23} /></span><span className="vp-status" data-status={agent.active ? 'active' : 'inactive'}><i />{agent.active ? 'فعال' : 'غیرفعال'}</span></div>
      <h2>{agent.name}</h2><p>{agent.description ?? 'دستیار پاسخ‌گویی'}</p>
      <div className="vp-agent-metrics"><span><b>{nf(agent.conversations)}</b><small>گفتگو</small></span><span><b>{nf(agent.sources)}</b><small>منبع دانش</small></span></div>
      <div className="vp-agent-footer"><span className="vp-channel-stack">{agent.channels.length ? agent.channels.map((channel) => <ChannelGlyph key={channel} type={channel} />) : <small>بدون کانال متصل</small>}</span><ArrowAction onClick={() => onOpen(agent)}>جزئیات</ArrowAction></div>
    </section>)}</div> : <p className="vp-empty vp-panel">ایجنتی با این گزینه‌ها پیدا نشد.</p>}
  </>
}

function ContactsPage({ data, onOpen }: { data: PreviewData; onOpen: (row: ContactPreview) => void }) {
  const [query, setQuery] = useState('')
  const [stage, setStage] = useState('all')
  const term = normalizePersian(query)
  const rows = data.contacts.filter((row) => (stage === 'all' || row.stage === stage) && normalizePersian(`${row.name} ${row.tags.join(' ')}`).includes(term))
  return <>
    <PageHeading title="مشتریان" subtitle="اطلاعات مشتریان، کانال ارتباط و آخرین فعالیت" />
    <div className="vp-toolbar vp-toolbar-list"><SearchField value={query} label="جستجوی مشتری" onChange={setQuery} />
      <select className="vp-select" aria-label="مرحلهٔ مشتری" value={stage} onChange={(event) => setStage(event.target.value)}><option value="all">همهٔ مراحل</option>{Object.entries(stages).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
    </div>
    <Panel title="فهرست مشتریان" subtitle={`${nf(rows.length)} از ${nf(data.contacts.length)} مشتری اخیر`}>
      {rows.length ? <div className="vp-directory vp-directory-contacts">
        <div className="vp-table-head" aria-hidden="true"><span>مشتری</span><span>کانال</span><span>گفتگوها</span><span>آخرین فعالیت</span><span /></div>
        <ul>{rows.map((row) => <li key={row.id}><button type="button" className="vp-directory-row" onClick={() => onOpen(row)}>
          <span className="vp-person"><span className="vp-avatar" data-tint={row.channels[0]}>{row.name.charAt(0)}</span><span><b>{row.name}</b><small>{stages[row.stage] ?? row.stage}</small></span></span>
          <span className="vp-cell-channel vp-channel-stack">{row.channels.length ? row.channels.map((channel) => <ChannelGlyph key={channel} type={channel} />) : '—'}</span><span className="vp-cell-status">{nf(row.conversations)}</span><time dateTime={row.activity}>{activityLabel(row.activity, data.today)}</time><ChevronLeft size={15} aria-hidden="true" />
        </button></li>)}</ul>
      </div> : <p className="vp-empty">مشتری‌ای با این گزینه‌ها پیدا نشد.</p>}
    </Panel>
  </>
}

function PreviewSheet({ title, subtitle, footer, onClose, children }: {
  title: string; subtitle?: string; footer?: ReactNode; onClose: () => void; children: ReactNode
}) {
  return <SideSheet title={title} subtitle={subtitle} footer={footer} onClose={onClose} className="vp-sheet max-md:top-auto max-md:max-h-[87dvh] md:w-[min(34rem,calc(100vw-1.5rem))]">
    {children}
  </SideSheet>
}

function FilterSheet({ channel, channels, onApply, onClose }: {
  channel: ChannelFilter; channels: ConversationPreview['channel'][]; onApply: (value: ChannelFilter) => void; onClose: () => void
}) {
  const [choice, setChoice] = useState(channel)
  const options: { value: ChannelFilter; label: string }[] = [{ value: 'all', label: 'همهٔ کانال‌ها' }, ...channels.map((value) => ({ value, label: channelName(value) }))]
  return <PreviewSheet title="فیلتر گزارش" onClose={onClose} footer={<div className="vp-sheet-actions"><button type="button" className="vp-button vp-button-primary" onClick={() => onApply(choice)}>اعمال فیلتر</button><button type="button" className="vp-button" onClick={() => onApply('all')}>پاک کردن فیلتر</button></div>}>
    <fieldset className="vp-options"><legend>کانال گفتگو</legend>{options.map(({ value, label }) => (
      <label key={value}><span>{value !== 'all' && <ChannelGlyph type={value} />}{label}</span><input type="radio" name="preview-report-channel" checked={choice === value} onChange={() => setChoice(value)} /></label>
    ))}</fieldset>
  </PreviewSheet>
}

function Notices({ data }: { data: PreviewData }) {
  const [unread, setUnread] = useState(false)
  const rows = data.notices.filter((notice) => !unread || !notice.read)
  return <>
    <div className="vp-segment" role="group" aria-label="فیلتر اعلان‌ها"><button type="button" aria-pressed={!unread} onClick={() => setUnread(false)}>همه</button><button type="button" aria-pressed={unread} onClick={() => setUnread(true)}>خوانده‌نشده</button></div>
    {rows.length ? <ul className="vp-notices">{rows.map((item) => <li key={item.id} data-unread={!item.read || undefined}>
      <span className="vp-icon-tile"><Bell size={17} /></span><div><b>{item.title}</b>{item.body && <p>{item.body}</p>}<time dateTime={item.at}>{activityLabel(item.at, data.today)}</time></div>
    </li>)}</ul> : <p className="vp-empty">اعلانی برای نمایش نیست.</p>}
  </>
}

function ConversationSheet({ row, demo, onClose }: { row: ConversationPreview; demo: boolean; onClose: () => void }) {
  return <PreviewSheet title={row.name} subtitle={row.agent} onClose={onClose} footer={demo ? undefined : <ArrowAction href={`/conversations/${row.id}`}>باز کردن گفتگو</ArrowAction>}>
    <div className="vp-sheet-meta"><ChannelMark channel={row.channel} /><StatusMark status={row.status} /></div>
    {row.messages.length ? <ol className="vp-thread">{row.messages.map((message) => <li key={message.id} data-customer={message.fromCustomer || undefined}><small>{message.fromCustomer ? row.name : row.agent}</small><p>{message.text}</p></li>)}</ol> : <p className="vp-empty">پیامی برای نمایش نیست.</p>}
  </PreviewSheet>
}

function AgentSheet({ row, demo, onClose }: { row: AgentPreview; demo: boolean; onClose: () => void }) {
  return <PreviewSheet title={row.name} subtitle={row.description ?? undefined} onClose={onClose} footer={demo ? undefined : <ArrowAction href={`/agents/${row.id}`}>باز کردن ایجنت</ArrowAction>}>
    <div className="vp-sheet-stats"><span><small>گفتگوها</small><b>{nf(row.conversations)}</b></span><span><small>منابع دانش</small><b>{nf(row.sources)}</b></span></div>
    <div className="vp-sheet-section"><h3>کانال‌های متصل</h3>{row.channels.length ? <div className="vp-sheet-meta">{row.channels.map((channel) => <ChannelMark key={channel} channel={channel} />)}</div> : <p>کانالی برای این ایجنت متصل نشده است.</p>}</div>
  </PreviewSheet>
}

function ContactSheet({ row, data, onClose }: { row: ContactPreview; data: PreviewData; onClose: () => void }) {
  const recent = data.conversations.filter((item) => item.contactId === row.id)
  return <PreviewSheet title={row.name} subtitle={stages[row.stage] ?? row.stage} onClose={onClose} footer={data.demo ? undefined : <ArrowAction href={`/contacts/${row.id}`}>باز کردن پروفایل</ArrowAction>}>
    <div className="vp-sheet-stats"><span><small>گفتگوها</small><b>{nf(row.conversations)}</b></span><span><small>آخرین فعالیت</small><b>{activityLabel(row.activity, data.today)}</b></span></div>
    {row.channels.length > 0 && <div className="vp-sheet-section"><h3>کانال‌های ارتباط</h3><div className="vp-sheet-meta">{row.channels.map((channel) => <ChannelMark key={channel} channel={channel} />)}</div></div>}
    {row.tags.length > 0 && <div className="vp-sheet-section"><h3>برچسب‌ها</h3><p>{row.tags.join('، ')}</p></div>}
    {recent.length > 0 && <div className="vp-sheet-section"><h3>گفتگوهای اخیر</h3><ul className="vp-notices">{recent.map((item) => <li key={item.id}><div><b>{channelName(item.channel)}</b><p>{item.messages.at(-1)?.text ?? statuses[item.status]}</p></div></li>)}</ul></div>}
  </PreviewSheet>
}
