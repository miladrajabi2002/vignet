import { prisma } from '@/lib/prisma'
import { getCurrentUser } from '@/lib/session'
import { tehranDayStart } from '@/lib/dashboard/overview'

export const dynamic = 'force-dynamic'

const DAY_MS = 86_400_000

/*
 * «خروجی» on the overview: one CSV row per day of the chosen period (today,
 * 7 days or 30 days) with the conversations that started, the ones resolved
 * without the owner and the ones handed to them. Opens in Excel (UTF-8 BOM).
 */
export async function GET(request: Request) {
	const user = await getCurrentUser()
	if (!user) return new Response('UNAUTHORIZED', { status: 401 })
	const range = new URL(request.url).searchParams.get('range')
	const days = range === 'm' ? 30 : range === 'w' ? 7 : 1
	const now = new Date()
	const first = tehranDayStart(now, -(days - 1))

	const rows = await prisma.conversation.findMany({
		where: { workspaceId: user.workspaceId, createdAt: { gte: first } },
		select: { createdAt: true, status: true, handedOff: true, resolvedReason: true },
	})
	const fa = new Intl.DateTimeFormat('fa-IR-u-ca-persian-nu-latn', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'Asia/Tehran' })
	const lines = [['تاریخ', 'گفتگوی تازه', 'حل‌شده بدون شما', 'سپرده به شما'].join(',')]
	for (let index = 0; index < days; index++) {
		const start = new Date(first.getTime() + index * DAY_MS)
		const end = new Date(start.getTime() + DAY_MS)
		const day = rows.filter((row) => row.createdAt >= start && row.createdAt < end)
		const resolved = day.filter((row) => row.status === 'RESOLVED' && row.resolvedReason !== 'IDLE' && !row.handedOff).length
		const handed = day.filter((row) => row.handedOff || row.status === 'HANDED_OFF').length
		lines.push([fa.format(start), day.length, resolved, handed].join(','))
	}
	const name = `vigent-overview-${days === 1 ? 'today' : `${days}d`}.csv`
	return new Response(`﻿${lines.join('\r\n')}\r\n`, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': `attachment; filename="${name}"`,
			'Cache-Control': 'no-store',
		},
	})
}
