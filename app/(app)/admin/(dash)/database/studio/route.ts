import { NextResponse } from 'next/server'
import { isAdminAuthedRequest } from '@/lib/admin/auth'
import { resolvePrismaStudioUrl } from '@/lib/admin/prisma-studio'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  if (!(await isAdminAuthedRequest(request))) {
    // The console's own guard signs the owner in (or turns others away).
    return NextResponse.redirect(new URL('/admin/database', request.url))
  }

  const studioUrl = resolvePrismaStudioUrl()
  if (!studioUrl) {
    return NextResponse.redirect(new URL('/admin/database?studio=unavailable', request.url))
  }

  const response = NextResponse.redirect(studioUrl)
  response.headers.set('Cache-Control', 'private, no-store')
  return response
}
