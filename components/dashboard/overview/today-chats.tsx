import Link from 'next/link'
import { ContactAvatar } from '@/components/crm/contact-avatar'
import { channelLabel } from '@/lib/channels/labels'
import type { TodayFace } from '@/lib/dashboard/today-faces'

/* Bubble places (size, left %, top %) — the artifact's loose cluster. */
const SPOTS: Array<[number, number, number]> = [[46, 34, 4], [36, 4, 14], [42, 62, 0], [30, 18, 56], [40, 46, 50], [28, 80, 44], [34, 4, 66], [28, 86, 8]]
const TINTS = ['#eadfc8', '#dcd6cc', '#d3dcd6', '#ead3c8', '#d9d5e3', '#e6d9b8', '#cfd9e2', '#e3cfd6']

/**
 * «گفتگوهای امروز» (artifact «پنل طلایی» · note 17): the people who wrote
 * today as a loose cluster of profile pictures, how many are talking right
 * now, and today's count against yesterday at this hour. Pale gold
 * («مقدار طلایی: بیشتر»).
 */
export function TodayChats({
	lang,
	today,
	yesterdaySoFar,
	talkingNow,
	faces,
}: {
	lang: 'fa' | 'en'
	today: number
	yesterdaySoFar: number
	talkingNow: number
	faces: TodayFace[]
}) {
	const fa = lang === 'fa'
	const nf = new Intl.NumberFormat(fa ? 'fa-IR' : 'en-US')
	const quiet = faces.length === 0 && today === 0
	const delta = yesterdaySoFar > 0 ? Math.round(((today - yesterdaySoFar) / yesterdaySoFar) * 100) : null
	return (
		<Link href="/conversations" className="ov-today ui-card-hover" aria-label={fa ? `گفتگوهای امروز: ${nf.format(today)}` : `Chats today: ${today}`}>
			<span className="ov-today-title">{fa ? 'گفتگوهای امروز' : 'Chats today'}</span>
			{talkingNow > 0 && (
				<span className="ov-today-live">
					<i aria-hidden="true" />
					{fa ? `${nf.format(talkingNow)} نفر الان در گفتگو` : `${talkingNow} talking now`}
				</span>
			)}
			{quiet && (
				/* A quiet day: say so instead of an empty card with a lone «۰». */
				<span className="ov-today-quiet">
					<span className="ov-today-quiet-ring" aria-hidden="true"><i /><i /><i /></span>
					{fa ? 'امروز هنوز کسی پیام نداده؛ ایجنت آماده است.' : 'No one has written yet today; the agent is ready.'}
				</span>
			)}
			<span className="ov-today-faces" aria-hidden="true">
				{faces.slice(0, SPOTS.length).map((face, index) => {
					const [size, left, top] = SPOTS[index]
					return (
						<span key={face.id} className="ov-bub" title={`${face.who} · ${channelLabel(face.channel, lang)}`} style={{ width: size, height: size, left: `${left}%`, top: `${top}%`, background: TINTS[index % TINTS.length], fontSize: size / 2.7 }}>
							{face.src ? <ContactAvatar src={face.src} alt="" size="md" className="!h-full !w-full !border-0" /> : face.who.trim().slice(0, 1)}
						</span>
					)
				})}
			</span>
			{!quiet && (
			<span className="ov-today-num">
				<b>{nf.format(today)}</b>
				<small>
					{delta === null
						? (fa ? 'از اول امروز' : 'since midnight')
						: fa
							? `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${nf.format(Math.abs(delta))}٪ نسبت به دیروز`
							: `${delta > 0 ? '+' : delta < 0 ? '−' : ''}${Math.abs(delta)}% vs yesterday`}
				</small>
			</span>
			)}
		</Link>
	)
}
