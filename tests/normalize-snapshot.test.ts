import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePlaybackPayload } from '../src/core/normalize-snapshot.ts';

test('extracts catalogId from playParams.catalogId for Apple Music library track', () => {
  const snap = normalizePlaybackPayload({
    source: 'musickit',
    eventName: 'nowPlayingItemDidChange',
    observedAtMs: 1700000000000,
    storefront: 'cn',
    isPlaying: true,
    currentTimeSec: 36,
    durationSec: 238,
    hasDocPiP: true,
    item: {
      id: 'i.aJG7pOXF3p5PV4a',
      type: 'song',
      title: 'Beyond the Clouds, Only Me Downwind',
      artistName: 'Yorushika',
      albumName: 'Beyond the Clouds, Only Me Downwind - Single',
      durationInMillis: 238398,
      playParams: {
        id: 'i.aJG7pOXF3p5PV4a',
        catalogId: '6817316271',
        isLibrary: true,
        kind: 'song',
      },
    },
  });

  assert.equal(snap.source, 'musickit');
  assert.equal(snap.isPlaying, true);
  assert.equal(snap.currentTimeMs, 36000);
  assert.equal(snap.isIntegerTimeSec, true);
  assert.equal(snap.hasDocPiP, true);
  assert.ok(snap.track);
  assert.equal(snap.track.catalogId, '6817316271');
  assert.equal(snap.track.catalogIdSource, 'playParams.catalogId');
  assert.equal(snap.track.libraryId, 'i.aJG7pOXF3p5PV4a');
  assert.equal(snap.track.isLibrary, true);
  assert.equal(snap.track.durationMs, 238398);
  assert.equal(snap.track.trackKey, 'catalog:6817316271');
});

test('extracts catalogId from item.id for direct catalog playback', () => {
  const snap = normalizePlaybackPayload({
    source: 'musickit',
    eventName: 'playbackTimeDidChange',
    observedAtMs: 1700000000500,
    storefront: 'cn',
    isPlaying: true,
    currentTimeSec: 12.345,
    durationSec: 315.547,
    hasDocPiP: true,
    item: {
      id: '1444398558',
      title: 'Sakuragasakumaeni',
      artistName: '蘑菇帝国',
      albumName: 'Sakuragasakumaeni - Single',
      durationInMillis: 315547,
      playParams: {
        id: '1444398558',
        kind: 'song',
      },
    },
  });

  assert.ok(snap.track);
  assert.equal(snap.track.catalogId, '1444398558');
  assert.equal(snap.track.catalogIdSource, 'item.id');
  assert.equal(snap.track.libraryId, null);
  assert.equal(snap.track.isLibrary, false);
  assert.equal(snap.currentTimeMs, 12345);
  assert.equal(snap.isIntegerTimeSec, false);
  assert.equal(snap.track.trackKey, 'catalog:1444398558');
});

test('handles uploaded iCloud library track without catalogId', () => {
  const snap = normalizePlaybackPayload({
    source: 'musickit',
    eventName: 'nowPlayingItemDidChange',
    observedAtMs: 1700000001000,
    isPlaying: true,
    currentTimeSec: 5,
    durationSec: 200,
    item: {
      id: 'i.localOnly12345',
      title: 'Demo Track',
      artistName: 'Indie Band',
      albumName: 'Demo EP',
      durationInMillis: 200120,
      playParams: {
        id: 'i.localOnly12345',
        isLibrary: true,
      },
    },
  });

  assert.ok(snap.track);
  assert.equal(snap.track.catalogId, null);
  assert.equal(snap.track.catalogIdSource, 'none');
  assert.equal(snap.track.libraryId, 'i.localOnly12345');
  assert.equal(snap.track.isLibrary, true);
  assert.equal(snap.track.trackKey, 'library:i.localOnly12345');
});

test('falls back to mediaSession metadata when MusicKit is unavailable', () => {
  const snap = normalizePlaybackPayload({
    source: 'mediaSession',
    eventName: 'poll',
    observedAtMs: 1700000002000,
    isPlaying: true,
    audioCurrentTimeSec: 42.5,
    audioDurationSec: 241.2,
    mediaSession: {
      title: '金盞花は遥か遠く',
      artist: 'anone',
      album: '金盞花は遥か遠く - Single',
    },
  });

  assert.equal(snap.source, 'mediaSession');
  assert.equal(snap.currentTimeMs, 42500);
  assert.ok(snap.track);
  assert.equal(snap.track.catalogId, null);
  assert.equal(snap.track.durationMs, 241200);
  assert.equal(snap.track.trackKey, 'meta:金盞花は遥か遠く|anone|241');
});

test('clears track and playing state when no active item exists', () => {
  const snap = normalizePlaybackPayload({
    source: 'musickit',
    eventName: 'playbackStateDidChange',
    observedAtMs: 1700000003000,
    isPlaying: true,
    currentTimeSec: Number.NaN,
    item: null,
    mediaSession: null,
  });

  assert.equal(snap.source, 'none');
  assert.equal(snap.isPlaying, false);
  assert.equal(snap.currentTimeMs, 0);
  assert.equal(snap.track, null);
});
