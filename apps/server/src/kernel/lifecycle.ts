/** The process events a server listens to; a test passes its own emitter. */
export interface ProcessLike {
  once(event: string, listener: (...args: unknown[]) => void): unknown;
  on(event: string, listener: (...args: unknown[]) => void): unknown;
  exit(code?: number): never | void;
}

type Write = (line: string) => void;
const toStderr: Write = (line) => console.error(line);

/**
 * An uncaught exception or rejection is logged as one JSON line at fatal level (60) before the process exits with 1.
 * Node's own crash output is plain text, which the CloudWatch error filter (`$.level >= 50`) never matches, so a crash
 * loop on the floor would otherwise raise no alarm. Docker restarts the container after the exit.
 */
export function logFatalErrors(proc: ProcessLike = process, write: Write = toStderr): void {
  const fatal = (kind: string) => (error: unknown) => {
    const err = error instanceof Error ? error : new Error(String(error));
    write(
      JSON.stringify({
        level: 60,
        time: Date.now(),
        msg: kind,
        error: err.message,
        stack: err.stack,
      }),
    );
    proc.exit(1);
  };
  proc.on('uncaughtException', fatal('uncaught exception'));
  proc.on('unhandledRejection', fatal('unhandled rejection'));
}

/**
 * On SIGTERM or SIGINT, runs `close` once (stop taking requests, let the ones in flight finish, stop the job queue,
 * close the pool), then exits 0. Node as a container's first process ignores SIGTERM without a handler, so `docker stop`
 * would wait its 10 s and kill the server mid-request. If closing takes longer than `graceMs`, the process exits 1.
 */
export function closeOnSignal(
  close: () => Promise<void>,
  proc: ProcessLike = process,
  graceMs = 8000,
  write: Write = toStderr,
): void {
  let closing = false;
  const stop = (signal: unknown) => {
    if (closing) return;
    closing = true;
    write(JSON.stringify({ level: 30, time: Date.now(), msg: 'shutting down', signal }));
    const timer = setTimeout(() => {
      write(JSON.stringify({ level: 50, time: Date.now(), msg: 'shutdown took too long' }));
      proc.exit(1);
    }, graceMs);
    timer.unref?.();
    close().then(
      () => {
        clearTimeout(timer);
        proc.exit(0);
      },
      (error: unknown) => {
        clearTimeout(timer);
        const message = error instanceof Error ? error.message : String(error);
        write(
          JSON.stringify({ level: 50, time: Date.now(), msg: 'shutdown failed', error: message }),
        );
        proc.exit(1);
      },
    );
  };
  for (const signal of ['SIGTERM', 'SIGINT']) proc.once(signal, () => stop(signal));
}
