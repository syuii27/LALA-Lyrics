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
import { formatDiffSec, formatStatusMessage } from './status-text.ts';

export interface NativeOverlayStatus {
  unlocked: boolean;
  showTrans: boolean;
  showBackdrop: boolean;
}

export interface NativeSessionHandle {
  close: () => void;
  toggleUnlock: () => void;
  toggleTranslation: () => void;
  toggleBackdrop: () => void;
}

export type OpenNativeOverlayResult =
  | {
      ok: true;
      session: NativeSessionHandle;
      unlocked: boolean;
      showTrans: boolean;
      showBackdrop: boolean;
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
  let showBackdrop = false;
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

  function applyNativeStatus(patch: {
    unlocked?: boolean;
    showTrans?: boolean;
    showBackdrop?: boolean;
  }) {
    let changed = false;
    if (typeof patch.unlocked === 'boolean' && patch.unlocked !== unlocked) {
      unlocked = patch.unlocked;
      changed = true;
    }
    if (typeof patch.showTrans === 'boolean' && patch.showTrans !== showTrans) {
      showTrans = patch.showTrans;
      if (lastFrame) {
        lastFrame = { ...lastFrame, showTrans };
      }
      changed = true;
    }
    if (typeof patch.showBackdrop === 'boolean' && patch.showBackdrop !== showBackdrop) {
      showBackdrop = patch.showBackdrop;
      if (lastFrame) {
        lastFrame = { ...lastFrame, showBackdrop };
      }
      changed = true;
    }
    if (mounted && changed) {
      options.onStatusChange?.({ unlocked, showTrans, showBackdrop });
    }
  }

  function onStatusMessage(message: { type?: string; payload?: unknown }) {
    if (message?.type !== 'NATIVE_STATUS_PUSH' || !message.payload) {
      return false;
    }
    const payload = message.payload as {
      open?: boolean;
      unlocked?: boolean;
      showTrans?: boolean;
      showBackdrop?: boolean;
      error?: string | null;
    };
    if (!payload.open) {
      handleRemoteDisconnect(payload.error ?? undefined);
      return false;
    }
    applyNativeStatus(payload);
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
        showBackdrop?: boolean;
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
  showBackdrop = Boolean(openRes.showBackdrop);
  pendingInitPos = openRes.pos ?? null;

  function sendNativeMessage<T extends { ok?: boolean; error?: string }>(
    message: Record<string, unknown>,
    onOk?: (res: T) => void
  ) {
    if (!alive || chrome.runtime?.id !== runtimeId) {
      handleRemoteDisconnect();
      return;
    }
    try {
      const p = chrome.runtime.sendMessage(message);
      if (p && typeof p.then === 'function') {
        p.then((res: T | undefined) => {
          if (!alive) return;
          if (res && res.ok === false) {
            handleRemoteDisconnect(res.error);
            return;
          }
          if (res?.ok && onOk) {
            onOk(res);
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

  function sendFrame(frame: NativeOverlayFrameMessage) {
    sendNativeMessage({ type: 'NATIVE_FRAME', payload: frame });
  }

  function sendControl(payload: {
    unlocked?: boolean;
    showTrans?: boolean;
    showBackdrop?: boolean;
  }) {
    sendNativeMessage<{
      ok?: boolean;
      error?: string;
      unlocked?: boolean;
      showTrans?: boolean;
      showBackdrop?: boolean;
    }>(
      { type: 'NATIVE_CONTROL', payload },
      (res) => applyNativeStatus(res)
    );
  }

  const renderer: LyricsRenderer = {
    render(view: DisplayViewState) {
      if (!alive) return;
      const frame = buildNativeOverlayFrame(view, {
        showTrans,
        showBackdrop,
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

  session = createDisplaySession(renderer, runtimeId, {
    mode: 'native',
    isRendererAlive: () => alive,
    onClose: () => {
      alive = false;
      removeStatusListener();
      if (mounted) {
        options.onClose?.(closeReasonError);
      }
    },
  });

  if (!alive) {
    session.close(false);
    return {
      ok: false,
      notInstalled: false,
      error: closeReasonError ?? 'Native overlay disconnected',
    };
  }
  mounted = true;

  return {
    ok: true,
    unlocked,
    showTrans,
    showBackdrop,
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
      toggleBackdrop() {
        sendControl({ showBackdrop: !showBackdrop });
      },
    },
  };
}
