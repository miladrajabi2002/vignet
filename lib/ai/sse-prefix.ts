/**
 * Put one SSE event in front of a chat stream. Used for the transcript of a
 * voice question: a header would carry ~6 bytes per Persian letter and can
 * overflow a proxy's header buffer, an event cannot.
 */
export function prefixSseEvent(stream: ReadableStream<Uint8Array>, event: Record<string, unknown>): ReadableStream<Uint8Array> {
  const first = new TextEncoder().encode(`data: ${JSON.stringify(event)}\n\n`)
  const reader = stream.getReader()
  let sentFirst = false
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (!sentFirst) {
        sentFirst = true
        controller.enqueue(first)
        return
      }
      const { done, value } = await reader.read()
      if (done) controller.close()
      else controller.enqueue(value)
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
}
