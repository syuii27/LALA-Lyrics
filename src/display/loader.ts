(() => {
  const runtimeId = chrome.runtime?.id;
  if (!runtimeId) {
    return;
  }

  const win = window as unknown as Record<string, unknown>;
  if (win.__amLyricsDisplayRuntimeId === runtimeId) {
    return;
  }
  if (typeof win.__amLyricsDisplayTeardown === 'function') {
    try {
      (win.__amLyricsDisplayTeardown as () => void)();
    } catch {
      // Ignore cleanup errors from invalidated previous runtime.
    }
  }
  win.__amLyricsDisplayRuntimeId = runtimeId;

  const moduleUrl = chrome.runtime.getURL('display/pip-controller.js');
  import(moduleUrl)
    .then((mod: { mountPipDisplay?: (id: string) => () => void }) => {
      if (win.__amLyricsDisplayRuntimeId !== runtimeId) {
        return;
      }
      if (typeof mod.mountPipDisplay === 'function') {
        win.__amLyricsDisplayTeardown = mod.mountPipDisplay(runtimeId);
      }
    })
    .catch(() => {
      if (win.__amLyricsDisplayRuntimeId === runtimeId) {
        delete win.__amLyricsDisplayRuntimeId;
      }
    });
})();
