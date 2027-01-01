import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MoreToggle } from '../../../ui/v2/more-toggle.js';
import { doubtfulLines, marked, withCode } from './check-model.js';

/**
 * The part of a page a person checks (ADR 0166): only the rows holding a code the two readers disagree on, in
 * English, the code highlighted, with a box to type the code as the picture shows it. The rest of the page is not
 * shown; a page read weakly with no doubtful code can be corrected whole under "Edit the whole page".
 */
export function CheckLines(p: {
  text: string;
  codes: readonly string[];
  draft: string | null;
  setDraft: (text: string | null) => void;
}) {
  const { t } = useTranslation();
  const base = p.draft ?? p.text;
  const lines = doubtfulLines(p.text, p.codes);
  // Each typed code is put into the page as read, so typing letter by letter never loses the code it replaces.
  const [fixes, setFixes] = useState<Record<string, string>>({});
  const fix = (code: string, right: string) => {
    const next = { ...fixes, [code]: right };
    setFixes(next);
    const typed = Object.entries(next).filter(([, v]) => v.trim() !== '');
    p.setDraft(
      typed.length === 0 ? null : typed.reduce((text, [c, v]) => withCode(text, c, v), p.text),
    );
  };
  return (
    <div className="v2-stack">
      {lines.length > 0 ? (
        <>
          <p className="v2-sub">{t('manual.admin.codesHint')}</p>
          <ol className="v2-manual-hits">
            {lines.map((line, i) => (
              <li key={i} className="v2-manual-hit v2-manual-checkrow">
                <MarkedLine shown={line.shown} codes={line.codes} />
                <div className="v2-manual-fixes">
                  {line.codes.map((code) => (
                    <CodeFix
                      key={code}
                      code={code}
                      value={fixes[code] ?? ''}
                      onFix={(v) => fix(code, v)}
                    />
                  ))}
                </div>
              </li>
            ))}
          </ol>
        </>
      ) : (
        <p className="v2-sub">{t('manual.admin.weakPage')}</p>
      )}
      <MoreToggle label={t('manual.admin.wholePage')}>
        <textarea
          className="v2-manual-whole"
          aria-label={t('manual.viewer.showText')}
          value={base}
          onChange={(e) => p.setDraft(e.target.value)}
        />
      </MoreToggle>
    </div>
  );
}

function CodeFix(p: { code: string; value: string; onFix: (right: string) => void }) {
  const { t } = useTranslation();
  return (
    <input
      className="v2-manual-codefix"
      aria-label={t('manual.admin.codeIs', { code: p.code })}
      value={p.value}
      placeholder={p.code}
      onChange={(e) => p.onFix(e.target.value)}
    />
  );
}

function MarkedLine(p: { shown: string; codes: readonly string[] }) {
  return (
    <p className="v2-manual-text">
      {marked(p.shown, p.codes).map((part, j) =>
        part.code ? (
          <mark key={j} className="v2-manual-mark">
            {part.text}
          </mark>
        ) : (
          <span key={j}>{part.text}</span>
        ),
      )}
    </p>
  );
}
