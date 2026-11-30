import type { NeteaseSongCandidate } from './types.ts';

const TITLE_BRACKET_DECORATION_RE =
  /\s*[\(\[（【](?:feat\.?|ft\.?|with\b|single\s*ver\.?|album\s*ver\.?|remaster(?:ed)?|live|tv\s*size|short\s*ver\.?|movie\s*ver\.?|ver\.?[^)\]）】]*)[^)\]）】]*[\)\]）】]/gi;

const TITLE_TRAILING_FEAT_RE = /\s+(?:feat\.?|ft\.?)\s*.+$/i;

const RELEASE_SUFFIX_RE = /\s*-\s*(?:single|remaster(?:ed)?|ep)$/i;

const ALBUM_DECORATION_RE =
  /\s*[\(\[（【](?:deluxe(?:\s+edition)?|remaster(?:ed)?|special\s+edition|single|ep)[\)\]）】]/gi;

const ARTIST_SPLIT_RE = /\s*(?:\/|&|×|、|\bfeat\.?\b|\bft\.?\b|\bwith\b)\s*/i;

const NOISE_CATEGORIES: Array<[string, RegExp]> = [
  ['cover', /\bcover\b|翻唱|歌ってみた/i],
  ['instrumental', /\binstrumental\b|\boff[\s-]*vocal\b|\bkaraoke\b|伴奏|纯音乐|カラオケ/i],
  ['live', /\blive\b|现场|ライブ/i],
  ['remix', /\bremix\b|\bdj版?\b|\bsped\s*up\b|\bnightcore\b|\[mixed\]|\bmixed\b/i],
  ['arrangement', /\bpiano\b|钢琴版|八音盒|\bmusic\s*box\b|オルゴール|\bacoustic\b/i],
];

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
  if (na.length < 2 || nb.length < 2) {
    return na.includes(nb) || nb.includes(na) ? 0.8 : 0;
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

/**
 * Penalize covers, instrumentals, live versions, remixes, and piano/music-box arrangements
 * unless the source track title explicitly carries the same tag.
 */
export function detectVersionPenalty(sourceTitles: string[], cand: NeteaseSongCandidate): number {
  const srcJoined = sourceTitles.join(' ');
  const candJoined = `${cand.name} ${cand.alias.join(' ')} ${cand.album}`;
  let penalty = 0;
  for (const [, re] of NOISE_CATEGORIES) {
    if (re.test(candJoined) && !re.test(srcJoined)) {
      penalty += 0.35;
    }
  }
  return Number(penalty.toFixed(2));
}
