import type {
  CatalogIdSource,
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
} from './types.ts';

const MAX_STRING_LEN = 512;
const MAX_DATE_MS = 8.64e15;

function cleanStr(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length > MAX_STRING_LEN ? trimmed.slice(0, MAX_STRING_LEN) : trimmed;
}

function toPositiveFinite(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function isNumericCatalogId(id: string): boolean {
  return /^\d{4,}$/.test(id);
}

function isLibraryItemId(id: string): boolean {
  return id.startsWith('i.');
}

function buildFallbackTrackKey(title: string, artist: string, durationMs: number): string {
  const norm = (s: string) => s.normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').trim();
  const durSec = Math.round(durationMs / 1000);
  return `meta:${norm(title)}|${norm(artist)}|${durSec}`;
}

function clampObservedAtMs(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_DATE_MS) {
    return Math.trunc(value);
  }
  return Date.now();
}

/**
 * Normalize raw browser collector payloads into a deterministic, DOM-free PlaybackSnapshot.
 * Library tracks on Apple Music Web expose an "i." item.id while the real catalog ID
 * lives under item.attributes.playParams.catalogId.
 */
export function normalizePlaybackPayload(payload: RawPlaybackPayload): PlaybackSnapshot {
  const safePayload =
    payload && typeof payload === 'object' ? payload : ({ source: 'none', eventName: 'invalid', observedAtMs: Date.now() } as RawPlaybackPayload);

  const observedAtMs = clampObservedAtMs(safePayload.observedAtMs);
  const rawCurrentTimeSec = toPositiveFinite(safePayload.currentTimeSec);
  const audioCurrentTimeSec = toPositiveFinite(safePayload.audioCurrentTimeSec);
  const fallbackSec = rawCurrentTimeSec ?? audioCurrentTimeSec ?? 0;
  const currentTimeMs = Math.round(fallbackSec * 1000);
  const isIntegerTimeSec =
    rawCurrentTimeSec === null ? null : Math.abs(rawCurrentTimeSec - Math.round(rawCurrentTimeSec)) < 1e-6;

  let track: NormalizedTrack | null = null;
  let resolvedSource: 'musickit' | 'mediaSession' | 'none' = 'none';

  if (safePayload.source === 'musickit') {
    const item = safePayload.item;
    if (item && typeof item === 'object') {
      const title = cleanStr(item.title);
      const artist = cleanStr(item.artistName);
      const album = cleanStr(item.albumName);

      if (title) {
        const itemId = cleanStr(item.id);
        const paramCatalogId = cleanStr(item.playParams?.catalogId);
        const paramId = cleanStr(item.playParams?.id);

        let catalogId: string | null = null;
        let catalogIdSource: CatalogIdSource = 'none';
        if (isNumericCatalogId(paramCatalogId)) {
          catalogId = paramCatalogId;
          catalogIdSource = 'playParams.catalogId';
        } else if (isNumericCatalogId(itemId)) {
          catalogId = itemId;
          catalogIdSource = 'item.id';
        } else if (isNumericCatalogId(paramId)) {
          catalogId = paramId;
          catalogIdSource = 'playParams.id';
        }

        const libraryId = isLibraryItemId(itemId)
          ? itemId
          : isLibraryItemId(paramId)
            ? paramId
            : null;
        const isLibrary = Boolean(item.playParams?.isLibrary) || libraryId !== null;

        const durFromMillis = toPositiveFinite(item.durationInMillis);
        const durFromSec = toPositiveFinite(safePayload.durationSec);
        const durFromAudio = toPositiveFinite(safePayload.audioDurationSec);
        const durationMs =
          durFromMillis !== null && durFromMillis > 0
            ? Math.round(durFromMillis)
            : durFromSec !== null && durFromSec > 0
              ? Math.round(durFromSec * 1000)
              : durFromAudio !== null && durFromAudio > 0
                ? Math.round(durFromAudio * 1000)
                : 0;

        const trackKey = catalogId
          ? `catalog:${catalogId}`
          : libraryId
            ? `library:${libraryId}`
            : buildFallbackTrackKey(title, artist, durationMs);

        track = {
          trackKey,
          catalogId,
          catalogIdSource,
          libraryId,
          isLibrary,
          title,
          artist,
          album,
          durationMs,
        };
        resolvedSource = 'musickit';
      }
    }
  } else if (safePayload.source === 'mediaSession' && safePayload.mediaSession) {
    const title = cleanStr(safePayload.mediaSession.title);
    const artist = cleanStr(safePayload.mediaSession.artist);
    const album = cleanStr(safePayload.mediaSession.album);
    if (title) {
      const durFromAudio = toPositiveFinite(safePayload.audioDurationSec);
      const durationMs = durFromAudio !== null ? Math.round(durFromAudio * 1000) : 0;
      track = {
        trackKey: buildFallbackTrackKey(title, artist, durationMs),
        catalogId: null,
        catalogIdSource: 'none',
        libraryId: null,
        isLibrary: false,
        title,
        artist,
        album,
        durationMs,
      };
      resolvedSource = 'mediaSession';
    }
  }

  return {
    source: resolvedSource,
    eventName: cleanStr(safePayload.eventName) || 'unknown',
    observedAtMs,
    storefront: cleanStr(safePayload.storefront) || null,
    isPlaying: Boolean(track && safePayload.isPlaying),
    currentTimeMs: track ? currentTimeMs : 0,
    rawCurrentTimeSec,
    audioCurrentTimeSec,
    isIntegerTimeSec,
    track,
  };
}
