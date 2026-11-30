import type {
  PlaybackSnapshot,
  RawPlaybackPayload,
  Step1ProbeReport,
} from '../core/types.ts';
import { normalizePlaybackPayload } from '../core/normalize-snapshot.ts';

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
const DEFAULT_PROBE_CATALOG_ID = '1402042897';
const DEFAULT_PROBE_QUERY = 'マリーゴールド あいみょん';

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

async function requestFreshSnapshotFromAppleMusicTabs(): Promise<void> {
  try {
    const tabs = await chrome.tabs.query({ url: 'https://music.apple.com/*' });
    await Promise.all(
      tabs
        .filter((tab) => typeof tab.id === 'number')
        .map((tab) =>
          chrome.tabs.sendMessage(tab.id as number, { type: 'REQUEST_SNAPSHOT' }).catch(() => null)
        )
    );
  } catch {
    // Ignore if no Apple Music tab is open or bridge has not initialized yet.
  }
}

function countSyncedLines(lrcText: string): number {
  return (lrcText.match(/^\[\d{2}:\d{2}(?:\.\d{1,3})?\]/gm) || []).length;
}

/**
 * Step 1 connectivity probe directly from the MV3 service worker.
 * Follows project rules: standard requests only, no IP spoofing, no credential persistence.
 */
async function runConnectivityProbe(): Promise<Step1ProbeReport> {
  await loadPersistedState();
  const track = latestSnapshot?.track ?? null;
  const catalogIdUsed = track?.catalogId ?? (track ? null : DEFAULT_PROBE_CATALOG_ID);

  const report: Step1ProbeReport = {
    probedAtIso: new Date().toISOString(),
    queryUsed: '',
    catalogIdUsed,
    itunesJp: {
      attempted: false,
      ok: false,
      httpStatus: null,
      trackName: null,
      artistName: null,
      durationMs: null,
      error: null,
    },
    neteaseSearch: {
      endpoint: 'https://music.163.com/api/cloudsearch/pc',
      ok: false,
      httpStatus: null,
      code: null,
      message: null,
      songCount: 0,
      top1: null,
      error: null,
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
  };

  if (catalogIdUsed) {
    report.itunesJp.attempted = true;
    try {
      const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(catalogIdUsed)}&country=JP&lang=ja_jp`;
      const res = await fetch(url);
      report.itunesJp.httpStatus = res.status;
      if (res.ok) {
        const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
        const first = json.results?.[0];
        if (first) {
          report.itunesJp.ok = true;
          report.itunesJp.trackName = typeof first.trackName === 'string' ? first.trackName : null;
          report.itunesJp.artistName = typeof first.artistName === 'string' ? first.artistName : null;
          report.itunesJp.durationMs = typeof first.trackTimeMillis === 'number' ? first.trackTimeMillis : null;
        } else {
          report.itunesJp.error = 'No JP catalog entry returned for this catalogId';
        }
      } else {
        report.itunesJp.error = `HTTP ${res.status}`;
      }
    } catch (err) {
      report.itunesJp.error = err instanceof Error ? err.message : String(err);
    }
  }

  const queryUsed =
    report.itunesJp.trackName && report.itunesJp.artistName
      ? `${report.itunesJp.trackName} ${report.itunesJp.artistName}`
      : track
        ? `${track.title} ${track.artist}`.trim()
        : DEFAULT_PROBE_QUERY;
  report.queryUsed = queryUsed;

  try {
    const body = new URLSearchParams({
      s: queryUsed,
      type: '1',
      limit: '5',
      offset: '0',
    });
    const res = await fetch(report.neteaseSearch.endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: body.toString(),
    });
    report.neteaseSearch.httpStatus = res.status;
    const text = await res.text();
    const json = JSON.parse(text) as {
      code?: number;
      message?: string;
      msg?: string;
      result?: { songs?: Array<Record<string, unknown>> };
    };
    const songs = json.result?.songs ?? [];
    report.neteaseSearch.code = typeof json.code === 'number' ? json.code : null;
    report.neteaseSearch.message = json.message ?? json.msg ?? null;
    report.neteaseSearch.songCount = songs.length;
    report.neteaseSearch.ok = res.ok && json.code === 200 && songs.length > 0;

    if (songs[0]) {
      const s = songs[0];
      const ar = (s.ar ?? s.artists ?? []) as Array<{ name?: string }>;
      report.neteaseSearch.top1 = {
        id: Number(s.id),
        name: String(s.name ?? ''),
        artists: ar.map((a) => a.name ?? '').filter(Boolean).join('/'),
        durationMs: Number(s.dt ?? s.duration ?? 0),
      };
    }
  } catch (err) {
    report.neteaseSearch.error = err instanceof Error ? err.message : String(err);
  }

  const topId = report.neteaseSearch.top1?.id ?? null;
  if (topId) {
    report.neteaseLyric.attempted = true;
    report.neteaseLyric.songId = topId;
    try {
      const url = `https://music.163.com/api/song/lyric?os=pc&id=${topId}&lv=-1&kv=-1&tv=-1`;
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
      if (message.payload === 'refresh') {
        await requestFreshSnapshotFromAppleMusicTabs();
      }
      sendResponse({
        snapshot: latestSnapshot,
        recentEvents,
      });
    })().catch((err) => {
      sendResponse({ error: err instanceof Error ? err.message : String(err) });
    });
    return true;
  }

  if (message?.type === 'RUN_CONNECTIVITY_PROBE') {
    runConnectivityProbe()
      .then((report) => sendResponse({ ok: true, report }))
      .catch((err) =>
        sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) })
      );
    return true;
  }

  return false;
});
