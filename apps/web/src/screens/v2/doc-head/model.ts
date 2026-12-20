import type { AuditForm, AuditForms, DocHead } from '@uptimo/shared';

/** The number and title to show: the plant's own where set (blank counts as unset), else the page's fallback. */
export function headOf(
  stored: DocHead | undefined,
  fallback: Required<DocHead>,
): Required<DocHead> {
  return {
    formNo: stored?.formNo?.trim() || fallback.formNo,
    title: stored?.title?.trim() || fallback.title,
  };
}

/**
 * The whole `audit.forms` value with one register's number and title changed, every other register and every other
 * field (revision, prepared by, ...) as stored. A blank field is dropped, so the page falls back to its own default.
 */
export function mergedForms(
  stored: unknown,
  register: keyof AuditForms,
  head: Required<DocHead>,
): AuditForms {
  const forms = (stored && typeof stored === 'object' ? stored : {}) as AuditForms;
  const { formNo: _no, title: _title, ...rest } = forms[register] ?? {};
  const next: AuditForm = {
    ...rest,
    ...(head.formNo.trim() ? { formNo: head.formNo.trim() } : {}),
    ...(head.title.trim() ? { title: head.title.trim() } : {}),
  };
  const { [register]: _was, ...others } = forms;
  return Object.keys(next).length > 0 ? { ...others, [register]: next } : others;
}
