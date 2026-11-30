import type {
  LrcLine,
  LrcMetadata,
  LyricQualityAssessment,
  ParsedLrcTrack,
} from './types.ts';

export const DEFAULT_TLYRIC_TOLERANCE_MS = 50;

const LEADING_TIMESTAMP_RE = /^\s*\[(\d{1,3}):(\d{2})(?:[.:](\d{1,4}))?\]/;
const METADATA_TAG_RE = /^\s*\[(ar|ti|al|by|offset)\s*:\s*([^\]]*)\]\s*$/i;
const SIGNED_INT_RE = /^[+-]?\d+$/;
const INSTRUMENTAL_TEXT_RE = /纯音乐，请欣赏|没有填词的纯音乐/;
const TRANSLATION_PLACEHOLDER_RE = /^\/+$/;
const CREDIT_LINE_RE =
  /^(?:作词|作曲|词曲|编曲|演唱|歌手|原唱|制作人|混音师?|母带(?:处理)?|录音师?|和声|和音|人声|钢琴|演奏|吉他|贝斯|鼓|弦乐|监制|出品|统筹|发行|企划|词|曲|翻译|译词|lyricist|lyrics|composer|arranger|producer|vocal|piano)\s*[:：]/i;

const DURATION_OVERFLOW_GRACE_MS = 15_000;
const LONG_TRACK_STUB_THRESHOLD_MS = 60_000;
const STUB_MAX_TIMESTAMP_MS = 15_000;

interface RawTimedEntry {
  rawTimeMs: number;
  text: string;
  order: number;
}

interface ShiftedTimedEntry {
  signedShiftedMs: number;
  text: string;
  order: number;
}

interface ParsedStream {
  entries: RawTimedEntry[];
  offsetMs: number;
  hasExplicitOffset: boolean;
  metadata: LrcMetadata;
  foundInstrumentalText: boolean;
}

export interface ParseLrcOptions {
  apiIsInstrumental?: boolean;
  toleranceMs?: number;
}

function isNeteaseJsonCreditLine(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{') || !trimmed.endsWith('}')) {
    return false;
  }
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>;
    return Boolean(
      parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Array.isArray(parsed.c) &&
        (typeof parsed.t === 'number' || parsed.t === undefined)
    );
  } catch {
    return false;
  }
}

export function isCreditOnlyLine(text: string): boolean {
  return CREDIT_LINE_RE.test(text.trim());
}

function parseSingleStream(rawText: string, isTranslation: boolean): ParsedStream {
  const metadata: LrcMetadata = {};
  const entries: RawTimedEntry[] = [];
  let offsetMs = 0;
  let hasExplicitOffset = false;
  let foundInstrumentalText = false;
  let order = 0;

  if (!rawText) {
    return { entries, offsetMs, hasExplicitOffset, metadata, foundInstrumentalText };
  }

  const rawLines = rawText.split(/\r\n|\n|\r/);
  for (const rawLine of rawLines) {
    const trimmedLine = rawLine.trim();
    if (!trimmedLine) continue;
    if (isNeteaseJsonCreditLine(trimmedLine)) continue;

    const metaMatch = METADATA_TAG_RE.exec(trimmedLine);
    if (metaMatch) {
      const tag = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (tag === 'offset') {
        if (SIGNED_INT_RE.test(val)) {
          const parsedOffset = Number.parseInt(val, 10);
          if (Number.isSafeInteger(parsedOffset)) {
            offsetMs = parsedOffset;
            hasExplicitOffset = true;
          }
        }
      } else if (val) {
        if (tag === 'ar') metadata.ar = val;
        else if (tag === 'ti') metadata.ti = val;
        else if (tag === 'al') metadata.al = val;
        else if (tag === 'by') metadata.by = val;
      }
      continue;
    }

    const timestamps: number[] = [];
    const seenOnLine = new Set<number>();
    let rest = rawLine;

    while (true) {
      const match = LEADING_TIMESTAMP_RE.exec(rest);
      if (!match) break;
      const mins = Number.parseInt(match[1], 10);
      const secs = Number.parseInt(match[2], 10);
      const fracStr = match[3] ?? '';
      const fracMs = fracStr ? Math.round(Number(`0.${fracStr}`) * 1000) : 0;
      const timeMs = mins * 60_000 + secs * 1000 + fracMs;
      if (Number.isFinite(timeMs) && !seenOnLine.has(timeMs)) {
        seenOnLine.add(timeMs);
        timestamps.push(timeMs);
      }
      rest = rest.slice(match[0].length);
    }

    if (timestamps.length === 0) {
      if (!isTranslation && INSTRUMENTAL_TEXT_RE.test(trimmedLine)) {
        foundInstrumentalText = true;
      }
      continue;
    }

    const text = rest.trim();
    if (!text) continue;
    if (isNeteaseJsonCreditLine(text)) continue;

    if (isTranslation) {
      if (TRANSLATION_PLACEHOLDER_RE.test(text)) continue;
    } else if (INSTRUMENTAL_TEXT_RE.test(text)) {
      foundInstrumentalText = true;
      continue;
    }

    for (const rawTimeMs of timestamps) {
      entries.push({ rawTimeMs, text, order });
      order += 1;
    }
  }

  return { entries, offsetMs, hasExplicitOffset, metadata, foundInstrumentalText };
}

/**
 * Standard LRC [offset:] convention: positive offset shifts lyrics earlier (subtracts from line timestamps),
 * negative offset delays lyrics (adds to line timestamps).
 */
function shiftAndSort(entries: RawTimedEntry[], offsetMs: number): ShiftedTimedEntry[] {
  return entries
    .map((entry) => ({
      signedShiftedMs: entry.rawTimeMs - offsetMs,
      text: entry.text,
      order: entry.order,
    }))
    .sort((a, b) => {
      if (a.signedShiftedMs !== b.signedShiftedMs) {
        return a.signedShiftedMs - b.signedShiftedMs;
      }
      return a.order - b.order;
    });
}

function mergeTranslationsByTimestamp(
  origEntries: ShiftedTimedEntry[],
  transEntries: ShiftedTimedEntry[],
  toleranceMs: number
): Array<string | null> {
  const result: Array<string | null> = new Array(origEntries.length).fill(null);
  if (origEntries.length === 0 || transEntries.length === 0) {
    return result;
  }

  const candidatePairs: Array<{
    origIdx: number;
    transIdx: number;
    diffMs: number;
    origIsCredit: boolean;
  }> = [];
  let windowStart = 0;

  for (let i = 0; i < origEntries.length; i++) {
    const origTime = origEntries[i].signedShiftedMs;
    const origIsCredit = isCreditOnlyLine(origEntries[i].text);
    while (
      windowStart < transEntries.length &&
      transEntries[windowStart].signedShiftedMs < origTime - toleranceMs
    ) {
      windowStart += 1;
    }

    for (let j = windowStart; j < transEntries.length; j++) {
      const diff = transEntries[j].signedShiftedMs - origTime;
      if (diff > toleranceMs) break;
      candidatePairs.push({
        origIdx: i,
        transIdx: j,
        diffMs: Math.abs(diff),
        origIsCredit,
      });
    }
  }

  // Assign closest timestamp matches first, preferring vocal lines over credit lines on ties.
  candidatePairs.sort((a, b) => {
    if (a.diffMs !== b.diffMs) return a.diffMs - b.diffMs;
    if (a.origIsCredit !== b.origIsCredit) return a.origIsCredit ? 1 : -1;
    if (a.origIdx !== b.origIdx) return a.origIdx - b.origIdx;
    return a.transIdx - b.transIdx;
  });

  const usedOrig = new Set<number>();
  const usedTrans = new Set<number>();
  for (const pair of candidatePairs) {
    if (usedOrig.has(pair.origIdx) || usedTrans.has(pair.transIdx)) continue;
    usedOrig.add(pair.origIdx);
    usedTrans.add(pair.transIdx);
    result[pair.origIdx] = transEntries[pair.transIdx].text;
  }

  return result;
}

/**
 * Parse and align NetEase original LRC and tlyric translation by timestamp (never by line index).
 * If tlyric omits an explicit [offset:] tag, it inherits the original LRC offset so aligned lines stay paired.
 */
export function parseLrcTrack(
  lrcText: string,
  tlyricText = '',
  options: ParseLrcOptions = {}
): ParsedLrcTrack {
  const toleranceMs = options.toleranceMs ?? DEFAULT_TLYRIC_TOLERANCE_MS;
  const origStream = parseSingleStream(lrcText, false);
  const transStream = parseSingleStream(tlyricText, true);

  const effectiveOrigOffset = origStream.offsetMs;
  const effectiveTransOffset = transStream.hasExplicitOffset
    ? transStream.offsetMs
    : effectiveOrigOffset;

  const sortedOrig = shiftAndSort(origStream.entries, effectiveOrigOffset);
  const sortedTrans = shiftAndSort(transStream.entries, effectiveTransOffset);
  const matchedTrans = mergeTranslationsByTimestamp(sortedOrig, sortedTrans, toleranceMs);

  const mergedLines: LrcLine[] = sortedOrig.map((entry, idx) => ({
    timeMs: Math.max(0, entry.signedShiftedMs),
    text: entry.text,
    translation: matchedTrans[idx],
  }));

  const nonCreditLines = mergedLines.filter((line) => !isCreditOnlyLine(line.text));
  const isInstrumental =
    nonCreditLines.length === 0 &&
    Boolean(
      options.apiIsInstrumental ||
        origStream.foundInstrumentalText ||
        INSTRUMENTAL_TEXT_RE.test(lrcText)
    );

  if (isInstrumental) {
    return {
      lines: [],
      offsetMs: effectiveOrigOffset,
      metadata: origStream.metadata,
      hasSyncedLines: false,
      hasTranslation: false,
      isInstrumental: true,
      lastTimestampMs: null,
    };
  }

  const hasSyncedLines = mergedLines.length > 0;
  // Report translation availability strictly from non-credit vocal lines so it stays consistent with qualityTier.
  const hasTranslation = nonCreditLines.some((line) => line.translation !== null);
  const lastTimestampMs = hasSyncedLines ? mergedLines[mergedLines.length - 1].timeMs : null;

  return {
    lines: mergedLines,
    offsetMs: effectiveOrigOffset,
    metadata: origStream.metadata,
    hasSyncedLines,
    hasTranslation,
    isInstrumental: false,
    lastTimestampMs,
  };
}

/**
 * Rank parsed lyrics by completeness, bilingual availability, and timeline coherence with trackDurationMs.
 */
export function evaluateLyricQuality(
  parsed: ParsedLrcTrack,
  trackDurationMs: number
): LyricQualityAssessment {
  if (parsed.isInstrumental) {
    return {
      tier: 'instrumental',
      score: 1,
      isDurationCoherent: true,
      usableLineCount: 0,
    };
  }

  const usableLines = parsed.lines.filter((line) => !isCreditOnlyLine(line.text));
  if (!parsed.hasSyncedLines || usableLines.length === 0) {
    return {
      tier: 'empty',
      score: 0,
      isDurationCoherent: false,
      usableLineCount: 0,
    };
  }

  // Reject pseudo-synced lyrics where all timestamps collapse to one value (e.g. all [00:00.00] or clamped offset).
  const distinctTimestamps = new Set(usableLines.map((line) => line.timeMs)).size;
  if (usableLines.length >= 3 && distinctTimestamps <= 1) {
    return {
      tier: 'empty',
      score: 0,
      isDurationCoherent: false,
      usableLineCount: 0,
    };
  }

  const lastMs = usableLines[usableLines.length - 1].timeMs;
  let isDurationCoherent = true;
  if (trackDurationMs > 0) {
    if (lastMs > trackDurationMs + DURATION_OVERFLOW_GRACE_MS) {
      isDurationCoherent = false;
    } else if (
      trackDurationMs >= LONG_TRACK_STUB_THRESHOLD_MS &&
      lastMs < STUB_MAX_TIMESTAMP_MS
    ) {
      isDurationCoherent = false;
    }
  }

  const hasUsableTranslation = usableLines.some((line) => line.translation !== null);

  if (hasUsableTranslation && isDurationCoherent) {
    return {
      tier: 'bilingual_coherent',
      score: 5,
      isDurationCoherent: true,
      usableLineCount: usableLines.length,
    };
  }
  if (isDurationCoherent) {
    return {
      tier: 'original_coherent',
      score: 4,
      isDurationCoherent: true,
      usableLineCount: usableLines.length,
    };
  }
  if (hasUsableTranslation) {
    return {
      tier: 'bilingual_incoherent',
      score: 3,
      isDurationCoherent: false,
      usableLineCount: usableLines.length,
    };
  }
  return {
    tier: 'original_incoherent',
    score: 2,
    isDurationCoherent: false,
    usableLineCount: usableLines.length,
  };
}
