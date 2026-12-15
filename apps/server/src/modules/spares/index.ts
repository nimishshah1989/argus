import type { Pool, PoolClient } from 'pg';
import { defineModule, withTenant } from '../../kernel/index.js';
import { dropStaleUploadBatches } from '../imports/index.js';
import { collectReportNames } from './queue.js';
import { STOCK_SOURCE } from './stock-file.js';
import { registerSparesRoutes } from './routes.js';
import type { Spare } from '@uptimo/shared';
import { listSpares } from './repo.js';
import { spareView } from './view.js';

/** For `pnpm spares:collect`: the spellings of the plant's old reports into the storekeeper's queue (ADR 0090). */
export const collectNamesFor = (
  pool: Pool,
  tenantId: string,
  apply: boolean,
): Promise<{ spellings: number; known: number; added: number }> =>
  withTenant(pool, tenantId, (client) => collectReportNames(client, tenantId, apply));

/** For retention: a stock file uploaded and never loaded since `before` is closed and emptied. */
export const dropStaleStockUploads = (
  tx: Pick<PoolClient, 'query'>,
  tenantId: string,
  before: Date,
): Promise<number> => dropStaleUploadBatches(tx, { tenantId, source: STOCK_SOURCE, before });

/** For the Audit pack (ADR 0145): the critical spares with their minimum and stock, as every reply shows a spare. */
export async function criticalSpares(tx: Parameters<typeof listSpares>[0]): Promise<Spare[]> {
  const rows = await listSpares(tx, { q: '', filter: 'critical', limit: 2000 });
  return rows.map(spareView);
}

/** Spares (ADR 0090): the pick list, the stock file in, the consumption file out, the queue and the critical list. */
export const sparesModule = defineModule({ name: 'spares', register: registerSparesRoutes });
