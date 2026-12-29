import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import type { AssetRegisterReply, ServiceTypeReply } from '@uptimo/shared';
import { getConfig } from '../../../api.js';
import { http } from '../../../data/index.js';
import { todayIn } from '../settings-upkeep/roster-spec.js';
import { useMayKeepServices, useServiceLines, useServiceTypes } from './api.js';
import { contractOf, draftOfLine, renewDraft, type LineDraft } from './model.js';

/** What the machine page card has open: a new line, or a stored one being changed. */
export interface OpenLine {
  draft: LineDraft;
  line: AssetRegisterReply | null;
}

/** The form opened on a stored line, renewed when the nudge asked for it. */
export function openLine(
  line: AssetRegisterReply,
  lines: readonly AssetRegisterReply[],
  types: ReadonlyMap<string, ServiceTypeReply>,
  renewOn: string | null,
): OpenLine {
  const type = line.serviceTypeId ? types.get(line.serviceTypeId) : undefined;
  const machineIds = contractOf(line, lines)
    .map((l) => l.machineId ?? '')
    .filter(Boolean);
  const draft = draftOfLine(line, type, machineIds);
  return { line, draft: renewOn ? renewDraft(draft, line, renewOn) : draft };
}

/** Today in the plant's own zone, once the config is in. */
function usePlantToday(): string | null {
  const config = useQuery({ queryKey: ['config'], queryFn: getConfig });
  return config.data ? todayIn(config.data.timeZone) : null;
}

/** The plant's machines by code, for "+ add machines". */
function useMachineCodes(enabled: boolean) {
  return useQuery({
    queryKey: ['machines', 'services'],
    queryFn: async () =>
      (await http<{ items: { id: string; code: string }[] }>('/api/v1/machines')).items,
    enabled,
    retry: false,
  });
}

/**
 * Everything the machine page's Services card reads (ADR 0343), and the line it has open. A nudge in the Action Center
 * opens the card on its line with `?service=<line>&renew=1`; the address is cleaned once it has been read.
 */
export function useServicesCard(machineId: string) {
  const keep = useMayKeepServices();
  const lines = useServiceLines(keep.may, machineId);
  const types = useServiceTypes(keep.may);
  const machines = useMachineCodes(keep.may);
  const today = usePlantToday();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState<OpenLine | null>(null);
  const typeMap = useMemo(
    () => new Map((types.data ?? []).map((type) => [type.id, type])),
    [types.data],
  );
  const asked = params.get('service');
  useEffect(() => {
    if (!asked || !lines.data || !today) return;
    const line = lines.data.find((l) => l.id === asked);
    const renew = params.get('renew') === '1' ? today : null;
    if (line) setOpen(openLine(line, lines.data, typeMap, renew));
    const next = new URLSearchParams(params);
    next.delete('service');
    next.delete('renew');
    setParams(next, { replace: true });
  }, [asked, lines.data, today, typeMap, params, setParams]);
  return {
    lines: lines.data,
    types: types.data ?? [],
    machines: machines.data ?? [],
    today,
    typeMap,
    open,
    setOpen,
  };
}
