import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownUp,
  Check,
  ClipboardPaste,
  Code2,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Layers,
  Link2,
  Minimize2,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Sun,
  Trash2,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { AdminAnalyticsDashboard } from './components/AdminAnalyticsDashboard';
import { AnalyticsErrorBoundary } from './components/AnalyticsErrorBoundary';
import { CaptureModal } from './components/CaptureModal';
import { ClipInspector } from './components/ClipInspector';
import { CompactMaccyView } from './components/CompactMaccyView';
import { MacDmgModal } from './components/MacDmgModal';
import { PublisherSite } from './components/PublisherSite';
import { SettingsModal } from './components/SettingsModal';
import { ShortcutsModal } from './components/ShortcutsModal';
import { VirtualClipList } from './components/VirtualClipList';
import {
  buildPreviewLine,
  classifyTextContent,
  computeFastHash,
  readFileAsDataUrl,
  readImageDimensions,
} from './lib/classify';
import { copyClipToClipboard, readSystemClipboard } from './lib/clipboardApi';
import { filterAndSortClips, matchesCategory } from './lib/search';
import {
  buildSampleClips,
  clearAllClipsFromDb,
  createImageClip,
  createTextClip,
  deleteClipById,
  initializeClips,
  loadSettings,
  putClip,
  putManyClips,
  saveSettings,
} from './lib/storage';
import { AppSettings, ClipCategoryFilter, ClipItem, SortMode } from './types/clip';

const CATEGORY_ORDER: ClipCategoryFilter[] = ['all', 'text', 'link', 'image', 'code_color', 'pinned'];

const CATEGORY_META: Array<{
  id: ClipCategoryFilter;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'all', label: 'Semua', icon: Layers },
  { id: 'text', label: 'Teks', icon: FileText },
  { id: 'link', label: 'Tautan', icon: Link2 },
  { id: 'image', label: 'Gambar', icon: ImageIcon },
  { id: 'code_color', label: 'Kode & Warna', icon: Code2 },
  { id: 'pinned', label: 'Disematkan', icon: Pin },
];

interface ToastState {
  id: number;
  message: string;
  undoClip?: ClipItem;
}

function isEditableElement(el: Element | null): boolean {
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  return (el as HTMLElement).isContentEditable;
}

function isAdminAnalyticsPath(): boolean {
  if (typeof window === 'undefined') return false;
  return /^\/ngadimin\/?$/i.test(window.location.pathname);
}

export default function App() {
  const [isAdminRoute, setIsAdminRoute] = useState<boolean>(() => isAdminAnalyticsPath());
  const [siteMode, setSiteMode] = useState<'publisher' | 'demo'>(() =>
    typeof window !== 'undefined' && window.location.hash === '#demo' ? 'demo' : 'publisher'
  );

  useEffect(() => {
    const onPopState = () => {
      setIsAdminRoute(isAdminAnalyticsPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [clips, setClips] = useState<ClipItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<ClipCategoryFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('recent');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  const [captureOpen, setCaptureOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [macDmgOpen, setMacDmgOpen] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [syncingClipboard, setSyncingClipboard] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const dragCounterRef = useRef(0);
  const lastCapturedHashRef = useRef<string | null>(null);

  const showToast = useCallback((message: string, undoClip?: ClipItem) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ id: Date.now(), message, undoClip });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, undoClip ? 4500 : 2200);
  }, []);

  // Load persisted clips from IndexedDB on boot
  useEffect(() => {
    let active = true;
    initializeClips().then((loaded) => {
      if (!active) return;
      setClips(loaded);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Apply light/dark theme cleanly on <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = (pref: AppSettings['theme']) => {
      if (pref === 'dark') {
        root.classList.add('dark');
      } else if (pref === 'light') {
        root.classList.remove('dark');
      } else {
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        root.classList.toggle('dark', prefersDark);
      }
    };

    apply(settings.theme);

    if (settings.theme === 'system') {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const listener = () => apply('system');
      media.addEventListener('change', listener);
      return () => media.removeEventListener('change', listener);
    }
  }, [settings.theme]);

  // Persist settings
  const updateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next);
      return next;
    });
  }, []);

  // Keep relative timestamps fresh every 30s without unnecessary re-renders
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Enforce max history cap (never evicting pinned items)
  const trimAndPersist = useCallback(
    (nextList: ClipItem[], limit: number) => {
      const pinned = nextList.filter((c) => c.pinned);
      const unpinned = nextList.filter((c) => !c.pinned);
      const allowedUnpinned = Math.max(0, limit - pinned.length);
      const keptUnpinned = unpinned.slice(0, allowedUnpinned);
      const evicted = unpinned.slice(allowedUnpinned);

      if (evicted.length > 0) {
        evicted.forEach((ev) => {
          void deleteClipById(ev.id);
        });
      }

      return [...pinned, ...keptUnpinned].sort((a, b) => b.lastCopiedAt - a.lastCopiedAt);
    },
    []
  );

  // Add or deduplicate a clip instantaneously
  const upsertClip = useCallback(
    (incoming: ClipItem, notifyLabel?: string) => {
      lastCapturedHashRef.current = incoming.hash;
      setClips((prev) => {
        const existingIdx = settings.ignoreDuplicates
          ? prev.findIndex((c) => c.hash === incoming.hash)
          : -1;

        let nextList: ClipItem[];
        if (existingIdx !== -1) {
          const existing = prev[existingIdx];
          const updated: ClipItem = {
            ...existing,
            lastCopiedAt: Date.now(),
            copyCount: existing.copyCount + 1,
          };
          void putClip(updated);
          nextList = [updated, ...prev.filter((_, i) => i !== existingIdx)];
        } else {
          void putClip(incoming);
          nextList = trimAndPersist([incoming, ...prev], settings.maxHistory);
        }
        return nextList;
      });

      setSelectedIndex(0);
      if (notifyLabel) {
        showToast(notifyLabel);
      }
    },
    [settings.ignoreDuplicates, settings.maxHistory, showToast, trimAndPersist]
  );

  const handleAddTextClip = useCallback(
    (rawText: string, sourceLabel?: string, silent?: boolean) => {
      if (!rawText.trim()) return;
      const clip = createTextClip(rawText, sourceLabel ? { sourceLabel } : undefined);
      upsertClip(clip, silent ? undefined : 'Tersimpan ke riwayat TempelSleman');
    },
    [upsertClip]
  );

  const handleAddImageClip = useCallback(
    (
      payload: {
        title: string;
        imageUrl: string;
        mimeType: string;
        width: number;
        height: number;
        sizeBytes: number;
        sourceLabel?: string;
      },
      silent?: boolean
    ) => {
      const clip = createImageClip(payload);
      upsertClip(clip, silent ? undefined : 'Gambar tersimpan ke riwayat TempelSleman');
    },
    [upsertClip]
  );

  // Copy item back to system clipboard
  const handleCopyItem = useCallback(
    async (item: ClipItem, options?: { plainTextOnly?: boolean; overrideText?: string }) => {
      const plainTextOnly = options?.plainTextOnly ?? settings.plainTextDefault;
      const result = await copyClipToClipboard(item, {
        plainTextOnly,
        overrideText: options?.overrideText,
      });

      if (result.ok) {
        lastCapturedHashRef.current = item.hash;
        setClips((prev) => {
          const updatedItem: ClipItem = {
            ...item,
            copyCount: item.copyCount + 1,
            lastCopiedAt: settings.moveToTopOnCopy ? Date.now() : item.lastCopiedAt,
          };
          void putClip(updatedItem);
          const next = prev.map((c) => (c.id === item.id ? updatedItem : c));
          if (settings.moveToTopOnCopy) {
            next.sort((a, b) => b.lastCopiedAt - a.lastCopiedAt);
          }
          return next;
        });
      }

      showToast(result.message);
    },
    [settings.moveToTopOnCopy, settings.plainTextDefault, showToast]
  );

  const handleTogglePin = useCallback(
    (item: ClipItem) => {
      const updated: ClipItem = { ...item, pinned: !item.pinned };
      void putClip(updated);
      setClips((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
      showToast(updated.pinned ? 'Item disematkan di atas' : 'Sematan dilepas');
    },
    [showToast]
  );

  const handleDeleteItem = useCallback(
    (item: ClipItem) => {
      void deleteClipById(item.id);
      setClips((prev) => prev.filter((c) => c.id !== item.id));
      showToast('Item dihapus', item);
    },
    [showToast]
  );

  const handleUndoDelete = useCallback(
    (clip: ClipItem) => {
      void putClip(clip);
      setClips((prev) => [clip, ...prev].sort((a, b) => b.lastCopiedAt - a.lastCopiedAt));
      setToast(null);
    },
    []
  );

  const handleUpdateContent = useCallback(
    (item: ClipItem, newContent: string) => {
      const { type, domain, colorHex } = classifyTextContent(newContent);
      const preview = buildPreviewLine(newContent);
      const updated: ClipItem = {
        ...item,
        type,
        domain,
        colorHex,
        content: newContent,
        preview,
        hash: computeFastHash(`${type}:${newContent}`),
        searchIndex: `${newContent} ${domain ?? ''} ${item.sourceLabel ?? ''}`.toLowerCase(),
        sizeBytes: new TextEncoder().encode(newContent).length,
      };
      void putClip(updated);
      setClips((prev) => prev.map((c) => (c.id === item.id ? updated : c)));
      showToast('Perubahan disimpan');
    },
    [showToast]
  );

  // Sync clipboard on demand or gently on window focus
  const syncFromSystemClipboard = useCallback(
    async (interactive: boolean) => {
      if (interactive) setSyncingClipboard(true);
      const result = await readSystemClipboard();
      if (interactive) setSyncingClipboard(false);

      if (!result.ok) {
        if (interactive) showToast(result.reason);
        return;
      }

      if (result.data.kind === 'image') {
        const hash = computeFastHash(`image:${result.data.imageUrl}`);
        if (!interactive && hash === lastCapturedHashRef.current) return;
        const alreadyTop = clips[0]?.hash === hash;
        if (!interactive && alreadyTop) return;
        handleAddImageClip(
          { ...result.data, sourceLabel: 'Auto-Tangkap Clipboard' },
          false
        );
      } else {
        const { type } = classifyTextContent(result.data.text);
        const hash = computeFastHash(`${type}:${result.data.text}`);
        if (!interactive && hash === lastCapturedHashRef.current) return;
        const alreadyExistsTop = clips[0]?.hash === hash;
        if (!interactive && alreadyExistsTop) return;
        handleAddTextClip(result.data.text, 'Auto-Tangkap Clipboard', false);
      }
    },
    [clips, handleAddImageClip, handleAddTextClip, showToast]
  );

  // Auto-capture when user switches back into Klip tab (only in interactive demo mode)
  useEffect(() => {
    if (siteMode !== 'demo' || !settings.autoCaptureOnFocus) return;
    const onFocus = () => {
      void syncFromSystemClipboard(false);
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [siteMode, settings.autoCaptureOnFocus, syncFromSystemClipboard]);

  // Global paste listener (⌘V / Ctrl+V anywhere outside inputs captures text, URLs, or images!)
  useEffect(() => {
    if (siteMode !== 'demo') return;
    const onPaste = async (e: ClipboardEvent) => {
      if (captureOpen || settingsOpen) return;
      if (isEditableElement(document.activeElement)) return;

      const data = e.clipboardData;
      if (!data) return;

      for (let i = 0; i < data.items.length; i++) {
        const item = data.items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            const imageUrl = await readFileAsDataUrl(blob);
            const dims = await readImageDimensions(imageUrl);
            handleAddImageClip({
              title: `Tangkapan Layar (${new Date().toLocaleTimeString('id-ID')})`,
              imageUrl,
              mimeType: blob.type || 'image/png',
              width: dims.width,
              height: dims.height,
              sizeBytes: blob.size,
              sourceLabel: 'Tempel Langsung',
            });
            return;
          }
        }
      }

      const text = data.getData('text/plain');
      if (text && text.trim()) {
        e.preventDefault();
        handleAddTextClip(text, 'Tempel Langsung');
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [siteMode, captureOpen, settingsOpen, handleAddImageClip, handleAddTextClip]);

  // Global Drag & Drop for images, text files, or URLs
  useEffect(() => {
    if (siteMode !== 'demo') return;
    const onDragEnter = (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current += 1;
      setIsDraggingFile(true);
    };
    const onDragLeave = (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current -= 1;
      if (dragCounterRef.current <= 0) {
        dragCounterRef.current = 0;
        setIsDraggingFile(false);
      }
    };
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
    };
    const onDrop = async (e: DragEvent) => {
      e.preventDefault();
      dragCounterRef.current = 0;
      setIsDraggingFile(false);

      const files = e.dataTransfer?.files;
      if (files && files.length > 0) {
        for (let i = 0; i < files.length; i++) {
          const file = files[i];
          if (file.type.startsWith('image/')) {
            const imageUrl = await readFileAsDataUrl(file);
            const dims = await readImageDimensions(imageUrl);
            handleAddImageClip({
              title: file.name.replace(/\.[^.]+$/, '') || 'Gambar Terjatuh',
              imageUrl,
              mimeType: file.type,
              width: dims.width,
              height: dims.height,
              sizeBytes: file.size,
              sourceLabel: 'Seret & Lepas',
            });
          } else {
            const content = await file.text();
            if (content.trim()) {
              handleAddTextClip(content, file.name);
            }
          }
        }
        return;
      }

      const droppedText = e.dataTransfer?.getData('text/uri-list') || e.dataTransfer?.getData('text/plain');
      if (droppedText && droppedText.trim()) {
        handleAddTextClip(droppedText.trim(), 'Seret & Lepas');
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [siteMode, handleAddImageClip, handleAddTextClip]);

  // Fast memoized search & category counts
  const filteredClips = useMemo(
    () => filterAndSortClips(clips, query, category, sortMode),
    [clips, query, category, sortMode]
  );

  const categoryCounts = useMemo(() => {
    const counts: Record<ClipCategoryFilter, number> = {
      all: clips.length,
      text: 0,
      link: 0,
      image: 0,
      code_color: 0,
      pinned: 0,
    };
    for (let i = 0; i < clips.length; i++) {
      const c = clips[i];
      if (matchesCategory(c, 'text')) counts.text += 1;
      if (matchesCategory(c, 'link')) counts.link += 1;
      if (matchesCategory(c, 'image')) counts.image += 1;
      if (matchesCategory(c, 'code_color')) counts.code_color += 1;
      if (c.pinned) counts.pinned += 1;
    }
    return counts;
  }, [clips]);

  // Clamp selectedIndex whenever filtered list changes
  const safeSelectedIndex =
    filteredClips.length === 0 ? -1 : Math.min(Math.max(selectedIndex, 0), filteredClips.length - 1);
  const selectedItem = safeSelectedIndex >= 0 ? filteredClips[safeSelectedIndex].item : null;

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, category, sortMode]);

  // Maccy-grade keyboard navigation & global shortcuts (only active in demo mode)
  useEffect(() => {
    if (siteMode !== 'demo') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const anyModalOpen = captureOpen || shortcutsOpen || settingsOpen || macDmgOpen;

      if (e.key === 'Escape') {
        if (anyModalOpen) {
          e.preventDefault();
          setCaptureOpen(false);
          setShortcutsOpen(false);
          setSettingsOpen(false);
          setMacDmgOpen(false);
          return;
        }
        if (query) {
          e.preventDefault();
          setQuery('');
          return;
        }
        return;
      }

      if (anyModalOpen) return;

      const isSearchFocused = document.activeElement === searchInputRef.current;
      const inOtherInput = !isSearchFocused && isEditableElement(document.activeElement);
      if (inOtherInput) return;

      // ⌘K / Ctrl+K -> Focus search
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // '/' when not typing in search -> Focus search
      if (e.key === '/' && !isSearchFocused && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }

      // '?' when not typing in search -> Open Shortcuts modal
      if (e.key === '?' && !isSearchFocused) {
        e.preventDefault();
        setShortcutsOpen(true);
        return;
      }

      // Alt+1 .. Alt+9 -> Instant quick-copy top 9 visible items (Maccy signature speed!)
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code.startsWith('Digit')) {
        const digit = Number(e.code.replace('Digit', ''));
        if (digit >= 1 && digit <= 9) {
          const target = filteredClips[digit - 1]?.item;
          if (target) {
            e.preventDefault();
            setSelectedIndex(digit - 1);
            void handleCopyItem(target);
          }
          return;
        }
      }

      // Alt+P -> Pin / unpin selected item
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyP') {
        if (selectedItem) {
          e.preventDefault();
          handleTogglePin(selectedItem);
        }
        return;
      }

      // Alt+M -> Toggle Compact Maccy mode
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyM') {
        e.preventDefault();
        updateSettings({ viewMode: settings.viewMode === 'workspace' ? 'compact' : 'workspace' });
        return;
      }

      // Alt+N -> Open Quick Capture modal
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'KeyN') {
        e.preventDefault();
        setCaptureOpen(true);
        return;
      }

      // Alt+, -> Open Settings modal
      if (e.altKey && !e.metaKey && !e.ctrlKey && e.code === 'Comma') {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }

      // Alt+Backspace -> Delete selected item
      if (e.altKey && (e.key === 'Backspace' || e.key === 'Delete')) {
        if (selectedItem) {
          e.preventDefault();
          handleDeleteItem(selectedItem);
        }
        return;
      }

      // ArrowDown / Ctrl+N -> Next row
      if (e.key === 'ArrowDown' || (e.ctrlKey && e.key.toLowerCase() === 'n')) {
        if (filteredClips.length > 0) {
          e.preventDefault();
          setSelectedIndex((prev) => (prev + 1) % filteredClips.length);
        }
        return;
      }

      // ArrowUp / Ctrl+P -> Previous row
      if (e.key === 'ArrowUp' || (e.ctrlKey && e.key.toLowerCase() === 'p')) {
        if (filteredClips.length > 0) {
          e.preventDefault();
          setSelectedIndex((prev) => (prev - 1 + filteredClips.length) % filteredClips.length);
        }
        return;
      }

      // Enter / Shift+Enter -> Copy selected item
      if (e.key === 'Enter' && selectedItem) {
        e.preventDefault();
        void handleCopyItem(selectedItem, { plainTextOnly: e.shiftKey ? true : undefined });
        return;
      }

      // Tab -> Cycle category filters cleanly
      if (e.key === 'Tab' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        const idx = CATEGORY_ORDER.indexOf(category);
        const nextIdx = e.shiftKey
          ? (idx - 1 + CATEGORY_ORDER.length) % CATEGORY_ORDER.length
          : (idx + 1) % CATEGORY_ORDER.length;
        setCategory(CATEGORY_ORDER[nextIdx]);
        return;
      }

      // Type-to-search like Maccy: any printable single character focuses search automatically
      if (!isSearchFocused && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.length === 1 && e.key !== ' ') {
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    siteMode,
    captureOpen,
    shortcutsOpen,
    settingsOpen,
    macDmgOpen,
    query,
    filteredClips,
    selectedItem,
    category,
    settings.viewMode,
    handleCopyItem,
    handleTogglePin,
    handleDeleteItem,
    updateSettings,
  ]);

  // Settings data operations
  const handleExportJson = useCallback(() => {
    const payload = JSON.stringify({ exportedAt: new Date().toISOString(), clips }, null, 2);
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tempelsleman-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Riwayat diekspor sebagai JSON');
  }, [clips, showToast]);

  const handleImportJson = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const imported: ClipItem[] = Array.isArray(parsed) ? parsed : parsed.clips;
        if (!Array.isArray(imported)) {
          showToast('Format berkas JSON tidak valid');
          return;
        }
        const valid = imported.filter((c) => c && typeof c.id === 'string' && typeof c.content === 'string');
        await putManyClips(valid);
        setClips((prev) => {
          const map = new Map<string, ClipItem>();
          [...valid, ...prev].forEach((c) => map.set(c.id, c));
          return Array.from(map.values()).sort((a, b) => b.lastCopiedAt - a.lastCopiedAt);
        });
        showToast(`${valid.length} item berhasil diimpor`);
      } catch {
        showToast('Gagal membaca berkas cadangan JSON');
      }
    },
    [showToast]
  );

  const handleRestoreSamples = useCallback(async () => {
    const samples = buildSampleClips();
    await putManyClips(samples);
    setClips((prev) => {
      const existingHashes = new Set(prev.map((c) => c.hash));
      const fresh = samples.filter((s) => !existingHashes.has(s.hash));
      return [...fresh, ...prev].sort((a, b) => b.lastCopiedAt - a.lastCopiedAt);
    });
    showToast('Data contoh ditambahkan');
  }, [showToast]);

  const handleClearUnpinned = useCallback(() => {
    const toRemove = clips.filter((c) => !c.pinned);
    if (toRemove.length === 0) {
      showToast('Tidak ada riwayat non-sematan untuk dihapus');
      return;
    }
    toRemove.forEach((c) => void deleteClipById(c.id));
    setClips((prev) => prev.filter((c) => c.pinned));
    showToast(`${toRemove.length} riwayat dibersihkan`);
  }, [clips, showToast]);

  const handleClearAll = useCallback(async () => {
    await clearAllClipsFromDb();
    setClips([]);
    setSettingsOpen(false);
    showToast('Seluruh riwayat clipboard dikosongkan');
  }, [showToast]);

  const isDarkActive =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  const emptyStateNode = query.trim() ? (
    <div className="max-w-xs text-center">
      <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
        Tidak ditemukan hasil
      </p>
      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
        Tidak ada riwayat clipboard yang cocok dengan &ldquo;{query}&rdquo;.
      </p>
      <button
        type="button"
        onClick={() => setQuery('')}
        className="mt-3 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
      >
        Reset Pencarian
      </button>
    </div>
  ) : (
    <div className="max-w-xs text-center">
      <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
        Belum ada item di kategori ini
      </p>
      <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Tekan ⌘V / Ctrl+V di mana saja untuk menyimpan teks, tautan, atau tangkapan layar secara otomatis.
      </p>
      <button
        type="button"
        onClick={() => setCaptureOpen(true)}
        className="mt-3 inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
      >
        <Plus className="h-3.5 w-3.5" />
        Tangkap Clipboard
      </button>
    </div>
  );

  if (isAdminRoute) {
    return (
      <AnalyticsErrorBoundary>
        <AdminAnalyticsDashboard
          isDark={isDarkActive}
          onToggleTheme={() => updateSettings({ theme: isDarkActive ? 'light' : 'dark' })}
          onBackHome={() => {
            window.history.pushState(null, '', '/');
            setIsAdminRoute(false);
            setSiteMode('publisher');
          }}
        />
      </AnalyticsErrorBoundary>
    );
  }

  if (siteMode === 'publisher') {
    return (
      <>
        <PublisherSite
          isDark={isDarkActive}
          onToggleTheme={() => updateSettings({ theme: isDarkActive ? 'light' : 'dark' })}
          onOpenDemo={() => {
            setSiteMode('demo');
            window.scrollTo({ top: 0 });
          }}
          onOpenMacDmgModal={() => setMacDmgOpen(true)}
        />
        <MacDmgModal open={macDmgOpen} onClose={() => setMacDmgOpen(false)} />
      </>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1015] dark:text-slate-100">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="flex h-14 shrink-0 items-center justify-between gap-8 border-b border-slate-200/90 bg-white px-5 dark:border-slate-800 dark:bg-[#131720]">
        {/* Zone 1: Single text brand wordmark */}
        <button
          type="button"
          onClick={() => setSiteMode('publisher')}
          className="font-display text-[17px] font-bold tracking-tight text-slate-950 whitespace-nowrap shrink-0 focus:outline-none dark:text-white"
        >
          TempelSleman
        </button>

        {/* Zone 2: Clean single-line text nav links */}
        <nav aria-label="Navigasi utama" className="hidden items-center gap-7 text-[13.5px] font-medium md:flex">
          <button
            type="button"
            onClick={() => setSiteMode('publisher')}
            className="py-1 text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Beranda
          </button>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setShortcutsOpen(false);
              setSettingsOpen(false);
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              category !== 'pinned' && !shortcutsOpen && !settingsOpen
                ? 'text-slate-950 underline decoration-blue-600 decoration-2 underline-offset-8 dark:text-white dark:decoration-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Riwayat
          </button>
          <button
            type="button"
            onClick={() => {
              setCategory('pinned');
              setShortcutsOpen(false);
              setSettingsOpen(false);
            }}
            className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
              category === 'pinned' && !shortcutsOpen && !settingsOpen
                ? 'text-slate-950 underline decoration-blue-600 decoration-2 underline-offset-8 dark:text-white dark:decoration-blue-400'
                : 'text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            Disematkan
          </button>
          <button
            type="button"
            onClick={() => setShortcutsOpen(true)}
            className="py-1 text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Pintasan
          </button>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="py-1 text-slate-500 transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:text-slate-400 dark:hover:text-slate-100"
          >
            Pengaturan
          </button>
        </nav>

        {/* Zone 3: Dark/Light toggle right beside Unduh Mac CTA */}
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => updateSettings({ theme: isDarkActive ? 'light' : 'dark' })}
            aria-label={isDarkActive ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            title={isDarkActive ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap'}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-slate-200/90 bg-white px-2.5 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50 hover:text-slate-950 whitespace-nowrap shrink-0 dark:border-slate-800 dark:bg-[#131720] dark:text-slate-300 dark:hover:border-slate-700 dark:hover:bg-slate-800 dark:hover:text-white"
          >
            {isDarkActive ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isDarkActive ? 'Terang' : 'Gelap'}</span>
          </button>
          <button
            type="button"
            onClick={() => setMacDmgOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Unduh Mac (.dmg)
          </button>
        </div>
      </header>

      {/* Main Content Area: Full Maccy Workspace OR Compact Popover Mode */}
      {settings.viewMode === 'compact' ? (
        <CompactMaccyView
          searchInputRef={searchInputRef}
          query={query}
          onQueryChange={setQuery}
          category={category}
          onCategoryChange={setCategory}
          items={filteredClips}
          selectedIndex={safeSelectedIndex}
          selectedItem={selectedItem}
          now={now}
          onSelect={setSelectedIndex}
          onCopy={(item) => void handleCopyItem(item)}
          onTogglePin={handleTogglePin}
          onDelete={handleDeleteItem}
          onOpenCapture={() => setCaptureOpen(true)}
          onOpenMacDmg={() => setMacDmgOpen(true)}
          onExitCompact={() => updateSettings({ viewMode: 'workspace' })}
          emptyState={emptyStateNode}
        />
      ) : (
        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left Sidebar — Categories, Mode & Auto-Capture Controls */}
          <aside className="hidden w-[236px] shrink-0 flex-col justify-between border-r border-slate-200/90 bg-[#F9FAFB] p-3.5 dark:border-slate-800 dark:bg-[#10141B] md:flex">
            <div className="space-y-6">
              {/* Category filters */}
              <div className="space-y-1">
                <p className="px-2.5 pb-1 text-[11.5px] font-medium text-slate-400 dark:text-slate-500">
                  Kategori
                </p>
                {CATEGORY_META.map(({ id, label, icon: Icon }) => {
                  const active = category === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setCategory(id)}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                          : 'text-slate-700 hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon
                          className={`h-4 w-4 shrink-0 ${
                            active ? 'text-white dark:text-slate-950' : 'text-slate-400 dark:text-slate-500'
                          }`}
                        />
                        <span className="truncate">{label}</span>
                      </span>
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          active ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {categoryCounts[id]}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Clipboard Auto-Capture Controls */}
              <div className="space-y-2 border-t border-slate-200/80 pt-4 dark:border-slate-800">
                <p className="px-2.5 text-[11.5px] font-medium text-slate-400 dark:text-slate-500">
                  Penangkapan
                </p>

                <label className="flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-200/50 dark:text-slate-300 dark:hover:bg-slate-800/50">
                  <span>Tangkap otomatis</span>
                  <input
                    type="checkbox"
                    checked={settings.autoCaptureOnFocus}
                    onChange={(e) => updateSettings({ autoCaptureOnFocus: e.target.checked })}
                    className="h-3.5 w-3.5 rounded border-slate-300 accent-blue-600"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setCaptureOpen(true)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Plus className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    Tambah Klip Baru
                  </span>
                  <kbd className="font-mono text-[10px] text-slate-400">⌥N</kbd>
                </button>

                <button
                  type="button"
                  onClick={() => void syncFromSystemClipboard(true)}
                  disabled={syncingClipboard}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-950 disabled:opacity-60 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                >
                  <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${syncingClipboard ? 'animate-spin' : ''}`} />
                  <span className="truncate">Baca Clipboard Sistem</span>
                </button>

                <button
                  type="button"
                  onClick={() => updateSettings({ viewMode: 'compact' })}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-slate-700 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-800/70 dark:hover:text-white"
                >
                  <span className="flex items-center gap-2 truncate">
                    <Minimize2 className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                    Mode Ringkas Maccy
                  </span>
                  <kbd className="font-mono text-[10px] text-slate-400">⌥M</kbd>
                </button>
              </div>
            </div>

            {/* Quiet bottom sidebar actions */}
            <div className="space-y-1 border-t border-slate-200/80 pt-3 dark:border-slate-800">
              <button
                type="button"
                onClick={() => updateSettings({ theme: isDarkActive ? 'light' : 'dark' })}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-200/60 hover:text-slate-950 dark:text-slate-400 dark:hover:bg-slate-800/70 dark:hover:text-white"
              >
                {isDarkActive ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                <span>{isDarkActive ? 'Mode Terang' : 'Mode Gelap'}</span>
              </button>

              <button
                type="button"
                onClick={handleClearUnpinned}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-600 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-slate-400 dark:hover:bg-red-950/40 dark:hover:text-red-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Bersihkan Riwayat</span>
              </button>
            </div>
          </aside>

          {/* Center Column — Instant Search & Virtualized High-Speed History List */}
          <main className="flex min-w-0 flex-1 flex-col border-r border-slate-200/90 bg-white dark:border-slate-800 dark:bg-[#131720] lg:max-w-[500px] xl:max-w-[560px]">
            {/* Sticky Instant Search Header */}
            <div className="shrink-0 border-b border-slate-200/80 px-4 py-3 dark:border-slate-800">
              <div className="flex items-center gap-2.5 rounded-lg border border-slate-200/95 bg-slate-50/70 px-3 py-2 transition-colors focus-within:border-blue-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500/15 dark:border-slate-700/90 dark:bg-slate-900/60 dark:focus-within:border-blue-500 dark:focus-within:bg-slate-900">
                <Search className="h-4 w-4 shrink-0 text-slate-400" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Cari teks, tautan, kode, warna, atau gambar..."
                  aria-label="Cari riwayat clipboard"
                  className="w-full bg-transparent text-[13.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    aria-label="Bersihkan pencarian"
                    className="flex h-5 w-5 items-center justify-center rounded text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <kbd className="hidden shrink-0 rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10.5px] text-slate-400 sm:inline-block dark:border-slate-700 dark:bg-slate-800 dark:text-slate-500">
                    ⌘K
                  </kbd>
                )}
              </div>

              {/* Mobile category strip */}
              <div className="mt-2.5 flex items-center gap-1 overflow-x-auto md:hidden">
                {CATEGORY_META.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 ${
                      category === c.id
                        ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-950'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Quiet unboxed count + sort control */}
              <div className="mt-2.5 flex items-center justify-between gap-2 text-[11.5px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>
                  {query.trim()
                    ? `${filteredClips.length} dari ${clips.length} item`
                    : `${filteredClips.length} item · Tempel ⌘V di mana saja`}
                </span>
                <button
                  type="button"
                  onClick={() => setSortMode((m) => (m === 'recent' ? 'frequent' : 'recent'))}
                  className="inline-flex items-center gap-1 font-medium text-slate-600 transition-colors hover:text-slate-950 whitespace-nowrap dark:text-slate-300 dark:hover:text-white"
                >
                  <ArrowDownUp className="h-3 w-3" />
                  {sortMode === 'recent' ? 'Terbaru' : 'Sering Dipakai'}
                </button>
              </div>
            </div>

            {/* Loading skeleton or Virtualized List */}
            {loading ? (
              <div className="flex-1 divide-y divide-slate-100 dark:divide-slate-800/70">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div key={idx} className="flex h-[56px] items-center gap-3 px-4">
                    <div className="h-8 w-8 rounded-md bg-slate-100 dark:bg-slate-800" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3 w-2/3 rounded bg-slate-100 dark:bg-slate-800" />
                      <div className="h-2.5 w-1/3 rounded bg-slate-100/80 dark:bg-slate-800/70" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <VirtualClipList
                items={filteredClips}
                selectedIndex={safeSelectedIndex}
                now={now}
                onSelect={setSelectedIndex}
                onCopy={(item) => void handleCopyItem(item)}
                onTogglePin={handleTogglePin}
                onDelete={handleDeleteItem}
                emptyState={emptyStateNode}
              />
            )}

            {/* Compact mobile quick-action footer for selected item */}
            {selectedItem && (
              <div className="flex items-center justify-between gap-2 border-t border-slate-200/90 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-[#10141B] lg:hidden">
                <span className="truncate text-xs text-slate-600 dark:text-slate-300">
                  {selectedItem.preview}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleTogglePin(selectedItem)}
                    aria-label="Sematkan"
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <Pin className={`h-3.5 w-3.5 ${selectedItem.pinned ? 'fill-current text-blue-600' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyItem(selectedItem)}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white whitespace-nowrap"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Salin
                  </button>
                </div>
              </div>
            )}
          </main>

          {/* Right Column — Full Rich Inspector */}
          <ClipInspector
            item={selectedItem}
            onCopy={(item, opts) => void handleCopyItem(item, opts)}
            onTogglePin={handleTogglePin}
            onDelete={handleDeleteItem}
            onUpdateContent={handleUpdateContent}
          />
        </div>
      )}

      {/* Drag & Drop Full-Window Capture Overlay */}
      {isDraggingFile && (
        <div className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-blue-600/10 backdrop-blur-[2px]">
          <div className="flex flex-col items-center gap-2 rounded-xl border-2 border-dashed border-blue-500 bg-white/95 px-10 py-8 text-center shadow-lg dark:bg-[#141820]/95">
            <Upload className="h-7 w-7 text-blue-600 dark:text-blue-400" />
            <p className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Lepaskan untuk menyimpan ke TempelSleman
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Mendukung gambar (PNG, JPG, WebP, SVG), berkas teks, dan tautan
            </p>
          </div>
        </div>
      )}

      {/* Modals */}
      <CaptureModal
        open={captureOpen}
        onClose={() => setCaptureOpen(false)}
        onSaveText={(text, source) => handleAddTextClip(text, source)}
        onSaveImage={(payload) => handleAddImageClip(payload)}
      />

      <ShortcutsModal open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />

      <MacDmgModal open={macDmgOpen} onClose={() => setMacDmgOpen(false)} />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        totalCount={clips.length}
        pinnedCount={categoryCounts.pinned}
        onClose={() => setSettingsOpen(false)}
        onUpdateSettings={updateSettings}
        onExportJson={handleExportJson}
        onImportJson={handleImportJson}
        onRestoreSamples={handleRestoreSamples}
        onClearUnpinned={handleClearUnpinned}
        onClearAll={handleClearAll}
      />

      {/* Crisp Floating Toast with Undo Support */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed right-5 bottom-5 z-50 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-900 px-4 py-2.5 text-xs font-medium text-white shadow-lg dark:border-slate-700 dark:bg-slate-100 dark:text-slate-950"
        >
          <span className="flex items-center gap-2">
            {toast.undoClip ? (
              <ClipboardPaste className="h-3.5 w-3.5 text-slate-300 dark:text-slate-600" />
            ) : (
              <Check className="h-3.5 w-3.5 text-emerald-400 dark:text-emerald-600" />
            )}
            {toast.message}
          </span>
          {toast.undoClip && (
            <button
              type="button"
              onClick={() => handleUndoDelete(toast.undoClip!)}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold text-blue-300 hover:bg-white/10 dark:text-blue-700 dark:hover:bg-black/10"
            >
              <Undo2 className="h-3 w-3" />
              Urungkan
            </button>
          )}
        </div>
      )}
    </div>
  );
}
