import type { DisplayViewState } from '../core/sync-engine.ts';

export function formatDiffSec(diffMs: number | null): string {
  if (diffMs === null || !Number.isFinite(diffMs)) return '版本差异';
  return `版本差 Δ${(diffMs / 1000).toFixed(1)}s`;
}

export function formatStatusMessage(view: DisplayViewState): string {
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
