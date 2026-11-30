import type {
  NegativeCacheEntry,
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
  Step1ProbeReport,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';
import { matchTrack } from '../core/matcher.ts';
import {
  createItunesLookupClient,
  createNeteaseSearchClient,
  NETEASE_SEARCH_ENDPOINT,
} from '../core/providers.ts';

interface EventLogEntry {
  atIso: string;
  eventName: string;
  trackKey: string | null;
  title: string | null;
  catalogId: string | null;
  isPlaying: boolean;
  currentTimeMs: number;
}

const STORAGE_KEY_SNAPSHOT = 'latestSnapshot';
const STORAGE_KEY_EVENTS = 'recentEvents';
const MAX_EVENT_LOG = 15;

const DEFAULT_PROBE_TRACK: NormalizedTrack = {
  trackKey: 'catalog:1402042897',
  catalogId: '1402042897',
  catalogIdSource: 'item.id',
  libraryId: null,
  isLibrary: false,
  title: 'Marigold',
  artist: '爱缪',
  album: 'Marigold - Single',
  durationMs: 308107,
};

const itunesLookup = createItunesLookupClient();
const neteaseSearch = createNeteaseSearchClient();
const negativeCache = new Map<string, NegativeCacheEntry>();

let latestSnapshot: PlaybackSnapshot | null = null;
let recentEvents: EventLogEntry[] = [];

async function loadPersistedState(): Promise<void> {
  if (latestSnapshot !== null) {
    return;
  }
  try {
    const data = await chrome.storage.session.get([STORAGE_KEY_SNAPSHOT, STORAGE_KEY_EVENTS]);
    if (data[STORAGE_KEY_SNAPSHOT]) {
      latestSnapshot = data[STORAGE_KEY_SNAPSHOT] as PlaybackSnapshot;
    }
    if (Array.isArray(data[STORAGE_KEY_EVENTS])) {
      recentEvents = data[STORAGE_KEY_EVENTS] as EventLogEntry[];
    }
  } catch {
    // Session storage might be unavailable in restricted contexts.
  }
}

async function savePlaybackSnapshot(snapshot: PlaybackSnapshot): Promise<void> {
  const prevTrackKey = latestSnapshot?.track?.trackKey ?? null;
  const prevPlaying = latestSnapshot?.isPlaying ?? null;
  latestSnapshot = snapshot;

  const isNotableEvent =
    snapshot.eventName !== 'playbackTimeDidChange' ||
    snapshot.track?.trackKey !== prevTrackKey ||
    snapshot.isPlaying !== prevPlaying;

  if (isNotableEvent) {
    recentEvents = [
      {
        atIso: new Date(snapshot.observedAtMs).toISOString(),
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

  try {
    await chrome.storage.session.set({
      [STORAGE_KEY_SNAPSHOT]: latestSnapshot,
      [STORAGE_KEY_EVENTS]: recentEvents,
    });
  } catch {
    // Keep in-memory state if session write fails.
  }
}

async function ensureTabConnected(tabId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'REQUEST_SNAPSHOT' });
    return true;
  } catch {
    // Existing tabs opened before extension install/reload lose their isolated bridge; re-inject safely.
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/main-world.js'],
        world: 'MAIN',
      });
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['collector/bridge.js'],
        world: 'ISOLATED',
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

function countSyncedLines(lrcText: string): number {
  return (lrcText.match(/^\[\d{2}:\d{2}(?:\.\d{1,3})?\]/gm) || []).length;
}

/**
 * Run the Step 2 multi-strategy matcher + NetEase lyric probe from the MV3 service worker.
 */
async function runConnectivityProbe(bypassNegativeCache: boolean): Promise<Step1ProbeReport> {
  await loadPersistedState();
  const track = latestSnapshot?.track ?? DEFAULT_PROBE_TRACK;
  if (bypassNegativeCache) {
    negativeCache.delete(track.trackKey);
  }

  const matchResult = await matchTrack(track, {
    itunesLookup,
    neteaseSearch,
    negativeCache,
  });

  const jp = matchResult.enrichedVariants[0] ?? null;
  const firstQuery = matchResult.queriesRun[0] ?? null;
  const selectedCand = matchResult.selected?.candidate ?? null;

  const report: Step1ProbeReport = {
    probedAtIso: new Date().toISOString(),
    queryUsed: matchResult.queriesRun.map((q) => q.keyword).join(' -> '),
    catalogIdUsed: track.catalogId,
    itunesJp: {
      attempted: Boolean(track.catalogId),
      ok: Boolean(jp),
      httpStatus: track.catalogId ? 200 : null,
      trackName: jp?.title ?? null,
      artistName: jp?.artist ?? null,
      durationMs: jp?.durationMs ?? null,
      error: track.catalogId && !jp ? 'No JP catalog entry returned for this catalogId' : null,
    },
    neteaseSearch: {
      endpoint: NETEASE_SEARCH_ENDPOINT,
      ok: matchResult.status === 'matched' || Boolean(firstQuery?.ok),
      httpStatus: firstQuery ? 200 : null,
      code: firstQuery?.code ?? null,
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
    report.neteaseLyric.attempted = true;
    report.neteaseLyric.songId = selectedCand.id;
    try {
      const url = `https://music.163.com/api/song/lyric?os=pc&id=${selectedCand.id}&lv=-1&kv=-1&tv=-1`;
      const res = await fetch(url);
      report.neteaseLyric.httpStatus = res.status;
      const json = (await res.json()) as {
        code?: number;
        lrc?: { lyric?: string };
        tlyric?: { lyric?: string };
      };
      const lrc = json.lrc?.lyric ?? '';
      const tlyric = json.tlyric?.lyric ?? '';
      report.neteaseLyric.code = typeof json.code === 'number' ? json.code : null;
      report.neteaseLyric.lrcSyncedLines = countSyncedLines(lrc);
      report.neteaseLyric.tlyricSyncedLines = countSyncedLines(tlyric);
      report.neteaseLyric.isInstrumental = /纯音乐，请欣赏/.test(lrc);
      report.neteaseLyric.ok = res.ok && json.code === 200;
    } catch (err) {
      report.neteaseLyric.error = err instanceof Error ? err.message : String(err);
    }
  }

  return report;
}

chrome.runtime.onMessage.addListener((message: { type?: string; payload?: unknown }, _sender, sendResponse) => {
  if (message?.type === 'PLAYBACK_RAW' && message.payload) {
    const normalized = normalizePlaybackPayload(message.payload as RawPlaybackPayload);
    savePlaybackSnapshot(normalized)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }

  if (message?.type === 'GET_STATE') {
    (async () => {
      await loadPersistedState();
      let appleMusicTabs = 0;
      if (message.payload === 'refresh' || latestSnapshot === null) {
        appleMusicTabs = await requestFreshSnapshotFromAppleMusicTabs();
        if (latestSnapshot === null && appleMusicTabs > 0) {
          await new Promise((resolve) => setTimeout(resolve, 120));
        }
      } else {
        const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' }).catch(() => []);
        appleMusicTabs = tabs.length;
      }
      sendResponse({
        snapshot: latestSnapshot,
        recentEvents,
        appleMusicTabs,
      });
    })().catch((err) => {
      sendResponse({ error: err instanceof Error ? err.message : String(err) });
    });
    return true;
  }

  if (message?.type === 'RUN_CONNECTIVITY_PROBE') {
    runConnectivityProbe(true)
      .then((report) => sendResponse({ ok: true, report }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
      );
    return true;
  }

  return false;
});
