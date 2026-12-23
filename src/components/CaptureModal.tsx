import React, { useRef, useState } from 'react';
import { ClipboardPaste, ImagePlus, Upload, X } from 'lucide-react';
import { readFileAsDataUrl, readImageDimensions } from '../lib/classify';
import { readSystemClipboard } from '../lib/clipboardApi';

interface CaptureModalProps {
  open: boolean;
  onClose: () => void;
  onSaveText: (text: string, sourceLabel?: string) => void;
  onSaveImage: (payload: {
    title: string;
    imageUrl: string;
    mimeType: string;
    width: number;
    height: number;
    sizeBytes: number;
    sourceLabel?: string;
  }) => void;
}

export function CaptureModal({ open, onClose, onSaveText, onSaveImage }: CaptureModalProps) {
  const [text, setText] = useState('');
  const [sourceLabel, setSourceLabel] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleReadClipboard = async () => {
    setReading(true);
    setFeedback(null);
    const result = await readSystemClipboard();
    setReading(false);

    if (!result.ok) {
      setFeedback(result.reason);
      return;
    }

    if (result.data.kind === 'image') {
      onSaveImage({
        ...result.data,
        sourceLabel: sourceLabel.trim() || 'Clipboard Sistem',
      });
      setText('');
      setSourceLabel('');
      onClose();
    } else {
      onSaveText(result.data.text, sourceLabel.trim() || 'Clipboard Sistem');
      setText('');
      setSourceLabel('');
      onClose();
    }
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    onSaveText(text, sourceLabel.trim() || 'Input Manual');
    setText('');
    setSourceLabel('');
    setFeedback(null);
    onClose();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type.startsWith('image/')) {
      const imageUrl = await readFileAsDataUrl(file);
      const dims = await readImageDimensions(imageUrl);
      onSaveImage({
        title: file.name.replace(/\.[^.]+$/, '') || 'Gambar Unggahan',
        imageUrl,
        mimeType: file.type,
        width: dims.width,
        height: dims.height,
        sizeBytes: file.size,
        sourceLabel: sourceLabel.trim() || 'Berkas Gambar',
      });
      onClose();
    } else {
      const content = await file.text();
      if (content.trim()) {
        onSaveText(content, file.name);
        onClose();
      }
    }
    e.target.value = '';
  };

  const handlePasteInTextarea = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const blob = items[i].getAsFile();
        if (blob) {
          e.preventDefault();
          const imageUrl = await readFileAsDataUrl(blob);
          const dims = await readImageDimensions(imageUrl);
          onSaveImage({
            title: `Tangkapan Layar (${new Date().toLocaleTimeString('id-ID')})`,
            imageUrl,
            mimeType: blob.type || 'image/png',
            width: dims.width,
            height: dims.height,
            sizeBytes: blob.size,
            sourceLabel: sourceLabel.trim() || 'Tempel Langsung',
          });
          onClose();
          return;
        }
      }
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="capture-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#141820]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 px-5 py-4 dark:border-slate-800">
          <h2 id="capture-modal-title" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tangkap ke Riwayat Clipboard
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-5">
          {/* Direct OS Clipboard Read & Image Upload */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <button
              type="button"
              onClick={handleReadClipboard}
              disabled={reading}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 bg-blue-50/70 px-4 py-2.5 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100/80 disabled:opacity-60 whitespace-nowrap dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300 dark:hover:bg-blue-500/20"
            >
              <ClipboardPaste className="h-4 w-4 shrink-0" />
              {reading ? 'Membaca Clipboard...' : 'Baca Clipboard Sekarang'}
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-4 py-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <ImagePlus className="h-4 w-4 shrink-0" />
              Pilih Gambar / Berkas Teks
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.txt,.md,.json,.csv,.ts,.js,.css,.html"
              onChange={handleFileChange}
              className="hidden"
            />
          </div>

          {feedback && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              {feedback}
            </p>
          )}

          <form onSubmit={handleSubmitText} className="space-y-3">
            <div>
              <label htmlFor="clip-textarea" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tempel teks, tautan, kode, warna hex, atau gambar (⌘V / Ctrl+V)
              </label>
              <textarea
                id="clip-textarea"
                value={text}
                onChange={(e) => setText(e.target.value)}
                onPaste={handlePasteInTextarea}
                rows={5}
                autoFocus
                placeholder="Tempel konten di sini atau tekan ⌘V untuk langsung menangkap gambar dari clipboard..."
                className="klip-scroll w-full resize-none rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-[13px] text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            <div>
              <label htmlFor="clip-source" className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">
                Label sumber opsional (mis. Slack, Figma, Terminal)
              </label>
              <input
                id="clip-source"
                type="text"
                value={sourceLabel}
                onChange={(e) => setSourceLabel(e.target.value)}
                placeholder="Opsional"
                className="w-full rounded-lg border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/15 dark:border-slate-700 dark:bg-slate-900/50 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <span className="inline-flex items-center gap-1.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                <Upload className="h-3.5 w-3.5" />
                Tarik & lepas gambar di mana saja juga didukung
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-md px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={!text.trim()}
                  className="rounded-md bg-blue-600 px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-45"
                >
                  Simpan ke TempelSleman
                </button>
              </div>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
