import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { watchCredit } from '../src/modules/ai/credit-watch.js';
import { codeRows, codesAsked, codesIn, compareReaders } from '../src/modules/ai/manuals/codes.js';
import {
  chunksOf,
  fuse,
  pageCheck,
  questionInManualWords,
  textForVector,
} from '../src/modules/ai/manuals/library.js';
import { isRestricted } from '../src/modules/ai/manuals/safety.js';
import { AiProviderError, type AiProvider } from '../src/modules/ai/provider.js';
import { createSarvamChatProvider } from '../src/modules/ai/sarvam-chat.js';

/** The manual library's pure rules (ADR 0166). Every text here is made up: no manual text is ever in the repo. */

describe('codes in a manual', () => {
  it('finds signals, M codes, terminals and alarm numbers in one fixed form', () => {
    const text = '2105 PALLET CLAMP FAULT\nCheck X 07.4 and M86, then terminal XTB2B:14.';
    expect(codesIn(text)).toEqual(['2105', 'M86', 'X7.4', 'XTB2B:14']);
  });

  it('counts a code only the main reader saw as unsure, and ignores the second reader alone', () => {
    expect(compareReaders('X3.1 and X3.2 and M71', 'X3.1 and M71 and Y9.9')).toEqual({
      codes: ['M71', 'X3.1'],
      unsure: ['X3.2'],
    });
    expect(compareReaders('X3.1', null)).toEqual({ codes: ['X3.1'], unsure: [] });
  });

  it('cuts alarm rows and signal rows out of tables, and leaves other rows alone', () => {
    const md = [
      '| 2105 PALLET CLAMP FAULT (A4.2) | Clamp switch not made | Check the clamp switch |',
      '|---|---|---|',
      '| X7.4 | Pallet clamped | XTB2B:14 |',
      '| Item | Note |',
    ].join('\n');
    const rows = codeRows(md);
    expect(rows.map((r) => [r.kind, r.code, r.title])).toEqual([
      ['alarm', '2105', 'PALLET CLAMP FAULT'],
      ['signal', 'X7.4', 'Pallet clamped'],
    ]);
  });

  it('reads the codes a question asks about', () => {
    expect(codesAsked('alarm 2105 aaya, x7.4 check kiya')).toEqual(['X7.4', '2105']);
    expect(codesAsked('spindle is noisy')).toEqual([]);
  });
});

describe('the safety rule', () => {
  it('withholds a setting that turns a guard off', () => {
    expect(isRestricted('| K9 | 0 |\nbit 3  0 : door lock works 1 : door lock off')).toBe(true);
    expect(isRestricted('Keep relay K9.3 0 : check 1 : no check')).toBe(true);
    expect(isRestricted('To disable the door interlock, set the parameter to 1.')).toBe(true);
  });

  it('lets ordinary repair text through', () => {
    expect(isRestricted('Alarm 2105: the door is open. Close the door and press reset.')).toBe(
      false,
    );
    expect(isRestricted('Replace the clamp switch and check X7.4 turns on.')).toBe(false);
    expect(isRestricted('Alarm 2106: clamp bypass valve stuck. Clean the valve.')).toBe(false);
  });

  it('withholds a keep-relay bit that bypasses a check, and a row the maker keeps for itself', () => {
    expect(isRestricted('2107 PMC K5.2=1 (A20.1) Cause: 1. K5.2=1 Table lock bypass on')).toBe(
      true,
    );
    expect(isRestricted('2108 PMC K6.0=1 (A20.2) Cause: Reserved for manufacturer')).toBe(true);
  });

  it('marks such an alarm row withheld while its neighbours stay shown', () => {
    const chunks = chunksOf([
      {
        page: 3,
        body: [
          'MESSAGES',
          '| 2106 PLS. PRESS JOG +A BUTTON | Cause: 1. PRESS JOG +A BUTTON |',
          '| 2107 PMC K5.2=1 (A20.1) | Cause: 1. K5.2=1 Table lock bypass on |',
          '| 2108 PMC K6.0=1 (A20.2) | Cause: Reserved for manufacturer |',
        ].join('\n'),
      },
    ]);
    const alarms = chunks.filter((c) => c.kind === 'alarm');
    expect(alarms.map((c) => [c.code, c.restricted])).toEqual([
      ['2106', false],
      ['2107', true],
      ['2108', true],
    ]);
  });
});

describe('library rows', () => {
  it('makes passages and code rows, with withheld rows marked', () => {
    const chunks = chunksOf([
      { page: 1, body: 'PALLET CHANGER\n| 2105 PALLET CLAMP FAULT | Check the clamp switch |' },
      { page: 2, body: 'KEEP RELAYS\nTo disable the door interlock, set K9 bit 3 to 1.' },
    ]);
    expect(chunks.filter((c) => c.kind === 'alarm').map((c) => [c.page, c.code])).toEqual([
      [1, '2105'],
    ]);
    expect(chunks.filter((c) => c.restricted).map((c) => c.page)).toEqual([2]);
  });

  it('sends a scan to a person when the readers disagree or the reading is weak', () => {
    const scan = {
      kind: 'scan' as const,
      markdown: 'X3.1 X3.2',
      second: 'X3.1 X3.2',
      confidence: 0.9,
    };
    expect(pageCheck(scan).status).toBe('ok');
    expect(pageCheck({ ...scan, second: 'X3.1' })).toMatchObject({
      status: 'check',
      unsure: ['X3.2'],
    });
    expect(pageCheck({ ...scan, confidence: 0.4 }).status).toBe('check');
    expect(pageCheck({ ...scan, kind: 'text', second: null, confidence: null }).status).toBe('ok');
  });

  it('adds the plant word to a passage, and the manual word to a question', () => {
    const words = { 'knife arm': 'ATC arm' };
    expect(textForVector({ section: null, body: 'The knife arm stops.' }, words)).toBe(
      'The knife arm stops.\n(ATC arm)',
    );
    expect(textForVector({ section: null, body: 'The spindle stops.' }, words)).toBe(
      'The spindle stops.',
    );
    expect(questionInManualWords('ATC arm stuck', words)).toBe('ATC arm stuck knife arm');
  });

  it('puts code hits first, then merges word and meaning lists by rank', () => {
    expect(fuse({ byCode: ['c'], byWords: ['a', 'b'], byMeaning: ['b', 'd'] }, 3)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });
});

const schema = {
  name: 'answer',
  description: 'test',
  jsonSchema: { type: 'object' },
  zod: z.object({ text: z.string() }),
};

describe('Sarvam for written answers', () => {
  it('sends the key header and a JSON schema, and reads the answer and usage', async () => {
    let sent: { url: string; init: RequestInit } | null = null;
    const fetchImpl = (async (url: string, init: RequestInit) => {
      sent = { url, init };
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '```json\n{"text":"ok"}\n```' } }],
          usage: { prompt_tokens: 10, completion_tokens: 3 },
        }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const p = createSarvamChatProvider({
      apiKey: 'k',
      model: 'sarvam-105b',
      maxOutputTokens: 100,
      timeoutMs: 1000,
      fetchImpl,
    });
    const out = await p.complete({ task: 't', input: { q: 1 }, outputSchema: schema } as never);
    expect(out).toMatchObject({
      output: { text: 'ok' },
      usage: { inputTokens: 10, outputTokens: 3 },
      modelRef: 'sarvam:sarvam-105b',
    });
    const body = JSON.parse(String(sent!.init.body));
    expect((sent!.init.headers as Record<string, string>)['api-subscription-key']).toBe('k');
    expect(body.reasoning_effort).toBeNull();
    expect(body.response_format.type).toBe('json_schema');
  });

  it('raises one alarm an hour when the credit is used up', async () => {
    const fetchImpl = (async () => new Response('{}', { status: 402 })) as unknown as typeof fetch;
    const inner = createSarvamChatProvider({
      apiKey: 'k',
      model: 'm',
      maxOutputTokens: 1,
      timeoutMs: 1000,
      fetchImpl,
    });
    const alarms: string[] = [];
    let t = 0;
    const p: AiProvider = watchCredit(
      inner,
      (a) => alarms.push(a),
      () => t,
    );
    const ask = () => p.complete({ task: 't', input: {}, outputSchema: schema } as never);
    await expect(ask()).rejects.toBeInstanceOf(AiProviderError);
    await expect(ask()).rejects.toBeInstanceOf(AiProviderError);
    t = 61 * 60 * 1000;
    await expect(ask()).rejects.toBeInstanceOf(AiProviderError);
    expect(alarms).toEqual(['ai-credit', 'ai-credit']);
  });
});
