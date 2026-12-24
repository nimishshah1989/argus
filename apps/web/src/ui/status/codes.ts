import type { StatusDef } from './index.js';
import { CircleCheck, CircleHelp, Minus, ShieldCheck } from '../icon.js';

/**
 * Who stands behind one part or fault code (ADR 0330 point 7): green a person checked it, blue the app is sure and
 * nobody has checked, amber only the app's suggestion, grey blank. The word always shows beside the colour.
 */
export const codes = {
  checked: { tone: 'ok', icon: CircleCheck, label: 'faultCodes.state.checked' },
  sure: { tone: 'info', icon: ShieldCheck, label: 'faultCodes.state.sure' },
  suggestion: { tone: 'warning', icon: CircleHelp, label: 'faultCodes.state.suggestion' },
  blank: { tone: 'muted', icon: Minus, label: 'faultCodes.state.blank' },
} satisfies Record<string, StatusDef>;
