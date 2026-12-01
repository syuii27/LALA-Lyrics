import type {
  DiagnosticProbeReport,
  LrcLine,
  PlaybackSnapshot,
  ResolvedLyricsResult,
} from '../core/types.ts';

interface StateResponse {
  snapshot: PlaybackSnapshot | null;
  resolvedLyrics?: ResolvedLyricsResult | null;
  resolving?: boolean;
  sessionCache?: {
    lyricsCount: number;
    negativeCount: number;
    rateLimitRemainingMs: number;
  };
  recentEvents: Array<Record<string, unknown>>;
  appleMusicTabs?: number;
  nativeOverlay?: {
    open: boolean;
    unlocked: boolean;
    showTrans: boolean;
  };
  error?: string;
}

const nativeSection = document.getElementById('nativeSection') as HTMLDivElement;
const nativeStateVal = document.getElementById('nativeStateVal') as HTMLSpanElement;
const nativeUnlockBtn = document.getElementById('nativeUnlockBtn') as HTMLButtonElement;
const nativeTransBtn = document.getElementById('nativeTransBtn') as HTMLButtonElement;
const nativeCloseBtn = document.getElementById('nativeCloseBtn') as HTMLButtonElement;
const stateCard = document.getElementById('stateCard') as HTMLDivElement;
const lyricsCard = document.getElementById('lyricsCard') as HTMLDivElement;
const probeOut = document.getElementById('probeOut') as HTMLPreElement;
const eventsOut = document.getElementById('eventsOut') as HTMLPreElement;
const statusMsg = document.getElementById('statusMsg') as HTMLDivElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const probeBtn = document.getElementById('probeBtn') as HTMLButtonElement;
const copyBtn = document.getElementById('copyBtn') as HTMLButtonElement;

let lastState: StateResponse | null = null;
let lastProbe: DiagnosticProbeReport | null = null;
let lastRenderedStateSig = '';
let lastRenderedEventsSig = '';
let pollTimerId: number | null = null;

function row(label: string, value: string): HTMLDivElement {
  const div = document.createElement('div');
  div.className = 'row';
  const l = document.createElement('span');
  l.className = 'label';
  l.textContent = label;
  const v = document.createElement('span');
  v.className = 'value';
  v.textContent = value;
  div.append(l, v);
  return div;
}

function formatMs(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const m = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const s = String(totalSec % 60).padStart(2, '0');
  return `${m}:${s}`;
}

function formatPreviewLines(lines: LrcLine[]): string {
  const sample = lines.slice(0, 2);
  if (sample.length === 0) return '(无)';
  return sample
    .map((line) =>
      line.translation
        ? `[${formatMs(line.timeMs)}] ${line.text} / ${line.translation}`
        : `[${formatMs(line.timeMs)}] ${line.text}`
    )
    .join(' ; ');
}

function formatProbeErrorMessage(raw: string): string {
  if (raw === 'NO_ACTIVE_TRACK') {
    return '当前未检测到正在播放的 Apple Music 曲目，请在 Edge 打开 music.apple.com 并播放任意曲目。';
  }
  if (raw.startsWith('COOLDOWN_RATE_LIMIT:')) {
    const sec = raw.slice('COOLDOWN_RATE_LIMIT:'.length);
    return `网易云接口刚触发限流风控，冷却中（约 ${sec} 秒后可重试）。`;
  }
  if (raw.startsWith('COOLDOWN_NETWORK:')) {
    const sec = raw.slice('COOLDOWN_NETWORK:'.length);
    return `网易云接口刚出现不可达或超时，短暂冷却中（约 ${sec} 秒后可重试）。`;
  }
  return raw;
}

function formatStatusLabel(rl: ResolvedLyricsResult): string {
  if (rl.status === 'ready') {
    return rl.hasTranslation ? '已就绪（双语）' : '已就绪（仅原文）';
  }
  if (rl.status === 'instrumental') return '纯音乐';
  if (rl.status === 'no_lyrics') return '已匹配但无同步歌词';
  if (rl.status === 'unmatched') return '未命中（已拦截低置信候选）';
  return rl.rateLimited ? '失败（网易云风控冷却）' : '失败（请求异常）';
}

function renderLyricsCard(res: StateResponse) {
  const cacheInfo = res.sessionCache;
  const cooldownSuffix =
    cacheInfo && cacheInfo.rateLimitRemainingMs > 0
      ? `，风控冷却 ${Math.ceil(cacheInfo.rateLimitRemainingMs / 1000)}s`
      : '';
  const cacheSummary = cacheInfo
    ? `歌词 ${cacheInfo.lyricsCount} 条 / 未命中 ${cacheInfo.negativeCount} 条${cooldownSuffix}`
    : '(不可用)';

  const snap = res.snapshot;
  if (!snap || !snap.track) {
    lyricsCard.replaceChildren(
      row('自动状态', '无播放曲目（已清屏）'),
      row('会话缓存', cacheSummary)
    );
    return;
  }

  const rl = res.resolvedLyrics ?? null;
  if (!rl) {
    lyricsCard.replaceChildren(
      row('自动状态', res.resolving ? '正在防抖/请求匹配与歌词...' : '等待解析'),
      row('会话缓存', cacheSummary)
    );
    return;
  }

  const rows: HTMLDivElement[] = [
    row('自动状态', formatStatusLabel(rl)),
    row('会话缓存命中', rl.fromSessionCache ? '是（session RAM）' : '否（本次请求）'),
  ];

  if (rl.matchedSong) {
    const diffText = rl.matchedSong.durDiffMs !== null ? `${rl.matchedSong.durDiffMs}ms` : '?';
    rows.push(
      row(
        '网易云曲目',
        `${rl.matchedSong.name} - ${rl.matchedSong.artists} (#${rl.matchedSong.id}, Δ${diffText})`
      )
    );
  }
  if (rl.versionWarning) {
    rows.push(row('版本提示', `存在明显时长差 (${rl.versionWarning})`));
  }
  if (rl.qualityTier) {
    rows.push(
      row(
        '质量 / 候选',
        `${rl.qualityTier} (尝试 ${rl.alternatesTried.length} 候选, offset=${rl.offsetMs}ms)`
      )
    );
  }
  if (rl.status === 'ready') {
    const translatedCount = rl.lines.filter((line) => line.translation !== null).length;
    rows.push(row('歌词行数', `原文 ${rl.lines.length} / 译文 ${translatedCount}`));
    rows.push(row('双语预览', formatPreviewLines(rl.lines)));
  }
  if (rl.error) {
    rows.push(row('错误', rl.error));
  }
  rows.push(row('会话缓存', cacheSummary));
  lyricsCard.replaceChildren(...rows);
}

function buildStateSignature(res: StateResponse | undefined): string {
  if (!res) return 'null';
  if (res.error) return `err:${res.error}`;
  const r = res.resolvedLyrics;
  const c = res.sessionCache;
  const ev = Array.isArray(res.recentEvents) ? res.recentEvents : [];
  return JSON.stringify({
    tabs: res.appleMusicTabs ?? 0,
    resolving: Boolean(res.resolving),
    snap: res.snapshot ?? null,
    lyrics: r
      ? {
          trackKey: r.trackKey,
          status: r.status,
          hasTranslation: r.hasTranslation,
          fromSessionCache: r.fromSessionCache,
          versionWarning: r.versionWarning,
          qualityTier: r.qualityTier,
          alternatesCount: r.alternatesTried.length,
          offsetMs: r.offsetMs,
          matchedSong: r.matchedSong,
          lineCount: r.lines.length,
          translatedCount: r.lines.filter((l) => l.translation !== null).length,
          preview: formatPreviewLines(r.lines),
          rateLimited: r.rateLimited,
          error: r.error,
        }
      : null,
    cache: c
      ? {
          lyricsCount: c.lyricsCount,
          negativeCount: c.negativeCount,
          cooldownSec: Math.ceil(c.rateLimitRemainingMs / 1000),
        }
      : null,
    evHead: [ev.length, ev[0]?.atIso ?? '', ev[0]?.eventName ?? ''],
    overlay: res.nativeOverlay ?? null,
  });
}

function renderNativeSection(overlay: StateResponse['nativeOverlay']) {
  if (!overlay || !overlay.open) {
    nativeSection.classList.add('hidden');
    return;
  }
  nativeSection.classList.remove('hidden');
  nativeStateVal.textContent = overlay.unlocked ? '解锁拖动中（右键/Esc 锁回）' : '已开启（全鼠标穿透）';
  nativeUnlockBtn.textContent = overlay.unlocked ? '锁定穿透' : '解锁拖动';
  nativeUnlockBtn.classList.toggle('accent', overlay.unlocked);
  nativeTransBtn.textContent = overlay.showTrans ? '隐藏译文' : '显示译文';
}

function renderState(res: StateResponse | undefined) {
  const sig = buildStateSignature(res);
  if (sig === lastRenderedStateSig) {
    return;
  }
  lastRenderedStateSig = sig;

  if (!res) {
    renderNativeSection(undefined);
    stateCard.replaceChildren(row('错误', '未收到扩展后台响应'));
    lyricsCard.replaceChildren(row('错误', '未收到扩展后台响应'));
    eventsOut.textContent = '暂无事件。';
    lastRenderedEventsSig = '';
    return;
  }
  if (res.error) {
    renderNativeSection(undefined);
    stateCard.replaceChildren(row('错误', res.error));
    lyricsCard.replaceChildren(row('错误', res.error));
    return;
  }

  renderNativeSection(res.nativeOverlay);

  const snap = res.snapshot;
  if (!snap || !snap.track) {
    const tabCount = res.appleMusicTabs ?? 0;
    const hint =
      tabCount > 0
        ? `已检测到 ${tabCount} 个 music.apple.com 标签页，但当前无正在播放曲目；请点播任意歌曲`
        : '未检测到 music.apple.com 标签页，请在 Edge 打开 Apple Music 网页版并播放曲目';
    stateCard.replaceChildren(
      row('采集源', snap?.source ?? '未连接'),
      row('检测标签页', String(tabCount)),
      row('提示', hint)
    );
  } else {
    const t = snap.track;
    stateCard.replaceChildren(
      row('采集源 / 事件', `${snap.source} / ${snap.eventName}`),
      row('标题', t.title),
      row('歌手', t.artist || '(空)'),
      row('专辑', t.album || '(空)'),
      row('catalogId', `${t.catalogId ?? '(无)'} [${t.catalogIdSource}]`),
      row('libraryId', t.libraryId ?? '(无)'),
      row('时长 / 进度(ms)', `${t.durationMs} / ${snap.currentTimeMs}`),
      row(
        '时间粒度 / audio(s)',
        `${snap.rawCurrentTimeSec ?? 'null'} (int=${snap.isIntegerTimeSec}) / ${snap.audioCurrentTimeSec ?? 'null'}`
      ),
      row('播放状态', snap.isPlaying ? '播放中' : '已暂停')
    );
  }

  renderLyricsCard(res);

  const evList = Array.isArray(res.recentEvents) ? res.recentEvents : [];
  const evSig = `${evList.length}|${String(evList[0]?.atIso ?? '')}|${String(evList[0]?.eventName ?? '')}`;
  if (evSig !== lastRenderedEventsSig) {
    lastRenderedEventsSig = evSig;
    eventsOut.textContent = evList.length > 0 ? JSON.stringify(evList, null, 2) : '暂无事件。';
  }
}

async function fetchState(forceRefresh: boolean) {
  const res = (await chrome.runtime.sendMessage({
    type: 'GET_STATE',
    payload: forceRefresh ? 'refresh' : null,
  })) as StateResponse | undefined;
  lastState = res ?? null;
  renderState(res);
}

refreshBtn.addEventListener('click', async () => {
  statusMsg.textContent = '正在刷新页面快照...';
  try {
    await fetchState(true);
    statusMsg.textContent = '';
  } catch (err) {
    statusMsg.textContent = err instanceof Error ? err.message : String(err);
  }
});

probeBtn.addEventListener('click', async () => {
  probeBtn.disabled = true;
  statusMsg.textContent = '正在从 Service Worker 请求 iTunes 与网易云...';
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'RUN_CONNECTIVITY_PROBE' })) as
      | { ok: boolean; report?: DiagnosticProbeReport; error?: string }
      | undefined;
    if (res?.ok && res.report) {
      lastProbe = res.report;
      probeOut.textContent = JSON.stringify(res.report, null, 2);
      const mr = res.report.matchResult;
      const rl = res.report.resolvedLyrics;
      const ly = res.report.neteaseLyric;
      if (rl?.status === 'ready' && rl.matchedSong) {
        const diff = rl.matchedSong.durDiffMs;
        const warn = rl.versionWarning ? `，版本提示=${rl.versionWarning}` : '';
        statusMsg.textContent = `命中(${rl.confidence}/${rl.qualityTier})：${rl.matchedSong.name}，时长差 ${diff ?? '?'}ms，轮次 ${rl.queriesRunCount}，候选 ${rl.alternatesTried.length}，歌词 ${ly.lrcSyncedLines}/${ly.tlyricSyncedLines} 行${warn}`;
      } else if (rl?.status === 'instrumental') {
        statusMsg.textContent = `命中纯音乐：${rl.matchedSong?.name ?? '(未知)'}`;
      } else if (rl?.status === 'no_lyrics') {
        statusMsg.textContent = `已匹配但无同步歌词：${rl.matchedSong?.name ?? '(未知)'}（尝试 ${rl.alternatesTried.length} 个候选）`;
      } else if (rl?.status === 'unmatched' || mr?.status === 'unmatched') {
        statusMsg.textContent = `未命中（已拦截低置信候选，轮次 ${mr?.queriesRun.length ?? 0}）`;
      } else {
        const nc = res.report.neteaseSearch;
        statusMsg.textContent = `匹配失败：http=${nc.httpStatus} code=${nc.code} msg=${rl?.error ?? nc.message ?? nc.error ?? 'unknown'}`;
      }
      void fetchState(false);
    } else {
      const msg = formatProbeErrorMessage(res?.error ?? '探针执行失败（未收到有效响应）');
      probeOut.textContent = msg;
      statusMsg.textContent = msg;
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    probeOut.textContent = msg;
    statusMsg.textContent = `探针异常：${msg}`;
  } finally {
    probeBtn.disabled = false;
  }
});

copyBtn.addEventListener('click', async () => {
  try {
    const dump = JSON.stringify({ state: lastState, probe: lastProbe }, null, 2);
    await navigator.clipboard.writeText(dump);
    statusMsg.textContent = '已复制诊断 JSON 到剪贴板。';
  } catch (err) {
    statusMsg.textContent = `复制失败：${err instanceof Error ? err.message : String(err)}`;
  }
});

async function sendNativeAction(message: Record<string, unknown>) {
  try {
    const res = (await chrome.runtime.sendMessage(message)) as
      | { ok?: boolean; error?: string }
      | undefined;
    if (res && res.ok === false) {
      statusMsg.textContent = res.error ?? '透明桌面歌词操作失败';
    }
    await fetchState(false);
  } catch (err) {
    statusMsg.textContent = err instanceof Error ? err.message : String(err);
  }
}

nativeUnlockBtn.addEventListener('click', () => {
  const curUnlocked = Boolean(lastState?.nativeOverlay?.unlocked);
  void sendNativeAction({ type: 'NATIVE_CONTROL', payload: { unlocked: !curUnlocked } });
});

nativeTransBtn.addEventListener('click', () => {
  const curShowTrans = lastState?.nativeOverlay?.showTrans !== false;
  void sendNativeAction({ type: 'NATIVE_CONTROL', payload: { showTrans: !curShowTrans } });
});

nativeCloseBtn.addEventListener('click', () => {
  void sendNativeAction({ type: 'NATIVE_CLOSE' });
});

function scheduleNextPoll() {
  pollTimerId = window.setTimeout(async () => {
    try {
      await fetchState(false);
    } catch {
      // Keep polling even if a transient SW wakeup fails.
    } finally {
      scheduleNextPoll();
    }
  }, 2000);
}

window.addEventListener('unload', () => {
  if (pollTimerId !== null) {
    window.clearTimeout(pollTimerId);
  }
});

fetchState(true)
  .catch((err) => {
    statusMsg.textContent = err instanceof Error ? err.message : String(err);
  })
  .finally(() => {
    scheduleNextPoll();
  });
