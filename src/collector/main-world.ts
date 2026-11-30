(() => {
  const CHANNEL = 'AM_LYRICS_COLLECTOR_V1';
  const TIME_THROTTLE_MS = 500;
  const SEEK_DRIFT_THRESHOLD_SEC = 1.5;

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
  let pollTimer: number | null = null;
  let slowPollTimer: number | null = null;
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
    return {
      id: typeof item.id === 'string' ? item.id : null,
      type: typeof item.type === 'string' ? item.type : null,
      title:
        typeof attrs.name === 'string'
          ? attrs.name
          : typeof item.title === 'string'
            ? item.title
            : null,
      artistName:
        typeof attrs.artistName === 'string'
          ? attrs.artistName
          : typeof item.artistName === 'string'
            ? item.artistName
            : null,
      albumName:
        typeof attrs.albumName === 'string'
          ? attrs.albumName
          : typeof item.albumName === 'string'
            ? item.albumName
            : null,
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

  function emitSnapshot(eventName: string, force: boolean, eventTimeSec?: number) {
    const now = Date.now();
    const mk = attachedInstance ?? getMusicKitInstance();
    const audio = readAudioTiming();
    const mediaSession = readMediaSession();

    let payload: Record<string, unknown>;
    let trackSig = '';
    let isPlaying = false;
    let currentTimeSec: number | null = null;

    if (mk) {
      const rawItem = readRawItem(mk.nowPlayingItem as Record<string, unknown> | null | undefined);
      isPlaying = Boolean(mk.isPlaying);
      currentTimeSec =
        typeof eventTimeSec === 'number' && Number.isFinite(eventTimeSec)
          ? eventTimeSec
          : typeof mk.currentPlaybackTime === 'number' && Number.isFinite(mk.currentPlaybackTime)
            ? (mk.currentPlaybackTime as number)
            : null;
      const durationSec =
        typeof mk.currentPlaybackDuration === 'number' && Number.isFinite(mk.currentPlaybackDuration)
          ? (mk.currentPlaybackDuration as number)
          : null;

      trackSig = `${rawItem?.playParams?.catalogId ?? ''}|${rawItem?.id ?? ''}|${rawItem?.title ?? ''}`;
      payload = {
        source: 'musickit',
        eventName,
        observedAtMs: now,
        storefront: readStorefront(mk),
        isPlaying,
        currentTimeSec,
        durationSec,
        audioCurrentTimeSec: audio.currentTime,
        audioDurationSec: audio.duration,
        item: rawItem,
        mediaSession: null,
      };
    } else {
      isPlaying = navigator.mediaSession?.playbackState === 'playing';
      currentTimeSec = audio.currentTime;
      trackSig = `ms|${mediaSession?.title ?? ''}|${mediaSession?.artist ?? ''}`;
      payload = {
        source: mediaSession?.title ? 'mediaSession' : 'none',
        eventName,
        observedAtMs: now,
        storefront: readStorefront(null),
        isPlaying,
        currentTimeSec,
        durationSec: audio.duration,
        audioCurrentTimeSec: audio.currentTime,
        audioDurationSec: audio.duration,
        item: null,
        mediaSession,
      };
    }

    const trackChanged = trackSig !== lastTrackKey;
    const playStateChanged = isPlaying !== lastIsPlaying;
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

    if (!force && !trackChanged && !playStateChanged && !jumped && now - lastEmitAtMs < TIME_THROTTLE_MS) {
      return;
    }

    const finalEventName = jumped && eventName === 'playbackTimeDidChange' ? 'seekDetected' : eventName;
    payload.eventName = finalEventName;

    lastEmitAtMs = now;
    lastTrackKey = trackSig;
    lastIsPlaying = isPlaying;
    lastTimeSec = currentTimeSec;

    window.postMessage({ channel: CHANNEL, type: 'PLAYBACK_RAW', payload }, window.location.origin);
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
      const onItemState = () => emitSnapshot('mediaItemStateDidChange', true);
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

    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (slowPollTimer !== null) {
      window.clearInterval(slowPollTimer);
      slowPollTimer = null;
    }

    emitSnapshot('musickitAttached', true);
    return true;
  }

  function onWindowMessage(event: MessageEvent) {
    if (event.source !== window || event.origin !== window.location.origin) {
      return;
    }
    const data = event.data as { channel?: string; type?: string } | null;
    if (data?.channel === CHANNEL && data.type === 'REQUEST_SNAPSHOT') {
      attachMusicKit();
      emitSnapshot('snapshotRequested', true);
    }
  }

  function onMusicKitLoaded() {
    attachMusicKit();
  }

  window.addEventListener('message', onWindowMessage);
  document.addEventListener('musickitloaded', onMusicKitLoaded);

  // Fast poll for 30s during SPA boot, then downgrade to a light 3s fallback poll until MusicKit attaches.
  let pollCount = 0;
  pollTimer = window.setInterval(() => {
    pollCount += 1;
    if (attachMusicKit()) {
      return;
    }
    if (pollCount % 4 === 0) {
      emitSnapshot('fallbackPoll', false);
    }
    if (pollCount >= 60) {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      slowPollTimer = window.setInterval(() => {
        if (!attachMusicKit()) {
          emitSnapshot('fallbackPoll', false);
        }
      }, 3000);
    }
  }, 500);

  win.__amLyricsMainTeardown = () => {
    window.removeEventListener('message', onWindowMessage);
    document.removeEventListener('musickitloaded', onMusicKitLoaded);
    if (pollTimer !== null) window.clearInterval(pollTimer);
    if (slowPollTimer !== null) window.clearInterval(slowPollTimer);
    if (detachMusicKitListeners) detachMusicKitListeners();
    attachedInstance = null;
  };

  if (!attachMusicKit()) {
    emitSnapshot('initPendingMusicKit', true);
  }
})();
