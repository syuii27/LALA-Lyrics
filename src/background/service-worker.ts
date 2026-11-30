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
  hydrateLyricsCache,
  resolveTrackLyricsDetailed,
  serializeLyricsCache,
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
const STORAGE_KEY_EVENTS = 'recentEvents';
const STORAGE_KEY_NEG_CACHE = 'negativeCache';
const STORAGE_KEY_LYRICS_CACHE = 'lyricsCache';
const STORAGE_KEY_ACTIVE_RESOLVED = 'activeResolved';
const STORAGE_KEY_COOLDOWN = 'rateLimitUntilMs';
const STORAGE_KEY_COOLDOWN_KIND = 'cooldownIsRateLimit';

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
let lyricsCache = new Map<string, ResolvedLyricsResult>();
let rateLimitUntilMs = 0;
let cooldownIsRateLimit = true;

let hydrationPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();
let dirtyPlayback = false;
let dirtyLyrics = false;
let broadcastTriggeredInTick = false;

function enqueuePersist(opts: { playback?: boolean; lyrics?: boolean } = {}): Promise<void> {
  if (opts.playback) dirtyPlayback = true;
  if (opts.lyrics) dirtyLyrics = true;

  persistQueue = persistQueue
    .then(async () => {
      const payload: Record<string, unknown> = {};
      if (dirtyPlayback) {
        dirtyPlayback = false;
        payload[STORAGE_KEY_SNAPSHOTS] = snapshotsByTab;
        payload[STORAGE_KEY_PIP_TABS] = [...pipOpenTabIds];
        payload[STORAGE_KEY_EVENTS] = recentEvents;
      }
      if (dirtyLyrics) {
        dirtyLyrics = false;
        const activeResolved = coordinator.getCurrentResolved();
        payload[STORAGE_KEY_NEG_CACHE] = Object.fromEntries(negativeCache.entries());
        payload[STORAGE_KEY_LYRICS_CACHE] = serializeLyricsCache(lyricsCache);
        // Never persist transient/cooldown error states across SW restarts.
        payload[STORAGE_KEY_ACTIVE_RESOLVED] =
          activeResolved && activeResolved.status !== 'error' ? activeResolved : null;
        payload[STORAGE_KEY_COOLDOWN] = rateLimitUntilMs;
        payload[STORAGE_KEY_COOLDOWN_KIND] = cooldownIsRateLimit;
      }
      if (Object.keys(payload).length > 0) {
        // RAM-only browser session storage: zero disk persistence, survives MV3 SW idle restarts.
        await chrome.storage.session.set(payload);
      }
    })
    .catch(() => {
      // Keep running with in-memory state if session storage write fails.
    });
  return persistQueue;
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
    const hit = getLyricsCacheEntry(lyricsCache, trackKey);
    if (hit) {
      void enqueuePersist({ lyrics: true });
    }
    return hit;
  },
  isInNegativeCache(trackKey) {
    const entry = negativeCache.get(trackKey);
    if (!entry) return false;
    if (Date.now() - entry.cachedAtMs >= NEGATIVE_CACHE_TTL_MS) {
      negativeCache.delete(trackKey);
      void enqueuePersist({ lyrics: true });
      return false;
    }
    return true;
  },
  getCooldownState: () => ({
    untilMs: rateLimitUntilMs,
    isRateLimit: cooldownIsRateLimit,
  }),
  async resolveTrack(track) {
    const { resolved } = await resolveTrackLyricsDetailed(track, {
      itunesLookup,
      neteaseSearch,
      neteaseLyric,
      lyricsCache,
      maxLyricsCacheEntries: MAX_LYRICS_CACHE,
      negativeCache,
      negativeCacheTtlMs: NEGATIVE_CACHE_TTL_MS,
    });
    recordResolutionCooldown(resolved);
    await enqueuePersist({ lyrics: true });
    return resolved;
  },
  onStateChange() {
    broadcastTriggeredInTick = true;
    void enqueuePersist({ lyrics: true });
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

async function broadcastLyricsState(): Promise<void> {
  if (pipOpenTabIds.size === 0) {
    return;
  }
  try {
    const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' });
    const tabIds = tabs
      .map((tab) => tab.id)
      .filter((id): id is number => typeof id === 'number');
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
          STORAGE_KEY_EVENTS,
          STORAGE_KEY_NEG_CACHE,
          STORAGE_KEY_LYRICS_CACHE,
          STORAGE_KEY_ACTIVE_RESOLVED,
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
        if (Array.isArray(data[STORAGE_KEY_EVENTS])) {
          recentEvents = data[STORAGE_KEY_EVENTS] as EventLogEntry[];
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
        lyricsCache = hydrateLyricsCache(data[STORAGE_KEY_LYRICS_CACHE], MAX_LYRICS_CACHE);
        if (typeof data[STORAGE_KEY_COOLDOWN] === 'number') {
          rateLimitUntilMs = data[STORAGE_KEY_COOLDOWN] as number;
        }
        if (typeof data[STORAGE_KEY_COOLDOWN_KIND] === 'boolean') {
          cooldownIsRateLimit = data[STORAGE_KEY_COOLDOWN_KIND] as boolean;
        }
        const savedResolved = data[STORAGE_KEY_ACTIVE_RESOLVED] as ResolvedLyricsResult | null;
        if (
          savedResolved &&
          typeof savedResolved === 'object' &&
          typeof savedResolved.trackKey === 'string' &&
          Array.isArray(savedResolved.lines)
        ) {
          coordinator.setHydratedResolved(savedResolved);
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
    // Re-inject ISOLATED bridge & display loader before MAIN world collector so nothing is missed.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/bridge.js'],
        world: 'ISOLATED',
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['display/loader.js'],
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
  try {
    const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' });
    const tabIds = tabs
      .map((tab) => tab.id)
      .filter((id): id is number => typeof id === 'number');
    await Promise.all(tabIds.map((id) => ensureTabConnected(id)));
    return tabIds.length;
  } catch {
    return 0;
  }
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
  await enqueuePersist({ lyrics: true });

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
      const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' }).catch(() => []);
      const liveIds = new Set(
        tabs.map((tab) => tab.id).filter((id): id is number => typeof id === 'number')
      );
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
      const liveTabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' }).catch(() => []);
      const liveIds = new Set(
        liveTabs.map((tab) => tab.id).filter((id): id is number => typeof id === 'number')
      );
      if (pruneStaleTabSnapshots(liveIds)) {
        void enqueuePersist({ playback: true });
      }
      let active = selectActiveSnapshot();
      let appleMusicTabs = liveTabs.length;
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
