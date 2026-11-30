import type {
  ItunesLookupFn,
  NeteaseLyricFn,
  NeteaseSearchFn,
  NeteaseSongCandidate,
} from './types.ts';

export const NETEASE_SEARCH_ENDPOINT = 'https://music.163.com/api/cloudsearch/pc';
export const NETEASE_LYRIC_ENDPOINT = 'https://music.163.com/api/song/lyric';

const DEFAULT_TIMEOUT_MS = 8000;
const SYNCED_LINE_RE = /^\[\d{2,3}:\d{2}(?:[.:]\d{1,3})?\]/gm;
const INSTRUMENTAL_TEXT_RE = /纯音乐，请欣赏|没有填词的纯音乐/;

export interface ProviderOptions {
  timeoutMs?: number;
}

function buildTimeoutSignal(timeoutMs: number): AbortSignal | undefined {
  if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    return AbortSignal.timeout(timeoutMs);
  }
  return undefined;
}

function cleanStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
}

function sanitizeRawNeteaseSong(raw: Record<string, unknown>): NeteaseSongCandidate | null {
  const id = Number(raw.id);
  if (!Number.isSafeInteger(id) || id <= 0) {
    return null;
  }
  const ar = Array.isArray(raw.ar ?? raw.artists)
    ? ((raw.ar ?? raw.artists) as Array<Record<string, unknown>>)
    : [];
  const al = (raw.al ?? raw.album ?? {}) as Record<string, unknown>;
  const durationRaw = Number(raw.dt ?? raw.duration ?? 0);
  const durationMs = Number.isFinite(durationRaw) && durationRaw > 0 ? Math.round(durationRaw) : 0;

  return {
    id,
    name: typeof raw.name === 'string' ? raw.name : '',
    alias: cleanStringArray(raw.alia ?? raw.alias),
    tns: cleanStringArray(raw.tns ?? raw.transNames),
    artists: ar
      .filter((a) => a && typeof a === 'object')
      .map((a) => ({
        id: Number.isSafeInteger(Number(a.id)) ? Number(a.id) : 0,
        name: typeof a.name === 'string' ? a.name : '',
        alias: cleanStringArray(a.alias),
        tns: cleanStringArray(a.tns),
      })),
    album: typeof al.name === 'string' ? al.name : '',
    durationMs,
  };
}

export function countSyncedLrcLines(lrcText: string): number {
  if (!lrcText) return 0;
  return (lrcText.match(SYNCED_LINE_RE) || []).length;
}

/**
 * Thin iTunes Lookup adapter. Keeps external HTTP wiring isolated from pure matching logic.
 */
export function createItunesLookupClient(
  fetchFn: typeof fetch = fetch,
  opts: ProviderOptions = {}
): ItunesLookupFn {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return async (catalogId: string, country: string) => {
    const lang = country.toUpperCase() === 'JP' ? 'ja_jp' : 'en_us';
    const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(catalogId)}&country=${encodeURIComponent(country)}&lang=${lang}`;
    try {
      const res = await fetchFn(url, {
        credentials: 'omit',
        signal: buildTimeoutSignal(timeoutMs),
      });
      if (!res.ok) {
        return {
          ok: false,
          httpStatus: res.status,
          variant: null,
          error: `HTTP ${res.status}`,
        };
      }
      const text = await res.text();
      let json: { results?: Array<Record<string, unknown>> };
      try {
        json = JSON.parse(text) as { results?: Array<Record<string, unknown>> };
      } catch {
        return {
          ok: false,
          httpStatus: res.status,
          variant: null,
          error: 'Invalid JSON from iTunes lookup',
        };
      }
      const first = json.results?.[0];
      if (!first) {
        return {
          ok: true,
          httpStatus: res.status,
          variant: null,
          error: null,
        };
      }
      const durRaw = Number(first.trackTimeMillis ?? 0);
      return {
        ok: true,
        httpStatus: res.status,
        variant: {
          storefront: country.toUpperCase(),
          title: typeof first.trackName === 'string' ? first.trackName : '',
          artist: typeof first.artistName === 'string' ? first.artistName : '',
          album: typeof first.collectionName === 'string' ? first.collectionName : '',
          durationMs: Number.isFinite(durRaw) && durRaw > 0 ? Math.round(durRaw) : 0,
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
 */
export function createNeteaseSearchClient(
  fetchFn: typeof fetch = fetch,
  opts: ProviderOptions = {}
): NeteaseSearchFn {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return async (keyword: string, limit: number) => {
    const body = new URLSearchParams({
      s: keyword,
      type: '1',
      limit: String(limit),
      offset: '0',
    });
    let httpStatus: number | null = null;
    try {
      const res = await fetchFn(NETEASE_SEARCH_ENDPOINT, {
        method: 'POST',
        credentials: 'omit',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: buildTimeoutSignal(timeoutMs),
      });
      httpStatus = res.status;
      const text = await res.text();
      let json: {
        code?: number;
        message?: string;
        msg?: string;
        result?: { songs?: Array<Record<string, unknown>> };
      };
      try {
        json = JSON.parse(text) as typeof json;
      } catch {
        const isRateLimited = httpStatus === 429;
        return {
          ok: false,
          httpStatus,
          code: null,
          message: null,
          isRateLimited,
          songs: [],
          error: isRateLimited
            ? `HTTP ${httpStatus} rate limited (non-JSON body)`
            : `HTTP ${httpStatus} non-JSON response`,
        };
      }

      const code = typeof json.code === 'number' ? json.code : null;
      const message = json.message ?? json.msg ?? null;
      const isRateLimited = code === -460 || code === 405 || httpStatus === 429;
      const rawSongs = Array.isArray(json.result?.songs) ? json.result.songs : [];
      const songs = rawSongs
        .filter((s) => s && typeof s === 'object')
        .map(sanitizeRawNeteaseSong)
        .filter((s): s is NeteaseSongCandidate => s !== null);

      return {
        ok: res.ok && code === 200,
        httpStatus,
        code,
        message,
        isRateLimited,
        songs,
        error: res.ok && code === 200 ? null : message ?? `HTTP ${httpStatus} / code ${code}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus,
        code: null,
        message: null,
        isRateLimited: httpStatus === 429,
        songs: [],
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };
}

/**
 * Thin NetEase Cloud Music lyric adapter with timeout, safe JSON parsing,
 * and structured instrumental detection using API flags + text fallback.
 */
export function createNeteaseLyricClient(
  fetchFn: typeof fetch = fetch,
  opts: ProviderOptions = {}
): NeteaseLyricFn {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return async (songId: number) => {
    const url = `${NETEASE_LYRIC_ENDPOINT}?os=pc&id=${encodeURIComponent(String(songId))}&lv=-1&kv=-1&tv=-1`;
    let httpStatus: number | null = null;
    try {
      const res = await fetchFn(url, {
        credentials: 'omit',
        signal: buildTimeoutSignal(timeoutMs),
      });
      httpStatus = res.status;
      const text = await res.text();
      let json: {
        code?: number;
        message?: string;
        msg?: string;
        nolyric?: boolean;
        uncollected?: boolean;
        pureMusic?: boolean;
        lrc?: { lyric?: string };
        tlyric?: { lyric?: string };
      };
      try {
        json = JSON.parse(text) as typeof json;
      } catch {
        const isRateLimited = httpStatus === 429;
        return {
          ok: false,
          httpStatus,
          code: null,
          isRateLimited,
          lrc: '',
          tlyric: '',
          lrcSyncedLines: 0,
          tlyricSyncedLines: 0,
          isInstrumental: false,
          error: `HTTP ${httpStatus} non-JSON lyric response`,
        };
      }

      const code = typeof json.code === 'number' ? json.code : null;
      const isRateLimited = code === -460 || code === 405 || httpStatus === 429;
      const lrc = typeof json.lrc?.lyric === 'string' ? json.lrc.lyric : '';
      const tlyric = typeof json.tlyric?.lyric === 'string' ? json.tlyric.lyric : '';
      const isInstrumental = Boolean(
        json.pureMusic || json.nolyric || INSTRUMENTAL_TEXT_RE.test(lrc)
      );
      const ok = res.ok && code === 200;

      return {
        ok,
        httpStatus,
        code,
        isRateLimited,
        lrc,
        tlyric,
        lrcSyncedLines: countSyncedLrcLines(lrc),
        tlyricSyncedLines: countSyncedLrcLines(tlyric),
        isInstrumental,
        error: ok ? null : json.message ?? json.msg ?? `HTTP ${httpStatus} / code ${code}`,
      };
    } catch (err) {
      return {
        ok: false,
        httpStatus,
        code: null,
        isRateLimited: httpStatus === 429,
        lrc: '',
        tlyric: '',
        lrcSyncedLines: 0,
        tlyricSyncedLines: 0,
        isInstrumental: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  };
}
