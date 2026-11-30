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
import { matchTrack } from '../src/core/matcher.ts';
import {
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

async function loadSinglesFixture(): Promise<SinglesFixture> {
  const filePath = path.join(process.cwd(), 'tests', 'fixtures', 'singles-22.json');
  const raw = await fs.readFile(filePath, 'utf8');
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

test('text normalization strips decorations and splits multi-artist strings', () => {
  assert.equal(stripTitleDecorations('砂の惑星 feat.初音ミク'), '砂の惑星');
  assert.equal(stripTitleDecorations('Re:Re: (Single ver.)'), 'Re:Re:');
  assert.equal(stripTitleDecorations('法螺話 (with Guiano)'), '法螺話');
  assert.equal(stripAlbumDecorations('Tokyo Flash - Single'), 'Tokyo Flash');
  assert.equal(normalizeText('『ユイカ』'), 'ユイカ');
  assert.deepEqual(splitArtists('理芽 with Guiano'), ['理芽 with Guiano', '理芽', 'Guiano']);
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
    assert.ok(result.sameSongAlternates.length >= 1);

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

    if (ft.idx === 13) {
      // Tie-break verification: 0ms official upload beats 1213ms upload at equal metadata score.
      assert.equal(durDiff, 0, 'Track #13 should prefer 0ms exact duration tie-break');
    }
    if (ft.idx === 18) {
      assert.equal(cand.id, 1442021148);
      assert.ok(durDiff <= 5, `Track #18 expected <=5ms diff, got ${durDiff}ms`);
    }
  }

  assert.deepEqual(missingQueries, [], `Unrecorded queries encountered: ${missingQueries.join(', ')}`);
  assert.equal(coveredTotal, 21);
  assert.equal(coveredMatched, 21);
  assert.ok(exactMatched >= 20, `Expected >=20 exact matches, got ${exactMatched}`);
  assert.equal(mismatches, 0);
  // Early exit should keep average query count well below max 4 rounds.
  assert.ok(totalQueries / fixture.tracks.length < 2.2, `Too many queries on average: ${totalQueries}`);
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
      {
        id: 10001,
        name: '夜明けの歌',
        alias: [],
        tns: [],
        artists: [{ id: 1, name: 'Indie Band', alias: [], tns: [] }],
        album: 'First EP',
        durationMs: 215000,
      },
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
      {
        id: 20001,
        name: '日常 (Cover)',
        alias: [],
        tns: [],
        artists: [{ id: 2, name: 'Official髭男dism', alias: [], tns: [] }],
        album: 'Cover Album',
        durationMs: 353340,
      },
      {
        id: 20002,
        name: '日常 (Instrumental)',
        alias: [],
        tns: [],
        artists: [{ id: 2, name: 'Official髭男dism', alias: [], tns: [] }],
        album: '日常',
        durationMs: 353340,
      },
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

test('artist-duration uniqueness guard rejects ambiguous same-artist tracks but allows duplicate uploads', async () => {
  const ambiguousSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      {
        id: 30001,
        name: '曲A',
        alias: [],
        tns: [],
        artists: [{ id: 10, name: 'SameBand', alias: [], tns: [] }],
        album: 'Album One',
        durationMs: 240000,
      },
      {
        id: 30002,
        name: '曲B',
        alias: [],
        tns: [],
        artists: [{ id: 10, name: 'SameBand', alias: [], tns: [] }],
        album: 'Album Two',
        durationMs: 240500,
      },
    ],
    error: null,
  });

  const ambiguous = await matchTrack(
    makeTrack({
      catalogId: null,
      title: 'Unrelated Romanized Title',
      artist: 'SameBand',
      album: 'Other Release',
      durationMs: 240200,
    }),
    { neteaseSearch: ambiguousSearch }
  );
  assert.equal(ambiguous.status, 'unmatched');

  const duplicateUploadSearch: NeteaseSearchFn = async () => ({
    ok: true,
    httpStatus: 200,
    code: 200,
    message: null,
    isRateLimited: false,
    songs: [
      {
        id: 30010,
        name: '夏日狂想',
        alias: [],
        tns: [],
        artists: [{ id: 11, name: 'クレナズム', alias: ['culenasm'], tns: [] }],
        album: 'Single A',
        durationMs: 257409,
      },
      {
        id: 30011,
        name: '夏日狂想',
        alias: [],
        tns: [],
        artists: [{ id: 11, name: 'クレナズム', alias: ['culenasm'], tns: [] }],
        album: 'Album B',
        durationMs: 257409,
      },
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
    { neteaseSearch: duplicateUploadSearch }
  );
  assert.equal(dupRes.status, 'matched');
  assert.equal(dupRes.confidence, 'artist_duration');
  assert.equal(dupRes.sameSongAlternates.length, 2);
});

test('negative cache suppresses repeated misses within TTL and never caches rate-limit errors', async () => {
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
    nowMs: () => fakeNow,
  });
  assert.equal(first.status, 'unmatched');
  assert.equal(first.fromNegativeCache, false);
  const callsAfterFirst = calls;
  assert.ok(callsAfterFirst > 0);

  // Within TTL: 0 network calls
  fakeNow += 30_000;
  const second = await matchTrack(track, {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    nowMs: () => fakeNow,
  });
  assert.equal(second.status, 'unmatched');
  assert.equal(second.fromNegativeCache, true);
  assert.equal(calls, callsAfterFirst);

  // After TTL: retries normally
  fakeNow += 60_000;
  await matchTrack(track, {
    neteaseSearch: emptySearch,
    negativeCache,
    negativeCacheTtlMs: 60_000,
    nowMs: () => fakeNow,
  });
  assert.ok(calls > callsAfterFirst);

  // Transient -460 rate-limit error stops immediately and is NOT negative-cached
  const errCache = new Map<string, NegativeCacheEntry>();
  let rateCalls = 0;
  const rateLimitedSearch: NeteaseSearchFn = async () => {
    rateCalls += 1;
    return {
      ok: false,
      httpStatus: 200,
      code: -460,
      message: 'Cheating',
      isRateLimited: true,
      songs: [],
      error: 'Cheating',
    };
  };
  const errRes = await matchTrack(track, {
    neteaseSearch: rateLimitedSearch,
    negativeCache: errCache,
  });
  assert.equal(errRes.status, 'error');
  assert.equal(rateCalls, 1);
  assert.equal(errCache.size, 0);
});
