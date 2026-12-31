import type { NeteaseSongCandidate } from './types.ts';

const TITLE_BRACKET_DECORATION_RE =
  /\s*[\(\[（【]\s*(?:(?:feat|ft)(?:\.|\b)|with\b|[+＋×]\s*[^\s)\]）】]|(?:produced\s+by\b|prod\.(?:\s*by\b|\s*&|\s+))|from\s+(?!the\s+first\s+take\b)|(?:single|album|short|movie|tv)\s+(?:ver\.?|version|size)(?=\s|[\)\]）】])|(?:20\d{2}|19\d{2})?\s*remaster(?:ed)?\b|live\b(?=\s|[\)\]）】])|ver\.?(?=\s|[\)\]）】])|(?:(?:tv\s*)?(?:电影|電影|电视剧|電視劇|网剧|網劇|剧场版|劇場版|动画|動畫|游戏|遊戲|纪录片|紀錄片|音乐剧|音樂劇))\s*[《「『"“]|(?:唱片版|专辑版|專輯版|单曲版|單曲版)(?=\s*[\)\]）】]))[^)\]）】]*[\)\]）】]/gi;

const TITLE_TRAILING_FEAT_RE = /\s+(?:feat|ft)(?:\.\s*|\s+).+$/i;

const RELEASE_SUFFIX_RE = /\s*-\s*(?:(?:20\d{2}|19\d{2})\s+)?(?:single|remaster(?:ed)?|ep)$/i;

const ALBUM_DECORATION_RE =
  /\s*[\(\[（【](?:deluxe(?:\s+edition)?|remaster(?:ed)?|special\s+edition|single|ep)[\)\]）】]/gi;

const ARTIST_SPLIT_RE = /\s*(?:\/|&|×|、|,|\b(?:feat|ft)(?:\.|\b)|\bwith\b)\s*/i;

const ARTIST_PAREN_ALIAS_RE = /^(.+?)\s*[\(（]([^()（）]+)[\)）]\s*$/;
const GENERIC_ARTIST_ALIAS_TAG_RE = /^(?:official|jp|en|kr|cn|tw|hk|us|uk|band|music|ver\.?|live)$/i;

const BILINGUAL_HYPHEN_SPLIT_RE =
  /(?:\s+[-–—]\s+|(?<=[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af!！?？])[-–—]\s+|\s+[-–—](?=[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]))/;

const BILINGUAL_NOISE_SEGMENT_RE =
  /^(?:from\b|live\b|remix\b|acoustic\b|unplugged\b|instrumental\b|inst(?:\.|$|\s)|off[\s-]*vocal\b|karaoke\b|piano\b|orchestra|symphony\b|ver(?:\.|$|\s)|version\b|mix\b|remaster|edit\b|single\b|ep\b|cover\b|short\b|tv\b|movie\b|game\b|demo\b|intro\b|outro\b|bonus\b|japanese\b|japan\b|jpn?\b|english\b|eng?\b|chinese\b|chn?\b|korean\b|kor?\b|mandarin\b|cantonese\b)|(?:ver\.?|version|mix|remaster(?:ed)?|edit|remix|live|acoustic|unplugged|instrumental|inst\.?|cover|karaoke|first\s+take|theme|soundtrack|ost)$/i;

const TITLE_NOISE_CATEGORIES: Array<[string, RegExp]> = [
  ['cover', /\bcover\b|翻唱|歌ってみた|カバー|翻自|原唱/i],
  [
    'instrumental',
    /\binstrumental\b|\binst\.?(?=[\s)\]）】\-]|$)|\boff[\s-]*vocal\b|\bkaraoke\b|伴奏|纯音乐|カラオケ/i,
  ],
  ['live', /(?<!love\s)\blive\b|现场|(?<!ラブ)ライブ/i],
  ['remix', /\bremix\b|\bdj\s*版|\bdj\b|\bsped\s*up\b|\bnightcore\b|[\(\[（【]\s*mixed\s*[\)\]）】]/i],
  [
    'arrangement',
    /\bpiano\s*(?:ver\.?|version|arr\.?|cover)\b|钢琴版|八音盒|\bmusic\s*box\b|オルゴール|\bacoustic\s*(?:ver\.?|version|arr\.?)\b/i,
  ],
];

const LANGUAGE_VERSION_CATEGORIES: Array<[string, RegExp]> = [
  [
    'lang_ja',
    /(?:\b(?:japanese|japan|jpn?)\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|日[文语語]版)/i,
  ],
  [
    'lang_en',
    /(?:\b(?:english|eng?)\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|英[文语語]版)/i,
  ],
  [
    'lang_ko',
    /(?:\b(?:korean|kor|kr|ko)\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|[韩韓][文语語]版)/i,
  ],
  [
    'lang_zh',
    /(?:\b(?:chinese|chn|cn|zh)\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|中[文语語]版)/i,
  ],
  [
    'lang_zh_cmn',
    /(?:\bmandarin\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|[国國][语語]版|普通[话話]版)/i,
  ],
  [
    'lang_zh_yue',
    /(?:\bcantonese\s*(?:version|ver\.?)(?=[\s)\]）】\-]|$)|[粤粵][语語]版|[广廣][东東][话話]?版)/i,
  ],
];

const ORCHESTRA_PERFORMER_RE =
  /\bsymphony\s+orchestra\b|\bphilharmonic\b|交[响響][乐樂][团團]|管弦[乐樂][团團]|[爱愛][乐樂][团團]/i;

const ALBUM_NOISE_CATEGORIES: Array<[string, RegExp]> = [
  ['cover', /\bcover\b|翻唱|歌ってみた|カバー/i],
  [
    'instrumental',
    /\binstrumental\b|\binst\.?(?=[\s)\]）】\-]|$)|\boff[\s-]*vocal\b|\bkaraoke\b|伴奏|纯音乐|カラオケ/i,
  ],
  ['live', /[\(\[（【]\s*live\s*[\)\]）】]|\blive\s+(?:in|at)\b|(?<!ラブ)ライブ/i],
  ['arrangement', /钢琴版|八音盒|\bmusic\s*box\b|オルゴール/i],
];

const GENERIC_ARTIST_PREFIX_STOPWORDS = new Set([
  'the',
  'dj',
  'mc',
  'mr',
  'mrs',
  'ms',
  'dr',
  'sir',
  'st',
  'new',
  'old',
  'one',
  'two',
  'red',
  'blue',
  'black',
  'white',
  'green',
  'pink',
  'big',
  'lil',
  'bad',
  'hot',
  'mad',
  'pop',
  'top',
  'low',
  'boy',
  'girl',
  'man',
  'men',
  'kid',
  'cat',
  'dog',
  'sun',
  'sky',
  'sea',
  'day',
  'pro',
  'art',
  'all',
  'our',
  'you',
  'she',
  'her',
  'his',
  'who',
  'los',
  'las',
  'les',
  'san',
  'van',
  'von',
  'king',
  'baby',
  'lady',
  'miss',
  'love',
  'star',
  'soul',
  'rock',
  'jazz',
  'club',
  'team',
  'real',
  'true',
  'free',
  'high',
  'wild',
  'dark',
  'deep',
  'gold',
  'good',
  'best',
  'last',
  'next',
  'super',
  'young',
  'little',
]);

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
  const out = new Set<string>([trimmed]);
  for (const part of parts) {
    out.add(part);
    const paren = ARTIST_PAREN_ALIAS_RE.exec(part);
    if (paren) {
      const outer = paren[1].trim();
      const inner = paren[2].trim();
      if (outer) out.add(outer);
      if (inner.length >= 2 && !GENERIC_ARTIST_ALIAS_TAG_RE.test(inner)) {
        out.add(inner);
      }
    }
  }
  return [...out];
}

/**
 * Split cross-script hyphenated bilingual titles (e.g. "ピースサイン - Peace Sign")
 * while refusing to split version/edition suffixes such as "- From THE FIRST TAKE" or "- Live".
 */
export function extractBilingualTitleParts(str: string): [string, string] | null {
  if (!str) return null;
  const cleaned = stripTitleDecorations(str);
  if (!cleaned) return null;
  const parts = cleaned
    .split(BILINGUAL_HYPHEN_SPLIT_RE)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length !== 2) return null;

  const [left, right] = parts;
  const leftScript = scriptBucket(left);
  const rightScript = scriptBucket(right);
  const isCrossScript =
    (leftScript === 'cjk' && rightScript === 'latin') ||
    (leftScript === 'latin' && rightScript === 'cjk');
  if (!isCrossScript) return null;

  if (BILINGUAL_NOISE_SEGMENT_RE.test(left) || BILINGUAL_NOISE_SEGMENT_RE.test(right)) {
    return null;
  }
  return [left, right];
}

export function bestTitleSimilarity(sourceTitles: string[], candTitles: string[]): number {
  const base = bestSimilarity(sourceTitles, candTitles, stripTitleDecorations);
  if (base >= 0.95) return base;

  const expand = (list: string[]): string[] => {
    const expanded = new Set<string>();
    for (const item of list) {
      if (!item) continue;
      expanded.add(item);
      const parts = extractBilingualTitleParts(item);
      if (parts) {
        expanded.add(parts[0]);
        expanded.add(parts[1]);
      }
    }
    return [...expanded];
  };

  const expandedSource = expand(sourceTitles);
  const expandedCand = expand(candTitles);
  if (expandedSource.length === sourceTitles.length && expandedCand.length === candTitles.length) {
    return base;
  }

  const splitSim = bestSimilarity(expandedSource, expandedCand, stripTitleDecorations);
  return Math.max(base, Math.min(0.95, splitSim));
}

/**
 * Artist similarity with a strictly capped (0.75) whole-word prefix fallback for
 * mononymous stage names vs two-word legal names (e.g. "Sia" vs "Sia Furler").
 * Capping at 0.75 allows Gate 1 (which also requires title + duration match) while
 * never unlocking Gate 2/3 (>= 0.90).
 */
export function bestArtistSimilarity(sourceArtists: string[], candArtists: string[]): number {
  let best = bestSimilarity(sourceArtists, candArtists);
  if (best >= 0.75) return best;

  for (const src of sourceArtists) {
    const srcNorm = normalizeText(src);
    if (!srcNorm) continue;
    const srcTokens = srcNorm.split(' ').filter(Boolean);

    for (const dst of candArtists) {
      const dstNorm = normalizeText(dst);
      if (!dstNorm) continue;
      const dstTokens = dstNorm.split(' ').filter(Boolean);

      const pair =
        srcTokens.length === 1 && dstTokens.length === 2
          ? ([srcTokens[0], dstTokens] as const)
          : dstTokens.length === 1 && srcTokens.length === 2
            ? ([dstTokens[0], srcTokens] as const)
            : null;
      if (!pair) continue;

      const [shortTok, longTokens] = pair;
      if (
        shortTok.length >= 3 &&
        shortTok === longTokens[0] &&
        !GENERIC_ARTIST_PREFIX_STOPWORDS.has(shortTok)
      ) {
        best = Math.max(best, 0.75);
      }
    }
  }
  return best;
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
 * Penalize covers, instrumentals, live versions, remixes, language-version re-recordings,
 * symphony/philharmonic orchestral renditions, and piano/music-box arrangements
 * unless the source track metadata explicitly carries the same tag.
 * Album checks use stricter patterns so studio albums like "Love Live!" or "Piano Man" are not penalized.
 */
export function detectVersionPenalty(
  sourceTitles: string[],
  sourceAlbums: string[],
  cand: NeteaseSongCandidate,
  sourceArtists: string[] = []
): number {
  const srcJoined = `${sourceTitles.join(' ')} ${sourceAlbums.join(' ')}`.normalize('NFKC');
  const srcWithArtists = `${srcJoined} ${sourceArtists.join(' ')}`.normalize('NFKC');
  const candTitleAndAlias = `${cand.name} ${cand.alias.join(' ')}`.normalize('NFKC');
  const candAlbumNorm = cand.album.normalize('NFKC');
  const candArtistsJoined = cand.artists
    .flatMap((a) => [a.name, ...a.alias, ...a.tns])
    .join(' ')
    .normalize('NFKC');
  const matchedCategories = new Set<string>();

  for (const [cat, re] of TITLE_NOISE_CATEGORIES) {
    if (re.test(candTitleAndAlias) && !re.test(srcJoined)) {
      matchedCategories.add(cat);
    }
  }
  for (const [cat, re] of LANGUAGE_VERSION_CATEGORIES) {
    if (re.test(candTitleAndAlias) && !re.test(srcJoined)) {
      matchedCategories.add(cat);
    }
  }
  for (const [cat, re] of ALBUM_NOISE_CATEGORIES) {
    if (re.test(candAlbumNorm) && !re.test(srcJoined)) {
      matchedCategories.add(cat);
    }
  }
  if (ORCHESTRA_PERFORMER_RE.test(candArtistsJoined) && !ORCHESTRA_PERFORMER_RE.test(srcWithArtists)) {
    matchedCategories.add('orchestra');
  }

  return Number((matchedCategories.size * 0.35).toFixed(2));
}
