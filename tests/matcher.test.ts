import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ItunesLookupFn,
  NegativeCacheEntry,
  NeteaseSearchFn,
  NeteaseSongCandidate,
  NormalizedTrack,
} from '../src/core/types.ts';
import { matchTrack, rankCandidates } from '../src/core/matcher.ts';
import {
  detectVersionPenalty,
  diceSimilarity,
  hasCrossScriptTitles,
  normalizeText,
  splitArtists,
  stripAlbumDecorations,
  stripTitleDecorations,
} from '../src/core/text-normalize.ts';

interface FixtureTrack {
  idx: number;
  catalogId: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  expectedNeteaseAvailable: boolean;
  expectedTitlePattern: string | null;
  expectedArtistPattern: string | null;
  expectedClass: 'exact' | 'version_warning' | 'unmatched';
}

interface SinglesFixture {
  tracks: FixtureTrack[];
  itunesJp: Record<
    string,
    { title: string; artist: string; album: string; durationMs: number }
  >;
  neteaseSearch: Record<string, { code: number; songs: NeteaseSongCandidate[] }>;
}

const FIXTURE_PATH = path.resolve(import.meta.dirname, 'fixtures', 'singles-22.json');

async function loadSinglesFixture(): Promise<SinglesFixture> {
  const raw = await fs.readFile(FIXTURE_PATH, 'utf8');
  return JSON.parse(raw) as SinglesFixture;
}

function makeTrack(overrides: Partial<NormalizedTrack>): NormalizedTrack {
  return {
    trackKey: 'catalog:000000',
    catalogId: '000000',
    catalogIdSource: 'playParams.catalogId',
    libraryId: null,
    isLibrary: false,
    title: 'Sample',
    artist: 'Artist',
    album: 'Sample - Single',
    durationMs: 200000,
    ...overrides,
  };
}

function makeCandidate(overrides: Partial<NeteaseSongCandidate>): NeteaseSongCandidate {
  return {
    id: 1,
    name: 'Sample',
    alias: [],
    tns: [],
    artists: [{ id: 1, name: 'Artist', alias: [], tns: [] }],
    album: 'Sample',
    durationMs: 200000,
    ...overrides,
  };
}

test('text normalization preserves normal words, strips decorations, splits artists including commas, and guards single chars', () => {
  assert.equal(stripTitleDecorations('砂の惑星 feat.初音ミク'), '砂の惑星');
  assert.equal(stripTitleDecorations('Re:Re: (Single ver.)'), 'Re:Re:');
  assert.equal(stripTitleDecorations('Song (Live)'), 'Song');
  assert.equal(stripTitleDecorations('Song (ver.)'), 'Song');
  assert.equal(stripTitleDecorations('Song (ver)'), 'Song');
  assert.equal(stripTitleDecorations('法螺話 (with Guiano)'), '法螺話');
  assert.equal(stripTitleDecorations('The Feather'), 'The Feather');
  assert.equal(stripTitleDecorations('Double Feature'), 'Double Feature');
  assert.equal(stripTitleDecorations('Song (Vertigo)'), 'Song (Vertigo)');
  assert.equal(stripTitleDecorations('Song (Lives)'), 'Song (Lives)');
  assert.equal(hasCrossScriptTitles(['Spring Thief', '春泥棒'], ['思想犯']), false);
  assert.equal(hasCrossScriptTitles(['Spring Thief'], ['春泥棒']), true);
  assert.equal(stripAlbumDecorations('Tokyo Flash - Single'), 'Tokyo Flash');
  assert.equal(normalizeText('『ユイカ』'), 'ユイカ');
  assert.deepEqual(splitArtists('理芽 with Guiano'), ['理芽 with Guiano', '理芽', 'Guiano']);
  assert.deepEqual(splitArtists('Artist A feat. Artist B'), [
    'Artist A feat. Artist B',
    'Artist A',
    'Artist B',
  ]);
  assert.deepEqual(splitArtists('A, B & C'), ['A, B & C', 'A', 'B', 'C']);
  assert.equal(diceSimilarity('A', 'Marigold'), 0);
  assert.equal(diceSimilarity('A', 'a'), 1);
});

test('version penalty avoids studio album false positives while catching Japanese cover tags', () => {
  const mixedNuts = makeCandidate({
    name: 'ミックスナッツ',
    alias: ['Mixed Nuts'],
    album: 'Mixed Nuts EP',
  });
  assert.equal(detectVersionPenalty(['ミックスナッツ'], ['Mixed Nuts - EP'], mixedNuts), 0);

  const loveLive = makeCandidate({
    name: 'Snow halation',
    alias: ['Love Live!'],
    album: 'Love Live! Best',
  });
  assert.equal(detectVersionPenalty(['Snow halation'], ['Snow halation - Single'], loveLive), 0);

  const pianoMan = makeCandidate({
    name: 'Captain Jack',
    album: 'Piano Man',
  });
  assert.equal(detectVersionPenalty(['Captain Jack'], ['Piano Man'], pianoMan), 0);

  const jpCover = makeCandidate({
    name: '劇場愛歌 (カバー)',
    album: 'Cover Collection',
  });
  assert.ok(detectVersionPenalty(['劇場愛歌'], ['劇場愛歌 - Single'], jpCover) >= 0.35);
});

test('22-track Singles offline regression meets 21/21 covered hits, >=20/21 exact, 0/22 mismatches', async () => {
  const fixture = await loadSinglesFixture();
  const missingQueries: string[] = [];

  const itunesLookup: ItunesLookupFn = async (catalogId, country) => {
    const entry = country.toUpperCase() === 'JP' ? fixture.itunesJp[catalogId] ?? null : null;
    return {
      ok: true,
      httpStatus: 200,
      variant: entry ? { storefront: 'JP', ...entry } : null,
      error: null,
    };
  };

  const neteaseSearch: NeteaseSearchFn = async (keyword, limit) => {
    const rec = fixture.neteaseSearch[keyword];
    if (!rec) {
      missingQueries.push(keyword);
      return {
        ok: true,
        httpStatus: 200,
        code: 200,
        message: null,
        isRateLimited: false,
        songs: [],
        error: null,
      };
    }
    return {
      ok: true,
      httpStatus: 200,
      code: rec.code,
      message: null,
      isRateLimited: false,
      songs: rec.songs.slice(0, limit),
      error: null,
    };
  };

  let coveredTotal = 0;
  let coveredMatched = 0;
  let exactMatched = 0;
  let mismatches = 0;
  let totalQueries = 0;

  for (const ft of fixture.tracks) {
    const track = makeTrack({
      trackKey: `catalog:${ft.catalogId}`,
      catalogId: ft.catalogId,
      title: ft.title,
      artist: ft.artist,
      album: ft.album,
      durationMs: ft.durationMs,
    });

    const result = await matchTrack(track, { itunesLookup, neteaseSearch });
    totalQueries += result.queriesRun.length;

    if (!ft.expectedNeteaseAvailable) {
      if (result.status !== 'unmatched' || result.selected !== null) {
        mismatches += 1;
      }
      assert.equal(
        result.status,
        'unmatched',
        `Track #${ft.idx} (${ft.title}) should be unmatched, got ${result.selected?.candidate.name}`
      );
      continue;
    }

    coveredTotal += 1;
    assert.equal(
      result.status,
      'matched',
      `Track #${ft.idx} (${ft.title} / ${ft.artist}) failed to match; queries=${JSON.stringify(result.queriesRun.map((q) => q.keyword))}`
    );
    assert.ok(result.selected, `Track #${ft.idx} missing selected candidate`);

    const cand = result.selected.candidate;
    const candArtists = cand.artists.map((a) => a.name).join('/');
    const titleOk = new RegExp(ft.expectedTitlePattern!, 'i').test(cand.name);
    const artistOk = new RegExp(ft.expectedArtistPattern!, 'i').test(candArtists);

    if (!titleOk || !artistOk) {
      mismatches += 1;
    }
    assert.ok(titleOk, `Track #${ft.idx} title mismatch: got "${cand.name}", expected /${ft.expectedTitlePattern}/`);
    assert.ok(artistOk, `Track #${ft.idx} artist mismatch: got "${candArtists}", expected /${ft.expectedArtistPattern}/`);

    coveredMatched += 1;
    const durDiff = result.selected.score.durDiffMs ?? Number.MAX_SAFE_INTEGER;
    if (ft.expectedClass === 'exact') {
      assert.ok(
        durDiff <= 2000,
        `Track #${ft.idx} (${cand.name}) expected <=2000ms diff, got ${durDiff}ms`
      );
      exactMatched += 1;
    } else if (ft.expectedClass === 'version_warning') {
      assert.equal(result.confidence, 'version_warning');
      assert.equal(result.versionWarning, 'duration_mismatch');
    }
  }

  assert.deepEqual(missingQueries, [], `Unrecorded queries encountered: ${missingQueries.join(', ')}`);
  assert.equal(coveredTotal, 21);
  assert.equal(coveredMatched, 21);
  assert.ok(exactMatched >= 20, `Expected >=20 exact matches, got ${exactMatched}`);
  assert.equal(mismatches, 0);
  assert.ok(totalQueries / fixture.tracks.length < 2.2, `Too many queries on average: ${totalQueries}`);
});

test('rankCandidates ordering is invariant across candidate permutations', () => {
  const track = makeTrack({
    title: 'Sample Song',
    artist: 'Band X',
    album: 'Target Album',
    durationMs: 200000,
  });
  const c1 = makeCandidate({ id: 1, name: 'Sample Song', artists: [{ id: 1, name: 'Band X', alias: [], tns: [] }], album: 'Target Album', durationMs: 201600 });
  const c2 = makeCandidate({ id: 2, name: 'Sample Song', artists: [{ id: 1, name: 'Band X', alias: [], tns: [] }], album: 'Other Album', durationMs: 200500 });
  const c3 = makeCandidate({ id: 3, name: 'Sample Song (Single ver.)', artists: [{ id: 1, name: 'Band X', alias: [], tns: [] }], album: 'Another', durationMs: 200000 });

  const perms = [
    [c1, c2, c3],
    [c1, c3, c2],
    [c2, c1, c3],
    [c2, c3, c1],
    [c3, c1, c2],
    [c3, c2, c1],
  ];
  const winners = new Set(perms.map((p) => rankCandidates(p, track, []).selected?.candidate.id));
  assert.equal(winners.size, 1, `Expected deterministic winner across permutations, got ${[...winners]}`);
});

test('skips iTunes lookup for uploaded library tracks without catalogId', async () => {
  let lookupCalls = 0;
  const itunesLookup: ItunesLookupFn = async () => {
    lookupCalls += 1;
    return { ok: true, httpStatus: 200, variant: null, error: null };
  };
  const neteaseSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      makeCandidate({
        id: 10001,
        name: '夜明けの歌',
        artists: [{ id: 1, name: 'Indie Band', alias: [], tns: [] }],
        album: 'First EP',
        durationMs: 215000,
      }),
    ],
    error: null,
  });

  const res = await matchTrack(
    makeTrack({
      trackKey: 'library:i.uploaded1',
      catalogId: null,
      catalogIdSource: 'none',
      libraryId: 'i.uploaded1',
      isLibrary: true,
      title: '夜明けの歌',
      artist: 'Indie Band',
      durationMs: 215200,
    }),
    { itunesLookup, neteaseSearch }
  );

  assert.equal(lookupCalls, 0);
  assert.equal(res.status, 'matched');
  assert.equal(res.selected?.candidate.id, 10001);
});

test('rejects cover and instrumental candidates unless source title shares the tag', async () => {
  const neteaseSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      makeCandidate({
        id: 20001,
        name: '日常 (Cover)',
        artists: [{ id: 2, name: 'Official髭男dism', alias: [], tns: [] }],
        album: 'Cover Album',
        durationMs: 353340,
      }),
      makeCandidate({
        id: 20002,
        name: '日常 (Instrumental)',
        artists: [{ id: 2, name: 'Official髭男dism', alias: [], tns: [] }],
        album: '日常',
        durationMs: 353340,
      }),
    ],
    error: null,
  });

  const studioRes = await matchTrack(
    makeTrack({
      catalogId: null,
      title: '日常',
      artist: 'Official髭男dism',
      durationMs: 353340,
    }),
    { neteaseSearch }
  );
  assert.equal(studioRes.status, 'unmatched');

  const instRes = await matchTrack(
    makeTrack({
      catalogId: null,
      title: '日常 (Instrumental)',
      artist: 'Official髭男dism',
      durationMs: 353340,
    }),
    { neteaseSearch }
  );
  assert.equal(instRes.status, 'matched');
  assert.equal(instRes.selected?.candidate.id, 20002);
});

test('Gate 2 blocks same-script prolific artist collisions and ambiguous cross-script tracks, while allowing unique cross-script duplicates', async () => {
  // Same-script unrelated track within 1200ms must be rejected (no album match).
  const sameScriptSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      makeCandidate({
        id: 30000,
        name: '全然違う曲',
        artists: [{ id: 10, name: 'ProlificBand', alias: [], tns: [] }],
        album: 'Other Album',
        durationMs: 241000,
      }),
    ],
    error: null,
  });
  const sameScript = await matchTrack(
    makeTrack({
      catalogId: null,
      title: '未収録の曲',
      artist: 'ProlificBand',
      album: 'Unreleased Single',
      durationMs: 240200,
    }),
    { neteaseSearch: sameScriptSearch }
  );
  assert.equal(sameScript.status, 'unmatched');

  // Two distinct songs in window -> ambiguous -> rejected
  const ambiguousSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      makeCandidate({
        id: 30001,
        name: '曲A',
        artists: [{ id: 10, name: 'SameBand', alias: [], tns: [] }],
        album: 'Album One',
        durationMs: 240000,
      }),
      makeCandidate({
        id: 30002,
        name: '曲B',
        artists: [{ id: 10, name: 'SameBand', alias: [], tns: [] }],
        album: 'Album Two',
        durationMs: 240400,
      }),
    ],
    error: null,
  });
  const ambiguous = await matchTrack(
    makeTrack({
      catalogId: null,
      title: 'Romanized Song',
      artist: 'SameBand',
      album: 'Other Release',
      durationMs: 240200,
    }),
    { neteaseSearch: ambiguousSearch }
  );
  assert.equal(ambiguous.status, 'unmatched');

  // Duplicate uploads of the same cross-script song within 500ms -> matched
  const dupSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      makeCandidate({
        id: 30010,
        name: '夏日狂想',
        artists: [{ id: 11, name: 'クレナズム', alias: ['culenasm'], tns: [] }],
        album: 'Single A',
        durationMs: 257409,
      }),
      makeCandidate({
        id: 30011,
        name: '夏日狂想',
        artists: [{ id: 11, name: 'クレナズム', alias: ['culenasm'], tns: [] }],
        album: 'Album B',
        durationMs: 257409,
      }),
    ],
    error: null,
  });
  const dupRes = await matchTrack(
    makeTrack({
      catalogId: null,
      title: 'kajitsukyoso',
      artist: 'culenasm',
      album: 'kajitsukyoso - Single',
      durationMs: 257409,
    }),
    { neteaseSearch: dupSearch }
  );
  assert.equal(dupRes.status, 'matched');
  assert.equal(dupRes.confidence, 'artist_duration');
  assert.equal(dupRes.sameSongAlternates.length, 2);
});

test('negative cache enforces TTL and max size, and rate-limit / partial-failure errors are never negative-cached', async () => {
  const negativeCache = new Map<string, NegativeCacheEntry>();
  let calls = 0;
  const emptySearch: NeteaseSearchFn = async () => {
    calls += 1;
    return {
      ok: true,
      httpStatus: 200,
      code: 200,
      message: null,
      isRateLimited: false,
      songs: [],
      error: null,
    };
  };

  let fakeNow = 1_000_000;
  const track = makeTrack({
    trackKey: 'catalog:999999',
    catalogId: null,
    title: 'Nonexistent Song',
    artist: 'Unknown',
  });

  const first = await matchTrack(track, {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    maxNegativeCacheEntries: 2,
    nowMs: () => fakeNow,
  });
  assert.equal(first.status, 'unmatched');
  const callsAfterFirst = calls;

  fakeNow += 30_000;
  const second = await matchTrack(track, {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    maxNegativeCacheEntries: 2,
    nowMs: () => fakeNow,
  });
  assert.equal(second.fromNegativeCache, true);
  assert.equal(calls, callsAfterFirst);

  // Add two more distinct misses -> cache cap of 2 evicts oldest entry
  await matchTrack(makeTrack({ trackKey: 'catalog:999998', catalogId: null, title: 'Miss 2', artist: 'U' }), {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    maxNegativeCacheEntries: 2,
    nowMs: () => fakeNow,
  });
  await matchTrack(makeTrack({ trackKey: 'catalog:999997', catalogId: null, title: 'Miss 3', artist: 'U' }), {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    maxNegativeCacheEntries: 2,
    nowMs: () => fakeNow,
  });
  assert.equal(negativeCache.size, 2);
  assert.equal(negativeCache.has('catalog:999999'), false);

  // Round 1 returns unrelated song, Round 2 hits HTTP 429 -> must stop and return status='error', not cached
  const errCache = new Map<string, NegativeCacheEntry>();
  let round = 0;
  const partialRateLimit: NeteaseSearchFn = async () => {
    round += 1;
    if (round === 1) {
      return {
        ok: true,
        httpStatus: 200,
        code: 200,
        message: null,
        isRateLimited: false,
        songs: [makeCandidate({ id: 555, name: 'Unrelated', artists: [{ id: 9, name: 'Nobody', alias: [], tns: [] }] })],
        error: null,
      };
    }
    return {
      ok: false,
      httpStatus: 429,
      code: null,
      message: null,
      isRateLimited: true,
      songs: [],
      error: 'HTTP 429',
    };
  };
  const errRes = await matchTrack(track, {
    neteaseSearch: partialRateLimit,
    negativeCache: errCache,
  });
  assert.equal(errRes.status, 'error');
  assert.equal(errRes.rateLimited, true);
  assert.equal(round, 2);
  assert.equal(errCache.size, 0);

  // Round 1 timeout/unreachable error must abort immediately without running Rounds 2-4
  let timeoutRounds = 0;
  const timeoutSearch: NeteaseSearchFn = async () => {
    timeoutRounds += 1;
    return {
      ok: false,
      httpStatus: null,
      code: null,
      message: null,
      isRateLimited: false,
      songs: [],
      error: 'The operation was aborted due to timeout',
    };
  };
  const timeoutRes = await matchTrack(
    makeTrack({ trackKey: 'catalog:timeout1', catalogId: null, title: 'Timeout Song', artist: 'Artist X' }),
    { neteaseSearch: timeoutSearch, negativeCache: errCache }
  );
  assert.equal(timeoutRes.status, 'error');
  assert.equal(timeoutRes.rateLimited, false);
  assert.equal(timeoutRounds, 1);
  assert.equal(errCache.size, 0);
});
