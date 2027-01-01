/** Modal G codes and the code lists the interpreter knows. */
import { CYCLES } from './cycles.js';
import type { Stop } from './types.js';

export const KNOWN_G = new Set([
  0,
  1,
  2,
  3,
  4,
  17,
  20,
  21,
  28,
  40,
  41,
  42,
  43,
  49,
  54,
  55,
  56,
  57,
  58,
  59,
  80,
  90,
  91,
  94,
  95,
  98,
  99,
  ...CYCLES,
]);
export const KNOWN_M = new Set([0, 1, 2, 3, 4, 5, 6, 8, 9, 30]);
export const STOPS: [number, Stop['code']][] = [
  [30, 'M30'],
  [2, 'M02'],
  [0, 'M00'],
  [1, 'M01'],
];
export const AXES = ['x', 'y', 'z'] as const;

export interface Modes {
  absolute: boolean;
  scale: number;
  perRev: boolean;
  returnInitial: boolean;
}

/** G codes that only set a mode. */
export const MODAL: Record<number, (m: Modes) => void> = {
  20: (m) => (m.scale = 25.4),
  21: (m) => (m.scale = 1),
  90: (m) => (m.absolute = true),
  91: (m) => (m.absolute = false),
  94: (m) => (m.perRev = false),
  95: (m) => (m.perRev = true),
  98: (m) => (m.returnInitial = true),
  99: (m) => (m.returnInitial = false),
};
