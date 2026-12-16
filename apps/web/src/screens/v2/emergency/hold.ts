import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { HOLD_MS } from './model.js';

/**
 * Press and hold: `done` runs once the button was held for `HOLD_MS` without letting go. A finger, a mouse or the
 * space/enter key all hold; letting go, sliding off or the page hiding cancels, and nothing is sent.
 */
export function useHold(done: () => void, disabled: boolean) {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  const stop = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    if (disabled || timer.current !== null) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      done();
    }, HOLD_MS);
  };
  useEffect(() => stop, []);
  const isKey = (e: KeyboardEvent) => e.key === ' ' || e.key === 'Enter';
  return {
    holding,
    handlers: {
      onPointerDown: start,
      onPointerUp: stop,
      onPointerLeave: stop,
      onPointerCancel: stop,
      onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault(),
      onKeyDown: (e: KeyboardEvent) => {
        if (isKey(e) && !e.repeat) {
          e.preventDefault();
          start();
        }
      },
      onKeyUp: (e: KeyboardEvent) => {
        if (isKey(e)) stop();
      },
    },
  };
}

/** The time now, read again every `ms`: for "open 2 min 10 s" and the 15 s "pressed by mistake" window. */
export function useNow(ms = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(timer);
  }, [ms]);
  return now;
}
