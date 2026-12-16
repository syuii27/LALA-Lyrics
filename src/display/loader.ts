(() => {
  const HOST_ELEMENT_ID = 'am-lyrics-pip-launcher-host';
  const PIP_WIDTH = 500;
  const PIP_HEIGHT = 116;
  const NATIVE_DEFAULT_TITLE = '开启纯透明鼠标穿透桌面歌词（需先运行一次安装脚本）';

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

  interface NativeSessionHandle {
    close: () => void;
    toggleUnlock: () => void;
    toggleTranslation: () => void;
    toggleBackdrop: () => void;
  }

  type OpenNativeResult =
    | {
        ok: true;
        session: NativeSessionHandle;
        unlocked: boolean;
        showTrans: boolean;
        showBackdrop: boolean;
      }
    | { ok: false; notInstalled: boolean; error: string };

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
    .pill {
      position: fixed;
      right: 18px;
      bottom: 22px;
      z-index: 2147483640;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      height: 36px;
      padding: 0 6px;
      border-radius: 999px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: rgba(32, 32, 36, 0.88);
      color: rgba(255, 255, 255, 0.88);
      font-family: "Segoe UI", "Microsoft YaHei", system-ui, sans-serif;
      font-size: 12.5px;
      font-weight: 500;
      letter-spacing: 0.03em;
      opacity: 0.64;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.28);
      transition: opacity 0.16s ease, background 0.15s ease;
    }
    .pill:hover,
    .pill:focus-within,
    .pill.is-open {
      opacity: 1;
      background: rgba(42, 42, 46, 0.96);
    }
    .seg {
      border: none;
      background: transparent;
      color: inherit;
      font: inherit;
      letter-spacing: inherit;
      height: 28px;
      padding: 0 12px;
      border-radius: 999px;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 7px;
      white-space: nowrap;
      transition: background 0.14s ease, color 0.14s ease;
    }
    .seg:hover {
      background: rgba(255, 255, 255, 0.1);
      color: #ffffff;
    }
    .seg.is-accent {
      background: rgba(52, 170, 220, 0.18);
      color: #7dd3f5;
    }
    .seg.is-muted {
      color: rgba(255, 255, 255, 0.44);
    }
    .sep {
      width: 1px;
      height: 14px;
      margin: 0 2px;
      background: rgba(255, 255, 255, 0.14);
      flex-shrink: 0;
    }
    .dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: rgba(255, 255, 255, 0.36);
      flex-shrink: 0;
    }
    .dot.active {
      background: #34aadc;
    }
    .hidden {
      display: none !important;
    }
  `;

  const pill = document.createElement('div');
  pill.className = 'pill';

  // Primary segment: opens Document PiP when closed, or closes PiP when PiP is open.
  const pipBtn = document.createElement('button');
  pipBtn.type = 'button';
  pipBtn.className = 'seg';
  pipBtn.title = '打开或关闭画中画双语歌词窗口（免安装即用）';
  const dot = document.createElement('span');
  dot.className = 'dot';
  const pipLabel = document.createElement('span');
  pipLabel.textContent = '歌词';
  pipBtn.append(dot, pipLabel);

  const sep1 = document.createElement('span');
  sep1.className = 'sep';

  // Secondary segment when closed: opens pure-transparent native overlay.
  const nativeOpenBtn = document.createElement('button');
  nativeOpenBtn.type = 'button';
  nativeOpenBtn.className = 'seg';
  nativeOpenBtn.textContent = '透明';
  nativeOpenBtn.title = NATIVE_DEFAULT_TITLE;

  // Native active controls (shown only while transparent desktop lyrics are open).
  const nativeDot = document.createElement('span');
  nativeDot.className = 'dot active';

  const unlockBtn = document.createElement('button');
  unlockBtn.type = 'button';
  unlockBtn.className = 'seg hidden';
  const unlockLabel = document.createElement('span');
  unlockLabel.textContent = '拖动';
  unlockBtn.append(nativeDot, unlockLabel);
  unlockBtn.title = '解锁透明歌词以拖动位置，再次点击锁回鼠标穿透';

  const transBtn = document.createElement('button');
  transBtn.type = 'button';
  transBtn.className = 'seg is-accent hidden';
  transBtn.textContent = '译';
  transBtn.title = '切换中文译文显示';

  const backdropBtn = document.createElement('button');
  backdropBtn.type = 'button';
  backdropBtn.className = 'seg is-muted hidden';
  backdropBtn.textContent = '底';
  backdropBtn.title = '切换歌词底板显示';

  const nativeCloseBtn = document.createElement('button');
  nativeCloseBtn.type = 'button';
  nativeCloseBtn.className = 'seg hidden';
  nativeCloseBtn.textContent = '关闭';
  nativeCloseBtn.title = '关闭透明桌面歌词并退出渲染进程';

  pill.append(pipBtn, sep1, nativeOpenBtn, unlockBtn, transBtn, backdropBtn, nativeCloseBtn);
  shadow.append(launcherStyle, pill);

  (document.documentElement || document.body).appendChild(host);

  let activePip: PipSessionHandle | null = null;
  let activeNative: NativeSessionHandle | null = null;
  let opening = false;
  let disposed = false;
  let pageHidden = false;
  let hintTimerId: number | null = null;

  function isAlive(): boolean {
    try {
      return !disposed && Boolean(chrome.runtime?.id) && win.__amLyricsDisplayRuntimeId === runtimeId;
    } catch {
      return false;
    }
  }

  function clearHintTimer() {
    if (hintTimerId !== null) {
      window.clearTimeout(hintTimerId);
      hintTimerId = null;
    }
  }

  function resetNativeOpenBtn() {
    clearHintTimer();
    nativeOpenBtn.textContent = '透明';
    nativeOpenBtn.title = NATIVE_DEFAULT_TITLE;
  }

  function flashNativeHint(text: string, tooltip: string) {
    clearHintTimer();
    nativeOpenBtn.textContent = text;
    nativeOpenBtn.title = tooltip;
    hintTimerId = window.setTimeout(() => {
      hintTimerId = null;
      if (!opening) {
        resetNativeOpenBtn();
      }
    }, 3800);
  }

  function updateNativeControlStyles(
    unlocked: boolean,
    showTrans: boolean,
    showBackdrop: boolean
  ) {
    unlockLabel.textContent = unlocked ? '锁定' : '拖动';
    unlockBtn.classList.toggle('is-accent', unlocked);
    unlockBtn.title = unlocked ? '锁回全鼠标穿透并隐藏定位框' : '解锁透明歌词以拖动位置';
    transBtn.classList.toggle('is-accent', showTrans);
    transBtn.classList.toggle('is-muted', !showTrans);
    transBtn.title = showTrans ? '隐藏中文译文' : '显示中文译文';
    backdropBtn.classList.toggle('is-accent', showBackdrop);
    backdropBtn.classList.toggle('is-muted', !showBackdrop);
    backdropBtn.title = showBackdrop ? '隐藏歌词底板，切回纯透明' : '显示歌词底板';
  }

  function syncUiMode() {
    const pipOpen = activePip !== null;
    const nativeOpen = activeNative !== null;
    pill.classList.toggle('is-open', pipOpen || nativeOpen);

    if (nativeOpen) {
      pipBtn.classList.add('hidden');
      sep1.classList.add('hidden');
      nativeOpenBtn.classList.add('hidden');
      unlockBtn.classList.remove('hidden');
      transBtn.classList.remove('hidden');
      backdropBtn.classList.remove('hidden');
      nativeCloseBtn.classList.remove('hidden');
      return;
    }

    unlockBtn.classList.add('hidden');
    transBtn.classList.add('hidden');
    backdropBtn.classList.add('hidden');
    nativeCloseBtn.classList.add('hidden');
    pipBtn.classList.remove('hidden');
    dot.classList.toggle('active', pipOpen);
    pipLabel.textContent = pipOpen ? '关闭歌词' : '歌词';
    sep1.classList.toggle('hidden', pipOpen);
    nativeOpenBtn.classList.toggle('hidden', pipOpen);
  }

  function closeActiveSessions() {
    if (activePip) {
      const s = activePip;
      activePip = null;
      s.close();
    }
    if (activeNative) {
      const s = activeNative;
      activeNative = null;
      s.close();
    }
    resetNativeOpenBtn();
  }

  function teardown() {
    if (disposed) return;
    disposed = true;
    clearHintTimer();
    pipBtn.removeEventListener('click', onPipClick);
    nativeOpenBtn.removeEventListener('click', onNativeOpenClick);
    unlockBtn.removeEventListener('click', onUnlockClick);
    transBtn.removeEventListener('click', onTransClick);
    backdropBtn.removeEventListener('click', onBackdropClick);
    nativeCloseBtn.removeEventListener('click', onNativeCloseClick);
    window.removeEventListener('pagehide', onHostPageHide);
    window.removeEventListener('pageshow', onHostPageShow);
    closeActiveSessions();
    host.remove();
    if (win.__amLyricsDisplayRuntimeId === runtimeId) {
      delete win.__amLyricsDisplayRuntimeId;
    }
  }

  function onHostPageHide() {
    pageHidden = true;
    closeActiveSessions();
    syncUiMode();
  }

  function onHostPageShow() {
    pageHidden = false;
  }

  async function onPipClick() {
    if (!isAlive()) {
      teardown();
      return;
    }
    if (opening) return;
    if (activePip) {
      activePip.close();
      return;
    }
    if (activeNative) {
      const s = activeNative;
      activeNative = null;
      s.close();
    }
    resetNativeOpenBtn();

    const docPip = (
      window as unknown as { documentPictureInPicture?: DocumentPictureInPictureApi }
    ).documentPictureInPicture;
    if (!docPip || typeof docPip.requestWindow !== 'function') {
      pipLabel.textContent = '不支持 PiP';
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

      if (!isAlive() || pageHidden) {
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

      if (!isAlive() || pageHidden || openedWin.closed || typeof mod.attachPipSession !== 'function') {
        if (!openedWin.closed) openedWin.close();
        return;
      }

      activePip = mod.attachPipSession(openedWin, runtimeId, {
        onClose: () => {
          activePip = null;
          syncUiMode();
        },
      });
      syncUiMode();
    } catch {
      if (openedWin && !openedWin.closed) {
        try {
          openedWin.close();
        } catch {
          // Ignore close error on failed mount.
        }
      }
      activePip = null;
      syncUiMode();
    } finally {
      opening = false;
    }
  }

  async function onNativeOpenClick() {
    if (!isAlive()) {
      teardown();
      return;
    }
    if (opening || activeNative) return;
    if (activePip) {
      activePip.close();
    }

    opening = true;
    nativeOpenBtn.textContent = '启动中';
    try {
      const mod = (await import(chrome.runtime.getURL('display/native-renderer.js'))) as {
        openNativeOverlaySession?: (
          id: string,
          opts: {
            onStatusChange?: (s: {
              unlocked: boolean;
              showTrans: boolean;
              showBackdrop: boolean;
            }) => void;
            onClose?: (error?: string) => void;
          }
        ) => Promise<OpenNativeResult>;
      };

      if (!isAlive() || pageHidden || typeof mod.openNativeOverlaySession !== 'function') {
        resetNativeOpenBtn();
        return;
      }

      const res = await mod.openNativeOverlaySession(runtimeId, {
        onStatusChange: (s) => {
          updateNativeControlStyles(s.unlocked, s.showTrans, s.showBackdrop);
        },
        onClose: (err) => {
          activeNative = null;
          resetNativeOpenBtn();
          syncUiMode();
          if (err && isAlive() && !pageHidden) {
            flashNativeHint('连接断开', `透明桌面歌词已断开：${err}`);
          }
        },
      });

      if (!isAlive() || pageHidden) {
        if (res.ok) res.session.close();
        resetNativeOpenBtn();
        return;
      }

      if (!res.ok) {
        flashNativeHint(
          res.notInstalled ? '需先安装' : '启动失败',
          res.notInstalled
            ? '请先运行 scripts\\install-native-host.ps1 注册透明歌词端，或点左侧“歌词”使用画中画'
            : `透明桌面歌词启动失败：${res.error}`
        );
        return;
      }

      resetNativeOpenBtn();
      activeNative = res.session;
      updateNativeControlStyles(res.unlocked, res.showTrans, res.showBackdrop);
      syncUiMode();
    } catch (err) {
      flashNativeHint(
        '启动失败',
        `透明桌面歌词异常：${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      opening = false;
    }
  }

  function onUnlockClick() {
    activeNative?.toggleUnlock();
    unlockBtn.blur();
  }

  function onTransClick() {
    activeNative?.toggleTranslation();
    transBtn.blur();
  }

  function onBackdropClick() {
    activeNative?.toggleBackdrop();
    backdropBtn.blur();
  }

  function onNativeCloseClick() {
    activeNative?.close();
  }

  pipBtn.addEventListener('click', onPipClick);
  nativeOpenBtn.addEventListener('click', onNativeOpenClick);
  unlockBtn.addEventListener('click', onUnlockClick);
  transBtn.addEventListener('click', onTransClick);
  backdropBtn.addEventListener('click', onBackdropClick);
  nativeCloseBtn.addEventListener('click', onNativeCloseClick);
  window.addEventListener('pagehide', onHostPageHide);
  window.addEventListener('pageshow', onHostPageShow);
  win.__amLyricsDisplayTeardown = teardown;
})();
