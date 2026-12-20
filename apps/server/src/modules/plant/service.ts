import { createHash } from 'node:crypto';
import type { Pool } from 'pg';
import {
  auditFormsSchema,
  severityMatrixSchema,
  type DocHead,
  type SeverityMatrix,
} from '@uptimo/shared';
import { configParts, withTenant } from '../../kernel/index.js';
import { listPeople, tenantInfo } from '../identity/index.js';
import { loadPlantRows } from './repo/config.js';
import { setting } from './repo/reads.js';

export interface ConfigPayload {
  features: Record<string, boolean>;
  language: string;
  timeZone: string;
  lists: Record<string, unknown[]>;
  segments: unknown[];
  groups: unknown[];
  machines: unknown[];
  people: unknown[];
  shifts: unknown[];
  severityMatrix: SeverityMatrix;
  /** The plant's Gujarati laid over the bundled catalogue (setting `i18n.overrides`). */
  i18nOverrides: Record<string, string>;
  /** Each register's document number and title (setting `audit.forms`); absent when none is set. */
  docHeads?: Record<string, DocHead>;
}

/** The document number and title of each register that has one, from the stored `audit.forms` value. */
export function docHeadsOf(stored: unknown): Record<string, DocHead> | undefined {
  const forms = auditFormsSchema.safeParse(stored ?? {});
  if (!forms.success) return undefined;
  const out: Record<string, DocHead> = {};
  for (const [id, form] of Object.entries(forms.data)) {
    const head: DocHead = {
      ...(form?.formNo ? { formNo: form.formNo } : {}),
      ...(form?.title ? { title: form.title } : {}),
    };
    if (Object.keys(head).length > 0) out[id] = head;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/**
 * The `enforcePasswordChange` switch of the `features` setting, off unless the plant turns it on: a login with a
 * temporary password then reaches nothing but the password screens. Off by default because the web has no
 * change-password step yet and the seeded logins would be locked out.
 */
export async function passwordChangeEnforced(pool: Pool, tenantId: string): Promise<boolean> {
  const features = await withTenant(pool, tenantId, (tx) => setting(tx, tenantId, 'features'));
  return (features as Record<string, unknown> | undefined)?.enforcePasswordChange === true;
}

export function fingerprint(payload: unknown): string {
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex').slice(0, 12);
}

function listItem(row: Record<string, unknown>) {
  return {
    id: row.id,
    list: row.list,
    code: row.code,
    label: row.label,
    labelGu: row.label_gu,
    labelHi: row.label_hi,
    sort: row.sort,
    active: row.active,
    isVendor: row.is_vendor,
    pausesSla: row.pauses_sla,
    tag: row.tag,
  };
}

function docHeadsPart(settings: readonly { key: string; value: unknown }[]): {
  docHeads?: Record<string, DocHead>;
} {
  const docHeads = docHeadsOf(settings.find((row) => row.key === 'audit.forms')?.value);
  return docHeads ? { docHeads } : {};
}

export async function loadConfig(
  pool: Pool,
  tenantId: string,
): Promise<ConfigPayload & Record<string, unknown>> {
  return withTenant(pool, tenantId, async (client) => {
    const plant = await loadPlantRows(client);
    const people = await listPeople(client);
    const tenant = await tenantInfo(client, tenantId);
    const byList: Record<string, unknown[]> = {};
    for (const row of plant.lists) {
      (byList[row.list as string] ??= []).push(listItem(row));
    }
    const features = (plant.settings.find((row) => row.key === 'features')?.value ?? {
      general: true,
      pause: true,
    }) as Record<string, boolean>;

    // Load severity matrix - default is built in if missing
    const severityMatrixRow = plant.settings.find((row) => row.key === 'severity_matrix');
    const severityMatrix = severityMatrixRow
      ? severityMatrixSchema.parse(severityMatrixRow.value)
      : {
          default: {
            A: { stopped: 'S1' as const, support: 'S2' as const },
            B: { stopped: 'S2' as const, support: 'S3' as const },
            C: { stopped: 'S3' as const, support: 'S4' as const },
          },
          workRequest: 'S4' as const,
          urgentWorkRequest: 'S3' as const,
        };

    return {
      features,
      language: tenant.language,
      timeZone: tenant.time_zone,
      lists: byList,
      segments: plant.segments,
      groups: plant.groups,
      machines: plant.machines,
      people,
      shifts: plant.shifts,
      severityMatrix,
      i18nOverrides: (plant.settings.find((row) => row.key === 'i18n.overrides')?.value ??
        {}) as Record<string, string>,
      ...docHeadsPart(plant.settings),
      ...(await configParts(client, tenantId)),
    };
  });
}
