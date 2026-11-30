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

  function teardown() {
    window.removeEventListener('message', onWindowMessage);
    if (win.__amLyricsBridgeRuntimeId === runtimeId) {
      delete win.__amLyricsBridgeRuntimeId;
    }
  }

  function isPlainObject(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  function onWindowMessage(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as { channel?: string; type?: string; payload?: unknown } | null;
    if (data?.channel !== CHANNEL || data.type !== 'PLAYBACK_RAW' || !isPlainObject(data.payload)) {
      return;
    }

    if (!chrome.runtime?.id) {
      teardown();
      return;
    }

    try {
      const result = chrome.runtime.sendMessage({
        type: 'PLAYBACK_RAW',
        payload: data.payload,
      });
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

  window.addEventListener('message', onWindowMessage);
  win.__amLyricsBridgeTeardown = teardown;

  chrome.runtime.onMessage.addListener((message: { type?: string }, _sender, sendResponse) => {
    if (message?.type === 'REQUEST_SNAPSHOT') {
      window.postMessage(
        { channel: CHANNEL, type: 'REQUEST_SNAPSHOT' },
        window.location.origin
      );
      sendResponse({ ok: true });
    }
    return false;
  });
})();
