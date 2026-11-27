/**
 * Runs one request per item with a small concurrency cap and reports which
 * items succeeded. The selection bar uses it for actions that only exist as
 * single-item routes (resolve a conversation, move a contact's stage), so
 * each item keeps that route's side effects and workspace checks.
 */
export async function runEach<T>(
  items: readonly T[],
  task: (item: T) => Promise<boolean>,
  concurrency = 4,
): Promise<{ ok: T[]; failed: T[] }> {
  const ok: T[] = []
  const failed: T[] = []
  let cursor = 0
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++]
      try {
        if (await task(item)) ok.push(item)
        else failed.push(item)
      } catch {
        failed.push(item)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, worker))
  return { ok, failed }
}

/** `fetch` that resolves to `response.ok` with a JSON body. */
export function sendJson(url: string, method: string, body?: unknown) {
  return fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).then((response) => response.ok)
}
