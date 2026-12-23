import { FAULT_READER_VERSION, readFault, type ReadCode } from '@uptimo/domain/fault-codes';
import type { Glossary } from '@uptimo/domain/glossary';

/**
 * The part and fault codes the app stores for a report's words (ADR 0330): only the codes the reader is sure of,
 * marked as read by the app, with the reader's version. A reading with nothing sure in it stores no code but still
 * records the version, so the same reader does not read the row again.
 */
export interface StoredReading {
  system: string | null;
  part: string | null;
  fault: string | null;
  action: string | null;
  source: 'read' | null;
  version: number;
}

const sure = (code: ReadCode | null): string | null => (code?.sure ? code.code : null);

export function storedReading(
  problem: string | null,
  correctiveAction: string | null,
  glossary?: Glossary,
): StoredReading {
  const read = readFault(problem, correctiveAction, {}, glossary);
  const system = sure(read.system);
  const part = sure(read.item);
  const fault = sure(read.fault);
  // What was done is only worth keeping beside a sure place, part or fault: on its own it says nothing about the
  // machine. It is read from the technician's own action words, so it is stored as read.
  const anything = system !== null || part !== null || fault !== null;
  const action = anything ? (read.action?.code ?? null) : null;
  return {
    system,
    part,
    fault,
    action,
    source: anything ? 'read' : null,
    version: FAULT_READER_VERSION,
  };
}

/** The six insert values, in the order `code_system, code_part, code_fault, code_action, code_source, code_read_version`. */
export function readingCodeValues(reading: StoredReading): (string | number | null)[] {
  return [
    reading.system,
    reading.part,
    reading.fault,
    reading.action,
    reading.source,
    reading.version,
  ];
}
