/* eslint-disable i18next/no-literal-string -- ids, class names and i18n keys only; every visible word goes through t() */
import { useEffect, useState } from 'react';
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

/**
 * The language the mic listens in: the person's own or the plant's (ADR 0146), so a plain mic needs no picking.
 * Without a service (the gallery, a test) the phone's last pick stands.
 */
function useSpeakLang(service: SpeakService | undefined, open: boolean) {
  const [local, setLocal] = useState<SpeechLang>(rememberedLang);
  const [changing, setChanging] = useState(false);
  useEffect(() => {
    if (!open) setChanging(false);
  }, [open]);
  // A pick shows at once and is kept on this phone; the server keeps it for the person when it can.
  const [picked, setPicked] = useState<SpeechLang | null>(null);
  const pickLang = (next: SpeechLang | null) => {
    service?.setLang?.(next);
    if (next !== null) {
      rememberLang(next);
      setLocal(next);
    }
    setPicked(next);
    setChanging(false);
  };
  return { lang: picked ?? service?.lang ?? local, pickLang, changing, setChanging };
}

type Speak = ReturnType<typeof useSpeak>;

/** "Listening in Gujarati. Change": the one line that opens the picker, and "use the plant's" once it is open. */
function LanguageLine(p: {
  lang: SpeechLang;
  changing: boolean;
  canReset: boolean;
  onChange: () => void;
  onPick: (lang: SpeechLang | null) => void;
}) {
  const { t } = useTranslation();
  if (!p.changing)
    return (
      <p className="v2-sub">
        <button type="button" className="v2-link" onClick={p.onChange}>
          {t('speak.change', { language: t(`speak.lang.${p.lang}`) })}
        </button>
      </p>
    );
  return (
    <>
      <LanguagePicker lang={p.lang} onPick={p.onPick} />
      {p.canReset ? (
        <button type="button" className="v2-link" onClick={() => p.onPick(null)}>
          {t('speak.usePlant')}
        </button>
      ) : null}
    </>
  );
}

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
      {p.speak.onBackup ? <BackupNote /> : null}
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
          // While the microphone is starting a second tap would read as Stop and end a session that has not begun.
          disabled={state.status === 'reading' || state.status === 'starting'}
          onClick={p.speak.toggle}
        >
          {t(state.listening ? 'speak.stop' : 'speak.start')}
        </Button>
        <Button onClick={p.speak.fresh}>{t('speak.fresh')}</Button>
      </div>
    </>
  );
}

/** Shown while the phone's own recogniser stands in for the plant's voice service, so nobody mistakes it for it. */
function BackupNote() {
  const { t } = useTranslation();
  return (
    <p className="v2-speak-status" role="note" data-backup="true">
      {t('speak.backup')}
    </p>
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
  const { lang, pickLang, changing, setChanging } = useSpeakLang(p.service, open);
  const speak = useSpeak({ lang, convert: p.convert ?? rulesToEnglish, open, service: p.service });
  const language = t(`speak.lang.${lang}`);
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
        {t('speak.open')}
      </button>
      {p.hint === false ? null : <p className="v2-sub">{t('speak.keyboardHint')}</p>}
      <BottomSheet
        open={open}
        onOpenChange={setOpen}
        title={t('speak.title', { field: p.fieldName })}
      >
        <div className="v2-speak-sheet">
          <p className="v2-sub">{t('speak.lead')}</p>
          <LanguageLine
            lang={lang}
            changing={changing}
            onChange={() => setChanging(true)}
            onPick={pickLang}
            canReset={Boolean(p.service?.setLang)}
          />
          <SaidBox lang={lang} language={language} speak={speak} />
          {lang === 'en-IN' || speak.state.english === null ? null : <EnglishBox speak={speak} />}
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
