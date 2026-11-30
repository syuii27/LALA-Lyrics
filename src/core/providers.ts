import type {
  ItunesLookupFn,
  NeteaseSearchFn,
  NeteaseSongCandidate,
} from './types.ts';

export const NETEASE_SEARCH_ENDPOINT = 'https://music.163.com/api/cloudsearch/pc';

function sanitizeRawNeteaseSong(raw: Record<string, unknown>): NeteaseSongCandidate {
  const ar = (raw.ar ?? raw.artists ?? []) as Array<Record<string, unknown>>;
  const al = (raw.al ?? raw.album ?? {}) as Record<string, unknown>;
  const aliasRaw = raw.alia ?? raw.alias;
  const tnsRaw = raw.tns ?? raw.transNames;
  return {
    id: Number(raw.id),
    name: String(raw.name ?? ''),
    alias: Array.isArray(aliasRaw) ? aliasRaw.map(String) : [],
    tns: Array.isArray(tnsRaw) ? tnsRaw.map(String) : [],
    artists: ar.map((a) => ({
      id: Number(a.id ?? 0),
      name: String(a.name ?? ''),
      alias: Array.isArray(a.alias) ? a.alias.map(String) : [],
      tns: Array.isArray(a.tns) ? a.tns.map(String) : [],
    })),
    album: String(al.name ?? ''),
    durationMs: Number(raw.dt ?? raw.duration ?? 0),
  };
}

/**
 * Thin iTunes Lookup adapter. Keeps external HTTP wiring isolated from pure matching logic.
 */
export function createItunesLookupClient(fetchFn: typeof fetch = fetch): ItunesLookupFn {
  return async (catalogId: string, country: string) => {
    const lang = country.toUpperCase() === 'JP' ? 'ja_jp' : 'en_us';
    const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(catalogId)}&country=${encodeURIComponent(country)}&lang=${lang}`;
    try {
      const res = await fetchFn(url);
      if (!res.ok) {
        return {
          ok: false,
          httpStatus: res.status,
          variant: null,
          error: `HTTP ${res.status}`,
        };
      }
      const json = (await res.json()) as { results?: Array<Record<string, unknown>> };
      const first = json.results?.[0];
      if (!first) {
        return {
          ok: true,
          httpStatus: res.status,
          variant: null,
          error: null,
        };
      }
      return {
        ok: true,
        httpStatus: res.status,
        variant: {
          storefront: country.toUpperCase(),
          title: String(first.trackName ?? ''),
          artist: String(first.artistName ?? ''),
          album: String(first.collectionName ?? ''),
          durationMs: Number(first.trackTimeMillis ?? 0),
        },
        error: null,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        variant: null,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };
}

/**
 * Thin NetEase Cloud Music search adapter.
 * Standard direct requests only: no IP spoofing headers and no credential persistence.
 * Isolated here so endpoint changes never leak into the matching engine.
 */
export function createNeteaseSearchClient(fetchFn: typeof fetch = fetch): NeteaseSearchFn {
  return async (keyword: string, limit: number) => {
    const body = new URLSearchParams({
      s: keyword,
      type: '1',
      limit: String(limit),
      offset: '0',
    });
    try {
      const res = await fetchFn(NETEASE_SEARCH_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
      });
      const text = await res.text();
      const json = JSON.parse(text) as {
        code?: number;
        message?: string;
        msg?: string;
        result?: { songs?: Array<Record<string, unknown>> };
      };
      const code = typeof json.code === 'number' ? json.code : null;
      const message = json.message ?? json.msg ?? null;
      const isRateLimited = code === -460 || code === 405 || res.status === 429;
      const songs = (json.result?.songs ?? []).map(sanitizeRawNeteaseSong);

      return {
        ok: res.ok && code === 200,
        httpStatus: res.status,
        code,
        message,
        isRateLimited,
        songs,
        error: res.ok && code === 200 ? null : message ?? `HTTP ${res.status} / code ${code}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus: null,
        code: null,
        message: null,
        isRateLimited: false,
        songs: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };
}
