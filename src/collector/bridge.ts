(() => {
  const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';
  const win = window as unknown as Record<string, unknown>;
  if (win.__amLyricsBridgeInstalled) {
    return;
  }
  win.__amLyricsBridgeInstalled = true;

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as { channel?: string; type?: string; payload?: unknown } | null;
    if (data?.channel !== CHANNEL || data.type !== 'PLAYBACK_RAW') {
      return;
    }

    try {
      const result = chrome.runtime.sendMessage({
        type: 'PLAYBACK_RAW',
        payload: data.payload,
      });
      if (result && typeof result.catch === 'function') {
        result.catch(() => {
          // Ignore transient wake-up / extension reload rejections.
        });
      }
    } catch {
      // Extension context may be invalidated after reload.
    }
  });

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
