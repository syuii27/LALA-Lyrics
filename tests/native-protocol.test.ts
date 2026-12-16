import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areNativeFramesEqual,
  buildNativeOverlayFrame,
  NATIVE_HOST_NAME,
} from '../src/core/native-protocol.ts';
import type { DisplayViewState } from '../src/core/sync-engine.ts';
import { formatDiffSec, formatStatusMessage } from '../src/display/status-text.ts';

function makeView(overrides: Partial<DisplayViewState> = {}): DisplayViewState {
  return {
    mode: 'ready',
    trackKey: 'catalog:6833426626',
    trackTitle: '風、光る。',
    trackArtist: 'Sangatsu no Phantasia',
    isPlaying: true,
    resolving: false,
    hasTranslation: true,
    lyricsLang: 'ja',
    versionWarning: null,
    versionDiffMs: null,
    isRateLimited: false,
    errorReason: null,
    frame: {
      positionMs: 6000,
      activeIndex: 1,
      prevLine: { timeMs: 4123, text: '目を覚ませば', translation: '醒来之后' },
      currentLine: { timeMs: 5875, text: '朝日に照らされて', translation: '被朝阳照耀着' },
      nextLine: { timeMs: 13353, text: '孤独が疼いた', translation: null },
    },
    ...overrides,
  };
}

test('buildNativeOverlayFrame serializes ready, intro, warning, and non-ready frames cleanly', () => {
  assert.equal(NATIVE_HOST_NAME, 'com.amlyrics.desktop_overlay');

  const ready = buildNativeOverlayFrame(makeView(), {
    showTrans: true,
    statusText: 'ignored',
    warnText: 'ignored',
    initPos: { x: 420.4, y: 880.6 },
  });
  assert.deepEqual(ready, {
    type: 'frame',
    mode: 'ready',
    orig: '朝日に照らされて',
    trans: '被朝阳照耀着',
    status: '',
    warn: '',
    lang: 'ja',
    paused: false,
    showTrans: true,
    showBackdrop: false,
    x: 420,
    y: 881,
  });

  // Intro frame (currentLine === null) emits empty orig/trans so native host shows subtle dots
  const intro = buildNativeOverlayFrame(
    makeView({
      versionWarning: 'duration_mismatch',
      versionDiffMs: 10500,
      isPlaying: false,
      frame: {
        positionMs: 1000,
        activeIndex: -1,
        prevLine: null,
        currentLine: null,
        nextLine: { timeMs: 4123, text: '目を覚ませば', translation: '醒来之后' },
      },
    }),
    { showTrans: false, statusText: '', warnText: '版本差 Δ10.5s' }
  );
  assert.equal(intro.orig, '');
  assert.equal(intro.trans, '');
  assert.equal(intro.warn, '版本差 Δ10.5s');
  assert.equal(intro.paused, true);
  assert.equal(intro.showTrans, false);
  assert.equal('x' in intro, false);

  // Non-ready state clears lyrics and exposes status text
  const unmatched = buildNativeOverlayFrame(
    makeView({ mode: 'unmatched', frame: null, hasTranslation: false, lyricsLang: 'other' }),
    { showTrans: true, statusText: 'Unmatched', warnText: '' }
  );
  assert.equal(unmatched.mode, 'unmatched');
  assert.equal(unmatched.orig, '');
  assert.equal(unmatched.trans, '');
  assert.equal(unmatched.status, 'Unmatched');
  assert.equal(unmatched.lang, 'other');

  // Defensive case: mode='ready' with frame=null degrades cleanly to 'loading' rather than emitting broken ready frame
  const readyWithoutFrame = buildNativeOverlayFrame(
    makeView({ mode: 'ready', frame: null }),
    { showTrans: true, statusText: 'Loading', warnText: '' }
  );
  assert.equal(readyWithoutFrame.mode, 'loading');
  assert.equal(readyWithoutFrame.status, 'Loading');
});

test('areNativeFramesEqual suppresses duplicate frames and detects every visual field delta', () => {
  const base = buildNativeOverlayFrame(makeView(), {
    showTrans: true,
    statusText: '',
    warnText: '',
  });
  const same = buildNativeOverlayFrame(makeView(), {
    showTrans: true,
    statusText: '',
    warnText: '',
  });
  assert.equal(areNativeFramesEqual(base, same), true);
  assert.equal(areNativeFramesEqual(base, null), false);
  assert.equal(areNativeFramesEqual(base, { ...same, orig: 'different' }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, trans: '' }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, paused: true }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, showTrans: false }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, showBackdrop: true }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, warn: 'diff' }), false);
  assert.equal(areNativeFramesEqual(base, { ...same, x: 10, y: 20 }), false);

  const withBackdrop = buildNativeOverlayFrame(makeView(), {
    showTrans: true,
    showBackdrop: true,
    statusText: '',
    warnText: '',
  });
  assert.equal(withBackdrop.showBackdrop, true);
});

test('status-text formats version diff and all display status modes consistently', () => {
  assert.equal(formatDiffSec(12345), '版本差 Δ12.3s');
  assert.equal(formatDiffSec(null), '版本差异');
  assert.equal(formatDiffSec(Number.NaN), '版本差异');

  assert.equal(formatStatusMessage(makeView({ mode: 'ready' })), '');
  assert.match(formatStatusMessage(makeView({ mode: 'idle' })), /无播放曲目/);
  assert.match(formatStatusMessage(makeView({ mode: 'loading', resolving: true })), /自动匹配/);
  assert.match(formatStatusMessage(makeView({ mode: 'loading', resolving: false })), /等待歌词/);
  assert.equal(formatStatusMessage(makeView({ mode: 'instrumental' })), '纯音乐，请欣赏');
  assert.match(formatStatusMessage(makeView({ mode: 'no_lyrics' })), /暂无同步歌词/);
  assert.match(formatStatusMessage(makeView({ mode: 'unmatched' })), /未找到高置信度/);
  assert.match(formatStatusMessage(makeView({ mode: 'error', isRateLimited: true })), /风控冷却/);
  assert.equal(
    formatStatusMessage(makeView({ mode: 'error', isRateLimited: false, errorReason: 'timeout' })),
    '歌词获取失败：timeout'
  );
  assert.match(
    formatStatusMessage(makeView({ mode: 'error', isRateLimited: false, errorReason: null })),
    /请稍后重试/
  );
});
