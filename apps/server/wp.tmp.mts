import pg from 'pg';
import { withTenant } from '/home/user/argus/apps/server/src/kernel/index.ts';
import { loadEngineData } from '/home/user/argus/apps/server/src/modules/analytics/load.ts';
import { dataStamp } from '/home/user/argus/apps/server/src/modules/analytics/served.ts';
import { readProfile } from '/home/user/argus/apps/server/src/modules/analytics/profile.ts';
import { searchFixes, comparePair } from '@uptimo/domain';
const pool = new pg.Pool({ connectionString: 'postgres://demo_owner@localhost:5433/loadfig' });
const t = (await pool.query('select id from tenant limit 1')).rows[0].id;
for (let i = 0; i < 4; i++) {
  await withTenant(pool, t, async (tx) => {
    let s = performance.now(); const st = await dataStamp(tx, t); const a = performance.now() - s;
    s = performance.now(); const d = await loadEngineData(tx, t); const b = performance.now() - s;
    s = performance.now(); searchFixes(d, { query: 'motor overheating', machineId: null }); const c = performance.now() - s;
    const p = await readProfile(tx, t);
    s = performance.now(); comparePair({ data: d, asOf: '2026-12-20', profile: p }, undefined); const e = performance.now() - s;
    console.log(`stamp ${a|0} load ${b|0} search ${c|0} compare-none ${e|0} tickets ${d.tickets.length} machines ${d.machines.length}`);
  });
}
await pool.end();
