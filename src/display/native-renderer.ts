import {
  areNativeFramesEqual,
  buildNativeOverlayFrame,
} from '../core/native-protocol.ts';
import type {
  NativeOverlayFrameMessage,
  NativeOverlayPosition,
} from '../core/native-protocol.ts';
import type { DisplayViewState, LyricsRenderer } from '../core/sync-engine.ts';
import { createDisplaySession } from './session.ts';
import type { DisplaySessionHandle } from './session.ts';

export interface NativeOverlayStatus {
  unlocked: boolean;
  showTrans: boolean;
}

export interface NativeSessionHandle {
  close: () => void;
  toggleUnlock: () => void;
  toggleTranslation: () => void;
}

export type OpenNativeOverlayResult =
  | {
      ok: true;
      session: NativeSessionHandle;
      unlocked: boolean;
      showTrans: boolean;
    }
  | {
      ok: false;
      notInstalled: boolean;
      error: string;
    };

export interface OpenNativeOverlayOptions {
  onStatusChange?: (status: NativeOverlayStatus) => void;
  onClose?: (error?: string) => void;
}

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

/**
 * Open a pure-transparent Win32 desktop lyrics session backed by Edge Native Messaging.
 * Reuses the shared renderer-agnostic DisplaySession for clock sync and event-driven scheduling.
 */
export async function openNativeOverlaySession(
  runtimeId: string,
  options: OpenNativeOverlayOptions = {}
): Promise<OpenNativeOverlayResult> {
  let alive = true;
  let mounted = false;
  let closedBeforeMount = false;
  let unlocked = false;
  let showTrans = true;
  let pendingInitPos: NativeOverlayPosition | null = null;
  let lastFrame: NativeOverlayFrameMessage | null = null;
  let closeReasonError: string | undefined;
  let session: DisplaySessionHandle | null = null;

  function removeStatusListener() {
    try {
      chrome.runtime.onMessage.removeListener(onStatusMessage);
    } catch {
      // Ignore invalidated runtime.
    }
  }

  function handleRemoteDisconnect(error?: string) {
    if (!alive) return;
    alive = false;
    if (error) {
      closeReasonError = error;
    }
    if (!mounted) {
      closedBeforeMount = true;
      return;
    }
    session?.close(false);
  }

  function onStatusMessage(message: { type?: string; payload?: unknown }) {
    if (message?.type !== 'NATIVE_STATUS_PUSH' || !message.payload) {
      return false;
    }
    const payload = message.payload as {
      open?: boolean;
      unlocked?: boolean;
      showTrans?: boolean;
      error?: string | null;
    };
    if (!payload.open) {
      handleRemoteDisconnect(payload.error ?? undefined);
      return false;
    }
    if (typeof payload.unlocked === 'boolean') unlocked = payload.unlocked;
    if (typeof payload.showTrans === 'boolean') {
      showTrans = payload.showTrans;
      if (lastFrame) {
        lastFrame = { ...lastFrame, showTrans };
      }
    }
    if (mounted) {
      options.onStatusChange?.({ unlocked, showTrans });
    }
    return false;
  }

  // Register status push listener before NATIVE_OPEN so an early disconnect right after ready is never missed.
  try {
    chrome.runtime.onMessage.addListener(onStatusMessage);
  } catch (err) {
    return {
      ok: false,
      notInstalled: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  let openRes:
    | {
        ok?: boolean;
        notInstalled?: boolean;
        error?: string;
        unlocked?: boolean;
        showTrans?: boolean;
        pos?: NativeOverlayPosition | null;
      }
    | undefined;

  try {
    openRes = (await chrome.runtime.sendMessage({ type: 'NATIVE_OPEN' })) as typeof openRes;
  } catch (err) {
    removeStatusListener();
    return {
      ok: false,
      notInstalled: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }

  if (!openRes?.ok || closedBeforeMount) {
    removeStatusListener();
    return {
      ok: false,
      notInstalled: Boolean(openRes?.notInstalled),
      error: closeReasonError ?? openRes?.error ?? 'Native overlay unavailable',
    };
  }

  unlocked = Boolean(openRes.unlocked);
  showTrans = openRes.showTrans !== false;
  pendingInitPos = openRes.pos ?? null;

  function sendFrame(frame: NativeOverlayFrameMessage) {
    if (!alive || chrome.runtime?.id !== runtimeId) {
      handleRemoteDisconnect();
      return;
    }
    try {
      const p = chrome.runtime.sendMessage({ type: 'NATIVE_FRAME', payload: frame });
      if (p && typeof p.then === 'function') {
        p.then((res: { ok?: boolean; error?: string } | undefined) => {
          if (alive && res && res.ok === false) {
            handleRemoteDisconnect(res.error);
          }
        }).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (/Extension context invalidated|Receiving end does not exist/i.test(msg)) {
            handleRemoteDisconnect(msg);
          }
        });
      }
    } catch (err) {
      handleRemoteDisconnect(err instanceof Error ? err.message : String(err));
    }
  }

  function sendControl(payload: { unlocked?: boolean; showTrans?: boolean }) {
    if (!alive || chrome.runtime?.id !== runtimeId) {
      handleRemoteDisconnect();
      return;
    }
    try {
      const p = chrome.runtime.sendMessage({ type: 'NATIVE_CONTROL', payload });
      if (p && typeof p.then === 'function') {
        p.then(
          (
            res:
              | { ok?: boolean; error?: string; unlocked?: boolean; showTrans?: boolean }
              | undefined
          ) => {
            if (!alive) return;
            if (res && res.ok === false) {
              handleRemoteDisconnect(res.error);
              return;
            }
            if (!res?.ok) return;
            if (typeof res.unlocked === 'boolean') unlocked = res.unlocked;
            if (typeof res.showTrans === 'boolean') {
              showTrans = res.showTrans;
              if (lastFrame) {
                lastFrame = { ...lastFrame, showTrans };
              }
            }
            options.onStatusChange?.({ unlocked, showTrans });
          }
        ).catch((err: unknown) => {
          const msg = err instanceof Error ? err.message : String(err);
          if (/Extension context invalidated|Receiving end does not exist/i.test(msg)) {
            handleRemoteDisconnect(msg);
          }
        });
      }
    } catch (err) {
      handleRemoteDisconnect(err instanceof Error ? err.message : String(err));
    }
  }

  const renderer: LyricsRenderer = {
    render(view: DisplayViewState) {
      if (!alive) return;
      const frame = buildNativeOverlayFrame(view, {
        showTrans,
        statusText: formatStatusMessage(view),
        warnText: view.versionWarning ? formatDiffSec(view.versionDiffMs) : '',
        initPos: pendingInitPos,
      });
      if (areNativeFramesEqual(frame, lastFrame)) {
        return;
      }
      pendingInitPos = null;
      lastFrame = frame;
      sendFrame(frame);
    },
    destroy() {
      alive = false;
      try {
        if (chrome.runtime?.id === runtimeId) {
          const p = chrome.runtime.sendMessage({ type: 'NATIVE_CLOSE' });
          if (p && typeof p.catch === 'function') {
            p.catch(() => {});
          }
        }
      } catch {
        // Ignore invalidated runtime during teardown.
      }
    },
  };

  mounted = true;
  session = createDisplaySession(renderer, runtimeId, {
    mode: 'native',
    isRendererAlive: () => alive,
    onClose: () => {
      alive = false;
      removeStatusListener();
      options.onClose?.(closeReasonError);
    },
  });

  return {
    ok: true,
    unlocked,
    showTrans,
    session: {
      close() {
        session?.close(true);
      },
      toggleUnlock() {
        sendControl({ unlocked: !unlocked });
      },
      toggleTranslation() {
        sendControl({ showTrans: !showTrans });
      },
    },
  };
}
