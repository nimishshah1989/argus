/* eslint-disable i18next/no-literal-string -- ids, class names and i18n keys only; every visible word goes through t() */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BottomSheet } from './bottom-sheet.js';
import { Button } from './button.js';
import { Icon } from './icons.js';
import { rulesToEnglish, type SpeakConvert } from './speak-convert.js';
import { useSpeak, type SpokenText } from './speak-state.js';
import { SPEECH_LANGS, type SpeechLang } from './speech.js';
import type { SpeakService } from './voice-note.js';

export type { SpokenText } from './speak-state.js';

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
        <Button
          primary={state.listening}
          disabled={state.status === 'reading'}
          onClick={p.speak.toggle}
        >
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
  /** Voice notes read on the server, and the record of what was approved. Absent: the phone's own recogniser. */
  service?: SpeakService;
  onUse: (spoken: SpokenText) => void;
  /** False leaves out the keyboard-microphone line, for a second box on the same form. */
  hint?: boolean;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<SpeechLang>(rememberedLang);
  const pickLang = (next: SpeechLang) => {
    rememberLang(next);
    setLang(next);
  };
  const speak = useSpeak({ lang, convert: p.convert ?? rulesToEnglish, open, service: p.service });
  const language = t(`speak.lang.${lang}`);
  const plain = lang === 'en-IN';
  const use = async () => {
    const spoken = await speak.spoken();
    if (spoken === null) return;
    const machine = speak.machine();
    if (machine.heard !== '')
      p.service?.approved({
        ...machine,
        lang,
        approved: spoken.original ?? spoken.text,
        english: spoken.original === null ? '' : spoken.text,
      });
    p.onUse(spoken);
    setOpen(false);
  };
  return (
    <div className="v2-speak">
      <button type="button" className="v2-btn v2-speak-open" onClick={() => setOpen(true)}>
        <Icon name="mic" size={22} />
        {t('speak.open', { language })}
      </button>
      {p.hint === false ? null : <p className="v2-sub">{t('speak.keyboardHint')}</p>}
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
            <Button primary disabled={speak.state.listening} onClick={() => void use()}>
              {t('speak.use')}
            </Button>
            <Button onClick={() => setOpen(false)}>{t('speak.cancel')}</Button>
          </div>
        </div>
      </BottomSheet>
    </div>
  );
}
