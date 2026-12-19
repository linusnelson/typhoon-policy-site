/** Server-sent events read from a fetch body. EventSource cannot send an
 *  Authorization header, so the stream is fetched with the bearer token and its
 *  `event:` / `data:` blocks are split here. Only what the API emits is handled:
 *  one `event` line and one `data` line per block, blocks separated by a blank line. */

export interface SseEvent {
  event: string;
  data: string;
}

/** Split complete blocks off the front of `buffer`; return them and the unfinished rest. */
export function takeEvents(buffer: string): { events: SseEvent[]; rest: string } {
  const normalized = buffer.replace(/\r\n?/g, "\n");
  const blocks = normalized.split("\n\n");
  const rest = blocks.pop() ?? "";
  const events: SseEvent[] = [];
  for (const block of blocks) {
    let event = "message";
    const data: string[] = [];
    for (const line of block.split("\n")) {
      if (line.startsWith(":")) continue; // comment / keep-alive
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (data.length || event !== "message") events.push({ event, data: data.join("\n") });
  }
  return { events, rest };
}

/** Read every event from a streamed body, calling `onEvent` as each arrives. */
export async function readEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (e: SseEvent) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    // stream: true holds back a multi-byte character split across chunks.
    const { events, rest } = takeEvents(buffer + decoder.decode(value, { stream: true }));
    buffer = rest;
    events.forEach(onEvent);
  }
  const { events } = takeEvents(buffer + decoder.decode() + "\n\n");
  events.forEach(onEvent);
}
