import type {
  ItunesLookupFn,
  NeteaseLyricFn,
  NeteaseSearchFn,
  NeteaseSongCandidate,
} from './types.ts';
import { INSTRUMENTAL_TEXT_RE } from './lrc-parser.ts';

export const NETEASE_SEARCH_ENDPOINT = 'https://music.163.com/api/cloudsearch/pc';
export const NETEASE_LYRIC_ENDPOINT = 'https://music.163.com/api/song/lyric';

const DEFAULT_TIMEOUT_MS = 8000;

export interface ProviderOptions {
  timeoutMs?: number;
}

type FetchJsonResult =
  | { ok: true; httpOk: boolean; httpStatus: number; json: Record<string, unknown> }
  | { ok: false; httpStatus: number | null; isRateLimited: boolean; error: string };

function isRateLimitStatus(httpStatus: number | null, code: number | null = null): boolean {
  return httpStatus === 429 || httpStatus === 405 || code === -460 || code === 405;
}

async function fetchJsonObject(
  fetchFn: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  nonJsonLabel: string
): Promise<FetchJsonResult> {
  let httpStatus: number | null = null;
  try {
    const res = await fetchFn(url, {
      ...init,
      credentials: 'omit',
      signal: AbortSignal.timeout(timeoutMs),
    });
    httpStatus = res.status;
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      const rateLimited = isRateLimitStatus(httpStatus);
      return {
        ok: false,
        httpStatus,
        isRateLimited: rateLimited,
        error: rateLimited
          ? `HTTP ${httpStatus} rate limited (non-JSON body)`
          : `HTTP ${httpStatus} ${nonJsonLabel}`,
      };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        httpStatus,
        isRateLimited: isRateLimitStatus(httpStatus),
        error: `HTTP ${httpStatus} non-object JSON response`,
      };
    }
    return {
      ok: true,
      httpOk: res.ok,
      httpStatus,
      json: parsed as Record<string, unknown>,
    };
  } catch (err) {
    return {
      ok: false,
      httpStatus,
      isRateLimited: isRateLimitStatus(httpStatus),
      error: err instanceof Error ? err.message : String(err),
    };
  }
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
    const res = await fetchJsonObject(fetchFn, url, {}, timeoutMs, 'Invalid JSON from iTunes lookup');
    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.httpStatus,
        variant: null,
        error: res.httpStatus !== null && res.httpStatus >= 400 ? `HTTP ${res.httpStatus}` : res.error,
      };
    }
    if (!res.httpOk) {
      return {
        ok: false,
        httpStatus: res.httpStatus,
        variant: null,
        error: `HTTP ${res.httpStatus}`,
      };
    }
    const results = Array.isArray(res.json.results) ? res.json.results : [];
    const first = results[0] as Record<string, unknown> | undefined;
    if (!first || typeof first !== 'object') {
      return { ok: true, httpStatus: res.httpStatus, variant: null, error: null };
    }
    const durRaw = Number(first.trackTimeMillis ?? 0);
    return {
      ok: true,
      httpStatus: res.httpStatus,
      variant: {
        storefront: country.toUpperCase(),
        title: typeof first.trackName === 'string' ? first.trackName : '',
        artist: typeof first.artistName === 'string' ? first.artistName : '',
        album: typeof first.collectionName === 'string' ? first.collectionName : '',
        durationMs: Number.isFinite(durRaw) && durRaw > 0 ? Math.round(durRaw) : 0,
      },
      error: null,
    };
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
    const res = await fetchJsonObject(
      fetchFn,
      NETEASE_SEARCH_ENDPOINT,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString(),
      },
      timeoutMs,
      'non-JSON response'
    );
    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.httpStatus,
        code: null,
        message: null,
        isRateLimited: res.isRateLimited,
        songs: [],
        error: res.error,
      };
    }

    const code = typeof res.json.code === 'number' ? res.json.code : null;
    const message =
      typeof res.json.message === 'string'
        ? res.json.message
        : typeof res.json.msg === 'string'
          ? res.json.msg
          : null;
    const resultObj =
      res.json.result && typeof res.json.result === 'object'
        ? (res.json.result as { songs?: unknown })
        : null;
    const rawSongs = Array.isArray(resultObj?.songs) ? resultObj.songs : [];
    const songs = rawSongs
      .filter((s): s is Record<string, unknown> => Boolean(s) && typeof s === 'object')
      .map(sanitizeRawNeteaseSong)
      .filter((s): s is NeteaseSongCandidate => s !== null);
    const ok = res.httpOk && code === 200;

    return {
      ok,
      httpStatus: res.httpStatus,
      code,
      message,
      isRateLimited: isRateLimitStatus(res.httpStatus, code),
      songs,
      error: ok ? null : message ?? `HTTP ${res.httpStatus} / code ${code}`,
    };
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
    const res = await fetchJsonObject(fetchFn, url, {}, timeoutMs, 'non-JSON lyric response');
    if (!res.ok) {
      return {
        ok: false,
        httpStatus: res.httpStatus,
        code: null,
        isRateLimited: res.isRateLimited,
        lrc: '',
        tlyric: '',
        isInstrumental: false,
        error: res.error,
      };
    }

    const code = typeof res.json.code === 'number' ? res.json.code : null;
    const lrcObj = res.json.lrc && typeof res.json.lrc === 'object' ? (res.json.lrc as { lyric?: unknown }) : null;
    const tlyricObj =
      res.json.tlyric && typeof res.json.tlyric === 'object' ? (res.json.tlyric as { lyric?: unknown }) : null;
    const lrc = typeof lrcObj?.lyric === 'string' ? lrcObj.lyric : '';
    const tlyric = typeof tlyricObj?.lyric === 'string' ? tlyricObj.lyric : '';
    const isInstrumental = Boolean(
      res.json.pureMusic || res.json.nolyric || INSTRUMENTAL_TEXT_RE.test(lrc)
    );
    const ok = res.httpOk && code === 200;
    const message =
      typeof res.json.message === 'string'
        ? res.json.message
        : typeof res.json.msg === 'string'
          ? res.json.msg
          : null;

    return {
      ok,
      httpStatus: res.httpStatus,
      code,
      isRateLimited: isRateLimitStatus(res.httpStatus, code),
      lrc,
      tlyric,
      isInstrumental,
      error: ok ? null : message ?? `HTTP ${res.httpStatus} / code ${code}`,
    };
  };
}
