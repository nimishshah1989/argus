import type { PmChecklistItem } from '@uptimo/shared/pm';

/**
 * The plant's PM report tool (`pm_report_tool.html`, form CE-MTN-F-10) as data (ADR 0275). The tool is one HTML page
 * whose script holds `REF = {...}`: per machine type the form's numbered points in their sections and the readings
 * taken at their points, and the machines with their type. Only those two parts are read. The tool also lists staff
 * and serial numbers; they are never read, so they cannot reach the database or a log.
 */

/** A section of a type's form: its name and the numbered points `[n, text]`. */
interface RawSection {
  name: string;
  items: [number, string][];
}
/** One reading point: its number, name and the fields read there. */
interface RawMeasure {
  no: number;
  label: string;
  fields: { id: string; label: string }[];
}
interface RawType {
  title: string;
  sections: RawSection[];
  meas?: RawMeasure[];
}

export interface ToolkitType {
  /** The tool's short code (`TC`, `VC`, `GRD`...). */
  code: string;
  /** The machine type's name on the form (`Turning Center`). */
  title: string;
  items: PmChecklistItem[];
}

export interface PmToolkit {
  types: ToolkitType[];
  /** Each machine's code as the tool spells it, and its form's type code. */
  machines: { code: string; type: string }[];
}

/** Where the readings sit on the form, after the ticked sections. */
export const READINGS_SECTION = 'Measurements';

/** The `REF = {...}` object of the page, read as JSON from its first brace to the brace that closes it. */
function refObject(html: string): unknown {
  const at = html.search(/REF\s*=\s*\{/);
  if (at < 0) throw new Error('pm-toolkit: the page has no REF object');
  const start = html.indexOf('{', at);
  let depth = 0;
  let inString = false;
  for (let i = start; i < html.length; i += 1) {
    const c = html[i];
    if (inString) {
      if (c === '\\') i += 1;
      else if (c === '"') inString = false;
    } else if (c === '"') inString = true;
    else if (c === '{') depth += 1;
    else if (c === '}' && (depth -= 1) === 0) return JSON.parse(html.slice(start, i + 1));
  }
  throw new Error('pm-toolkit: the REF object never closes');
}

/** One type's form as checklist items: every point a tick with its text, then the readings in millimetres. */
export function typeItems(raw: RawType): PmChecklistItem[] {
  const ticks: PmChecklistItem[] = raw.sections.flatMap((section) =>
    section.items.map(([n, text]) => ({
      id: String(n),
      kind: 'tick' as const,
      point: n,
      label: text.trim().slice(0, 200),
      section: section.name.trim().slice(0, 60),
    })),
  );
  const readings: PmChecklistItem[] = (raw.meas ?? []).flatMap((measure) =>
    measure.fields.map((field) => ({
      id: `${measure.no}.${field.id}`,
      kind: 'reading' as const,
      point: measure.no,
      metric: field.id,
      label: `${measure.label}: ${field.label}`.slice(0, 120),
      unit: 'mm' as const,
      section: READINGS_SECTION,
    })),
  );
  return [...ticks, ...readings];
}

/** The tool's forms and machine list; throws on a page that is not the tool. */
export function parsePmToolkit(html: string): PmToolkit {
  const ref = refObject(html) as {
    types?: Record<string, RawType>;
    machines?: { id?: unknown; t?: unknown }[];
  };
  if (!ref.types || !Array.isArray(ref.machines))
    throw new Error('pm-toolkit: REF has no types or machines');
  const types = Object.entries(ref.types).map(([code, raw]) => ({
    code,
    title: raw.title,
    items: typeItems(raw),
  }));
  const machines = ref.machines
    .filter((m) => typeof m.id === 'string' && typeof m.t === 'string')
    .map((m) => ({ code: (m.id as string).trim(), type: m.t as string }));
  return { types, machines };
}
