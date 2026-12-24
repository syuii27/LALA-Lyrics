import type {
  DiagnosticProbeReport,
  NegativeCacheEntry,
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
  ResolvedLyricsResult,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import {
  createEmptyResolvedResult,
  createTrackResolutionCoordinator,
  DEFAULT_DEBOUNCE_MS,
  DEFAULT_MAX_LYRICS_CACHE_ENTRIES,
  getLyricsCacheEntry,
  resolveTrackLyricsDetailed,
  setLyricsCacheEntry,
} from '../core/lyrics-resolver.ts';
import {
  createItunesLookupClient,
  createNeteaseLyricClient,
  createNeteaseSearchClient,
  NETEASE_SEARCH_ENDPOINT,
} from '../core/providers.ts';
import { NATIVE_HOST_NAME } from '../core/native-protocol.ts';
import type {
  NativeOverlayFrameMessage,
  NativeOverlayPosition,
} from '../core/native-protocol.ts';

interface EventLogEntry {
  atIso: string;
  tabId: number;
  eventName: string;
  trackKey: string | null;
  title: string | null;
  catalogId: string | null;
  isPlaying: boolean;
  currentTimeMs: number;
}

const STORAGE_KEY_SNAPSHOTS = 'snapshotsByTab';
const STORAGE_KEY_PIP_TABS = 'pipOpenTabIds';
const STORAGE_KEY_NATIVE_POS = 'nativeOverlayPos';
const STORAGE_KEY_NATIVE_BACKDROP = 'nativeOverlayBackdrop';
const STORAGE_KEY_NEG_CACHE = 'negativeCache';
const STORAGE_KEY_LC_KEYS = 'lcKeys';
const STORAGE_KEY_COOLDOWN = 'rateLimitUntilMs';
const STORAGE_KEY_COOLDOWN_KIND = 'cooldownIsRateLimit';
const LC_KEY_PREFIX = 'lc:';

const MAX_EVENT_LOG = 15;
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;
const NETWORK_ERROR_COOLDOWN_MS = 15 * 1000;
const NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_LYRICS_CACHE = DEFAULT_MAX_LYRICS_CACHE_ENTRIES;
const NATIVE_READY_WAIT_MS = 2500;

const itunesLookup = createItunesLookupClient();
const neteaseSearch = createNeteaseSearchClient();
const neteaseLyric = createNeteaseLyricClient();

let snapshotsByTab: Record<string, PlaybackSnapshot> = {};
const pipOpenTabIds = new Set<number>();
let nativePort: chrome.runtime.Port | null = null;
let nativePortEpoch = 0;
let nativeOwnerTabId: number | null = null;
let nativeUnlocked = false;
let nativeShowTrans = true;
let nativeShowBackdrop = false;
let nativeSessionPos: NativeOverlayPosition | null = null;
let cancelPendingNativeOpen: ((reason: string) => void) | null = null;
let recentEvents: EventLogEntry[] = [];
const negativeCache = new Map<string, NegativeCacheEntry>();
const lyricsCache = new Map<string, ResolvedLyricsResult>();
let rateLimitUntilMs = 0;
let cooldownIsRateLimit = true;

let hydrationPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();
let dirtyPlayback = false;
let dirtyNativePos = false;
let dirtyNativeBackdrop = false;
let dirtyLyricsMeta = false;
const dirtyLyricsPut = new Set<string>();
const dirtyLyricsRemove = new Set<string>();
let broadcastTriggeredInTick = false;

function getActiveDisplayTabIds(): Set<number> {
  const ids = new Set<number>(pipOpenTabIds);
  if (nativeOwnerTabId !== null) {
    ids.add(nativeOwnerTabId);
  }
  return ids;
}

function enqueuePersist(
  opts: { playback?: boolean; lyricsMeta?: boolean; nativePos?: boolean; nativeBackdrop?: boolean } = {}
): Promise<void> {
  if (opts.playback) dirtyPlayback = true;
  if (opts.lyricsMeta) dirtyLyricsMeta = true;
  if (opts.nativePos) dirtyNativePos = true;
  if (opts.nativeBackdrop) dirtyNativeBackdrop = true;

  persistQueue = persistQueue
    .then(async () => {
      const payload: Record<string, unknown> = {};
      const keysToRemove: string[] = [];
      if (dirtyPlayback) {
        dirtyPlayback = false;
        payload[STORAGE_KEY_SNAPSHOTS] = snapshotsByTab;
        payload[STORAGE_KEY_PIP_TABS] = [...pipOpenTabIds];
      }
      if (dirtyNativePos) {
        dirtyNativePos = false;
        if (nativeSessionPos) {
          payload[STORAGE_KEY_NATIVE_POS] = nativeSessionPos;
        } else {
          keysToRemove.push(STORAGE_KEY_NATIVE_POS);
        }
      }
      if (dirtyNativeBackdrop) {
        dirtyNativeBackdrop = false;
        payload[STORAGE_KEY_NATIVE_BACKDROP] = nativeShowBackdrop;
      }
      if (dirtyLyricsMeta) {
        dirtyLyricsMeta = false;
        payload[STORAGE_KEY_NEG_CACHE] = Object.fromEntries(negativeCache.entries());
        payload[STORAGE_KEY_LC_KEYS] = [...lyricsCache.keys()];
        payload[STORAGE_KEY_COOLDOWN] = rateLimitUntilMs;
        payload[STORAGE_KEY_COOLDOWN_KIND] = cooldownIsRateLimit;
      }
      if (dirtyLyricsPut.size > 0) {
        for (const trackKey of dirtyLyricsPut) {
          const entry = lyricsCache.get(trackKey);
          if (entry) {
            payload[LC_KEY_PREFIX + trackKey] = entry;
          }
        }
        dirtyLyricsPut.clear();
      }
      if (dirtyLyricsRemove.size > 0) {
        for (const trackKey of dirtyLyricsRemove) {
          if (!lyricsCache.has(trackKey)) {
            keysToRemove.push(LC_KEY_PREFIX + trackKey);
          }
        }
        dirtyLyricsRemove.clear();
      }
      if (Object.keys(payload).length > 0) {
        // RAM-only browser session storage: zero disk persistence, per-entry keys avoid full-cache rewrites.
        await chrome.storage.session.set(payload);
      }
      if (keysToRemove.length > 0) {
        await chrome.storage.session.remove(keysToRemove);
      }
    })
    .catch(() => {
      // Keep running with in-memory state if session storage write fails.
    });
  return persistQueue;
}

function recordLyricsCacheDelta(prevKeys: Set<string>, touchedTrackKey: string): void {
  if (lyricsCache.has(touchedTrackKey)) {
    dirtyLyricsPut.add(touchedTrackKey);
    dirtyLyricsRemove.delete(touchedTrackKey);
  }
  for (const prevKey of prevKeys) {
    if (!lyricsCache.has(prevKey)) {
      dirtyLyricsRemove.add(prevKey);
      dirtyLyricsPut.delete(prevKey);
    }
  }
}

function recordResolutionCooldown(resolved: ResolvedLyricsResult): void {
  if (resolved.rateLimited) {
    rateLimitUntilMs = Date.now() + RATE_LIMIT_COOLDOWN_MS;
    cooldownIsRateLimit = true;
  } else if (resolved.status === 'error') {
    rateLimitUntilMs = Date.now() + NETWORK_ERROR_COOLDOWN_MS;
    cooldownIsRateLimit = false;
  }
}

function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function resolveAndPersistTrack(track: NormalizedTrack, bypassCache = false) {
  const prevKeys = new Set(lyricsCache.keys());
  const detailed = await resolveTrackLyricsDetailed(track, {
    itunesLookup,
    neteaseSearch,
    neteaseLyric,
    lyricsCache,
    maxLyricsCacheEntries: MAX_LYRICS_CACHE,
    negativeCache,
    negativeCacheTtlMs: NEGATIVE_CACHE_TTL_MS,
    bypassCache,
  });
  recordLyricsCacheDelta(prevKeys, track.trackKey);
  recordResolutionCooldown(detailed.resolved);
  await enqueuePersist({ lyricsMeta: true });
  return detailed;
}

const coordinator = createTrackResolutionCoordinator({
  debounceMs: DEFAULT_DEBOUNCE_MS,
  getCachedResult(trackKey) {
    // Refresh in-memory LRU order on read without rewriting session storage.
    return getLyricsCacheEntry(lyricsCache, trackKey);
  },
  isInNegativeCache(trackKey) {
    const entry = negativeCache.get(trackKey);
    if (!entry) return false;
    if (Date.now() - entry.cachedAtMs >= NEGATIVE_CACHE_TTL_MS) {
      negativeCache.delete(trackKey);
      return false;
    }
    return true;
  },
  getCooldownState: () => ({
    untilMs: rateLimitUntilMs,
    isRateLimit: cooldownIsRateLimit,
  }),
  async resolveTrack(track) {
    const { resolved } = await resolveAndPersistTrack(track, false);
    return resolved;
  },
  onStateChange() {
    broadcastTriggeredInTick = true;
    void broadcastLyricsState();
  },
});

function pruneStaleTabSnapshots(liveTabIds: Set<number>): boolean {
  let pruned = false;
  for (const key of Object.keys(snapshotsByTab)) {
    const id = Number(key);
    if (!Number.isSafeInteger(id) || !liveTabIds.has(id)) {
      delete snapshotsByTab[key];
      pruned = true;
    }
  }
  for (const id of [...pipOpenTabIds]) {
    if (!liveTabIds.has(id)) {
      pipOpenTabIds.delete(id);
      pruned = true;
    }
  }
  if (nativeOwnerTabId !== null && !liveTabIds.has(nativeOwnerTabId)) {
    closeNativeOverlay(false);
    pruned = true;
  }
  return pruned;
}

function resolveLyricsForTrackKey(trackKey: string | null): ResolvedLyricsResult | null {
  if (!trackKey) return null;
  const current = coordinator.getCurrentResolved();
  if (current && current.trackKey === trackKey) {
    return current;
  }
  const cached = lyricsCache.get(trackKey);
  if (cached) {
    return { ...cached, fromSessionCache: true };
  }
  const neg = negativeCache.get(trackKey);
  if (neg && Date.now() - neg.cachedAtMs < NEGATIVE_CACHE_TTL_MS) {
    return createEmptyResolvedResult(trackKey, 'unmatched', {
      resolvedAtMs: neg.cachedAtMs,
      fromSessionCache: true,
    });
  }
  return null;
}

function buildTabLyricsPayload(tabId: number) {
  const tabSnap = snapshotsByTab[String(tabId)] ?? null;
  const tabKey = tabSnap?.track?.trackKey ?? null;
  return {
    snapshot: tabSnap,
    resolvedLyrics: resolveLyricsForTrackKey(tabKey),
    resolving: Boolean(tabKey && coordinator.isPendingOrInFlight(tabKey)),
  };
}

async function queryAppleMusicTabIds(): Promise<number[]> {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' });
    return tabs
      .map((tab) => tab.id)
      .filter((id): id is number => typeof id === 'number');
  } catch {
    return [];
  }
}

async function broadcastLyricsState(): Promise<void> {
  const activeDisplayTabs = getActiveDisplayTabIds();
  if (activeDisplayTabs.size === 0) {
    return;
  }
  try {
    const tabIds = await queryAppleMusicTabIds();
    if (pruneStaleTabSnapshots(new Set(tabIds))) {
      void enqueuePersist({ playback: true });
    }
    const targetTabs = tabIds.filter((id) => activeDisplayTabs.has(id));
    await Promise.all(
      targetTabs.map((tabId) =>
        chrome.tabs
          .sendMessage(tabId, {
            type: 'LYRICS_STATE_PUSH',
            payload: buildTabLyricsPayload(tabId),
          })
          .catch(() => {})
      )
    );
  } catch {
    // Ignore broadcast failures when no Apple Music tab is open.
  }
}

function notifyNativeOwnerStatus(tabId: number | null, error?: string): void {
  if (tabId === null) return;
  chrome.tabs
    .sendMessage(tabId, {
      type: 'NATIVE_STATUS_PUSH',
      payload: {
        open: nativePort !== null && nativeOwnerTabId === tabId,
        unlocked: nativeUnlocked,
        showTrans: nativeShowTrans,
        showBackdrop: nativeShowBackdrop,
        error: error ?? null,
      },
    })
    .catch(() => {});
}

function closeAllOpenPipTabs(): void {
  if (pipOpenTabIds.size === 0) return;
  const targets = [...pipOpenTabIds];
  pipOpenTabIds.clear();
  for (const tabId of targets) {
    chrome.tabs.sendMessage(tabId, { type: 'FORCE_CLOSE_PIP' }).catch(() => {});
  }
  void enqueuePersist({ playback: true });
}

function closeNativeOverlay(notifyOwner: boolean, error?: string): void {
  const prevPort = nativePort;
  const prevOwner = nativeOwnerTabId;
  const pendingCancel = cancelPendingNativeOpen;
  cancelPendingNativeOpen = null;
  nativePortEpoch += 1;
  nativePort = null;
  nativeOwnerTabId = null;
  nativeUnlocked = false;

  if (pendingCancel) {
    pendingCancel(error ?? 'Native overlay closed');
  }

  if (prevPort) {
    try {
      prevPort.postMessage({ type: 'close' });
    } catch {
      // Ignore closed pipe errors.
    }
    try {
      prevPort.disconnect();
    } catch {
      // Ignore disconnect errors.
    }
  }

  if (getActiveDisplayTabIds().size === 0) {
    coordinator.onActiveTrack(null);
  }

  if (notifyOwner && prevOwner !== null) {
    notifyNativeOwnerStatus(prevOwner, error);
  }
}

async function isTabStillOnAppleMusic(tabId: number): Promise<boolean> {
  try {
    const tab = await chrome.tabs.get(tabId);
    return typeof tab.url === 'string' && tab.url.startsWith('https://music.apple.com/');
  } catch {
    return false;
  }
}

async function openNativeOverlay(
  tabId: number
): Promise<{
  ok: boolean;
  notInstalled?: boolean;
  error?: string;
  unlocked?: boolean;
  showTrans?: boolean;
  showBackdrop?: boolean;
  pos?: NativeOverlayPosition | null;
}> {
  await ensureHydrated();
  if (!(await isTabStillOnAppleMusic(tabId))) {
    return { ok: false, error: 'Tab is no longer on Apple Music' };
  }
  if (nativePort) {
    closeNativeOverlay(nativeOwnerTabId !== tabId);
  }

  nativePortEpoch += 1;
  const epoch = nativePortEpoch;
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return { ok: false, notInstalled: true, error: msg };
  }

  nativePort = port;
  nativeOwnerTabId = tabId;
  nativeUnlocked = false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: {
      ok: boolean;
      notInstalled?: boolean;
      error?: string;
      unlocked?: boolean;
      showTrans?: boolean;
      showBackdrop?: boolean;
      pos?: NativeOverlayPosition | null;
    }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (cancelPendingNativeOpen === cancelSelf) {
        cancelPendingNativeOpen = null;
      }
      resolve(res);
    };

    const cancelSelf = (reason: string) => {
      finish({ ok: false, error: reason });
    };
    cancelPendingNativeOpen = cancelSelf;

    const timer = setTimeout(() => {
      if (epoch !== nativePortEpoch || nativePort !== port) {
        finish({ ok: false, error: 'Native overlay replaced' });
        return;
      }
      finish({ ok: false, notInstalled: false, error: 'Native overlay startup timed out' });
      closeNativeOverlay(false);
    }, NATIVE_READY_WAIT_MS);

    port.onMessage.addListener((rawMsg: unknown) => {
      if (epoch !== nativePortEpoch || nativePort !== port) return;
      const msg = rawMsg as Record<string, unknown> | null;
      if (!msg || typeof msg.type !== 'string') return;

      if (msg.type === 'ready') {
        void (async () => {
          if (epoch !== nativePortEpoch || nativePort !== port) return;
          if (!(await isTabStillOnAppleMusic(tabId))) {
            finish({ ok: false, error: 'Tab navigated away during startup' });
            closeNativeOverlay(false);
            return;
          }
          if (epoch !== nativePortEpoch || nativePort !== port) return;
          // Enforce runtime mutual exclusion with Document PiP across all tabs (D-008).
          closeAllOpenPipTabs();
          const tabSnap = snapshotsByTab[String(tabId)] ?? null;
          coordinator.onActiveTrack(tabSnap?.track ?? null);
          finish({
            ok: true,
            unlocked: nativeUnlocked,
            showTrans: nativeShowTrans,
            showBackdrop: nativeShowBackdrop,
            pos: nativeSessionPos,
          });
        })();
      } else if (
        msg.type === 'moved' &&
        typeof msg.x === 'number' &&
        Number.isFinite(msg.x) &&
        typeof msg.y === 'number' &&
        Number.isFinite(msg.y)
      ) {
        nativeSessionPos = { x: Math.round(msg.x), y: Math.round(msg.y) };
        void enqueuePersist({ nativePos: true });
      } else if (msg.type === 'resetPos') {
        nativeSessionPos = null;
        void enqueuePersist({ nativePos: true });
      } else if (msg.type === 'unlocked' && typeof msg.unlocked === 'boolean') {
        nativeUnlocked = msg.unlocked;
        notifyNativeOwnerStatus(nativeOwnerTabId);
      } else if (msg.type === 'closed') {
        closeNativeOverlay(true);
      }
    });

    port.onDisconnect.addListener(() => {
      const errMsg = chrome.runtime.lastError?.message ?? 'Native messaging host disconnected';
      if (epoch !== nativePortEpoch) {
        finish({ ok: false, error: errMsg });
        return;
      }
      const failedBeforeReady = !settled;
      nativePort = null;
      const owner = nativeOwnerTabId;
      nativeOwnerTabId = null;
      nativeUnlocked = false;
      if (getActiveDisplayTabIds().size === 0) {
        coordinator.onActiveTrack(null);
      }
      if (failedBeforeReady) {
        finish({
          ok: false,
          notInstalled: /not found|forbidden|specified native|cannot find|access.*denied/i.test(errMsg),
          error: errMsg,
        });
      } else if (owner !== null) {
        notifyNativeOwnerStatus(owner, errMsg);
      }
    });
  });
}

function ensureHydrated(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        // Single session storage read loads metadata + all cached lyrics entries in one round-trip.
        const data = await chrome.storage.session.get(null);
        if (data[STORAGE_KEY_SNAPSHOTS] && typeof data[STORAGE_KEY_SNAPSHOTS] === 'object') {
          snapshotsByTab = data[STORAGE_KEY_SNAPSHOTS] as Record<string, PlaybackSnapshot>;
        }
        if (Array.isArray(data[STORAGE_KEY_PIP_TABS])) {
          for (const id of data[STORAGE_KEY_PIP_TABS]) {
            if (typeof id === 'number' && Number.isSafeInteger(id)) {
              pipOpenTabIds.add(id);
            }
          }
        }
        const savedPos = data[STORAGE_KEY_NATIVE_POS] as { x?: unknown; y?: unknown } | undefined;
        if (
          savedPos &&
          typeof savedPos.x === 'number' &&
          Number.isFinite(savedPos.x) &&
          typeof savedPos.y === 'number' &&
          Number.isFinite(savedPos.y)
        ) {
          nativeSessionPos = { x: Math.round(savedPos.x), y: Math.round(savedPos.y) };
        }
        if (typeof data[STORAGE_KEY_NATIVE_BACKDROP] === 'boolean') {
          nativeShowBackdrop = data[STORAGE_KEY_NATIVE_BACKDROP] as boolean;
        }
        if (data[STORAGE_KEY_NEG_CACHE] && typeof data[STORAGE_KEY_NEG_CACHE] === 'object') {
          for (const [k, v] of Object.entries(
            data[STORAGE_KEY_NEG_CACHE] as Record<string, NegativeCacheEntry>
          )) {
            if (v && typeof v.cachedAtMs === 'number') {
              negativeCache.set(k, v);
            }
          }
        }
        if (Array.isArray(data[STORAGE_KEY_LC_KEYS])) {
          for (const trackKey of data[STORAGE_KEY_LC_KEYS]) {
            if (typeof trackKey !== 'string' || !trackKey) continue;
            const item = data[LC_KEY_PREFIX + trackKey] as ResolvedLyricsResult | undefined;
            if (
              item &&
              typeof item === 'object' &&
              item.trackKey === trackKey &&
              Array.isArray(item.lines)
            ) {
              setLyricsCacheEntry(lyricsCache, item, MAX_LYRICS_CACHE);
            }
          }
        }
        if (typeof data[STORAGE_KEY_COOLDOWN] === 'number') {
          rateLimitUntilMs = data[STORAGE_KEY_COOLDOWN] as number;
        }
        if (typeof data[STORAGE_KEY_COOLDOWN_KIND] === 'boolean') {
          cooldownIsRateLimit = data[STORAGE_KEY_COOLDOWN_KIND] as boolean;
        }
      } catch {
        // Keep in-memory defaults if session storage is unavailable.
      }
    })();
  }
  return hydrationPromise;
}

function selectActiveSnapshot(filterTabIds?: Set<number>): PlaybackSnapshot | null {
  const entries = Object.entries(snapshotsByTab);
  const filtered =
    filterTabIds && filterTabIds.size > 0
      ? entries.filter(([k]) => filterTabIds.has(Number(k))).map(([, v]) => v)
      : entries.map(([, v]) => v);
  if (filtered.length === 0) return null;

  const sorted = [...filtered].sort((a, b) => {
    const aPlaying = a.isPlaying && a.track ? 2 : a.track ? 1 : 0;
    const bPlaying = b.isPlaying && b.track ? 2 : b.track ? 1 : 0;
    if (bPlaying !== aPlaying) return bPlaying - aPlaying;
    return b.observedAtMs - a.observedAtMs;
  });
  return sorted[0] ?? null;
}

function selectPreferredActiveSnapshot(): PlaybackSnapshot | null {
  const displayTabs = getActiveDisplayTabIds();
  return (displayTabs.size > 0 ? selectActiveSnapshot(displayTabs) : null) ?? selectActiveSnapshot();
}

async function dropTabSnapshot(tabId: number): Promise<void> {
  const key = String(tabId);
  const hadSnap = key in snapshotsByTab;
  const hadPip = pipOpenTabIds.delete(tabId);
  const hadNative = nativeOwnerTabId === tabId;
  if (hadNative) {
    closeNativeOverlay(false);
  }
  if (!hadSnap && !hadPip && !hadNative) {
    return;
  }
  if (hadSnap) {
    delete snapshotsByTab[key];
  }
  const activeDisplayTabs = getActiveDisplayTabIds();
  if (activeDisplayTabs.size > 0) {
    const active = selectActiveSnapshot(activeDisplayTabs);
    coordinator.onActiveTrack(active?.track ?? null);
    void broadcastLyricsState();
  } else {
    coordinator.onActiveTrack(null);
  }
  await enqueuePersist({ playback: true });
}

async function savePlaybackSnapshot(tabId: number, snapshot: PlaybackSnapshot): Promise<void> {
  await ensureHydrated();
  const key = String(tabId);
  const prev = snapshotsByTab[key] ?? null;
  snapshotsByTab[key] = snapshot;

  const trackChanged = snapshot.track?.trackKey !== (prev?.track?.trackKey ?? null);
  const playStateChanged = snapshot.isPlaying !== (prev?.isPlaying ?? null);
  const sourceChanged = snapshot.source !== (prev?.source ?? null);
  const isNotableEvent =
    snapshot.eventName !== 'playbackTimeDidChange' || trackChanged || playStateChanged;

  if (isNotableEvent) {
    recentEvents = [
      {
        atIso: new Date(snapshot.observedAtMs).toISOString(),
        tabId,
        eventName: snapshot.eventName,
        trackKey: snapshot.track?.trackKey ?? null,
        title: snapshot.track?.title ?? null,
        catalogId: snapshot.track?.catalogId ?? null,
        isPlaying: snapshot.isPlaying,
        currentTimeMs: snapshot.currentTimeMs,
      },
      ...recentEvents,
    ].slice(0, MAX_EVENT_LOG);
  }

  // On-demand matching: only trigger network matching & broadcasts while PiP or native overlay is open.
  const activeDisplayTabs = getActiveDisplayTabIds();
  if (activeDisplayTabs.size > 0) {
    const prevActiveTrackKey = coordinator.getActiveTrackKey();
    const active = selectActiveSnapshot(activeDisplayTabs);
    broadcastTriggeredInTick = false;
    coordinator.onActiveTrack(active?.track ?? null);
    if (!broadcastTriggeredInTick && (active?.track?.trackKey ?? null) !== prevActiveTrackKey) {
      void broadcastLyricsState();
    }
  }

  if (prev === null || trackChanged || playStateChanged || sourceChanged || snapshot.eventName === 'snapshotRequested') {
    await enqueuePersist({ playback: true });
  }
}

async function ensureTabConnected(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'REQUEST_SNAPSHOT' });
    return true;
  } catch {
    // Re-inject ISOLATED bridge & display loader together before MAIN world collector.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/bridge.js', 'display/loader.js'],
        world: 'ISOLATED',
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/main-world.js'],
        world: 'MAIN',
      });
      await chrome.tabs.sendMessage(tabId, { type: 'REQUEST_SNAPSHOT' });
      return true;
    } catch {
      return false;
    }
  }
}

async function requestFreshSnapshotFromAppleMusicTabs(): Promise<number> {
  const tabIds = await queryAppleMusicTabIds();
  await Promise.all(tabIds.map((id) => ensureTabConnected(id)));
  return tabIds.length;
}

chrome.runtime.onInstalled.addListener(() => {
  requestFreshSnapshotFromAppleMusicTabs().catch(() => {});
});

chrome.tabs.onRemoved.addListener((tabId) => {
  (async () => {
    // Fast-path when SW woke cold for an unrelated closed tab: avoid deserializing lyricsCache.
    if (!hydrationPromise && nativeOwnerTabId !== tabId) {
      const quick = await chrome.storage.session
        .get([STORAGE_KEY_SNAPSHOTS, STORAGE_KEY_PIP_TABS])
        .catch(() => null);
      if (quick) {
        const snaps = quick[STORAGE_KEY_SNAPSHOTS] as Record<string, unknown> | undefined;
        const pips = Array.isArray(quick[STORAGE_KEY_PIP_TABS])
          ? (quick[STORAGE_KEY_PIP_TABS] as number[])
          : [];
        if (!(snaps && String(tabId) in snaps) && !pips.includes(tabId)) {
          return;
        }
      }
    }
    await ensureHydrated();
    await dropTabSnapshot(tabId);
  })().catch(() => {});
});

async function runDiagnosticProbe(bypassCache: boolean): Promise<DiagnosticProbeReport> {
  await ensureHydrated();
  const activeSnapshot = selectPreferredActiveSnapshot();
  const track = activeSnapshot?.track ?? null;

  if (!track) {
    throw new Error('NO_ACTIVE_TRACK');
  }

  const now = Date.now();
  if (now < rateLimitUntilMs) {
    const waitSec = Math.max(1, Math.ceil((rateLimitUntilMs - now) / 1000));
    throw new Error(
      cooldownIsRateLimit
        ? `COOLDOWN_RATE_LIMIT:${waitSec}`
        : `COOLDOWN_NETWORK:${waitSec}`
    );
  }

  const { resolved, matchResult } = await resolveAndPersistTrack(track, bypassCache);
  const current = coordinator.getCurrentResolved();
  const keepExistingReady =
    resolved.status === 'error' &&
    current !== null &&
    current.trackKey === track.trackKey &&
    current.status === 'ready';
  if (!keepExistingReady) {
    coordinator.setExternalResolved(resolved);
  }

  const jp = matchResult?.enrichedVariants[0] ?? null;
  const queriesRun = matchResult?.queriesRun ?? [];
  const lastFailedQuery = [...queriesRun].reverse().find((q) => !q.ok) ?? null;
  const lastQuery = queriesRun[queriesRun.length - 1] ?? null;
  const summaryQuery = lastFailedQuery ?? lastQuery;
  const selectedSong = resolved.matchedSong;
  const chosenTrace =
    (selectedSong
      ? resolved.alternatesTried.find((t) => t.songId === selectedSong.id)
      : null) ??
    resolved.alternatesTried[resolved.alternatesTried.length - 1] ??
    null;

  return {
    probedAtIso: new Date().toISOString(),
    queryUsed: queriesRun.map((q) => q.keyword).join(' -> '),
    catalogIdUsed: track.catalogId,
    itunesJp: {
      attempted: matchResult?.itunesStatus.attempted ?? false,
      ok: matchResult?.itunesStatus.ok ?? false,
      httpStatus: matchResult?.itunesStatus.httpStatus ?? null,
      trackName: jp?.title ?? null,
      artistName: jp?.artist ?? null,
      durationMs: jp?.durationMs ?? null,
      error:
        matchResult?.itunesStatus.error ??
        (matchResult?.itunesStatus.attempted && !jp
          ? 'No JP catalog entry returned for this catalogId'
          : null),
    },
    neteaseSearch: {
      endpoint: NETEASE_SEARCH_ENDPOINT,
      ok: matchResult?.status === 'matched' || Boolean(summaryQuery?.ok),
      httpStatus: summaryQuery?.httpStatus ?? null,
      code: summaryQuery?.code ?? null,
      message: matchResult?.error ?? null,
      songCount: matchResult?.topCandidates.length ?? 0,
      top1: selectedSong
        ? {
            id: selectedSong.id,
            name: selectedSong.name,
            artists: selectedSong.artists,
            durationMs: selectedSong.durationMs,
          }
        : null,
      error: matchResult?.error ?? null,
    },
    neteaseLyric: {
      attempted: chosenTrace !== null,
      songId: chosenTrace?.songId ?? null,
      ok: chosenTrace?.ok ?? false,
      httpStatus: chosenTrace?.httpStatus ?? null,
      code: chosenTrace?.code ?? null,
      lrcSyncedLines: resolved.lines.length,
      tlyricSyncedLines: resolved.lines.filter((line) => line.translation !== null).length,
      isInstrumental: resolved.status === 'instrumental',
      error: chosenTrace?.error ?? resolved.error,
    },
    matchResult,
    resolvedLyrics: resolved,
  };
}

function isAppleMusicSender(sender: chrome.runtime.MessageSender): boolean {
  // Check sender.url (the content script's own document URL) first: on cross-origin navigation away from
  // Apple Music without the "tabs" permission, sender.tab.url becomes undefined while sender.url stays valid.
  const docUrl = sender.url ?? sender.tab?.url;
  return (
    sender.id === chrome.runtime.id &&
    typeof sender.tab?.id === 'number' &&
    typeof docUrl === 'string' &&
    docUrl.startsWith('https://music.apple.com/')
  );
}

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !sender.tab;
}

function replyAsync(
  sendResponse: (res?: unknown) => void,
  work: () => Promise<unknown>,
  onError: (err: unknown) => unknown = () => ({ ok: false })
): true {
  work().then(sendResponse, (err) => sendResponse(onError(err)));
  return true;
}

chrome.runtime.onMessage.addListener((message: { type?: string; payload?: unknown }, sender, sendResponse) => {
  const type = message?.type;
  switch (type) {
    case 'PLAYBACK_RAW': {
      if (!message.payload) return false;
      if (!isAppleMusicSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      const normalized = normalizePlaybackPayload(message.payload as RawPlaybackPayload);
      return replyAsync(sendResponse, async () => {
        await savePlaybackSnapshot(sender.tab!.id as number, normalized);
        return { ok: true };
      });
    }

    case 'TAB_UNLOADING': {
      if (!isAppleMusicSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      const senderTabId = sender.tab!.id as number;
      return replyAsync(sendResponse, async () => {
        await ensureHydrated();
        await dropTabSnapshot(senderTabId);
        return { ok: true };
      });
    }

    case 'PIP_VISIBILITY': {
      if (!isAppleMusicSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      const senderTabId = sender.tab!.id as number;
      const isOpen = Boolean((message.payload as { open?: boolean } | undefined)?.open);
      return replyAsync(sendResponse, async () => {
        await ensureHydrated();
        if (isOpen) {
          if (nativePort) {
            closeNativeOverlay(true);
          }
          pipOpenTabIds.add(senderTabId);
          const tabSnap = snapshotsByTab[String(senderTabId)] ?? null;
          coordinator.onActiveTrack(tabSnap?.track ?? null);
        } else {
          pipOpenTabIds.delete(senderTabId);
          if (getActiveDisplayTabIds().size === 0) {
            coordinator.onActiveTrack(null);
          }
        }
        await enqueuePersist({ playback: true });
        return { ok: true };
      });
    }

    case 'GET_PAGE_LYRICS_STATE': {
      if (!isAppleMusicSender(sender)) {
        sendResponse({ error: 'Unauthorized sender' });
        return false;
      }
      const senderTabId = sender.tab!.id as number;
      const pipIsOpen = Boolean((message.payload as { pipOpen?: boolean } | undefined)?.pipOpen);
      return replyAsync(
        sendResponse,
        async () => {
          await ensureHydrated();
          const liveIds = new Set(await queryAppleMusicTabIds());
          liveIds.add(senderTabId);
          let playbackDirty = pruneStaleTabSnapshots(liveIds);
          if (pipIsOpen && !pipOpenTabIds.has(senderTabId)) {
            if (nativePort) {
              closeNativeOverlay(true);
            }
            pipOpenTabIds.add(senderTabId);
            playbackDirty = true;
          }
          if (playbackDirty) {
            void enqueuePersist({ playback: true });
          }
          if (pipOpenTabIds.has(senderTabId) || nativeOwnerTabId === senderTabId) {
            const tabSnap = snapshotsByTab[String(senderTabId)] ?? null;
            if (tabSnap?.track) {
              coordinator.onActiveTrack(tabSnap.track);
            }
          }
          return buildTabLyricsPayload(senderTabId);
        },
        (err) => ({ error: toErrorMessage(err) })
      );
    }

    case 'NATIVE_OPEN': {
      if (!isAppleMusicSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      return replyAsync(
        sendResponse,
        () => openNativeOverlay(sender.tab!.id as number),
        (err) => ({ ok: false, error: toErrorMessage(err) })
      );
    }

    case 'NATIVE_FRAME': {
      if (!message.payload) return false;
      if (!isAppleMusicSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      const senderTabId = sender.tab!.id as number;
      if (nativePort && nativeOwnerTabId === senderTabId) {
        try {
          // Override showTrans/showBackdrop with SW's authoritative state to prevent stale-frame races with NATIVE_CONTROL.
          nativePort.postMessage({
            ...(message.payload as NativeOverlayFrameMessage),
            showTrans: nativeShowTrans,
            showBackdrop: nativeShowBackdrop,
          });
          sendResponse({ ok: true });
        } catch (err) {
          closeNativeOverlay(true, toErrorMessage(err));
          sendResponse({ ok: false, error: 'Native pipe write failed' });
        }
      } else {
        sendResponse({ ok: false, error: 'Native overlay not open' });
      }
      return false;
    }

    case 'NATIVE_CONTROL': {
      const allowed =
        isExtensionPageSender(sender) ||
        (isAppleMusicSender(sender) && sender.tab!.id === nativeOwnerTabId);
      if (!allowed) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      if (!nativePort) {
        sendResponse({ ok: false, error: 'Native overlay not open' });
        return false;
      }
      const ctrl = (message.payload ?? {}) as {
        unlocked?: boolean;
        showTrans?: boolean;
        showBackdrop?: boolean;
      };
      if (typeof ctrl.unlocked === 'boolean') nativeUnlocked = ctrl.unlocked;
      if (typeof ctrl.showTrans === 'boolean') nativeShowTrans = ctrl.showTrans;
      if (typeof ctrl.showBackdrop === 'boolean') {
        nativeShowBackdrop = ctrl.showBackdrop;
        void enqueuePersist({ nativeBackdrop: true });
      }
      try {
        nativePort.postMessage({
          type: 'control',
          unlocked: nativeUnlocked,
          showTrans: nativeShowTrans,
          showBackdrop: nativeShowBackdrop,
        });
        notifyNativeOwnerStatus(nativeOwnerTabId);
        sendResponse({
          ok: true,
          open: true,
          unlocked: nativeUnlocked,
          showTrans: nativeShowTrans,
          showBackdrop: nativeShowBackdrop,
        });
      } catch (err) {
        closeNativeOverlay(true, toErrorMessage(err));
        sendResponse({ ok: false, error: 'Native control write failed' });
      }
      return false;
    }

    case 'NATIVE_CLOSE': {
      const allowed =
        isExtensionPageSender(sender) ||
        (isAppleMusicSender(sender) && sender.tab!.id === nativeOwnerTabId);
      if (!allowed) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      closeNativeOverlay(isExtensionPageSender(sender));
      sendResponse({ ok: true });
      return false;
    }

    case 'GET_STATE': {
      if (!isExtensionPageSender(sender)) {
        sendResponse({ error: 'Unauthorized sender' });
        return false;
      }
      return replyAsync(
        sendResponse,
        async () => {
          await ensureHydrated();
          const liveTabIds = await queryAppleMusicTabIds();
          if (pruneStaleTabSnapshots(new Set(liveTabIds))) {
            void enqueuePersist({ playback: true });
          }
          let active = selectPreferredActiveSnapshot();
          let appleMusicTabs = liveTabIds.length;
          if (message.payload === 'refresh' || active === null) {
            appleMusicTabs = await requestFreshSnapshotFromAppleMusicTabs();
            if (appleMusicTabs > 0) {
              await new Promise((resolve) => setTimeout(resolve, 120));
              active = selectPreferredActiveSnapshot();
            }
          }

          if (active?.track) {
            coordinator.onActiveTrack(active.track);
          }

          const activeResolved = resolveLyricsForTrackKey(active?.track?.trackKey ?? null);

          return {
            snapshot: active,
            resolvedLyrics: activeResolved,
            resolving: Boolean(active?.track && coordinator.isPendingOrInFlight(active.track.trackKey)),
            sessionCache: {
              lyricsCount: lyricsCache.size,
              negativeCount: negativeCache.size,
              rateLimitRemainingMs: Math.max(0, rateLimitUntilMs - Date.now()),
            },
            recentEvents,
            appleMusicTabs,
            nativeOverlay: {
              open: nativePort !== null,
              unlocked: nativeUnlocked,
              showTrans: nativeShowTrans,
            },
          };
        },
        (err) => ({ error: toErrorMessage(err) })
      );
    }

    case 'RUN_CONNECTIVITY_PROBE': {
      if (!isExtensionPageSender(sender)) {
        sendResponse({ ok: false, error: 'Unauthorized sender' });
        return false;
      }
      return replyAsync(
        sendResponse,
        async () => ({ ok: true, report: await runDiagnosticProbe(true) }),
        (err) => ({ ok: false, error: toErrorMessage(err) })
      );
    }

    default:
      return false;
  }
});
