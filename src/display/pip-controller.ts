import { createDocumentPipRenderer } from './pip-renderer.ts';
import { createDisplaySession } from './session.ts';
import type { DisplaySessionHandle } from './session.ts';

export type PipSessionHandle = Pick<DisplaySessionHandle, 'close'>;

export interface AttachPipSessionOptions {
  onClose?: () => void;
}

/**
 * Mount a decoupled Document PiP lyrics session onto an already-opened PiP window.
 * Loaded lazily on demand; all page/audio/runtime listeners and memory are released on close.
 */
export function attachPipSession(
  pipWindow: Window,
  runtimeId: string,
  options: AttachPipSessionOptions = {}
): PipSessionHandle {
  const renderer = createDocumentPipRenderer(pipWindow);
  let session: DisplaySessionHandle | null = null;
  let closed = false;

  function onPipPageHide() {
    session?.close(false);
  }

  function onForceCloseMessage(message: { type?: string }) {
    if (message?.type === 'FORCE_CLOSE_PIP') {
      session?.close(true);
    }
    return false;
  }

  session = createDisplaySession(renderer, runtimeId, {
    isRendererAlive: () => !pipWindow.closed,
    onClose: () => {
      closed = true;
      pipWindow.removeEventListener('pagehide', onPipPageHide);
      try {
        chrome.runtime.onMessage.removeListener(onForceCloseMessage);
      } catch {
        // Ignore invalidated runtime.
      }
      options.onClose?.();
    },
  });

  if (!closed) {
    pipWindow.addEventListener('pagehide', onPipPageHide, { once: true });
    try {
      chrome.runtime.onMessage.addListener(onForceCloseMessage);
    } catch {
      // Ignore invalidated runtime.
    }
  }

  return {
    close() {
      session?.close(true);
    },
  };
}
