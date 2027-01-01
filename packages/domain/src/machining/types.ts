/**
 * Machining engine types (ADR 0490). Pure data: no I/O, no clock.
 * Units are millimetres, seconds and mm/min. Coordinates are program
 * coordinates (the active work offset) of the tool tip. Programmed points
 * are on the part outline; `Move` points are the tool centre after cutter
 * radius compensation.
 */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type Controller = 'mitsubishi-m80' | 'fanuc-0i';

/** One tool as the plant's tool library knows it. */
export interface ToolSpec {
  /** Pot / T number. */
  number: number;
  /** Cutting diameter (for a drill or tap, its nominal size). */
  diameter: number;
  /** Diameter at the very tip, when smaller (chamfer mill, engraver, spot drill). */
  tipDiameter?: number;
  /** Stick-out from the gauge line, used for clamp checks. */
  length?: number;
  /** Highest spindle speed the toolmaker allows. */
  maxRpm?: number;
  /** Thread pitch, for taps. */
  pitch?: number;
  name?: string;
}

/** A box on the table the tool must never enter (clamp, vice jaw, fixture). */
export interface Keepout {
  name: string;
  min: Vec3;
  max: Vec3;
}

/** The raw block, in program coordinates. */
export interface Stock {
  min: Vec3;
  max: Vec3;
}

export interface MachineSpec {
  controller: Controller;
  /** Rapid traverse rate, mm/min. */
  rapidRate: number;
  /** Seconds for one tool change (chip to chip). */
  toolChangeSeconds: number;
  maxRpm?: number;
  /** Axis travel in program coordinates (machine travel minus the work offset). */
  travel?: { x?: [number, number]; y?: [number, number]; z?: [number, number] };
  /** Where G28 sends each axis, in program coordinates. An axis left out stays where it is. */
  home: { x?: number; y?: number; z: number };
  /** Retract between pecks in G73 and clearance above the last peck in G83. */
  peckClearance: number;
  /**
   * How F is read in a tapping cycle under G94. 'per-minute' is feed in mm/min;
   * 'pitch' reads F as the thread pitch. Check the controller manual before changing.
   */
  tapFeed: 'per-minute' | 'pitch';
  /** Which way a G76 fine-boring bar shifts off the wall (a machine parameter). Default +X, with a notice. */
  boringShift?: 'x+' | 'x-' | 'y+' | 'y-';
}

export interface RunInput {
  program: string;
  machine: MachineSpec;
  tools: ToolSpec[];
  /** Cutter radius in each D register; convert a controller's diameter values before passing them. */
  dRegisters?: Record<number, number>;
  stock?: Stock;
  keepouts?: Keepout[];
  /** Height-map cell size for the stock, mm, kept to 0.1-10. Default 1. */
  cell?: number;
}

export type MoveKind = 'rapid' | 'feed' | 'dwell' | 'toolChange';

export interface Move {
  kind: MoveKind;
  from: Vec3;
  to: Vec3;
  seconds: number;
  /** Zero-based line number in the program text. */
  line: number;
  tool: number;
  spindle: number;
  /** mm/min for feed moves, rapid rate for rapids, 0 otherwise. */
  feed: number;
  /** The nearest "(--- name ---)" heading above this move. */
  operation: string;
}

export type FindingLevel = 'error' | 'warning' | 'notice';

export interface Finding {
  level: FindingLevel;
  code: string;
  line: number;
  message: string;
}

export interface Stop {
  line: number;
  code: 'M00' | 'M01' | 'M30' | 'M02';
  /** The comment on the stop line or the line above it, if any. */
  note?: string;
}

export interface ToolTime {
  tool: number;
  cutting: number;
  moving: number;
  changing: number;
  total: number;
}

export interface RunResult {
  moves: Move[];
  findings: Finding[];
  stops: Stop[];
  times: ToolTime[];
  totalSeconds: number;
}
