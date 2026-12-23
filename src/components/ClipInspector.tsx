import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Pencil,
  Pin,
  Scissors,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  formatBytes,
  formatFullTimestamp,
  getTypeLabel,
  hexToHslString,
  hexToRgbString,
  stripTrackingParams,
} from '../lib/classify';
import { ClipItem } from '../types/clip';

interface ClipInspectorProps {
  item: ClipItem | null;
  onCopy: (item: ClipItem, options?: { plainTextOnly?: boolean; overrideText?: string }) => void;
  onTogglePin: (item: ClipItem) => void;
  onDelete: (item: ClipItem) => void;
  onUpdateContent: (item: ClipItem, newContent: string) => void;
}

export function ClipInspector({
  item,
  onCopy,
  onTogglePin,
  onDelete,
  onUpdateContent,
}: ClipInspectorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [imgZoomed, setImgZoomed] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    setIsEditing(false);
    setImgZoomed(false);
    setImgBroken(false);
    setDraft(item?.content ?? '');
  }, [item?.id]);

  const flashCopied = (key: string) => {
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1400);
  };

  if (!item) {
    return (
      <aside className="hidden flex-1 flex-col items-center justify-center bg-white p-10 text-center dark:bg-[#131720] lg:flex">
        <div className="max-w-xs space-y-2">
          <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Pilih item untuk pratinjau
          </p>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            Gunakan tombol panah ↑ ↓ untuk menjelajah riwayat, tekan Enter untuk menyalin cepat, atau tekan ⌘V / Ctrl+V di mana saja untuk menambahkan teks maupun gambar.
          </p>
        </div>
      </aside>
    );
  }

  const lineCount = item.type === 'image' ? 0 : item.content.split('\n').length;
  const wordCount =
    item.type === 'image'
      ? 0
      : item.content
          .trim()
          .split(/\s+/)
          .filter(Boolean).length;

  const cleanUrl = item.type === 'link' ? stripTrackingParams(item.content) : null;
  const hasTrackingParams = Boolean(cleanUrl && cleanUrl !== item.content.trim());

  const handleSaveEdit = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onUpdateContent(item, draft);
    setIsEditing(false);
  };

  const handleDownloadImage = () => {
    if (!item.imageUrl) return;
    const link = document.createElement('a');
    link.href = item.imageUrl;
    const ext = item.mimeType?.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
    const safeName = item.preview.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'tempelsleman-gambar';
    link.download = `${safeName}.${ext}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <aside className="hidden min-w-0 flex-1 flex-col bg-white dark:bg-[#131720] lg:flex">
      {/* Inspector Header — clean unboxed metadata & primary actions */}
      <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 px-6 py-3.5 dark:border-slate-800">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            <span className="font-medium text-slate-800 dark:text-slate-200">{getTypeLabel(item.type)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatFullTimestamp(item.lastCopiedAt)}</span>
            <span aria-hidden="true">·</span>
            <span>Disalin {item.copyCount}×</span>
            {item.pinned && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-blue-600 dark:text-blue-400">Disematkan</span>
              </>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {item.type !== 'image' && !isEditing && (
            <button
              type="button"
              onClick={() => {
                setDraft(item.content);
                setIsEditing(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
          )}
          <button
            type="button"
            onClick={() => onTogglePin(item)}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              item.pinned
                ? 'bg-blue-50 text-blue-700 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white'
            }`}
          >
            <Pin className={`h-3.5 w-3.5 ${item.pinned ? 'fill-current' : ''}`} />
            {item.pinned ? 'Lepas Sematan' : 'Sematkan'}
          </button>
          <button
            type="button"
            onClick={() => onDelete(item)}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 whitespace-nowrap shrink-0 dark:text-slate-300 dark:hover:bg-red-950/50 dark:hover:text-red-400"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Hapus
          </button>
        </div>
      </div>

      {/* Main Inspector Body */}
      <div className="klip-scroll flex-1 overflow-y-auto px-6 py-5">
        {item.type === 'image' ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h2 className="truncate font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                {item.preview}
              </h2>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setImgZoomed((z) => !z)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  {imgZoomed ? <ZoomOut className="h-3.5 w-3.5" /> : <ZoomIn className="h-3.5 w-3.5" />}
                  {imgZoomed ? 'Sesuaikan' : 'Perbesar'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadImage}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Unduh
                </button>
              </div>
            </div>

            <div className="klip-checkerboard overflow-auto rounded-lg border border-slate-200/90 p-3 dark:border-slate-800">
              {item.imageUrl && !imgBroken ? (
                <img
                  src={item.imageUrl}
                  alt={item.preview}
                  referrerPolicy="no-referrer"
                  onError={() => setImgBroken(true)}
                  className={`mx-auto rounded-[4px] transition-transform duration-150 ${
                    imgZoomed ? 'max-w-none' : 'max-h-[380px] w-auto object-contain'
                  }`}
                />
              ) : (
                <div className="flex h-56 flex-col items-center justify-center gap-2 text-slate-400">
                  <ImageIcon className="h-8 w-8" />
                  <span className="text-xs">Pratinjau gambar tidak tersedia</span>
                </div>
              )}
            </div>

            <dl className="grid grid-cols-3 gap-4 border-t border-slate-100 pt-4 text-xs tabular-nums dark:border-slate-800/80">
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Dimensi</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {item.width && item.height ? `${item.width} × ${item.height} px` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Format</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {item.mimeType?.replace('image/', '').toUpperCase() ?? 'IMG'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 dark:text-slate-400">Ukuran</dt>
                <dd className="mt-1 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {formatBytes(item.sizeBytes)}
                </dd>
              </div>
            </dl>
          </div>
        ) : isEditing ? (
          <div className="flex h-full flex-col gap-3">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={12}
              autoFocus
              className="klip-scroll w-full flex-1 resize-none rounded-lg border border-blue-500/60 bg-slate-50/70 p-4 font-mono text-[13px] leading-relaxed text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 dark:bg-slate-900/70 dark:text-slate-100"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(item.content);
                  setIsEditing(false);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <X className="h-3.5 w-3.5" />
                Batal
              </button>
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                <Check className="h-3.5 w-3.5" />
                Simpan Perubahan
              </button>
            </div>
          </div>
        ) : item.type === 'color' && item.colorHex ? (
          <div className="space-y-5">
            <div
              className="h-36 w-full rounded-lg border border-black/10 dark:border-white/10"
              style={{ backgroundColor: item.colorHex }}
            />
            <div className="divide-y divide-slate-100 border-y border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
              {[
                { label: 'HEX', value: item.colorHex },
                { label: 'RGB', value: hexToRgbString(item.colorHex) },
                { label: 'HSL', value: hexToHslString(item.colorHex) },
              ].map((fmt) => (
                <div key={fmt.label} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-4">
                    <span className="w-10 text-xs font-medium text-slate-500 dark:text-slate-400">
                      {fmt.label}
                    </span>
                    <code className="font-mono text-[13px] font-medium text-slate-900 dark:text-slate-100">
                      {fmt.value}
                    </code>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onCopy(item, { overrideText: fmt.value });
                      flashCopied(fmt.label);
                    }}
                    className="inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                  >
                    {copiedKey === fmt.label ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Salin
                      </>
                    )}
                  </button>
                </div>
              ))}
            </div>
          </div>
        ) : item.type === 'link' ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {item.domain ?? 'Tautan Web'}
              </p>
              <div className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-4 font-mono text-[13px] leading-relaxed break-all text-slate-900 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-100">
                {item.content}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={item.content.trim()}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Tautan
              </a>

              {hasTrackingParams && cleanUrl && (
                <button
                  type="button"
                  onClick={() => {
                    onCopy(item, { overrideText: cleanUrl });
                    flashCopied('clean');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
                >
                  {copiedKey === 'clean' ? (
                    <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Scissors className="h-3.5 w-3.5" />
                  )}
                  Salin Tanpa Parameter UTM
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onCopy(item, { overrideText: `[${item.domain ?? 'Tautan'}](${item.content.trim()})` });
                  flashCopied('md');
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                {copiedKey === 'md' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <FileText className="h-3.5 w-3.5" />
                )}
                Salin Markdown
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <pre
              className={`klip-scroll overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-slate-200/90 bg-slate-50/70 p-4 leading-relaxed text-slate-900 dark:border-slate-800 dark:bg-slate-900/50 dark:text-slate-100 ${
                item.type === 'code' ? 'font-mono text-[12.5px]' : 'font-sans text-[14px]'
              }`}
            >
              {item.content}
            </pre>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              <span>{item.content.length} karakter</span>
              <span aria-hidden="true">·</span>
              <span>{wordCount} kata</span>
              <span aria-hidden="true">·</span>
              <span>{lineCount} baris</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(item.sizeBytes)}</span>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Action Footer — crisp single-row primary & secondary copy actions */}
      <div className="flex items-center justify-between gap-4 border-t border-slate-200/80 bg-slate-50/60 px-6 py-3 dark:border-slate-800 dark:bg-[#10141C]">
        <div className="flex items-center gap-3 text-xs text-slate-500 dark:text-slate-400">
          {item.sourceLabel && <span>{item.sourceLabel}</span>}
        </div>

        <div className="flex items-center gap-2">
          {item.type !== 'image' && (
            <button
              type="button"
              onClick={() => onCopy(item, { plainTextOnly: true })}
              className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>Salin Teks Polos</span>
              <kbd className="font-mono text-[10.5px] text-slate-400 dark:text-slate-500">⇧↵</kbd>
            </button>
          )}
          <button
            type="button"
            onClick={() => onCopy(item)}
            className="inline-flex items-center gap-2 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            <span>{item.type === 'image' ? 'Salin Gambar' : 'Salin ke Clipboard'}</span>
            <kbd className="font-mono text-[10.5px] text-blue-100/90">↵</kbd>
          </button>
        </div>
      </div>
    </aside>
  );
}
