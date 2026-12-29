import { SERVICE_GROUPS, SERVICE_KIND_CHOICES, groupOfKind, type AssetKind } from '@uptimo/shared';
import { ensureServiceTypeDefaults, serviceRemindDays, settingsWriter } from '../../plant/index.js';
import { byCode, fold, plantStep, without } from './step-kit.js';

/** The Kind column's words, by the Services heading they name. */
const GROUP_BY_WORD = new Map(
  SERVICE_KIND_CHOICES.map((word, i) => [fold(word), SERVICE_GROUPS[i]!]),
);

/**
 * The services file (ADR 0343): one line per machine and type. A machine that already has a line of that type gets it
 * changed (the new start and months: a renewal), otherwise a new line is made. The reminder is the heading's own.
 */
export const services = plantStep(
  'settings/registers',
  async (tx) => {
    const machineByCode = byCode(await settingsWriter('machines').list(tx));
    const tenant = (await tx.query("SELECT current_setting('app.tenant_id') AS id")).rows[0] as {
      id: string;
    };
    await ensureServiceTypeDefaults(tx, { tenantId: tenant.id });
    const types = await settingsWriter('settings/service-types').list(tx);
    const lines = await settingsWriter('settings/registers').list(tx);
    const remind = await serviceRemindDays(tx);
    return (values) => {
      const machine = machineByCode.get(fold(values.machineCode));
      if (!machine)
        return `Machine "${values.machineCode}" is not set up yet. Load the Machines file first.`;
      const group = GROUP_BY_WORD.get(fold(values.group));
      if (!group) return `Kind must be one of: ${SERVICE_KIND_CHOICES.join(', ')}.`;
      const type = types.find(
        (t) => groupOfKind(t.kind as AssetKind) === group && fold(t.name) === fold(values.typeName),
      );
      if (!type)
        return `Type "${values.typeName}" is not set up under ${values.group}. Add it in Settings > Services first.`;
      const existing = lines
        .filter((line) => line.machineId === machine.id && line.serviceTypeId === type.id)
        .sort((a, b) => String(b.startsOn ?? '').localeCompare(String(a.startsOn ?? '')))[0];
      return {
        label: `${values.machineCode}: ${values.typeName}`,
        key: `${machine.id}/${type.id}`,
        names: ['machineId', 'serviceTypeId', 'kind'],
        existing,
        body: {
          ...without(values, 'machineCode', 'group', 'typeName'),
          kind: type.kind,
          machineId: machine.id,
          serviceTypeId: type.id,
          ...(existing ? {} : { leadDays: remind[group] }),
        },
      };
    };
  },
  { from: { machineId: 'machineCode', serviceTypeId: 'typeName', kind: 'group' } },
);
