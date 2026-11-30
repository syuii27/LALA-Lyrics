import type {
  CandidateScore,
  CatalogMetaVariant,
  ItunesLookupFn,
  MatchConfidence,
  MatchResult,
  NegativeCacheEntry,
  NeteaseSearchFn,
  NeteaseSongCandidate,
  NormalizedTrack,
  QueryTrace,
  RankedCandidate,
} from './types.ts';
import {
  bestSimilarity,
  detectVersionPenalty,
  normalizeText,
  splitArtists,
  stripAlbumDecorations,
  stripTitleDecorations,
} from './text-normalize.ts';

const DEFAULT_NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const SCORE_TIE_BAND = 0.03;

const CONFIDENCE_RANK: Record<MatchConfidence, number> = {
  strong: 3,
  artist_duration: 2,
  version_warning: 1,
  unmatched: 0,
};

function round3(n: number): number {
  return Number(n.toFixed(3));
}

function durationScore(durDiffMs: number | null): number {
  if (durDiffMs === null) return 0.5;
  if (durDiffMs <= 1500) return 1.0;
  if (durDiffMs <= 3500) return 0.85;
  if (durDiffMs <= 6000) return 0.5;
  if (durDiffMs <= 12000) return 0.15;
  return -0.35;
}

export function scoreCandidate(
  cand: NeteaseSongCandidate,
  track: NormalizedTrack,
  variants: CatalogMetaVariant[]
): CandidateScore {
  const sourceTitles = [...new Set([...variants.map((v) => v.title), track.title].filter(Boolean))];
  const sourceArtists = [
    ...new Set([...variants.map((v) => v.artist), track.artist].flatMap(splitArtists)),
  ];
  const sourceAlbums = [...new Set([...variants.map((v) => v.album), track.album].filter(Boolean))];

  const candTitles = [cand.name, ...cand.alias, ...cand.tns].filter(Boolean);
  const candArtists = cand.artists
    .flatMap((a) => [a.name, ...a.alias, ...a.tns])
    .flatMap(splitArtists);
  const candAlbums = cand.album ? [cand.album] : [];

  const titleSim = bestSimilarity(sourceTitles, candTitles, stripTitleDecorations);
  const artistSim = bestSimilarity(sourceArtists, candArtists);
  const albumSim = bestSimilarity(sourceAlbums, candAlbums, stripAlbumDecorations);

  const refDurationMs =
    track.durationMs > 0 ? track.durationMs : variants.find((v) => v.durationMs > 0)?.durationMs ?? 0;
  const durDiffMs =
    refDurationMs > 0 && cand.durationMs > 0 ? Math.abs(cand.durationMs - refDurationMs) : null;
  const durScore = durationScore(durDiffMs);
  const penalty = detectVersionPenalty(sourceTitles, cand);
  const albumBonus = albumSim >= 0.85 ? 0.04 : 0;

  const total = titleSim * 0.48 + artistSim * 0.27 + durScore * 0.25 + albumBonus - penalty;

  return {
    total: round3(total),
    titleSim: round3(titleSim),
    artistSim: round3(artistSim),
    albumSim: round3(albumSim),
    durDiffMs,
    durScore: round3(durScore),
    penalty,
  };
}

function canonicalTitleKey(cand: NeteaseSongCandidate): string {
  return normalizeText(stripTitleDecorations(cand.name));
}

function classifyWithPool(
  item: { candidate: NeteaseSongCandidate; score: CandidateScore },
  allScored: Array<{ candidate: NeteaseSongCandidate; score: CandidateScore }>
): MatchConfidence {
  const { score } = item;

  // Hard anti-mismatch floor: never auto-match penalized versions or unrelated artists.
  if (score.penalty > 0 || score.artistSim < 0.35) {
    return 'unmatched';
  }

  // Gate 1: standard strong metadata + duration match.
  if (
    score.titleSim >= 0.6 &&
    score.artistSim >= 0.5 &&
    (score.durDiffMs === null || score.durDiffMs <= 3500)
  ) {
    return 'strong';
  }

  // Gate 2: cross-language title rescue (exact artist + tight duration window).
  // Requires either album match or uniqueness of the normalized song title within +-1.5s
  // so two distinct tracks by the same artist with coincidentally similar length are rejected.
  if (score.artistSim >= 0.9 && score.durDiffMs !== null && score.durDiffMs <= 1500) {
    if (score.albumSim >= 0.8) {
      return 'artist_duration';
    }
    const distinctTitlesInWindow = new Set(
      allScored
        .filter(
          (x) =>
            x.score.penalty === 0 &&
            x.score.artistSim >= 0.9 &&
            x.score.durDiffMs !== null &&
            x.score.durDiffMs <= 1500
        )
        .map((x) => canonicalTitleKey(x.candidate))
        .filter(Boolean)
    );
    if (distinctTitlesInWindow.size === 1) {
      return 'artist_duration';
    }
  }

  // Gate 3: same song with known version duration difference (e.g. single vs album cut).
  if (
    score.titleSim >= 0.95 &&
    score.artistSim >= 0.9 &&
    score.durDiffMs !== null &&
    score.durDiffMs <= 20000
  ) {
    return 'version_warning';
  }

  return 'unmatched';
}

function compareRanked(a: RankedCandidate, b: RankedCandidate): number {
  const confDiff = CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence];
  if (confDiff !== 0) return confDiff;

  const scoreDiff = b.score.total - a.score.total;
  if (Math.abs(scoreDiff) > SCORE_TIE_BAND) {
    return scoreDiff;
  }

  // Within the tie band, prefer closer duration so exact versions beat near-identical duplicates.
  const aDur = a.score.durDiffMs ?? Number.MAX_SAFE_INTEGER;
  const bDur = b.score.durDiffMs ?? Number.MAX_SAFE_INTEGER;
  if (aDur !== bDur) {
    return aDur - bDur;
  }

  if (b.score.albumSim !== a.score.albumSim) {
    return b.score.albumSim - a.score.albumSim;
  }

  return a.candidate.id - b.candidate.id;
}

export function rankCandidates(
  candidates: NeteaseSongCandidate[],
  track: NormalizedTrack,
  variants: CatalogMetaVariant[]
): {
  selected: RankedCandidate | null;
  confidence: MatchConfidence;
  versionWarning: 'duration_mismatch' | null;
  sameSongAlternates: RankedCandidate[];
  topCandidates: RankedCandidate[];
} {
  const scored = candidates.map((candidate) => ({
    candidate,
    score: scoreCandidate(candidate, track, variants),
  }));

  const ranked: RankedCandidate[] = scored
    .map((item) => ({
      ...item,
      confidence: classifyWithPool(item, scored),
    }))
    .sort(compareRanked);

  const top = ranked[0] ?? null;
  const selected = top && top.confidence !== 'unmatched' ? top : null;
  const confidence: MatchConfidence = selected ? selected.confidence : 'unmatched';
  const versionWarning = confidence === 'version_warning' ? 'duration_mismatch' : null;

  let sameSongAlternates: RankedCandidate[] = [];
  if (selected) {
    const selectedTitleKey = canonicalTitleKey(selected.candidate);
    sameSongAlternates = ranked
      .filter(
        (r) =>
          r.confidence !== 'unmatched' &&
          canonicalTitleKey(r.candidate) === selectedTitleKey
      )
      .slice(0, 3);
  }

  return {
    selected,
    confidence,
    versionWarning,
    sameSongAlternates,
    topCandidates: ranked.slice(0, 5),
  };
}

export interface MatchTrackDeps {
  itunesLookup?: ItunesLookupFn;
  neteaseSearch: NeteaseSearchFn;
  negativeCache?: Map<string, NegativeCacheEntry>;
  negativeCacheTtlMs?: number;
  nowMs?: () => number;
}

function isStrongEarlyExit(ranked: ReturnType<typeof rankCandidates>): boolean {
  const sel = ranked.selected;
  if (!sel || sel.confidence !== 'strong') return false;
  return sel.score.total >= 0.88 && (sel.score.durDiffMs === null || sel.score.durDiffMs <= 1500);
}

/**
 * Pure multi-strategy NetEase track matcher.
 * Strategy: optional JP iTunes catalog lookup -> up to 4 controlled NetEase search rounds
 * (with early exit and artist+duration fallback) -> anti-mismatch gate -> negative result cache.
 */
export async function matchTrack(
  track: NormalizedTrack,
  deps: MatchTrackDeps
): Promise<MatchResult> {
  const now = (deps.nowMs ?? Date.now)();
  const ttlMs = deps.negativeCacheTtlMs ?? DEFAULT_NEGATIVE_CACHE_TTL_MS;

  if (deps.negativeCache) {
    const cached = deps.negativeCache.get(track.trackKey);
    if (cached && now - cached.cachedAtMs < ttlMs) {
      return {
        trackKey: track.trackKey,
        status: 'unmatched',
        confidence: 'unmatched',
        versionWarning: null,
        selected: null,
        sameSongAlternates: [],
        topCandidates: [],
        enrichedVariants: [],
        queriesRun: [],
        fromNegativeCache: true,
        error: null,
      };
    }
  }

  const enrichedVariants: CatalogMetaVariant[] = [];
  if (track.catalogId && deps.itunesLookup) {
    try {
      const jpRes = await deps.itunesLookup(track.catalogId, 'JP');
      if (jpRes.ok && jpRes.variant && jpRes.variant.title) {
        enrichedVariants.push(jpRes.variant);
      }
    } catch {
      // Non-fatal: continue with source metadata when iTunes lookup fails.
    }
  }

  const jp = enrichedVariants[0] ?? null;
  const primaryTitle = stripTitleDecorations(jp?.title || track.title);
  const primaryArtist = (jp?.artist || track.artist).trim();
  const sourceCleanTitle = stripTitleDecorations(track.title);
  const sourceArtist = track.artist.trim();

  const plannedQueries: Array<{
    reason: QueryTrace['reason'];
    keyword: string;
    limit: number;
  }> = [];
  const seenKeywords = new Set<string>();
  const addPlanned = (reason: QueryTrace['reason'], keyword: string, limit: number) => {
    const clean = keyword.replace(/\s+/g, ' ').trim();
    if (!clean) return;
    const key = clean.toLowerCase();
    if (seenKeywords.has(key)) return;
    seenKeywords.add(key);
    plannedQueries.push({ reason, keyword: clean, limit });
  };

  // Rounds 1-3: enriched -> source -> title-only
  if (jp) {
    addPlanned('enriched', `${primaryTitle} ${primaryArtist}`, 10);
  }
  addPlanned('source', `${sourceCleanTitle} ${sourceArtist}`, 10);
  addPlanned('title_only', primaryTitle, 10);
  if (sourceCleanTitle && sourceCleanTitle.toLowerCase() !== primaryTitle.toLowerCase()) {
    addPlanned('title_only', sourceCleanTitle, 10);
  }

  const candidateMap = new Map<number, NeteaseSongCandidate>();
  const queriesRun: QueryTrace[] = [];
  let hadTransientError = false;
  let lastError: string | null = null;
  let roundNum = 0;

  async function executeQuery(
    reason: QueryTrace['reason'],
    keyword: string,
    limit: number
  ): Promise<void> {
    roundNum += 1;
    try {
      const res = await deps.neteaseSearch(keyword, limit);
      queriesRun.push({
        round: roundNum,
        reason,
        keyword,
        limit,
        ok: res.ok,
        code: res.code,
        resultCount: res.songs.length,
        error: res.error ?? (res.isRateLimited ? `NetEase rate limit (${res.code})` : null),
      });
      if (!res.ok) {
        hadTransientError = true;
        lastError = res.error ?? res.message ?? `NetEase code ${res.code ?? 'unknown'}`;
        return;
      }
      for (const song of res.songs) {
        if (!candidateMap.has(song.id)) {
          candidateMap.set(song.id, song);
        }
      }
    } catch (err) {
      hadTransientError = true;
      const msg = err instanceof Error ? err.message : String(err);
      lastError = msg;
      queriesRun.push({
        round: roundNum,
        reason,
        keyword,
        limit,
        ok: false,
        code: null,
        resultCount: 0,
        error: msg,
      });
    }
  }

  for (const q of plannedQueries.slice(0, 3)) {
    await executeQuery(q.reason, q.keyword, q.limit);
    if (hadTransientError && queriesRun[queriesRun.length - 1]?.code === -460) {
      // Stop immediately on NetEase anti-bot code to avoid hammering the endpoint.
      break;
    }
    const interim = rankCandidates([...candidateMap.values()], track, enrichedVariants);
    if (isStrongEarlyExit(interim)) {
      return {
        trackKey: track.trackKey,
        status: 'matched',
        confidence: interim.confidence,
        versionWarning: interim.versionWarning,
        selected: interim.selected,
        sameSongAlternates: interim.sameSongAlternates,
        topCandidates: interim.topCandidates,
        enrichedVariants,
        queriesRun,
        fromNegativeCache: false,
        error: null,
      };
    }
  }

  // Round 4: artist-level rescue when Rounds 1-3 did not achieve a tight match.
  let ranked = rankCandidates([...candidateMap.values()], track, enrichedVariants);
  const needsArtistFallback =
    !hadTransientError &&
    ranked.confidence !== 'strong' &&
    ranked.confidence !== 'artist_duration' &&
    track.durationMs > 0 &&
    Boolean(primaryArtist);

  if (needsArtistFallback) {
    const artistKeyword = primaryArtist;
    if (!seenKeywords.has(artistKeyword.toLowerCase())) {
      seenKeywords.add(artistKeyword.toLowerCase());
      await executeQuery('artist_fallback', artistKeyword, 30);
      ranked = rankCandidates([...candidateMap.values()], track, enrichedVariants);
    }
  }

  if (ranked.selected) {
    return {
      trackKey: track.trackKey,
      status: 'matched',
      confidence: ranked.confidence,
      versionWarning: ranked.versionWarning,
      selected: ranked.selected,
      sameSongAlternates: ranked.sameSongAlternates,
      topCandidates: ranked.topCandidates,
      enrichedVariants,
      queriesRun,
      fromNegativeCache: false,
      error: null,
    };
  }

  if (hadTransientError && candidateMap.size === 0) {
    return {
      trackKey: track.trackKey,
      status: 'error',
      confidence: 'unmatched',
      versionWarning: null,
      selected: null,
      sameSongAlternates: [],
      topCandidates: [],
      enrichedVariants,
      queriesRun,
      fromNegativeCache: false,
      error: lastError,
    };
  }

  // Cache definitive misses (never cache transient network or rate-limit errors).
  if (!hadTransientError && deps.negativeCache) {
    deps.negativeCache.set(track.trackKey, {
      cachedAtMs: now,
      reason: 'no_confident_match',
    });
  }

  return {
    trackKey: track.trackKey,
    status: 'unmatched',
    confidence: 'unmatched',
    versionWarning: null,
    selected: null,
    sameSongAlternates: [],
    topCandidates: ranked.topCandidates,
    enrichedVariants,
    queriesRun,
    fromNegativeCache: false,
    error: hadTransientError ? lastError : null,
  };
}
