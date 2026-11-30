export type CollectorSource = 'musickit' | 'mediaSession' | 'none';

export type CatalogIdSource = 'playParams.catalogId' | 'item.id' | 'none';

export interface RawMusicKitItem {
  id?: string | null;
  type?: string | null;
  title?: string | null;
  artistName?: string | null;
  albumName?: string | null;
  durationInMillis?: number | null;
  playParams?: {
    id?: string | null;
    catalogId?: string | null;
    isLibrary?: boolean | null;
    kind?: string | null;
  } | null;
}

export interface RawMediaSessionInfo {
  title?: string | null;
  artist?: string | null;
  album?: string | null;
}

export interface RawPlaybackPayload {
  source: CollectorSource;
  eventName: string;
  observedAtMs: number;
  storefront?: string | null;
  isPlaying?: boolean | null;
  currentTimeSec?: number | null;
  durationSec?: number | null;
  audioCurrentTimeSec?: number | null;
  audioDurationSec?: number | null;
  hasDocPiP?: boolean | null;
  item?: RawMusicKitItem | null;
  mediaSession?: RawMediaSessionInfo | null;
}

export interface NormalizedTrack {
  trackKey: string;
  catalogId: string | null;
  catalogIdSource: CatalogIdSource;
  libraryId: string | null;
  isLibrary: boolean;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

export interface PlaybackSnapshot {
  source: CollectorSource;
  eventName: string;
  observedAtMs: number;
  storefront: string | null;
  isPlaying: boolean;
  currentTimeMs: number;
  rawCurrentTimeSec: number | null;
  audioCurrentTimeSec: number | null;
  isIntegerTimeSec: boolean | null;
  hasDocPiP: boolean;
  track: NormalizedTrack | null;
}

export interface Step1ProbeReport {
  probedAtIso: string;
  queryUsed: string;
  catalogIdUsed: string | null;
  itunesJp: {
    attempted: boolean;
    ok: boolean;
    httpStatus: number | null;
    trackName: string | null;
    artistName: string | null;
    durationMs: number | null;
    error: string | null;
  };
  neteaseSearch: {
    endpoint: string;
    ok: boolean;
    httpStatus: number | null;
    code: number | null;
    message: string | null;
    songCount: number;
    top1: {
      id: number;
      name: string;
      artists: string;
      durationMs: number;
    } | null;
    error: string | null;
  };
  neteaseLyric: {
    attempted: boolean;
    songId: number | null;
    ok: boolean;
    httpStatus: number | null;
    code: number | null;
    lrcSyncedLines: number;
    tlyricSyncedLines: number;
    isInstrumental: boolean;
    error: string | null;
  };
}
