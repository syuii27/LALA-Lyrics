import type {
  AlternateLyricTrace,
  ItunesLookupFn,
  LyricQualityAssessment,
  MatchedSongSummary,
  MatchResult,
  NegativeCacheEntry,
  NeteaseLyricFn,
  NeteaseSearchFn,
  NormalizedTrack,
  ParsedLrcTrack,
  RankedCandidate,
  ResolvedLyricsResult,
  ResolvedLyricsStatus,
} from './types.ts';
import { matchTrack } from './matcher.ts';
import { evaluateLyricQuality, parseLrcTrack } from './lrc-parser.ts';

export const DEFAULT_MAX_LYRICS_CACHE_ENTRIES = 50;
export const DEFAULT_DEBOUNCE_MS = 400;
const MAX_ALTERNATES_TO_PROBE = 3;

export interface ResolveLyricsDeps {
  itunesLookup?: ItunesLookupFn;
  neteaseSearch: NeteaseSearchFn;
  neteaseLyric: NeteaseLyricFn;
  lyricsCache?: Map<string, ResolvedLyricsResult>;
  maxLyricsCacheEntries?: number;
  negativeCache?: Map<string, NegativeCacheEntry>;
  negativeCacheTtlMs?: number;
  maxNegativeCacheEntries?: number;
  bypassCache?: boolean;
  nowMs?: () => number;
}

export interface ResolveLyricsDetailedResult {
  resolved: ResolvedLyricsResult;
  matchResult: MatchResult | null;
}

export function getLyricsCacheEntry(
  cache: Map<string, ResolvedLyricsResult>,
  trackKey: string
): ResolvedLyricsResult | null {
  const existing = cache.get(trackKey);
  if (!existing) return null;
  // Refresh LRU order on read.
  cache.delete(trackKey);
  cache.set(trackKey, existing);
  return {
    ...existing,
    fromSessionCache: true,
  };
}

export function setLyricsCacheEntry(
  cache: Map<string, ResolvedLyricsResult>,
  entry: ResolvedLyricsResult,
  maxEntries: number = DEFAULT_MAX_LYRICS_CACHE_ENTRIES
): void {
  if (entry.status === 'error' || entry.rateLimited) {
    return;
  }
  const normalized: ResolvedLyricsResult = {
    ...entry,
    fromSessionCache: false,
  };
  cache.delete(entry.trackKey);
  cache.set(entry.trackKey, normalized);
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

interface CandidateLyricEvaluation {
  alt: RankedCandidate;
  parsed: ParsedLrcTrack;
  quality: LyricQualityAssessment;
}

function shouldReplaceBest(
  currentBest: CandidateLyricEvaluation,
  incoming: CandidateLyricEvaluation
): boolean {
  const bestHasSynced = currentBest.quality.score >= 2;
  const incHasSynced = incoming.quality.score >= 2;

  // Always prefer usable synced lyrics over empty shells or instrumental-only stubs.
  if (!bestHasSynced && incHasSynced) return true;
  if (bestHasSynced && !incHasSynced) return false;

  if (bestHasSynced && incHasSynced) {
    // Do not trade an exact-duration match's usable lyrics for a duration-mismatched version.
    if (
      currentBest.alt.confidence !== 'version_warning' &&
      incoming.alt.confidence === 'version_warning'
    ) {
      return false;
    }
    return incoming.quality.score > currentBest.quality.score;
  }

  // Both lack usable vocal lyrics: instrumental (1) beats empty (0).
  return incoming.quality.score > currentBest.quality.score;
}

export function createEmptyResolvedResult(
  trackKey: string,
  status: ResolvedLyricsStatus,
  overrides: Partial<ResolvedLyricsResult> = {}
): ResolvedLyricsResult {
  return {
    trackKey,
    status,
    confidence: 'unmatched',
    versionWarning: null,
    matchedSong: null,
    lines: [],
    offsetMs: 0,
    hasTranslation: false,
    qualityTier: null,
    alternatesTried: [],
    queriesRunCount: 0,
    resolvedAtMs: Date.now(),
    fromSessionCache: false,
    rateLimited: false,
    retryAtMs: null,
    error: null,
    ...overrides,
  };
}

function makeFailedAlternateTrace(
  alt: RankedCandidate,
  opts: {
    httpStatus?: number | null;
    code?: number | null;
    isRateLimited?: boolean;
    error: string;
  }
): AlternateLyricTrace {
  return {
    songId: alt.candidate.id,
    songName: alt.candidate.name,
    confidence: alt.confidence,
    durDiffMs: alt.score.durDiffMs,
    ok: false,
    httpStatus: opts.httpStatus ?? null,
    code: opts.code ?? null,
    isRateLimited: Boolean(opts.isRateLimited),
    qualityTier: null,
    lineCount: 0,
    hasTranslation: false,
    error: opts.error,
  };
}

function buildMatchedSongSummary(alt: RankedCandidate): MatchedSongSummary {
  return {
    id: alt.candidate.id,
    name: alt.candidate.name,
    artists: alt.candidate.artists.map((a) => a.name).filter(Boolean).join('/'),
    album: alt.candidate.album,
    durationMs: alt.candidate.durationMs,
    durDiffMs: alt.score.durDiffMs,
  };
}

/**
 * End-to-end pure lyrics resolver:
 * 1) Session RAM cache lookup (0 network calls on hit)
 * 2) Multi-strategy matchTrack()
 * 3) Lazy Top-3 alternate lyric probing with quality-aware selection and early exit on coherent bilingual lyrics
 */
export async function resolveTrackLyricsDetailed(
  track: NormalizedTrack,
  deps: ResolveLyricsDeps
): Promise<ResolveLyricsDetailedResult> {
  const now = (deps.nowMs ?? Date.now)();
  const maxCacheEntries = deps.maxLyricsCacheEntries ?? DEFAULT_MAX_LYRICS_CACHE_ENTRIES;

  if (!deps.bypassCache && deps.lyricsCache) {
    const cached = getLyricsCacheEntry(deps.lyricsCache, track.trackKey);
    if (cached) {
      return { resolved: cached, matchResult: null };
    }
  }

  if (deps.bypassCache && deps.negativeCache) {
    deps.negativeCache.delete(track.trackKey);
  }

  const matchResult = await matchTrack(track, {
    itunesLookup: deps.itunesLookup,
    neteaseSearch: deps.neteaseSearch,
    negativeCache: deps.negativeCache,
    negativeCacheTtlMs: deps.negativeCacheTtlMs,
    maxNegativeCacheEntries: deps.maxNegativeCacheEntries,
    nowMs: deps.nowMs,
  });

  if (matchResult.status === 'error') {
    return {
      resolved: createEmptyResolvedResult(track.trackKey, 'error', {
        queriesRunCount: matchResult.queriesRun.length,
        resolvedAtMs: now,
        rateLimited: matchResult.rateLimited,
        error: matchResult.error ?? 'Failed to match track',
      }),
      matchResult,
    };
  }

  if (matchResult.status === 'unmatched' || !matchResult.selected) {
    // When bypassing cache and confirming an unmatched track, clear any stale positive cache entry.
    if (deps.bypassCache && deps.lyricsCache) {
      deps.lyricsCache.delete(track.trackKey);
    }
    return {
      resolved: createEmptyResolvedResult(track.trackKey, 'unmatched', {
        queriesRunCount: matchResult.queriesRun.length,
        resolvedAtMs: now,
        fromSessionCache: matchResult.fromNegativeCache,
      }),
      matchResult,
    };
  }

  const alternates =
    matchResult.sameSongAlternates.length > 0
      ? matchResult.sameSongAlternates.slice(0, MAX_ALTERNATES_TO_PROBE)
      : [matchResult.selected];
  const refDurationMs =
    track.durationMs > 0 ? track.durationMs : matchResult.enrichedVariants[0]?.durationMs ?? 0;

  const alternatesTried: AlternateLyricTrace[] = [];
  let best: CandidateLyricEvaluation | null = null;
  let hadLyricError = false;
  let rateLimited = matchResult.rateLimited;
  let lastError: string | null = matchResult.error;

  for (const alt of alternates) {
    // Never issue lyric requests if the search phase already hit rate limiting.
    if (rateLimited) {
      hadLyricError = true;
      lastError = lastError ?? 'NetEase rate limited during search';
      break;
    }

    let lyricRes;
    try {
      lyricRes = await deps.neteaseLyric(alt.candidate.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      hadLyricError = true;
      lastError = msg;
      alternatesTried.push(makeFailedAlternateTrace(alt, { error: msg }));
      // Abort remaining alternates immediately on network unreachable / timeout errors.
      break;
    }

    if (lyricRes.isRateLimited || !lyricRes.ok) {
      const isRl = Boolean(lyricRes.isRateLimited);
      if (isRl) rateLimited = true;
      hadLyricError = true;
      lastError =
        lyricRes.error ??
        (isRl
          ? `NetEase lyric rate limit (${lyricRes.code ?? lyricRes.httpStatus})`
          : `NetEase lyric error (HTTP ${lyricRes.httpStatus}, code ${lyricRes.code})`);
      alternatesTried.push(
        makeFailedAlternateTrace(alt, {
          httpStatus: lyricRes.httpStatus,
          code: lyricRes.code,
          isRateLimited: isRl,
          error: lastError,
        })
      );
      // Abort remaining alternates immediately on rate-limit, HTTP, timeout, or unreachable failures.
      break;
    }

    const parsed = parseLrcTrack(lyricRes.lrc, lyricRes.tlyric, {
      apiIsInstrumental: lyricRes.isInstrumental,
    });
    const quality = evaluateLyricQuality(parsed, refDurationMs);

    alternatesTried.push({
      songId: alt.candidate.id,
      songName: alt.candidate.name,
      confidence: alt.confidence,
      durDiffMs: alt.score.durDiffMs,
      ok: true,
      httpStatus: lyricRes.httpStatus,
      code: lyricRes.code,
      isRateLimited: false,
      qualityTier: quality.tier,
      lineCount: parsed.lines.length,
      hasTranslation: parsed.hasTranslation,
      error: null,
    });

    const evaluation: CandidateLyricEvaluation = { alt, parsed, quality };
    if (!best || shouldReplaceBest(best, evaluation)) {
      best = evaluation;
    }

    // Fast exit once a coherent bilingual lyric is obtained.
    if (best.quality.tier === 'bilingual_coherent') {
      break;
    }
  }

  // If no usable result was obtained (including Top-1 empty shell followed by Top-2 error/rate-limit),
  // surface status='error' so cooldown and retry logic engage instead of falsely claiming no_lyrics.
  if (!best || (best.quality.tier === 'empty' && hadLyricError)) {
    return {
      resolved: createEmptyResolvedResult(track.trackKey, 'error', {
        confidence: matchResult.confidence,
        versionWarning: matchResult.versionWarning,
        matchedSong: buildMatchedSongSummary(matchResult.selected),
        alternatesTried,
        queriesRunCount: matchResult.queriesRun.length,
        resolvedAtMs: now,
        rateLimited,
        error: lastError ?? 'Failed to fetch lyrics from NetEase',
      }),
      matchResult,
    };
  }

  const status: ResolvedLyricsStatus =
    best.quality.tier === 'instrumental'
      ? 'instrumental'
      : best.quality.tier === 'empty'
        ? 'no_lyrics'
        : 'ready';
  const isReady = status === 'ready';

  const resolved: ResolvedLyricsResult = {
    trackKey: track.trackKey,
    status,
    confidence: best.alt.confidence,
    versionWarning: best.alt.confidence === 'version_warning' ? 'duration_mismatch' : null,
    matchedSong: buildMatchedSongSummary(best.alt),
    lines: isReady ? best.parsed.lines : [],
    offsetMs: best.parsed.offsetMs,
    hasTranslation: isReady && best.parsed.hasTranslation,
    qualityTier: best.quality.tier,
    alternatesTried,
    queriesRunCount: matchResult.queriesRun.length,
    resolvedAtMs: now,
    fromSessionCache: false,
    rateLimited,
    error: null,
  };

  // Cache only complete, non-rate-limited outcomes so transient errors never poison session RAM.
  const canCache =
    !rateLimited && (best.quality.tier === 'bilingual_coherent' || !hadLyricError);
  if (deps.lyricsCache && canCache) {
    setLyricsCacheEntry(deps.lyricsCache, resolved, maxCacheEntries);
  }

  return { resolved, matchResult };
}

export async function resolveTrackLyrics(
  track: NormalizedTrack,
  deps: ResolveLyricsDeps
): Promise<ResolvedLyricsResult> {
  const { resolved } = await resolveTrackLyricsDetailed(track, deps);
  return resolved;
}

export interface CooldownState {
  untilMs: number;
  isRateLimit: boolean;
}

export interface TrackResolutionCoordinatorDeps {
  resolveTrack: (track: NormalizedTrack) => Promise<ResolvedLyricsResult>;
  getCachedResult?: (trackKey: string) => ResolvedLyricsResult | null;
  isInNegativeCache?: (trackKey: string) => boolean;
  getCooldownState?: () => CooldownState;
  debounceMs?: number;
  nowMs?: () => number;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  onStateChange?: (resolved: ResolvedLyricsResult | null) => void;
}

export interface TrackResolutionCoordinator {
  onActiveTrack: (track: NormalizedTrack | null) => void;
  getCurrentResolved: () => ResolvedLyricsResult | null;
  getActiveTrackKey: () => string | null;
  setExternalResolved: (resolved: ResolvedLyricsResult) => void;
  isPendingOrInFlight: (trackKey: string) => boolean;
  dispose: () => void;
}

/**
 * Pure debounce + in-flight deduplication coordinator for track switches.
 * - Rapid track skips cancel pending timers so intermediate tracks never trigger network calls.
 * - Session cache hits bypass debounce and resolve immediately.
 * - Concurrent triggers for the same trackKey share a single in-flight request.
 * - Stale completions from an earlier track never overwrite the currently active track's state.
 */
export function createTrackResolutionCoordinator(
  deps: TrackResolutionCoordinatorDeps
): TrackResolutionCoordinator {
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const nowMs = deps.nowMs ?? Date.now;
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  let activeTrackKey: string | null = null;
  let currentResolved: ResolvedLyricsResult | null = null;
  let pendingTimer: unknown = null;
  let pendingTrackKey: string | null = null;
  const trackGenerations = new Map<string, number>();
  let disposed = false;
  const inFlight = new Map<string, Promise<ResolvedLyricsResult>>();

  function getTrackGeneration(trackKey: string): number {
    return trackGenerations.get(trackKey) ?? 0;
  }

  function bumpTrackGeneration(trackKey: string): void {
    trackGenerations.set(trackKey, getTrackGeneration(trackKey) + 1);
  }

  function clearPending() {
    if (pendingTimer !== null) {
      clearTimer(pendingTimer);
      pendingTimer = null;
    }
    pendingTrackKey = null;
  }

  function emit(next: ResolvedLyricsResult | null) {
    currentResolved = next;
    deps.onStateChange?.(next);
  }

  function tryEmitCached(trackKey: string): boolean {
    const cached = deps.getCachedResult?.(trackKey) ?? null;
    if (cached) {
      emit(cached);
      return true;
    }
    if (deps.isInNegativeCache?.(trackKey)) {
      emit(
        createEmptyResolvedResult(trackKey, 'unmatched', {
          resolvedAtMs: nowMs(),
          fromSessionCache: true,
        })
      );
      return true;
    }
    return false;
  }

  function makeCooldownError(
    trackKey: string,
    remainingMs: number,
    untilMs: number,
    isRateLimit: boolean
  ): ResolvedLyricsResult {
    const waitSec = Math.max(1, Math.ceil(remainingMs / 1000));
    return createEmptyResolvedResult(trackKey, 'error', {
      resolvedAtMs: nowMs(),
      rateLimited: isRateLimit,
      retryAtMs: untilMs,
      error: isRateLimit
        ? `NetEase rate limit cooldown (${waitSec}s remaining)`
        : `NetEase unavailable cooldown (${waitSec}s remaining)`,
    });
  }

  function getCooldown(): CooldownState {
    return deps.getCooldownState ? deps.getCooldownState() : { untilMs: 0, isRateLimit: true };
  }

  function startResolve(track: NormalizedTrack): Promise<ResolvedLyricsResult> {
    const existing = inFlight.get(track.trackKey);
    if (existing) {
      return existing;
    }

    const startGeneration = getTrackGeneration(track.trackKey);
    let rawPromise: Promise<ResolvedLyricsResult>;
    try {
      rawPromise = Promise.resolve(deps.resolveTrack(track));
    } catch (err) {
      rawPromise = Promise.reject(err);
    }

    const promise = rawPromise
      .catch((err) =>
        createEmptyResolvedResult(track.trackKey, 'error', {
          resolvedAtMs: nowMs(),
          error: err instanceof Error ? err.message : String(err),
        })
      )
      .then((result) => {
        if (
          !disposed &&
          startGeneration === getTrackGeneration(track.trackKey) &&
          activeTrackKey === track.trackKey
        ) {
          emit(result);
        }
        return result;
      })
      .finally(() => {
        if (inFlight.get(track.trackKey) === promise) {
          inFlight.delete(track.trackKey);
        }
      });

    inFlight.set(track.trackKey, promise);
    return promise;
  }

  function onActiveTrack(track: NormalizedTrack | null): void {
    if (disposed) return;

    if (!track) {
      clearPending();
      activeTrackKey = null;
      if (currentResolved !== null) {
        emit(null);
      }
      return;
    }

    const key = track.trackKey;
    const isSameTrack = activeTrackKey === key;

    if (isSameTrack) {
      if (currentResolved && currentResolved.trackKey === key) {
        // Only retry automatically when an explicit cooldown-deferred error (retryAtMs > 0) has expired.
        const isCooldownDeferredError =
          currentResolved.status === 'error' &&
          typeof currentResolved.retryAtMs === 'number' &&
          currentResolved.retryAtMs > 0;
        const cooldown = getCooldown();
        if (!isCooldownDeferredError || cooldown.untilMs - nowMs() > 0) {
          return;
        }
      } else if (pendingTrackKey === key || inFlight.has(key)) {
        return;
      }
    } else {
      activeTrackKey = key;
      clearPending();
    }

    // Check fast-path caches before emitting null so cached track switches emit only once.
    if (tryEmitCached(key)) {
      return;
    }

    // Clear stale previous track (or expired cooldown error) before waiting on network/in-flight.
    if (currentResolved !== null) {
      emit(null);
    }

    // Reuse an already in-flight request for this trackKey without extra debounce.
    if (inFlight.has(key)) {
      return;
    }

    // Debounce network-bound resolution for rapid track skips.
    pendingTrackKey = key;
    pendingTimer = setTimer(() => {
      pendingTimer = null;
      pendingTrackKey = null;

      if (disposed || activeTrackKey !== key) {
        return;
      }

      if (tryEmitCached(key)) {
        return;
      }

      const cooldown = getCooldown();
      const remaining = cooldown.untilMs - nowMs();
      if (remaining > 0) {
        emit(makeCooldownError(key, remaining, cooldown.untilMs, cooldown.isRateLimit));
        return;
      }

      void startResolve(track);
    }, debounceMs);
  }

  return {
    onActiveTrack,
    getCurrentResolved: () => currentResolved,
    getActiveTrackKey: () => activeTrackKey,
    setExternalResolved(resolved: ResolvedLyricsResult) {
      if (disposed) return;
      if (activeTrackKey === null || activeTrackKey === resolved.trackKey) {
        // Invalidate only in-flight requests for this specific trackKey so other tracks never turn into zombies.
        bumpTrackGeneration(resolved.trackKey);
        inFlight.delete(resolved.trackKey);
        activeTrackKey = resolved.trackKey;
        clearPending();
        emit(resolved);
      }
    },
    isPendingOrInFlight(trackKey: string) {
      return pendingTrackKey === trackKey || inFlight.has(trackKey);
    },
    dispose() {
      disposed = true;
      clearPending();
      inFlight.clear();
    },
  };
}
