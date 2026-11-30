import type {
  LrcLine,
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
import type {
  DisplayViewState,
  LyricsRenderer,
  PlaybackClockAnchor,
} from '../core/sync-engine.ts';

interface PageLyricsPushPayload {
  snapshot: PlaybackSnapshot | null;
  resolvedLyrics: ResolvedLyricsResult | null;
  resolving: boolean;
}

export interface PipSessionHandle {
  close: () => void;
}

export interface AttachPipSessionOptions {
  onClose?: () => void;
}

const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';

const PIP_STYLES = `
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: linear-gradient(160deg, #141419 0%, #1c1d26 100%);
    color: #f4f4f5;
    font-family: "Segoe UI", "Microsoft YaHei UI", "Yu Gothic UI", system-ui, -apple-system, sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .shell {
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
    padding: 10px 14px 12px 14px;
  }
  .header {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 22px;
    padding-bottom: 6px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    flex-shrink: 0;
  }
  .meta {
    min-width: 0;
    font-size: 11.5px;
    color: #a1a1aa;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta strong {
    color: #e4e4e7;
    font-weight: 600;
  }
  .badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }
  .badge {
    font-size: 10.5px;
    line-height: 1.2;
    padding: 2px 6px;
    border-radius: 4px;
    white-space: nowrap;
  }
  .badge.warn {
    background: rgba(245, 158, 11, 0.2);
    border: 1px solid rgba(245, 158, 11, 0.55);
    color: #fcd34d;
  }
  .badge.paused {
    background: rgba(161, 161, 170, 0.16);
    border: 1px solid rgba(161, 161, 170, 0.35);
    color: #d4d4d8;
  }
  .close-btn {
    border: none;
    background: rgba(255, 255, 255, 0.08);
    color: #d4d4d8;
    width: 20px;
    height: 20px;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
    line-height: 18px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }
  .close-btn:hover {
    background: rgba(255, 255, 255, 0.18);
    color: #ffffff;
  }
  .stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    align-items: center;
    text-align: center;
    gap: 5px;
    padding: 6px 4px 2px 4px;
    min-height: 0;
    overflow: hidden;
    transition: opacity 0.18s ease;
  }
  .stage.is-paused {
    opacity: 0.72;
  }
  .line-adj {
    width: 100%;
    font-size: 12px;
    line-height: 1.35;
    color: #a1a1aa;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-height: 16px;
    flex-shrink: 0;
  }
  .line-prev {
    opacity: 0.45;
  }
  .line-next {
    opacity: 0.58;
  }
  .line-current {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 2px 0;
    min-height: 0;
  }
  .curr-orig {
    font-size: 17.5px;
    line-height: 1.32;
    font-weight: 600;
    color: #ffffff;
    word-break: break-word;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .curr-orig.is-intro {
    font-size: 14px;
    font-weight: 400;
    color: #a1a1aa;
  }
  .curr-trans {
    font-size: 13.5px;
    line-height: 1.35;
    color: #bae6fd;
    word-break: break-word;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .status-box {
    font-size: 13.5px;
    line-height: 1.45;
    color: #d4d4d8;
    padding: 0 8px;
  }
  .hidden {
    display: none !important;
  }
  @media (max-height: 145px) {
    .line-adj {
      display: none !important;
    }
  }
`;

function formatDiffSec(diffMs: number | null): string {
  if (diffMs === null || !Number.isFinite(diffMs)) return '版本差异';
  return `版本差 Δ${(diffMs / 1000).toFixed(1)}s`;
}

function formatStatusMessage(view: DisplayViewState): string {
  if (view.mode === 'idle') {
    return '当前无播放曲目，请在 Apple Music 网页版播放歌曲';
  }
  if (view.mode === 'loading') {
    return view.resolving ? '正在自动匹配双语歌词...' : '等待歌词解析...';
  }
  if (view.mode === 'instrumental') {
    return '纯音乐，请欣赏';
  }
  if (view.mode === 'no_lyrics') {
    return '已匹配曲目，但网易云暂无同步歌词';
  }
  if (view.mode === 'unmatched') {
    return '未找到高置信度匹配歌词';
  }
  if (view.mode === 'error') {
    if (view.isRateLimited) {
      return '网易云触发风控冷却，请稍后重试';
    }
    return view.errorReason ? `歌词获取失败：${view.errorReason}` : '歌词获取失败，请稍后重试';
  }
  return '';
}

function createDocumentPipRenderer(pipWindow: Window): LyricsRenderer {
  const doc = pipWindow.document;
  doc.title = '双语歌词';
  doc.head.replaceChildren();
  doc.body.replaceChildren();

  const styleEl = doc.createElement('style');
  styleEl.textContent = PIP_STYLES;
  doc.head.appendChild(styleEl);

  const shell = doc.createElement('div');
  shell.className = 'shell';

  const header = doc.createElement('div');
  header.className = 'header';

  const metaEl = doc.createElement('div');
  metaEl.className = 'meta';

  const badgesEl = doc.createElement('div');
  badgesEl.className = 'badges';

  const warnBadge = doc.createElement('span');
  warnBadge.className = 'badge warn hidden';

  const pausedBadge = doc.createElement('span');
  pausedBadge.className = 'badge paused hidden';
  pausedBadge.textContent = '已暂停';

  const closeBtn = doc.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'close-btn';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', '关闭歌词窗口');
  closeBtn.addEventListener('click', () => {
    pipWindow.close();
  });

  badgesEl.append(warnBadge, pausedBadge, closeBtn);
  header.append(metaEl, badgesEl);

  const stage = doc.createElement('div');
  stage.className = 'stage';

  const prevEl = doc.createElement('div');
  prevEl.className = 'line-adj line-prev';

  const currentWrap = doc.createElement('div');
  currentWrap.className = 'line-current';

  const currOrigEl = doc.createElement('div');
  currOrigEl.className = 'curr-orig';

  const currTransEl = doc.createElement('div');
  currTransEl.className = 'curr-trans hidden';

  currentWrap.append(currOrigEl, currTransEl);

  const nextEl = doc.createElement('div');
  nextEl.className = 'line-adj line-next';

  const statusEl = doc.createElement('div');
  statusEl.className = 'status-box hidden';

  stage.append(prevEl, currentWrap, nextEl, statusEl);
  shell.append(header, stage);
  doc.body.appendChild(shell);

  let lastMode = '';
  let lastTrackKey: string | null = null;
  let lastTrackTitle = '';
  let lastTrackArtist = '';
  let lastIsPlaying = false;
  let lastVersionWarning: string | null = null;
  let lastVersionDiffMs: number | null = null;
  let lastStatusText = '';
  let lastPrevLine: LrcLine | null = null;
  let lastCurrLine: LrcLine | null = null;
  let lastNextLine: LrcLine | null = null;
  let hasRenderedOnce = false;

  return {
    render(view: DisplayViewState) {
      if (pipWindow.closed) return;

      const statusText = formatStatusMessage(view);
      const prevLine = view.frame?.prevLine ?? null;
      const currLine = view.frame?.currentLine ?? null;
      const nextLine = view.frame?.nextLine ?? null;

      if (
        hasRenderedOnce &&
        view.mode === lastMode &&
        view.trackKey === lastTrackKey &&
        view.trackTitle === lastTrackTitle &&
        view.trackArtist === lastTrackArtist &&
        view.isPlaying === lastIsPlaying &&
        view.versionWarning === lastVersionWarning &&
        view.versionDiffMs === lastVersionDiffMs &&
        statusText === lastStatusText &&
        prevLine === lastPrevLine &&
        currLine === lastCurrLine &&
        nextLine === lastNextLine
      ) {
        return;
      }

      hasRenderedOnce = true;
      lastMode = view.mode;
      lastTrackKey = view.trackKey;
      lastTrackTitle = view.trackTitle;
      lastTrackArtist = view.trackArtist;
      lastIsPlaying = view.isPlaying;
      lastVersionWarning = view.versionWarning;
      lastVersionDiffMs = view.versionDiffMs;
      lastStatusText = statusText;
      lastPrevLine = prevLine;
      lastCurrLine = currLine;
      lastNextLine = nextLine;

      metaEl.replaceChildren();
      if (view.trackTitle) {
        const strong = doc.createElement('strong');
        strong.textContent = view.trackTitle;
        metaEl.appendChild(strong);
        if (view.trackArtist) {
          metaEl.appendChild(doc.createTextNode(` — ${view.trackArtist}`));
        }
      } else {
        metaEl.textContent = 'Apple Music 双语歌词';
      }

      if (view.versionWarning) {
        warnBadge.textContent = formatDiffSec(view.versionDiffMs);
        warnBadge.title = '网易云命中同歌异版本，可能存在前奏或尾奏时长差';
        warnBadge.classList.remove('hidden');
      } else {
        warnBadge.textContent = '';
        warnBadge.classList.add('hidden');
      }

      const showPaused = view.mode !== 'idle' && !view.isPlaying;
      pausedBadge.classList.toggle('hidden', !showPaused);
      stage.classList.toggle('is-paused', view.mode === 'ready' && !view.isPlaying);

      if (view.mode !== 'ready' || !view.frame) {
        prevEl.textContent = '';
        currOrigEl.textContent = '';
        currTransEl.textContent = '';
        nextEl.textContent = '';
        prevEl.classList.add('hidden');
        currentWrap.classList.add('hidden');
        nextEl.classList.add('hidden');
        statusEl.textContent = statusText;
        statusEl.classList.remove('hidden');
        return;
      }

      statusEl.textContent = '';
      statusEl.classList.add('hidden');
      prevEl.classList.remove('hidden');
      currentWrap.classList.remove('hidden');
      nextEl.classList.remove('hidden');

      prevEl.textContent = prevLine?.text ?? '';
      nextEl.textContent = nextLine?.text ?? '';

      if (currLine) {
        currOrigEl.textContent = currLine.text;
        currOrigEl.classList.remove('is-intro');
        if (currLine.translation) {
          currTransEl.textContent = currLine.translation;
          currTransEl.classList.remove('hidden');
        } else {
          currTransEl.textContent = '';
          currTransEl.classList.add('hidden');
        }
      } else {
        currOrigEl.textContent = '前奏';
        currOrigEl.classList.add('is-intro');
        currTransEl.textContent = '';
        currTransEl.classList.add('hidden');
      }
    },
    destroy() {
      if (!pipWindow.closed) {
        pipWindow.close();
      }
    },
  };
}

function findPreferredAudioElement(): HTMLAudioElement | null {
  const audios = Array.from(document.querySelectorAll('audio'));
  if (audios.length === 0) return null;
  return (
    audios.find((a) => !a.paused && a.readyState > 0 && Number.isFinite(a.currentTime)) ??
    audios.find((a) => a.readyState > 0 && Number.isFinite(a.currentTime)) ??
    audios[0]
  );
}

/**
 * Mount a decoupled, event-driven sync session onto an already-opened Document PiP window.
 * Loaded lazily on demand; all page/audio/runtime listeners and memory are released on close.
 */
export function attachPipSession(
  pipWindow: Window,
  runtimeId: string,
  options: AttachPipSessionOptions = {}
): PipSessionHandle {
  const renderer = createDocumentPipRenderer(pipWindow);

  let activeTrack: NormalizedTrack | null = null;
  let isPlaying = false;
  let musicKitTimeSec: number | null = null;
  let resolvedLyrics: ResolvedLyricsResult | null = null;
  let resolving = false;
  let clockAnchor: PlaybackClockAnchor | null = null;
  let justSwitchedTrack = false;
  let outgoingAudioTimeSec: number | null = null;
  let lastLocalObservedAtMs = 0;
  const offsetMs = 0; // Pure sync offset parameter (MVP default 0, never persisted).

  let nextWakeTimerId: number | null = null;
  let cooldownRetryTimerId: number | null = null;
  let boundAudio: HTMLAudioElement | null = null;
  let closed = false;

  function isAlive(): boolean {
    try {
      return !closed && !pipWindow.closed && chrome.runtime?.id === runtimeId;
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

  function notifyPipVisibility(open: boolean) {
    window.postMessage({ channel: CHANNEL, type: 'PIP_VISIBILITY', open }, window.location.origin);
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
    const audio = boundAudio?.isConnected ? boundAudio : findPreferredAudioElement();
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
    boundAudio.removeEventListener('seeking', onAudioReset);
    boundAudio.removeEventListener('seeked', onAudioReset);
    boundAudio.removeEventListener('loadedmetadata', onAudioReset);
    boundAudio.removeEventListener('emptied', onAudioReset);
    boundAudio.removeEventListener('durationchange', onAudioReset);
    boundAudio = null;
  }

  function ensureAudioBound(forceRescan = false): HTMLAudioElement | null {
    if (
      !forceRescan &&
      boundAudio &&
      boundAudio.isConnected &&
      boundAudio.readyState > 0 &&
      (!boundAudio.paused || !isPlaying)
    ) {
      return boundAudio;
    }
    const audio = findPreferredAudioElement();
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
      audio.addEventListener('seeking', onAudioReset);
      audio.addEventListener('seeked', onAudioReset);
      audio.addEventListener('loadedmetadata', onAudioReset);
      audio.addEventListener('emptied', onAudioReset);
      audio.addEventListener('durationchange', onAudioReset);
    }
    return audio;
  }

  function onAudioReset() {
    justSwitchedTrack = false;
    outgoingAudioTimeSec = null;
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
    } else {
      activeTrack = nextTrack;
      if (payload.snapshot.rawCurrentTimeSec !== null) {
        musicKitTimeSec = payload.snapshot.rawCurrentTimeSec;
      }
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
        payload: { pipOpen: true },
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
      syncAndRender(false);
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

  function onPipPageHide() {
    cleanup(false);
  }

  function cleanup(closeWindow: boolean) {
    if (closed) return;
    closed = true;
    stopSyncSchedule();
    clearCooldownRetryTimer();
    detachAudioListeners();
    window.removeEventListener('message', onWindowMessage);
    pipWindow.removeEventListener('pagehide', onPipPageHide);
    try {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // Ignore if extension context already invalidated.
    }
    activeTrack = null;
    resolvedLyrics = null;
    clockAnchor = null;
    notifyPipVisibility(false);
    if (closeWindow) {
      renderer.destroy();
    }
    options.onClose?.();
  }

  window.addEventListener('message', onWindowMessage);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  pipWindow.addEventListener('pagehide', onPipPageHide, { once: true });

  notifyPipVisibility(true);
  syncAndRender(true);
  window.postMessage({ channel: CHANNEL, type: 'REQUEST_SNAPSHOT' }, window.location.origin);
  pullStateFromSw();

  return {
    close() {
      cleanup(true);
    },
  };
}
