import i18n from 'i18next';
import type { FiguresPart } from '../printed-page/printed.js';
import { mttrMtbfModel } from './adapter.js';
import { explorerModel } from './explorer.js';

/** The page from the engine's reply, in the reader's language; null while the engine has not computed it. */
export const mttrMtbfFromReply = (reply: FiguresPart) => mttrMtbfModel(reply, i18n.t.bind(i18n));

/** The Breakdown explorer from the engine's reply; null while the engine has computed none of its four pages. */
export const explorerFromReply = (reply: FiguresPart) => explorerModel(reply, i18n.t.bind(i18n));
