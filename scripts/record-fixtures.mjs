import fs from 'node:fs/promises';
import path from 'node:path';
import { stripTitleDecorations } from '../src/core/text-normalize.ts';

/**
 * Reproducible offline fixture recorder for the 22-track "Singles" benchmark playlist.
 * Usage (requires network access):
 *   node scripts/record-fixtures.mjs          # incrementally fill missing queries
 *   node scripts/record-fixtures.mjs --fresh  # re-record all queries from scratch
 * Queries iTunes JP lookup (1 batch call) and NetEase /api/cloudsearch/pc (paced) and writes
 * sanitized minimal JSON into tests/fixtures/singles-22.json for deterministic offline tests.
 */
const ROOT = path.resolve(import.meta.dirname, '..');
const SINGLES_22 = [
  { idx: 1, catalogId: '1402042897', title: 'Marigold', artist: '爱缪', album: 'Marigold - Single', durationMs: 308107, expectedNeteaseAvailable: true, expectedTitlePattern: 'マリーゴールド|Marigold', expectedArtistPattern: 'あいみょん', expectedClass: 'exact' },
  { idx: 2, catalogId: '1593192137', title: '金盞花は遥か遠く', artist: 'anone', album: '金盞花は遥か遠く - Single', durationMs: 241187, expectedNeteaseAvailable: false, expectedTitlePattern: null, expectedArtistPattern: null, expectedClass: 'unmatched' },
  { idx: 3, catalogId: '1536460988', title: 'Re:Re: (Single ver.)', artist: 'Asian Kung-Fu Generation', album: 'Re:Re: - Single', durationMs: 332240, expectedNeteaseAvailable: true, expectedTitlePattern: 'Re:Re:', expectedArtistPattern: 'ASIAN KUNG-FU GENERATION', expectedClass: 'exact' },
  { idx: 4, catalogId: '1578238903', title: '夏霞', artist: 'Atarayo', album: '夏霞 - Single', durationMs: 228792, expectedNeteaseAvailable: true, expectedTitlePattern: '夏霞', expectedArtistPattern: 'あたらよ|ATARAYO', expectedClass: 'exact' },
  { idx: 5, catalogId: '1685654207', title: 'kajitsukyoso', artist: 'culenasm', album: 'kajitsukyoso - Single', durationMs: 257409, expectedNeteaseAvailable: true, expectedTitlePattern: '夏日狂想', expectedArtistPattern: 'クレナズム', expectedClass: 'exact' },
  { idx: 6, catalogId: '1268503458', title: 'DUNE (feat. Hatsune Miku)', artist: 'Hachi', album: 'DUNE (feat. Hatsune Miku) - Single', durationMs: 238875, expectedNeteaseAvailable: true, expectedTitlePattern: '砂の惑星', expectedArtistPattern: '米津玄師|ハチ', expectedClass: 'exact' },
  { idx: 7, catalogId: '1272532896', title: 'Moudoku ga osou (feat. Hatsune Miku)', artist: 'hifumi', album: 'Moudoku ga osou (feat. Hatsune Miku) - Single', durationMs: 252308, expectedNeteaseAvailable: true, expectedTitlePattern: '猛独が襲う', expectedArtistPattern: '一二三', expectedClass: 'exact' },
  { idx: 8, catalogId: '1535624172', title: 'アンノウン・マザーグース', artist: 'hitorie', album: 'アンノウン・マザーグース - Single', durationMs: 284020, expectedNeteaseAvailable: true, expectedTitlePattern: 'アンノウン・マザーグース', expectedArtistPattern: 'ヒトリエ', expectedClass: 'exact' },
  { idx: 9, catalogId: '1444398558', title: 'Sakuragasakumaeni', artist: '蘑菇帝国', album: 'Sakuragasakumaeni - Single', durationMs: 315547, expectedNeteaseAvailable: true, expectedTitlePattern: '桜が咲く前に', expectedArtistPattern: 'きのこ帝国', expectedClass: 'exact' },
  { idx: 10, catalogId: '1448704871', title: '夏恋慕 (feat. 春茶)', artist: 'kobasolo', album: '夏恋慕 (feat. 春茶) - Single', durationMs: 267889, expectedNeteaseAvailable: true, expectedTitlePattern: '夏恋慕', expectedArtistPattern: 'kobasolo', expectedClass: 'exact' },
  { idx: 11, catalogId: '1687473630', title: '法螺話 (with Guiano)', artist: 'RIM', album: '法螺話 (with Guiano) - Single', durationMs: 198000, expectedNeteaseAvailable: true, expectedTitlePattern: '法螺話', expectedArtistPattern: '理芽', expectedClass: 'exact' },
  { idx: 12, catalogId: '1415580671', title: 'Aoi mabataki no tochude', artist: 'Lovely Summer Chan', album: 'Aoi mabataki no tochude - Single', durationMs: 284493, expectedNeteaseAvailable: true, expectedTitlePattern: '青い瞬きの途中で', expectedArtistPattern: 'ラブリーサマーちゃん', expectedClass: 'exact' },
  { idx: 13, catalogId: '1785357472', title: 'Science (feat. KASANE TETO)', artist: 'MIMI', album: 'Science (feat. KASANE TETO) - Single', durationMs: 188000, expectedNeteaseAvailable: true, expectedTitlePattern: 'サイエンス', expectedArtistPattern: 'MIMI', expectedClass: 'exact' },
  { idx: 14, catalogId: '1672216254', title: '劇場愛歌', artist: 'n-buna', album: '劇場愛歌 - Single', durationMs: 261210, expectedNeteaseAvailable: true, expectedTitlePattern: '劇場愛歌', expectedArtistPattern: 'n-buna', expectedClass: 'version_warning' },
  { idx: 15, catalogId: '1703522966', title: '日常', artist: 'Official胡子男dism', album: '日常 - Single', durationMs: 353340, expectedNeteaseAvailable: true, expectedTitlePattern: '日常', expectedArtistPattern: 'Official髭男dism', expectedClass: 'exact' },
  { idx: 16, catalogId: '1884248346', title: 'Petals', artist: 'Orangestar', album: 'Petals - Single', durationMs: 172723, expectedNeteaseAvailable: true, expectedTitlePattern: 'Petals', expectedArtistPattern: 'Orangestar', expectedClass: 'exact' },
  { idx: 17, catalogId: '1703013862', title: 'Grapefruit Moon', artist: 'TOMOO', album: 'Grapefruit Moon - Single', durationMs: 196966, expectedNeteaseAvailable: true, expectedTitlePattern: 'Grapefruit Moon', expectedArtistPattern: 'TOMOO', expectedClass: 'exact' },
  { idx: 18, catalogId: '1707022856', title: 'Tokyo Flash', artist: 'Vaundy', album: 'Tokyo Flash - Single', durationMs: 258858, expectedNeteaseAvailable: true, expectedTitlePattern: '東京フラッシュ', expectedArtistPattern: 'Vaundy', expectedClass: 'exact' },
  { idx: 19, catalogId: '1443706788', title: '1999', artist: '羊文学', album: '1999 - Single', durationMs: 289061, expectedNeteaseAvailable: true, expectedTitlePattern: '1999', expectedArtistPattern: '羊文学', expectedClass: 'exact' },
  { idx: 20, catalogId: '1545098596', title: 'Spring Thief', artist: 'Yorushika', album: 'Spring Thief - Single', durationMs: 290279, expectedNeteaseAvailable: true, expectedTitlePattern: '春泥棒|Spring Thief', expectedArtistPattern: 'ヨルシカ', expectedClass: 'exact' },
  { idx: 21, catalogId: '1854054613', title: 'What I Chose', artist: 'Yuika', album: 'What I Chose - Single', durationMs: 259771, expectedNeteaseAvailable: true, expectedTitlePattern: '私が選んだもの', expectedArtistPattern: 'ユイカ', expectedClass: 'exact' },
  { idx: 22, catalogId: '1540258079', title: 'Hunch Gray', artist: 'ZUTOMAYO', album: 'Hunch Gray - Single', durationMs: 249773, expectedNeteaseAvailable: true, expectedTitlePattern: '勘ぐれい', expectedArtistPattern: 'ずっと真夜中でいいのに', expectedClass: 'exact' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function sanitizeSong(s) {
  return {
    id: Number(s.id),
    name: String(s.name ?? ''),
    alias: Array.isArray(s.alia ?? s.alias) ? (s.alia ?? s.alias).map(String) : [],
    tns: Array.isArray(s.tns ?? s.transNames) ? (s.tns ?? s.transNames).map(String) : [],
    artists: (s.ar ?? s.artists ?? []).map((a) => ({
      id: Number(a.id ?? 0),
      name: String(a.name ?? ''),
      alias: Array.isArray(a.alias) ? a.alias.map(String) : [],
      tns: Array.isArray(a.tns) ? a.tns.map(String) : [],
    })),
    album: String(s.al?.name ?? s.album?.name ?? ''),
    durationMs: Number(s.dt ?? s.duration ?? 0),
  };
}

async function fetchNetease(keyword, limit) {
  const body = new URLSearchParams({
    s: keyword,
    type: '1',
    limit: String(limit),
    offset: '0',
  });
  const res = await fetch('https://music.163.com/api/cloudsearch/pc', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`NetEase HTTP ${res.status} for "${keyword}"`);
  }
  const json = await res.json();
  if (json.code !== 200) {
    throw new Error(`NetEase non-200 for "${keyword}": code=${json.code} msg=${json.message || json.msg}`);
  }
  const songs = (json.result?.songs || []).map(sanitizeSong);
  return { code: json.code, limit, songs };
}

async function main() {
  const fresh = process.argv.includes('--fresh');
  const outPath = path.join(ROOT, 'tests', 'fixtures', 'singles-22.json');
  let existing = null;
  if (!fresh) {
    try {
      existing = JSON.parse(await fs.readFile(outPath, 'utf8'));
    } catch {
      existing = null;
    }
  }

  let itunesJp = existing?.itunesJp ?? null;
  if (!itunesJp) {
    const ids = SINGLES_22.map((t) => t.catalogId).join(',');
    const itunesUrl = `https://itunes.apple.com/lookup?id=${ids}&country=JP&lang=ja_jp`;
    const itunesRes = await fetch(itunesUrl);
    if (!itunesRes.ok) {
      throw new Error(`iTunes lookup failed: HTTP ${itunesRes.status}`);
    }
    const itunesJson = await itunesRes.json();
    itunesJp = {};
    for (const item of itunesJson.results || []) {
      if (item.trackId) {
        itunesJp[String(item.trackId)] = {
          title: String(item.trackName ?? ''),
          artist: String(item.artistName ?? ''),
          album: String(item.collectionName ?? ''),
          durationMs: Number(item.trackTimeMillis ?? 0),
        };
      }
    }
  }
  console.log(`iTunes JP lookup entries: ${Object.keys(itunesJp).length}/22`);

  // Collect all unique queries needed for baseline + multi-round + artist fallback.
  const querySpecs = new Map();
  const addQuery = (keyword, limit) => {
    const q = keyword.trim();
    if (!q) return;
    const prev = querySpecs.get(q) ?? 0;
    if (limit > prev) querySpecs.set(q, limit);
  };

  for (const t of SINGLES_22) {
    const jp = itunesJp[t.catalogId] ?? null;
    // Literal baseline query
    addQuery(`${t.title} ${t.artist}`, 10);
    // Multi-round queries using the exact same title stripper as the core matcher
    if (jp) {
      addQuery(`${stripTitleDecorations(jp.title)} ${jp.artist}`, 10);
      addQuery(stripTitleDecorations(jp.title), 10);
    }
    addQuery(`${stripTitleDecorations(t.title)} ${t.artist}`, 10);
    addQuery(stripTitleDecorations(t.title), 10);
    // Artist-level fallback for tracks without JP lookup or edge-case tracks
    if (!jp || t.idx === 2 || t.idx === 14) {
      addQuery(t.artist, 30);
      if (jp && jp.artist !== t.artist) {
        addQuery(jp.artist, 30);
      }
    }
  }

  const neteaseSearch = { ...(existing?.neteaseSearch ?? {}) };
  const missing = [...querySpecs.entries()].filter(([k, limit]) => {
    const prev = neteaseSearch[k];
    if (!prev) return true;
    const prevLimit = typeof prev.limit === 'number' ? prev.limit : prev.songs.length;
    return limit > prevLimit;
  });

  console.log(`Recording ${missing.length} missing NetEase queries (${querySpecs.size} total)...`);
  let done = 0;
  for (const [keyword, limit] of missing) {
    neteaseSearch[keyword] = await fetchNetease(keyword, limit);
    done += 1;
    if (done % 10 === 0 || done === missing.length) {
      console.log(`  ${done}/${missing.length} recorded`);
    }
    await sleep(220);
  }

  await fs.mkdir(path.dirname(outPath), { recursive: true });
  await fs.writeFile(
    outPath,
    JSON.stringify(
      {
        recordedAtIso: new Date().toISOString(),
        sourcePlaylist: 'https://music.apple.com/cn/playlist/singles/pl.u-LdbqDKdu2r64mvp',
        tracks: SINGLES_22,
        itunesJp,
        neteaseSearch,
      },
      null,
      2
    ) + '\n',
    'utf8'
  );
  console.log(`Wrote offline fixture to ${outPath}`);
}

main().catch((err) => {
  console.error('Fixture recording failed:', err);
  process.exit(1);
});
