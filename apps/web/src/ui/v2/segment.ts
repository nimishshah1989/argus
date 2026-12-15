/** The machine segments, each with one fixed colour on every screen (ADR 0036 R23). Never good or bad. */
export const SEGMENTS = ['cnc', 'conv', 'process', 'robot', 'util', 'dg'] as const;
export type SegmentKey = (typeof SEGMENTS)[number];

const BY_NAME: Record<string, SegmentKey> = {
  cnc: 'cnc',
  conventional: 'conv',
  process: 'process',
  robot: 'robot',
  robots: 'robot',
  utility: 'util',
  utilities: 'util',
  dg: 'dg',
};

/**
 * A machine's segment from its type or category name, ignoring case, surrounding space and a trailing
 * "machine(s)" / "set(s)": CNC → cnc, Conventional → conv, Process → process, Robot(s) → robot,
 * Utility / Utilities → util, DG / DG Sets → dg. Anything else (or empty) → undefined.
 */
export function segmentKey(name: string | null | undefined): SegmentKey | undefined {
  const base = (name ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+(machines?|sets?)$/, '');
  return Object.hasOwn(BY_NAME, base) ? BY_NAME[base] : undefined;
}

/** The segment's colour token: `var(--color-v2-seg-<key>)` (tokens in `ui/tokens.css`). */
export function segmentVar(key: SegmentKey): string {
  return `var(--color-v2-seg-${key})`;
}

/**
 * The machine kinds (ADR 0150), each with its own icon and colour on every chip, table edge and chart: turning
 * (turning centre, VTL, turn-mill, sliding head), VMC (vertical and double-column machining, CAM profile), HMC,
 * grinding, conventional, process (washing, blasting, marking, deburring, testing), utility (the plant's air and
 * power services, `UTILITY_WORDS`), DG, robot, and other for anything none of these names.
 */
export const MACHINE_KINDS = [
  'turning',
  'vmc',
  'hmc',
  'grinding',
  'conventional',
  'process',
  'utility',
  'dg',
  'robot',
  'other',
] as const;
export type MachineKind = (typeof MACHINE_KINDS)[number];

/** Words in a register category, checked in this order: the first that matches names the kind. */
const KIND_WORDS: readonly [RegExp, MachineKind][] = [
  [/\brobot/, 'robot'],
  [/\bgrind/, 'grinding'],
  [/\bhorizontal machining|\bhmc\b/, 'hmc'],
  [/\bmachining cent|\bvmc\b|\bdouble column|\bcam profile|\bmilling/, 'vmc'],
  [/\bturn|\bvtl\b|\bsliding head|\bcnc lathe/, 'turning'],
  [/\bdiesel|\bgenerator|\bdg\b|\bdg set/, 'dg'],
  [
    /\bwash|\bblast|\bmarking|\bdeburr|\bpolish|\btest|\bspray|\bpaint|\bheat treat|\boven|\bfurnace/,
    'process',
  ],
  [
    /\blathe|\bdrill|saw|\bpress|\bbroach|\bcutting|\bshaper|\bslotting|\bconventional/,
    'conventional',
  ],
];

/**
 * The register words that make a machine a utility, one per entry. They only choose its icon and colour; whether a
 * machine is hidden or counted is its group's own flag, never its name (tools/no-utility-guess.test.ts).
 */
const UTILITY_WORDS: readonly string[] = [
  'compressor',
  'dryer',
  'receiver',
  'air tank',
  'stabiliser',
  'stabilizer',
  'ups',
  'chiller',
  'cooling tower',
];

/** The segment a kind falls back to when only the segment is known. */
const SEGMENT_KIND: Record<SegmentKey, MachineKind> = {
  cnc: 'other',
  conv: 'conventional',
  process: 'process',
  robot: 'robot',
  util: 'utility',
  dg: 'dg',
};

/** Code prefixes common on shop floors, read only when a chip knows no category (TC-12, VC-58, HMC-03, GRD-2...). */
const CODE_PREFIX: Record<string, MachineKind> = {
  tc: 'turning',
  vtl: 'turning',
  tmc: 'turning',
  vc: 'vmc',
  vmc: 'vmc',
  dcmc: 'vmc',
  hmc: 'hmc',
  hc: 'hmc',
  grd: 'grinding',
  dg: 'dg',
  comp: 'utility',
  dryer: 'utility',
  ups: 'utility',
  robot: 'robot',
  lathe: 'conventional',
  drill: 'conventional',
  laser: 'process',
  mark: 'process',
  stabilizer: 'utility',
};

/** The kind a register category names, or undefined when no rule names it. */
function kindOfCategory(words: string): MachineKind | undefined {
  if (words === '') return undefined;
  // A utility's words are read after DG's and before process's (an air tank is never a "test" rig).
  const isUtility = UTILITY_WORDS.some((w) => new RegExp(`\\b${w}\\b`).test(words));
  for (const [pattern, kind] of KIND_WORDS) {
    if (kind === 'process' && isUtility) return 'utility';
    if (pattern.test(words)) return kind;
  }
  if (isUtility) return 'utility';
  const bySegment = segmentKey(words);
  return bySegment ? SEGMENT_KIND[bySegment] : undefined;
}

/**
 * A machine's kind from what the screen knows of it: its register category first, then its segment, then its code's
 * letters. A CNC machine with a category no rule names is `other` (the plain gear), never a guess.
 */
export function machineKind({
  category,
  seg,
  code,
}: {
  category?: string | null;
  seg?: SegmentKey;
  code?: string | null;
}): MachineKind {
  const byCategory = kindOfCategory((category ?? '').trim().toLowerCase());
  if (byCategory) return byCategory;
  if (seg && seg !== 'cnc') return SEGMENT_KIND[seg];
  const prefix = /^[a-z]+/i.exec((code ?? '').trim())?.[0]?.toLowerCase();
  if (prefix && Object.hasOwn(CODE_PREFIX, prefix)) return CODE_PREFIX[prefix]!;
  return 'other';
}

/** A kind's colour token: `var(--color-v2-kind-<kind>)`. */
export function kindVar(kind: MachineKind): string {
  return `var(--color-v2-kind-${kind})`;
}
