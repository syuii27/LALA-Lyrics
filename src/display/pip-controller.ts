import type {
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
  ResolvedLyricsResult,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import {
  buildDisplayViewState,
  reconcileClockAnchor,
} from '../core/sync-engine.ts';
import type {
  DisplayViewState,
  LyricsRenderer,
  PlaybackClockAnchor,
} from '../core/sync-engine.ts';

interface DocumentPictureInPictureApi {
  window: Window | null;
  requestWindow: (options?: { width?: number; height?: number }) => Promise<Window>;
}

interface PageLyricsPushPayload {
  snapshot: PlaybackSnapshot | null;
  resolvedLyrics: ResolvedLyricsResult | null;
  resolving: boolean;
}

const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';
const HOST_ELEMENT_ID = 'am-lyrics-pip-launcher-host';
const PIP_WIDTH = 460;
const PIP_HEIGHT = 196;
const BACKUP_TICK_MS = 100;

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

function getDocumentPiP(): DocumentPictureInPictureApi | null {
  const api = (window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi })
    .documentPictureInPicture;
  if (!api || typeof api.requestWindow !== 'function') {
    return null;
  }
  return api;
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

  let lastSig = '';

  return {
    render(view: DisplayViewState) {
      if (pipWindow.closed) return;

      const statusText = formatStatusMessage(view);
      const sig = [
        view.mode,
        view.trackKey ?? '',
        view.trackTitle,
        view.trackArtist,
        view.isPlaying ? '1' : '0',
        view.versionWarning ?? '',
        view.versionDiffMs ?? '',
        statusText,
        view.frame ? String(view.frame.activeIndex) : '',
        view.frame?.prevLine?.text ?? '',
        view.frame?.currentLine?.text ?? '',
        view.frame?.currentLine?.translation ?? '',
        view.frame?.nextLine?.text ?? '',
      ].join('|');

      if (sig === lastSig) {
        return;
      }
      lastSig = sig;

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

      prevEl.textContent = view.frame.prevLine?.text ?? '';
      nextEl.textContent = view.frame.nextLine?.text ?? '';

      if (view.frame.currentLine) {
        currOrigEl.textContent = view.frame.currentLine.text;
        currOrigEl.classList.remove('is-intro');
        if (view.frame.currentLine.translation) {
          currTransEl.textContent = view.frame.currentLine.translation;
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

export function mountPipDisplay(runtimeId: string): () => void {
  const win = window as unknown as Record<string, unknown>;

  // Remove stale launcher host if any survived an abrupt reload.
  document.getElementById(HOST_ELEMENT_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ELEMENT_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const launcherStyle = document.createElement('style');
  launcherStyle.textContent = `
    .launcher {
      position: fixed;
      right: 18px;
      bottom: 18px;
      z-index: 2147483640;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 8px 13px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: rgba(24, 24, 29, 0.88);
      color: #f4f4f5;
      font-family: "Segoe UI", "Microsoft YaHei UI", system-ui, sans-serif;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      box-shadow: 0 6px 20px rgba(0, 0, 0, 0.35);
      backdrop-filter: blur(10px);
      transition: background 0.15s ease, transform 0.15s ease;
    }
    .launcher:hover {
      background: rgba(39, 39, 48, 0.95);
      transform: translateY(-1px);
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #71717a;
      flex-shrink: 0;
    }
    .dot.active {
      background: #38bdf8;
    }
  `;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'launcher';
  button.title = '打开或关闭桌面置顶双语歌词窗口';

  const dot = document.createElement('span');
  dot.className = 'dot';
  const label = document.createElement('span');
  label.textContent = '双语歌词';
  button.append(dot, label);
  shadow.append(launcherStyle, button);

  (document.documentElement || document.body).appendChild(host);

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

  let pipWindow: Window | null = null;
  let loopWindow: Window | null = null;
  let renderer: LyricsRenderer | null = null;
  let pipRafId: number | null = null;
  let pipBackupIntervalId: number | null = null;
  let cooldownRetryTimerId: number | null = null;
  let boundAudio: HTMLAudioElement | null = null;
  let openingPip = false;
  let disposed = false;

  function clearCooldownRetryTimer() {
    if (cooldownRetryTimerId !== null) {
      window.clearTimeout(cooldownRetryTimerId);
      cooldownRetryTimerId = null;
    }
  }

  function scheduleCooldownRetry(resolved: ResolvedLyricsResult | null) {
    clearCooldownRetryTimer();
    if (
      !pipWindow ||
      pipWindow.closed ||
      !resolved ||
      resolved.status !== 'error' ||
      typeof resolved.retryAtMs !== 'number'
    ) {
      return;
    }
    const delayMs = Math.max(250, resolved.retryAtMs - Date.now() + 80);
    cooldownRetryTimerId = window.setTimeout(() => {
      cooldownRetryTimerId = null;
      if (pipWindow && !pipWindow.closed && isExtensionContextAlive()) {
        pullStateFromSw();
      }
    }, delayMs);
  }

  function notifyPipVisibility(open: boolean) {
    window.postMessage({ channel: CHANNEL, type: 'PIP_VISIBILITY', open }, window.location.origin);
    if (!isExtensionContextAlive()) return;
    try {
      const p = chrome.runtime.sendMessage({ type: 'PIP_VISIBILITY', payload: { open } });
      if (p && typeof p.catch === 'function') {
        p.catch(() => {});
      }
    } catch {
      // Ignore invalidated runtime during teardown.
    }
  }

  function isExtensionContextAlive(): boolean {
    try {
      return !disposed && Boolean(chrome.runtime?.id);
    } catch {
      return false;
    }
  }

  function updateLauncherUi() {
    const isOpen = Boolean(pipWindow && !pipWindow.closed);
    dot.classList.toggle('active', isOpen);
    label.textContent = isOpen ? '关闭歌词窗' : '双语歌词';
  }

  function captureOutgoingAudioTime(): number | null {
    const audio = findPreferredAudioElement();
    if (audio && audio.readyState > 0 && Number.isFinite(audio.currentTime)) {
      return audio.currentTime;
    }
    return null;
  }

  function detachAudioListeners() {
    if (!boundAudio) return;
    boundAudio.removeEventListener('play', onAudioEvent);
    boundAudio.removeEventListener('pause', onAudioEvent);
    boundAudio.removeEventListener('seeking', onAudioSeeked);
    boundAudio.removeEventListener('seeked', onAudioSeeked);
    boundAudio.removeEventListener('ratechange', onAudioEvent);
    boundAudio.removeEventListener('ended', onAudioEvent);
    boundAudio.removeEventListener('loadedmetadata', onAudioMediaSwitched);
    boundAudio.removeEventListener('emptied', onAudioMediaSwitched);
    boundAudio.removeEventListener('durationchange', onAudioMediaSwitched);
    boundAudio = null;
  }

  function ensureAudioBound(): HTMLAudioElement | null {
    const audio = findPreferredAudioElement();
    if (audio === boundAudio) return audio;
    detachAudioListeners();
    if (audio) {
      boundAudio = audio;
      audio.addEventListener('play', onAudioEvent);
      audio.addEventListener('pause', onAudioEvent);
      audio.addEventListener('seeking', onAudioSeeked);
      audio.addEventListener('seeked', onAudioSeeked);
      audio.addEventListener('ratechange', onAudioEvent);
      audio.addEventListener('ended', onAudioEvent);
      audio.addEventListener('loadedmetadata', onAudioMediaSwitched);
      audio.addEventListener('emptied', onAudioMediaSwitched);
      audio.addEventListener('durationchange', onAudioMediaSwitched);
    }
    return audio;
  }

  function onAudioMediaSwitched() {
    if (!isExtensionContextAlive()) {
      teardown();
      return;
    }
    justSwitchedTrack = false;
    outgoingAudioTimeSec = null;
    clockAnchor = null;
    syncAndRender();
  }

  function onAudioSeeked() {
    if (!isExtensionContextAlive()) {
      teardown();
      return;
    }
    justSwitchedTrack = false;
    outgoingAudioTimeSec = null;
    clockAnchor = null;
    syncAndRender();
  }

  function onAudioEvent() {
    if (!isExtensionContextAlive()) {
      teardown();
      return;
    }
    syncAndRender();
  }

  function syncAndRender() {
    if (!isExtensionContextAlive()) {
      teardown();
      return;
    }
    if (!renderer || !pipWindow || pipWindow.closed) {
      return;
    }

    const nowPerfMs = performance.now();
    const audio = ensureAudioBound();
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

    // Derive displayed playing state from the reconciled clock anchor so an ignored stale paused <audio>
    // never shows a false "已暂停" badge while the new track is playing via MusicKit anchor.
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
  }

  function stopPipLoop() {
    if (loopWindow) {
      if (pipRafId !== null) {
        try {
          loopWindow.cancelAnimationFrame(pipRafId);
        } catch {
          // Ignore if PiP window already closed.
        }
      }
      if (pipBackupIntervalId !== null) {
        try {
          loopWindow.clearInterval(pipBackupIntervalId);
        } catch {
          // Ignore if PiP window already closed.
        }
      }
    }
    loopWindow = null;
    pipRafId = null;
    pipBackupIntervalId = null;
  }

  function startPipLoop() {
    stopPipLoop();
    if (!pipWindow || pipWindow.closed) return;
    const targetWin = pipWindow;
    loopWindow = targetWin;

    const tick = () => {
      if (!isExtensionContextAlive()) {
        teardown();
        return;
      }
      if (pipWindow !== targetWin || targetWin.closed) {
        if (loopWindow === targetWin) stopPipLoop();
        return;
      }
      syncAndRender();
      if (pipWindow === targetWin && !targetWin.closed && isExtensionContextAlive()) {
        pipRafId = targetWin.requestAnimationFrame(tick);
      }
    };

    pipRafId = targetWin.requestAnimationFrame(tick);
    // Keep line switches timely even if rAF slows while another desktop app is focused.
    pipBackupIntervalId = targetWin.setInterval(() => {
      if (!isExtensionContextAlive()) {
        teardown();
        return;
      }
      if (pipWindow !== targetWin || targetWin.closed) {
        if (loopWindow === targetWin) stopPipLoop();
        return;
      }
      syncAndRender();
    }, BACKUP_TICK_MS);
  }

  function applySwState(payload: PageLyricsPushPayload | null | undefined) {
    if (!payload) return;

    if (!payload.snapshot) {
      // Never let a cold-start or empty SW reply wipe an already-known live local track.
      if (lastLocalObservedAtMs > 0 && activeTrack !== null) {
        return;
      }
      activeTrack = null;
      isPlaying = false;
      musicKitTimeSec = null;
      resolvedLyrics = null;
      resolving = false;
      clockAnchor = null;
      justSwitchedTrack = false;
      syncAndRender();
      return;
    }

    const swObservedAt = payload.snapshot.observedAtMs;
    const nextTrack = payload.snapshot.track ?? null;
    const prevKey = activeTrack?.trackKey ?? null;
    const nextKey = nextTrack?.trackKey ?? null;

    if (swObservedAt < lastLocalObservedAtMs) {
      // Ignore stale SW pushes from an earlier track after a local track switch.
      if (nextKey !== prevKey) {
        return;
      }
      // Same track: adopt asynchronously finished lyrics without rewinding local playback fields.
      if (nextKey) {
        resolvedLyrics =
          payload.resolvedLyrics && payload.resolvedLyrics.trackKey === nextKey
            ? payload.resolvedLyrics
            : null;
        resolving = Boolean(payload.resolving);
        scheduleCooldownRetry(resolvedLyrics);
        syncAndRender();
      }
      return;
    }

    lastLocalObservedAtMs = swObservedAt;

    if (prevKey !== nextKey) {
      justSwitchedTrack = Boolean(nextKey);
      outgoingAudioTimeSec = nextKey ? captureOutgoingAudioTime() : null;
      clockAnchor = null;
    }

    activeTrack = nextTrack;
    isPlaying = payload.snapshot.isPlaying;
    if (payload.snapshot.rawCurrentTimeSec !== null) {
      musicKitTimeSec = payload.snapshot.rawCurrentTimeSec;
    } else if (prevKey !== nextKey) {
      musicKitTimeSec = null;
    }

    resolvedLyrics =
      payload.resolvedLyrics && nextKey && payload.resolvedLyrics.trackKey === nextKey
        ? payload.resolvedLyrics
        : null;
    resolving = Boolean(payload.resolving);
    scheduleCooldownRetry(resolvedLyrics);

    syncAndRender();
  }

  function pullStateFromSw() {
    if (disposed || !chrome.runtime?.id) return;
    try {
      const p = chrome.runtime.sendMessage({
        type: 'GET_PAGE_LYRICS_STATE',
        payload: { pipOpen: Boolean(pipWindow && !pipWindow.closed) },
      });
      if (p && typeof p.then === 'function') {
        p.then((res: PageLyricsPushPayload | { error?: string } | undefined) => {
          if (disposed || !res || 'error' in res) return;
          applySwState(res as PageLyricsPushPayload);
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (/Extension context invalidated/i.test(msg)) {
            teardown();
          }
        });
      }
    } catch {
      teardown();
    }
  }

  function onWindowMessage(event: MessageEvent) {
    if (!isExtensionContextAlive()) {
      teardown();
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
      musicKitTimeSec = null;
      if (activeTrack !== null || resolvedLyrics !== null) {
        activeTrack = null;
        resolvedLyrics = null;
        resolving = false;
        clockAnchor = null;
        justSwitchedTrack = false;
        outgoingAudioTimeSec = null;
      }
      syncAndRender();
      return;
    }

    if (nextKey !== prevKey) {
      // Reset stale MusicKit time immediately when switching tracks so outgoing track time never leaks.
      musicKitTimeSec = snap.rawCurrentTimeSec;
      activeTrack = snap.track;
      justSwitchedTrack = true;
      outgoingAudioTimeSec = captureOutgoingAudioTime();
      clockAnchor = null;
      // Clear previous track lyrics immediately so no stale line flickers while SW resolves.
      if (resolvedLyrics && resolvedLyrics.trackKey !== nextKey) {
        resolvedLyrics = null;
      }
      resolving = resolvedLyrics === null;
      syncAndRender();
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

    syncAndRender();
  }

  function onRuntimeMessage(
    message: { type?: string; payload?: unknown },
    _sender: chrome.runtime.MessageSender
  ) {
    if (disposed) return false;
    if (message?.type === 'LYRICS_STATE_PUSH' && message.payload) {
      applySwState(message.payload as PageLyricsPushPayload);
    }
    return false;
  }

  async function onLauncherClick() {
    if (!isExtensionContextAlive()) {
      teardown();
      return;
    }
    if (openingPip) {
      return;
    }
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      return;
    }

    const docPip = getDocumentPiP();
    if (!docPip) {
      label.textContent = '不支持 PiP';
      return;
    }

    openingPip = true;
    try {
      // Must be called directly inside the click handler before any unrelated await.
      const nextPip = await docPip.requestWindow({
        width: PIP_WIDTH,
        height: PIP_HEIGHT,
      });

      if (!isExtensionContextAlive()) {
        try {
          nextPip.close();
        } catch {
          // Ignore close error on already-closed window.
        }
        return;
      }

      if (pipWindow && pipWindow !== nextPip && !pipWindow.closed) {
        try {
          pipWindow.close();
        } catch {
          // Ignore close error on superseded window.
        }
      }

      pipWindow = nextPip;
      renderer = createDocumentPipRenderer(nextPip);
      updateLauncherUi();

      nextPip.addEventListener(
        'pagehide',
        () => {
          if (pipWindow === nextPip) {
            stopPipLoop();
            clearCooldownRetryTimer();
            pipWindow = null;
            renderer = null;
            updateLauncherUi();
            notifyPipVisibility(false);
          }
        },
        { once: true }
      );

      notifyPipVisibility(true);
      syncAndRender();
      startPipLoop();
      window.postMessage({ channel: CHANNEL, type: 'REQUEST_SNAPSHOT' }, window.location.origin);
      pullStateFromSw();
    } catch {
      updateLauncherUi();
    } finally {
      openingPip = false;
    }
  }

  function onHostPageHide() {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
    }
  }

  function teardown() {
    if (disposed) return;
    const hadOpenPip = Boolean(pipWindow && !pipWindow.closed);
    disposed = true;
    stopPipLoop();
    clearCooldownRetryTimer();
    detachAudioListeners();
    window.removeEventListener('message', onWindowMessage);
    window.removeEventListener('pagehide', onHostPageHide);
    try {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // Ignore if extension context already invalidated.
    }
    button.removeEventListener('click', onLauncherClick);
    if (renderer) {
      renderer.destroy();
      renderer = null;
    }
    pipWindow = null;
    if (hadOpenPip) {
      window.postMessage({ channel: CHANNEL, type: 'PIP_VISIBILITY', open: false }, window.location.origin);
    }
    host.remove();
    if (win.__amLyricsDisplayRuntimeId === runtimeId) {
      delete win.__amLyricsDisplayRuntimeId;
    }
  }

  button.addEventListener('click', onLauncherClick);
  window.addEventListener('message', onWindowMessage);
  window.addEventListener('pagehide', onHostPageHide);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);

  return teardown;
}
