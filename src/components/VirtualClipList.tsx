import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Copy, Image as ImageIcon, Pin, Trash2 } from 'lucide-react';
import { formatRelativeTime, getTypeLabel } from '../lib/classify';
import { ClipItem, ScoredClip } from '../types/clip';
import { ClipTypeIcon } from './ClipTypeIcon';
import { HighlightedText } from './HighlightedText';

const ROW_HEIGHT = 56;
const OVERSCAN = 6;

interface RowProps {
  scored: ScoredClip;
  index: number;
  isSelected: boolean;
  now: number;
  compact?: boolean;
  onSelect: (index: number) => void;
  onCopy: (item: ClipItem) => void;
  onPreviewImage?: (item: ClipItem) => void;
  onTogglePin: (item: ClipItem) => void;
  onDelete: (item: ClipItem) => void;
}

const ClipRow = memo(function ClipRow({
  scored,
  index,
  isSelected,
  now,
  compact,
  onSelect,
  onCopy,
  onPreviewImage,
  onTogglePin,
  onDelete,
}: RowProps) {
  const { item, ranges } = scored;
  const [imgBroken, setImgBroken] = useState(false);

  return (
    <div
      role="option"
      aria-selected={isSelected}
      style={{ height: ROW_HEIGHT, transform: `translateY(${index * ROW_HEIGHT}px)` }}
      onClick={() => {
        onSelect(index);
        if (item.type === 'image' && onPreviewImage) {
          onPreviewImage(item);
        }
      }}
      onMouseEnter={() => {
        if (compact) onSelect(index);
      }}
      onDoubleClick={() => onCopy(item)}
      className={`group absolute inset-x-0 top-0 flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3.5 transition-colors duration-100 dark:border-slate-800/70 ${
        isSelected
          ? 'bg-blue-600/[0.08] text-slate-950 dark:bg-blue-500/[0.16] dark:text-slate-50'
          : 'bg-transparent text-slate-800 hover:bg-slate-50 dark:text-slate-200 dark:hover:bg-slate-800/45'
      }`}
    >
      {/* Thumbnail for image or crisp type icon */}
      {item.type === 'image' && item.imageUrl && !imgBroken ? (
        <div className="h-9 w-12 shrink-0 overflow-hidden rounded-[5px] border border-slate-200/80 bg-slate-100 dark:border-slate-700/80 dark:bg-slate-800">
          <img
            src={item.imageUrl}
            alt={item.preview}
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgBroken(true)}
            className="h-full w-full object-cover"
          />
        </div>
      ) : item.type === 'image' ? (
        <div className="flex h-9 w-12 shrink-0 items-center justify-center rounded-[5px] border border-slate-200/80 bg-slate-100 text-slate-400 dark:border-slate-700/80 dark:bg-slate-800">
          <ImageIcon className="h-4 w-4" />
        </div>
      ) : (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-slate-100/80 dark:bg-slate-800/70">
          <ClipTypeIcon item={item} selected={isSelected} />
        </div>
      )}

      {/* Primary preview + quiet unboxed metadata line */}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p
            className={`truncate text-[13.5px] leading-5 ${
              item.type === 'code' || item.type === 'color' ? 'font-mono text-[12.5px]' : 'font-medium'
            } ${isSelected ? 'text-slate-950 dark:text-white' : 'text-slate-800 dark:text-slate-100'}`}
          >
            <HighlightedText text={item.preview} ranges={ranges} />
          </p>
          {item.pinned && (
            <Pin
              aria-label="Disematkan"
              className="h-3 w-3 shrink-0 fill-blue-600 text-blue-600 dark:fill-blue-400 dark:text-blue-400"
            />
          )}
        </div>

        <div className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-slate-500 tabular-nums dark:text-slate-400">
          <span>{item.domain ?? getTypeLabel(item.type)}</span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeTime(item.lastCopiedAt, now)}</span>
          {item.type === 'image' && item.width && item.height ? (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-mono">
                {item.width}×{item.height}
              </span>
            </>
          ) : item.copyCount > 1 && !compact ? (
            <>
              <span aria-hidden="true">·</span>
              <span>{item.copyCount}× disalin</span>
            </>
          ) : null}
        </div>
      </div>

      {/* Hover quick actions + Maccy quick shortcut hint */}
      <div className="flex shrink-0 items-center gap-1">
        <div className="hidden items-center gap-0.5 group-hover:flex">
          <button
            type="button"
            title="Salin (Enter)"
            onClick={(e) => {
              e.stopPropagation();
              onCopy(item);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Copy className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            title={item.pinned ? 'Lepas sematan (⌥P)' : 'Sematkan (⌥P)'}
            onClick={(e) => {
              e.stopPropagation();
              onTogglePin(item);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-white"
          >
            <Pin className={`h-3.5 w-3.5 ${item.pinned ? 'fill-current text-blue-600 dark:text-blue-400' : ''}`} />
          </button>
          <button
            type="button"
            title="Hapus (⌥⌫)"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item);
            }}
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-red-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/60 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>

        {index < 9 && (
          <kbd
            aria-label={`Pintasan Alt ${index + 1}`}
            className={`ml-1 inline-flex h-5 min-w-[26px] items-center justify-center rounded border px-1 font-mono text-[10.5px] tabular-nums transition-colors ${
              isSelected
                ? 'border-blue-300 bg-blue-600/10 text-blue-700 dark:border-blue-500/40 dark:bg-blue-500/20 dark:text-blue-200'
                : 'border-slate-200/90 bg-slate-50 text-slate-400 group-hover:hidden dark:border-slate-700/80 dark:bg-slate-800/80 dark:text-slate-500'
            }`}
          >
            ⌥{index + 1}
          </kbd>
        )}
      </div>
    </div>
  );
});

interface VirtualClipListProps {
  items: ScoredClip[];
  selectedIndex: number;
  now: number;
  compact?: boolean;
  onSelect: (index: number) => void;
  onCopy: (item: ClipItem) => void;
  onPreviewImage?: (item: ClipItem) => void;
  onTogglePin: (item: ClipItem) => void;
  onDelete: (item: ClipItem) => void;
  emptyState: React.ReactNode;
}

export function VirtualClipList({
  items,
  selectedIndex,
  now,
  compact,
  onSelect,
  onCopy,
  onPreviewImage,
  onTogglePin,
  onDelete,
  emptyState,
}: VirtualClipListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(520);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateHeight = () => setViewportHeight(el.clientHeight || 520);
    updateHeight();

    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // Keep keyboard-selected row smoothly inside viewport with zero jitter
  useEffect(() => {
    const el = containerRef.current;
    if (!el || selectedIndex < 0 || selectedIndex >= items.length) return;

    const rowTop = selectedIndex * ROW_HEIGHT;
    const rowBottom = rowTop + ROW_HEIGHT;
    if (rowTop < el.scrollTop) {
      el.scrollTop = rowTop;
    } else if (rowBottom > el.scrollTop + el.clientHeight) {
      el.scrollTop = rowBottom - el.clientHeight;
    }
  }, [selectedIndex, items.length]);

  if (items.length === 0) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        {emptyState}
      </div>
    );
  }

  const totalHeight = items.length * ROW_HEIGHT;
  const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(items.length - 1, startIndex + visibleCount);

  const visibleSlice: Array<{ scored: ScoredClip; index: number }> = [];
  for (let i = startIndex; i <= endIndex; i++) {
    visibleSlice.push({ scored: items[i], index: i });
  }

  return (
    <div
      ref={containerRef}
      role="listbox"
      aria-label="Daftar riwayat clipboard"
      onScroll={handleScroll}
      className="klip-scroll relative flex-1 overflow-y-auto overscroll-contain focus:outline-none"
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleSlice.map(({ scored, index }) => (
          <ClipRow
            key={scored.item.id}
            scored={scored}
            index={index}
            isSelected={index === selectedIndex}
            now={now}
            compact={compact}
            onSelect={onSelect}
            onCopy={onCopy}
            onPreviewImage={onPreviewImage}
            onTogglePin={onTogglePin}
            onDelete={onDelete}
          />
        ))}
      </div>
    </div>
  );
}
