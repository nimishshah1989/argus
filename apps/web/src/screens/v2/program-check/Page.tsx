/* eslint-disable i18next/no-literal-string -- query keys, routes and option values only; every visible word goes through t() */
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams } from 'react-router-dom';
import { runProgram, type Controller, type RunResult } from '@uptimo/domain/machining';
import { getBrand, getMe } from '../../../api.js';
import { BackButton } from '../../../ui/v2/back-button.js';
import { EntityShell, WhoContext } from '../entity/EntityShell.js';
import { useNav } from '../nav.js';
import { capacityKey, getCapacity } from '../capacity/api.js';
import { BlockPanel, MachinePanel, ProgramPanel, ToolsTable, type BlockText } from './Inputs.js';
import { Results } from './Results.js';
import {
  factsOf,
  mergeTools,
  runInputOf,
  toolsOf,
  type Block,
  type CheckForm,
  type ToolRow,
} from './model.js';
import './program-check.css';

/** The machine page this check belongs to. */
export const machinePath = (id: string): string => `/analytics/machines/${encodeURIComponent(id)}`;
export const programCheckPath = (id: string): string => `${machinePath(id)}/program`;

const EMPTY_BLOCK: BlockText = { x0: '', x1: '', y0: '', y1: '', z0: '', z1: '' };

function blockOf(b: BlockText): Block | null {
  const n = (s: string) => (s.trim() === '' ? NaN : Number(s));
  const values = [b.x0, b.x1, b.y0, b.y1, b.z0, b.z1].map(n);
  if (values.some((v) => !Number.isFinite(v))) return null;
  const [x0, x1, y0, y1, z0, z1] = values as [number, number, number, number, number, number];
  return { x: [x0, x1], y: [y0, y1], z: [z0, z1] };
}

export interface Settings {
  controller: Controller;
  tapFeed: 'per-minute' | 'pitch';
  rapid: string;
  toolChange: string;
}

const START: Settings = {
  controller: 'mitsubishi-m80',
  tapFeed: 'per-minute',
  rapid: '24',
  toolChange: '6',
};

const positive = (s: string, fallback: number) => {
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? v : fallback;
};

function formOf(
  program: string,
  settings: Settings,
  tools: ToolRow[],
  block: BlockText,
): CheckForm {
  return {
    program,
    controller: settings.controller,
    tapFeed: settings.tapFeed,
    rapidRate: positive(settings.rapid, 24) * 1000,
    toolChangeSeconds: positive(settings.toolChange, 6),
    tools,
    block: blockOf(block),
  };
}

function CheckBody({ machineId }: { machineId: string }) {
  const capacity = useQuery({
    queryKey: capacityKey(3),
    queryFn: () => getCapacity(3),
    retry: false,
  });
  const facts = factsOf(capacity.data, machineId);
  const [program, setProgram] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings>(START);
  const [tools, setTools] = useState<ToolRow[]>([]);
  const [block, setBlock] = useState<BlockText>(EMPTY_BLOCK);
  const [done, setDone] = useState<{ result: RunResult; form: CheckForm } | null>(null);
  const form = useMemo(
    () => formOf(program, settings, tools, block),
    [program, settings, tools, block],
  );
  const onProgram = (text: string, name: string | null) => {
    setProgram(text);
    setFileName(name);
    setTools((kept) => mergeTools(toolsOf(text), kept));
  };
  const check = () => setDone({ result: runProgram(runInputOf(form, facts)), form });
  return (
    <>
      <BackButton home={machinePath(machineId)} />
      <ProgramPanel
        program={program}
        fileName={fileName}
        checked={done !== null}
        stale={done !== null && done.form !== form}
        onProgram={onProgram}
        onCheck={check}
      />
      <div className="v2-pc-pair">
        <MachinePanel facts={facts} settings={settings} onSettings={setSettings} />
        <BlockPanel block={block} onBlock={setBlock} />
      </div>
      {program.trim() ? (
        <div className="v2-pc-all">
          <ToolsTable tools={tools} onTools={setTools} />
        </div>
      ) : null}
      {done ? <Results result={done.result} form={done.form} facts={facts} /> : null}
    </>
  );
}

/** `/analytics/machines/:id/program`: check a CNC program for this machine (ADR 0491). */
export function ProgramCheckRoute() {
  const { t } = useTranslation();
  const { id = '' } = useParams();
  const role = useQuery({ queryKey: ['me'], queryFn: getMe }).data?.user.role;
  const brand = useQuery({ queryKey: ['brand'], queryFn: getBrand }).data?.company;
  const nav = useNav('machines', role);
  const capacity = useQuery({
    queryKey: capacityKey(3),
    queryFn: () => getCapacity(3),
    retry: false,
  });
  const code = factsOf(capacity.data, id)?.code ?? '';
  return (
    <WhoContext.Provider
      value={{ role, company: brand || t('analytics.title'), section: 'machines' }}
    >
      <EntityShell nav={nav} title={code ? t('program.title', { code }) : t('program.open')}>
        <CheckBody machineId={id} />
      </EntityShell>
    </WhoContext.Provider>
  );
}
