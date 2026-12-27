import { useState } from 'react';
import { Check, Code2, Copy, Download, ExternalLink, Terminal, X } from 'lucide-react';
import { trackDownloadEvent } from '../lib/analyticsClient';
import { getCachedDownloadStats, recordDownloadClick } from '../lib/downloadStats';
import {
  downloadMacDmgBuilderScript,
  KLIP_APP_ICON_URL,
  KLIP_GITHUB_DMG_DIRECT_URL,
  KLIP_GITHUB_RELEASES_URL,
  NATIVE_MAC_SWIFT_SOURCE,
} from '../lib/macDmgBuilder';

interface MacDmgModalProps {
  open: boolean;
  onClose: () => void;
}

const TERMINAL_CMD = 'bash ~/Downloads/build-tempelsleman-dmg.sh';

export function MacDmgModal({ open, onClose }: MacDmgModalProps) {
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  const [iconBroken, setIconBroken] = useState(false);

  if (!open) return null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadMacDmgBuilderScript();
      recordDownloadClick();
      trackDownloadEvent({
        fileName: 'build-tempelsleman-dmg.sh',
        appVersion: getCachedDownloadStats().latestTag ?? 'v1.1.2',
        sourceAction: 'modal_script',
      });
      setDownloaded(true);
      window.setTimeout(() => setDownloaded(false), 2600);
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(TERMINAL_CMD);
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="mac-dmg-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#141820]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-4 border-b border-slate-200/80 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-3.5">
            {!iconBroken && (
              <img
                src={KLIP_APP_ICON_URL}
                alt="Ikon Aplikasi TempelSleman"
                referrerPolicy="no-referrer"
                onError={() => setIconBroken(true)}
                className="h-10 w-10 shrink-0 rounded-[9px] object-contain"
              />
            )}
            <div>
              <h2 id="mac-dmg-title" className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pasang TempelSleman untuk macOS (.dmg)
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Aplikasi Menu Bar Native · Ikon Khusus Applications · Impor Sematan Maccy
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="klip-scroll max-h-[76vh] space-y-5 overflow-y-auto p-6">
          {/* Direct GitHub Releases DMG Banner */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200/90 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-900/60">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Unduh langsung TempelSleman.dmg (GitHub Releases)
              </p>
              <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                Universal Binary (Apple Silicon &amp; Intel) yang dibuat otomatis oleh GitHub Actions.
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <a
                href={KLIP_GITHUB_DMG_DIRECT_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  recordDownloadClick();
                  trackDownloadEvent({
                    fileName: 'TempelSleman.dmg',
                    appVersion: getCachedDownloadStats().latestTag ?? 'v1.1.2',
                    sourceAction: 'modal_dmg',
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5" />
                TempelSleman.dmg
              </a>
              <a
                href={KLIP_GITHUB_RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Lihat semua rilis GitHub"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
          </div>

          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
            Atau bangun langsung dari kode sumber Swift di Mac Anda menggunakan skrip lokal <code className="font-mono">build-tempelsleman-dmg.sh</code> di bawah ini:
          </p>

          {/* 3-Step Clear Workflow */}
          <ol className="space-y-3 border-y border-slate-100 py-4 text-xs dark:border-slate-800">
            <li className="flex items-start gap-3">
              <span className="mt-0.5 font-mono font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                01.
              </span>
              <div className="flex-1 space-y-2">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  Unduh skrip terbaru <code className="font-mono">build-tempelsleman-dmg.sh</code> (sudah termasuk ikon, Mode Gelap/Terang &amp; Impor Maccy)
                </p>
                <button
                  type="button"
                  onClick={() => void handleDownload()}
                  disabled={downloading}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 disabled:opacity-60 whitespace-nowrap"
                >
                  {downloaded ? <Check className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
                  {downloading
                    ? 'Menyiapkan skrip & ikon...'
                    : downloaded
                      ? 'Terunduh (build-tempelsleman-dmg.sh)'
                      : 'Unduh Builder Mac (.dmg)'}
                </button>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="mt-0.5 font-mono font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                02.
              </span>
              <div className="flex-1 space-y-2">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  Jalankan di Terminal Mac (selesai ±3 detik):
                </p>
                <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-900/70">
                  <code className="flex items-center gap-2 overflow-x-auto font-mono text-[12px] text-slate-800 dark:text-slate-100">
                    <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    {TERMINAL_CMD}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                  >
                    {copiedCmd ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        Tersalin
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" />
                        Salin
                      </>
                    )}
                  </button>
                </div>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="mt-0.5 font-mono font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                03.
              </span>
              <div className="flex-1">
                <p className="font-medium text-slate-900 dark:text-slate-100">
                  Salin <code className="font-mono">TempelSleman.app</code> ke Applications, lalu klik <strong>Impor Maccy</strong> di pojok kiri bawah TempelSleman
                </p>
                <p className="mt-0.5 text-[11.5px] text-slate-500 dark:text-slate-400">
                  TempelSleman otomatis mendeteksi database Maccy Anda (atau membuka pemilih file <code className="font-mono">Storage.sqlite</code> jika dibatasi izin macOS) dan memindahkan seluruh sematan serta riwayat tanpa duplikat.
                </p>
              </div>
            </li>
          </ol>

          {/* Optional source inspection for full transparency */}
          <div>
            <button
              type="button"
              onClick={() => setShowSource((s) => !s)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 transition-colors hover:text-slate-950 dark:text-slate-400 dark:hover:text-slate-100"
            >
              <Code2 className="h-3.5 w-3.5" />
              {showSource ? 'Sembunyikan kode sumber Swift' : 'Lihat kode sumber native Swift (transparan & lokal)'}
            </button>

            {showSource && (
              <pre className="klip-scroll mt-3 max-h-60 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200">
                {NATIVE_MAC_SWIFT_SOURCE}
              </pre>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
