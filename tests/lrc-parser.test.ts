import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateLyricQuality, parseLrcTrack } from '../src/core/lrc-parser.ts';

test('parseLrcTrack parses standard/colon/3-digit/multi-timestamp LRC, metadata, and merges tlyric', () => {
  const lrc = [
    '[ti:Sample Song]',
    '[ar:Test Artist]',
    '[al:Test Album]',
    '[by:Uploader]',
    '{"t":0,"c":[{"tx":"作词: "},{"tx":"Tester"}]}',
    '[00:00.00]{"t":0,"c":[{"tx":"作曲: "},{"tx":"Tester"}]}',
    '[00:01.5]First line [keep brackets]',
    '[00:12.00][01:24.50]Repeated chorus',
    '[00:12.00][00:12.00]Duplicate timestamp on same line',
    '[01:02:45]Colon centiseconds',
    '[102:05.120]Three digit minutes',
    '[00:20.00]   ',
    'Unsynced plain text line should be ignored',
  ].join('\r\n');

  const tlyric = [
    '[by:Translator]',
    '[00:01.50]翻译：某译者',
    '[00:01.52]第一句翻译',
    '[00:12.00][01:24.50]重复副歌',
    '[01:02:45]//',
    '[102:05.120]超长曲目译文',
  ].join('\n');

  const parsed = parseLrcTrack(lrc, tlyric);

  assert.deepEqual(parsed.metadata, {
    ti: 'Sample Song',
    ar: 'Test Artist',
    al: 'Test Album',
    by: 'Uploader',
  });
  assert.equal(parsed.isInstrumental, false);
  assert.equal(parsed.hasSyncedLines, true);
  assert.equal(parsed.hasTranslation, true);
  assert.equal(parsed.lines.length, 6);

  assert.deepEqual(parsed.lines[0], {
    timeMs: 1500,
    text: 'First line [keep brackets]',
    translation: '第一句翻译',
  });
  assert.deepEqual(parsed.lines[1], {
    timeMs: 12000,
    text: 'Repeated chorus',
    translation: '重复副歌',
  });
  assert.deepEqual(parsed.lines[2], {
    timeMs: 12000,
    text: 'Duplicate timestamp on same line',
    translation: null,
  });
  assert.deepEqual(parsed.lines[3], {
    timeMs: 62450,
    text: 'Colon centiseconds',
    translation: null,
  });
  assert.deepEqual(parsed.lines[4], {
    timeMs: 84500,
    text: 'Repeated chorus',
    translation: '重复副歌',
  });
  assert.deepEqual(parsed.lines[5], {
    timeMs: 102 * 60_000 + 5120,
    text: 'Three digit minutes',
    translation: '超长曲目译文',
  });
});

test('parseLrcTrack applies standard [offset:+/-ms], clamps negative times, and inherits offset for tlyric', () => {
  // Positive offset shifts lyrics earlier (subtracts from line timestamps).
  const posLrc = [
    '[offset:+500]',
    '[00:00.20]Early line A',
    '[00:00.40]Early line B',
    '[00:10.00]Normal line',
  ].join('\n');
  const posTlyric = [
    '[00:00.20]早句 A',
    '[00:00.40]早句 B',
    '[00:10.00]正常句',
  ].join('\n');

  const posParsed = parseLrcTrack(posLrc, posTlyric);
  assert.equal(posParsed.offsetMs, 500);
  assert.deepEqual(posParsed.lines, [
    { timeMs: 0, text: 'Early line A', translation: '早句 A' },
    { timeMs: 0, text: 'Early line B', translation: '早句 B' },
    { timeMs: 9500, text: 'Normal line', translation: '正常句' },
  ]);

  // Negative offset delays lyrics (adds to line timestamps).
  const negLrc = ['[offset:-300]', '[00:10.00]Delayed line'].join('\n');
  const negTlyric = ['[offset:-300]', '[00:10.00]延迟句'].join('\n');
  const negParsed = parseLrcTrack(negLrc, negTlyric);
  assert.equal(negParsed.offsetMs, -300);
  assert.deepEqual(negParsed.lines, [
    { timeMs: 10300, text: 'Delayed line', translation: '延迟句' },
  ]);

  // Explicit different [offset:] in tlyric is honored independently.
  const indepLrc = ['[offset:+500]', '[00:10.00]Line'].join('\n');
  const indepTlyric = ['[offset:0]', '[00:09.50]对齐译文'].join('\n');
  const indepParsed = parseLrcTrack(indepLrc, indepTlyric);
  assert.equal(indepParsed.lines[0].timeMs, 9500);
  assert.equal(indepParsed.lines[0].translation, '对齐译文');
});

test('parseLrcTrack merges tlyric strictly by ±50ms timestamp tolerance without stealing closer matches', () => {
  const lrc = [
    '[00:10.000]Line 1',
    '[00:12.000]Line 2A',
    '[00:12.030]Line 2B',
    '[00:20.000]Line 3',
    '[00:30.000]Line 4',
  ].join('\n');
  const tlyric = [
    '[00:10.050]译文 1 (+50ms 边界内)',
    '[00:12.030]译文 2B (应归属 0ms 差的 2B 而非 30ms 差的 2A)',
    '[00:20.051]译文 3 (+51ms 超出容差)',
    '[00:29.955]译文 4 (-45ms 边界内)',
  ].join('\n');

  const parsed = parseLrcTrack(lrc, tlyric);
  assert.equal(parsed.lines[0].translation, '译文 1 (+50ms 边界内)');
  assert.equal(parsed.lines[1].translation, null);
  assert.equal(parsed.lines[2].translation, '译文 2B (应归属 0ms 差的 2B 而非 30ms 差的 2A)');
  assert.equal(parsed.lines[3].translation, null);
  assert.equal(parsed.lines[4].translation, '译文 4 (-45ms 边界内)');

  // Same-timestamp pairs preserve order cleanly.
  const sameTs = parseLrcTrack(
    '[00:05.00]Orig 1\n[00:05.00]Orig 2',
    '[00:05.00]Trans 1\n[00:05.00]Trans 2'
  );
  assert.deepEqual(sameTs.lines, [
    { timeMs: 5000, text: 'Orig 1', translation: 'Trans 1' },
    { timeMs: 5000, text: 'Orig 2', translation: 'Trans 2' },
  ]);
});

test('parseLrcTrack and evaluateLyricQuality classify instrumental, empty stubs, and duration coherence accurately', () => {
  // Instrumental phrase + credit line -> instrumental
  const instParsed = parseLrcTrack(
    '[00:00.00]作曲 : Artist\n[99:00.00]此歌曲为没有填词的纯音乐，请您欣赏'
  );
  assert.equal(instParsed.isInstrumental, true);
  assert.deepEqual(instParsed.lines, []);
  assert.equal(evaluateLyricQuality(instParsed, 200_000).tier, 'instrumental');

  // API pureMusic flag with empty LRC -> instrumental
  const flagInst = parseLrcTrack('', '', { apiIsInstrumental: true });
  assert.equal(flagInst.isInstrumental, true);
  assert.equal(evaluateLyricQuality(flagInst, 200_000).tier, 'instrumental');

  // Credit-only synced LRC (non-instrumental) -> empty shell
  const creditOnly = parseLrcTrack('[00:00.00]作词 : Foo\n[00:01.00]作曲 : Bar');
  assert.equal(creditOnly.isInstrumental, false);
  assert.equal(evaluateLyricQuality(creditOnly, 200_000).tier, 'empty');

  // Unsynced plain lyrics -> empty shell
  const unsynced = parseLrcTrack('Line one\nLine two\nLine three');
  assert.equal(evaluateLyricQuality(unsynced, 200_000).tier, 'empty');

  // Coherent bilingual > coherent original > incoherent bilingual > incoherent original
  const bilingualCoherent = parseLrcTrack(
    '[00:10.00]A\n[01:00.00]B\n[03:10.00]C',
    '[00:10.00]甲\n[01:00.00]乙\n[03:10.00]丙'
  );
  const originalCoherent = parseLrcTrack('[00:10.00]A\n[01:00.00]B\n[03:10.00]C');
  const bilingualOverflow = parseLrcTrack(
    '[00:10.00]A\n[01:00.00]B\n[04:30.00]Too late',
    '[00:10.00]甲\n[01:00.00]乙\n[04:30.00]太晚'
  );
  const originalOverflow = parseLrcTrack('[00:10.00]A\n[01:00.00]B\n[04:30.00]Too late');

  const qBC = evaluateLyricQuality(bilingualCoherent, 200_000);
  const qOC = evaluateLyricQuality(originalCoherent, 200_000);
  const qBI = evaluateLyricQuality(bilingualOverflow, 200_000);
  const qOI = evaluateLyricQuality(originalOverflow, 200_000);

  assert.equal(qBC.tier, 'bilingual_coherent');
  assert.equal(qOC.tier, 'original_coherent');
  assert.equal(qBI.tier, 'bilingual_incoherent');
  assert.equal(qOI.tier, 'original_incoherent');
  assert.ok(qBC.score > qOC.score);
  assert.ok(qOC.score > qBI.score);
  assert.ok(qBI.score > qOI.score);

  // Short 30s interlude with 2 lines remains coherent
  const shortInterlude = parseLrcTrack('[00:05.00]Line 1\n[00:18.00]Line 2');
  assert.equal(evaluateLyricQuality(shortInterlude, 30_000).tier, 'original_coherent');

  // 4-minute song with only 2 early lines at 5s is treated as an incoherent stub
  const earlyStub = parseLrcTrack('[00:02.00]Line 1\n[00:05.00]Line 2');
  assert.equal(evaluateLyricQuality(earlyStub, 240_000).tier, 'original_incoherent');

  // All-[00:00.00] pseudo-synced LRC and extreme-offset all-zero LRC are rejected as empty shells
  const allZeroPseudo = parseLrcTrack('[00:00.00]Line A\n[00:00.00]Line B\n[00:00.00]Line C');
  assert.equal(evaluateLyricQuality(allZeroPseudo, 200_000).tier, 'empty');
  const clampedOffset = parseLrcTrack(
    '[offset:+300000]\n[00:10.00]Line A\n[01:00.00]Line B\n[02:00.00]Line C'
  );
  assert.equal(evaluateLyricQuality(clampedOffset, 200_000).tier, 'empty');

  // Credit-only translation does not flip hasTranslation to true; leading credit is stripped cleanly
  const creditTransOnly = parseLrcTrack(
    '[00:00.00]作词 : Author\n[00:10.00]Vocal 1\n[01:00.00]Vocal 2\n[02:00.00]Vocal 3',
    '[00:00.00]翻译 : Trans'
  );
  assert.equal(creditTransOnly.hasTranslation, false);
  assert.equal(creditTransOnly.lines.length, 3);
  assert.equal(creditTransOnly.lines[0].text, 'Vocal 1');
  assert.equal(evaluateLyricQuality(creditTransOnly, 200_000).tier, 'original_coherent');

  const sameZeroCreditAndVocal = parseLrcTrack(
    '[00:00.00]作词 : Author\n[00:00.00]Opening vocal\n[01:00.00]Second line\n[02:00.00]Third line',
    '[00:00.00]开场首句译文'
  );
  assert.equal(sameZeroCreditAndVocal.lines.length, 3);
  assert.deepEqual(sameZeroCreditAndVocal.lines[0], {
    timeMs: 0,
    text: 'Opening vocal',
    translation: '开场首句译文',
  });
  assert.equal(sameZeroCreditAndVocal.hasTranslation, true);

  // Extended NetEase credit prefixes (词曲/演唱/原唱/钢琴/演奏) preserve instrumental classification
  const extCreditInst = parseLrcTrack(
    '[00:00.00]词曲 : Foo\n[00:01.00]钢琴 : Bar\n[00:02.00]演奏 : Baz',
    '',
    { apiIsInstrumental: true }
  );
  assert.equal(extCreditInst.isInstrumental, true);
  assert.deepEqual(extCreditInst.lines, []);
});

test('parseLrcTrack strips leading and trailing credit blocks without deleting mid-song lyrics or stealing translations', () => {
  const lrc = [
    '[00:00.00]作词 : Author',
    '[00:01.00]词/曲 : Author',
    '[00:02.00]編曲 : Arranger',
    '[00:03.00]制作 : Producer',
    '[00:15.00]First vocal line',
    '[01:10.00]Vocal: mid-song spoken line',
    '[02:20.00]Last vocal line',
    '[03:40.00]混音 : Mixer',
    '[03:41.00]母带处理 : Mastering',
  ].join('\n');
  const tlyric = [
    '[00:15.00]第一句译文',
    '[02:20.00]最后一句译文',
  ].join('\n');

  const parsed = parseLrcTrack(lrc, tlyric);
  assert.deepEqual(
    parsed.lines.map((l) => l.text),
    ['First vocal line', 'Vocal: mid-song spoken line', 'Last vocal line']
  );
  assert.equal(parsed.lines[0].translation, '第一句译文');
  assert.equal(parsed.lines[2].translation, '最后一句译文');

  // Stripping leading credit before alignment prevents a [00:00.00] credit from stealing a [00:00.01] vocal translation.
  const nearZero = parseLrcTrack(
    '[00:00.00]作词 : Author\n[00:00.04]Opening vocal',
    '[00:00.01]开场译文'
  );
  assert.equal(nearZero.lines.length, 1);
  assert.deepEqual(nearZero.lines[0], {
    timeMs: 40,
    text: 'Opening vocal',
    translation: '开场译文',
  });

  // Non-colon leading lines containing credit-like words are never stripped.
  const nonColon = parseLrcTrack('[00:05.00]词曲很好听\n[00:15.00]第二句');
  assert.deepEqual(
    nonColon.lines.map((l) => l.text),
    ['词曲很好听', '第二句']
  );
});
