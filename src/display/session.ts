import type {
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
  ResolvedLyricsResult,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import {
  buildDisplayViewState,
  computeNextWakeDelayMs,
  reconcileClockAnchor,
} from '../core/sync-engine.ts';
import type { LyricsRenderer, PlaybackClockAnchor } from '../core/sync-engine.ts';

interface PageLyricsPushPayload {
  snapshot: PlaybackSnapshot | null;
  resolvedLyrics: ResolvedLyricsResult | null;
  resolving: boolean;
}

export interface DisplaySessionHandle {
  close: (destroyRenderer?: boolean) => void;
}

export interface DisplaySessionOptions {
  mode?: 'pip' | 'native';
  onClose?: () => void;
  isRendererAlive?: () => boolean;
}

const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';

function findPreferredAudioElement(targetMkTimeSec: number | null): HTMLAudioElement | null {
  const audios = Array.from(document.querySelectorAll('audio'));
  if (audios.length === 0) return null;
  const ready = audios.filter((a) => a.readyState > 0 && Number.isFinite(a.currentTime));
  const playing = ready.filter((a) => !a.paused);
  const pool = playing.length > 0 ? playing : ready;
  if (pool.length === 0) return audios[0];
  if (pool.length === 1 || targetMkTimeSec === null) return pool[0];
  // When multiple <audio> elements exist (e.g. gapless preload/crossfade), pick the one closest to MusicKit time.
  let best = pool[0];
  let bestDiff = Math.abs(best.currentTime - targetMkTimeSec);
  for (let i = 1; i < pool.length; i += 1) {
    const diff = Math.abs(pool[i].currentTime - targetMkTimeSec);
    if (diff < bestDiff) {
      best = pool[i];
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Renderer-agnostic, event-driven playback sync session on the Apple Music page.
 * Shared by Document PiP and the optional native transparent overlay (D-004, D-008).
 */
export function createDisplaySession(
  renderer: LyricsRenderer,
  runtimeId: string,
  options: DisplaySessionOptions = {}
): DisplaySessionHandle {
  let activeTrack: NormalizedTrack | null = null;
  let isPlaying = false;
  let musicKitTimeSec: number | null = null;
  let resolvedLyrics: ResolvedLyricsResult | null = null;
  let resolving = false;
  let clockAnchor: PlaybackClockAnchor | null = null;
  let justSwitchedTrack = false;
  let outgoingAudioTimeSec: number | null = null;
  let lastLocalObservedAtMs = 0;
  const offsetMs = 0; // Pure sync offset parameter (default 0, never persisted).

  let nextWakeTimerId: number | null = null;
  let cooldownRetryTimerId: number | null = null;
  let boundAudio: HTMLAudioElement | null = null;
  let closed = false;

  function isAlive(): boolean {
    try {
      const rendererAlive = options.isRendererAlive ? options.isRendererAlive() : true;
      return !closed && rendererAlive && chrome.runtime?.id === runtimeId;
    } catch {
      return false;
    }
  }

  function stopSyncSchedule() {
    if (nextWakeTimerId !== null) {
      window.clearTimeout(nextWakeTimerId);
      nextWakeTimerId = null;
    }
  }

  function clearCooldownRetryTimer() {
    if (cooldownRetryTimerId !== null) {
      window.clearTimeout(cooldownRetryTimerId);
      cooldownRetryTimerId = null;
    }
  }

  function scheduleCooldownRetry(resolved: ResolvedLyricsResult | null) {
    clearCooldownRetryTimer();
    if (!isAlive() || !resolved || resolved.status !== 'error' || typeof resolved.retryAtMs !== 'number') {
      return;
    }
    const delayMs = Math.max(250, resolved.retryAtMs - Date.now() + 80);
    cooldownRetryTimerId = window.setTimeout(() => {
      cooldownRetryTimerId = null;
      if (isAlive()) {
        pullStateFromSw();
      }
    }, delayMs);
  }

  const sessionMode = options.mode ?? 'pip';

  function notifyDisplayVisibility(open: boolean) {
    // Inform MAIN-world collector so playbackTimeDidChange ticks run only while a display is open.
    window.postMessage({ channel: CHANNEL, type: 'PIP_VISIBILITY', open }, window.location.origin);
    if (sessionMode !== 'pip') {
      return;
    }
    try {
      if (chrome.runtime?.id === runtimeId) {
        const p = chrome.runtime.sendMessage({ type: 'PIP_VISIBILITY', payload: { open } });
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      }
    } catch {
      // Ignore invalidated runtime during cleanup.
    }
  }

  function captureOutgoingAudioTime(): number | null {
    const audio = boundAudio?.isConnected ? boundAudio : findPreferredAudioElement(musicKitTimeSec);
    if (audio && audio.readyState > 0 && Number.isFinite(audio.currentTime)) {
      return audio.currentTime;
    }
    return null;
  }

  function switchTrack(nextTrack: NormalizedTrack | null, nextMkTimeSec: number | null) {
    activeTrack = nextTrack;
    musicKitTimeSec = nextMkTimeSec;
    justSwitchedTrack = Boolean(nextTrack);
    outgoingAudioTimeSec = nextTrack ? captureOutgoingAudioTime() : null;
    clockAnchor = null;
    if (!nextTrack || (resolvedLyrics && resolvedLyrics.trackKey !== nextTrack.trackKey)) {
      resolvedLyrics = null;
      clearCooldownRetryTimer();
    }
  }

  function detachAudioListeners() {
    if (!boundAudio) return;
    boundAudio.removeEventListener('play', onAudioEvent);
    boundAudio.removeEventListener('pause', onAudioEvent);
    boundAudio.removeEventListener('playing', onAudioEvent);
    boundAudio.removeEventListener('waiting', onAudioEvent);
    boundAudio.removeEventListener('ratechange', onAudioEvent);
    boundAudio.removeEventListener('ended', onAudioEvent);
    boundAudio.removeEventListener('seeking', onAudioSeek);
    boundAudio.removeEventListener('seeked', onAudioSeek);
    boundAudio.removeEventListener('loadedmetadata', onAudioMediaChange);
    boundAudio.removeEventListener('emptied', onAudioMediaChange);
    boundAudio.removeEventListener('durationchange', onAudioMediaChange);
    boundAudio = null;
  }

  function ensureAudioBound(forceRescan = false): HTMLAudioElement | null {
    const audioDiverged =
      boundAudio !== null &&
      musicKitTimeSec !== null &&
      boundAudio.readyState > 0 &&
      Number.isFinite(boundAudio.currentTime) &&
      Math.abs(boundAudio.currentTime - musicKitTimeSec) > 2.5;
    if (
      !forceRescan &&
      !audioDiverged &&
      boundAudio &&
      boundAudio.isConnected &&
      boundAudio.readyState > 0 &&
      (!boundAudio.paused || !isPlaying)
    ) {
      return boundAudio;
    }
    const audio = findPreferredAudioElement(musicKitTimeSec);
    if (audio === boundAudio) return audio;
    detachAudioListeners();
    if (audio) {
      boundAudio = audio;
      audio.addEventListener('play', onAudioEvent);
      audio.addEventListener('pause', onAudioEvent);
      audio.addEventListener('playing', onAudioEvent);
      audio.addEventListener('waiting', onAudioEvent);
      audio.addEventListener('ratechange', onAudioEvent);
      audio.addEventListener('ended', onAudioEvent);
      audio.addEventListener('seeking', onAudioSeek);
      audio.addEventListener('seeked', onAudioSeek);
      audio.addEventListener('loadedmetadata', onAudioMediaChange);
      audio.addEventListener('emptied', onAudioMediaChange);
      audio.addEventListener('durationchange', onAudioMediaChange);
    }
    return audio;
  }

  function onAudioSeek() {
    justSwitchedTrack = false;
    outgoingAudioTimeSec = null;
    clockAnchor = null;
    // Request a local-only MusicKit snapshot (0 SW wakeups) so musicKitTimeSec aligns immediately after seek.
    window.postMessage({ channel: CHANNEL, type: 'REQUEST_LOCAL_SNAPSHOT' }, window.location.origin);
    syncAndRender(true);
  }

  function onAudioMediaChange() {
    // Do not blindly clear justSwitchedTrack on durationchange/loadedmetadata (MSE gapless appends
    // can fire these before <audio>.currentTime aligns with the new track).
    clockAnchor = null;
    syncAndRender(true);
  }

  function onAudioEvent() {
    syncAndRender(false);
  }

  function syncAndRender(forceAudioRescan = false) {
    if (!isAlive()) {
      cleanup(true);
      return;
    }

    stopSyncSchedule();

    const nowPerfMs = performance.now();
    const audio = ensureAudioBound(forceAudioRescan);
    const hasLiveAudio = Boolean(
      audio && audio.readyState > 0 && Number.isFinite(audio.currentTime)
    );
    const audioSec = hasLiveAudio ? (audio as HTMLAudioElement).currentTime : null;

    if (justSwitchedTrack && audioSec !== null) {
      const audioResetNearZero =
        audioSec <= 1.2 &&
        (outgoingAudioTimeSec === null ||
          outgoingAudioTimeSec > 1.5 ||
          audioSec < outgoingAudioTimeSec - 0.5);
      const audioMatchesMusicKitProgress =
        musicKitTimeSec !== null &&
        Math.abs(audioSec - musicKitTimeSec) <= 1.2 &&
        (outgoingAudioTimeSec === null || Math.abs(audioSec - outgoingAudioTimeSec) > 0.2);
      const audioMovedIntoNewTrack =
        musicKitTimeSec !== null &&
        musicKitTimeSec > 3 &&
        Math.abs(audioSec - musicKitTimeSec) <= 2.5;

      if (audioResetNearZero || audioMatchesMusicKitProgress || audioMovedIntoNewTrack) {
        justSwitchedTrack = false;
        outgoingAudioTimeSec = null;
      }
    }

    clockAnchor = activeTrack
      ? reconcileClockAnchor(clockAnchor, {
          audioCurrentTimeSec: audioSec,
          audioPaused: hasLiveAudio ? (audio as HTMLAudioElement).paused : null,
          audioPlaybackRate: hasLiveAudio ? (audio as HTMLAudioElement).playbackRate : null,
          musicKitCurrentTimeSec: musicKitTimeSec,
          musicKitIsPlaying: isPlaying,
          durationMs: activeTrack.durationMs,
          nowPerfMs,
          justSwitchedTrack,
        })
      : null;

    const effectivePlaying = clockAnchor ? clockAnchor.isPlaying : isPlaying;

    const view = buildDisplayViewState({
      track: activeTrack,
      isPlaying: effectivePlaying,
      resolved: resolvedLyrics,
      resolving,
      anchor: clockAnchor,
      nowPerfMs,
      offsetMs,
    });

    renderer.render(view);

    // Event-driven next-line scheduling on the audio-playing page context (0 timers when paused/idle).
    const delayMs = computeNextWakeDelayMs(view, clockAnchor, { justSwitchedTrack });
    if (delayMs !== null) {
      nextWakeTimerId = window.setTimeout(() => {
        nextWakeTimerId = null;
        syncAndRender(false);
      }, delayMs);
    }
  }

  function applySwState(payload: PageLyricsPushPayload | null | undefined) {
    if (!payload || !isAlive()) return;

    if (!payload.snapshot) {
      if (lastLocalObservedAtMs > 0 && activeTrack !== null) {
        return;
      }
      isPlaying = false;
      resolving = false;
      switchTrack(null, null);
      syncAndRender(false);
      return;
    }

    const swObservedAt = payload.snapshot.observedAtMs;
    const nextTrack = payload.snapshot.track ?? null;
    const prevKey = activeTrack?.trackKey ?? null;
    const nextKey = nextTrack?.trackKey ?? null;

    if (swObservedAt < lastLocalObservedAtMs) {
      if (nextKey !== prevKey) {
        return;
      }
      if (nextKey) {
        resolvedLyrics =
          payload.resolvedLyrics && payload.resolvedLyrics.trackKey === nextKey
            ? payload.resolvedLyrics
            : null;
        resolving = Boolean(payload.resolving);
        scheduleCooldownRetry(resolvedLyrics);
        syncAndRender(false);
      }
      return;
    }

    lastLocalObservedAtMs = swObservedAt;
    isPlaying = payload.snapshot.isPlaying;

    if (prevKey !== nextKey) {
      switchTrack(nextTrack, payload.snapshot.rawCurrentTimeSec);
      resolvedLyrics =
        payload.resolvedLyrics && nextKey && payload.resolvedLyrics.trackKey === nextKey
          ? payload.resolvedLyrics
          : null;
      resolving = Boolean(payload.resolving);
      scheduleCooldownRetry(resolvedLyrics);
      syncAndRender(true);
      return;
    }

    activeTrack = nextTrack;
    if (payload.snapshot.rawCurrentTimeSec !== null) {
      musicKitTimeSec = payload.snapshot.rawCurrentTimeSec;
    }

    resolvedLyrics =
      payload.resolvedLyrics && nextKey && payload.resolvedLyrics.trackKey === nextKey
        ? payload.resolvedLyrics
        : null;
    resolving = Boolean(payload.resolving);
    scheduleCooldownRetry(resolvedLyrics);

    syncAndRender(false);
  }

  function pullStateFromSw() {
    if (!isAlive()) return;
    try {
      const p = chrome.runtime.sendMessage({
        type: 'GET_PAGE_LYRICS_STATE',
        payload: sessionMode === 'pip' ? { pipOpen: true } : { nativeOpen: true },
      });
      if (p && typeof p.then === 'function') {
        p.then((res: PageLyricsPushPayload | { error?: string } | undefined) => {
          if (!isAlive() || !res || 'error' in res) return;
          applySwState(res as PageLyricsPushPayload);
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (/Extension context invalidated/i.test(msg)) {
            cleanup(true);
          }
        });
      }
    } catch {
      cleanup(true);
    }
  }

  function onWindowMessage(event: MessageEvent) {
    if (!isAlive()) {
      cleanup(true);
      return;
    }
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as { channel?: string; type?: string; payload?: RawPlaybackPayload } | null;
    if (data?.channel !== CHANNEL || data.type !== 'PLAYBACK_RAW' || !data.payload) {
      return;
    }

    const snap = normalizePlaybackPayload(data.payload);
    lastLocalObservedAtMs = Math.max(lastLocalObservedAtMs, snap.observedAtMs);
    isPlaying = snap.isPlaying;

    const prevKey = activeTrack?.trackKey ?? null;
    const nextKey = snap.track?.trackKey ?? null;

    if (!nextKey) {
      resolving = false;
      switchTrack(null, null);
      syncAndRender(false);
      return;
    }

    if (nextKey !== prevKey) {
      switchTrack(snap.track, snap.rawCurrentTimeSec);
      resolving = resolvedLyrics === null;
      syncAndRender(true);
      return;
    }

    if (snap.rawCurrentTimeSec !== null) {
      musicKitTimeSec = snap.rawCurrentTimeSec;
    }
    activeTrack = snap.track;
    if (snap.eventName === 'seekDetected') {
      justSwitchedTrack = false;
      outgoingAudioTimeSec = null;
      clockAnchor = null;
    }

    syncAndRender(false);
  }

  function onRuntimeMessage(message: { type?: string; payload?: unknown }) {
    if (!isAlive()) return false;
    if (message?.type === 'LYRICS_STATE_PUSH' && message.payload) {
      applySwState(message.payload as PageLyricsPushPayload);
    }
    return false;
  }

  function cleanup(destroyRenderer: boolean) {
    if (closed) return;
    closed = true;
    stopSyncSchedule();
    clearCooldownRetryTimer();
    detachAudioListeners();
    window.removeEventListener('message', onWindowMessage);
    try {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // Ignore if extension context already invalidated.
    }
    activeTrack = null;
    resolvedLyrics = null;
    clockAnchor = null;
    notifyDisplayVisibility(false);
    if (destroyRenderer) {
      renderer.destroy();
    }
    options.onClose?.();
  }

  window.addEventListener('message', onWindowMessage);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  notifyDisplayVisibility(true);
  syncAndRender(true);
  window.postMessage({ channel: CHANNEL, type: 'REQUEST_SNAPSHOT' }, window.location.origin);
  pullStateFromSw();

  return {
    close(destroyRenderer = true) {
      cleanup(destroyRenderer);
    },
  };
}
