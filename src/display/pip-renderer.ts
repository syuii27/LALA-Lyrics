import type { LrcLine } from '../core/types.ts';
import type { DisplayViewState, LyricsLanguage, LyricsRenderer } from '../core/sync-engine.ts';

const PIP_STYLES = `
  * {
    box-sizing: border-box;
  }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #1c1c1e;
    color: rgba(255, 255, 255, 0.94);
    font-family: "Segoe UI", "Microsoft YaHei", system-ui, -apple-system, sans-serif;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  .shell {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    height: 100%;
  }
  .hover-bar {
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 10px 12px 12px;
    background: linear-gradient(
      180deg,
      rgba(28, 28, 30, 0.94) 0%,
      rgba(28, 28, 30, 0.78) 62%,
      rgba(28, 28, 30, 0) 100%
    );
    opacity: 0;
    pointer-events: none;
    transition: opacity 0.16s ease 0.1s;
  }
  body:hover .hover-bar,
  body:has(.trans-btn:focus-visible) .hover-bar {
    opacity: 1;
    pointer-events: auto;
    transition-delay: 0.08s;
  }
  .meta {
    min-width: 0;
    font-size: 12px;
    line-height: 1.3;
    color: rgba(255, 255, 255, 0.56);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .meta strong {
    color: rgba(255, 255, 255, 0.88);
    font-weight: 600;
  }
  .trans-btn {
    flex-shrink: 0;
    border: none;
    background: transparent;
    color: rgba(255, 255, 255, 0.38);
    height: 22px;
    padding: 0 7px;
    border-radius: 6px;
    cursor: pointer;
    font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
    font-size: 11.5px;
    font-weight: 500;
    line-height: 22px;
    transition: background 0.14s ease, color 0.14s ease;
  }
  .trans-btn.is-on {
    background: rgba(255, 255, 255, 0.1);
    color: rgba(255, 255, 255, 0.88);
  }
  .trans-btn:hover {
    background: rgba(255, 255, 255, 0.16);
    color: #ffffff;
  }
  .trans-btn:focus-visible {
    outline: 1.5px solid rgba(255, 255, 255, 0.55);
    outline-offset: 1px;
  }
  .warn-pill {
    position: absolute;
    top: 6px;
    right: 8px;
    z-index: 2;
    font-size: 10.5px;
    line-height: 1.2;
    padding: 2px 7px;
    border-radius: 999px;
    white-space: nowrap;
    background: rgba(251, 191, 36, 0.14);
    border: 1px solid rgba(251, 191, 36, 0.38);
    color: #fde68a;
    transition: opacity 0.14s ease;
  }
  body:hover .warn-pill,
  body:has(.trans-btn:focus-visible) .warn-pill {
    opacity: 0;
    pointer-events: none;
  }
  .paused-pill {
    position: absolute;
    bottom: 6px;
    right: 9px;
    z-index: 2;
    font-size: 10px;
    line-height: 1.2;
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.08);
    color: rgba(255, 255, 255, 0.52);
    pointer-events: none;
  }
  .stage {
    flex: 1;
    display: flex;
    flex-direction: column;
    justify-content: safe center;
    align-items: center;
    text-align: center;
    gap: 8px;
    padding: 12px 18px;
    min-height: 0;
    overflow: hidden;
    transition: opacity 0.18s ease;
  }
  .stage.is-paused {
    opacity: 0.62;
  }
  .stage.hide-trans .curr-trans {
    display: none !important;
  }
  :lang(ja) {
    font-family: "Yu Gothic", "Meiryo", "Segoe UI", system-ui, sans-serif;
    word-break: auto-phrase;
  }
  :lang(ko) {
    font-family: "Malgun Gothic", "Segoe UI", system-ui, sans-serif;
  }
  :lang(zh-CN) {
    font-family: "Microsoft YaHei", "Segoe UI", system-ui, sans-serif;
  }
  .line-adj {
    width: 100%;
    font-size: clamp(12.5px, 2.8vw, 14.5px);
    line-height: 1.4;
    letter-spacing: 0.015em;
    color: rgba(255, 255, 255, 0.48);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-height: 1.4em;
    flex-shrink: 0;
  }
  .line-prev {
    opacity: 0.68;
  }
  .line-next {
    opacity: 0.9;
  }
  .line-current {
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-height: 0;
  }
  .curr-orig {
    font-size: clamp(18px, 4.4vw, 24px);
    line-height: 1.42;
    letter-spacing: 0.02em;
    font-weight: 600;
    color: rgba(255, 255, 255, 0.95);
    overflow-wrap: break-word;
    text-wrap: balance;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .curr-orig.is-intro {
    font-size: 16px;
    font-weight: 400;
    letter-spacing: 0.35em;
    text-indent: 0.35em;
    color: rgba(255, 255, 255, 0.42);
  }
  .curr-trans {
    font-size: clamp(14px, 3.3vw, 18px);
    line-height: 1.45;
    letter-spacing: 0.02em;
    font-weight: 400;
    color: rgba(255, 255, 255, 0.68);
    overflow-wrap: break-word;
    text-wrap: balance;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
  }
  .status-box {
    font-size: 14px;
    line-height: 1.5;
    color: rgba(255, 255, 255, 0.72);
    padding: 0 8px;
  }
  .hidden {
    display: none !important;
  }
  @media (max-height: 145px) {
    .line-adj {
      display: none !important;
    }
    .stage {
      padding: 8px 16px;
    }
    .hover-bar {
      padding: 4px 8px 8px 10px;
    }
    .meta {
      font-size: 11.5px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .hover-bar,
    .warn-pill,
    .stage,
    .trans-btn {
      transition: none !important;
    }
  }
`;

function formatDiffSec(diffMs: number | null): string {
  if (diffMs === null || !Number.isFinite(diffMs)) return '版本差异';
  return `版本差 Δ${(diffMs / 1000).toFixed(1)}s`;
}

function formatStatusMessage(view: DisplayViewState): string {
  if (view.mode === 'idle') {
    return '当前无播放曲目，请在 Apple Music 网页版播放歌曲';
  }
  if (view.mode === 'loading') {
    return view.resolving ? '正在自动匹配双语歌词...' : '等待歌词解析...';
  }
  if (view.mode === 'instrumental') {
    return '纯音乐，请欣赏';
  }
  if (view.mode === 'no_lyrics') {
    return '已匹配曲目，但网易云暂无同步歌词';
  }
  if (view.mode === 'unmatched') {
    return '未找到高置信度匹配歌词';
  }
  if (view.mode === 'error') {
    if (view.isRateLimited) {
      return '网易云触发风控冷却，请稍后重试';
    }
    return view.errorReason ? `歌词获取失败：${view.errorReason}` : '歌词获取失败，请稍后重试';
  }
  return '';
}

function toHtmlLang(lang: LyricsLanguage): string {
  if (lang === 'ja') return 'ja';
  if (lang === 'ko') return 'ko';
  if (lang === 'zh') return 'zh-CN';
  return 'en';
}

export function createDocumentPipRenderer(pipWindow: Window): LyricsRenderer {
  const doc = pipWindow.document;
  doc.title = '双语歌词';
  doc.head.replaceChildren();
  doc.body.replaceChildren();

  const styleEl = doc.createElement('style');
  styleEl.textContent = PIP_STYLES;
  doc.head.appendChild(styleEl);

  const shell = doc.createElement('div');
  shell.className = 'shell';

  const hoverBar = doc.createElement('div');
  hoverBar.className = 'hover-bar';

  const metaEl = doc.createElement('div');
  metaEl.className = 'meta';

  const transBtn = doc.createElement('button');
  transBtn.type = 'button';
  transBtn.className = 'trans-btn is-on hidden';
  transBtn.textContent = '译';
  transBtn.setAttribute('aria-label', '切换译文显示');
  transBtn.setAttribute('aria-pressed', 'true');
  transBtn.title = '隐藏中文译文';

  hoverBar.append(metaEl, transBtn);

  const warnPill = doc.createElement('span');
  warnPill.className = 'warn-pill hidden';

  const pausedPill = doc.createElement('span');
  pausedPill.className = 'paused-pill hidden';
  pausedPill.textContent = '已暂停';

  const stage = doc.createElement('div');
  stage.className = 'stage';

  const prevEl = doc.createElement('div');
  prevEl.className = 'line-adj line-prev';

  const currentWrap = doc.createElement('div');
  currentWrap.className = 'line-current';

  const currOrigEl = doc.createElement('div');
  currOrigEl.className = 'curr-orig';

  const currTransEl = doc.createElement('div');
  currTransEl.className = 'curr-trans hidden';
  currTransEl.lang = 'zh-CN';

  currentWrap.append(currOrigEl, currTransEl);

  const nextEl = doc.createElement('div');
  nextEl.className = 'line-adj line-next';

  const statusEl = doc.createElement('div');
  statusEl.className = 'status-box hidden';

  stage.append(prevEl, currentWrap, nextEl, statusEl);
  shell.append(hoverBar, warnPill, pausedPill, stage);
  doc.body.appendChild(shell);

  let showTranslation = true;
  let activeLineAnim: Animation | null = null;
  const reducedMotionQuery =
    typeof pipWindow.matchMedia === 'function'
      ? pipWindow.matchMedia('(prefers-reduced-motion: reduce)')
      : null;

  function onToggleTranslation() {
    showTranslation = !showTranslation;
    stage.classList.toggle('hide-trans', !showTranslation);
    transBtn.classList.toggle('is-on', showTranslation);
    transBtn.setAttribute('aria-pressed', String(showTranslation));
    transBtn.title = showTranslation ? '隐藏中文译文' : '显示中文译文';
    // Clear focus after click so :focus-visible does not pin the hover bar open.
    transBtn.blur();
  }

  transBtn.addEventListener('click', onToggleTranslation);

  let lastMode = '';
  let lastTrackKey: string | null = null;
  let lastTrackTitle = '';
  let lastTrackArtist = '';
  let lastIsPlaying = false;
  let lastHasTranslation = false;
  let lastLyricsLang: LyricsLanguage = 'other';
  let lastVersionWarning: string | null = null;
  let lastVersionDiffMs: number | null = null;
  let lastStatusText = '';
  let lastPrevLine: LrcLine | null = null;
  let lastCurrLine: LrcLine | null = null;
  let lastNextLine: LrcLine | null = null;
  let hasRenderedOnce = false;

  return {
    render(view: DisplayViewState) {
      if (pipWindow.closed) return;

      const statusText = formatStatusMessage(view);
      const prevLine = view.frame?.prevLine ?? null;
      const currLine = view.frame?.currentLine ?? null;
      const nextLine = view.frame?.nextLine ?? null;

      if (
        hasRenderedOnce &&
        view.mode === lastMode &&
        view.trackKey === lastTrackKey &&
        view.trackTitle === lastTrackTitle &&
        view.trackArtist === lastTrackArtist &&
        view.isPlaying === lastIsPlaying &&
        view.hasTranslation === lastHasTranslation &&
        view.lyricsLang === lastLyricsLang &&
        view.versionWarning === lastVersionWarning &&
        view.versionDiffMs === lastVersionDiffMs &&
        statusText === lastStatusText &&
        prevLine === lastPrevLine &&
        currLine === lastCurrLine &&
        nextLine === lastNextLine
      ) {
        return;
      }

      const metaChanged =
        !hasRenderedOnce ||
        view.trackTitle !== lastTrackTitle ||
        view.trackArtist !== lastTrackArtist;
      const langChanged = !hasRenderedOnce || view.lyricsLang !== lastLyricsLang;
      const lineChanged =
        hasRenderedOnce &&
        view.mode === 'ready' &&
        lastMode === 'ready' &&
        view.trackKey === lastTrackKey &&
        currLine !== lastCurrLine;

      hasRenderedOnce = true;
      lastMode = view.mode;
      lastTrackKey = view.trackKey;
      lastTrackTitle = view.trackTitle;
      lastTrackArtist = view.trackArtist;
      lastIsPlaying = view.isPlaying;
      lastHasTranslation = view.hasTranslation;
      lastLyricsLang = view.lyricsLang;
      lastVersionWarning = view.versionWarning;
      lastVersionDiffMs = view.versionDiffMs;
      lastStatusText = statusText;
      lastPrevLine = prevLine;
      lastCurrLine = currLine;
      lastNextLine = nextLine;

      if (metaChanged) {
        metaEl.replaceChildren();
        if (view.trackTitle) {
          const strong = doc.createElement('strong');
          strong.textContent = view.trackTitle;
          metaEl.appendChild(strong);
          if (view.trackArtist) {
            metaEl.appendChild(doc.createTextNode(` — ${view.trackArtist}`));
          }
        } else {
          metaEl.textContent = 'Apple Music 双语歌词';
        }
      }

      if (langChanged) {
        const htmlLang = toHtmlLang(view.lyricsLang);
        prevEl.lang = htmlLang;
        currOrigEl.lang = htmlLang;
        nextEl.lang = htmlLang;
      }

      if (view.versionWarning) {
        warnPill.textContent = formatDiffSec(view.versionDiffMs);
        warnPill.title = '网易云命中同歌异版本，可能存在前奏或尾奏时长差';
        warnPill.classList.remove('hidden');
      } else {
        warnPill.textContent = '';
        warnPill.classList.add('hidden');
      }

      const showTransBtn = view.mode === 'ready' && view.hasTranslation;
      transBtn.classList.toggle('hidden', !showTransBtn);

      const showPaused = view.mode !== 'idle' && !view.isPlaying;
      pausedPill.classList.toggle('hidden', !showPaused);
      stage.classList.toggle('is-paused', view.mode === 'ready' && !view.isPlaying);

      if (view.mode !== 'ready' || !view.frame) {
        prevEl.textContent = '';
        currOrigEl.textContent = '';
        currTransEl.textContent = '';
        nextEl.textContent = '';
        prevEl.classList.add('hidden');
        currentWrap.classList.add('hidden');
        nextEl.classList.add('hidden');
        statusEl.textContent = statusText;
        statusEl.classList.remove('hidden');
        return;
      }

      statusEl.textContent = '';
      statusEl.classList.add('hidden');
      prevEl.classList.remove('hidden');
      currentWrap.classList.remove('hidden');
      nextEl.classList.remove('hidden');

      prevEl.textContent = prevLine?.text ?? '';
      nextEl.textContent = nextLine?.text ?? '';

      if (currLine) {
        currOrigEl.textContent = currLine.text;
        currOrigEl.classList.remove('is-intro');
        currOrigEl.removeAttribute('aria-label');
        if (currLine.translation) {
          currTransEl.textContent = currLine.translation;
          currTransEl.classList.remove('hidden');
        } else {
          currTransEl.textContent = '';
          currTransEl.classList.add('hidden');
        }
      } else {
        currOrigEl.textContent = '· · ·';
        currOrigEl.classList.add('is-intro');
        currOrigEl.setAttribute('aria-label', '前奏');
        currTransEl.textContent = '';
        currTransEl.classList.add('hidden');
      }

      if (
        lineChanged &&
        !(reducedMotionQuery?.matches) &&
        typeof currentWrap.animate === 'function'
      ) {
        activeLineAnim?.cancel();
        activeLineAnim = currentWrap.animate(
          [
            { opacity: 0.45, transform: 'translateY(3px)' },
            { opacity: 1, transform: 'translateY(0)' },
          ],
          { duration: 150, easing: 'ease-out' }
        );
      }
    },
    destroy() {
      activeLineAnim?.cancel();
      activeLineAnim = null;
      transBtn.removeEventListener('click', onToggleTranslation);
      if (!pipWindow.closed) {
        pipWindow.close();
      }
    },
  };
}
