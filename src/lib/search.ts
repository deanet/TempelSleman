import { ClipCategoryFilter, ClipItem, MatchRange, ScoredClip, SortMode } from '../types/clip';

function mergeRanges(ranges: MatchRange[]): MatchRange[] {
  if (ranges.length <= 1) return ranges;
  const merged: MatchRange[] = [ranges[0]];
  for (let i = 1; i < ranges.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = ranges[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ ...curr });
    }
  }
  return merged;
}

/**
 * Ultra-fast Maccy-grade search:
 * 1. Exact substring match gets highest priority + clean contiguous highlight range.
 * 2. Multi-token AND match (space-separated keywords) gets second priority.
 * 3. Ordered fuzzy subsequence match gets fallback priority with per-char ranges.
 * Zero RegExp compilation in the hot loop — filters 1,000+ clips in <1ms.
 */
function matchText(preview: string, searchIndex: string, queryLower: string): { score: number; ranges: MatchRange[] } | null {
  const previewLower = preview.toLowerCase();

  // 1. Direct substring match on preview (fastest & cleanest highlight)
  const directIdx = previewLower.indexOf(queryLower);
  if (directIdx !== -1) {
    const startBonus = directIdx === 0 ? 120 : 80;
    return {
      score: startBonus + (queryLower.length / Math.max(preview.length, 1)) * 40,
      ranges: [{ start: directIdx, end: directIdx + queryLower.length }],
    };
  }

  // 2. Direct substring match on full indexed content (e.g. multi-line body or domain)
  if (searchIndex.includes(queryLower)) {
    return { score: 65, ranges: [] };
  }

  // 3. Space-separated multi-token matching ("react hook" matches "useCallback in React hooks")
  if (queryLower.includes(' ')) {
    const tokens = queryLower.split(/\s+/).filter(Boolean);
    if (tokens.length > 1 && tokens.every((t) => searchIndex.includes(t))) {
      const ranges: MatchRange[] = [];
      for (const token of tokens) {
        const idx = previewLower.indexOf(token);
        if (idx !== -1) {
          ranges.push({ start: idx, end: idx + token.length });
        }
      }
      ranges.sort((a, b) => a.start - b.start);
      return { score: 55, ranges: mergeRanges(ranges) };
    }
  }

  // 4. Ordered fuzzy character match (like Maccy / Spotlight)
  let qi = 0;
  let score = 0;
  let consecutive = 0;
  const ranges: MatchRange[] = [];
  const qLen = queryLower.length;

  for (let pi = 0; pi < previewLower.length && qi < qLen; pi++) {
    if (previewLower.charCodeAt(pi) === queryLower.charCodeAt(qi)) {
      consecutive += 1;
      const boundaryBonus = pi === 0 || previewLower[pi - 1] === ' ' || previewLower[pi - 1] === '/' || previewLower[pi - 1] === '-' ? 6 : 0;
      score += 4 + consecutive * 3 + boundaryBonus;
      ranges.push({ start: pi, end: pi + 1 });
      qi += 1;
    } else {
      consecutive = 0;
    }
  }

  if (qi === qLen) {
    return { score: Math.min(50, score), ranges: mergeRanges(ranges) };
  }

  return null;
}

export function matchesCategory(item: ClipItem, category: ClipCategoryFilter): boolean {
  switch (category) {
    case 'all':
      return true;
    case 'pinned':
      return item.pinned;
    case 'text':
      return !item.pinned && item.type === 'text';
    case 'link':
      return item.type === 'link';
    case 'image':
      return item.type === 'image';
    case 'code_color':
      return !item.pinned && (item.type === 'code' || item.type === 'color');
  }
}

export function filterAndSortClips(
  clips: ClipItem[],
  query: string,
  category: ClipCategoryFilter,
  sortMode: SortMode
): ScoredClip[] {
  const trimmed = query.trim().toLowerCase();
  const results: ScoredClip[] = [];

  for (let i = 0; i < clips.length; i++) {
    const item = clips[i];
    if (!matchesCategory(item, category)) continue;

    if (!trimmed) {
      results.push({ item, score: 0, ranges: [] });
    } else {
      const match = matchText(item.preview, item.searchIndex, trimmed);
      if (match) {
        results.push({ item, score: match.score, ranges: match.ranges });
      }
    }
  }

  results.sort((a, b) => {
    if (trimmed && Math.abs(b.score - a.score) > 5) {
      return b.score - a.score;
    }

    if (sortMode === 'frequent' && b.item.copyCount !== a.item.copyCount) {
      return b.item.copyCount - a.item.copyCount;
    }

    return b.item.lastCopiedAt - a.item.lastCopiedAt;
  });

  return results;
}
