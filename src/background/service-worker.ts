import type {
  DiagnosticProbeReport,
  NegativeCacheEntry,
  PlaybackSnapshot,
  RawPlaybackPayload,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import { matchTrack } from '../core/matcher.ts';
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
const STORAGE_KEY_EVENTS = 'recentEvents';
const STORAGE_KEY_NEG_CACHE = 'negativeCache';
const STORAGE_KEY_COOLDOWN = 'rateLimitUntilMs';

const MAX_EVENT_LOG = 15;
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000;

const itunesLookup = createItunesLookupClient();
const neteaseSearch = createNeteaseSearchClient();
const neteaseLyric = createNeteaseLyricClient();

let snapshotsByTab: Record<string, PlaybackSnapshot> = {};
let recentEvents: EventLogEntry[] = [];
const negativeCache = new Map<string, NegativeCacheEntry>();
let rateLimitUntilMs = 0;

let hydrationPromise: Promise<void> | null = null;
let persistQueue: Promise<void> = Promise.resolve();

function ensureHydrated(): Promise<void> {
  if (!hydrationPromise) {
    hydrationPromise = (async () => {
      try {
        const data = await chrome.storage.session.get([
          STORAGE_KEY_SNAPSHOTS,
          STORAGE_KEY_EVENTS,
          STORAGE_KEY_NEG_CACHE,
          STORAGE_KEY_COOLDOWN,
        ]);
        if (data[STORAGE_KEY_SNAPSHOTS] && typeof data[STORAGE_KEY_SNAPSHOTS] === 'object') {
          snapshotsByTab = data[STORAGE_KEY_SNAPSHOTS] as Record<string, PlaybackSnapshot>;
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
        if (typeof data[STORAGE_KEY_COOLDOWN] === 'number') {
          rateLimitUntilMs = data[STORAGE_KEY_COOLDOWN] as number;
        }
      } catch {
        // Keep in-memory defaults if session storage is unavailable.
      }
    })();
  }
  return hydrationPromise;
}

function enqueuePersist(): Promise<void> {
  persistQueue = persistQueue
    .then(async () => {
      const negObj = Object.fromEntries(negativeCache.entries());
      await chrome.storage.session.set({
        [STORAGE_KEY_SNAPSHOTS]: snapshotsByTab,
        [STORAGE_KEY_EVENTS]: recentEvents,
        [STORAGE_KEY_NEG_CACHE]: negObj,
        [STORAGE_KEY_COOLDOWN]: rateLimitUntilMs,
      });
    })
    .catch(() => {
      // Keep running with in-memory state if session storage write fails.
    });
  return persistQueue;
}

function selectActiveSnapshot(): PlaybackSnapshot | null {
  const list = Object.values(snapshotsByTab);
  if (list.length === 0) return null;

  const sorted = [...list].sort((a, b) => {
    const aPlaying = a.isPlaying && a.track ? 2 : a.track ? 1 : 0;
    const bPlaying = b.isPlaying && b.track ? 2 : b.track ? 1 : 0;
    if (bPlaying !== aPlaying) return bPlaying - aPlaying;
    return b.observedAtMs - a.observedAtMs;
  });
  return sorted[0] ?? null;
}

async function savePlaybackSnapshot(tabId: number, snapshot: PlaybackSnapshot): Promise<void> {
  await ensureHydrated();
  const key = String(tabId);
  const prev = snapshotsByTab[key] ?? null;
  snapshotsByTab[key] = snapshot;

  const isNotableEvent =
    snapshot.eventName !== 'playbackTimeDidChange' ||
    snapshot.track?.trackKey !== (prev?.track?.trackKey ?? null) ||
    snapshot.isPlaying !== (prev?.isPlaying ?? null);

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

  await enqueuePersist();
}

async function ensureTabConnected(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'REQUEST_SNAPSHOT' });
    return true;
  } catch {
    // Re-inject ISOLATED bridge before MAIN world collector so the initial snapshot is never missed.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/bridge.js'],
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
  ensureHydrated()
    .then(() => {
      const key = String(tabId);
      if (key in snapshotsByTab) {
        delete snapshotsByTab[key];
        return enqueuePersist();
      }
      return undefined;
    })
    .catch(() => {});
});

async function runDiagnosticProbe(bypassNegativeCache: boolean): Promise<DiagnosticProbeReport> {
  await ensureHydrated();
  const activeSnapshot = selectActiveSnapshot();
  const track = activeSnapshot?.track ?? null;

  if (!track) {
    throw new Error('当前未检测到正在播放的 Apple Music 曲目，请在 Edge 打开 music.apple.com 并播放任意曲目。');
  }

  const now = Date.now();
  if (now < rateLimitUntilMs) {
    const waitSec = Math.ceil((rateLimitUntilMs - now) / 1000);
    throw new Error(`网易云接口刚触发限流风控，冷却中（约 ${waitSec} 秒后可重试）。`);
  }

  if (bypassNegativeCache) {
    negativeCache.delete(track.trackKey);
  }

  const matchResult = await matchTrack(track, {
    itunesLookup,
    neteaseSearch,
    negativeCache,
  });

  if (matchResult.rateLimited) {
    rateLimitUntilMs = Date.now() + RATE_LIMIT_COOLDOWN_MS;
  }
  await enqueuePersist();

  const jp = matchResult.enrichedVariants[0] ?? null;
  const lastFailedQuery = [...matchResult.queriesRun].reverse().find((q) => !q.ok) ?? null;
  const lastQuery = matchResult.queriesRun[matchResult.queriesRun.length - 1] ?? null;
  const summaryQuery = lastFailedQuery ?? lastQuery;
  const selectedCand = matchResult.selected?.candidate ?? null;

  const report: DiagnosticProbeReport = {
    probedAtIso: new Date().toISOString(),
    queryUsed: matchResult.queriesRun.map((q) => q.keyword).join(' -> '),
    catalogIdUsed: track.catalogId,
    itunesJp: {
      attempted: matchResult.itunesStatus.attempted,
      ok: matchResult.itunesStatus.ok,
      httpStatus: matchResult.itunesStatus.httpStatus,
      trackName: jp?.title ?? null,
      artistName: jp?.artist ?? null,
      durationMs: jp?.durationMs ?? null,
      error:
        matchResult.itunesStatus.error ??
        (matchResult.itunesStatus.attempted && !jp
          ? 'No JP catalog entry returned for this catalogId'
          : null),
    },
    neteaseSearch: {
      endpoint: NETEASE_SEARCH_ENDPOINT,
      ok: matchResult.status === 'matched' || Boolean(summaryQuery?.ok),
      httpStatus: summaryQuery?.httpStatus ?? null,
      code: summaryQuery?.code ?? null,
      message: matchResult.error,
      songCount: matchResult.topCandidates.length,
      top1: selectedCand
        ? {
            id: selectedCand.id,
            name: selectedCand.name,
            artists: selectedCand.artists.map((a) => a.name).filter(Boolean).join('/'),
            durationMs: selectedCand.durationMs,
          }
        : null,
      error: matchResult.error,
    },
    neteaseLyric: {
      attempted: false,
      songId: null,
      ok: false,
      httpStatus: null,
      code: null,
      lrcSyncedLines: 0,
      tlyricSyncedLines: 0,
      isInstrumental: false,
      error: null,
    },
    matchResult,
  };

  if (selectedCand) {
    const lyricRes = await neteaseLyric(selectedCand.id);
    if (lyricRes.isRateLimited) {
      rateLimitUntilMs = Date.now() + RATE_LIMIT_COOLDOWN_MS;
      await enqueuePersist();
    }
    report.neteaseLyric = {
      attempted: true,
      songId: selectedCand.id,
      ok: lyricRes.ok,
      httpStatus: lyricRes.httpStatus,
      code: lyricRes.code,
      lrcSyncedLines: lyricRes.lrcSyncedLines,
      tlyricSyncedLines: lyricRes.tlyricSyncedLines,
      isInstrumental: lyricRes.isInstrumental,
      error: lyricRes.error,
    };
  }

  return report;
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

  if (message?.type === 'GET_STATE') {
    if (!isExtensionPageSender(sender)) {
      sendResponse({ error: 'Unauthorized sender' });
      return false;
    }
    (async () => {
      await ensureHydrated();
      let active = selectActiveSnapshot();
      let appleMusicTabs = 0;
      if (message.payload === 'refresh' || active === null) {
        appleMusicTabs = await requestFreshSnapshotFromAppleMusicTabs();
        if (active === null && appleMusicTabs > 0) {
          await new Promise((resolve) => setTimeout(resolve, 120));
          active = selectActiveSnapshot();
        }
      } else {
        const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' }).catch(() => []);
        appleMusicTabs = tabs.length;
      }
      sendResponse({
        snapshot: active,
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
