import type { DisplayViewMode, DisplayViewState, LyricsLanguage } from './sync-engine.ts';

export const NATIVE_HOST_NAME = 'com.amlyrics.desktop_overlay';

export interface NativeOverlayPosition {
  x: number;
  y: number;
}

export interface NativeOverlayFrameMessage {
  type: 'frame';
  mode: DisplayViewMode;
  orig: string;
  trans: string;
  status: string;
  warn: string;
  lang: LyricsLanguage;
  paused: boolean;
  hasTranslation: boolean;
  showTrans: boolean;
  x?: number;
  y?: number;
}

export interface NativeOverlayControlMessage {
  type: 'control';
  unlocked?: boolean;
  showTrans?: boolean;
  x?: number;
  y?: number;
}

export interface BuildNativeFrameOptions {
  showTrans: boolean;
  statusText: string;
  warnText: string;
  initPos?: NativeOverlayPosition | null;
}

/**
 * Derive a compact, flat JSON-serializable native overlay frame from DisplayViewState.
 * Keeps all sync/matching/language logic inside TS core so the native host stays a thin renderer.
 */
export function buildNativeOverlayFrame(
  view: DisplayViewState,
  options: BuildNativeFrameOptions
): NativeOverlayFrameMessage {
  const isReady = view.mode === 'ready' && view.frame !== null;
  const currLine = isReady ? view.frame!.currentLine : null;

  const frame: NativeOverlayFrameMessage = {
    type: 'frame',
    mode: isReady ? 'ready' : view.mode === 'ready' ? 'loading' : view.mode,
    orig: isReady ? (currLine ? currLine.text : '') : '',
    trans: isReady && currLine?.translation ? currLine.translation : '',
    status: isReady ? '' : options.statusText,
    warn: view.versionWarning ? options.warnText : '',
    lang: isReady ? view.lyricsLang : 'other',
    paused: view.mode !== 'idle' && !view.isPlaying,
    hasTranslation: isReady && view.hasTranslation,
    showTrans: options.showTrans,
  };

  if (
    options.initPos &&
    Number.isFinite(options.initPos.x) &&
    Number.isFinite(options.initPos.y)
  ) {
    frame.x = Math.round(options.initPos.x);
    frame.y = Math.round(options.initPos.y);
  }

  return frame;
}

/**
 * Scalar equality check preventing duplicate Native Messaging frames when nothing visually changed.
 */
export function areNativeFramesEqual(
  a: NativeOverlayFrameMessage | null,
  b: NativeOverlayFrameMessage | null
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.mode === b.mode &&
    a.orig === b.orig &&
    a.trans === b.trans &&
    a.status === b.status &&
    a.warn === b.warn &&
    a.lang === b.lang &&
    a.paused === b.paused &&
    a.hasTranslation === b.hasTranslation &&
    a.showTrans === b.showTrans &&
    a.x === b.x &&
    a.y === b.y
  );
}
