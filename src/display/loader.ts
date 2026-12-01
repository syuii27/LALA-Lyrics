(() => {
  const HOST_ELEMENT_ID = 'am-lyrics-pip-launcher-host';
  const PIP_WIDTH = 480;
  const PIP_HEIGHT = 184;

  interface DocumentPictureInPictureApi {
    requestWindow: (options?: {
      width?: number;
      height?: number;
      disallowReturnToOpener?: boolean;
    }) => Promise<Window>;
  }

  interface PipSessionHandle {
    close: () => void;
  }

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

  document.getElementById(HOST_ELEMENT_ID)?.remove();

  const host = document.createElement('div');
  host.id = HOST_ELEMENT_ID;
  const shadow = host.attachShadow({ mode: 'open' });

  const launcherStyle = document.createElement('style');
  launcherStyle.textContent = `
    .launcher {
      position: fixed;
      right: 18px;
      bottom: 22px;
      z-index: 2147483640;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      height: 34px;
      padding: 0 13px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(32, 32, 36, 0.88);
      color: rgba(255, 255, 255, 0.88);
      font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      font-size: 12.5px;
      font-weight: 500;
      cursor: pointer;
      opacity: 0.62;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
      transition: opacity 0.16s ease, background 0.15s ease, transform 0.15s ease;
    }
    .launcher:hover,
    .launcher:focus-visible,
    .launcher.is-open {
      opacity: 1;
      background: rgba(42, 42, 46, 0.96);
    }
    .launcher:hover {
      transform: translateY(-1px);
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.36);
      flex-shrink: 0;
    }
    .dot.active {
      background: #fa2d48;
    }
  `;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'launcher';
  button.title = '打开或关闭桌面置顶双语歌词窗口';

  const dot = document.createElement('span');
  dot.className = 'dot';
  const label = document.createElement('span');
  label.textContent = '歌词';
  button.append(dot, label);
  shadow.append(launcherStyle, button);

  (document.documentElement || document.body).appendChild(host);

  let activeSession: PipSessionHandle | null = null;
  let opening = false;
  let disposed = false;

  function isAlive(): boolean {
    try {
      return !disposed && Boolean(chrome.runtime?.id) && win.__amLyricsDisplayRuntimeId === runtimeId;
    } catch {
      return false;
    }
  }

  function setButtonOpen(isOpen: boolean) {
    button.classList.toggle('is-open', isOpen);
    dot.classList.toggle('active', isOpen);
    label.textContent = isOpen ? '关闭歌词' : '歌词';
  }

  function teardown() {
    if (disposed) return;
    disposed = true;
    button.removeEventListener('click', onLauncherClick);
    window.removeEventListener('pagehide', onHostPageHide);
    if (activeSession) {
      const session = activeSession;
      activeSession = null;
      session.close();
    }
    host.remove();
    if (win.__amLyricsDisplayRuntimeId === runtimeId) {
      delete win.__amLyricsDisplayRuntimeId;
    }
  }

  function onHostPageHide() {
    if (activeSession) {
      const session = activeSession;
      activeSession = null;
      session.close();
      setButtonOpen(false);
    }
  }

  async function onLauncherClick() {
    if (!isAlive()) {
      teardown();
      return;
    }
    if (opening) {
      return;
    }
    if (activeSession) {
      activeSession.close();
      return;
    }

    const docPip = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;
    if (!docPip || typeof docPip.requestWindow !== 'function') {
      label.textContent = '不支持 PiP';
      return;
    }

    opening = true;
    let openedWin: Window | null = null;
    try {
      // Request Document PiP synchronously inside the click gesture before lazy module import.
      openedWin = await docPip.requestWindow({
        width: PIP_WIDTH,
        height: PIP_HEIGHT,
        disallowReturnToOpener: true,
      });

      if (!isAlive()) {
        openedWin.close();
        return;
      }

      const mod = (await import(chrome.runtime.getURL('display/pip-controller.js'))) as {
        attachPipSession?: (
          pipWindow: Window,
          id: string,
          opts: { onClose: () => void }
        ) => PipSessionHandle;
      };

      if (!isAlive() || openedWin.closed || typeof mod.attachPipSession !== 'function') {
        if (!openedWin.closed) openedWin.close();
        return;
      }

      setButtonOpen(true);
      activeSession = mod.attachPipSession(openedWin, runtimeId, {
        onClose: () => {
          activeSession = null;
          setButtonOpen(false);
        },
      });
    } catch {
      if (openedWin && !openedWin.closed) {
        try {
          openedWin.close();
        } catch {
          // Ignore close error on failed mount.
        }
      }
      setButtonOpen(false);
    } finally {
      opening = false;
    }
  }

  button.addEventListener('click', onLauncherClick);
  window.addEventListener('pagehide', onHostPageHide);
  win.__amLyricsDisplayTeardown = teardown;
})();
