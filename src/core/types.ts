export type CollectorSource = 'musickit' | 'mediaSession' | 'none';

export type CatalogIdSource = 'playParams.catalogId' | 'playParams.id' | 'item.id' | 'none';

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
  track: NormalizedTrack | null;
}

export interface CatalogMetaVariant {
  storefront: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
}

export interface NeteaseArtist {
  id: number;
  name: string;
  alias: string[];
  tns: string[];
}

export interface NeteaseSongCandidate {
  id: number;
  name: string;
  alias: string[];
  tns: string[];
  artists: NeteaseArtist[];
  album: string;
  durationMs: number;
}

export interface CandidateScore {
  total: number;
  titleSim: number;
  artistSim: number;
  albumSim: number;
  durDiffMs: number | null;
  durScore: number;
  penalty: number;
}

export type MatchConfidence = 'strong' | 'artist_duration' | 'version_warning' | 'unmatched';

export type VersionWarning = 'duration_mismatch' | null;

export interface RankedCandidate {
  candidate: NeteaseSongCandidate;
  score: CandidateScore;
  confidence: MatchConfidence;
}

export interface QueryTrace {
  round: number;
  reason: 'enriched' | 'source' | 'title_only' | 'artist_fallback';
  keyword: string;
  limit: number;
  ok: boolean;
  httpStatus: number | null;
  code: number | null;
  isRateLimited: boolean;
  resultCount: number;
  error: string | null;
}

export interface ItunesLookupStatus {
  attempted: boolean;
  ok: boolean;
  httpStatus: number | null;
  error: string | null;
}

export interface MatchResult {
  trackKey: string;
  status: 'matched' | 'unmatched' | 'error';
  confidence: MatchConfidence;
  versionWarning: VersionWarning;
  selected: RankedCandidate | null;
  sameSongAlternates: RankedCandidate[];
  topCandidates: RankedCandidate[];
  enrichedVariants: CatalogMetaVariant[];
  itunesStatus: ItunesLookupStatus;
  queriesRun: QueryTrace[];
  rateLimited: boolean;
  fromNegativeCache: boolean;
  error: string | null;
}

export interface NegativeCacheEntry {
  cachedAtMs: number;
  reason: string;
}

export interface ItunesLookupResponse {
  ok: boolean;
  httpStatus: number | null;
  variant: CatalogMetaVariant | null;
  error: string | null;
}

export interface NeteaseSearchResponse {
  ok: boolean;
  httpStatus: number | null;
  code: number | null;
  message: string | null;
  isRateLimited: boolean;
  songs: NeteaseSongCandidate[];
  error: string | null;
}

export interface NeteaseLyricResponse {
  ok: boolean;
  httpStatus: number | null;
  code: number | null;
  isRateLimited: boolean;
  lrc: string;
  tlyric: string;
  lrcSyncedLines: number;
  tlyricSyncedLines: number;
  isInstrumental: boolean;
  error: string | null;
}

export type ItunesLookupFn = (catalogId: string, country: string) => Promise<ItunesLookupResponse>;

export type NeteaseSearchFn = (keyword: string, limit: number) => Promise<NeteaseSearchResponse>;

export type NeteaseLyricFn = (songId: number) => Promise<NeteaseLyricResponse>;

export interface LrcLine {
  timeMs: number;
  text: string;
  translation: string | null;
}

export interface LrcMetadata {
  ar?: string;
  ti?: string;
  al?: string;
  by?: string;
}

export interface ParsedLrcTrack {
  lines: LrcLine[];
  offsetMs: number;
  metadata: LrcMetadata;
  hasSyncedLines: boolean;
  hasTranslation: boolean;
  isInstrumental: boolean;
  lastTimestampMs: number | null;
}

export type LyricQualityTier =
  | 'bilingual_coherent'
  | 'bilingual_incoherent'
  | 'original_coherent'
  | 'original_incoherent'
  | 'instrumental'
  | 'empty';

export interface LyricQualityAssessment {
  tier: LyricQualityTier;
  score: number;
  isDurationCoherent: boolean;
  usableLineCount: number;
}

export interface AlternateLyricTrace {
  songId: number;
  songName: string;
  confidence: MatchConfidence;
  durDiffMs: number | null;
  ok: boolean;
  httpStatus: number | null;
  code: number | null;
  isRateLimited: boolean;
  qualityTier: LyricQualityTier | null;
  lineCount: number;
  hasTranslation: boolean;
  error: string | null;
}

export interface MatchedSongSummary {
  id: number;
  name: string;
  artists: string;
  album: string;
  durationMs: number;
  durDiffMs: number | null;
}

export type ResolvedLyricsStatus =
  | 'ready'
  | 'instrumental'
  | 'no_lyrics'
  | 'unmatched'
  | 'error';

export interface ResolvedLyricsResult {
  trackKey: string;
  status: ResolvedLyricsStatus;
  confidence: MatchConfidence;
  versionWarning: VersionWarning;
  matchedSong: MatchedSongSummary | null;
  lines: LrcLine[];
  offsetMs: number;
  hasTranslation: boolean;
  qualityTier: LyricQualityTier | null;
  alternatesTried: AlternateLyricTrace[];
  queriesRunCount: number;
  resolvedAtMs: number;
  fromSessionCache: boolean;
  rateLimited: boolean;
  retryAtMs?: number | null;
  error: string | null;
}

export interface DiagnosticProbeReport {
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
  matchResult: MatchResult | null;
  resolvedLyrics: ResolvedLyricsResult | null;
}
