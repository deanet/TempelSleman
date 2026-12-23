import { AppSettings, ClipItem } from '../types/clip';
import { buildPreviewLine, classifyTextContent, computeFastHash } from './classify';

const DB_NAME = 'klip_clipboard_db';
const DB_VERSION = 1;
const STORE_CLIPS = 'clips';
const SETTINGS_KEY = 'klip_settings_v1';
const SEEDED_KEY = 'klip_seeded_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  maxHistory: 250,
  autoCaptureOnFocus: true,
  moveToTopOnCopy: true,
  plainTextDefault: false,
  ignoreDuplicates: true,
  theme: 'light',
  viewMode: 'compact',
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors on preferences
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_CLIPS)) {
        const store = db.createObjectStore(STORE_CLIPS, { keyPath: 'id' });
        store.createIndex('lastCopiedAt', 'lastCopiedAt', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadAllClips(): Promise<ClipItem[]> {
  try {
    const db = await openDb();
    return await new Promise<ClipItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_CLIPS, 'readonly');
      const store = tx.objectStore(STORE_CLIPS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as ClipItem[]) ?? [];
        items.sort((a, b) => b.lastCopiedAt - a.lastCopiedAt);
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function putClip(clip: ClipItem): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    tx.objectStore(STORE_CLIPS).put(clip);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function putManyClips(clips: ClipItem[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    const store = tx.objectStore(STORE_CLIPS);
    for (const clip of clips) {
      store.put(clip);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteClipById(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    tx.objectStore(STORE_CLIPS).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllClipsFromDb(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_CLIPS, 'readwrite');
    tx.objectStore(STORE_CLIPS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function createTextClip(rawContent: string, overrides?: Partial<ClipItem>): ClipItem {
  const now = Date.now();
  const { type, domain, colorHex } = classifyTextContent(rawContent);
  const preview = buildPreviewLine(rawContent);
  const searchIndex = `${rawContent} ${domain ?? ''} ${overrides?.sourceLabel ?? ''}`.toLowerCase();

  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `clip_${now}_${Math.random().toString(36).slice(2, 8)}`,
    hash: computeFastHash(`${type}:${rawContent}`),
    type,
    content: rawContent,
    preview,
    searchIndex,
    sizeBytes: new TextEncoder().encode(rawContent).length,
    domain,
    colorHex,
    pinned: false,
    copyCount: 1,
    createdAt: now,
    lastCopiedAt: now,
    ...overrides,
  };
}

export function createImageClip(params: {
  title: string;
  imageUrl: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  sourceLabel?: string;
  pinned?: boolean;
  createdAt?: number;
  lastCopiedAt?: number;
  copyCount?: number;
}): ClipItem {
  const now = Date.now();
  const preview = params.title || 'Tangkapan Layar Clipboard';
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `img_${now}_${Math.random().toString(36).slice(2, 8)}`,
    hash: computeFastHash(`image:${params.imageUrl}`),
    type: 'image',
    content: preview,
    preview,
    searchIndex: `${preview} gambar image ${params.mimeType} ${params.width}x${params.height} ${params.sourceLabel ?? ''}`.toLowerCase(),
    imageUrl: params.imageUrl,
    mimeType: params.mimeType,
    width: params.width,
    height: params.height,
    sizeBytes: params.sizeBytes,
    sourceLabel: params.sourceLabel ?? 'Gambar Clipboard',
    pinned: params.pinned ?? false,
    copyCount: params.copyCount ?? 1,
    createdAt: params.createdAt ?? now,
    lastCopiedAt: params.lastCopiedAt ?? now,
  };
}

export function buildSampleClips(): ClipItem[] {
  const now = Date.now();
  const min = 60_000;
  const hr = 3_600_000;

  return [
    createTextClip(
      'Halo tim, rilis v2.4 sudah siap di staging. Mohon cek latency API pencarian dan performa scroll daftar riwayat sebelum jam 16.00 WIB ya.',
      {
        pinned: true,
        copyCount: 6,
        sourceLabel: 'Catatan Rilis',
        createdAt: now - 4 * min,
        lastCopiedAt: now - 2 * min,
      }
    ),
    createImageClip({
      title: 'Mockup Dashboard Analitik — Review UI',
      imageUrl: '/src/assets/images/clip_ui_wireframe_1797838403040.jpg',
      mimeType: 'image/jpeg',
      width: 1376,
      height: 768,
      sizeBytes: 248_900,
      sourceLabel: 'Tangkapan Layar',
      pinned: true,
      copyCount: 4,
      createdAt: now - 14 * min,
      lastCopiedAt: now - 8 * min,
    }),
    createTextClip('https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API?utm_source=bookmark&utm_medium=mac', {
      copyCount: 3,
      sourceLabel: 'Dokumentasi',
      createdAt: now - 22 * min,
      lastCopiedAt: now - 15 * min,
    }),
    createTextClip(
      `const debounce = <T extends (...args: unknown[]) => void>(fn: T, ms = 120) => {\n  let timer: ReturnType<typeof setTimeout>;\n  return (...args: Parameters<T>) => {\n    clearTimeout(timer);\n    timer = setTimeout(() => fn(...args), ms);\n  };\n};`,
      {
        copyCount: 5,
        sourceLabel: 'TypeScript',
        createdAt: now - 45 * min,
        lastCopiedAt: now - 28 * min,
      }
    ),
    createTextClip('#2563EB', {
      copyCount: 9,
      sourceLabel: 'Warna Aksen Primer',
      createdAt: now - 1 * hr,
      lastCopiedAt: now - 40 * min,
    }),
    createImageClip({
      title: 'Referensi Meja Kerja Minimalis',
      imageUrl: '/src/assets/images/clip_workspace_desk_1797838404548.jpg',
      mimeType: 'image/jpeg',
      width: 1200,
      height: 896,
      sizeBytes: 312_400,
      sourceLabel: 'Referensi Desain',
      copyCount: 2,
      createdAt: now - 2 * hr,
      lastCopiedAt: now - 1.5 * hr,
    }),
    createTextClip('git log --oneline --graph --decorate -n 15', {
      copyCount: 7,
      sourceLabel: 'Terminal',
      createdAt: now - 3 * hr,
      lastCopiedAt: now - 2.1 * hr,
    }),
    createTextClip('https://tailwindcss.com/docs/dark-mode', {
      copyCount: 2,
      sourceLabel: 'Referensi CSS',
      createdAt: now - 5 * hr,
      lastCopiedAt: now - 4 * hr,
    }),
    createTextClip('Jalan Jenderal Sudirman Kav. 52–53, SCBD, Jakarta Selatan 12190', {
      copyCount: 3,
      sourceLabel: 'Alamat Kantor',
      createdAt: now - 8 * hr,
      lastCopiedAt: now - 6 * hr,
    }),
    createTextClip('#0F172A', {
      copyCount: 4,
      sourceLabel: 'Slate Gelap',
      createdAt: now - 12 * hr,
      lastCopiedAt: now - 9 * hr,
    }),
  ];
}

export async function initializeClips(): Promise<ClipItem[]> {
  const existing = await loadAllClips();
  if (existing.length > 0) {
    return existing;
  }

  const alreadySeeded = localStorage.getItem(SEEDED_KEY) === '1';
  if (alreadySeeded) {
    return [];
  }

  const samples = buildSampleClips();
  try {
    await putManyClips(samples);
    localStorage.setItem(SEEDED_KEY, '1');
  } catch {
    // Fallback to in-memory samples if IndexedDB is restricted
  }
  return samples;
}
