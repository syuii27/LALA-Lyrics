import type { NeteaseSongCandidate } from './types.ts';

const TITLE_BRACKET_DECORATION_RE =
  /\s*[\(\[（【](?:(?:feat|ft)(?:\.|\b)|with\b|(?:single|album|short|movie|japanese|english|tv)\s+(?:ver\.?|version|size)\b|(?:20\d{2}|19\d{2})?\s*remaster(?:ed)?\b|live\b(?=\s|[\)\]）】])|ver\.?(?=\s|[\)\]）】]))[^)\]）】]*[\)\]）】]/gi;

const TITLE_TRAILING_FEAT_RE = /\s+(?:feat|ft)(?:\.\s*|\s+).+$/i;

const RELEASE_SUFFIX_RE = /\s*-\s*(?:(?:20\d{2}|19\d{2})\s+)?(?:single|remaster(?:ed)?|ep)$/i;

const ALBUM_DECORATION_RE =
  /\s*[\(\[（【](?:deluxe(?:\s+edition)?|remaster(?:ed)?|special\s+edition|single|ep)[\)\]）】]/gi;

const ARTIST_SPLIT_RE = /\s*(?:\/|&|×|、|,|\b(?:feat|ft)(?:\.|\b)|\bwith\b)\s*/i;

const TITLE_NOISE_CATEGORIES: Array<[string, RegExp]> = [
  ['cover', /\bcover\b|翻唱|歌ってみた|カバー|翻自|原唱/i],
  ['instrumental', /\binstrumental\b|\boff[\s-]*vocal\b|\bkaraoke\b|伴奏|纯音乐|カラオケ/i],
  ['live', /(?<!love\s)\blive\b|现场|ライブ/i],
  ['remix', /\bremix\b|\bdj\s*版|\bdj\b|\bsped\s*up\b|\bnightcore\b|[\(\[（【]\s*mixed\s*[\)\]）】]/i],
  [
    'arrangement',
    /\bpiano\s*(?:ver\.?|version|arr\.?|cover)\b|钢琴版|八音盒|\bmusic\s*box\b|オルゴール|\bacoustic\s*(?:ver\.?|version|arr\.?)\b/i,
  ],
];

const ALBUM_NOISE_CATEGORIES: Array<[string, RegExp]> = [
  ['cover', /\bcover\b|翻唱|歌ってみた|カバー/i],
  ['instrumental', /\binstrumental\b|\boff[\s-]*vocal\b|\bkaraoke\b|伴奏|纯音乐|カラオケ/i],
  ['live', /[\(\[（【]\s*live\s*[\)\]）】]|\blive\s+(?:in|at)\b|ライブ/i],
  ['arrangement', /钢琴版|八音盒|\bmusic\s*box\b|オルゴール/i],
];

const LATIN_RE = /[a-z]/i;
const CJK_KANA_HANGUL_RE = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/;

export function normalizeText(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201c\u201d'"`『』「」]/g, '')
    .replace(/[・･·\-–—_~〜!！?？.,，。、:：;；/／\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripTitleDecorations(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFKC')
    .replace(TITLE_BRACKET_DECORATION_RE, '')
    .replace(TITLE_TRAILING_FEAT_RE, '')
    .replace(RELEASE_SUFFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripAlbumDecorations(str: string): string {
  if (!str) return '';
  return str
    .normalize('NFKC')
    .replace(ALBUM_DECORATION_RE, '')
    .replace(RELEASE_SUFFIX_RE, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitArtists(str: string): string[] {
  if (!str) return [];
  const trimmed = str.trim();
  if (!trimmed) return [];
  const parts = trimmed
    .split(ARTIST_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);
  return [...new Set([trimmed, ...parts])];
}

export function diceSimilarity(a: string, b: string): number {
  const na = normalizeText(a).replace(/\s+/g, '');
  const nb = normalizeText(b).replace(/\s+/g, '');
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  // Require exact equality for single-character tokens so "A" never matches "Marigold".
  if (na.length < 2 || nb.length < 2) {
    return 0;
  }

  const bigrams = new Map<string, number>();
  for (let i = 0; i < na.length - 1; i++) {
    const bg = na.slice(i, i + 2);
    bigrams.set(bg, (bigrams.get(bg) ?? 0) + 1);
  }

  let overlap = 0;
  for (let i = 0; i < nb.length - 1; i++) {
    const bg = nb.slice(i, i + 2);
    const count = bigrams.get(bg) ?? 0;
    if (count > 0) {
      overlap += 1;
      bigrams.set(bg, count - 1);
    }
  }
  return (2 * overlap) / (na.length - 1 + (nb.length - 1));
}

export function bestSimilarity(
  sourceList: string[],
  targetList: string[],
  stripFn?: (s: string) => string
): number {
  let best = 0;
  for (const src of sourceList) {
    if (!src) continue;
    const srcNorm = normalizeText(src);
    const srcClean = stripFn ? stripFn(src) : src;
    const srcCleanNorm = normalizeText(srcClean);

    for (const dst of targetList) {
      if (!dst) continue;
      const dstNorm = normalizeText(dst);
      if (srcNorm && dstNorm && srcNorm === dstNorm) {
        return 1.0;
      }

      const dstClean = stripFn ? stripFn(dst) : dst;
      const dstCleanNorm = normalizeText(dstClean);
      if (srcCleanNorm && dstCleanNorm && srcCleanNorm === dstCleanNorm) {
        best = Math.max(best, 0.97);
        continue;
      }

      best = Math.max(best, diceSimilarity(src, dst));
      if (stripFn) {
        best = Math.max(best, diceSimilarity(srcClean, dstClean));
      }
    }
  }
  return best;
}

function scriptBucket(text: string): 'latin' | 'cjk' | 'mixed' | 'other' {
  const hasLatin = LATIN_RE.test(text);
  const hasCjk = CJK_KANA_HANGUL_RE.test(text);
  if (hasLatin && hasCjk) return 'mixed';
  if (hasLatin) return 'latin';
  if (hasCjk) return 'cjk';
  return 'other';
}

/**
 * True when source and candidate titles live in different scripts (e.g. Romanized/English vs CJK/Kana),
 * justifying artist+duration rescue when literal title similarity is near zero.
 */
export function hasCrossScriptTitles(sourceTitles: string[], candTitles: string[]): boolean {
  const srcBuckets = new Set<string>();
  for (const s of sourceTitles) {
    const b = scriptBucket(stripTitleDecorations(s));
    if (b === 'latin' || b === 'cjk') srcBuckets.add(b);
  }
  const candBuckets = new Set<string>();
  for (const c of candTitles) {
    const b = scriptBucket(stripTitleDecorations(c));
    if (b === 'latin' || b === 'cjk') candBuckets.add(b);
  }
  if (srcBuckets.size === 0 || candBuckets.size === 0) return false;
  // Only treat as cross-script when source and candidate share NO script bucket
  // (e.g. JP-enriched CJK source title vs CJK candidate must match by title similarity, not Gate 2).
  for (const b of srcBuckets) {
    if (candBuckets.has(b)) return false;
  }
  return true;
}

/**
 * Penalize covers, instrumentals, live versions, remixes, and piano/music-box arrangements
 * unless the source track metadata explicitly carries the same tag.
 * Album checks use stricter patterns so studio albums like "Love Live!" or "Piano Man" are not penalized.
 */
export function detectVersionPenalty(
  sourceTitles: string[],
  sourceAlbums: string[],
  cand: NeteaseSongCandidate
): number {
  const srcJoined = `${sourceTitles.join(' ')} ${sourceAlbums.join(' ')}`;
  const candTitleAndAlias = `${cand.name} ${cand.alias.join(' ')}`;
  const matchedCategories = new Set<string>();

  for (const [cat, re] of TITLE_NOISE_CATEGORIES) {
    if (re.test(candTitleAndAlias) && !re.test(srcJoined)) {
      matchedCategories.add(cat);
    }
  }
  for (const [cat, re] of ALBUM_NOISE_CATEGORIES) {
    if (re.test(cand.album) && !re.test(srcJoined)) {
      matchedCategories.add(cat);
    }
  }

  return Number((matchedCategories.size * 0.35).toFixed(2));
}
