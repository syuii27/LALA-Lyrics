import type {
  CatalogIdSource,
  NormalizedTrack,
  PlaybackSnapshot,
  RawPlaybackPayload,
} from './types.ts';

function cleanStr(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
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

/**
 * Normalize raw browser collector payloads into a deterministic, DOM-free PlaybackSnapshot.
 * Library tracks on Apple Music Web expose an "i." item.id while the real catalog ID
 * lives under item.attributes.playParams.catalogId.
 */
export function normalizePlaybackPayload(payload: RawPlaybackPayload): PlaybackSnapshot {
  const observedAtMs =
    typeof payload.observedAtMs === 'number' && Number.isFinite(payload.observedAtMs)
      ? payload.observedAtMs
      : Date.now();
  const rawCurrentTimeSec = toPositiveFinite(payload.currentTimeSec);
  const audioCurrentTimeSec = toPositiveFinite(payload.audioCurrentTimeSec);
  const fallbackSec = rawCurrentTimeSec ?? audioCurrentTimeSec ?? 0;
  const currentTimeMs = Math.round(fallbackSec * 1000);
  const isIntegerTimeSec =
    rawCurrentTimeSec === null ? null : Math.abs(rawCurrentTimeSec - Math.round(rawCurrentTimeSec)) < 1e-6;

  let track: NormalizedTrack | null = null;

  if (payload.source === 'musickit' && payload.item) {
    const item = payload.item;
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
        catalogIdSource = 'playParams.catalogId';
      }

      const libraryId = isLibraryItemId(itemId)
        ? itemId
        : isLibraryItemId(paramId)
          ? paramId
          : null;
      const isLibrary = Boolean(item.playParams?.isLibrary) || libraryId !== null;

      const durFromMillis = toPositiveFinite(item.durationInMillis);
      const durFromSec = toPositiveFinite(payload.durationSec);
      const durFromAudio = toPositiveFinite(payload.audioDurationSec);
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
    }
  } else if (payload.mediaSession) {
    const title = cleanStr(payload.mediaSession.title);
    const artist = cleanStr(payload.mediaSession.artist);
    const album = cleanStr(payload.mediaSession.album);
    if (title) {
      const durFromAudio = toPositiveFinite(payload.audioDurationSec);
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
    }
  }

  return {
    source: track ? payload.source : 'none',
    eventName: cleanStr(payload.eventName) || 'unknown',
    observedAtMs,
    storefront: cleanStr(payload.storefront) || null,
    isPlaying: Boolean(track && payload.isPlaying),
    currentTimeMs: track ? currentTimeMs : 0,
    rawCurrentTimeSec,
    audioCurrentTimeSec,
    isIntegerTimeSec,
    hasDocPiP: Boolean(payload.hasDocPiP),
    track,
  };
}
