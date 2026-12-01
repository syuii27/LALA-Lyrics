(() => {
  const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';
  const TIME_THROTTLE_MS = 500;
  const SEEK_DRIFT_THRESHOLD_SEC = 1.5;
  const BACKOFF_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 15000, 30000];

  const win = window as unknown as Record<string, unknown>;
  if (typeof win.__amLyricsMainTeardown === 'function') {
    try {
      (win.__amLyricsMainTeardown as () => void)();
    } catch {
      // Ignore cleanup errors from previous script version.
    }
  }

  let attachedInstance: Record<string, unknown> | null = null;
  let detachMusicKitListeners: (() => void) | null = null;
  let backoffTimer: number | null = null;
  let backoffIndex = 0;
  let pipOpen = false;
  let lastEmitAtMs = 0;
  let lastTrackKey = '';
  let lastIsPlaying: boolean | null = null;
  let lastTimeSec: number | null = null;

  function readStorefront(mk: Record<string, unknown> | null): string | null {
    const sf = mk?.storefrontId;
    if (typeof sf === 'string' && sf.trim()) {
      return sf.trim().toLowerCase();
    }
    const seg = window.location.pathname.split('/').filter(Boolean)[0];
    return seg && /^[a-z]{2}$/i.test(seg) ? seg.toLowerCase() : null;
  }

  function readAudioTiming(): { currentTime: number | null; duration: number | null } {
    const audios = Array.from(document.querySelectorAll('audio'));
    if (audios.length === 0) {
      return { currentTime: null, duration: null };
    }
    const preferred =
      audios.find((a) => !a.paused && a.readyState > 0 && Number.isFinite(a.currentTime)) ??
      audios.find((a) => a.readyState > 0 && Number.isFinite(a.currentTime)) ??
      audios[0];
    const ct = Number.isFinite(preferred.currentTime) ? preferred.currentTime : null;
    const dur = Number.isFinite(preferred.duration) ? preferred.duration : null;
    return { currentTime: ct, duration: dur };
  }

  function readRawItem(item: Record<string, unknown> | null | undefined) {
    if (!item) return null;
    const attrs = (item.attributes ?? {}) as Record<string, unknown>;
    const pp = (attrs.playParams ?? item.playParams ?? null) as Record<string, unknown> | null;
    const pickStr = (a: unknown, b: unknown) =>
      typeof a === 'string' ? a : typeof b === 'string' ? b : null;
    return {
      id: typeof item.id === 'string' ? item.id : null,
      type: typeof item.type === 'string' ? item.type : null,
      title: pickStr(attrs.name, item.title),
      artistName: pickStr(attrs.artistName, item.artistName),
      albumName: pickStr(attrs.albumName, item.albumName),
      durationInMillis:
        typeof attrs.durationInMillis === 'number' ? attrs.durationInMillis : null,
      playParams: pp
        ? {
            id: typeof pp.id === 'string' ? pp.id : null,
            catalogId: typeof pp.catalogId === 'string' ? pp.catalogId : null,
            isLibrary: typeof pp.isLibrary === 'boolean' ? pp.isLibrary : null,
            kind: typeof pp.kind === 'string' ? pp.kind : null,
          }
        : null,
    };
  }

  function readMediaSession() {
    const meta = navigator.mediaSession?.metadata;
    if (!meta) return null;
    return {
      title: meta.title || null,
      artist: meta.artist || null,
      album: meta.album || null,
    };
  }

  function getMusicKitInstance(): Record<string, unknown> | null {
    const mkGlobal = win.MusicKit as { getInstance?: () => Record<string, unknown> } | undefined;
    if (!mkGlobal || typeof mkGlobal.getInstance !== 'function') {
      return null;
    }
    try {
      return mkGlobal.getInstance() ?? null;
    } catch {
      return null;
    }
  }

  function clearBackoffTimer() {
    if (backoffTimer !== null) {
      window.clearTimeout(backoffTimer);
      backoffTimer = null;
    }
  }

  function emitSnapshot(
    eventName: string,
    force: boolean,
    eventTimeSec?: number,
    allowSwForward = true
  ) {
    const now = Date.now();
    const mk = attachedInstance ?? getMusicKitInstance();

    let rawItem: ReturnType<typeof readRawItem> = null;
    let mediaSession: ReturnType<typeof readMediaSession> = null;
    let trackSig = '';
    let isPlaying = false;
    let currentTimeSec: number | null = null;
    let audio: { currentTime: number | null; duration: number | null } | null = null;

    if (mk) {
      rawItem = readRawItem(mk.nowPlayingItem as Record<string, unknown> | null | undefined);
      isPlaying = Boolean(mk.isPlaying);
      currentTimeSec =
        typeof eventTimeSec === 'number' && Number.isFinite(eventTimeSec)
          ? eventTimeSec
          : typeof mk.currentPlaybackTime === 'number' && Number.isFinite(mk.currentPlaybackTime)
            ? (mk.currentPlaybackTime as number)
            : null;
      trackSig = `${rawItem?.playParams?.catalogId ?? ''}|${rawItem?.id ?? ''}|${rawItem?.title ?? ''}`;
    } else {
      mediaSession = readMediaSession();
      isPlaying = navigator.mediaSession?.playbackState === 'playing';
      trackSig = `ms|${mediaSession?.title ?? ''}|${mediaSession?.artist ?? ''}`;
    }

    const trackChanged = trackSig !== lastTrackKey;
    const playStateChanged = isPlaying !== lastIsPlaying;

    // Steady-state fallback polls never emit unless track or play state actually changed.
    if (eventName === 'fallbackPoll' && !trackChanged && !playStateChanged) {
      return;
    }

    // Account for wall-clock elapsed time while playing so background throttling does not look like a seek.
    const elapsedSec =
      isPlaying && lastIsPlaying === true && lastEmitAtMs > 0
        ? Math.max(0, (now - lastEmitAtMs) / 1000)
        : 0;
    const expectedTimeSec = lastTimeSec !== null ? lastTimeSec + elapsedSec : null;
    const jumped =
      !trackChanged &&
      !playStateChanged &&
      currentTimeSec !== null &&
      expectedTimeSec !== null &&
      Math.abs(currentTimeSec - expectedTimeSec) >= SEEK_DRIFT_THRESHOLD_SEC;

    const wholeSecChanged =
      currentTimeSec !== null &&
      (lastTimeSec === null || Math.floor(currentTimeSec) !== Math.floor(lastTimeSec));

    // When no display is open, drop steady-state time ticks completely to avoid DOM queries and message churn.
    // When a display is open, pass integer-second transitions immediately (avoiding 500ms throttle lag in
    // MusicKit fallback mode) and drop redundant same-second playbackTimeDidChange ticks.
    if (!force && !trackChanged && !playStateChanged && !jumped) {
      if (!pipOpen) {
        return;
      }
      if (!wholeSecChanged && (eventName === 'playbackTimeDidChange' || now - lastEmitAtMs < TIME_THROTTLE_MS)) {
        return;
      }
    }

    // Defer DOM <audio> scan until an emission is actually required.
    audio = readAudioTiming();
    if (!mk) {
      currentTimeSec = audio.currentTime;
    }

    const finalEventName = jumped && eventName === 'playbackTimeDidChange' ? 'seekDetected' : eventName;
    const durationSec = mk
      ? typeof mk.currentPlaybackDuration === 'number' && Number.isFinite(mk.currentPlaybackDuration)
        ? (mk.currentPlaybackDuration as number)
        : null
      : audio.duration;

    const payload: Record<string, unknown> = mk
      ? {
          source: 'musickit',
          eventName: finalEventName,
          observedAtMs: now,
          storefront: readStorefront(mk),
          isPlaying,
          currentTimeSec,
          durationSec,
          audioCurrentTimeSec: audio.currentTime,
          audioDurationSec: audio.duration,
          item: rawItem,
          mediaSession: null,
        }
      : {
          source: mediaSession?.title ? 'mediaSession' : 'none',
          eventName: finalEventName,
          observedAtMs: now,
          storefront: readStorefront(null),
          isPlaying,
          currentTimeSec,
          durationSec,
          audioCurrentTimeSec: audio.currentTime,
          audioDurationSec: audio.duration,
          item: null,
          mediaSession,
        };

    lastEmitAtMs = now;
    lastTrackKey = trackSig;
    lastIsPlaying = isPlaying;
    lastTimeSec = currentTimeSec;

    // Only state transitions and explicit snapshot requests need to wake the MV3 service worker.
    const forwardToSw = allowSwForward && (force || trackChanged || playStateChanged);
    window.postMessage(
      { channel: CHANNEL, type: 'PLAYBACK_RAW', payload, forwardToSw },
      window.location.origin
    );
  }

  function attachMusicKit(): boolean {
    const mk = getMusicKitInstance();
    if (!mk) return false;
    if (mk === attachedInstance) return true;

    if (detachMusicKitListeners) {
      detachMusicKitListeners();
      detachMusicKitListeners = null;
    }
    attachedInstance = mk;

    const addListener = mk.addEventListener as
      | ((event: string, fn: (ev?: Record<string, unknown>) => void) => void)
      | undefined;
    const removeListener = mk.removeEventListener as
      | ((event: string, fn: (ev?: Record<string, unknown>) => void) => void)
      | undefined;

    if (typeof addListener === 'function') {
      const onItem = () => emitSnapshot('nowPlayingItemDidChange', true);
      const onItemState = () => emitSnapshot('mediaItemStateDidChange', false);
      const onPlayState = () => emitSnapshot('playbackStateDidChange', true);
      const onTime = (ev?: Record<string, unknown>) => {
        const evTime = typeof ev?.currentPlaybackTime === 'number' ? ev.currentPlaybackTime : undefined;
        emitSnapshot('playbackTimeDidChange', false, evTime);
      };

      addListener.call(mk, 'nowPlayingItemDidChange', onItem);
      addListener.call(mk, 'mediaItemStateDidChange', onItemState);
      addListener.call(mk, 'playbackStateDidChange', onPlayState);
      addListener.call(mk, 'playbackTimeDidChange', onTime);

      detachMusicKitListeners = () => {
        if (typeof removeListener === 'function') {
          removeListener.call(mk, 'nowPlayingItemDidChange', onItem);
          removeListener.call(mk, 'mediaItemStateDidChange', onItemState);
          removeListener.call(mk, 'playbackStateDidChange', onPlayState);
          removeListener.call(mk, 'playbackTimeDidChange', onTime);
        }
      };
    }

    clearBackoffTimer();
    emitSnapshot('musickitAttached', true);
    return true;
  }

  function scheduleAttachBackoff() {
    clearBackoffTimer();
    if (attachedInstance || backoffIndex >= BACKOFF_DELAYS_MS.length) {
      return;
    }
    const delay = BACKOFF_DELAYS_MS[backoffIndex];
    backoffIndex += 1;
    backoffTimer = window.setTimeout(() => {
      backoffTimer = null;
      if (attachMusicKit()) {
        return;
      }
      emitSnapshot('fallbackPoll', false);
      scheduleAttachBackoff();
    }, delay);
  }

  function onWindowMessage(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as { channel?: string; type?: string; open?: boolean } | null;
    if (data?.channel !== CHANNEL) {
      return;
    }
    if (data.type === 'REQUEST_SNAPSHOT') {
      attachMusicKit();
      emitSnapshot('snapshotRequested', true);
    } else if (data.type === 'REQUEST_LOCAL_SNAPSHOT') {
      attachMusicKit();
      emitSnapshot('localSnapshotRequested', true, undefined, false);
    } else if (data.type === 'PIP_VISIBILITY') {
      pipOpen = Boolean(data.open);
      if (pipOpen && !attachedInstance) {
        attachMusicKit();
      }
    }
  }

  function onMusicKitLoaded() {
    attachMusicKit();
  }

  function onDocumentPlay() {
    if (!attachedInstance) {
      attachMusicKit();
    }
  }

  function onVisibilityChange() {
    if (!document.hidden && !attachedInstance) {
      attachMusicKit();
    }
  }

  window.addEventListener('message', onWindowMessage);
  document.addEventListener('musickitloaded', onMusicKitLoaded);
  document.addEventListener('play', onDocumentPlay, true);
  document.addEventListener('visibilitychange', onVisibilityChange);

  win.__amLyricsMainTeardown = () => {
    window.removeEventListener('message', onWindowMessage);
    document.removeEventListener('musickitloaded', onMusicKitLoaded);
    document.removeEventListener('play', onDocumentPlay, true);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    clearBackoffTimer();
    if (detachMusicKitListeners) detachMusicKitListeners();
    attachedInstance = null;
  };

  if (!attachMusicKit()) {
    emitSnapshot('initPendingMusicKit', true);
    scheduleAttachBackoff();
  }
})();
