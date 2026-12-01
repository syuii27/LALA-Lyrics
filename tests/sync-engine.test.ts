import test from 'node:test';
import assert from 'node:assert/strict';
import type { LrcLine, NormalizedTrack, ResolvedLyricsResult } from '../src/core/types.ts';
import {
  buildDisplayViewState,
  computeNextWakeDelayMs,
  computeSyncFrame,
  detectLyricsLanguage,
  estimatePlaybackTimeMs,
  findActiveLineIndex,
  reconcileClockAnchor,
} from '../src/core/sync-engine.ts';

function makeTrack(overrides: Partial<NormalizedTrack> = {}): NormalizedTrack {
  return {
    trackKey: 'catalog:6833426626',
    catalogId: '6833426626',
    catalogIdSource: 'item.id',
    libraryId: null,
    isLibrary: false,
    title: '風、光る。',
    artist: 'Sangatsu no Phantasia',
    album: '風の中は走るっきゃないっ! - EP',
    durationMs: 217_280,
    ...overrides,
  };
}

function makeResolved(overrides: Partial<ResolvedLyricsResult> = {}): ResolvedLyricsResult {
  return {
    trackKey: 'catalog:6833426626',
    status: 'ready',
    confidence: 'strong',
    versionWarning: null,
    matchedSong: {
      id: 3460241673,
      name: '風、光る。',
      artists: '三月のパンタシア',
      album: '風の中は走るっきゃないっ！',
      durationMs: 217_280,
      durDiffMs: 0,
    },
    lines: [
      { timeMs: 4123, text: '目を覚ませば', translation: '醒来之后' },
      { timeMs: 5875, text: '朝日に照らされて', translation: '被朝阳照耀着' },
      { timeMs: 13353, text: '孤独が疼いた', translation: null },
    ],
    offsetMs: 0,
    hasTranslation: true,
    qualityTier: 'bilingual_coherent',
    alternatesTried: [],
    queriesRunCount: 1,
    resolvedAtMs: 1_000_000,
    fromSessionCache: false,
    rateLimited: false,
    error: null,
    ...overrides,
  };
}

test('estimatePlaybackTimeMs interpolates while playing, freezes on pause, clamps duration, and applies pure offsetMs', () => {
  const playingAnchor = {
    baseTimeMs: 7843,
    anchorPerfMs: 1000,
    isPlaying: true,
    playbackRate: 1,
    durationMs: 10_000,
    source: 'audio' as const,
  };

  assert.equal(estimatePlaybackTimeMs(playingAnchor, 1250, 0), 8093);
  // Clamps to durationMs if clock runs slightly past track end
  assert.equal(estimatePlaybackTimeMs(playingAnchor, 5000, 0), 10_000);
  // Pure parameter offsetMs shifts lookup earlier (+) or later (-), clamped >= 0
  assert.equal(estimatePlaybackTimeMs(playingAnchor, 1250, 200), 8293);
  assert.equal(estimatePlaybackTimeMs(playingAnchor, 1250, -300), 7793);
  assert.equal(estimatePlaybackTimeMs(playingAnchor, 1000, -20_000), 0);

  // Paused anchor stays frozen regardless of elapsed monotonic time
  const pausedAnchor = { ...playingAnchor, isPlaying: false };
  assert.equal(estimatePlaybackTimeMs(pausedAnchor, 9999, 0), 7843);
});

test('findActiveLineIndex and computeSyncFrame handle intro, exact boundaries, duplicates, and seek jumps', () => {
  const lines: LrcLine[] = [
    { timeMs: 4000, text: 'Line 1', translation: '第一句' },
    { timeMs: 8000, text: 'Line 2A', translation: '第二句A' },
    { timeMs: 8000, text: 'Line 2B', translation: '第二句B' },
    { timeMs: 12000, text: 'Line 3', translation: null },
  ];

  // Intro before first timestamp
  assert.equal(findActiveLineIndex(lines, 0), -1);
  assert.equal(findActiveLineIndex(lines, 3999), -1);
  const introFrame = computeSyncFrame(
    lines,
    { baseTimeMs: 2000, anchorPerfMs: 100, isPlaying: true, playbackRate: 1, durationMs: 30_000, source: 'audio' },
    100
  );
  assert.equal(introFrame.activeIndex, -1);
  assert.equal(introFrame.prevLine, null);
  assert.equal(introFrame.currentLine, null);
  assert.equal(introFrame.nextLine?.text, 'Line 1');

  // Exact boundary switch at 4000ms
  assert.equal(findActiveLineIndex(lines, 4000), 0);
  assert.equal(findActiveLineIndex(lines, 7999), 0);
  // Same-timestamp duplicate selects the last matching index (prev shows 2A, current shows 2B)
  assert.equal(findActiveLineIndex(lines, 8000), 2);
  const dupFrame = computeSyncFrame(
    lines,
    { baseTimeMs: 8000, anchorPerfMs: 100, isPlaying: true, playbackRate: 1, durationMs: 30_000, source: 'audio' },
    100
  );
  assert.equal(dupFrame.prevLine?.text, 'Line 2A');
  assert.equal(dupFrame.currentLine?.text, 'Line 2B');
  assert.equal(dupFrame.nextLine?.text, 'Line 3');

  // Last line has nextLine === null
  const endFrame = computeSyncFrame(
    lines,
    { baseTimeMs: 25_000, anchorPerfMs: 100, isPlaying: false, playbackRate: 1, durationMs: 30_000, source: 'audio' },
    100
  );
  assert.equal(endFrame.activeIndex, 3);
  assert.equal(endFrame.currentLine?.text, 'Line 3');
  assert.equal(endFrame.currentLine?.translation, null);
  assert.equal(endFrame.nextLine, null);
});

test('reconcileClockAnchor prefers sub-second <audio>, interpolates between hardware ticks, re-anchors on seek, and ignores stale outgoing <audio> after track switch', () => {
  // Normal playback: uses exact <audio>.currentTime (7.843s) over integer MusicKit (8s)
  const a1 = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 7.843,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 8,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 1000,
    justSwitchedTrack: false,
  });
  assert.equal(a1.source, 'audio');
  assert.equal(a1.baseTimeMs, 7843);

  // Between audio hardware ticks (same audioCurrentTimeSec 40ms later): keeps previous anchor for smooth interpolation
  const a2 = reconcileClockAnchor(a1, {
    audioCurrentTimeSec: 7.843,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 8,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 1040,
    justSwitchedTrack: false,
  });
  assert.equal(a2, a1);
  assert.equal(estimatePlaybackTimeMs(a2, 1040), 7883);

  // Seek jump backwards to 1.500s -> immediately re-anchors
  const a3 = reconcileClockAnchor(a2, {
    audioCurrentTimeSec: 1.5,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 1,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 1060,
    justSwitchedTrack: false,
  });
  assert.equal(a3.baseTimeMs, 1500);
  assert.equal(a3.anchorPerfMs, 1060);

  // Immediately after track switch: outgoing <audio> still reads 210s or 3.5s while MusicKit says 0s -> ignore stale audio
  const switched = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 210.4,
    audioPaused: true,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 0,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 2000,
    justSwitchedTrack: true,
  });
  assert.equal(switched.source, 'musickit');
  assert.equal(switched.baseTimeMs, 0);
  assert.equal(switched.isPlaying, true);

  const switchedEarly = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 3.5,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 0,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 2000,
    justSwitchedTrack: true,
  });
  assert.equal(switchedEarly.source, 'musickit');
  assert.equal(switchedEarly.baseTimeMs, 0);

  // MusicKit integer-second fallback does not jump backwards when throttled tick arrives >1100ms late,
  // and caps runaway drift smoothly at +1500ms if stalled.
  const mk1 = reconcileClockAnchor(null, {
    audioCurrentTimeSec: null,
    audioPaused: null,
    audioPlaybackRate: null,
    musicKitCurrentTimeSec: 8,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 1000,
    justSwitchedTrack: false,
  });
  const mkLate = reconcileClockAnchor(mk1, {
    audioCurrentTimeSec: null,
    audioPaused: null,
    audioPlaybackRate: null,
    musicKitCurrentTimeSec: 8,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 2250,
    justSwitchedTrack: false,
  });
  assert.equal(mkLate, mk1);
  assert.equal(estimatePlaybackTimeMs(mkLate, 2250), 9250);
  assert.equal(estimatePlaybackTimeMs(mkLate, 5000), 9500);

  // Playback rate 1.5x and audio stall drift (>120ms) re-anchoring
  const fastAnchor = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 10,
    audioPaused: false,
    audioPlaybackRate: 1.5,
    musicKitCurrentTimeSec: 10,
    musicKitIsPlaying: true,
    durationMs: 200_000,
    nowPerfMs: 1000,
    justSwitchedTrack: false,
  });
  assert.equal(estimatePlaybackTimeMs(fastAnchor, 1200), 10_300);
  const stalledAnchor = reconcileClockAnchor(fastAnchor, {
    audioCurrentTimeSec: 10,
    audioPaused: false,
    audioPlaybackRate: 1.5,
    musicKitCurrentTimeSec: 10,
    musicKitIsPlaying: true,
    durationMs: 200_000,
    nowPerfMs: 1200,
    justSwitchedTrack: false,
  });
  assert.equal(stalledAnchor.baseTimeMs, 10_000);
  assert.equal(stalledAnchor.anchorPerfMs, 1200);

  // Cumulative MSE gapless <audio>.currentTime (e.g. 222.4s while MusicKit reports track-relative 5s)
  // must NEVER hijack the clock even when justSwitchedTrack is false -> falls back to MusicKit time.
  const mseGapless = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 222.412,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: 5,
    musicKitIsPlaying: true,
    durationMs: 240_000,
    nowPerfMs: 3000,
    justSwitchedTrack: false,
  });
  assert.equal(mseGapless.source, 'musickit');
  assert.equal(mseGapless.baseTimeMs, 5000);

  // <audio>.currentTime exceeding track duration (cumulative timeline beyond song end) is also rejected
  const overflowAudio = reconcileClockAnchor(null, {
    audioCurrentTimeSec: 310.5,
    audioPaused: false,
    audioPlaybackRate: 1,
    musicKitCurrentTimeSec: null,
    musicKitIsPlaying: true,
    durationMs: 217_280,
    nowPerfMs: 4000,
    justSwitchedTrack: false,
  });
  assert.equal(overflowAudio.source, 'none');
});

test('buildDisplayViewState covers all boundary states and blocks stale cross-track lyrics', () => {
  const track = makeTrack();
  const resolved = makeResolved();
  const anchor = {
    baseTimeMs: 6000,
    anchorPerfMs: 1000,
    isPlaying: true,
    playbackRate: 1,
    durationMs: 217_280,
    source: 'audio' as const,
  };

  // No track -> idle & cleared frame
  const idle = buildDisplayViewState({
    track: null,
    isPlaying: false,
    resolved,
    resolving: false,
    anchor,
    nowPerfMs: 1000,
  });
  assert.equal(idle.mode, 'idle');
  assert.equal(idle.frame, null);

  // Stale lyrics belonging to another trackKey must NEVER display under the new track
  const stale = buildDisplayViewState({
    track: makeTrack({ trackKey: 'catalog:NEW_TRACK', title: 'New Song' }),
    isPlaying: true,
    resolved,
    resolving: true,
    anchor,
    nowPerfMs: 1000,
  });
  assert.equal(stale.mode, 'loading');
  assert.equal(stale.frame, null);

  // Ready bilingual with version_warning propagates warning + diff
  const readyWarn = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved: makeResolved({
      versionWarning: 'duration_mismatch',
      matchedSong: { ...resolved.matchedSong!, durDiffMs: 10_500 },
    }),
    resolving: false,
    anchor,
    nowPerfMs: 1000,
  });
  assert.equal(readyWarn.mode, 'ready');
  assert.equal(readyWarn.hasTranslation, true);
  assert.equal(readyWarn.lyricsLang, 'ja');
  assert.equal(readyWarn.versionWarning, 'duration_mismatch');
  assert.equal(readyWarn.versionDiffMs, 10_500);
  assert.equal(readyWarn.frame?.currentLine?.text, '朝日に照らされて');
  assert.equal(readyWarn.frame?.currentLine?.translation, '被朝阳照耀着');

  // Instrumental, no_lyrics, unmatched, and error (both rate-limited and network error) all clear frame
  for (const [status, expectedMode] of [
    ['instrumental', 'instrumental'],
    ['no_lyrics', 'no_lyrics'],
    ['unmatched', 'unmatched'],
    ['error', 'error'],
  ] as const) {
    const view = buildDisplayViewState({
      track,
      isPlaying: true,
      resolved: makeResolved({
        status,
        lines: [],
        rateLimited: status === 'error',
        error: status === 'error' ? 'HTTP 429' : null,
      }),
      resolving: false,
      anchor,
      nowPerfMs: 1000,
    });
    assert.equal(view.mode, expectedMode);
    assert.equal(view.frame, null);
    assert.equal(view.isRateLimited, status === 'error');
    if (status === 'error') {
      assert.equal(view.errorReason, 'HTTP 429');
    }
  }

  // Non-rate-limited network error preserves errorReason with isRateLimited=false
  const netErrView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved: makeResolved({
      status: 'error',
      lines: [],
      rateLimited: false,
      error: 'timeout',
    }),
    resolving: false,
    anchor,
    nowPerfMs: 1000,
  });
  assert.equal(netErrView.mode, 'error');
  assert.equal(netErrView.isRateLimited, false);
  assert.equal(netErrView.errorReason, 'timeout');
});

test('computeNextWakeDelayMs schedules next line boundary while playing and returns null when paused or non-ready', () => {
  const track = makeTrack();
  const resolved = makeResolved();
  const playingAnchor = {
    baseTimeMs: 5000,
    anchorPerfMs: 1000,
    isPlaying: true,
    playbackRate: 1,
    durationMs: 217_280,
    source: 'audio' as const,
  };

  // Next line at 5875ms from 5000ms -> 875ms delay
  const playingView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved,
    resolving: false,
    anchor: playingAnchor,
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(playingView, playingAnchor), 875);

  // At 2x playbackRate -> halves wall-clock delay to ceil(875/2) = 438ms
  assert.equal(
    computeNextWakeDelayMs(playingView, { ...playingAnchor, playbackRate: 2 }),
    438
  );

  // Far-away next line (13353ms from 6000ms = 7353ms) clamps to maxDelayMs (1500ms) for drift check
  const farView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved,
    resolving: false,
    anchor: { ...playingAnchor, baseTimeMs: 6000 },
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(farView, playingAnchor), 1500);

  // Very close boundary (5ms away) clamps to minDelayMs (20ms)
  const nearView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved,
    resolving: false,
    anchor: { ...playingAnchor, baseTimeMs: 5870 },
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(nearView, playingAnchor), 20);

  // Paused -> null (0 timers)
  const pausedView = buildDisplayViewState({
    track,
    isPlaying: false,
    resolved,
    resolving: false,
    anchor: { ...playingAnchor, isPlaying: false },
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(pausedView, { ...playingAnchor, isPlaying: false }), null);

  // Final line (nextLine === null) -> null (0 timers)
  const endView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved,
    resolving: false,
    anchor: { ...playingAnchor, baseTimeMs: 20_000 },
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(endView, playingAnchor), null);

  // Non-ready states (idle / instrumental / unmatched / error) -> null (0 timers)
  const instView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved: makeResolved({ status: 'instrumental', lines: [] }),
    resolving: false,
    anchor: playingAnchor,
    nowPerfMs: 1000,
  });
  assert.equal(computeNextWakeDelayMs(instView, playingAnchor), null);

  // Track-switch guard active -> 120ms recheck only when ready & playing; 0 timers when paused or non-ready
  assert.equal(
    computeNextWakeDelayMs(playingView, playingAnchor, { justSwitchedTrack: true }),
    120
  );
  assert.equal(
    computeNextWakeDelayMs(pausedView, { ...playingAnchor, isPlaying: false }, { justSwitchedTrack: true }),
    null
  );
  assert.equal(
    computeNextWakeDelayMs(instView, playingAnchor, { justSwitchedTrack: true }),
    null
  );

  // Clamped anchor ceiling (maxTimeMs or durationMs reached with nextLine still ahead) -> null (no 20ms busy loop)
  const clampedMkAnchor = {
    baseTimeMs: 4300,
    anchorPerfMs: 1000,
    isPlaying: true,
    playbackRate: 1,
    durationMs: 217_280,
    maxTimeMs: 5800,
    source: 'musickit' as const,
  };
  const clampedMkView = buildDisplayViewState({
    track,
    isPlaying: true,
    resolved,
    resolving: false,
    anchor: clampedMkAnchor,
    nowPerfMs: 3000, // clamped to maxTimeMs=5800 while nextLine is 5875
  });
  assert.equal(clampedMkView.frame?.positionMs, 5800);
  assert.equal(computeNextWakeDelayMs(clampedMkView, clampedMkAnchor), null);

  const shortTrack = makeTrack({ durationMs: 10_000 });
  const endClampedAnchor = {
    baseTimeMs: 10_000,
    anchorPerfMs: 1000,
    isPlaying: true,
    playbackRate: 1,
    durationMs: 10_000,
    source: 'audio' as const,
  };
  const endClampedView = buildDisplayViewState({
    track: shortTrack,
    isPlaying: true,
    resolved, // has line at 13353ms past durationMs=10000
    resolving: false,
    anchor: endClampedAnchor,
    nowPerfMs: 2000,
  });
  assert.equal(computeNextWakeDelayMs(endClampedView, endClampedAnchor), null);
});

test('detectLyricsLanguage classifies ja, ko, zh, and other across full track lines', () => {
  // Japanese song whose first line is pure kanji still resolves to ja via kana elsewhere in track
  assert.equal(
    detectLyricsLanguage([
      { timeMs: 1000, text: '永遠約束', translation: '永远的约定' },
      { timeMs: 3000, text: 'きみに会いたい', translation: '想见你' },
    ]),
    'ja'
  );
  // Half-width katakana counts as ja
  assert.equal(
    detectLyricsLanguage([{ timeMs: 1000, text: 'ｱｲｳｴｵ', translation: null }]),
    'ja'
  );
  // Korean Hangul
  assert.equal(
    detectLyricsLanguage([
      { timeMs: 1000, text: 'Love you', translation: '爱你' },
      { timeMs: 3000, text: '사랑해', translation: '我爱你' },
    ]),
    'ko'
  );
  // Pure Chinese (no kana/hangul)
  assert.equal(
    detectLyricsLanguage([{ timeMs: 1000, text: '窗外的麻雀在电线杆上多嘴', translation: null }]),
    'zh'
  );
  // Latin / English / empty
  assert.equal(
    detectLyricsLanguage([{ timeMs: 1000, text: 'Hello world', translation: '你好世界' }]),
    'other'
  );
  assert.equal(detectLyricsLanguage([]), 'other');
});
