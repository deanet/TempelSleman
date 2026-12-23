import React, { useRef } from 'react';
import { Download, RotateCcw, Trash2, Upload, X } from 'lucide-react';
import { AppSettings, ThemePreference } from '../types/clip';

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  totalCount: number;
  pinnedCount: number;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onExportJson: () => void;
  onImportJson: (file: File) => void;
  onRestoreSamples: () => void;
  onClearUnpinned: () => void;
  onClearAll: () => void;
}

export function SettingsModal({
  open,
  settings,
  totalCount,
  pinnedCount,
  onClose,
  onUpdateSettings,
  onExportJson,
  onImportJson,
  onRestoreSamples,
  onClearUnpinned,
  onClearAll,
}: SettingsModalProps) {
  const importRef = useRef<HTMLInputElement>(null);

  if (!open) return null;

  const handleFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onImportJson(file);
      e.target.value = '';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#141820]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 id="settings-modal-title" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pengaturan TempelSleman
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {totalCount} item tersimpan secara lokal · {pinnedCount} disematkan
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pengaturan"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="klip-scroll max-h-[75vh] space-y-6 overflow-y-auto p-6">
          {/* Behavior toggles */}
          <div className="space-y-3">
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Perilaku Clipboard
            </h3>
            <div className="divide-y divide-slate-100 border-y border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
              <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Tangkap otomatis saat jendela aktif
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Memeriksa clipboard sistem secara otomatis ketika Anda kembali ke tab TempelSleman.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.autoCaptureOnFocus}
                  onChange={(e) => onUpdateSettings({ autoCaptureOnFocus: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Pindahkan ke paling atas saat disalin ulang
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Item yang baru saja dipilih naik ke urutan pertama seperti pengaturan bawaan Maccy.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.moveToTopOnCopy}
                  onChange={(e) => onUpdateSettings({ moveToTopOnCopy: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Abaikan duplikat otomatis
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Menyalin konten yang sama akan memperbarui stempel waktu tanpa menggandakan entri.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.ignoreDuplicates}
                  onChange={(e) => onUpdateSettings({ ignoreDuplicates: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-4 py-3">
                <div>
                  <p className="text-xs font-medium text-slate-900 dark:text-slate-100">
                    Salin sebagai teks polos secara bawaan
                  </p>
                  <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                    Menekan Enter langsung menyalin versi teks polos tanpa format tambahan.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={settings.plainTextDefault}
                  onChange={(e) => onUpdateSettings({ plainTextDefault: e.target.checked })}
                  className="h-4 w-4 rounded border-slate-300 accent-blue-600"
                />
              </label>
            </div>
          </div>

          {/* Capacity & Theme */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="max-history" className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Batas Riwayat Maksimum
              </label>
              <select
                id="max-history"
                value={settings.maxHistory}
                onChange={(e) => onUpdateSettings({ maxHistory: Number(e.target.value) })}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
              >
                <option value={50}>50 item</option>
                <option value={100}>100 item</option>
                <option value={250}>250 item</option>
                <option value={500}>500 item</option>
                <option value={1000}>1.000 item</option>
              </select>
            </div>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Tema Tampilan
              </span>
              <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800/80">
                {(
                  [
                    { value: 'light', label: 'Terang' },
                    { value: 'dark', label: 'Gelap' },
                    { value: 'system', label: 'Sistem' },
                  ] as Array<{ value: ThemePreference; label: string }>
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onUpdateSettings({ theme: opt.value })}
                    className={`rounded-md py-1.5 text-xs font-medium transition-colors ${
                      settings.theme === opt.value
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Local Backup & Maintenance */}
          <div className="space-y-3 border-t border-slate-100 pt-4 dark:border-slate-800/80">
            <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
              Cadangan & Pemeliharaan Data Lokal
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onExportJson}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor JSON
              </button>

              <button
                type="button"
                onClick={() => importRef.current?.click()}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-3.5 w-3.5" />
                Impor JSON
              </button>
              <input
                ref={importRef}
                type="file"
                accept="application/json,.json"
                onChange={handleFilePick}
                className="hidden"
              />

              <button
                type="button"
                onClick={onRestoreSamples}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Muat Contoh Data
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={onClearUnpinned}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:border-red-200 hover:bg-red-50 hover:text-red-700 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:border-red-900 dark:hover:bg-red-950/50 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Riwayat (Simpan Sematan)
              </button>

              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1.5 rounded-md border border-red-200 bg-red-50/70 px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-100 whitespace-nowrap dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Kosongkan Semua
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
