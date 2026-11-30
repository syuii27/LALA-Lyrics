import type { PlaybackSnapshot, Step1ProbeReport } from '../core/types.ts';

interface StateResponse {
  snapshot: PlaybackSnapshot | null;
  recentEvents: Array<Record<string, unknown>>;
  appleMusicTabs?: number;
  error?: string;
}

const stateCard = document.getElementById('stateCard') as HTMLDivElement;
const probeOut = document.getElementById('probeOut') as HTMLPreElement;
const eventsOut = document.getElementById('eventsOut') as HTMLPreElement;
const statusMsg = document.getElementById('statusMsg') as HTMLDivElement;
const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
const probeBtn = document.getElementById('probeBtn') as HTMLButtonElement;
const copyBtn = document.getElementById('copyBtn') as HTMLButtonElement;

let lastState: StateResponse | null = null;
let lastProbe: Step1ProbeReport | null = null;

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

function renderState(res: StateResponse) {
  stateCard.innerHTML = '';
  if (res.error) {
    stateCard.append(row('错误', res.error));
    return;
  }
  const snap = res.snapshot;
  if (!snap || !snap.track) {
    const tabCount = res.appleMusicTabs ?? 0;
    const hint =
      tabCount > 0
        ? `已检测到 ${tabCount} 个 music.apple.com 标签页，但当前无正在播放曲目；请点播任意歌曲或刷新页面`
        : '未检测到 music.apple.com 标签页，请在 Edge 打开 Apple Music 网页版并播放曲目';
    stateCard.append(
      row('采集源', snap?.source ?? '未连接'),
      row('检测标签页', String(tabCount)),
      row('提示', hint)
    );
  } else {
    const t = snap.track;
    stateCard.append(
      row('采集源 / 事件', `${snap.source} / ${snap.eventName}`),
      row('标题', t.title),
      row('歌手', t.artist || '(空)'),
      row('专辑', t.album || '(空)'),
      row('catalogId', `${t.catalogId ?? '(无)'} [${t.catalogIdSource}]`),
      row('libraryId', t.libraryId ?? '(无)'),
      row('时长 / 进度(ms)', `${t.durationMs} / ${snap.currentTimeMs}`),
      row('时间粒度 / audio(s)', `${snap.rawCurrentTimeSec ?? 'null'} (int=${snap.isIntegerTimeSec}) / ${snap.audioCurrentTimeSec ?? 'null'}`),
      row('播放状态 / DocPiP', `${snap.isPlaying ? '播放中' : '已暂停'} / ${snap.hasDocPiP}`)
    );
  }

  eventsOut.textContent =
    res.recentEvents.length > 0 ? JSON.stringify(res.recentEvents, null, 2) : '暂无事件。';
}

async function fetchState(forceRefresh: boolean) {
  const res = (await chrome.runtime.sendMessage({
    type: 'GET_STATE',
    payload: forceRefresh ? 'refresh' : null,
  })) as StateResponse;
  lastState = res;
  renderState(res);
}

refreshBtn.addEventListener('click', async () => {
  statusMsg.textContent = '已请求页面刷新快照...';
  await fetchState(true);
  setTimeout(() => {
    fetchState(false).catch(() => {});
    statusMsg.textContent = '';
  }, 250);
});

probeBtn.addEventListener('click', async () => {
  probeBtn.disabled = true;
  statusMsg.textContent = '正在从 Service Worker 请求 iTunes 与网易云...';
  try {
    const res = (await chrome.runtime.sendMessage({ type: 'RUN_CONNECTIVITY_PROBE' })) as {
      ok: boolean;
      report?: Step1ProbeReport;
      error?: string;
    };
    if (res.ok && res.report) {
      lastProbe = res.report;
      probeOut.textContent = JSON.stringify(res.report, null, 2);
      const mr = res.report.matchResult;
      const ly = res.report.neteaseLyric;
      if (mr?.status === 'matched' && mr.selected) {
        const diff = mr.selected.score.durDiffMs;
        const warn = mr.versionWarning ? `，版本提示=${mr.versionWarning}` : '';
        statusMsg.textContent = `命中(${mr.confidence})：${mr.selected.candidate.name}，时长差 ${diff ?? '?'}ms，轮次 ${mr.queriesRun.length}，歌词 ${ly.lrcSyncedLines}/${ly.tlyricSyncedLines} 行${warn}`;
      } else if (mr?.status === 'unmatched') {
        statusMsg.textContent = `未命中（已拦截低置信候选，轮次 ${mr.queriesRun.length}）`;
      } else {
        const nc = res.report.neteaseSearch;
        statusMsg.textContent = `匹配失败：http=${nc.httpStatus} code=${nc.code} msg=${nc.message ?? nc.error ?? 'unknown'}`;
      }
    } else {
      probeOut.textContent = res.error ?? '探针执行失败';
      statusMsg.textContent = '探针执行失败。';
    }
  } finally {
    probeBtn.disabled = false;
  }
});

copyBtn.addEventListener('click', async () => {
  const dump = JSON.stringify({ state: lastState, probe: lastProbe }, null, 2);
  await navigator.clipboard.writeText(dump);
  statusMsg.textContent = '已复制诊断 JSON 到剪贴板。';
});

fetchState(true).catch((err) => {
  statusMsg.textContent = err instanceof Error ? err.message : String(err);
});

window.setInterval(() => {
  fetchState(false).catch(() => {});
}, 800);
