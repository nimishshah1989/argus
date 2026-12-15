import { getToken } from './client.js';

/** How long to wait before opening a dropped stream again. */
const RETRY_MS = 5_000;

/**
 * A server-sent event stream read with the saved session (ADR 0128). `EventSource` cannot send the sign-in header,
 * so this reads the reply body itself. Each `data:` line goes to `onData`; `onLive` says whether the stream is open.
 * It opens again after a drop, and stops for good on a refusal or when the returned function is called.
 */
export function openStream(
  path: string,
  onData: (data: string) => void,
  onLive: (live: boolean) => void,
): () => void {
  let stopped = false;
  let controller: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const again = () => {
    onLive(false);
    if (!stopped) timer = setTimeout(() => void run(), RETRY_MS);
  };

  const run = async () => {
    controller = new AbortController();
    const token = getToken();
    try {
      const res = await fetch(path, {
        headers: token ? { authorization: `Bearer ${token}` } : {},
        signal: controller.signal,
      });
      if (res.status === 401 || res.status === 403) {
        onLive(false);
        return;
      }
      if (!res.ok || !res.body) return again();
      onLive(true);
      await readEvents(res.body, onData);
    } catch {
      // A dropped connection or an abort: `again` decides whether to open it once more.
    }
    again();
  };

  void run();
  return () => {
    stopped = true;
    clearTimeout(timer);
    controller?.abort();
  };
}

async function readEvents(body: ReadableStream<Uint8Array>, onData: (data: string) => void) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let end = buffer.indexOf('\n\n');
    while (end >= 0) {
      for (const line of buffer.slice(0, end).split('\n'))
        if (line.startsWith('data: ')) onData(line.slice(6));
      buffer = buffer.slice(end + 2);
      end = buffer.indexOf('\n\n');
    }
  }
}
