import { ClipItem } from '../types/clip';
import { readFileAsDataUrl, readImageDimensions } from './classify';

async function convertImageUrlToPngBlob(url: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || 800;
      canvas.height = img.naturalHeight || 600;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas tidak tersedia'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error('Gagal mengonversi gambar ke PNG'));
        },
        'image/png'
      );
    };
    img.onerror = () => reject(new Error('Gagal memuat gambar untuk disalin'));
    img.src = url;
  });
}

function fallbackCopyText(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.left = '-9999px';
  textarea.style.top = '0';
  document.body.appendChild(textarea);
  textarea.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(textarea);
  return ok;
}

export async function copyClipToClipboard(
  item: ClipItem,
  options?: { plainTextOnly?: boolean; overrideText?: string }
): Promise<{ ok: boolean; message: string }> {
  const plainTextOnly = options?.plainTextOnly ?? false;
  const textToCopy = options?.overrideText ?? item.content;

  // Image copy path
  if (item.type === 'image' && item.imageUrl && !plainTextOnly) {
    try {
      if (navigator.clipboard && 'write' in navigator.clipboard && typeof ClipboardItem !== 'undefined') {
        const pngBlob = await convertImageUrlToPngBlob(item.imageUrl);
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
        return { ok: true, message: 'Gambar disalin ke clipboard' };
      }
    } catch {
      // Fall back to copying image label / URL if ClipboardItem blocked by iframe
    }
    const fallbackOk = fallbackCopyText(item.content);
    return fallbackOk
      ? { ok: true, message: 'Judul gambar disalin (browser membatasi salin biner)' }
      : { ok: false, message: 'Izin clipboard dibatasi browser' };
  }

  // Text / link / code / color / plain text path
  const normalized = plainTextOnly ? textToCopy.replace(/\r\n/g, '\n') : textToCopy;
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(normalized);
      return {
        ok: true,
        message: plainTextOnly ? 'Disalin sebagai teks polos' : 'Disalin ke clipboard',
      };
    }
  } catch {
    // Try execCommand fallback
  }

  const ok = fallbackCopyText(normalized);
  return ok
    ? { ok: true, message: plainTextOnly ? 'Disalin sebagai teks polos' : 'Disalin ke clipboard' }
    : { ok: false, message: 'Tidak dapat menulis ke clipboard sistem' };
}

export type SystemClipboardCapture =
  | { kind: 'text'; text: string }
  | {
      kind: 'image';
      title: string;
      imageUrl: string;
      mimeType: string;
      width: number;
      height: number;
      sizeBytes: number;
    };

export async function readSystemClipboard(): Promise<
  { ok: true; data: SystemClipboardCapture } | { ok: false; reason: string }
> {
  if (!navigator.clipboard) {
    return { ok: false, reason: 'Gunakan ⌘V / Ctrl+V untuk menempel langsung ke TempelSleman.' };
  }

  // First try rich clipboard read (supports images + text)
  if ('read' in navigator.clipboard) {
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await item.getType(imageType);
          const imageUrl = await readFileAsDataUrl(blob);
          const dims = await readImageDimensions(imageUrl);
          const ext = imageType.split('/')[1]?.toUpperCase() || 'PNG';
          const timeTag = new Intl.DateTimeFormat('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }).format(new Date());
          return {
            ok: true,
            data: {
              kind: 'image',
              title: `Gambar Clipboard (${ext} · ${timeTag})`,
              imageUrl,
              mimeType: imageType,
              width: dims.width,
              height: dims.height,
              sizeBytes: blob.size,
            },
          };
        }
      }

      for (const item of items) {
        if (item.types.includes('text/plain')) {
          const blob = await item.getType('text/plain');
          const text = await blob.text();
          if (text.trim()) {
            return { ok: true, data: { kind: 'text', text } };
          }
        }
      }
    } catch {
      // Fall through to readText()
    }
  }

  // Fallback to readText
  if ('readText' in navigator.clipboard) {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) {
        return { ok: true, data: { kind: 'text', text } };
      }
      return { ok: false, reason: 'Clipboard sistem saat ini kosong.' };
    } catch {
      return {
        ok: false,
        reason: 'Browser memerlukan tempel manual — tekan ⌘V / Ctrl+V di mana saja untuk menyimpan.',
      };
    }
  }

  return { ok: false, reason: 'Tekan ⌘V / Ctrl+V di jendela ini untuk menyimpan clipboard.' };
}
