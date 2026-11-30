import type {
  CandidateScore,
  CatalogMetaVariant,
  ItunesLookupFn,
  ItunesLookupStatus,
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
  hasCrossScriptTitles,
  normalizeText,
  splitArtists,
  stripAlbumDecorations,
  stripTitleDecorations,
} from './text-normalize.ts';

const DEFAULT_NEGATIVE_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const DEFAULT_MAX_NEGATIVE_CACHE = 300;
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
  const penalty = detectVersionPenalty(sourceTitles, sourceAlbums, cand);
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
  return normalizeText(stripTitleDecorations(cand.name)) || `id:${cand.id}`;
}

function classifyWithPool(
  item: { candidate: NeteaseSongCandidate; score: CandidateScore },
  allScored: Array<{ candidate: NeteaseSongCandidate; score: CandidateScore }>,
  sourceTitles: string[]
): MatchConfidence {
  const { score, candidate } = item;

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
  if (score.artistSim >= 0.9 && score.durDiffMs !== null && score.durDiffMs <= 1500) {
    if (score.albumSim >= 0.8) {
      return 'artist_duration';
    }
    const candTitles = [candidate.name, ...candidate.alias, ...candidate.tns].filter(Boolean);
    if (score.durDiffMs <= 500 && hasCrossScriptTitles(sourceTitles, candTitles)) {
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
      );
      if (distinctTitlesInWindow.size === 1) {
        return 'artist_duration';
      }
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

/**
 * Strict weak ordering (transitive) comparator so sort output is invariant to input order.
 */
function compareStrict(a: RankedCandidate, b: RankedCandidate): number {
  const confDiff = CONFIDENCE_RANK[b.confidence] - CONFIDENCE_RANK[a.confidence];
  if (confDiff !== 0) return confDiff;

  if (b.score.total !== a.score.total) {
    return b.score.total - a.score.total;
  }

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
  const sourceTitles = [...new Set([...variants.map((v) => v.title), track.title].filter(Boolean))];
  const scored = candidates.map((candidate) => ({
    candidate,
    score: scoreCandidate(candidate, track, variants),
  }));

  const ranked: RankedCandidate[] = scored
    .map((item) => ({
      ...item,
      confidence: classifyWithPool(item, scored, sourceTitles),
    }))
    .sort(compareStrict);

  // Within the top confidence tier's SCORE_TIE_BAND, prefer the closest duration match.
  if (ranked.length > 1 && ranked[0].confidence !== 'unmatched') {
    const top = ranked[0];
    const bandBest = ranked
      .filter(
        (item) =>
          item.confidence === top.confidence && top.score.total - item.score.total <= SCORE_TIE_BAND
      )
      .sort((a, b) => {
        const aDur = a.score.durDiffMs ?? Number.MAX_SAFE_INTEGER;
        const bDur = b.score.durDiffMs ?? Number.MAX_SAFE_INTEGER;
        if (aDur !== bDur) return aDur - bDur;
        if (b.score.total !== a.score.total) return b.score.total - a.score.total;
        if (b.score.albumSim !== a.score.albumSim) return b.score.albumSim - a.score.albumSim;
        return a.candidate.id - b.candidate.id;
      })[0];

    if (bandBest && bandBest.candidate.id !== top.candidate.id) {
      const idx = ranked.indexOf(bandBest);
      ranked.splice(idx, 1);
      ranked.unshift(bandBest);
    }
  }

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
  maxNegativeCacheEntries?: number;
  nowMs?: () => number;
}

function isStrongEarlyExit(ranked: ReturnType<typeof rankCandidates>): boolean {
  const sel = ranked.selected;
  if (!sel || sel.confidence !== 'strong') return false;
  return sel.score.total >= 0.88 && (sel.score.durDiffMs === null || sel.score.durDiffMs <= 1500);
}

function pruneNegativeCache(
  cache: Map<string, NegativeCacheEntry>,
  now: number,
  ttlMs: number,
  maxEntries: number
): void {
  for (const [key, entry] of cache.entries()) {
    if (now - entry.cachedAtMs >= ttlMs) {
      cache.delete(key);
    }
  }
  while (cache.size > maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey === undefined) break;
    cache.delete(oldestKey);
  }
}

/**
 * Pure multi-strategy NetEase track matcher.
 * Strategy: optional JP iTunes catalog lookup -> up to 4 controlled NetEase search rounds
 * (with early exit and artist+duration fallback) -> anti-mismatch gate -> bounded negative cache.
 */
export async function matchTrack(
  track: NormalizedTrack,
  deps: MatchTrackDeps
): Promise<MatchResult> {
  const now = (deps.nowMs ?? Date.now)();
  const ttlMs = deps.negativeCacheTtlMs ?? DEFAULT_NEGATIVE_CACHE_TTL_MS;
  const maxNeg = deps.maxNegativeCacheEntries ?? DEFAULT_MAX_NEGATIVE_CACHE;

  const emptyItunesStatus: ItunesLookupStatus = {
    attempted: false,
    ok: false,
    httpStatus: null,
    error: null,
  };

  if (deps.negativeCache) {
    const cached = deps.negativeCache.get(track.trackKey);
    if (cached) {
      if (now - cached.cachedAtMs < ttlMs) {
        return {
          trackKey: track.trackKey,
          status: 'unmatched',
          confidence: 'unmatched',
          versionWarning: null,
          selected: null,
          sameSongAlternates: [],
          topCandidates: [],
          enrichedVariants: [],
          itunesStatus: emptyItunesStatus,
          queriesRun: [],
          rateLimited: false,
          fromNegativeCache: true,
          error: null,
        };
      }
      deps.negativeCache.delete(track.trackKey);
    }
  }

  const enrichedVariants: CatalogMetaVariant[] = [];
  const itunesStatus: ItunesLookupStatus = { ...emptyItunesStatus };
  if (track.catalogId && deps.itunesLookup) {
    itunesStatus.attempted = true;
    try {
      const jpRes = await deps.itunesLookup(track.catalogId, 'JP');
      itunesStatus.httpStatus = jpRes.httpStatus;
      itunesStatus.ok = jpRes.ok && Boolean(jpRes.variant && jpRes.variant.title);
      itunesStatus.error = jpRes.error;
      if (jpRes.ok && jpRes.variant && jpRes.variant.title) {
        enrichedVariants.push(jpRes.variant);
      }
    } catch (err) {
      itunesStatus.error = err instanceof Error ? err.message : String(err);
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

  // Up to 3 core rounds: enriched -> source -> primary title-only
  if (jp) {
    addPlanned('enriched', `${primaryTitle} ${primaryArtist}`, 10);
  }
  addPlanned('source', `${sourceCleanTitle} ${sourceArtist}`, 10);
  addPlanned('title_only', primaryTitle, 10);

  const candidateMap = new Map<number, NeteaseSongCandidate>();
  const queriesRun: QueryTrace[] = [];
  let hadTransientError = false;
  let rateLimited = false;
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
        httpStatus: res.httpStatus,
        code: res.code,
        isRateLimited: res.isRateLimited,
        resultCount: res.songs.length,
        error: res.error ?? (res.isRateLimited ? `NetEase rate limit (${res.code ?? res.httpStatus})` : null),
      });
      if (!res.ok) {
        hadTransientError = true;
        if (res.isRateLimited) rateLimited = true;
        lastError = res.error ?? res.message ?? `NetEase error (HTTP ${res.httpStatus}, code ${res.code})`;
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
        httpStatus: null,
        code: null,
        isRateLimited: false,
        resultCount: 0,
        error: msg,
      });
    }
  }

  for (const q of plannedQueries) {
    await executeQuery(q.reason, q.keyword, q.limit);
    if (rateLimited || hadTransientError) {
      // Stop immediately on rate-limit (-460, 405, HTTP 429) or unreachable/timeout errors.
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
        itunesStatus,
        queriesRun,
        rateLimited: false,
        fromNegativeCache: false,
        error: null,
      };
    }
  }

  // Round 4: artist-level rescue when core rounds did not achieve a tight match.
  let ranked = rankCandidates([...candidateMap.values()], track, enrichedVariants);
  const refDurationMs = track.durationMs > 0 ? track.durationMs : jp?.durationMs ?? 0;
  const needsArtistFallback =
    !hadTransientError &&
    !rateLimited &&
    ranked.confidence !== 'strong' &&
    ranked.confidence !== 'artist_duration' &&
    refDurationMs > 0 &&
    Boolean(primaryArtist);

  if (needsArtistFallback) {
    if (!seenKeywords.has(primaryArtist.toLowerCase())) {
      seenKeywords.add(primaryArtist.toLowerCase());
      await executeQuery('artist_fallback', primaryArtist, 30);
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
      itunesStatus,
      queriesRun,
      rateLimited,
      fromNegativeCache: false,
      error: null,
    };
  }

  if (hadTransientError) {
    return {
      trackKey: track.trackKey,
      status: 'error',
      confidence: 'unmatched',
      versionWarning: null,
      selected: null,
      sameSongAlternates: [],
      topCandidates: ranked.topCandidates,
      enrichedVariants,
      itunesStatus,
      queriesRun,
      rateLimited,
      fromNegativeCache: false,
      error: lastError,
    };
  }

  // Cache definitive misses (never cache transient network or rate-limit errors).
  if (deps.negativeCache) {
    deps.negativeCache.set(track.trackKey, {
      cachedAtMs: now,
      reason: 'no_confident_match',
    });
    pruneNegativeCache(deps.negativeCache, now, ttlMs, maxNeg);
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
    itunesStatus,
    queriesRun,
    rateLimited: false,
    fromNegativeCache: false,
    error: null,
  };
}
