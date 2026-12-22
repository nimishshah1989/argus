import { useEffect, useRef, useState } from 'react';
import type { SpeakConvert, SpokenEnglish } from './speak-convert.js';
import {
  askMicrophone,
  recogniserCtor,
  startDictation,
  type DictationStatus,
  type SpeechLang,
} from './speech.js';
import { canRecord, startRecording, type Recording, type SpeakService } from './voice-note.js';

/** What "Use this" hands back: the text for the field, and the person's own words when they differ from it. */
export interface SpokenText {
  text: string;
  /** What was said or typed in the person's language; null when it is the text itself (English). */
  original: string | null;
  lang: SpeechLang;
}

/** The English made from the words in box 1, and the words it was made from (so a later edit is noticed). */
type Checked = SpokenEnglish & { from: string };
export type SpeakState = {
  said: string;
  english: Checked | null;
  status: DictationStatus | 'converting' | 'nothing' | 'reading' | 'noteFailed' | 'notePhone';
  listening: boolean;
};
const EMPTY: SpeakState = { said: '', english: null, status: 'idle', listening: false };
const LISTENING: readonly SpeakState['status'][] = ['starting', 'listening', 'noSpeech'];

type Patch = (next: Partial<SpeakState>) => void;
const joined = (before: string, heard: string) =>
  before.trim() ? `${before.trim()} ${heard}` : heard;

/**
 * Failed notes in a row before this sheet gives up on the server and uses the phone's own recogniser. One is not
 * enough: the phone's recogniser knows none of the plant's words and gives no English, so a single dropped note
 * (22 Dec, BD-0550 on the demo) turned "bearing" into "bing" and the English into Hindi in Latin letters.
 */
const NOTE_TRIES = 2;

/** Failed notes in a row after one more note, and what a failure tells the person (null: it was read). */
export function afterNote(
  failures: number,
  read: boolean,
): { failures: number; status: 'noteFailed' | 'notePhone' | null } {
  if (read) return { failures: 0, status: null };
  const next = failures + 1;
  return { failures: next, status: next >= NOTE_TRIES ? 'notePhone' : 'noteFailed' };
}

/**
 * The voice note path: record, send, show what the server heard. Two failed notes in a row switch this sheet to the
 * phone's own recogniser, and the person is told. `heard` and `noteId` say what the machine produced, for the pair
 * recorded on approval.
 */
function useVoiceNote(o: { service: SpeakService | undefined; lang: SpeechLang; patch: Patch }) {
  const failures = useRef(0);
  const gaveUp = () => failures.current >= NOTE_TRIES;
  const noteId = useRef<string | undefined>(undefined);
  const on = () => Boolean(o.service?.server) && !gaveUp() && canRecord();
  const begin = async (onLimit: () => void): Promise<Recording | null> => {
    o.patch({ status: 'starting', listening: true });
    const recording = await startRecording(onLimit);
    if (typeof recording === 'string') {
      o.patch({ status: recording, listening: false });
      return null;
    }
    o.patch({ status: 'listening' });
    return recording;
  };
  /**
   * Ends the recording; with `send`, resolves what the server heard (null: it could not, or the answer came after
   * the sheet moved on: `live` says whether it is still wanted).
   */
  const finish = async (recording: Recording, send: boolean, live: () => boolean) => {
    o.patch({ listening: false, ...(send ? { status: 'reading' as const } : {}) });
    const audio = await recording.stop();
    if (!send || !o.service) return null;
    const heard = await o.service.hear(audio, o.lang).catch(() => null);
    const after = afterNote(failures.current, heard !== null);
    failures.current = after.failures;
    if (!live()) return null;
    if (heard === null) {
      o.patch({ status: after.status ?? 'noteFailed' });
      return null;
    }
    noteId.current = heard.noteId;
    return heard;
  };
  const reset = () => (noteId.current = undefined);
  /** True when the plant reads notes on the server but this sheet gave up on it: the backup is in use. */
  const onBackup = () => Boolean(o.service?.server) && gaveUp();
  /** A sheet opened again tries the server again. */
  const tryServerAgain = () => (failures.current = 0);
  return { on, begin, finish, noteId, reset, onBackup, tryServerAgain };
}

interface Listen {
  lang: SpeechLang;
  said: { current: string };
  patch: Patch;
  /** Puts text in box 1. `machine` is the part a machine produced, when it is not all of it. */
  setHeard: (text: string, machine?: string) => void;
  toEnglish: () => Promise<Checked | null>;
  note: ReturnType<typeof useVoiceNote>;
}

/** Start and stop, by voice note when the server reads them, otherwise by the phone's own recogniser. */
function useListening(o: Listen) {
  const { lang, said, patch, note } = o;
  const session = useRef<{ stop: () => void; note?: Recording } | null>(null);
  // Counts starts and stops, so a microphone answer that arrives after Stop, Close or a language change is dropped.
  const turn = useRef(0);
  const readNote = async (recording: Recording, send: boolean) => {
    // A note still being read when the sheet is closed, cleared or switched must not fill the fresh sheet.
    const mine = turn.current;
    const result = await note.finish(recording, send, () => turn.current === mine);
    if (result === null) return;
    const before = said.current;
    // The server matches an approval against its own transcript, so words already in the box stay out of `machine`.
    o.setHeard(joined(before, result.heard), result.heard);
    if (lang === 'en-IN') return patch({ status: 'stopped' });
    if (result.english === null || before.trim() !== '') return void o.toEnglish();
    const from = said.current.trim();
    patch({ english: { english: result.english, terms: [], via: 'ai', from }, status: 'stopped' });
  };
  const stop = (thenConvert: boolean) => {
    turn.current += 1;
    const current = session.current;
    session.current = null;
    if (current?.note) return void readNote(current.note, thenConvert);
    current?.stop();
    patch({ listening: false });
    if (thenConvert && lang !== 'en-IN') void o.toEnglish();
  };
  const startNote = async () => {
    const mine = (turn.current += 1);
    const recording = await note.begin(() => stop(true));
    if (!recording) return;
    if (turn.current !== mine) return void recording.stop();
    session.current = { stop: () => undefined, note: recording };
  };
  const start = async () => {
    if (note.on()) return startNote();
    // No recogniser: say so at once, without asking for a microphone that would not be used.
    if (recogniserCtor() === null) return patch({ status: 'unsupported' });
    patch({ status: 'starting', listening: true });
    const mine = (turn.current += 1);
    const refused = await askMicrophone();
    if (turn.current !== mine) return;
    if (refused !== null) return patch({ status: refused, listening: false });
    session.current = startDictation({
      lang,
      before: said.current,
      onText: o.setHeard,
      onStatus: (status) => patch({ status, listening: LISTENING.includes(status) }),
    });
    if (session.current === null) patch({ listening: false });
  };
  return { start, stop };
}

export interface SpeakOptions {
  lang: SpeechLang;
  convert: SpeakConvert;
  open: boolean;
  service?: SpeakService;
}

/** Listening, converting and the two boxes of the sheet, apart from how they are drawn. */
export function useSpeak(o: SpeakOptions) {
  const { lang, convert, open } = o;
  const [state, setState] = useState<SpeakState>(EMPTY);
  const said = useRef('');
  const heard = useRef('');
  const patch: Patch = (next) => setState((old) => ({ ...old, ...next }));
  const note = useVoiceNote({ service: o.service, lang, patch });
  const setSaid = (text: string) => {
    said.current = text;
    patch({ said: text });
  };
  const setHeard = (text: string, machine?: string) => {
    // Text from the phone's own recogniser is all of the box and belongs to no server note.
    if (machine === undefined) note.reset();
    heard.current = machine ?? text;
    setSaid(text);
  };
  const toEnglish = () => convertSaid({ convert, lang, from: said.current.trim(), patch });
  const { start, stop } = useListening({ lang, said, patch, setHeard, toEnglish, note });
  const fresh = () => {
    stop(false);
    said.current = '';
    heard.current = '';
    note.reset();
    setState(EMPTY);
  };

  // Closing the sheet or changing the language ends the session and clears both boxes.
  useEffect(() => fresh, [open, lang]);
  useEffect(() => {
    if (!open) note.tryServerAgain();
  }, [open]);
  return {
    state,
    /** The phone's own recogniser is standing in for the plant's voice service; the sheet says so while it is. */
    onBackup: note.onBackup(),
    setSaid,
    setEnglish: (english: string) =>
      patch({
        english: { terms: [], via: 'rules', from: said.current.trim(), ...state.english, english },
      }),
    toggle: () => (state.listening ? stop(true) : void start()),
    fresh,
    toEnglish,
    /** What the machine heard (empty when everything was typed), and the server note it came from. */
    machine: () => ({ heard: heard.current.trim(), noteId: note.noteId.current }),
    /** What "Looks right" puts in the field; null (with the reason shown) when there is nothing to use. */
    spoken: () =>
      resolveSpoken(
        { lang, original: said.current.trim(), checked: state.english, toEnglish },
        () => patch({ status: 'nothing' }),
      ),
  };
}

/** The English for what is in box 1 now; null (with the reason shown) when there is nothing or it failed. */
async function convertSaid(o: {
  convert: SpeakConvert;
  lang: SpeechLang;
  from: string;
  patch: Patch;
}): Promise<Checked | null> {
  if (o.from === '') {
    o.patch({ status: 'nothing' });
    return null;
  }
  o.patch({ status: 'converting' });
  try {
    const english = { ...(await o.convert(o.from, o.lang)), from: o.from };
    o.patch({ english, status: 'stopped' });
    return english;
  } catch {
    o.patch({ status: 'failed' });
    return null;
  }
}

/** Plain English is used as it stands. Otherwise the English still matching box 1 is used, else a fresh one. */
async function resolveSpoken(
  o: {
    lang: SpeechLang;
    original: string;
    checked: Checked | null;
    toEnglish: () => Promise<Checked | null>;
  },
  nothing: () => void,
): Promise<SpokenText | null> {
  const { lang, original } = o;
  if (lang === 'en-IN') {
    if (original === '') nothing();
    return original === '' ? null : { text: original, original: null, lang };
  }
  const english = o.checked?.from === original ? o.checked : await o.toEnglish();
  const text = english?.english.trim() ?? '';
  if (text === '') nothing();
  return text === '' ? null : { text, original, lang };
}
