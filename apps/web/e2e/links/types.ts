/** One pressable thing on a page, as the page script lists it. */
export type Control = {
  /** Finds the same control after a reload: its kind (tag, role, label or row column, href shape, box) and its index. */
  key: string;
  tag: string;
  role: string;
  label: string;
  href: string | null;
  /** The labelled box it sits in: a card, a table, a dialog, the menu. */
  region: string;
  /** In the header, the menu or the bottom bar: pressed once per login, not on every page. */
  shell: boolean;
  disabled: boolean;
  /** A link out of the app (WhatsApp, phone, mail, another site): listed, never opened. */
  external: boolean;
  expanded: string | null;
};

/** What a page looks like before and after a press. */
export type State = {
  title: string;
  h: string;
  dialog: string;
  errorText: string;
  fingerprint: string;
};

export type Result =
  | 'page'
  | 'dialog'
  | 'download'
  | 'popup'
  | 'in-place'
  | 'would-change'
  | 'same-page'
  | 'nothing'
  | 'error'
  | 'not-found'
  | 'skipped'
  | 'covered';

/** One press: where it was, what it was, and what happened. One line of `controls.jsonl`. */
export type Outcome = {
  role: string;
  width: number;
  page: string;
  pageShape: string;
  pageTitle: string;
  /** The openers pressed first (a menu, a dialog, a tab), when the control was inside what they revealed. */
  via?: string;
  control: Control;
  result: Result;
  to?: string;
  toShape?: string;
  toTitle?: string;
  toHeading?: string;
  toError?: string;
  dialog?: string;
  download?: string;
  /** Changes the press asked the server for, stopped in the browser: `<METHOD> <path>`. */
  mutations?: string[];
  failedReads?: string[];
  consoleErrors?: string[];
  pageErrorText?: string;
  back?: { how: 'in-app' | 'browser'; label?: string; landed: string; ok: boolean };
  note?: string;
  ms: number;
};

/** One page the walk opened. A value of `pages.json`. */
export type PageRow = {
  shape: string;
  title: string;
  heading: string;
  failedReads: string[];
  console: string[];
  error: string;
  redirected?: string;
  controls: number;
  from: string;
};
