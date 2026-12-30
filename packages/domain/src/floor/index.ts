/**
 * Floor Mode rules (ADR 0340): what a person's phone log says about now, and about a whole shift. Pure functions of
 * the log; the server reads it, this decides. A silent phone is a fact ("stopped reporting at 11:42"), never a charge:
 * a flat battery, no signal and a removed app look the same until the phone reports again.
 */
export * from './types.js';
export { floorNow, workingWindow, alertable, type FloorNow, type FloorNowInput } from './now.js';
export { shiftSummary, type Segment, type SegmentKind, type ShiftSummary } from './summary.js';
export { pickShift, plantDay, plantTime, shiftOn, type ShiftTimes } from './time.js';
export { floorDetailText } from './details.js';
