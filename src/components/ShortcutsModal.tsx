import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_GROUPS = [
  {
    title: 'Navigasi & Pencarian',
    items: [
      { keys: ['⌘K', '/'], label: 'Fokus kolom pencarian instan' },
      { keys: ['↑', '↓'], label: 'Pindah baris ke atas / bawah' },
      { keys: ['⌃P', '⌃N'], label: 'Navigasi atas / bawah gaya macOS' },
      { keys: ['Tab'], label: 'Ganti kategori filter clipboard' },
      { keys: ['Esc'], label: 'Bersihkan pencarian atau tutup dialog' },
    ],
  },
  {
    title: 'Aksi Clipboard',
    items: [
      { keys: ['↵'], label: 'Salin item terpilih ke clipboard' },
      { keys: ['⇧', '↵'], label: 'Salin sebagai teks polos' },
      { keys: ['⌥1', '–', '⌥9'], label: 'Salin cepat 9 item teratas' },
      { keys: ['⌥P'], label: 'Sematkan atau lepas sematan item' },
      { keys: ['⌥⌫'], label: 'Hapus item terpilih (bisa urungkan)' },
    ],
  },
  {
    title: 'Tangkap & Tampilan',
    items: [
      { keys: ['⌘V'], label: 'Tangkap teks, tautan, atau gambar langsung' },
      { keys: ['⌥M'], label: 'Alihkan Mode Ringkas Maccy / Penuh' },
      { keys: ['⌥N'], label: 'Buka dialog tangkap clipboard' },
      { keys: ['⌥,'], label: 'Buka pengaturan aplikasi' },
      { keys: ['?'], label: 'Tampilkan daftar pintasan ini' },
    ],
  },
];

export function ShortcutsModal({ open, onClose }: ShortcutsModalProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#141820]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200/80 px-6 py-4 dark:border-slate-800">
          <div>
            <h2 id="shortcuts-modal-title" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Pintasan Keyboard
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Dirancang untuk alur kerja cepat tanpa menyentuh mouse — mendukung Mac (⌘/⌥) dan Windows/Linux (Ctrl/Alt).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pintasan"
            className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 gap-6 p-6 md:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div key={group.title} className="space-y-2.5">
              <h3 className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                {group.title}
              </h3>
              <ul className="divide-y divide-slate-100 border-t border-slate-100 dark:divide-slate-800/80 dark:border-slate-800/80">
                {group.items.map((item) => (
                  <li key={item.label} className="flex items-center justify-between gap-3 py-2 text-xs">
                    <span className="text-slate-600 dark:text-slate-300">{item.label}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((key, idx) =>
                        key === '–' ? (
                          <span key={idx} className="text-slate-400">
                            –
                          </span>
                        ) : (
                          <kbd
                            key={idx}
                            className="inline-flex h-5 min-w-[22px] items-center justify-center rounded border border-slate-200 bg-slate-50 px-1.5 font-mono text-[10.5px] font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                          >
                            {key}
                          </kbd>
                        )
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
