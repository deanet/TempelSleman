import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Check,
  Coffee,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Image as ImageIcon,
  Link2,
  Moon,
  Pin,
  Search,
  Sun,
  Terminal,
  X,
  ZoomIn,
} from 'lucide-react';
import { trackDownloadEvent } from '../lib/analyticsClient';
import {
  DownloadStats,
  getCachedDownloadStats,
  recordDownloadClick,
  refreshGitHubDownloadStats,
  subscribeDownloadStats,
} from '../lib/downloadStats';
import {
  KLIP_APP_ICON_URL,
  KLIP_AUTHOR_URL,
  KLIP_GITHUB_DMG_DIRECT_URL,
  KLIP_GITHUB_RELEASES_URL,
  KLIP_PAYPAL_URL,
  KLIP_PAYPAL_USERNAME,
  KLIP_QRIS_URL,
} from '../lib/macDmgBuilder';

interface PublisherSiteProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onOpenDemo: () => void;
  onOpenMacDmgModal: () => void;
}

interface PreviewDemoRow {
  id: string;
  kind: 'text' | 'link' | 'image';
  title: string;
  meta: string;
  shortcut: string;
  pinned?: boolean;
  imageSrc?: string;
  dims?: string;
}

const HERO_DEMO_ROWS: PreviewDemoRow[] = [
  {
    id: 'row-img',
    kind: 'image',
    title: 'Tangkapan layar wireframe dashboard',
    meta: 'Baru saja · 1440×900',
    shortcut: '⌘1',
    imageSrc: '/src/assets/images/clip_ui_wireframe_1797838403040.jpg',
    dims: '1440×900',
  },
  {
    id: 'row-cmd',
    kind: 'text',
    title: 'for a in 74 82 83 84; do service php$a-fpm reload; done',
    meta: '4 mnt lalu · Teks',
    shortcut: '⌘2',
  },
  {
    id: 'row-link',
    kind: 'link',
    title: 'https://github.com/deanet/TempelSleman/releases/latest',
    meta: '12 mnt lalu · Tautan',
    shortcut: '⌘3',
  },
  {
    id: 'row-pin',
    kind: 'text',
    title: 'ssh deploy@10.24.0.12 -p 2222',
    meta: 'Disematkan · Sematan',
    shortcut: '⌘4',
    pinned: true,
  },
];

const GATEKEEPER_CMD = 'xattr -cr /Applications/TempelSleman.app';

export function PublisherSite({
  isDark,
  onToggleTheme,
  onOpenDemo,
  onOpenMacDmgModal,
}: PublisherSiteProps) {
  const [selectedRowId, setSelectedRowId] = useState<string>('row-img');
  const [sidePreviewOpen, setSidePreviewOpen] = useState<boolean>(true);
  const [previewZoom, setPreviewZoom] = useState<'Pas' | '150%'>('Pas');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [qrisZoomOpen, setQrisZoomOpen] = useState<boolean>(false);
  const [iconError, setIconError] = useState<boolean>(false);
  const [qrisError, setQrisError] = useState<boolean>(false);
  const [sampleImgError, setSampleImgError] = useState<boolean>(false);
  const [downloadStats, setDownloadStats] = useState<DownloadStats>(() =>
    getCachedDownloadStats()
  );

  useEffect(() => {
    const unsubscribe = subscribeDownloadStats(setDownloadStats);
    void refreshGitHubDownloadStats().then(setDownloadStats);
    return unsubscribe;
  }, []);

  const handleTrackDownload = (sourceAction: string) => {
    setDownloadStats(recordDownloadClick());
    trackDownloadEvent({
      fileName: 'TempelSleman.dmg',
      appVersion: downloadStats.latestTag ?? 'v1.1.2',
      sourceAction,
    });
  };

  const selectedRow =
    HERO_DEMO_ROWS.find((r) => r.id === selectedRowId) ?? HERO_DEMO_ROWS[0];

  const handleCopyText = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2000);
    } catch {
      // Fallback ignored if clipboard permission unavailable
    }
  };

  const handleRowClick = (row: PreviewDemoRow) => {
    setSelectedRowId(row.id);
    if (row.kind === 'image') {
      setSidePreviewOpen((open) => (selectedRowId === row.id ? !open : true));
    } else {
      setSidePreviewOpen(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1015] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-[#F6F7F9]/90 backdrop-blur-md dark:border-slate-800/90 dark:bg-[#0D1015]/90">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
          {/* Zone 1: Brand Wordmark */}
          <a
            href="#beranda"
            className="font-display text-lg font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 dark:text-white"
          >
            TempelSleman
          </a>

          {/* Zone 2: Single-line Nav Links */}
          <nav
            aria-label="Navigasi halaman utama"
            className="hidden items-center gap-7 text-[14px] font-medium text-slate-600 md:flex dark:text-slate-400"
          >
            <a
              href="#fitur"
              className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Fitur
            </a>
            <a
              href="#pasang"
              className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Cara Pasang
            </a>
            <a
              href="#donasi"
              className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Donasi
            </a>
            <button
              type="button"
              onClick={onOpenDemo}
              className="transition-colors hover:text-slate-950 whitespace-nowrap shrink-0 dark:hover:text-white"
            >
              Demo Web
            </button>
          </nav>

          {/* Zone 3: Dark/Light Toggle right beside Unduh Mac CTA */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              title={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Terang' : 'Gelap'}</span>
            </button>
            <a
              href={KLIP_GITHUB_DMG_DIRECT_URL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleTrackDownload('header_dmg')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh Mac (.dmg)
            </a>
          </div>
        </div>
      </header>

      <main id="beranda">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-6 pt-14 pb-20 lg:pt-20 lg:pb-28">
          <div className="grid items-center gap-12 lg:grid-cols-12 lg:gap-10">
            {/* Left Editorial Narrative (7 cols) */}
            <div className="lg:col-span-7">
              <div className="flex items-center gap-3.5">
                {!iconError && (
                  <img
                    src={KLIP_APP_ICON_URL}
                    alt="Ikon Aplikasi TempelSleman macOS"
                    referrerPolicy="no-referrer"
                    onError={() => setIconError(true)}
                    className="h-12 w-12 shrink-0 rounded-[11px] object-contain shadow-sm"
                  />
                )}
                <p className="font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                  {downloadStats.latestTag ?? 'v1.1.0'} · macOS 14+ · Apple Silicon &amp; Intel · Mode Gelap &amp; Terang
                </p>
              </div>

              <h1
                className="font-display mt-6 font-bold tracking-tight text-slate-950 dark:text-white"
                style={{
                  fontSize: 'clamp(2.25rem, 4.1vw, 3.45rem)',
                  lineHeight: 1.08,
                  textWrap: 'balance',
                }}
              >
                Manajer clipboard Menu Bar macOS yang ringan dan instan.
              </h1>

              <p className="mt-5 max-w-xl text-[16px] leading-[1.65] text-slate-600 dark:text-slate-300">
                TempelSleman dibangun native dengan Swift dan AppKit tanpa beban Electron. Panggil riwayat teks, tautan, dan gambar lewat pintasan{' '}
                <kbd className="rounded border border-slate-300/90 bg-white px-1.5 py-0.5 font-mono text-[13px] text-slate-800 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200">
                  ⌥V
                </kbd>
                , pratinjau gambar di samping lewat klik agar aman saat scroll, dan pindahkan seluruh sematan dari Maccy dalam sekali klik.
              </p>

              {/* Primary + Secondary CTAs */}
              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <a
                  href={KLIP_GITHUB_DMG_DIRECT_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => handleTrackDownload('hero_dmg')}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
                >
                  <Download className="h-4 w-4" />
                  Unduh TempelSleman.dmg
                </a>
                <button
                  type="button"
                  onClick={onOpenDemo}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-3 text-sm font-medium text-slate-800 transition-colors hover:border-slate-400 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-[#131720] dark:text-slate-100 dark:hover:border-slate-600 dark:hover:bg-slate-800/80"
                >
                  Coba Demo Web
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={onOpenMacDmgModal}
                  className="px-2 py-2 text-sm font-medium text-slate-600 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-slate-950 whitespace-nowrap dark:text-slate-400 dark:decoration-slate-700 dark:hover:text-white"
                >
                  Bangun lokal (.sh)
                </button>
              </div>

              {/* Live Download Counter & Build Metadata Strip */}
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[13px] text-slate-500 dark:text-slate-400">
                <span className="inline-flex items-center gap-1.5 text-slate-800 dark:text-slate-200">
                  <Download className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
                  <span className="font-mono font-semibold tabular-nums">
                    {downloadStats.count.toLocaleString('id-ID')}
                  </span>
                  <span>kali diunduh</span>
                </span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span>macOS 14+ (Apple Silicon &amp; Intel)</span>
                <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
                  ·
                </span>
                <span className="font-mono tabular-nums">
                  {downloadStats.fileSizeLabel ?? downloadStats.latestTag ?? 'v1.1.0'}
                </span>
              </div>

              {/* Concrete Specs Strip — Zero Pills */}
              <dl className="mt-10 grid max-w-lg grid-cols-3 gap-6 border-t border-slate-200/90 pt-6 dark:border-slate-800">
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Arsitektur</dt>
                  <dd className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Swift Native
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Migrasi</dt>
                  <dd className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Impor Maccy
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500 dark:text-slate-400">Penyimpanan</dt>
                  <dd className="mt-1 font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    100% Lokal
                  </dd>
                </div>
              </dl>
            </div>

            {/* Right Interactive Product Proof (5 cols) */}
            <div className="lg:col-span-5">
              <div className="relative rounded-2xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-[#131720]">
                {/* Simulated macOS Menu Bar Popover */}
                <div className="rounded-xl border border-slate-200/90 bg-[#F9FAFB] dark:border-slate-800 dark:bg-[#0F131A]">
                  {/* Search field */}
                  <div className="flex items-center gap-2 border-b border-slate-200/80 px-3.5 py-2.5 dark:border-slate-800">
                    <Search className="h-3.5 w-3.5 text-slate-400" />
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      Cari riwayat clipboard...
                    </span>
                    <span className="ml-auto font-mono text-[10.5px] text-slate-400">⌥V</span>
                  </div>

                  {/* Filter Tabs */}
                  <div className="flex items-center gap-1.5 border-b border-slate-200/80 px-3 py-2 text-[11px] font-medium dark:border-slate-800">
                    <span className="rounded bg-blue-600/12 px-2 py-0.5 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                      Semua
                    </span>
                    <span className="px-2 py-0.5 text-slate-500 dark:text-slate-400">Teks</span>
                    <span className="px-2 py-0.5 text-slate-500 dark:text-slate-400">Tautan</span>
                    <span className="px-2 py-0.5 text-slate-500 dark:text-slate-400">Gambar</span>
                    <span className="px-2 py-0.5 text-slate-500 dark:text-slate-400">Sematan</span>
                  </div>

                  {/* Interactive Rows */}
                  <div className="space-y-1 p-2">
                    {HERO_DEMO_ROWS.map((row) => {
                      const active = row.id === selectedRow.id;
                      return (
                        <button
                          key={row.id}
                          type="button"
                          onClick={() => handleRowClick(row)}
                          className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            active
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-800 hover:bg-slate-200/60 dark:text-slate-200 dark:hover:bg-slate-800/70'
                          }`}
                        >
                          {row.kind === 'image' && row.imageSrc && !sampleImgError ? (
                            <img
                              src={row.imageSrc}
                              alt="Thumbnail clipboard"
                              referrerPolicy="no-referrer"
                              onError={() => setSampleImgError(true)}
                              className="h-7 w-10 shrink-0 rounded object-cover"
                            />
                          ) : row.kind === 'link' ? (
                            <Link2
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-white' : 'text-slate-400'
                              }`}
                            />
                          ) : row.kind === 'image' ? (
                            <ImageIcon
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-white' : 'text-slate-400'
                              }`}
                            />
                          ) : (
                            <FileText
                              className={`h-3.5 w-3.5 shrink-0 ${
                                active ? 'text-white' : 'text-slate-400'
                              }`}
                            />
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-xs font-medium">{row.title}</span>
                              {row.pinned && (
                                <Pin
                                  className={`h-2.5 w-2.5 shrink-0 fill-current ${
                                    active ? 'text-white' : 'text-blue-600 dark:text-blue-400'
                                  }`}
                                />
                              )}
                            </div>
                            <p
                              className={`text-[10.5px] ${
                                active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                              }`}
                            >
                              {row.meta}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-1.5">
                            {row.kind === 'image' && (
                              <Eye
                                className={`h-3.5 w-3.5 ${
                                  active ? 'text-blue-100' : 'text-slate-400'
                                }`}
                              />
                            )}
                            <span
                              className={`font-mono text-[10px] ${
                                active ? 'text-blue-100' : 'text-slate-400'
                              }`}
                            >
                              {row.shortcut}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Popover Footer */}
                  <div className="flex items-center justify-between border-t border-slate-200/80 px-3 py-2 text-[10.5px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    <span className="font-medium text-blue-600 dark:text-blue-400">
                      Impor Maccy
                    </span>
                    <span className="font-mono">↵ Salin · ⌘P Semat</span>
                  </div>
                </div>

                {/* Click-Triggered Image Side Preview Demonstration */}
                {sidePreviewOpen && selectedRow.kind === 'image' && (
                  <div className="mt-3 overflow-hidden rounded-xl border border-slate-200/90 bg-slate-900 dark:border-slate-700">
                    <div className="relative flex h-40 items-center justify-center overflow-hidden bg-slate-950/90 p-2">
                      {!sampleImgError && selectedRow.imageSrc ? (
                        <img
                          src={selectedRow.imageSrc}
                          alt="Pratinjau gambar samping TempelSleman"
                          referrerPolicy="no-referrer"
                          onError={() => setSampleImgError(true)}
                          className={`max-h-full rounded object-contain transition-transform duration-200 ${
                            previewZoom === '150%' ? 'scale-125' : 'scale-100'
                          }`}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">Pratinjau Gambar</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between border-t border-slate-800 bg-[#141820] px-3 py-2 text-[11px] text-slate-300">
                      <span className="font-mono tabular-nums text-slate-400">
                        {selectedRow.dims}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            setPreviewZoom((z) => (z === 'Pas' ? '150%' : 'Pas'))
                          }
                          className="font-mono text-slate-200 hover:text-white"
                        >
                          Zoom: {previewZoom}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSidePreviewOpen(false)}
                          aria-label="Tutup pratinjau contoh"
                          className="text-slate-400 hover:text-white"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                <p className="mt-3 text-center text-[11.5px] text-slate-500 dark:text-slate-400">
                  Klik baris gambar di atas untuk melihat pratinjau klik-saja (tidak terpicu saat scroll).
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities Section (#fitur) — Editorial 01–04 */}
        <section
          id="fitur"
          className="border-t border-slate-200/80 bg-white py-20 dark:border-slate-800/90 dark:bg-[#10141B]"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                Fitur Utama
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                Dirancang untuk ritme kerja keyboard di macOS.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                Setiap detail dibuat supaya riwayat salinan selalu siap diambil tanpa mengganggu fokus layar kerja Anda.
              </p>
            </div>

            <div className="mt-12 grid gap-x-10 gap-y-10 md:grid-cols-2">
              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  01.
                </span>
                <h3 className="font-display mt-2 text-lg font-semibold text-slate-950 dark:text-white">
                  Aplikasi Menu Bar Native Swift
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Dikompilasi langsung menggunakan Swift, AppKit, dan SwiftUI. Berjalan di Menu Bar tanpa ikon Dock, hemat memori, dan merespons seketika saat dipanggil dengan{' '}
                  <code className="font-mono text-xs">⌥V</code> atau{' '}
                  <code className="font-mono text-xs">⇧⌘C</code>.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  02.
                </span>
                <h3 className="font-display mt-2 text-lg font-semibold text-slate-950 dark:text-white">
                  Pratinjau Gambar Samping via Klik &amp; Zoom
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Menggulir daftar tangkapan layar tetap tenang karena pratinjau tidak terbuka sendiri saat kursor lewat. Klik baris gambar untuk membuka panel samping beresolusi besar dengan zoom Pas hingga 300% dan tombol simpan PNG.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  03.
                </span>
                <h3 className="font-display mt-2 text-lg font-semibold text-slate-950 dark:text-white">
                  Impor Sematan Langsung dari Maccy
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Punya banyak sematan penting di Maccy? Klik <strong>Impor Maccy</strong> untuk membaca <code className="font-mono text-xs">Storage.sqlite</code> secara otomatis. Item yang disematkan dipisahkan rapi di tab Sematan agar tab Teks selalu bersih untuk salinan terbaru.
                </p>
              </div>

              <div className="border-t border-slate-200 pt-6 dark:border-slate-800">
                <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                  04.
                </span>
                <h3 className="font-display mt-2 text-lg font-semibold text-slate-950 dark:text-white">
                  Pintasan Penuh &amp; Privasi 100% Lokal
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                  Salin cepat item teratas lewat <code className="font-mono text-xs">⌘1</code>–
                  <code className="font-mono text-xs">⌘9</code>, sematkan lewat{' '}
                  <code className="font-mono text-xs">⌘P</code>, dan hapus lewat{' '}
                  <code className="font-mono text-xs">⌘⌫</code>. Seluruh riwayat disimpan di folder lokal Mac Anda tanpa akun atau pelacakan cloud.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Download & Install Section (#pasang) */}
        <section id="pasang" className="border-t border-slate-200/80 py-20 dark:border-slate-800/90">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                Unduh &amp; Pasang
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                Pilih cara termudah untuk memasang TempelSleman di Mac Anda.
              </h2>
            </div>

            <div className="mt-10 grid items-stretch gap-6 lg:grid-cols-2">
              {/* Option A: Direct DMG from GitHub Releases */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-7 dark:border-slate-800 dark:bg-[#131720]">
                <div>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    Direkomendasikan · Universal Binary (M1–M4 &amp; Intel)
                  </p>
                  <h3 className="font-display mt-2 text-xl font-bold text-slate-950 dark:text-white">
                    Unduh Installer TempelSleman.dmg
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    File <code className="font-mono text-xs">TempelSleman.dmg</code> dikompilasi otomatis melalui GitHub Actions di mesin macOS resmi setiap kali versi baru dirilis. Cukup unduh, buka, lalu seret ke Applications.
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <a
                    href={KLIP_GITHUB_DMG_DIRECT_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => handleTrackDownload('section_dmg')}
                    className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" />
                    Unduh TempelSleman.dmg
                  </a>
                  <a
                    href={KLIP_GITHUB_RELEASES_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Semua Rilis GitHub
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <span className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                    <Download className="h-3 w-3 text-blue-600 dark:text-blue-400" />
                    {downloadStats.count.toLocaleString('id-ID')} unduhan
                  </span>
                </div>
              </div>

              {/* Option B: Build Locally from 1-Command Script */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-7 dark:border-slate-800 dark:bg-[#131720]">
                <div>
                  <p className="font-mono text-xs text-slate-500 dark:text-slate-400">
                    Alternatif · Kode Sumber Terbuka &amp; Transparan
                  </p>
                  <h3 className="font-display mt-2 text-xl font-bold text-slate-950 dark:text-white">
                    Bangun Sendiri di Terminal Mac
                  </h3>
                  <p className="mt-2.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Ingin memeriksa seluruh kode Swift sebelum menjalankan? Unduh skrip <code className="font-mono text-xs">build-tempelsleman-dmg.sh</code> untuk mengompilasi langsung <code className="font-mono text-xs">TempelSleman.dmg</code> di Mac Anda dalam 3 detik.
                  </p>
                </div>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onOpenMacDmgModal}
                    className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 whitespace-nowrap dark:border-slate-700 dark:bg-slate-100 dark:text-slate-950 dark:hover:bg-white"
                  >
                    <Terminal className="h-4 w-4" />
                    Buka Builder Lokal (.sh)
                  </button>
                </div>
              </div>
            </div>

            {/* Clean 3-Step Gatekeeper & Migration Strip */}
            <div className="mt-8 rounded-xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#131720]">
              <div className="grid gap-6 md:grid-cols-3">
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    Langkah 01
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                    Salin ke folder Applications
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Buka file <code className="font-mono">TempelSleman.dmg</code> lalu seret ikon TempelSleman ke folder Applications.
                  </p>
                </div>

                <div>
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    Langkah 02
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                    Jika muncul peringatan macOS
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Karena TempelSleman ditandatangani ad-hoc tanpa biaya sertifikat berbayar, jalankan perintah ini sekali di Terminal:
                  </p>
                  <div className="mt-2 flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-900">
                    <code className="truncate font-mono text-[11px] text-slate-800 dark:text-slate-200">
                      {GATEKEEPER_CMD}
                    </code>
                    <button
                      type="button"
                      onClick={() => void handleCopyText('gatekeeper', GATEKEEPER_CMD)}
                      className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                    >
                      {copiedKey === 'gatekeeper' ? (
                        <>
                          <Check className="h-3 w-3" />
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

                <div>
                  <span className="font-mono text-xs font-semibold text-blue-600 tabular-nums dark:text-blue-400">
                    Langkah 03
                  </span>
                  <p className="mt-1.5 text-sm font-semibold text-slate-900 dark:text-white">
                    Impor sematan dari Maccy
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    Tekan <code className="font-mono">⌥V</code> untuk membuka TempelSleman di Menu Bar, lalu klik <strong>Impor Maccy</strong> di pojok kiri bawah.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Buy Me a Coffee / Donation Section (#donasi) */}
        <section
          id="donasi"
          className="border-t border-slate-200/80 bg-white py-20 dark:border-slate-800/90 dark:bg-[#10141B]"
        >
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-2xl">
              <p className="font-mono text-xs font-medium text-blue-600 dark:text-blue-400">
                Buy Me a Coffee
              </p>
              <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl dark:text-white">
                Dukung pengembangan TempelSleman tetap gratis dan bebas iklan.
              </h2>
              <p className="mt-3 text-[15px] leading-relaxed text-slate-600 dark:text-slate-400">
                TempelSleman dibangun secara independen untuk komunitas pengguna macOS. Jika TempelSleman membantu mempercepat pekerjaan harian Anda, Anda bisa mentraktir segelas kopi melalui PayPal atau pindai QRIS di bawah ini.
              </p>
            </div>

            <div className="mt-10 grid items-stretch gap-6 lg:grid-cols-12">
              {/* PayPal Column (5 cols) */}
              <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-[#F9FAFB] p-7 lg:col-span-5 dark:border-slate-800 dark:bg-[#131720]">
                <div>
                  <div className="flex items-center gap-2.5 text-slate-900 dark:text-white">
                    <Coffee className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                    <h3 className="font-display text-lg font-bold">Donasi lewat PayPal</h3>
                  </div>

                  <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                    Cocok untuk dukungan internasional maupun pengguna PayPal. Nominal bebas sesuai keikhlasan Anda.
                  </p>

                  <div className="mt-6 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-700/90 dark:bg-[#0F131A]">
                    <p className="text-[11.5px] text-slate-500 dark:text-slate-400">
                      Username PayPal
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2">
                      <span className="font-mono text-base font-semibold text-slate-950 dark:text-white">
                        @{KLIP_PAYPAL_USERNAME}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText('paypal', KLIP_PAYPAL_USERNAME)}
                        className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        {copiedKey === 'paypal' ? (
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
                  </div>
                </div>

                <div className="mt-7 space-y-3">
                  <a
                    href={KLIP_PAYPAL_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
                  >
                    <Coffee className="h-4 w-4" />
                    Traktir Kopi via PayPal
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <p className="text-center font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {KLIP_PAYPAL_URL.replace('https://', '')}
                  </p>
                </div>
              </div>

              {/* QRIS Column (7 cols) */}
              <div className="rounded-xl border border-slate-200/90 bg-[#F9FAFB] p-7 lg:col-span-7 dark:border-slate-800 dark:bg-[#131720]">
                <div className="grid items-center gap-6 sm:grid-cols-12">
                  {/* Crisp QRIS Image (always on pure white for reliable scanning) */}
                  <div className="sm:col-span-6">
                    <button
                      type="button"
                      onClick={() => setQrisZoomOpen(true)}
                      aria-label="Perbesar kode QRIS untuk dipindai"
                      className="group relative block w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-2 text-left transition-colors hover:border-blue-400 dark:border-slate-700"
                    >
                      {!qrisError ? (
                        <img
                          src={KLIP_QRIS_URL}
                          alt="Kode QRIS Donasi TempelSleman — DG STORE KANDANG IT, PULS"
                          referrerPolicy="no-referrer"
                          onError={() => setQrisError(true)}
                          className="mx-auto w-full max-w-[270px] rounded-lg object-contain"
                        />
                      ) : (
                        <div className="flex h-60 items-center justify-center text-xs text-slate-500">
                          QRIS tidak dapat dimuat
                        </div>
                      )}
                      <span className="mt-2 flex items-center justify-center gap-1.5 text-[11.5px] font-medium text-slate-600 group-hover:text-blue-600">
                        <ZoomIn className="h-3.5 w-3.5" />
                        Klik untuk perbesar QRIS
                      </span>
                    </button>
                  </div>

                  {/* QRIS Details */}
                  <div className="space-y-4 sm:col-span-6">
                    <div>
                      <h3 className="font-display text-lg font-bold text-slate-950 dark:text-white">
                        Pindai QRIS Indonesia
                      </h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
                        Buka aplikasi e-wallet atau mobile banking favorit Anda, pindai kode di samping, dan masukkan nominal bebas.
                      </p>
                    </div>

                    <dl className="space-y-2 border-t border-slate-200/80 pt-4 text-xs dark:border-slate-800">
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Nama Merchant</dt>
                        <dd className="mt-0.5 font-semibold text-slate-900 dark:text-slate-100">
                          DG STORE KANDANG IT, PULS
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">NMID</dt>
                        <dd className="mt-0.5 font-mono text-slate-800 tabular-nums dark:text-slate-200">
                          ID1026648564601
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">Didukung oleh</dt>
                        <dd className="mt-0.5 leading-relaxed text-slate-700 dark:text-slate-300">
                          GoPay · BCA · Mandiri · BNI · BRI · OVO · DANA · ShopeePay &amp; semua aplikasi QRIS
                        </dd>
                      </div>
                    </dl>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200/80 bg-[#F6F7F9] py-10 dark:border-slate-800 dark:bg-[#0D1015]">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-6 sm:flex-row sm:items-center">
          <div>
            <p className="font-display text-base font-bold text-slate-950 dark:text-white">
              TempelSleman
            </p>
            <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              © 2026 TempelSleman · Dibuat oleh{' '}
              <a
                href={KLIP_AUTHOR_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-slate-700 underline decoration-slate-300 underline-offset-4 transition-colors hover:text-blue-600 hover:decoration-blue-500 dark:text-slate-200 dark:decoration-slate-600 dark:hover:text-blue-400"
              >
                dgprasetya.com
              </a>{' '}
              di dekat Salam, Tempel, Sleman, Yogyakarta.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600 dark:text-slate-400">
            <a href="#fitur" className="hover:text-slate-950 dark:hover:text-white">
              Fitur
            </a>
            <a href="#pasang" className="hover:text-slate-950 dark:hover:text-white">
              Cara Pasang
            </a>
            <a href="#donasi" className="hover:text-slate-950 dark:hover:text-white">
              Donasi
            </a>
            <button
              type="button"
              onClick={onOpenDemo}
              className="hover:text-slate-950 dark:hover:text-white"
            >
              Demo Web
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-[#131720] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {isDark ? 'Mode Terang' : 'Mode Gelap'}
            </button>
          </div>
        </div>
      </footer>

      {/* Full-Size QRIS Lightbox Modal for Easy Scanning */}
      {qrisZoomOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Kode QRIS ukuran penuh"
          onClick={() => setQrisZoomOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl"
          >
            <div className="mb-3 flex items-center justify-between px-1">
              <div>
                <p className="font-display text-sm font-bold text-slate-950">
                  QRIS Donasi TempelSleman
                </p>
                <p className="text-xs text-slate-500">DG STORE KANDANG IT, PULS</p>
              </div>
              <button
                type="button"
                onClick={() => setQrisZoomOpen(false)}
                aria-label="Tutup QRIS"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={KLIP_QRIS_URL}
              alt="Kode QRIS ukuran penuh — DG STORE KANDANG IT, PULS"
              referrerPolicy="no-referrer"
              className="mx-auto max-h-[75vh] w-full rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
