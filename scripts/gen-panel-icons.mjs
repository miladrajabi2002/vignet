#!/usr/bin/env node
/*
 * Writes components/ui/icons.tsx: the panel's icons, Solar Bold, under the
 * Lucide names the panel already imports. Each icon is one plain component
 * holding only the paths it draws, so a page ships nothing of the icon sets
 * (@iconify-json/solar and @phosphor-icons/react are dev dependencies, read
 * here only).
 *
 * Solar's bold weight draws every glyph solid, line marks too (X, check,
 * carets, arrows), at one weight, so the panel reads as one family. The few
 * glyphs Solar has no equivalent for (a brand mark, a spinner arc) fall back
 * to Phosphor at the weight noted in the row.
 *
 * Solar is CC BY 4.0 (480 Design); credit it once where the panel lists its
 * licences.
 *
 * To add an icon, add a row and run:
 *   node scripts/gen-panel-icons.mjs
 *
 * Rows: [Lucide name, Solar name] · [Lucide name, 'ph:Phosphor', weight]
 *       · [alias, '=Target']
 */
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const require = createRequire(import.meta.url)
const { renderToStaticMarkup } = require('react-dom/server')
const { createElement } = require('react')

const ICONS = [
	// Status and alerts
	['AlertCircle', 'danger-circle'],
	['CircleAlert', '=AlertCircle'],
	['AlertOctagon', 'danger'],
	['AlertTriangle', 'danger-triangle'],
	['TriangleAlert', '=AlertTriangle'],
	['Info', 'info-circle'],
	['HelpCircle', 'question-circle'],
	['CircleHelp', '=HelpCircle'],
	['CheckCircle', 'check-circle'],
	['CheckCircle2', '=CheckCircle'],
	['CircleCheck', '=CheckCircle'],
	['XCircle', 'close-circle'],
	['MinusCircle', 'minus-circle'],
	['CirclePlus', 'add-circle'],
	['CheckSquare', 'check-square'],
	['PlusSquare', 'add-square'],
	['Ban', 'forbidden-circle'],
	['CircleSlash', '=Ban'],
	['BadgeCheck', 'verified-check'],
	['CircleDot', 'circle-dot'],
	['Circle', 'ph:Circle', 'bold'],
	['CircleDashed', 'ph:CircleDashed', 'bold'],
	['Square', 'ph:Square', 'bold'],
	['Stop', 'stop'],
	['Hexagon', 'ph:Hexagon', 'fill'],
	// Line marks
	['X', 'close'],
	['Check', 'check'],
	// Two hollow ticks (delivery state), not Solar's filled tile.
	['CheckCheck', 'ph:Checks', 'bold'],
	['Plus', 'add'],
	['Minus', 'minus'],
	['ChevronDown', 'alt-arrow-down'],
	['ChevronUp', 'alt-arrow-up'],
	['ChevronLeft', 'alt-arrow-left'],
	['ChevronRight', 'alt-arrow-right'],
	['ChevronsUpDown', 'chevrons-up-down'],
	['ArrowDown', 'arrow-down'],
	['ArrowUp', 'arrow-up'],
	['ArrowLeft', 'arrow-left'],
	['ArrowRight', 'arrow-right'],
	['ArrowDownLeft', 'arrow-left-down'],
	['ArrowUpLeft', 'arrow-left-up'],
	['ArrowLeftRight', 'transfer-horizontal'],
	['Menu', 'hamburger-menu'],
	['MoreHorizontal', 'menu-dots'],
	['MoreVertical', 'menu-dots-vertical'],
	['GripVertical', 'grip-vertical'],
	['Loader2', 'ph:CircleNotch', 'bold'],
	['LoaderCircle', '=Loader2'],
	['RefreshCw', 'refresh'],
	['RotateCcw', 'restart'],
	['RotateCw', '=RefreshCw'],
	['Repeat', 'repeat'],
	['Shuffle', 'shuffle'],
	['Undo2', 'undo-left'],
	['Reply', 'reply'],
	['ExternalLink', 'square-arrow-right-up'],
	['Maximize', 'full-screen'],
	['Minimize', 'quit-full-screen'],
	['Maximize2', 'maximize'],
	['Download', 'download-minimalistic'],
	['Upload', 'upload-minimalistic'],
	['Link2', 'link-round'],
	['Link2Off', 'unlink'],
	['Code', 'code'],
	['Code2', '=Code'],
	['Percent', 'percent'],
	['DollarSign', 'dollar'],
	['Type', 'text-square'],
	['Activity', 'pulse'],
	['TrendingUp', 'graph-up'],
	['Route', 'route'],
	['GitMerge', 'git-merge'],
	['ListChecks', 'list-check'],
	['ListOrdered', 'list-ordered'],
	// Messages and people
	['MessageCircle', 'chat-round'],
	['MessageCircleMore', 'chat-round-dots'],
	['MessageCircleCheck', 'chat-round-check'],
	['MessageCircleWarning', 'chat-round-warning'],
	['MessageSquare', 'chat-square'],
	['MessageSquareMore', 'chat-square-dots'],
	['MessageSquareText', 'chat-square-line'],
	['MessageSquarePlus', 'chat-square-plus'],
	['MessageSquareReply', 'chat-square-replay'],
	['MessagesSquare', 'chat-round-line'],
	['Mail', 'letter'],
	['MailOpen', 'letter-opened'],
	['Inbox', 'inbox'],
	['Send', 'plane'],
	['SendHorizontal', '=Send'],
	['Megaphone', 'megaphone'],
	['Phone', 'phone'],
	['Headphones', 'headphones-round'],
	['Headset', '=Headphones'],
	['Mic', 'microphone'],
	['Volume2', 'volume-loud'],
	['VolumeX', 'volume-cross'],
	['User', 'user'],
	['UserRound', '=User'],
	['UserCheck', 'user-check'],
	['UserRoundCheck', '=UserCheck'],
	['UserPlus', 'user-plus'],
	['UserRoundPlus', '=UserPlus'],
	['UserX', 'user-minus'],
	['UserRoundSearch', 'user-search'],
	['Users', 'users-group-rounded'],
	['Smile', 'smile-circle'],
	['Frown', 'sad-circle'],
	['ThumbsUp', 'like'],
	['ThumbsDown', 'dislike'],
	['Heart', 'heart'],
	['HeartHandshake', 'hand-heart'],
	['Bot', 'cpu-bolt'],
	['BrainCircuit', 'brain'],
	// Notifications, time and calendar
	['Bell', 'bell'],
	['BellOff', 'bell-off'],
	['BellRing', '=Bell'],
	['Clock', 'clock-circle'],
	['Clock3', '=Clock'],
	['History', 'history'],
	['Timer', 'stopwatch'],
	['Hourglass', 'hourglass'],
	['CalendarDays', 'calendar'],
	['CalendarClock', '=CalendarDays'],
	['CalendarCheck', 'calendar-check'],
	['CalendarCheck2', '=CalendarCheck'],
	['CalendarPlus', 'calendar-plus'],
	['CalendarX2', 'calendar-x'],
	['CalendarOff', '=CalendarX2'],
	['Sun', 'sun'],
	['Moon', 'moon'],
	['Sunrise', 'sunrise'],
	['Sunset', 'sunset'],
	// Commerce and money
	['Package', 'box'],
	['PackageCheck', '=Package'],
	['PackageMinus', 'archive-down-minimalistic'],
	['PackageX', '=Package'],
	['Boxes', 'box-minimalistic'],
	['ShoppingBag', 'bag'],
	['ShoppingCart', 'cart-large-minimalistic'],
	['Store', 'shop'],
	['Tag', 'tag'],
	['Truck', 'delivery'],
	['Shirt', 't-shirt'],
	['Gem', 'diamond'],
	['Crown', 'crown'],
	['Wallet', 'wallet'],
	['WalletCards', 'cardholder'],
	['CreditCard', 'card'],
	['Banknote', 'banknote'],
	['Coins', 'wallet-money'],
	['CircleDollarSign', 'dollar-minimalistic'],
	['ReceiptText', 'bill-list'],
	['Scale', 'justice-scale'],
	['Briefcase', 'case-round'],
	['BriefcaseBusiness', '=Briefcase'],
	['Building2', 'buildings-2'],
	// Charts and layout
	['BarChart3', 'chart-2'],
	['ChartNoAxesCombined', 'graph-new-up'],
	['PieChart', 'pie-chart-2'],
	['Gauge', 'speedometer-middle'],
	['LayoutDashboard', 'widget-2'],
	['LayoutGrid', '=LayoutDashboard'],
	['LayoutList', 'list'],
	['Rows3', '=LayoutList'],
	['Columns3', 'columns-3'],
	['LayoutTemplate', 'widget-4'],
	['Layers', 'layers'],
	['PanelLeft', 'panel-left'],
	['PanelRight', 'panel-right'],
	['PanelRightOpen', '=PanelRight'],
	['SlidersHorizontal', 'tuning-2'],
	['Settings2', '=SlidersHorizontal'],
	['Settings', 'settings'],
	['Filter', 'filter'],
	['Search', 'magnifier'],
	// Content and editing
	['FileText', 'document-text'],
	['StickyNote', 'notes'],
	['ClipboardList', 'clipboard-list'],
	['ClipboardPaste', 'clipboard-paste'],
	['Copy', 'copy'],
	['Save', 'diskette'],
	['Archive', 'archive'],
	['Trash2', 'trash-bin-trash'],
	['Pencil', 'pen'],
	['PencilLine', 'pen-2'],
	['PenLine', '=PencilLine'],
	['Edit3', '=PencilLine'],
	['PenSquare', 'pen-new-square'],
	['SquarePen', '=PenSquare'],
	['Paperclip', 'paperclip'],
	['BookOpen', 'book-2'],
	['BookOpenCheck', 'book-check'],
	['Bookmark', 'bookmark'],
	['GraduationCap', 'square-academic-cap'],
	['Languages', 'translation'],
	['FolderInput', 'folder-open'],
	['FolderTree', 'folders'],
	['Flag', 'flag'],
	['Pin', 'pin'],
	['PinOff', 'pin-off'],
	['Star', 'star'],
	['Lightbulb', 'lightbulb'],
	['Sparkles', 'stars'],
	['WandSparkles', 'magic-wand'],
	['Wand2', '=WandSparkles'],
	['PartyPopper', 'confetti'],
	['Rocket', 'rocket'],
	['Target', 'target'],
	['Compass', 'compass'],
	['Radar', 'radar'],
	['MapPin', 'map-point'],
	['Globe', 'global'],
	['Globe2', 'earth'],
	['Coffee', 'cup-hot'],
	['Zap', 'bolt'],
	// Media
	['Image', 'gallery'],
	['ImageIcon', '=Image'],
	['ImagePlus', 'gallery-plus'],
	['ImageOff', 'gallery-off'],
	['Camera', 'camera'],
	['Video', 'videocamera'],
	['Film', 'video-library'],
	['Clapperboard', 'clapperboard-play'],
	['Play', 'play'],
	['Pause', 'pause'],
	['PauseCircle', 'pause-circle'],
	['UploadCloud', 'cloud-upload'],
	['Cloud', 'cloud'],
	['CloudCheck', 'cloud-check'],
	// Devices, system and access
	['Monitor', 'monitor'],
	['MonitorDown', 'display'],
	['MonitorPlay', 'tv'],
	['MonitorSmartphone', 'devices'],
	['Smartphone', 'smartphone'],
	['Apple', 'ph:AppleLogo', 'fill'],
	['Cpu', 'cpu'],
	['MemoryStick', 'sd-card'],
	['HardDrive', 'ssd-round'],
	['ServerCog', 'server'],
	['Database', 'database'],
	['DatabaseZap', '=Database'],
	['Network', 'structure'],
	['Webhook', 'routing-2'],
	['Workflow', 'workflow'],
	['Puzzle', 'puzzle'],
	['Plug', 'plug-circle'],
	['PlugZap', '=Plug'],
	['Cable', '=Plug'],
	['Unplug', 'unlink-minimalistic'],
	['Power', 'power'],
	['PowerOff', '=Power'],
	['WifiOff', 'wi-fi-off'],
	['QrCode', 'qr-code'],
	['MousePointerClick', 'cursor'],
	['Wrench', 'wrench'],
	['Lock', 'lock'],
	['LockKeyhole', 'lock-keyhole'],
	['KeyRound', 'key'],
	['LogIn', 'login-2'],
	['LogOut', 'logout-2'],
	['Eye', 'eye'],
	['EyeOff', 'eye-closed'],
	['Shield', 'shield'],
	['ShieldCheck', 'shield-check'],
	['ShieldAlert', 'shield-warning'],
	['ShieldX', 'shield-x'],
	['Share', 'export'],
	['Share2', 'share'],
]

// The menu's glyphs (components/dashboard/nav-glyph.tsx), one per module.
const NAV = {
	overview: 'widget-2',
	conversations: 'chat-round-dots',
	contacts: 'users-group-rounded',
	analytics: 'chart-square',
	agents: 'cpu-bolt',
	instagram: 'camera',
	products: 'box',
	services: 'case-round',
	appointments: 'calendar',
	courses: 'square-academic-cap',
	payments: 'wallet',
	store: 'shop',
	integrations: 'share-circle',
	billing: 'card',
	settings: 'settings',
	more: 'menu-dots',
}

const solar = JSON.parse(readFileSync(path.join(root, 'node_modules/@iconify-json/solar/icons.json'), 'utf8'))
const defsDir = path.join(root, 'node_modules/@phosphor-icons/react/dist/defs')
const camel = (name) => name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())
const jsx = (markup) =>
	markup
		.replace(/<(\w+)([^>]*)><\/\1>/g, '<$1$2 />')
		.replace(/\/>/g, ' />')
		.replace(/ {2}\/>/g, ' />')
		.replace(/ ([a-z]+(?:-[a-z]+)+)=/g, (_, attr) => ` ${camel(attr)}=`)

function solarGlyph(name) {
	const icon = solar.icons[`${name}-bold`]
	if (!icon) throw new Error(`Solar has no ${name}-bold`)
	if ((icon.width ?? 24) !== 24 || (icon.height ?? 24) !== 24) throw new Error(`${name}-bold is not 24×24`)
	// A glyph with its own ids (mask, clipPath) would clash with itself when a
	// page draws it twice; pick another.
	if (/ id=/.test(icon.body)) throw new Error(`${name}-bold carries ids; pick another glyph`)
	// The fill comes from the <svg>, so a \`fill-*\` class or the \`color\` prop
	// still recolours the glyph.
	if (/stroke=/.test(icon.body)) throw new Error(`${name}-bold draws a stroke; pick another glyph`)
	return jsx(icon.body.replace(/ fill="currentColor"/g, ''))
}

async function phosphorGlyph(name, weight) {
	const { default: weights } = await import(pathToFileURL(path.join(defsDir, `${name}.es.js`)).href)
	const node = weights.get(weight)
	if (!node) throw new Error(`${name} has no ${weight} weight`)
	return jsx(renderToStaticMarkup(createElement('g', null, node)).replace(/^<g>|<\/g>$/g, ''))
}

const body = []
const aliases = []
for (const [name, source, weight = 'fill'] of ICONS) {
	if (source.startsWith('=')) {
		aliases.push(`${source.slice(1)} as ${name}`)
		continue
	}
	if (source.startsWith('ph:')) {
		const paths = await phosphorGlyph(source.slice(3), weight)
		body.push(`/** Phosphor ${source.slice(3)} (${weight}), no Solar equivalent */\nexport function ${name}(props: LucideProps) {\n\treturn <Glyph {...props} viewBox="0 0 256 256">${paths}</Glyph>\n}`)
		continue
	}
	body.push(`/** Solar ${source} (bold) */\nexport function ${name}(props: LucideProps) {\n\treturn <Glyph {...props}>${solarGlyph(source)}</Glyph>\n}`)
}

const source = `// Generated by scripts/gen-panel-icons.mjs; edit the table there and rerun.
import type { ComponentType, ReactNode, Ref, SVGProps } from 'react'

/*
 * The panel's icons: Solar Bold (CC BY 4.0, 480 Design), exported under the
 * Lucide names the panel used, so a file only swaps its import path. Props
 * match Lucide's: 24px by default, aria-hidden unless labelled, \`color\` sets
 * the ink; strokeWidth and absoluteStrokeWidth are accepted and ignored,
 * since the weight sets the line. No context or hooks, so these work in
 * server and client components alike.
 *
 * The public site keeps lucide-react (components/marketing, blog, docs),
 * except where it shares a component with the panel (sheets, copy button,
 * language switcher), which draws these.
 */
export type LucideProps = Omit<SVGProps<SVGSVGElement>, 'ref'> & {
\tref?: Ref<SVGSVGElement>
\tsize?: number | string
\tstrokeWidth?: number | string
\tabsoluteStrokeWidth?: boolean
\tcolor?: string
}
export type LucideIcon = ComponentType<LucideProps>

function Glyph({ size = 24, color, strokeWidth, absoluteStrokeWidth, viewBox = '0 0 24 24', children, ...props }: LucideProps & { children: ReactNode }) {
\tvoid strokeWidth
\tvoid absoluteStrokeWidth
\tconst labelled = props['aria-label'] != null || props['aria-labelledby'] != null || props.role === 'img'
\treturn (
\t\t<svg xmlns="http://www.w3.org/2000/svg" viewBox={viewBox} width={size} height={size} fill={color ?? 'currentColor'} aria-hidden={labelled ? undefined : true} {...props}>
\t\t\t{children}
\t\t</svg>
\t)
}

${body.join('\n\n')}

export { ${aliases.join(', ')} }
`
writeFileSync(path.join(root, 'components/ui/icons.tsx'), source)

const navEntries = Object.entries(NAV).map(([key, name]) => `\t${key}: <>${solarGlyph(name)}</>,`)
const nav = `// Generated by scripts/gen-panel-icons.mjs; edit the NAV table there and rerun.
import type { ReactNode } from 'react'
import type { DashboardModuleKey } from '@/lib/verticals/registry'
import { cn } from '@/lib/utils'

/*
 * The menu's icons: Solar Bold, the same family as the rest of the panel's
 * icons (components/ui/icons.tsx). The current page is told apart by its card
 * and ink colour (app/panel.css, «nav-glyph»).
 */
export type NavGlyphName = DashboardModuleKey | 'more'

const GLYPHS: Record<NavGlyphName, ReactNode> = {
${navEntries.join('\n')}
}

export function NavGlyph({ name, className }: { name: NavGlyphName; className?: string }) {
\treturn (
\t\t<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false" className={cn('nav-glyph', className)}>
\t\t\t{GLYPHS[name]}
\t\t</svg>
\t)
}
`
writeFileSync(path.join(root, 'components/dashboard/nav-glyph.tsx'), nav)
console.log(`components/ui/icons.tsx: ${body.length} icons, ${aliases.length} aliases; nav-glyph.tsx: ${navEntries.length} glyphs`)
