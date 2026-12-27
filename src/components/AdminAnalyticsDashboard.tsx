import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  Download,
  Globe,
  Laptop,
  LogOut,
  Moon,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  isPermissionDeniedError,
  OperationType,
  testConnection,
} from '../lib/firebase';
import { type DeviceType, type DownloadEventRecord } from '../lib/analyticsTypes';

interface AdminAnalyticsDashboardProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onBackHome: () => void;
}

type RangeDays = 7 | 14 | 30;

interface BreakdownItem {
  label: string;
  sublabel?: string;
  count: number;
  percent: number;
}

interface ConfirmDeleteState {
  mode: 'single' | 'all';
  event?: DownloadEventRecord;
}

function escapeCsvCell(raw: unknown): string {
  const str = String(raw ?? '').replace(/\r?\n/g, ' ');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  const trimmedLeading = str.replace(/^\s+/, '');
  const safe = /^[=+\-@\t\r]/.test(trimmedLeading) ? `'${str}` : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatDateTimeId(ms: number): string {
  if (!ms) return '-';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString();
  }
}

function formatDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDayLabel(date: Date): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
    }).format(date);
  } catch {
    return formatDayKey(date);
  }
}

function buildBreakdown(
  items: DownloadEventRecord[],
  extract: (e: DownloadEventRecord) => { label: string; sublabel?: string }
): BreakdownItem[] {
  const total = items.length;
  if (total === 0) return [];
  const counts = new Map<string, { label: string; sublabel?: string; count: number }>();
  for (const item of items) {
    const { label, sublabel } = extract(item);
    const key = label || 'Tidak diketahui';
    const prev = counts.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(key, { label: key, sublabel, count: 1 });
    }
  }
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 7)
    .map((entry) => ({
      ...entry,
      percent: Math.round((entry.count / total) * 1000) / 10,
    }));
}

function BreakdownCard({
  title,
  items,
}: {
  title: string;
  items: BreakdownItem[];
}) {
  return (
    <div className="rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
      <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
        {title}
      </h2>
      {items.length === 0 ? (
        <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
          Belum ada data tercatat.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((item) => (
            <li key={item.label} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="truncate font-medium text-slate-800 dark:text-slate-200">
                  {item.label}
                  {item.sublabel ? (
                    <span className="ml-1.5 font-mono text-[11px] text-slate-400 dark:text-slate-500">
                      {item.sublabel}
                    </span>
                  ) : null}
                </span>
                <span className="shrink-0 font-mono text-[11.5px] text-slate-600 tabular-nums dark:text-slate-400">
                  {item.count.toLocaleString('id-ID')} · {item.percent.toLocaleString('id-ID')}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                  style={{ width: `${Math.max(3, Math.min(100, item.percent))}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function AdminAnalyticsDashboard({
  isDark,
  onToggleTheme,
  onBackHome,
}: AdminAnalyticsDashboardProps) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [accessDenied, setAccessDenied] = useState(false);

  const [events, setEvents] = useState<DownloadEventRecord[]>([]);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  const [rangeDays, setRangeDays] = useState<RangeDays>(14);
  const [searchTerm, setSearchTerm] = useState('');
  const [osFilter, setOsFilter] = useState('all');
  const [deviceFilter, setDeviceFilter] = useState('all');
  const [versionFilter, setVersionFilter] = useState('all');

  const [confirmDelete, setConfirmDelete] = useState<ConfirmDeleteState | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Enforce strict noindex, nofollow meta tag while viewing /ngadimin
  useEffect(() => {
    const prevTitle = document.title;
    document.title = 'Analitik Unduhan — TempelSleman';

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !robotsMeta;
    const prevContent = robotsMeta?.content ?? '';
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = 'noindex, nofollow, noarchive';

    return () => {
      document.title = prevTitle;
      if (created && robotsMeta?.parentNode) {
        robotsMeta.parentNode.removeChild(robotsMeta);
      } else if (robotsMeta) {
        robotsMeta.content = prevContent;
      }
    };
  }, []);

  useEffect(() => {
    void testConnection();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);
      if (!nextUser) {
        setAccessDenied(false);
        setEvents([]);
      }
    });
    return unsub;
  }, []);

  const loadEvents = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingEvents(true);
    setFetchError(null);
    setAccessDenied(false);

    try {
      const q = query(
        collection(db, 'download_events'),
        orderBy('createdAt', 'desc'),
        limit(500)
      );
      const snap = await getDocs(q);
      const rows: DownloadEventRecord[] = snap.docs.map((docSnap) => {
        const d = docSnap.data();
        const ts = d.createdAt;
        const createdAtMs =
          ts instanceof Timestamp
            ? ts.toMillis()
            : typeof ts?.toMillis === 'function'
              ? ts.toMillis()
              : 0;
        return {
          id: docSnap.id,
          fileName: String(d.fileName || 'TempelSleman.dmg'),
          appVersion: String(d.appVersion || '-'),
          sourceAction: String(d.sourceAction || '-'),
          ip: String(d.ip || 'Tidak diketahui'),
          country: String(d.country || 'Tidak diketahui'),
          countryCode: String(d.countryCode || 'XX'),
          region: String(d.region || '-'),
          city: String(d.city || '-'),
          isp: String(d.isp || '-'),
          browserName: String(d.browserName || 'Lainnya'),
          browserVersion: String(d.browserVersion || '-'),
          osName: String(d.osName || 'Lainnya'),
          osVersion: String(d.osVersion || '-'),
          deviceType: (['Desktop', 'Mobile', 'Tablet', 'Bot'].includes(String(d.deviceType))
            ? String(d.deviceType)
            : 'Desktop') as DeviceType,
          referrer: String(d.referrer || 'Langsung'),
          language: String(d.language || '-'),
          timezone: String(d.timezone || '-'),
          screenResolution: String(d.screenResolution || '-'),
          createdAtMs,
        };
      });
      setEvents(rows);
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        setAccessDenied(true);
        setEvents([]);
      } else {
        try {
          handleFirestoreError(err, OperationType.LIST, 'download_events');
        } catch {
          setFetchError(
            'Gagal mengambil data dari Cloud Firestore. Periksa koneksi lalu coba muat ulang.'
          );
        }
      }
    } finally {
      setLoadingEvents(false);
    }
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    void loadEvents();
  }, [authReady, user, loadEvents]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    setAccessDenied(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Login Google dibatalkan. Silakan coba lagi.');
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Popup login diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      } else {
        setAuthError('Gagal masuk dengan Google. Silakan coba lagi.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSwitchGoogleAccount = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signOut(auth);
      setAccessDenied(false);
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError('Gagal mengganti akun Google. Silakan coba lagi.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setAccessDenied(false);
      setEvents([]);
    } finally {
      setAuthBusy(false);
    }
  };

  const showNotice = (msg: string) => {
    setActionNotice(msg);
    window.setTimeout(() => {
      setActionNotice((cur) => (cur === msg ? null : cur));
    }, 3200);
  };

  const handleConfirmDeleteAction = async () => {
    if (!confirmDelete) return;
    setDeleting(true);
    try {
      if (confirmDelete.mode === 'single' && confirmDelete.event) {
        const targetId = confirmDelete.event.id;
        try {
          await deleteDoc(doc(db, 'download_events', targetId));
        } catch (err) {
          handleFirestoreError(err, OperationType.DELETE, `download_events/${targetId}`);
        }
        setEvents((prev) => prev.filter((item) => item.id !== targetId));
        showNotice('1 log unduhan dihapus permanen dari Cloud Firestore.');
      } else if (confirmDelete.mode === 'all') {
        const snapshot = await getDocs(collection(db, 'download_events'));
        const docs = snapshot.docs;
        const CHUNK_SIZE = 400;
        for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
          const batch = writeBatch(db);
          for (const d of docs.slice(i, i + CHUNK_SIZE)) {
            batch.delete(d.ref);
          }
          try {
            await batch.commit();
          } catch (err) {
            handleFirestoreError(err, OperationType.DELETE, 'download_events');
          }
        }
        setEvents([]);
        showNotice(`${docs.length.toLocaleString('id-ID')} log dihapus permanen dari Cloud Firestore.`);
      }
    } catch (err) {
      if (isPermissionDeniedError(err)) {
        setAccessDenied(true);
      } else {
        setFetchError('Gagal menghapus data di Cloud Firestore. Silakan coba lagi.');
      }
    } finally {
      setDeleting(false);
      setConfirmDelete(null);
    }
  };

  const osOptions = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => set.add(e.osName));
    return Array.from(set).sort();
  }, [events]);

  const versionOptions = useMemo(() => {
    const set = new Set<string>();
    events.forEach((e) => set.add(e.appVersion));
    return Array.from(set).sort().reverse();
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return events.filter((e) => {
      if (osFilter !== 'all' && e.osName !== osFilter) return false;
      if (deviceFilter !== 'all' && e.deviceType !== deviceFilter) return false;
      if (versionFilter !== 'all' && e.appVersion !== versionFilter) return false;
      if (!q) return true;
      const haystack = [
        e.ip,
        e.country,
        e.countryCode,
        e.region,
        e.city,
        e.isp,
        e.browserName,
        e.browserVersion,
        e.osName,
        e.osVersion,
        e.deviceType,
        e.fileName,
        e.appVersion,
        e.referrer,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [events, searchTerm, osFilter, deviceFilter, versionFilter]);

  const kpis = useMemo(() => {
    const total = events.length;
    const uniqueIps = new Set(events.map((e) => e.ip)).size;

    const countryCounts = new Map<string, number>();
    const osCounts = new Map<string, number>();
    const nowMs = Date.now();
    let last24h = 0;

    for (const e of events) {
      countryCounts.set(e.country, (countryCounts.get(e.country) ?? 0) + 1);
      osCounts.set(e.osName, (osCounts.get(e.osName) ?? 0) + 1);
      if (e.createdAtMs && nowMs - e.createdAtMs <= 86_400_000) {
        last24h += 1;
      }
    }

    const topCountryEntry = Array.from(countryCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    const topOsEntry = Array.from(osCounts.entries()).sort((a, b) => b[1] - a[1])[0];

    return {
      total,
      last24h,
      uniqueIps,
      topCountry: topCountryEntry ? topCountryEntry[0] : '-',
      topCountryPercent:
        topCountryEntry && total > 0
          ? Math.round((topCountryEntry[1] / total) * 1000) / 10
          : 0,
      topOs: topOsEntry ? topOsEntry[0] : '-',
      topOsPercent:
        topOsEntry && total > 0
          ? Math.round((topOsEntry[1] / total) * 1000) / 10
          : 0,
    };
  }, [events]);

  const trendData = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const buckets = new Map<
      string,
      { key: string; label: string; downloads: number; ips: Set<string> }
    >();
    for (let offset = rangeDays - 1; offset >= 0; offset -= 1) {
      const d = new Date(today);
      d.setDate(today.getDate() - offset);
      const key = formatDayKey(d);
      buckets.set(key, {
        key,
        label: formatShortDayLabel(d),
        downloads: 0,
        ips: new Set<string>(),
      });
    }

    for (const e of events) {
      if (!e.createdAtMs) continue;
      const key = formatDayKey(new Date(e.createdAtMs));
      const bucket = buckets.get(key);
      if (bucket) {
        bucket.downloads += 1;
        bucket.ips.add(e.ip);
      }
    }

    return Array.from(buckets.values()).map((b) => ({
      date: b.label,
      unduhan: b.downloads,
      ipUnik: b.ips.size,
    }));
  }, [events, rangeDays]);

  const countryBreakdown = useMemo(
    () =>
      buildBreakdown(events, (e) => ({
        label: e.country,
        sublabel: e.countryCode !== 'XX' ? e.countryCode : undefined,
      })),
    [events]
  );

  const osBreakdown = useMemo(
    () => buildBreakdown(events, (e) => ({ label: e.osName })),
    [events]
  );

  const browserBreakdown = useMemo(
    () => buildBreakdown(events, (e) => ({ label: e.browserName })),
    [events]
  );

  const referrerBreakdown = useMemo(
    () => buildBreakdown(events, (e) => ({ label: e.referrer })),
    [events]
  );

  const versionBreakdown = useMemo(
    () => buildBreakdown(events, (e) => ({ label: e.appVersion })),
    [events]
  );

  const handleExportCsv = () => {
    const headers = [
      'Waktu',
      'File',
      'Versi',
      'Aksi',
      'IP',
      'Negara',
      'Kode Negara',
      'Provinsi/Region',
      'Kota',
      'ISP',
      'OS',
      'Versi OS',
      'Perangkat',
      'Browser',
      'Versi Browser',
      'Referrer',
      'Bahasa',
      'Timezone',
      'Layar',
    ];

    const rows = filteredEvents.map((e) =>
      [
        e.createdAtMs ? new Date(e.createdAtMs).toISOString() : '',
        e.fileName,
        e.appVersion,
        e.sourceAction,
        e.ip,
        e.country,
        e.countryCode,
        e.region,
        e.city,
        e.isp,
        e.osName,
        e.osVersion,
        e.deviceType,
        e.browserName,
        e.browserVersion,
        e.referrer,
        e.language,
        e.timezone,
        e.screenResolution,
      ]
        .map(escapeCsvCell)
        .join(',')
    );

    const csvContent = `\uFEFF${[headers.map(escapeCsvCell).join(','), ...rows].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tempelsleman-analitik-${formatDayKey(new Date())}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice(`Ekspor ${filteredEvents.length.toLocaleString('id-ID')} baris CSV berhasil.`);
  };

  // Auth loading splash
  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1015] dark:text-slate-100">
        <div className="flex items-center gap-2.5 text-sm text-slate-500 dark:text-slate-400">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600 dark:text-blue-400" />
          Memeriksa sesi autentikasi...
        </div>
      </div>
    );
  }

  // Gate: Not logged in OR signed in with non-admin Google account
  if (!user || accessDenied) {
    return (
      <div className="flex min-h-screen flex-col bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1015] dark:text-slate-100">
        <header className="border-b border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-[#131720]">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-6">
            <span className="font-display text-base font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 dark:text-white">
              TempelSleman
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{isDark ? 'Terang' : 'Gelap'}</span>
              </button>
              <button
                type="button"
                onClick={onBackHome}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Beranda
              </button>
            </div>
          </div>
        </header>

        <main className="flex flex-1 items-center justify-center px-6 py-16">
          <div className="w-full max-w-md rounded-xl border border-slate-200/90 bg-white p-8 dark:border-slate-800 dark:bg-[#131720]">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-blue-600 dark:border-slate-700 dark:bg-slate-900 dark:text-blue-400">
              {accessDenied ? (
                <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>

            <h1 className="font-display mt-5 text-xl font-bold tracking-tight text-slate-950 dark:text-white">
              {accessDenied ? 'Akses Administrator Ditolak' : 'Dashboard Analitik Privat'}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              {accessDenied
                ? 'Akun Google yang sedang masuk tidak memiliki izin untuk membaca atau mengelola log analitik ini. Izin diverifikasi langsung oleh Cloud Firestore Security Rules.'
                : 'Masuk dengan akun Google pemilik aplikasi untuk melihat statistik unduhan, lokasi GeoIP, perangkat pengunjung, dan ekspor log dari Cloud Firestore.'}
            </p>

            {accessDenied && user?.email && (
              <div className="mt-4 rounded-lg border border-red-200/90 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
                Sedang masuk sebagai <span className="font-mono font-medium">{user.email}</span>
              </div>
            )}

            {authError && (
              <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                {authError}
              </div>
            )}

            <div className="mt-6 space-y-2.5">
              {accessDenied ? (
                <>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleSwitchGoogleAccount()}
                    className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                  >
                    <ShieldCheck className="h-4 w-4" />
                    {authBusy ? 'Membuka Google...' : 'Ganti Akun Google Admin'}
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void handleSignOut()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <LogOut className="h-4 w-4" />
                    Keluar
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={authBusy}
                  onClick={() => void handleGoogleSignIn()}
                  className="flex w-full items-center justify-center gap-2.5 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.69 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.7 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.55s4.01 9.35 8.97 9.35c5.18 0 8.61-3.64 8.61-8.77 0-.59-.06-1.36-.43-2.03z"
                    />
                  </svg>
                  {authBusy ? 'Menghubungkan ke Google...' : 'Masuk dengan Google'}
                </button>
              )}
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1015] dark:text-slate-100">
      {/* Clean 3-Zone Dashboard Top Bar */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-[#F6F7F9]/95 backdrop-blur-md dark:border-slate-800/80 dark:bg-[#0D1015]/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-8 px-6">
          <div className="flex items-center gap-2.5 text-sm whitespace-nowrap shrink-0">
            <button
              type="button"
              onClick={onBackHome}
              className="font-display text-base font-bold tracking-tight text-slate-950 transition-colors hover:text-blue-600 dark:text-white dark:hover:text-blue-400"
            >
              TempelSleman
            </button>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
              /
            </span>
            <span className="font-medium text-slate-600 dark:text-slate-300">
              Analitik Unduhan
            </span>
          </div>

          <div className="hidden items-center gap-2 text-xs text-slate-500 md:flex dark:text-slate-400">
            <span className="truncate max-w-[220px] font-mono">{user.email}</span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">{isDark ? 'Terang' : 'Gelap'}</span>
            </button>
            <button
              type="button"
              onClick={() => void loadEvents()}
              disabled={loadingEvents}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingEvents ? 'animate-spin' : ''}`} />
              <span>Muat Ulang</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {/* Action Notice / Fetch Error Banner */}
        {actionNotice && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-blue-200/90 bg-blue-50/70 px-4 py-3 text-xs font-medium text-blue-900 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-200">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Tutup notifikasi"
              className="text-blue-600 hover:text-blue-900 dark:text-blue-400"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {fetchError && (
          <div className="flex items-center justify-between gap-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            <span>{fetchError}</span>
            <button
              type="button"
              onClick={() => void loadEvents()}
              className="underline underline-offset-2"
            >
              Coba Lagi
            </button>
          </div>
        )}

        {/* 4 KPI Summary Cards */}
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Total Unduhan</span>
              <Download className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-white">
              {loadingEvents && events.length === 0 ? '—' : kpis.total.toLocaleString('id-ID')}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {kpis.last24h.toLocaleString('id-ID')} dalam 24 jam terakhir
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Pengunjung / IP Unik</span>
              <Users className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="mt-3 font-mono text-3xl font-bold tracking-tight text-slate-950 tabular-nums dark:text-white">
              {loadingEvents && events.length === 0 ? '—' : kpis.uniqueIps.toLocaleString('id-ID')}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {kpis.uniqueIps > 0
                ? `${(kpis.total / kpis.uniqueIps).toLocaleString('id-ID', {
                    maximumFractionDigits: 1,
                  })} unduhan rata-rata / IP`
                : 'Menunggu unduhan pertama'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>Negara Teratas</span>
              <Globe className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="mt-3 truncate font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              {loadingEvents && events.length === 0 ? '—' : kpis.topCountry}
            </p>
            <p className="mt-1.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
              {kpis.total > 0
                ? `${kpis.topCountryPercent.toLocaleString('id-ID')}% dari total unduhan`
                : 'Belum ada data GeoIP'}
            </p>
          </div>

          <div className="rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>OS Utama</span>
              <Laptop className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
            <p className="mt-3 truncate font-display text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              {loadingEvents && events.length === 0
                ? '—'
                : kpis.total > 0
                  ? `${kpis.topOs} · ${kpis.topOsPercent.toLocaleString('id-ID')}%`
                  : '-'}
            </p>
            <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
              Berdasarkan User-Agent pengunjung
            </p>
          </div>
        </section>

        {/* Daily Trend Area Chart (7 / 14 / 30 days) */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-6 dark:border-slate-800 dark:bg-[#131720]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                Tren Unduhan Harian
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Jumlah klik unduh installer &amp; skrip yang tercatat permanen di Cloud Firestore.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {([7, 14, 30] as RangeDays[]).map((days) => (
                <button
                  key={days}
                  type="button"
                  onClick={() => setRangeDays(days)}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    rangeDays === days
                      ? 'bg-white text-slate-950 shadow-sm dark:bg-slate-800 dark:text-white'
                      : 'text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white'
                  }`}
                >
                  {days} Hari
                </button>
              ))}
            </div>
          </div>

          <div className="mt-6 h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="dlTrendFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#2563EB" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#2563EB" stopOpacity={0.01} />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke={isDark ? '#1E293B' : '#E2E8F0'}
                />
                <XAxis
                  dataKey="date"
                  tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={20}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: isDark ? '#94A3B8' : '#64748B' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: isDark ? '#0F172A' : '#FFFFFF',
                    borderColor: isDark ? '#1E293B' : '#E2E8F0',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: isDark ? '#F8FAFC' : '#0F172A',
                  }}
                  formatter={(value: unknown, name: unknown) => [
                    Number(value ?? 0).toLocaleString('id-ID'),
                    name === 'unduhan' ? 'Unduhan' : 'IP Unik',
                  ]}
                />
                <Area
                  type="monotone"
                  dataKey="unduhan"
                  stroke="#2563EB"
                  strokeWidth={2}
                  fill="url(#dlTrendFill)"
                  activeDot={{ r: 4, fill: '#2563EB' }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        {/* 5 Breakdown Panels: Negara, OS, Browser, Referrer, Versi */}
        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <BreakdownCard title="Negara" items={countryBreakdown} />
          <BreakdownCard title="Sistem Operasi (OS)" items={osBreakdown} />
          <BreakdownCard title="Browser" items={browserBreakdown} />
          <BreakdownCard title="Sumber Kunjungan (Referrer)" items={referrerBreakdown} />
          <BreakdownCard title="Versi Aplikasi" items={versionBreakdown} />
          <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 dark:border-slate-800 dark:bg-[#131720]">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-950 dark:text-white">
                Tipe Perangkat
              </h2>
              <div className="mt-4 space-y-3">
                {buildBreakdown(events, (e) => ({ label: e.deviceType })).length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Belum ada data tercatat.
                  </p>
                ) : (
                  buildBreakdown(events, (e) => ({ label: e.deviceType })).map((item) => (
                    <div key={item.label} className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-3 text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {item.label}
                        </span>
                        <span className="font-mono text-[11.5px] text-slate-600 tabular-nums dark:text-slate-400">
                          {item.count.toLocaleString('id-ID')} · {item.percent.toLocaleString('id-ID')}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                        <div
                          className="h-full rounded-full bg-blue-600 dark:bg-blue-500"
                          style={{ width: `${Math.max(3, Math.min(100, item.percent))}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
            <p className="mt-5 text-[11.5px] text-slate-400 dark:text-slate-500">
              Menampilkan hingga 500 event terbaru dari Cloud Firestore.
            </p>
          </div>
        </section>

        {/* Recent Logs Table with Search, Filters, CSV Export & Delete Controls */}
        <section className="overflow-hidden rounded-xl border border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#131720]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200/80 p-5 dark:border-slate-800">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-950 dark:text-white">
                Log Unduhan Terbaru
              </h2>
              <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums dark:text-slate-400">
                Menampilkan {filteredEvents.length.toLocaleString('id-ID')} dari{' '}
                {events.length.toLocaleString('id-ID')} catatan
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={filteredEvents.length === 0}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor CSV
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete({ mode: 'all' })}
                disabled={events.length === 0 || deleting}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3.5 text-xs font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-50 whitespace-nowrap dark:border-red-900/60 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/40"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Semua Log
              </button>
            </div>
          </div>

          {/* Search & Category Filters */}
          <div className="flex flex-wrap items-center gap-3 border-b border-slate-200/80 bg-slate-50/60 px-5 py-3.5 dark:border-slate-800 dark:bg-[#0F131B]">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari IP, negara, kota, ISP, browser, OS..."
                className="h-9 w-full rounded-lg border border-slate-200 bg-white pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131720] dark:text-slate-100 dark:placeholder:text-slate-500"
              />
            </div>

            <select
              aria-label="Filter Sistem Operasi"
              value={osFilter}
              onChange={(e) => setOsFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131720] dark:text-slate-200"
            >
              <option value="all">Semua OS</option>
              {osOptions.map((os) => (
                <option key={os} value={os}>
                  {os}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter Tipe Perangkat"
              value={deviceFilter}
              onChange={(e) => setDeviceFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131720] dark:text-slate-200"
            >
              <option value="all">Semua Perangkat</option>
              <option value="Desktop">Desktop</option>
              <option value="Mobile">Mobile</option>
              <option value="Tablet">Tablet</option>
              <option value="Bot">Bot</option>
            </select>

            <select
              aria-label="Filter Versi Aplikasi"
              value={versionFilter}
              onChange={(e) => setVersionFilter(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs text-slate-700 focus:border-blue-500 focus:outline-none dark:border-slate-700 dark:bg-[#131720] dark:text-slate-200"
            >
              <option value="all">Semua Versi</option>
              {versionOptions.map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>

            {(searchTerm || osFilter !== 'all' || deviceFilter !== 'all' || versionFilter !== 'all') && (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setOsFilter('all');
                  setDeviceFilter('all');
                  setVersionFilter('all');
                }}
                className="h-9 rounded-lg px-2.5 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950/40"
              >
                Reset
              </button>
            )}
          </div>

          {/* Data Table */}
          <div className="overflow-x-auto">
            {loadingEvents && events.length === 0 ? (
              <div className="space-y-2.5 p-5">
                {Array.from({ length: 5 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="h-11 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800/70"
                  />
                ))}
              </div>
            ) : filteredEvents.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {events.length === 0
                    ? 'Belum ada aktivitas unduhan tercatat'
                    : 'Tidak ada log yang cocok dengan filter'}
                </p>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {events.length === 0
                    ? 'Setiap klik tombol Unduh TempelSleman.dmg atau skrip build di halaman publik akan otomatis dicatat di sini.'
                    : 'Ubah kata kunci pencarian atau pilih filter kategori lain.'}
                </p>
              </div>
            ) : (
              <table className="w-full min-w-[920px] border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200/80 bg-slate-50/40 text-[11px] font-semibold text-slate-500 dark:border-slate-800 dark:bg-[#10141C] dark:text-slate-400">
                    <th className="px-5 py-3">Waktu</th>
                    <th className="px-4 py-3">IP &amp; Lokasi (Kota / Negara / ISP)</th>
                    <th className="px-4 py-3">OS &amp; Perangkat</th>
                    <th className="px-4 py-3">Browser</th>
                    <th className="px-4 py-3">File &amp; Versi</th>
                    <th className="px-4 py-3">Referrer</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {filteredEvents.map((ev) => {
                    const locParts = [ev.city, ev.region, ev.country].filter(
                      (p) => p && p !== '-' && p !== 'Tidak diketahui'
                    );
                    const locationLabel =
                      locParts.length > 0 ? locParts.join(', ') : ev.country;

                    return (
                      <tr
                        key={ev.id}
                        className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/35"
                      >
                        <td className="px-5 py-3.5 align-top font-mono text-[11.5px] text-slate-600 tabular-nums whitespace-nowrap dark:text-slate-300">
                          <div>{formatDateTimeId(ev.createdAtMs)}</div>
                          <div className="mt-0.5 text-[10.5px] text-slate-400 dark:text-slate-500">
                            {ev.timezone} · {ev.language}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top">
                          <div className="font-mono text-[12px] font-medium text-slate-900 tabular-nums dark:text-slate-100">
                            {ev.ip}
                            {ev.countryCode !== 'XX' && (
                              <span className="ml-1.5 text-[10.5px] text-slate-400 dark:text-slate-500">
                                {ev.countryCode}
                              </span>
                            )}
                          </div>
                          <div className="mt-0.5 text-[11.5px] text-slate-600 dark:text-slate-300">
                            {locationLabel}
                          </div>
                          {ev.isp !== '-' && (
                            <div className="mt-0.5 max-w-[240px] truncate text-[11px] text-slate-400 dark:text-slate-500">
                              {ev.isp}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {ev.osName}
                            {ev.osVersion !== '-' ? ` ${ev.osVersion}` : ''}
                          </div>
                          <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                            {ev.deviceType} · {ev.screenResolution}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-medium text-slate-900 dark:text-slate-100">
                            {ev.browserName}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {ev.browserVersion !== '-' ? `v${ev.browserVersion}` : '-'}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top whitespace-nowrap">
                          <div className="font-mono text-[11.5px] font-medium text-slate-900 dark:text-slate-100">
                            {ev.fileName}
                          </div>
                          <div className="mt-0.5 font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
                            {ev.appVersion} · {ev.sourceAction}
                          </div>
                        </td>
                        <td className="px-4 py-3.5 align-top font-mono text-[11.5px] text-slate-600 dark:text-slate-300">
                          <span className="block max-w-[160px] truncate" title={ev.referrer}>
                            {ev.referrer}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 align-top text-right">
                          <button
                            type="button"
                            onClick={() => setConfirmDelete({ mode: 'single', event: ev })}
                            disabled={deleting}
                            aria-label="Hapus log ini"
                            title="Hapus baris log ini"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </section>
      </main>

      {/* Inline Confirmation Modal (No window.confirm) */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-delete-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-[2px]"
          onClick={() => {
            if (!deleting) setConfirmDelete(null);
          }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl dark:border-slate-800 dark:bg-[#131720]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3.5">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3
                  id="confirm-delete-title"
                  className="font-display text-base font-bold text-slate-950 dark:text-white"
                >
                  {confirmDelete.mode === 'all'
                    ? 'Hapus Semua Log Analitik?'
                    : 'Hapus Baris Log Ini?'}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {confirmDelete.mode === 'all'
                    ? `Seluruh ${events.length.toLocaleString('id-ID')} catatan unduhan di Cloud Firestore akan dihapus permanen dan tidak bisa dikembalikan.`
                    : `Catatan unduhan dari IP ${confirmDelete.event?.ip ?? '-'} (${confirmDelete.event?.fileName ?? ''}) akan dihapus permanen dari Cloud Firestore.`}
                </p>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDeleteAction()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {deleting
                  ? 'Menghapus...'
                  : confirmDelete.mode === 'all'
                    ? 'Ya, Hapus Semua'
                    : 'Ya, Hapus Log'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
