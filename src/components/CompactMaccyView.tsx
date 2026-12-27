import React, { useState } from 'react';
import { Copy, Download, Maximize2, Plus, Search, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatBytes, formatRelativeTime, getTypeLabel } from '../lib/classify';
import { ClipCategoryFilter, ClipItem, ScoredClip } from '../types/clip';
import { VirtualClipList } from './VirtualClipList';

interface CompactMaccyViewProps {
  searchInputRef: React.RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (q: string) => void;
  category: ClipCategoryFilter;
  onCategoryChange: (c: ClipCategoryFilter) => void;
  items: ScoredClip[];
  selectedIndex: number;
  selectedItem: ClipItem | null;
  now: number;
  onSelect: (index: number) => void;
  onCopy: (item: ClipItem) => void;
  onTogglePin: (item: ClipItem) => void;
  onDelete: (item: ClipItem) => void;
  onOpenCapture: () => void;
  onOpenMacDmg: () => void;
  onExitCompact: () => void;
  emptyState: React.ReactNode;
}

const COMPACT_TABS: Array<{ id: ClipCategoryFilter; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'text', label: 'Teks' },
  { id: 'link', label: 'Tautan' },
  { id: 'image', label: 'Gambar' },
  { id: 'pinned', label: 'Sematan' },
];

export function CompactMaccyView({
  searchInputRef,
  query,
  onQueryChange,
  category,
  onCategoryChange,
  items,
  selectedIndex,
  selectedItem,
  now,
  onSelect,
  onCopy,
  onTogglePin,
  onDelete,
  onOpenCapture,
  onOpenMacDmg,
  onExitCompact,
  emptyState,
}: CompactMaccyViewProps) {
  const [previewImageItem, setPreviewImageItem] = useState<ClipItem | null>(null);
  const [zoomed, setZoomed] = useState(false);

  const handleToggleSidePreview = (item: ClipItem) => {
    setZoomed(false);
    setPreviewImageItem((curr) => (curr?.id === item.id ? null : item));
  };

  const handleDownloadPreview = (item: ClipItem) => {
    if (!item.imageUrl) return;
    const link = document.createElement('a');
    link.href = item.imageUrl;
    const ext = item.mimeType?.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    link.download = `tempelsleman-gambar.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-1 flex-col items-center justify-center px-4 py-6">
      <div className="flex items-start justify-center gap-3">
        {/* Attached Maccy-Style Side Image Preview Card (click-triggered, never on hover/scroll) */}
        {previewImageItem && previewImageItem.imageUrl && (
          <div className="hidden w-[540px] flex-col overflow-hidden rounded-xl border border-slate-200/95 bg-white shadow-xl dark:border-slate-800 dark:bg-[#131720] lg:flex">
            <div className="klip-checkerboard klip-scroll flex max-h-[500px] min-h-[300px] items-center justify-center overflow-auto p-3">
              <img
                src={previewImageItem.imageUrl}
                alt={previewImageItem.preview}
                referrerPolicy="no-referrer"
                onClick={() => setZoomed((z) => !z)}
                title={zoomed ? 'Klik untuk sesuaikan' : 'Klik untuk zoom 100%'}
                className={`cursor-zoom-in rounded-[5px] ${
                  zoomed ? 'max-w-none cursor-zoom-out' : 'max-h-[470px] w-auto object-contain'
                }`}
              />
            </div>

            <div className="flex items-center justify-between gap-2 border-t border-slate-200/80 bg-slate-50/80 px-3 py-2 dark:border-slate-800 dark:bg-[#0F131B]">
              <div className="flex items-center gap-2.5">
                <span className="truncate font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                  {previewImageItem.width && previewImageItem.height
                    ? `${previewImageItem.width}×${previewImageItem.height}`
                    : formatBytes(previewImageItem.sizeBytes)}
                </span>
                <button
                  type="button"
                  onClick={() => setZoomed((z) => !z)}
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-mono text-[11px] text-slate-600 transition-colors hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  {zoomed ? <ZoomOut className="h-3 w-3" /> : <ZoomIn className="h-3 w-3" />}
                  {zoomed ? 'Pas' : '100%'}
                </button>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPreview(previewImageItem)}
                  className="rounded-md bg-slate-200/70 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-300/70 hover:text-slate-950 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700 dark:hover:text-white"
                >
                  Simpan
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onCopy(previewImageItem);
                    setPreviewImageItem(null);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-blue-700"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Salin
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewImageItem(null)}
                  aria-label="Tutup pratinjau samping"
                  className="flex h-7 w-7 items-center justify-center rounded-md text-slate-400 hover:bg-slate-200/70 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Main Compact Maccy Popover */}
        <div className="flex h-[min(560px,calc(100vh-120px))] w-full max-w-[440px] flex-col overflow-hidden rounded-xl border border-slate-200/95 bg-white shadow-xl sm:w-[440px] dark:border-slate-800 dark:bg-[#131720]">
          {/* Maccy-style instant search header */}
          <div className="flex items-center gap-2 border-b border-slate-200/80 px-3.5 py-2.5 dark:border-slate-800">
            <Search className="h-4 w-4 shrink-0 text-slate-400" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => onQueryChange(e.target.value)}
              placeholder="Ketik untuk mencari clipboard..."
              className="w-full bg-transparent text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            {query && (
              <button
                type="button"
                onClick={() => onQueryChange('')}
                aria-label="Hapus pencarian"
                className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenCapture}
              title="Tambah atau baca clipboard (⌥N)"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onExitCompact}
              title="Buka tampilan penuh dengan pratinjau (⌥M)"
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Maximize2 className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Clean segmented filter bar */}
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-1.5 dark:border-slate-800/80">
            <div className="flex items-center gap-0.5 overflow-x-auto">
              {COMPACT_TABS.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => onCategoryChange(tab.id)}
                  className={`rounded-md px-2 py-1 text-[11.5px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                    category === tab.id
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <span className="shrink-0 font-mono text-[11px] text-slate-400 tabular-nums">
              {items.length}
            </span>
          </div>

          {/* Virtualized list */}
          <VirtualClipList
            items={items}
            selectedIndex={selectedIndex}
            now={now}
            compact
            onSelect={onSelect}
            onPreviewImage={handleToggleSidePreview}
            onCopy={onCopy}
            onTogglePin={onTogglePin}
            onDelete={onDelete}
            emptyState={emptyState}
          />

          {/* Selected item quick peek & keyboard hints footer */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200/80 bg-slate-50/80 px-3.5 py-2 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-[#0F131B] dark:text-slate-400">
            <div className="min-w-0 truncate tabular-nums">
              {selectedItem ? (
                <span>
                  {getTypeLabel(selectedItem.type)} · {formatRelativeTime(selectedItem.lastCopiedAt, now)}
                </span>
              ) : (
                <span>Tempel ⌘V di mana saja</span>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-2.5 font-mono text-[10.5px]">
              <span>↵ Salin</span>
              <span>⌥P Semat</span>
              <span>⌥⌫ Hapus</span>
            </div>
          </div>
        </div>
      </div>

      {/* Subtle one-line Mac native .dmg callout directly below popover */}
      <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        <span>Ingin langsung muncul di panel bar atas Mac tanpa browser?</span>
        <button
          type="button"
          onClick={onOpenMacDmg}
          className="inline-flex items-center gap-1.5 font-medium text-blue-600 transition-colors hover:text-blue-700 hover:underline dark:text-blue-400 dark:hover:text-blue-300"
        >
          <Download className="h-3.5 w-3.5" />
          Unduh Aplikasi Mac (.dmg)
        </button>
      </div>
    </div>
  );
}
