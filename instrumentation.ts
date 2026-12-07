export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { installProcessErrorObservers } = await import('@/lib/observability/process-errors')
  installProcessErrorObservers('web')
}

/** Keep observability useful without persisting credentials from query params. */
export function observedPathname(path: string | undefined): string | undefined {
  if (!path) return path
  try {
    return new URL(path, 'http://observability.local').pathname
  } catch {
    return path.split(/[?#]/, 1)[0]
  }
}

/**
 * Next.js rejects a malformed `Next-Router-State-Tree` request header with one
 * of these messages (next/dist/server/app-render/parse-and-validate-flight-router-state).
 * The header comes from the client — a tab still running an older build after a
 * deploy, a browser extension, or a scanner replaying RSC requests — and the app
 * never sets it, so these are client input errors, not server failures.
 */
const MALFORMED_ROUTER_STATE_MESSAGES = new Set([
  'The router state header was sent but could not be parsed.',
  'The router state header was too large.',
  'Multiple router state headers were sent. This is not allowed.',
])

export function isMalformedRouterStateHeader(error: unknown): boolean {
  const message = (error as { message?: unknown } | null)?.message
  return typeof message === 'string' && MALFORMED_ROUTER_STATE_MESSAGES.has(message)
}

export async function onRequestError(
  error: unknown,
  request: { path?: string; method?: string; headers?: Record<string, string | string[] | undefined> },
  context: { routerKind?: string; routePath?: string; routeType?: string; renderSource?: string },
) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { captureError, captureWarning } = await import('@/lib/errors/capture')

  // Node 22 webstreams teardown race during App Router streaming SSR:
  // "controller[kState].transformAlgorithm is not a function". The stack is
  // 100% node:internal/webstreams — a transform that was already queued in the
  // microtask queue fires after the client disconnected and the stream's
  // algorithms were cleared. The request was already being torn down, so the
  // response is unaffected; the site renders fine. Downgrade this signature to
  // a warning so the error dashboard stays reserved for actionable failures
  // while occurrences remain trackable.
  const err = error as { name?: string; message?: string; stack?: string } | null
  const isStreamTeardownRace =
    err?.name === 'TypeError' &&
    typeof err.message === 'string' &&
    err.message.includes('transformAlgorithm is not a function') &&
    typeof err.stack === 'string' &&
    err.stack.includes('node:internal/webstreams')
  const isClientDisconnect =
    err?.name === 'Error' &&
    err.message === 'aborted' &&
    typeof err.stack === 'string' &&
    err.stack.includes('node:_http_server')

  const metadata = {
    path: observedPathname(request.path),
    method: request.method,
    routerKind: context.routerKind,
    routePath: context.routePath,
    routeType: context.routeType,
    renderSource: context.renderSource,
  }

  if (isMalformedRouterStateHeader(error)) {
    captureWarning('web:request-error:bad-router-state', error, { metadata })
    return
  }

  if (isStreamTeardownRace || isClientDisconnect) {
    captureWarning(
      isStreamTeardownRace
        ? 'web:request-error:stream-teardown'
        : 'web:request-error:client-disconnect',
      error,
      { metadata },
    )
    return
  }

  captureError('web:request-error', error, { metadata })
}
