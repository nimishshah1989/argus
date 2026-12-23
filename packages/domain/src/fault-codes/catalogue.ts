/**
 * The starting code lists for reading a breakdown: where on the machine (system), which part (item), what went
 * wrong (fault) and what the technician did (action). Written for CNC machine tools and the plant utilities around
 * them, from the plant's own breakdown history; not copied from any standard. A plant renames, adds or switches
 * codes off in Settings; these are only what a new plant starts with and what the reader keys on.
 *
 * Each code lists the words that point to it. Words are matched on the glossary-normalised text (lower case, every
 * known misspelling folded to its term) at the start of a word, so `leak` also finds "leakage". A word of several
 * parts must appear in that order with nothing between. Order matters: the first code whose word appears wins, so
 * specific codes come before general ones.
 */
export interface CodeEntry {
  readonly code: string;
  readonly label: string;
  readonly words: readonly string[];
  /** Words that point here only loosely ("clamp", "display"): a code read from one is a suggestion, never sure. */
  readonly loose: ReadonlySet<string>;
}

/** A `~` before a word marks it loose. */
const entry = (code: string, label: string, ...words: string[]): CodeEntry => {
  const listed = words
    .join('|')
    .split('|')
    .map((word) => word.trim());
  return {
    code,
    label,
    words: listed.map((word) => word.replace(/^~/, '')),
    loose: new Set(listed.filter((word) => word.startsWith('~')).map((word) => word.slice(1))),
  };
};

/** Where on the machine. Specific assemblies first; electrical, controls and "other" last. */
export const SYSTEMS: readonly CodeEntry[] = [
  entry(
    'ATC',
    'Tool changer (arm, magazine, tool clamp)',
    'atc|arm|magazine|~pot|tool change|tool clamp|tool declamp|tool unclamp|tool de clamp|tool stuck|tool pot|tool pocket|drawbar|draw bar|~m6|~m06',
  ),
  entry('APC', 'Pallet changer', 'apc|pallet'),
  entry(
    'TUR',
    'Turret and live tool',
    'turret|live tool|centre right|center right|centre height|center height',
  ),
  entry(
    'RT',
    'Rotary table, 4th axis, angular head',
    'angular hand|angle hand|angle head|rotary unit|rotary table|rotary clamp|rotary enable|rotary installation|rotary issue|rotary not|rotary checking|4th|fourth|angular head|tilting|~b axis|rotary',
  ),
  entry(
    'CHK',
    'Chuck, tailstock and work clamping',
    'chuck|collet|jaw|tailstock|tail stock|quill|~fixture|foot switch|foot pedal',
  ),
  entry('SPN', 'Spindle', 'spindle|work head'),
  entry('COO', 'Coolant and through-coolant', 'coolant|cts|through coolant|~nozzle|~water'),
  entry('LUB', 'Lubrication', 'lubrication|lube|lub|grease|spindle oil|~oil flow'),
  entry('HYD', 'Hydraulics', 'hydraulic|hyd'),
  entry('PNU', 'Air and pneumatics', 'air|pneumatic|frl'),
  entry('CHP', 'Chip conveyor and chips', 'conveyor|convery|convrey|chip|screw conveyor'),
  entry(
    'AX',
    'Axes, slides and geometry',
    'x axis|y axis|z axis|x-axis|y-axis|z-axis|~axis|servo|ball screw|ballscrew|overtravel|over travel|geometry|taper|backlash|~home position|~reference|~homing|fssb',
  ),
  entry('DOOR', 'Doors, guards and covers', 'door|guard|guarding|~cover|bellow|~glass'),
  entry('LGT', 'Lights', 'light|lamp|tube light|~led'),
  entry(
    'CNC',
    'Controller, panel buttons and program',
    '~display|~screen|mpg|hand wheel|handle wheel|push button|key switch|feed switch|~parameter|~program|~plc|~m code|~m-code|machine lock|cycle start|mode selection|feedrate|feed rate|feed button|data protect',
  ),
  entry(
    'ELE',
    'Electrical power and panel',
    // Words that place a fault on a machine's own electrics; nothing here hides or groups machines by name.
    '~panel|relay|contactor|fuse|mccb|mcb|~phase|~voltage|~volt|~fluctuation|~power|ssr|~emergency',
    'stabilizer',
    'transformer',
    '~cooling fan|~fan',
  ),
  entry(
    'OTH',
    'Other (bar feeder, pumps, utilities)',
    'kmt|water jet|bar feeder|ber feeder|~dg|hoist|crane',
    'compressor',
    'chiller',
  ),
];

/** Which part. Read from the corrective action first, where the part replaced or set is usually named. */
export const ITEMS: readonly CodeEntry[] = [
  entry('BATTERY', 'Battery', 'battery'),
  entry('BRAKE', 'Brake', 'brake|break liner'),
  entry('BEARING', 'Bearing', 'bearing'),
  entry('BELT', 'Belt or pulley', 'belt|pulley|pully|puli'),
  entry('CHAIN', 'Chain', 'chain'),
  entry('COUPLING', 'Coupling', 'coupling'),
  entry('ENCODER', 'Encoder', 'encoder'),
  entry('FAN', 'Fan', 'fan'),
  entry('DRIVE', 'Drive or amplifier', '~drive|amplifier|power module'),
  entry(
    'SENSOR',
    'Sensor, proximity or limit switch',
    'proximity|~prox|sensor|limit switch|pressure switch|reed switch|readswitch|~dog|~dogs',
  ),
  entry('VALVE', 'Valve or solenoid coil', 'solenoid|valve|~coil|nrv'),
  entry('CYL', 'Cylinder', 'cylinder'),
  entry('SEAL', 'Seal or O-ring', 'seal|o-ring|oring|o ring|dabi'),
  entry('PUMP', 'Pump', 'pump'),
  entry('FILTER', 'Filter', 'filter'),
  entry('RELAY', 'Relay or contactor', 'relay|contactor|ssr'),
  entry('FUSE', 'Fuse or MCB', 'fuse|mccb|mcb'),
  entry('GAUGE', 'Gauge', 'gauge'),
  entry('PIPE', 'Pipe, hose or fitting', 'pipe|hose|~fitting|~connector|~union|~rotary joint'),
  entry(
    'SWITCH',
    'Button, switch or hand wheel',
    'push button|~button|key switch|feed switch|~switch|mpg|hand wheel|handle wheel',
  ),
  entry('CABLE', 'Cable or wire', 'cable|~wire|wiring'),
  entry('LAMP', 'Lamp', 'lamp|~light'),
  entry('MOTOR', 'Motor', 'motor'),
  entry('BOLT', 'Bolt, nut or mounting', 'bolt|~nut|~mounting'),
  entry('ARM', 'Tool-change arm', '~arm'),
  entry('PARAM', 'Parameter or program', 'parameter|program|~m code|~m-code|~plc'),
];

/**
 * What went wrong. Tested in this order, so a leak is a leak even when an alarm came with it, and a plain "alarm",
 * "stopped" or "problem" is only the answer when nothing more telling was written. "Alarm" and "not working" are one
 * code: on 150 hand-checked records people could not tell them apart either.
 */
export const FAULTS: readonly CodeEntry[] = [
  entry('PM', 'Planned maintenance logged as a breakdown', 'pm|preventive maintenance|preventive'),
  entry('CRASH', 'Crash or accident', 'accident|crash|collision'),
  entry(
    'OTHER',
    'Installation, relocation or other work',
    'installation|re-installation|reinstallation|shifting|resifting|resift|relocat',
  ),
  entry('LEAK', 'Leak', 'leakage|leak|oil leakage|bahar aave'),
  entry(
    'ACCUR',
    'Accuracy, taper or geometry off',
    'taper|tapper|teppar|runout|run out|repeatability|geometry|accuracy|centre right|center right|centre height|center height|backlash|~dimension',
  ),
  entry('HEAT', 'Overheating', 'heating|overheat|high temperature|~temperature|~thermal|~hot'),
  entry('NOISE', 'Noise or vibration', 'noise|vibration|~sound|humming'),
  entry(
    'STUCK',
    'Stuck, jammed or will not clamp',
    'stuck|jammed|jam|seized|seize|time out|timeout|out time',
  ),
  entry(
    'LOWP',
    'Low pressure, level or flow',
    'pressure low|low pressure|pressure down|pressure alarm|~pressure|low level|empty|not comes|not coming|no flow|~flow',
  ),
  entry('BROKEN', 'Broken or damaged', 'broken|~break|damage|demage|~short|~cut|burnt|~burn|~worn'),
  entry('LOOSE', 'Loose or fallen off', 'loose|fallen|~came out'),
  entry('STUCK', 'Stuck, jammed or will not clamp', '~clamp|~declamp|~unclamp|~lock'),
  entry(
    'POS',
    'Position, homing or indexing lost',
    '~position|~disturb|droop|droup|~home|homing|~origin|~index|~reference|overtravel|over travel|~not reach|~not in',
  ),
  entry(
    'NOWORK',
    'Stopped, alarm or not working',
    'not working|not work|stop|stopped|trip|~overload|~over load|~faulty|~abnormal|not on|~off|~failure|~fail|~problem|~issue|~not|~alarm|~error|~err',
  ),
];

/** What the technician did, read from the corrective action only. */
export const ACTIONS: readonly CodeEntry[] = [
  entry(
    'VENDOR',
    'Vendor or service engineer',
    'service engineer|engineer|vendor|warranty|cipl|outside',
  ),
  entry('RESET', 'Reset or restarted', 'manually|arm position|change the position'),
  entry('REPLACE', 'Replaced', 'replace|change|new|interchange'),
  entry('REPAIR', 'Repaired, welded or soldered', 'repair|weld|solder|resolder|rewind'),
  entry('TOPUP', 'Topped up oil or fluid', 'top up|topup|fill|filled|nakhyu'),
  entry('CLEAN', 'Cleaned or cleared', 'clean|scrap|remove scrap|clear'),
  entry('TIGHTEN', 'Tightened or fixed in place', 'tight|tighten|fix|fit|attach'),
  entry('PARAM', 'Parameter or program changed', 'parameter|program|m code|m-code|plc'),
  entry('ADJUST', 'Set or adjusted', 'set|adjust|align|alignment|geometry'),
  entry('RESET', 'Reset or restarted', 'reset|restart|power off|on off|release|recovery|manually'),
];

/**
 * Why it happened. Never read from the words (a cause is written plainly in about 7% of old reports); only a person
 * picks one at close-out, so these carry no words.
 */
export const CAUSES: readonly CodeEntry[] = [
  entry('WEAR', 'Worn out or old'),
  entry('DIRT', 'Dirt, chips or dust'),
  entry('LOOSE', 'Loose connection or fitting'),
  entry('LOWFLUID', 'Low oil, air or coolant'),
  entry('SETTING', 'Setting or adjustment drifted'),
  entry('OPERATOR', 'Operator or program mistake'),
  entry('CRASH', 'Crash damage'),
  entry('ELECTRIC', 'Short, burnt or cut wire'),
  entry('SUPPLY', 'Power or air supply'),
  entry('UNKNOWN', 'Not known'),
];

/** One list per code a report carries, by the name the report and the API use. */
export const CODE_LISTS = {
  system: SYSTEMS,
  part: ITEMS,
  fault: FAULTS,
  cause: CAUSES,
  action: ACTIONS,
} as const;
export type CodeKind = keyof typeof CODE_LISTS;

/** Whether `code` is one of the codes of that kind. */
export function isCode(kind: CodeKind, code: string): boolean {
  return CODE_LISTS[kind].some((entry) => entry.code === code);
}
