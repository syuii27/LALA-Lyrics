import type {
  DiagnosticProbeReport,
  NegativeCacheEntry,
  PlaybackSnapshot,
  RawPlaybackPayload,
  ResolvedLyricsResult,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import {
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

const itunesLookup = createItunesLookupClient();
const neteaseSearch = createNeteaseSearchClient();
const neteaseLyric = createNeteaseLyricClient();

let snapshotsByTab: Record<string, PlaybackSnapshot> = {};
const pipOpenTabIds = new Set<number>();
let recentEvents: EventLogEntry[] = [];
const negativeCache = new Map<string, NegativeCacheEntry>();
const lyricsCache = new Map<string, ResolvedLyricsResult>();
let rateLimitUntilMs = 0;
let cooldownIsRateLimit = true;

let hydrationPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();
let dirtyPlayback = false;
let dirtyLyricsMeta = false;
const dirtyLyricsPut = new Set<string>();
const dirtyLyricsRemove = new Set<string>();
let broadcastTriggeredInTick = false;

function enqueuePersist(opts: { playback?: boolean; lyricsMeta?: boolean } = {}): Promise<void> {
  if (opts.playback) dirtyPlayback = true;
  if (opts.lyricsMeta) dirtyLyricsMeta = true;

  persistQueue = persistQueue
    .then(async () => {
      const payload: Record<string, unknown> = {};
      if (dirtyPlayback) {
        dirtyPlayback = false;
        payload[STORAGE_KEY_SNAPSHOTS] = snapshotsByTab;
        payload[STORAGE_KEY_PIP_TABS] = [...pipOpenTabIds];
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
      const keysToRemove: string[] = [];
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
    const prevKeys = new Set(lyricsCache.keys());
    const { resolved } = await resolveTrackLyricsDetailed(track, {
      itunesLookup,
      neteaseSearch,
      neteaseLyric,
      lyricsCache,
      maxLyricsCacheEntries: MAX_LYRICS_CACHE,
      negativeCache,
      negativeCacheTtlMs: NEGATIVE_CACHE_TTL_MS,
    });
    recordLyricsCacheDelta(prevKeys, track.trackKey);
    recordResolutionCooldown(resolved);
    await enqueuePersist({ lyricsMeta: true });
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
    return {
      trackKey,
      status: 'unmatched',
      confidence: 'unmatched',
      versionWarning: null,
      matchedSong: null,
      lines: [],
      offsetMs: 0,
      hasTranslation: false,
      qualityTier: null,
      alternatesTried: [],
      queriesRunCount: 0,
      resolvedAtMs: neg.cachedAtMs,
      fromSessionCache: true,
      rateLimited: false,
      error: null,
    };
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
  if (pipOpenTabIds.size === 0) {
    return;
  }
  try {
    const tabIds = await queryAppleMusicTabIds();
    if (pruneStaleTabSnapshots(new Set(tabIds))) {
      void enqueuePersist({ playback: true });
    }
    const targetTabs = tabIds.filter((id) => pipOpenTabIds.has(id));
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

function ensureHydrated(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const data = await chrome.storage.session.get([
          STORAGE_KEY_SNAPSHOTS,
          STORAGE_KEY_PIP_TABS,
          STORAGE_KEY_NEG_CACHE,
          STORAGE_KEY_LC_KEYS,
          STORAGE_KEY_COOLDOWN,
          STORAGE_KEY_COOLDOWN_KIND,
        ]);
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
          const trackKeys = (data[STORAGE_KEY_LC_KEYS] as unknown[]).filter(
            (k): k is string => typeof k === 'string' && k.length > 0
          );
          if (trackKeys.length > 0) {
            const storageKeys = trackKeys.map((k) => LC_KEY_PREFIX + k);
            const entries = await chrome.storage.session.get(storageKeys);
            for (const trackKey of trackKeys) {
              const item = entries[LC_KEY_PREFIX + trackKey] as ResolvedLyricsResult | undefined;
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

async function dropTabSnapshot(tabId: number): Promise<void> {
  const key = String(tabId);
  const hadSnap = key in snapshotsByTab;
  const hadPip = pipOpenTabIds.delete(tabId);
  if (!hadSnap && !hadPip) {
    return;
  }
  if (hadSnap) {
    delete snapshotsByTab[key];
  }
  if (pipOpenTabIds.size > 0) {
    const active = selectActiveSnapshot(pipOpenTabIds) ?? selectActiveSnapshot();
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

  // On-demand matching (1B): only trigger network matching & broadcasts when at least one PiP window is open.
  if (pipOpenTabIds.size > 0) {
    const prevActiveTrackKey = coordinator.getActiveTrackKey();
    const active = selectActiveSnapshot(pipOpenTabIds) ?? selectActiveSnapshot();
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
    if (!hydrationPromise) {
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
  const activeSnapshot = selectActiveSnapshot();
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

  const prevKeys = new Set(lyricsCache.keys());
  const { resolved, matchResult } = await resolveTrackLyricsDetailed(track, {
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
  recordResolutionCooldown(resolved);
  const current = coordinator.getCurrentResolved();
  const keepExistingReady =
    resolved.status === 'error' &&
    current !== null &&
    current.trackKey === track.trackKey &&
    current.status === 'ready';
  if (!keepExistingReady) {
    coordinator.setExternalResolved(resolved);
  }
  await enqueuePersist({ lyricsMeta: true });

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
  return (
    sender.id === chrome.runtime.id &&
    typeof sender.tab?.id === 'number' &&
    typeof sender.tab?.url === 'string' &&
    sender.tab.url.startsWith('https://music.apple.com/')
  );
}

function isExtensionPageSender(sender: chrome.runtime.MessageSender): boolean {
  return sender.id === chrome.runtime.id && !sender.tab;
}

chrome.runtime.onMessage.addListener((message: { type?: string; payload?: unknown }, sender, sendResponse) => {
  if (message?.type === 'PLAYBACK_RAW' && message.payload) {
    if (!isAppleMusicSender(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    const normalized = normalizePlaybackPayload(message.payload as RawPlaybackPayload);
    savePlaybackSnapshot(sender.tab!.id as number, normalized)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'TAB_UNLOADING') {
    if (!isAppleMusicSender(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    const senderTabId = sender.tab!.id as number;
    ensureHydrated()
      .then(() => dropTabSnapshot(senderTabId))
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'PIP_VISIBILITY') {
    if (!isAppleMusicSender(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    const senderTabId = sender.tab!.id as number;
    const isOpen = Boolean((message.payload as { open?: boolean } | undefined)?.open);
    (async () => {
      await ensureHydrated();
      if (isOpen) {
        pipOpenTabIds.add(senderTabId);
        const tabSnap = snapshotsByTab[String(senderTabId)] ?? selectActiveSnapshot();
        coordinator.onActiveTrack(tabSnap?.track ?? null);
      } else {
        pipOpenTabIds.delete(senderTabId);
        if (pipOpenTabIds.size === 0) {
          coordinator.onActiveTrack(null);
        }
      }
      await enqueuePersist({ playback: true });
      sendResponse({ ok: true });
    })().catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'GET_PAGE_LYRICS_STATE') {
    if (!isAppleMusicSender(sender)) {
      sendResponse({ error: 'Unauthorized sender' });
      return false;
    }
    const senderTabId = sender.tab!.id as number;
    const pipIsOpen = Boolean((message.payload as { pipOpen?: boolean } | undefined)?.pipOpen);
    (async () => {
      await ensureHydrated();
      const liveIds = new Set(await queryAppleMusicTabIds());
      liveIds.add(senderTabId);
      let playbackDirty = pruneStaleTabSnapshots(liveIds);
      if (pipIsOpen && !pipOpenTabIds.has(senderTabId)) {
        pipOpenTabIds.add(senderTabId);
        playbackDirty = true;
      }
      if (playbackDirty) {
        void enqueuePersist({ playback: true });
      }
      if (pipOpenTabIds.has(senderTabId)) {
        const tabSnap = snapshotsByTab[String(senderTabId)] ?? selectActiveSnapshot();
        if (tabSnap?.track) {
          coordinator.onActiveTrack(tabSnap.track);
        }
      }
      sendResponse(buildTabLyricsPayload(senderTabId));
    })().catch((err) => {
      sendResponse({ error: err instanceof Error ? err.message : String(err) });
    });
    return true;
  }

  if (message?.type === 'GET_STATE') {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ error: 'Unauthorized sender' });
      return false;
    }
    (async () => {
      await ensureHydrated();
      const liveTabIds = await queryAppleMusicTabIds();
      if (pruneStaleTabSnapshots(new Set(liveTabIds))) {
        void enqueuePersist({ playback: true });
      }
      let active = selectActiveSnapshot();
      let appleMusicTabs = liveTabIds.length;
      if (message.payload === 'refresh' || active === null) {
        appleMusicTabs = await requestFreshSnapshotFromAppleMusicTabs();
        if (appleMusicTabs > 0) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          active = selectActiveSnapshot();
        }
      }

      if (active?.track) {
        coordinator.onActiveTrack(active.track);
      }

      const current = coordinator.getCurrentResolved();
      const activeResolved =
        current && active?.track && current.trackKey === active.track.trackKey ? current : null;

      sendResponse({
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
      });
    })().catch((err) => {
      sendResponse({ error: err instanceof Error ? err.message : String(err) });
    });
    return true;
  }

  if (message?.type === 'RUN_CONNECTIVITY_PROBE') {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ ok: false, error: 'Unauthorized sender' });
      return false;
    }
    runDiagnosticProbe(true)
      .then((report) => sendResponse({ ok: true, report }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
      );
    return true;
  }

  return false;
});
