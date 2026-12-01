import type {
  LrcLine,
  NormalizedTrack,
  ResolvedLyricsResult,
  VersionWarning,
} from './types.ts';

export type ClockAnchorSource = 'audio' | 'musickit' | 'none';

export interface PlaybackClockAnchor {
  baseTimeMs: number;
  anchorPerfMs: number;
  isPlaying: boolean;
  playbackRate: number;
  durationMs: number;
  maxTimeMs?: number;
  source: ClockAnchorSource;
}

export interface ClockSampleInput {
  audioCurrentTimeSec: number | null;
  audioPaused: boolean | null;
  audioPlaybackRate: number | null;
  musicKitCurrentTimeSec: number | null;
  musicKitIsPlaying: boolean;
  durationMs: number;
  nowPerfMs: number;
  justSwitchedTrack: boolean;
}

export interface SyncFrame {
  positionMs: number;
  activeIndex: number;
  prevLine: LrcLine | null;
  currentLine: LrcLine | null;
  nextLine: LrcLine | null;
}

export type DisplayViewMode =
  | 'idle'
  | 'loading'
  | 'ready'
  | 'instrumental'
  | 'no_lyrics'
  | 'unmatched'
  | 'error';

export type LyricsLanguage = 'ja' | 'ko' | 'zh' | 'other';

export interface DisplayViewState {
  mode: DisplayViewMode;
  trackKey: string | null;
  trackTitle: string;
  trackArtist: string;
  isPlaying: boolean;
  resolving: boolean;
  hasTranslation: boolean;
  lyricsLang: LyricsLanguage;
  versionWarning: VersionWarning;
  versionDiffMs: number | null;
  isRateLimited: boolean;
  errorReason: string | null;
  frame: SyncFrame | null;
}

/**
 * Pluggable display layer contract (D-004).
 * MVP implements this via Document PiP; future native overlays can implement the same contract.
 */
export interface LyricsRenderer {
  render: (view: DisplayViewState) => void;
  destroy: () => void;
}

const DRIFT_REANCHOR_MS = 120;
const TRACK_SWITCH_MK_START_SEC = 2.0;
const TRACK_SWITCH_STALE_AUDIO_SEC = 1.5;
const TRACK_SWITCH_STALE_AUDIO_NO_MK_SEC = 5.0;
const AUDIO_MK_MAX_DIVERGENCE_SEC = 2.5;
const AUDIO_DURATION_OVERFLOW_SEC = 2.0;
const MUSICKIT_MAX_INTERPOLATION_LEAD_MS = 1500;
const DEFAULT_MIN_WAKE_DELAY_MS = 20;
const DEFAULT_MAX_WAKE_DELAY_MS = 1500;
const TRACK_SWITCH_RECHECK_MS = 120;

const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF\uFF66-\uFF9D]/;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF\u3130-\u318F]/;
const HAN_RE = /[\u4E00-\u9FFF]/;
const languageCache = new WeakMap<readonly LrcLine[], LyricsLanguage>();

/**
 * Detect the dominant script of original lyric lines across a whole track so renderers can pick
 * proper CJK/Japanese/Korean font stacks (preventing Han unification glyph mismatch on Japanese kanji).
 */
export function detectLyricsLanguage(lines: readonly LrcLine[]): LyricsLanguage {
  const cached = languageCache.get(lines);
  if (cached) {
    return cached;
  }

  let hasHangul = false;
  let hasHan = false;
  let detected: LyricsLanguage = 'other';

  for (let i = 0; i < lines.length; i += 1) {
    const text = lines[i].text;
    if (KANA_RE.test(text)) {
      detected = 'ja';
      break;
    }
    if (!hasHangul && HANGUL_RE.test(text)) {
      hasHangul = true;
    } else if (!hasHan && HAN_RE.test(text)) {
      hasHan = true;
    }
  }

  if (detected === 'other') {
    if (hasHangul) {
      detected = 'ko';
    } else if (hasHan) {
      detected = 'zh';
    }
  }

  languageCache.set(lines, detected);
  return detected;
}

/**
 * Estimate current playback position in milliseconds from a monotonic clock anchor.
 * Pure parameter offsetMs (default 0 in MVP) shifts lookup earlier when positive, later when negative.
 */
export function estimatePlaybackTimeMs(
  anchor: PlaybackClockAnchor | null,
  nowPerfMs: number,
  offsetMs = 0
): number {
  if (!anchor) return 0;

  let rawMs = anchor.baseTimeMs;
  if (anchor.isPlaying) {
    const rate =
      Number.isFinite(anchor.playbackRate) && anchor.playbackRate > 0 ? anchor.playbackRate : 1;
    const elapsedMs = Math.max(0, nowPerfMs - anchor.anchorPerfMs);
    rawMs = anchor.baseTimeMs + elapsedMs * rate;
    if (typeof anchor.maxTimeMs === 'number' && Number.isFinite(anchor.maxTimeMs) && rawMs > anchor.maxTimeMs) {
      rawMs = anchor.maxTimeMs;
    }
    if (anchor.durationMs > 0 && rawMs > anchor.durationMs) {
      rawMs = anchor.durationMs;
    }
  }

  return Math.max(0, Math.round(rawMs + offsetMs));
}

/**
 * Reconcile live <audio> timing (sub-millisecond float) with MusicKit state (integer seconds).
 * Guards against stale outgoing <audio>.currentTime immediately after a track switch.
 */
export function reconcileClockAnchor(
  prev: PlaybackClockAnchor | null,
  sample: ClockSampleInput
): PlaybackClockAnchor {
  const safeDurationMs =
    Number.isFinite(sample.durationMs) && sample.durationMs > 0 ? Math.round(sample.durationMs) : 0;
  const hasAudio =
    typeof sample.audioCurrentTimeSec === 'number' &&
    Number.isFinite(sample.audioCurrentTimeSec) &&
    sample.audioCurrentTimeSec >= 0;
  const hasMk =
    typeof sample.musicKitCurrentTimeSec === 'number' &&
    Number.isFinite(sample.musicKitCurrentTimeSec) &&
    sample.musicKitCurrentTimeSec >= 0;

  // Immediately after a track switch, ignore stale <audio>.currentTime from the outgoing track
  // while MusicKit already reports the new track near 0s (or before MusicKit time arrives).
  const audioLooksStaleAfterSwitch =
    sample.justSwitchedTrack &&
    hasAudio &&
    (hasMk
      ? (sample.musicKitCurrentTimeSec as number) <= TRACK_SWITCH_MK_START_SEC &&
        (sample.audioCurrentTimeSec as number) > TRACK_SWITCH_STALE_AUDIO_SEC
      : (sample.audioCurrentTimeSec as number) > TRACK_SWITCH_STALE_AUDIO_NO_MK_SEC);

  // Guard against cumulative MSE gapless <audio>.currentTime offsets or stale outgoing <audio>
  // elements whose timestamp diverges wildly from track-relative MusicKit time or exceeds track duration.
  const audioDivergedFromMk =
    hasAudio &&
    hasMk &&
    Math.abs((sample.audioCurrentTimeSec as number) - (sample.musicKitCurrentTimeSec as number)) >
      AUDIO_MK_MAX_DIVERGENCE_SEC;
  const audioExceedsTrackDuration =
    hasAudio &&
    safeDurationMs > 0 &&
    (sample.audioCurrentTimeSec as number) > safeDurationMs / 1000 + AUDIO_DURATION_OVERFLOW_SEC;

  if (hasAudio && !audioLooksStaleAfterSwitch && !audioDivergedFromMk && !audioExceedsTrackDuration) {
    const audioMs = (sample.audioCurrentTimeSec as number) * 1000;
    const isPlaying = sample.audioPaused !== null ? !sample.audioPaused : sample.musicKitIsPlaying;
    const rate =
      typeof sample.audioPlaybackRate === 'number' &&
      Number.isFinite(sample.audioPlaybackRate) &&
      sample.audioPlaybackRate > 0
        ? sample.audioPlaybackRate
        : 1;

    if (prev && prev.source === 'audio' && !sample.justSwitchedTrack) {
      const samePlayState = prev.isPlaying === isPlaying && prev.playbackRate === rate;
      const estimatedMs = estimatePlaybackTimeMs(prev, sample.nowPerfMs, 0);
      const driftMs = Math.abs(audioMs - estimatedMs);

      // Keep smooth performance.now() interpolation when <audio>.currentTime holds between hardware ticks.
      if (samePlayState && isPlaying && audioMs === prev.baseTimeMs && driftMs <= DRIFT_REANCHOR_MS) {
        return prev;
      }
      if (samePlayState && !isPlaying && driftMs < 1) {
        return prev;
      }
    }

    return {
      baseTimeMs: audioMs,
      anchorPerfMs: sample.nowPerfMs,
      isPlaying,
      playbackRate: rate,
      durationMs: safeDurationMs,
      source: 'audio',
    };
  }

  if (hasMk) {
    const mkMs = (sample.musicKitCurrentTimeSec as number) * 1000;
    if (prev && prev.source === 'musickit' && !sample.justSwitchedTrack) {
      const samePlayState = prev.isPlaying === sample.musicKitIsPlaying;
      // Keep the current anchor while waiting for the next integer-second tick; maxTimeMs caps runaway drift
      // without ever jumping backwards when a throttled tick arrives slightly after 1s.
      if (samePlayState && mkMs === prev.baseTimeMs) {
        return prev;
      }
    }
    return {
      baseTimeMs: mkMs,
      anchorPerfMs: sample.nowPerfMs,
      isPlaying: sample.musicKitIsPlaying,
      playbackRate: 1,
      durationMs: safeDurationMs,
      maxTimeMs: sample.musicKitIsPlaying ? mkMs + MUSICKIT_MAX_INTERPOLATION_LEAD_MS : mkMs,
      source: 'musickit',
    };
  }

  return {
    baseTimeMs: 0,
    anchorPerfMs: sample.nowPerfMs,
    isPlaying: false,
    playbackRate: 1,
    durationMs: safeDurationMs,
    source: 'none',
  };
}

/**
 * Binary search for the last line index whose timeMs <= timeMs.
 * Returns -1 when before the first lyric timestamp or when lines is empty.
 */
export function findActiveLineIndex(lines: readonly LrcLine[], timeMs: number): number {
  const len = lines.length;
  if (len === 0 || timeMs < lines[0].timeMs) {
    return -1;
  }

  let lo = 0;
  let hi = len - 1;
  let result = -1;

  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (lines[mid].timeMs <= timeMs) {
      result = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return result;
}

export function computeSyncFrame(
  lines: readonly LrcLine[],
  anchor: PlaybackClockAnchor | null,
  nowPerfMs: number,
  offsetMs = 0
): SyncFrame {
  const positionMs = estimatePlaybackTimeMs(anchor, nowPerfMs, offsetMs);
  const activeIndex = findActiveLineIndex(lines, positionMs);

  return {
    positionMs,
    activeIndex,
    prevLine: activeIndex > 0 ? lines[activeIndex - 1] : null,
    currentLine: activeIndex >= 0 ? lines[activeIndex] : null,
    nextLine: activeIndex + 1 < lines.length ? lines[activeIndex + 1] : null,
  };
}

export interface BuildDisplayViewInput {
  track: NormalizedTrack | null;
  isPlaying: boolean;
  resolved: ResolvedLyricsResult | null;
  resolving: boolean;
  anchor: PlaybackClockAnchor | null;
  nowPerfMs: number;
  offsetMs?: number;
}

/**
 * Derive a complete, self-consistent display state from playback + resolved lyrics.
 * Guarantees stale lyrics from a previous trackKey are never rendered.
 */
export function buildDisplayViewState(input: BuildDisplayViewInput): DisplayViewState {
  const { track, isPlaying, resolving, anchor, nowPerfMs } = input;
  const offsetMs = input.offsetMs ?? 0;

  const base: DisplayViewState = {
    mode: 'idle',
    trackKey: track?.trackKey ?? null,
    trackTitle: track?.title ?? '',
    trackArtist: track?.artist ?? '',
    isPlaying: track ? isPlaying : false,
    resolving: false,
    hasTranslation: false,
    lyricsLang: 'other',
    versionWarning: null,
    versionDiffMs: null,
    isRateLimited: false,
    errorReason: null,
    frame: null,
  };

  if (!track) {
    return base;
  }

  // Never show lyrics belonging to a different trackKey.
  const matchedResolved =
    input.resolved && input.resolved.trackKey === track.trackKey ? input.resolved : null;

  if (!matchedResolved) {
    return { ...base, mode: 'loading', resolving };
  }

  if (matchedResolved.status === 'instrumental' || matchedResolved.status === 'unmatched') {
    return { ...base, mode: matchedResolved.status };
  }

  if (matchedResolved.status === 'no_lyrics') {
    return {
      ...base,
      mode: 'no_lyrics',
      versionWarning: matchedResolved.versionWarning,
      versionDiffMs: matchedResolved.matchedSong?.durDiffMs ?? null,
    };
  }

  if (matchedResolved.status === 'error') {
    return {
      ...base,
      mode: 'error',
      isRateLimited: matchedResolved.rateLimited,
      errorReason: matchedResolved.error,
    };
  }

  return {
    ...base,
    mode: 'ready',
    hasTranslation: Boolean(matchedResolved.hasTranslation),
    lyricsLang: detectLyricsLanguage(matchedResolved.lines),
    versionWarning: matchedResolved.versionWarning,
    versionDiffMs: matchedResolved.matchedSong?.durDiffMs ?? null,
    frame: computeSyncFrame(matchedResolved.lines, anchor, nowPerfMs, offsetMs),
  };
}

export interface NextWakeDelayOptions {
  minDelayMs?: number;
  maxDelayMs?: number;
  justSwitchedTrack?: boolean;
  offsetMs?: number;
}

/**
 * Compute milliseconds until the next lyric boundary wake-up, or null when no timer is needed
 * (paused, idle, instrumental, unmatched, error, clamped at anchor ceiling, or after the final line).
 */
export function computeNextWakeDelayMs(
  view: DisplayViewState,
  anchor: PlaybackClockAnchor | null,
  options: NextWakeDelayOptions = {}
): number | null {
  if (view.mode !== 'ready' || !view.isPlaying || !view.frame || view.trackKey === null) {
    return null;
  }

  if (options.justSwitchedTrack) {
    return TRACK_SWITCH_RECHECK_MS;
  }

  if (!view.frame.nextLine) {
    return null;
  }

  // Stop scheduling timers when the current anchor has already hit its clamp ceiling (durationMs or maxTimeMs);
  // the next playback/audio event will re-anchor and resume scheduling without a 20ms busy loop.
  if (anchor && anchor.isPlaying) {
    const maxTimeCeiling =
      typeof anchor.maxTimeMs === 'number' && Number.isFinite(anchor.maxTimeMs)
        ? anchor.maxTimeMs
        : Infinity;
    const durationCeiling = anchor.durationMs > 0 ? anchor.durationMs : Infinity;
    const ceilingMs = Math.min(maxTimeCeiling, durationCeiling);
    if (Number.isFinite(ceilingMs)) {
      const maxReachableMs = Math.max(0, Math.round(ceilingMs + (options.offsetMs ?? 0)));
      if (view.frame.positionMs >= maxReachableMs) {
        return null;
      }
    }
  }

  const minDelayMs = options.minDelayMs ?? DEFAULT_MIN_WAKE_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_WAKE_DELAY_MS;
  const rate =
    anchor && Number.isFinite(anchor.playbackRate) && anchor.playbackRate > 0
      ? anchor.playbackRate
      : 1;
  const remainingTrackMs = view.frame.nextLine.timeMs - view.frame.positionMs;
  const rawDelayMs = Math.ceil(remainingTrackMs / rate);

  return Math.min(maxDelayMs, Math.max(minDelayMs, rawDelayMs));
}
