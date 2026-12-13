import type { FiguresReply } from '@uptimo/shared/analytics';
import age from '../../../../fixtures/answer-key/a8-age.json' with { type: 'json' };
import footprint from '../../../../fixtures/answer-key/a7-footprint.json' with { type: 'json' };
import oem from '../../../../fixtures/answer-key/oem-analytics.json' with { type: 'json' };
import registers from '../../../../fixtures/answer-key/registers.json' with { type: 'json' };

/**
 * What the engine says for the Machines screens in the gallery: the frozen 11 November answer key, each file the value
 * of its figure, in the reply's own shape, so the gallery runs the same adapters the server's reply will.
 * The OEM figure is the platform's own page, reshaped the way the engine prints it (ADR 0051).
 */

const ready = (key: string, screen: string, value: unknown) => ({
  key,
  screen,
  owner: 39,
  status: 'ready' as const,
  value,
  drill: { type: 'machine' as const, ids: [] },
});

/** The engine's register pages hold no change-log table (it is its own figure); the platform's page printed one. */
function withoutChangeLog(key: typeof registers) {
  return {
    ...key,
    pages: key.pages.map((page) => ({
      ...page,
      tables: page.tables.filter((table) => table.title !== 'Cell / Location Change Log'),
    })),
  };
}

/**
 * The platform's OEM page as the engine prints it: the breakdown table's Cause is the cause a person decided (the
 * first row decided, the rest Not decided; the platform's drop-down and its keyword guesses are gone), and each row
 * carries its ticket so the cause button has one to save to.
 */
function oemAsPrinted(key: typeof oem) {
  return {
    ...key,
    pages: key.pages.map((page) => ({
      ...page,
      kpis: page.kpis.map((kpi) =>
        kpi.label === 'Inside warranty'
          ? { ...kpi, sub: '1 causes decided by people, 71 not decided' }
          : kpi.label === 'Downtime'
            ? { ...kpi, sub: '100% of the hours not decided yet' }
            : kpi,
      ),
      tables: page.tables.map((table) => {
        // The engine's Main cause is the decided cause with the most hours: Not decided here, blank with no hours.
        const main = table.header.indexOf('Main cause');
        const hours = table.header.indexOf('Hours');
        if (main >= 0)
          return {
            ...table,
            rows: table.rows.map((row) =>
              row.map((cell, c) =>
                c !== main ? cell : Number(row[hours] ?? 0) > 0 ? 'Not decided' : '',
              ),
            ),
          };
        const at = table.header.indexOf('Cause');
        if (at < 0) return table;
        const rows = table.rows.map((row, i) =>
          row.map((cell, c) => (c !== at ? cell : i === 0 ? 'OEM / build defect' : 'Not decided')),
        );
        return { ...table, rows, rowTicketIds: rows.map((_, i) => `gallery-ticket-${i}`) };
      }),
    })),
  };
}

/** The reply the gallery's Machines screens read. */
export function machinesReply(): FiguresReply {
  return {
    asOf: registers.asOf,
    excludedMachines: 0,
    rows: { machines: 0, moves: 0, tickets: 0, tasks: 0, reports: 0, people: 0 },
    profile: {} as FiguresReply['profile'],
    figures: [
      ready('registers', 'registers', withoutChangeLog(registers)),
      ready('a7-footprint', 'a7-footprint', footprint),
      ready('a8-age', 'a8-age', age),
      ready('oem-analytics', 'oem-analytics', oemAsPrinted(oem)),
    ],
  };
}
