/* eslint-disable i18next/no-literal-string -- ids, class names and i18n keys only; every visible word goes through t() */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from './bottom-sheet.js';
import { Button } from './button.js';
import { Icon } from './icons.js';
import { rulesToEnglish, type SpeakConvert, type SpokenEnglish } from './speak-convert.js';
import {
  askMicrophone,
  recogniserCtor,
  SPEECH_LANGS,
  startDictation,
  type DictationStatus,
  type SpeechLang,
} from './speech.js';

/** What "Use this" hands back: the text for the field, and the person's own words when they differ from it. */
export interface SpokenText {
  text: string;
  /** What was said or typed in the person's language; null when it is the text itself (English). */
  original: string | null;
  lang: SpeechLang;
}

const LANG_KEY = 'uptimo.speakLang';

/** The language this phone last spoke in; Gujarati until someone picks another. */
function rememberedLang(): SpeechLang {
  try {
    const stored = globalThis.localStorage?.getItem(LANG_KEY);
    return SPEECH_LANGS.find((code) => code === stored) ?? 'gu-IN';
  } catch {
    return 'gu-IN';
  }
}
function rememberLang(lang: SpeechLang): void {
  try {
    globalThis.localStorage?.setItem(LANG_KEY, lang);
  } catch {
    // A phone that refuses storage just starts in Gujarati next time.
  }
}

/** The English made from the words in box 1, and the words it was made from (so a later edit is noticed). */
type Checked = SpokenEnglish & { from: string };
type SpeakState = {
  said: string;
  english: Checked | null;
  status: DictationStatus | 'converting' | 'nothing';
  listening: boolean;
};
const EMPTY: SpeakState = { said: '', english: null, status: 'idle', listening: false };
const LISTENING: readonly SpeakState['status'][] = ['starting', 'listening', 'noSpeech'];

/** Listening, converting and the two boxes of the sheet, apart from how they are drawn. */
function useSpeak(lang: SpeechLang, convert: SpeakConvert, open: boolean) {
  const [state, setState] = useState<SpeakState>(EMPTY);
  const session = useRef<{ stop: () => void } | null>(null);
  const said = useRef('');
  const patch = (next: Partial<SpeakState>) => setState((old) => ({ ...old, ...next }));
  const setSaid = (text: string) => {
    said.current = text;
    patch({ said: text });
  };

  const toEnglish = () => convertSaid({ convert, lang, from: said.current.trim(), patch });
  const stop = (thenConvert: boolean) => {
    session.current?.stop();
    session.current = null;
    patch({ listening: false });
    if (thenConvert && lang !== 'en-IN') void toEnglish();
  };
  const start = async () => {
    // No recogniser: say so at once, without asking for a microphone that would not be used.
    if (recogniserCtor() === null) return patch({ status: 'unsupported' });
    patch({ status: 'starting', listening: true });
    const refused = await askMicrophone();
    if (refused !== null) return patch({ status: refused, listening: false });
    session.current = startDictation({
      lang,
      before: said.current,
      onText: setSaid,
      onStatus: (status) => patch({ status, listening: LISTENING.includes(status) }),
    });
    if (session.current === null) patch({ listening: false });
  };
  const fresh = () => {
    stop(false);
    said.current = '';
    setState(EMPTY);
  };

  // Closing the sheet or changing the language ends the session and clears both boxes.
  useEffect(() => fresh, [open, lang]);
  return {
    state,
    setSaid,
    setEnglish: (english: string) =>
      patch({
        english: { terms: [], via: 'rules', from: said.current.trim(), ...state.english, english },
      }),
    toggle: () => (state.listening ? stop(true) : void start()),
    fresh,
    toEnglish,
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
  patch: (next: Partial<SpeakState>) => void;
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
  return text === '' ? null : { text, original, lang };
}

type Speak = ReturnType<typeof useSpeak>;

function LanguagePicker(p: { lang: SpeechLang; onPick: (lang: SpeechLang) => void }) {
  const { t } = useTranslation();
  return (
    <div className="v2-floor-chips" role="group" aria-label={t('speak.language')}>
      {SPEECH_LANGS.map((code) => (
        <button
          key={code}
          type="button"
          className="v2-floor-chip"
          aria-pressed={code === p.lang}
          onClick={() => p.onPick(code)}
        >
          {t(`speak.lang.${code}`)}
        </button>
      ))}
    </div>
  );
}

/** Box 1: what was heard, editable, with its status line and the Start / Stop and Start fresh buttons. */
function SaidBox(p: { lang: SpeechLang; language: string; speak: Speak }) {
  const { t } = useTranslation();
  const { state } = p.speak;
  return (
    <>
      <label className="v2-floor-label" htmlFor="speak-said">
        {t('speak.said', { language: p.language })}
      </label>
      <textarea
        id="speak-said"
        rows={3}
        className="v2-floor-field"
        lang={p.lang.slice(0, 2)}
        value={state.said}
        placeholder={t('speak.saidPlaceholder')}
        onChange={(e) => p.speak.setSaid(e.target.value)}
      />
      <p className="v2-speak-status" role="status" data-live={state.status === 'listening'}>
        {state.status === 'idle' ? '' : t(`speak.status.${state.status}`, { language: p.language })}
      </p>
      <div className="v2-floor-pair">
        <Button primary={state.listening} onClick={p.speak.toggle}>
          {t(state.listening ? 'speak.stop' : 'speak.start')}
        </Button>
        <Button onClick={p.speak.fresh}>{t('speak.fresh')}</Button>
      </div>
    </>
  );
}

/** Box 2: the English to check, how it was made, and the glossary words found in it. */
function EnglishBox({ speak }: { speak: Speak }) {
  const { t } = useTranslation();
  const { english } = speak.state;
  return (
    <>
      <label className="v2-floor-label" htmlFor="speak-english">
        {t('speak.english')}
      </label>
      <textarea
        id="speak-english"
        rows={3}
        className="v2-floor-field"
        lang="en"
        value={english?.english ?? ''}
        onChange={(e) => speak.setEnglish(e.target.value)}
      />
      {english ? <p className="v2-sub">{t(`speak.via.${english.via}`)}</p> : null}
      {english && english.terms.length > 0 ? (
        <p className="v2-sub">{t('speak.terms', { terms: english.terms.join(', ') })}</p>
      ) : null}
    </>
  );
}

/**
 * "Speak to fill": the microphone button under a text box and the sheet it opens. The person picks the language,
 * speaks (or types, or uses the keyboard's own microphone), reads what was heard in their own language, corrects it
 * and approves it. Nothing reaches the field until then. The English the rest of the tool reads is made by the
 * system and shown under the box for whoever can check it; the worker is never required to. The placement and the
 * two boxes follow the incumbent phone app's "Speak in Gujarati".
 */
export function SpeakToFill(p: {
  /** The box this fills, as its label reads ("What is wrong"). */
  fieldName: string;
  convert?: SpeakConvert;
  onUse: (spoken: SpokenText) => void;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<SpeechLang>(rememberedLang);
  const pickLang = (next: SpeechLang) => {
    rememberLang(next);
    setLang(next);
  };
  const speak = useSpeak(lang, p.convert ?? rulesToEnglish, open);
  const language = t(`speak.lang.${lang}`);
  const plain = lang === 'en-IN';
  const use = async () => {
    const spoken = await speak.spoken();
    if (spoken === null) return;
    p.onUse(spoken);
    setOpen(false);
  };
  return (
    <div className="v2-speak">
      <button type="button" className="v2-btn v2-speak-open" onClick={() => setOpen(true)}>
        <Icon name="mic" size={22} />
        {t('speak.open', { language })}
      </button>
      <p className="v2-sub">{t('speak.keyboardHint')}</p>
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={t('speak.title', { language, field: p.fieldName })}
      >
        <div className="v2-speak-sheet">
          <p className="v2-sub">{t('speak.lead')}</p>
          <LanguagePicker lang={lang} onPick={pickLang} />
          <SaidBox lang={lang} language={language} speak={speak} />
          {plain || speak.state.english === null ? null : <EnglishBox speak={speak} />}
          <div className="v2-floor-actions">
            <Button primary={!speak.state.listening} onClick={() => void use()}>
              {t('speak.use')}
            </Button>
            <Button onClick={() => setOpen(false)}>{t('speak.cancel')}</Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
