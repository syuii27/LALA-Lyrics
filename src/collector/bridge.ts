(() => {
  const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';
  const runtimeId = chrome.runtime?.id;
  if (!runtimeId) {
    return;
  }

  const win = window as unknown as Record<string, unknown>;
  if (win.__amLyricsBridgeRuntimeId === runtimeId) {
    return;
  }
  if (typeof win.__amLyricsBridgeTeardown === 'function') {
    try {
      (win.__amLyricsBridgeTeardown as () => void)();
    } catch {
      // Ignore cleanup errors from invalidated previous runtime.
    }
  }
  win.__amLyricsBridgeRuntimeId = runtimeId;

  function sendToSw(message: Record<string, unknown>) {
    if (!chrome.runtime?.id) {
      teardown();
      return;
    }
    try {
      const result = chrome.runtime.sendMessage(message);
      if (result && typeof result.catch === 'function') {
        result.catch((err: unknown) => {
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

  function isPlainObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function onWindowMessage(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as {
      channel?: string;
      type?: string;
      payload?: unknown;
      forwardToSw?: boolean;
    } | null;
    if (data?.channel !== CHANNEL || data.type !== 'PLAYBACK_RAW' || !isPlainObject(data.payload)) {
      return;
    }
    // Skip steady-state playbackTimeDidChange ticks so the MV3 service worker can stay asleep.
    if (data.forwardToSw === false) {
      return;
    }
    sendToSw({
      type: 'PLAYBACK_RAW',
      payload: data.payload,
    });
  }

  function onPageHide() {
    sendToSw({ type: 'TAB_UNLOADING' });
  }

  function onPageShow(event: PageTransitionEvent) {
    if (event.persisted) {
      window.postMessage({ channel: CHANNEL, type: 'REQUEST_SNAPSHOT' }, window.location.origin);
    }
  }

  function onRuntimeMessage(
    message: { type?: string },
    _sender: chrome.runtime.MessageSender,
    sendResponse: (res?: unknown) => void
  ) {
    if (message?.type === 'REQUEST_SNAPSHOT') {
      window.postMessage(
        { channel: CHANNEL, type: 'REQUEST_SNAPSHOT' },
        window.location.origin
      );
      sendResponse({ ok: true });
    }
    return false;
  }

  function teardown() {
    window.removeEventListener('message', onWindowMessage);
    window.removeEventListener('pagehide', onPageHide);
    window.removeEventListener('pageshow', onPageShow);
    try {
      chrome.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // Ignore if extension context already invalidated.
    }
    if (win.__amLyricsBridgeRuntimeId === runtimeId) {
      delete win.__amLyricsBridgeRuntimeId;
    }
  }

  window.addEventListener('message', onWindowMessage);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  chrome.runtime.onMessage.addListener(onRuntimeMessage);
  win.__amLyricsBridgeTeardown = teardown;
})();
