import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createItunesLookupClient,
  createNeteaseLyricClient,
  createNeteaseSearchClient,
} from '../src/core/providers.ts';

function mockResponse(status: number, body: string): Response {
  return new Response(body, { status });
}

test('createItunesLookupClient sends omit credentials + timeout signal and handles normal/empty/error', async () => {
  const seenInits: Array<RequestInit | undefined> = [];
  const fakeFetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    seenInits.push(init);
    return mockResponse(
      200,
      JSON.stringify({
        results: [
          {
            trackId: 1402042897,
            trackName: 'マリーゴールド',
            artistName: 'あいみょん',
            collectionName: 'マリーゴールド - Single',
            trackTimeMillis: 308107,
          },
        ],
      })
    );
  }) as typeof fetch;

  const client = createItunesLookupClient(fakeFetch, { timeoutMs: 3000 });
  const okRes = await client('1402042897', 'JP');
  assert.equal(okRes.ok, true);
  assert.equal(okRes.httpStatus, 200);
  assert.equal(okRes.variant?.title, 'マリーゴールド');
  assert.equal(seenInits[0]?.credentials, 'omit');
  assert.ok(seenInits[0]?.signal instanceof AbortSignal);

  const errClient = createItunesLookupClient((async () => mockResponse(503, 'Down')) as typeof fetch);
  const errRes = await errClient('1402042897', 'JP');
  assert.equal(errRes.ok, false);
  assert.equal(errRes.httpStatus, 503);
  assert.equal(errRes.variant, null);
});

test('createNeteaseSearchClient sanitizes invalid ids/null aliases and preserves 429 non-JSON status', async () => {
  const cleanFetch = (async () =>
    mockResponse(
      200,
      JSON.stringify({
        code: 200,
        result: {
          songs: [
            { id: 'not-a-number', name: 'Bad Song', ar: [], al: {}, dt: 1000 },
            {
              id: 12345,
              name: 'Valid Song',
              alia: [null, 'Alt', ''],
              tns: [null, '译名'],
              ar: [{ id: 1, name: 'Artist', alias: [null, 'Alias'], tns: [] }],
              al: { name: 'Album' },
              dt: 200000,
            },
          ],
        },
      })
    )) as typeof fetch;

  const client = createNeteaseSearchClient(cleanFetch);
  const res = await client('Valid Song', 5);
  assert.equal(res.ok, true);
  assert.equal(res.songs.length, 1);
  assert.equal(res.songs[0].id, 12345);
  assert.deepEqual(res.songs[0].alias, ['Alt']);
  assert.deepEqual(res.songs[0].tns, ['译名']);
  assert.deepEqual(res.songs[0].artists[0].alias, ['Alias']);

  // Non-JSON HTTP 429 HTML page must preserve httpStatus and isRateLimited=true
  const wafFetch = (async () => mockResponse(429, '<html>Too Many Requests</html>')) as typeof fetch;
  const wafRes = await createNeteaseSearchClient(wafFetch)('test', 5);
  assert.equal(wafRes.ok, false);
  assert.equal(wafRes.httpStatus, 429);
  assert.equal(wafRes.isRateLimited, true);

  // Code 405 must set isRateLimited=true
  const code405Fetch = (async () =>
    mockResponse(200, JSON.stringify({ code: 405, message: 'Too frequent' }))) as typeof fetch;
  const res405 = await createNeteaseSearchClient(code405Fetch)('test', 5);
  assert.equal(res405.ok, false);
  assert.equal(res405.code, 405);
  assert.equal(res405.isRateLimited, true);
});

test('createNeteaseLyricClient detects instrumental flags and phrases and guards non-JSON/405/null JSON', async () => {
  const instByFlag = createNeteaseLyricClient((async () =>
    mockResponse(200, JSON.stringify({ code: 200, pureMusic: true, lrc: { lyric: '' } }))) as typeof fetch);
  const flagRes = await instByFlag(1);
  assert.equal(flagRes.ok, true);
  assert.equal(flagRes.isInstrumental, true);

  const instByPhrase = createNeteaseLyricClient((async () =>
    mockResponse(
      200,
      JSON.stringify({
        code: 200,
        lrc: { lyric: '[99:00.00]此歌曲为没有填词的纯音乐，请您欣赏' },
      })
    )) as typeof fetch);
  const phraseRes = await instByPhrase(2);
  assert.equal(phraseRes.ok, true);
  assert.equal(phraseRes.isInstrumental, true);

  const nonJson429 = createNeteaseLyricClient((async () =>
    mockResponse(429, '<html>Blocked</html>')) as typeof fetch);
  const blockedRes = await nonJson429(3);
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.httpStatus, 429);
  assert.equal(blockedRes.isRateLimited, true);

  const nonJson405 = createNeteaseLyricClient((async () =>
    mockResponse(405, '<html>Blocked</html>')) as typeof fetch);
  const blocked405 = await nonJson405(4);
  assert.equal(blocked405.ok, false);
  assert.equal(blocked405.httpStatus, 405);
  assert.equal(blocked405.isRateLimited, true);

  // JSON null/primitive must NOT throw uncaught TypeError
  const nullJson = createNeteaseSearchClient((async () => mockResponse(200, 'null')) as typeof fetch);
  const nullRes = await nullJson('test', 5);
  assert.equal(nullRes.ok, false);
  assert.equal(nullRes.songs.length, 0);

  // Code -460 rate limit and nolyric flag + fetch exception
  const code460 = createNeteaseLyricClient((async () =>
    mockResponse(200, JSON.stringify({ code: -460, message: 'Cheating' }))) as typeof fetch);
  const res460 = await code460(5);
  assert.equal(res460.ok, false);
  assert.equal(res460.isRateLimited, true);

  const nolyric = createNeteaseLyricClient((async () =>
    mockResponse(200, JSON.stringify({ code: 200, nolyric: true }))) as typeof fetch);
  const resNolyric = await nolyric(6);
  assert.equal(resNolyric.ok, true);
  assert.equal(resNolyric.isInstrumental, true);

  const netErr = createNeteaseLyricClient((async () => {
    throw new Error('network down');
  }) as typeof fetch);
  const resNetErr = await netErr(7);
  assert.equal(resNetErr.ok, false);
  assert.equal(resNetErr.error, 'network down');

  const itunesNull = createItunesLookupClient((async () => mockResponse(200, 'null')) as typeof fetch);
  const resItunesNull = await itunesNull('123', 'JP');
  assert.equal(resItunesNull.ok, false);
});
