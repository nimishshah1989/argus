/**
 * The alarm an open app plays while an emergency waits for this person's answer (ADR 0185): a loud two-tone siren
 * from Web Audio and a long vibration, repeated until stopped. Browsers start sound only after the person has touched
 * the page once, so the first touch anywhere in the app primes it (`primeOnFirstTouch`); a page that was never
 * touched shows "tap for sound" instead (`audible()` is false). A locked phone gets only the push and its own sound.
 */
type Ctx = AudioContext;

let context: Ctx | null = null;

function audio(): Ctx | null {
  if (typeof window === 'undefined') return null;
  const Maker =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Maker) return null;
  context ??= new Maker();
  return context;
}

/** Wakes the sound up; must run inside a touch or click. */
export function prime(): void {
  const ctx = audio();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}

/** Primes sound on the first touch of the app, so a later alarm can sound without one. */
export function primeOnFirstTouch(): () => void {
  const once = () => prime();
  document.addEventListener('pointerdown', once, { once: true, capture: true });
  return () => document.removeEventListener('pointerdown', once, { capture: true });
}

export const audible = (): boolean => audio()?.state === 'running';

const CYCLE_MS = 1200;
const TONES = [960, 640] as const;
const VIBRATE = [600, 200, 600];

function siren(ctx: Ctx): void {
  const start = ctx.currentTime;
  TONES.forEach((hz, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = hz;
    gain.gain.setValueAtTime(0.0001, start + i * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.6, start + i * 0.5 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + i * 0.5 + 0.45);
    osc.connect(gain).connect(ctx.destination);
    osc.start(start + i * 0.5);
    osc.stop(start + i * 0.5 + 0.5);
  });
}

/** Starts the siren and vibration; returns the stop. Safe where there is no sound or no vibration. */
export function startAlarm(): () => void {
  const ring = () => {
    const ctx = audio();
    if (ctx?.state === 'running') siren(ctx);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(VIBRATE);
  };
  ring();
  const timer = window.setInterval(ring, CYCLE_MS);
  return () => {
    window.clearInterval(timer);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(0);
  };
}
