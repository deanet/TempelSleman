import { ClipType } from '../types/clip';

const URL_REGEX = /^https?:\/\/[^\s/$.?#].[^\s]*$/i;
const HEX_COLOR_REGEX = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const RGB_COLOR_REGEX = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\)$/i;

const CODE_HINTS = [
  /^\s*(import|export|const|let|var|function|class|interface|type|async|return)\s+/m,
  /^\s*(SELECT|INSERT|UPDATE|DELETE|CREATE TABLE)\s+/im,
  /^\s*(git|npm|pnpm|yarn|docker|curl|ssh|brew|cd|ls|chmod|sudo)\s+/m,
  /=>\s*\{/,
  /^\s*\{[\s\S]*"[^"]+"\s*:/,
  /^\s*<[a-zA-Z][^>]*>[\s\S]*<\/[a-zA-Z]+>\s*$/,
  /^\s*def\s+\w+\s*\(/m,
];

export function isValidUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!URL_REGEX.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function extractDomain(raw: string): string | undefined {
  try {
    const parsed = new URL(raw.trim());
    return parsed.hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

export function stripTrackingParams(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const trackingKeys = [
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_term',
      'utm_content',
      'fbclid',
      'gclid',
      'mc_cid',
      'mc_eid',
      'ref',
      'igshid',
    ];
    for (const key of trackingKeys) {
      url.searchParams.delete(key);
    }
    return url.toString();
  } catch {
    return raw;
  }
}

export function parseColorToHex(raw: string): string | undefined {
  const trimmed = raw.trim();
  const hexMatch = HEX_COLOR_REGEX.exec(trimmed);
  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`.toUpperCase();
    }
    return `#${hex.slice(0, 6)}`.toUpperCase();
  }

  const rgbMatch = RGB_COLOR_REGEX.exec(trimmed);
  if (rgbMatch) {
    const r = Math.min(255, Number(rgbMatch[1]));
    const g = Math.min(255, Number(rgbMatch[2]));
    const b = Math.min(255, Number(rgbMatch[3]));
    const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  return undefined;
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

export function hexToHslString(hex: string): string {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  let h = 0;
  let s = 0;
  const l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      case b:
        h = (r - g) / d + 4;
        break;
    }
    h /= 6;
  }

  return `hsl(${Math.round(h * 360)}, ${Math.round(s * 100)}%, ${Math.round(l * 100)}%)`;
}

export function classifyTextContent(raw: string): {
  type: ClipType;
  domain?: string;
  colorHex?: string;
} {
  const trimmed = raw.trim();

  const colorHex = parseColorToHex(trimmed);
  if (colorHex) {
    return { type: 'color', colorHex };
  }

  if (isValidUrl(trimmed)) {
    return { type: 'link', domain: extractDomain(trimmed) };
  }

  if (CODE_HINTS.some((pattern) => pattern.test(trimmed))) {
    return { type: 'code' };
  }

  return { type: 'text' };
}

export function buildPreviewLine(content: string): string {
  return content.replace(/\s+/g, ' ').trim().slice(0, 180);
}

/** Fast non-cryptographic FNV-1a 64-bit-ish hash for instant deduplication */
export function computeFastHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  const len = input.length;
  // Sample large strings (like base64 images) at stride for <0.1ms speed
  const step = len > 4096 ? Math.floor(len / 2048) : 1;
  for (let i = 0; i < len; i += step) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${len.toString(36)}`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function formatRelativeTime(timestamp: number, now = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((now - timestamp) / 1000));
  if (diffSec < 10) return 'Baru saja';
  if (diffSec < 60) return `${diffSec} dtk lalu`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay} hari lalu`;
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
  }).format(new Date(timestamp));
}

export function formatFullTimestamp(timestamp: number): string {
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(timestamp));
}

export function readFileAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Gagal membaca berkas'));
    reader.readAsDataURL(file);
  });
}

export function readImageDimensions(src: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => resolve({ width: 0, height: 0 });
    img.src = src;
  });
}

export function getTypeLabel(type: ClipType): string {
  switch (type) {
    case 'text':
      return 'Teks';
    case 'link':
      return 'Tautan';
    case 'image':
      return 'Gambar';
    case 'code':
      return 'Kode';
    case 'color':
      return 'Warna';
  }
}
