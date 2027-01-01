/**
 * Programmed path: what the program asks for before cutter radius compensation.
 * The interpreter writes these; comp.ts turns them into tool-centre moves.
 */
import type { Vec3 } from './types.js';

export type CompSide = 'left' | 'right';

export interface Motion {
  kind: 'rapid' | 'feed' | 'dwell' | 'toolChange';
  from: Vec3;
  to: Vec3;
  /** Set for G02/G03. */
  arc?: { centre: { x: number; y: number }; cw: boolean };
  /** mm/min for feed, 0 for the rest. */
  feed: number;
  /** For dwell and tool change. */
  seconds?: number;
  line: number;
  tool: number;
  spindle: number;
  operation: string;
  /** Radius compensation: 'start' = this move turns it on, 'on' = active, 'end' = this move cancels it. */
  comp?: { side: CompSide; radius: number; phase: 'start' | 'on' | 'end' };
}
