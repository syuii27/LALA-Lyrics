import test from 'node:test';
import assert from 'node:assert/strict';
import type {
  NegativeCacheEntry,
  NeteaseLyricFn,
  NeteaseLyricResponse,
  NeteaseSearchFn,
  NeteaseSongCandidate,
  NormalizedTrack,
  ResolvedLyricsResult,
} from '../src/core/types.ts';
import {
  createTrackResolutionCoordinator,
  getLyricsCacheEntry,
  resolveTrackLyrics,
  setLyricsCacheEntry,
} from '../src/core/lyrics-resolver.ts';

function makeTrack(overrides: Partial<NormalizedTrack> = {}): NormalizedTrack {
  return {
    trackKey: 'catalog:100',
    catalogId: null,
    catalogIdSource: 'none',
    libraryId: null,
    isLibrary: false,
    title: 'Sample Song',
    artist: 'Band A',
    album: 'Sample Single',
    durationMs: 200_000,
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<NeteaseSongCandidate> = {}): NeteaseSongCandidate {
  return {
    id: 1,
    name: 'Sample Song',
    alias: [],
    tns: [],
    artists: [{ id: 10, name: 'Band A', alias: [], tns: [] }],
    album: 'Sample Single',
    durationMs: 200_000,
    ...overrides,
  };
}

function makeLyricRes(overrides: Partial<NeteaseLyricResponse> = {}): NeteaseLyricResponse {
  return {
    ok: true,
    httpStatus: 200,
    code: 200,
    isRateLimited: false,
    lrc: '',
    tlyric: '',
    isInstrumental: false,
    error: null,
    ...overrides,
  };
}

const BILINGUAL_LRC = '[00:10.00]Line 1\n[01:00.00]Line 2\n[03:00.00]Line 3';
const BILINGUAL_TLYRIC = '[00:10.00]第一句\n[01:00.00]第二句\n[03:00.00]第三句';
const OVERFLOW_LRC = '[00:10.00]Line 1\n[01:00.00]Line 2\n[04:30.00]Way past end';
const OVERFLOW_TLYRIC = '[00:10.00]第一句\n[01:00.00]第二句\n[04:30.00]超长版本';

test('resolveTrackLyrics early-exits on Top-1 coherent bilingual and skips empty shells to pick Top-2 bilingual', async () => {
  const candidates = [
    makeCandidate({ id: 101, durationMs: 200_000 }),
    makeCandidate({ id: 102, durationMs: 200_100 }),
    makeCandidate({ id: 103, durationMs: 200_200 }),
  ];
  const search: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: candidates,
    error: null,
  });

  // Case 1: Top-1 is already bilingual_coherent -> only 1 lyric call
  const fetchedIds1: number[] = [];
  const lyric1: NeteaseLyricFn = async (songId) => {
    fetchedIds1.push(songId);
    return makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC });
  };
  const res1 = await resolveTrackLyrics(makeTrack(), { neteaseSearch: search, neteaseLyric: lyric1 });
  assert.equal(res1.status, 'ready');
  assert.equal(res1.qualityTier, 'bilingual_coherent');
  assert.equal(res1.matchedSong?.id, 101);
  assert.deepEqual(fetchedIds1, [101]);

  // Case 2: Top-1 is empty shell, Top-2 is bilingual_coherent -> skips Top-1, stops before Top-3
  const fetchedIds2: number[] = [];
  const lyric2: NeteaseLyricFn = async (songId) => {
    fetchedIds2.push(songId);
    if (songId === 101) {
      return makeLyricRes({ lrc: '[00:00.00]作词 : X\n[00:01.00]作曲 : Y' });
    }
    if (songId === 102) {
      return makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC });
    }
    return makeLyricRes({ lrc: BILINGUAL_LRC });
  };
  const res2 = await resolveTrackLyrics(makeTrack(), { neteaseSearch: search, neteaseLyric: lyric2 });
  assert.equal(res2.status, 'ready');
  assert.equal(res2.matchedSong?.id, 102);
  assert.equal(res2.hasTranslation, true);
  assert.deepEqual(fetchedIds2, [101, 102]);

  // Case 3: Top-1 is original_coherent, Top-2 is bilingual_incoherent (past end) -> keeps Top-1
  const lyric3: NeteaseLyricFn = async (songId) => {
    if (songId === 101) {
      return makeLyricRes({ lrc: BILINGUAL_LRC });
    }
    if (songId === 102) {
      return makeLyricRes({ lrc: OVERFLOW_LRC, tlyric: OVERFLOW_TLYRIC });
    }
    return makeLyricRes({ lrc: '' });
  };
  const res3 = await resolveTrackLyrics(makeTrack(), { neteaseSearch: search, neteaseLyric: lyric3 });
  assert.equal(res3.status, 'ready');
  assert.equal(res3.matchedSong?.id, 101);
  assert.equal(res3.qualityTier, 'original_coherent');
  assert.equal(res3.hasTranslation, false);
});

test('resolveTrackLyrics protects exact-duration original from version_warning downgrade, but allows version_warning rescue of empty shell', async () => {
  const candidates = [
    makeCandidate({ id: 201, durationMs: 200_000 }), // strong
    makeCandidate({ id: 202, durationMs: 215_000 }), // version_warning (+15s)
  ];
  const search: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: candidates,
    error: null,
  });

  // Top-1 (strong) has coherent original; Top-2 (version_warning) has bilingual -> keep Top-1
  const resKeepExact = await resolveTrackLyrics(makeTrack(), {
    neteaseSearch: search,
    neteaseLyric: async (songId) =>
      songId === 201
        ? makeLyricRes({ lrc: BILINGUAL_LRC })
        : makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC }),
  });
  assert.equal(resKeepExact.matchedSong?.id, 201);
  assert.equal(resKeepExact.versionWarning, null);

  // Top-1 (strong) is empty shell; Top-2 (version_warning) has bilingual -> adopt Top-2 WITH versionWarning
  const resRescue = await resolveTrackLyrics(makeTrack(), {
    neteaseSearch: search,
    neteaseLyric: async (songId) =>
      songId === 201
        ? makeLyricRes({ lrc: '' })
        : makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC }),
  });
  assert.equal(resRescue.status, 'ready');
  assert.equal(resRescue.matchedSong?.id, 202);
  assert.equal(resRescue.confidence, 'version_warning');
  assert.equal(resRescue.versionWarning, 'duration_mismatch');
});

test('resolveTrackLyrics handles instrumental, no_lyrics, rate-limit abort, and session LRU cache round-trip', async () => {
  const lyricsCache = new Map<string, ResolvedLyricsResult>();
  let searchCalls = 0;
  let lyricCalls = 0;

  const search: NeteaseSearchFn = async () => {
    searchCalls += 1;
    return {
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [
        makeCandidate({ id: 301, durationMs: 200_000 }),
        makeCandidate({ id: 302, durationMs: 200_000 }),
        makeCandidate({ id: 303, durationMs: 200_000 }),
      ],
      error: null,
    };
  };

  // Rate limit on Alt #2 aborts Alt #3 and does not cache partial result
  const probed: number[] = [];
  const rateLimitedRes = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:rl' }), {
    neteaseSearch: search,
    neteaseLyric: async (songId) => {
      lyricCalls += 1;
      probed.push(songId);
      if (songId === 301) return makeLyricRes({ lrc: BILINGUAL_LRC });
      return makeLyricRes({ ok: false, httpStatus: 429, isRateLimited: true, error: 'HTTP 429' });
    },
    lyricsCache,
  });
  assert.equal(rateLimitedRes.status, 'ready');
  assert.equal(rateLimitedRes.rateLimited, true);
  assert.deepEqual(probed, [301, 302]);
  assert.equal(lyricsCache.size, 0);

  // Instrumental track is cached; replay triggers 0 network calls
  const instRes = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:inst' }), {
    neteaseSearch: async () => {
      searchCalls += 1;
      return {
        ok: true,
        httpStatus: 200,
        code: 200,
        message: null,
        isRateLimited: false,
        songs: [makeCandidate({ id: 401 })],
        error: null,
      };
    },
    neteaseLyric: async () => {
      lyricCalls += 1;
      return makeLyricRes({ isInstrumental: true, lrc: '[99:00.00]纯音乐，请欣赏' });
    },
    lyricsCache,
  });
  assert.equal(instRes.status, 'instrumental');
  assert.equal(lyricsCache.size, 1);

  const searchBeforeReplay = searchCalls;
  const lyricBeforeReplay = lyricCalls;
  const replay = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:inst' }), {
    neteaseSearch: search,
    neteaseLyric: async () => makeLyricRes(),
    lyricsCache,
  });
  assert.equal(replay.fromSessionCache, true);
  assert.equal(replay.status, 'instrumental');
  assert.equal(searchCalls, searchBeforeReplay);
  assert.equal(lyricCalls, lyricBeforeReplay);

  // All-empty alternates return no_lyrics
  const emptyRes = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:empty' }), {
    neteaseSearch: async () => ({
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [makeCandidate({ id: 501 })],
      error: null,
    }),
    neteaseLyric: async () => makeLyricRes({ lrc: '' }),
    lyricsCache,
  });
  assert.equal(emptyRes.status, 'no_lyrics');

  // LRU eviction keeps recently-read entries and evicts oldest
  const smallCache = new Map<string, ResolvedLyricsResult>();
  setLyricsCacheEntry(smallCache, { ...instRes, trackKey: 'k1' }, 2);
  setLyricsCacheEntry(smallCache, { ...instRes, trackKey: 'k2' }, 2);
  // Touch k1 so k2 becomes least-recently-used
  assert.equal(getLyricsCacheEntry(smallCache, 'k1')?.fromSessionCache, true);
  setLyricsCacheEntry(smallCache, { ...instRes, trackKey: 'k3' }, 2);
  assert.equal(smallCache.has('k2'), false);
  assert.deepEqual([...smallCache.keys()], ['k1', 'k3']);
});

test('createTrackResolutionCoordinator debounces rapid skips, deduplicates in-flight requests, bypasses debounce on cache hits, and guards stale completions', async () => {
  const timers = new Map<number, { fn: () => void; ms: number }>();
  let nextTimerId = 1;
  const runAllTimers = () => {
    const entries = [...timers.entries()];
    timers.clear();
    for (const [, t] of entries) {
      t.fn();
    }
  };

  const lyricsCache = new Map<string, ResolvedLyricsResult>();
  const negativeCache = new Map<string, NegativeCacheEntry>();
  let fakeNow = 10_000;
  let rateLimitUntil = 0;

  const resolvers = new Map<string, (res: ResolvedLyricsResult) => void>();
  const startedKeys: string[] = [];
  const emitted: Array<ResolvedLyricsResult | null> = [];

  const makeReady = (trackKey: string): ResolvedLyricsResult => ({
    trackKey,
    status: 'ready',
    confidence: 'strong',
    versionWarning: null,
    matchedSong: { id: 1, name: trackKey, artists: 'Band', album: 'A', durationMs: 200_000, durDiffMs: 0 },
    lines: [{ timeMs: 1000, text: 'Hi', translation: '你好' }],
    offsetMs: 0,
    hasTranslation: true,
    qualityTier: 'bilingual_coherent',
    alternatesTried: [],
    queriesRunCount: 1,
    resolvedAtMs: fakeNow,
    fromSessionCache: false,
    rateLimited: false,
    error: null,
  });

  const coordinator = createTrackResolutionCoordinator({
    debounceMs: 400,
    nowMs: () => fakeNow,
    setTimer: (fn, ms) => {
      const id = nextTimerId++;
      timers.set(id, { fn, ms });
      return id;
    },
    clearTimer: (handle) => {
      timers.delete(handle as number);
    },
    getCachedResult: (key) => getLyricsCacheEntry(lyricsCache, key),
    isInNegativeCache: (key) => negativeCache.has(key),
    getCooldownState: () => ({ untilMs: rateLimitUntil, isRateLimit: true }),
    resolveTrack: (track) => {
      startedKeys.push(track.trackKey);
      return new Promise<ResolvedLyricsResult>((resolve) => {
        resolvers.set(track.trackKey, resolve);
      });
    },
    onStateChange: (state) => {
      emitted.push(state);
    },
  });

  // 1. Rapid skip A -> B -> C within debounce window: only C starts network request
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:A' }));
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:B' }));
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:C' }));
  // Repeated event for C during debounce does not schedule a second timer
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:C' }));
  assert.equal(timers.size, 1);
  runAllTimers();
  assert.deepEqual(startedKeys, ['track:C']);

  // 2. Repeated event for C while in-flight is deduplicated
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:C' }));
  assert.deepEqual(startedKeys, ['track:C']);

  // 3. Switch C -> D while C is still in-flight, then back to C: reuses C's single in-flight promise
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:D' }));
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:C' }));
  assert.equal(timers.size, 0);
  assert.deepEqual(startedKeys, ['track:C']);

  // 4. Switch to D and let D start; finish D first, then finish stale C -> C must NOT overwrite D
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:D' }));
  runAllTimers();
  assert.deepEqual(startedKeys, ['track:C', 'track:D']);

  const resD = makeReady('track:D');
  setLyricsCacheEntry(lyricsCache, resD);
  resolvers.get('track:D')!(resD);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(coordinator.getCurrentResolved()?.trackKey, 'track:D');

  const resC = makeReady('track:C');
  setLyricsCacheEntry(lyricsCache, resC);
  resolvers.get('track:C')!(resC);
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(coordinator.getCurrentResolved()?.trackKey, 'track:D');

  // 5. Cache hit bypasses debounce immediately (even during active rate-limit cooldown!)
  // and emits ONLY the cached result without a spurious intermediate emit(null).
  rateLimitUntil = fakeNow + 60_000;
  const emitLenBeforeCacheSwitch = emitted.length;
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:C' }));
  assert.equal(timers.size, 0);
  assert.equal(emitted.length, emitLenBeforeCacheSwitch + 1);
  assert.equal(emitted[emitted.length - 1]?.trackKey, 'track:C');
  assert.equal(coordinator.getCurrentResolved()?.trackKey, 'track:C');
  assert.equal(coordinator.getCurrentResolved()?.fromSessionCache, true);

  // 6. Negative cache hit bypasses debounce & cooldown immediately
  negativeCache.set('track:miss', { cachedAtMs: fakeNow, reason: 'no_confident_match' });
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:miss' }));
  assert.equal(timers.size, 0);
  assert.equal(coordinator.getCurrentResolved()?.status, 'unmatched');
  assert.equal(coordinator.getCurrentResolved()?.fromSessionCache, true);

  // 7. Uncached track during cooldown emits rate-limit error without calling resolveTrack;
  // once cooldown expires, a subsequent heartbeat for the SAME track recovers automatically.
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:E' }));
  runAllTimers();
  assert.deepEqual(startedKeys, ['track:C', 'track:D']);
  assert.equal(coordinator.getCurrentResolved()?.status, 'error');
  assert.equal(coordinator.getCurrentResolved()?.rateLimited, true);
  assert.equal(coordinator.getCurrentResolved()?.retryAtMs, rateLimitUntil);

  // Still inside cooldown -> remains blocked without retrying
  fakeNow += 30_000;
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:E' }));
  runAllTimers();
  assert.deepEqual(startedKeys, ['track:C', 'track:D']);

  // Past cooldown -> same track recovers and starts resolution
  fakeNow += 35_000;
  coordinator.onActiveTrack(makeTrack({ trackKey: 'track:E' }));
  runAllTimers();
  assert.deepEqual(startedKeys, ['track:C', 'track:D', 'track:E']);
  resolvers.get('track:E')!(makeReady('track:E'));
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(coordinator.getCurrentResolved()?.trackKey, 'track:E');
  assert.equal(coordinator.getCurrentResolved()?.status, 'ready');

  // Playback cleared (null) immediately clears state and cancels any pending timer
  coordinator.onActiveTrack(null);
  assert.equal(coordinator.getCurrentResolved(), null);
  assert.equal(emitted[emitted.length - 1], null);
  coordinator.dispose();
});

test('resolveTrackLyrics aborts lyric requests when search hit rate-limit or lyric endpoint fails/times out', async () => {
  // Round 1 returns version_warning (no strong early exit); Round 2 hits HTTP 429 -> 0 lyric calls allowed
  let searchRound = 0;
  let lyricCalls = 0;
  const rateLimitedSearch: NeteaseSearchFn = async () => {
    searchRound += 1;
    if (searchRound === 1) {
      return {
        ok: true,
        httpStatus: 200,
        code: 200,
        message: null,
        isRateLimited: false,
        songs: [makeCandidate({ id: 701, durationMs: 210_000 })], // version_warning (+10s)
        error: null,
      };
    }
    return {
      ok: false,
      httpStatus: 429,
      code: null,
      message: null,
      isRateLimited: true,
      songs: [],
      error: 'HTTP 429',
    };
  };

  const resSearchRl = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:srl' }), {
    neteaseSearch: rateLimitedSearch,
    neteaseLyric: async () => {
      lyricCalls += 1;
      return makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC });
    },
  });
  assert.equal(resSearchRl.status, 'error');
  assert.equal(resSearchRl.rateLimited, true);
  assert.equal(lyricCalls, 0);

  // Alt #1 lyric timeout/unreachable aborts immediately without probing Alt #2 or Alt #3
  const probedIds: number[] = [];
  const resLyricTimeout = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:lto' }), {
    neteaseSearch: async () => ({
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [
        makeCandidate({ id: 801, durationMs: 200_000 }),
        makeCandidate({ id: 802, durationMs: 200_100 }),
        makeCandidate({ id: 803, durationMs: 200_200 }),
      ],
      error: null,
    }),
    neteaseLyric: async (songId) => {
      probedIds.push(songId);
      return makeLyricRes({ ok: false, httpStatus: null, error: 'timeout' });
    },
  });
  assert.equal(resLyricTimeout.status, 'error');
  assert.equal(resLyricTimeout.rateLimited, false);
  assert.deepEqual(probedIds, [801]);

  // Top-1 empty shell + Top-2 transient error must return status='error' (never misleading 'no_lyrics')
  const resEmptyThenErr = await resolveTrackLyrics(makeTrack({ trackKey: 'catalog:ee' }), {
    neteaseSearch: async () => ({
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [
        makeCandidate({ id: 811, durationMs: 200_000 }),
        makeCandidate({ id: 812, durationMs: 200_050 }),
      ],
      error: null,
    }),
    neteaseLyric: async (songId) =>
      songId === 811
        ? makeLyricRes({ lrc: '' })
        : makeLyricRes({ ok: false, httpStatus: 429, isRateLimited: true, error: 'HTTP 429' }),
  });
  assert.equal(resEmptyThenErr.status, 'error');
  assert.equal(resEmptyThenErr.rateLimited, true);
});

test('bypassCache clears stale positive cache on unmatched, and setExternalResolved/dispose invalidate late in-flight results', async () => {
  const lyricsCache = new Map<string, ResolvedLyricsResult>();
  const negativeCache = new Map<string, NegativeCacheEntry>();
  const track = makeTrack({ trackKey: 'catalog:flip' });

  // Populate positive cache first
  const first = await resolveTrackLyrics(track, {
    neteaseSearch: async () => ({
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [makeCandidate({ id: 901 })],
      error: null,
    }),
    neteaseLyric: async () => makeLyricRes({ lrc: BILINGUAL_LRC, tlyric: BILINGUAL_TLYRIC }),
    lyricsCache,
    negativeCache,
  });
  assert.equal(first.status, 'ready');
  assert.equal(lyricsCache.has('catalog:flip'), true);

  // bypassCache returns unmatched -> must remove stale positive cache entry to prevent conflict
  const second = await resolveTrackLyrics(track, {
    neteaseSearch: async () => ({
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [],
      error: null,
    }),
    neteaseLyric: async () => makeLyricRes(),
    lyricsCache,
    negativeCache,
    bypassCache: true,
  });
  assert.equal(second.status, 'unmatched');
  assert.equal(lyricsCache.has('catalog:flip'), false);
  assert.equal(negativeCache.has('catalog:flip'), true);

  // Coordinator: setExternalResolved and dispose() prevent stale in-flight promises from overwriting state
  let resolveInFlight: ((r: ResolvedLyricsResult) => void) | null = null;
  const emitted: Array<ResolvedLyricsResult | null> = [];
  const coord = createTrackResolutionCoordinator({
    debounceMs: 0,
    setTimer: (fn) => {
      fn();
      return 1;
    },
    clearTimer: () => {},
    resolveTrack: () =>
      new Promise<ResolvedLyricsResult>((resolve) => {
        resolveInFlight = resolve;
      }),
    onStateChange: (s) => emitted.push(s),
  });

  // Launch in-flight request for track X, then override via setExternalResolved
  coord.onActiveTrack(makeTrack({ trackKey: 'track:X' }));
  assert.ok(resolveInFlight);
  const externalResult: ResolvedLyricsResult = {
    ...first,
    trackKey: 'track:X',
    matchedSong: { ...first.matchedSong!, id: 9999 },
  };
  coord.setExternalResolved(externalResult);
  assert.equal(coord.getCurrentResolved()?.matchedSong?.id, 9999);

  // Late in-flight promise resolves with older song id 901 -> must NOT overwrite externalResult
  resolveInFlight!({ ...first, trackKey: 'track:X' });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(coord.getCurrentResolved()?.matchedSong?.id, 9999);

  // Cross-track in-flight isolation: setExternalResolved for track A must NOT zombie-kill in-flight track B
  const resolversMap = new Map<string, (r: ResolvedLyricsResult) => void>();
  const coord2 = createTrackResolutionCoordinator({
    debounceMs: 0,
    setTimer: (fn) => {
      fn();
      return 1;
    },
    clearTimer: () => {},
    resolveTrack: (t) =>
      new Promise<ResolvedLyricsResult>((resolve) => {
        resolversMap.set(t.trackKey, resolve);
      }),
  });
  coord2.onActiveTrack(makeTrack({ trackKey: 'track:B' }));
  coord2.onActiveTrack(makeTrack({ trackKey: 'track:A' }));
  coord2.setExternalResolved({ ...first, trackKey: 'track:A' });
  coord2.onActiveTrack(makeTrack({ trackKey: 'track:B' }));
  resolversMap.get('track:B')!({ ...first, trackKey: 'track:B' });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(coord2.getCurrentResolved()?.trackKey, 'track:B');

  // Launch another in-flight request, dispose(), then resolve -> must NOT emit after dispose
  resolveInFlight = null;
  coord.onActiveTrack(makeTrack({ trackKey: 'track:Y' }));
  assert.ok(resolveInFlight);
  const emitCountBeforeDispose = emitted.length;
  coord.dispose();
  resolveInFlight!({ ...first, trackKey: 'track:Y' });
  await Promise.resolve();
  await Promise.resolve();
  assert.equal(emitted.length, emitCountBeforeDispose);
});
