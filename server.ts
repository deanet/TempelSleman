import express, { type Request, type Response } from 'express';
import fs from 'fs';
import net from 'net';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { addDoc, collection, getFirestore, serverTimestamp } from 'firebase/firestore';
import { DOWNLOAD_EVENT_LIMITS, type DeviceType } from './src/lib/analyticsTypes.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load Firebase client config (non-secret public web config provisioned by Firebase)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8')) as {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  firestoreDatabaseId: string;
  storageBucket?: string;
  messagingSenderId?: string;
};

const firebaseApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const firestoreDb = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

// Sliding-window in-memory rate limiter per IP (25 requests / 60s)
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = 25;
const rateBuckets = new Map<string, number[]>();

function isRateLimited(ipKey: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const existing = rateBuckets.get(ipKey) ?? [];
  const recent = existing.filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_REQUESTS) {
    rateBuckets.set(ipKey, recent);
    return true;
  }
  recent.push(now);
  rateBuckets.set(ipKey, recent);

  // Prune stale buckets occasionally to bound memory
  if (rateBuckets.size > 2000) {
    for (const [key, timestamps] of rateBuckets.entries()) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        rateBuckets.delete(key);
      } else {
        rateBuckets.set(key, kept);
      }
    }
  }
  return false;
}

function sanitizeText(value: unknown, maxLen: number, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function normalizeIp(raw: string): string {
  let candidate = raw.trim();
  if (!candidate) return '';
  // Strip IPv6 brackets and optional port (e.g. [::1]:1234 or 1.2.3.4:5678)
  if (candidate.startsWith('[')) {
    const endBracket = candidate.indexOf(']');
    if (endBracket > 1) {
      candidate = candidate.slice(1, endBracket);
    }
  } else if (candidate.includes('.') && candidate.includes(':') && !candidate.startsWith('::ffff:')) {
    candidate = candidate.split(':')[0];
  }
  if (candidate.toLowerCase().startsWith('::ffff:')) {
    candidate = candidate.slice(7);
  }
  return net.isIP(candidate) ? candidate : '';
}

function extractClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    for (const part of xff.split(',')) {
      const parsed = normalizeIp(part);
      if (parsed) return parsed;
    }
  } else if (Array.isArray(xff)) {
    for (const entry of xff) {
      for (const part of entry.split(',')) {
        const parsed = normalizeIp(part);
        if (parsed) return parsed;
      }
    }
  }

  const singleHeaders = ['cf-connecting-ip', 'x-real-ip', 'true-client-ip'] as const;
  for (const headerName of singleHeaders) {
    const val = req.headers[headerName];
    if (typeof val === 'string') {
      const parsed = normalizeIp(val);
      if (parsed) return parsed;
    }
  }

  const fallback = normalizeIp(req.ip ?? req.socket.remoteAddress ?? '');
  return fallback || 'Tidak diketahui';
}

function isPrivateOrReservedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 0) return true;

  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }

  const lower = ip.toLowerCase();
  if (lower === '::1' || lower === '::') return true;
  if (lower.startsWith('fc') || lower.startsWith('fd')) return true;
  if (lower.startsWith('fe8') || lower.startsWith('fe9') || lower.startsWith('fea') || lower.startsWith('feb')) {
    return true;
  }
  return false;
}

interface GeoIpInfo {
  country: string;
  countryCode: string;
  region: string;
  city: string;
  isp: string;
}

const DEFAULT_GEO: GeoIpInfo = {
  country: 'Tidak diketahui',
  countryCode: 'XX',
  region: '-',
  city: '-',
  isp: '-',
};

const GEO_CACHE_TTL_MS = 15 * 60_000;
const geoCache = new Map<string, { expiresAt: number; data: GeoIpInfo }>();

async function lookupGeoIp(ip: string): Promise<GeoIpInfo> {
  if (isPrivateOrReservedIp(ip)) {
    return {
      country: 'Jaringan Lokal',
      countryCode: 'LO',
      region: '-',
      city: '-',
      isp: 'Localhost / Private Network',
    };
  }

  const now = Date.now();
  const cached = geoCache.get(ip);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  try {
    // Allowlisted HTTPS GeoIP provider; IP is strictly validated via net.isIP and public-range check
    const targetUrl = `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,country,country_code,region,city,connection`;
    const res = await fetch(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(2200),
    });

    if (!res.ok) return DEFAULT_GEO;
    const json = (await res.json()) as {
      success?: boolean;
      country?: string;
      country_code?: string;
      region?: string;
      city?: string;
      connection?: { isp?: string; org?: string };
    };

    if (!json || json.success === false) return DEFAULT_GEO;

    const data: GeoIpInfo = {
      country: sanitizeText(json.country, DOWNLOAD_EVENT_LIMITS.country, 'Tidak diketahui'),
      countryCode: sanitizeText(
        json.country_code?.toUpperCase(),
        DOWNLOAD_EVENT_LIMITS.countryCode,
        'XX'
      ),
      region: sanitizeText(json.region, DOWNLOAD_EVENT_LIMITS.region, '-'),
      city: sanitizeText(json.city, DOWNLOAD_EVENT_LIMITS.city, '-'),
      isp: sanitizeText(json.connection?.isp || json.connection?.org, DOWNLOAD_EVENT_LIMITS.isp, '-'),
    };

    if (geoCache.size > 500) {
      geoCache.clear();
    }
    geoCache.set(ip, { expiresAt: now + GEO_CACHE_TTL_MS, data });
    return data;
  } catch {
    return DEFAULT_GEO;
  }
}

interface ParsedUserAgent {
  browserName: string;
  browserVersion: string;
  osName: string;
  osVersion: string;
  deviceType: DeviceType;
}

function parseUserAgent(uaRaw: string): ParsedUserAgent {
  const ua = uaRaw || '';

  const isBot = /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|curl\/|wget\/|python-requests|headlesschrome|lighthouse/i.test(
    ua
  );

  let deviceType: DeviceType = 'Desktop';
  if (isBot) {
    deviceType = 'Bot';
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|blackberry|opera mini|mobile/i.test(ua)) {
    deviceType = 'Mobile';
  }

  let osName = 'Lainnya';
  let osVersion = '-';

  const iosMatch = ua.match(/(?:iPhone OS|CPU OS|CPU iPhone OS)\s+([\d_]+)/i);
  const macMatch = ua.match(/Mac OS X\s+([\d_]+)/i);
  const winMatch = ua.match(/Windows NT\s+([\d.]+)/i);
  const androidMatch = ua.match(/Android\s+([\d.]+)/i);
  const crosMatch = ua.match(/CrOS\s+\S+\s+([\d.]+)/i);

  if (iosMatch) {
    osName = /iPad/i.test(ua) ? 'iPadOS' : 'iOS';
    osVersion = iosMatch[1].replace(/_/g, '.');
  } else if (androidMatch) {
    osName = 'Android';
    osVersion = androidMatch[1];
  } else if (macMatch) {
    osName = 'macOS';
    osVersion = macMatch[1].replace(/_/g, '.');
  } else if (winMatch) {
    osName = 'Windows';
    const nt = winMatch[1];
    osVersion =
      nt === '10.0'
        ? '10/11'
        : nt === '6.3'
          ? '8.1'
          : nt === '6.2'
            ? '8'
            : nt === '6.1'
              ? '7'
              : nt;
  } else if (crosMatch) {
    osName = 'ChromeOS';
    osVersion = crosMatch[1];
  } else if (/Linux/i.test(ua)) {
    osName = 'Linux';
  } else if (isBot) {
    osName = 'Bot';
  }

  let browserName = 'Lainnya';
  let browserVersion = '-';

  const browserMatchers: Array<{ name: string; regex: RegExp }> = [
    { name: 'Edge', regex: /Edg(?:A|iOS)?\/([\d.]+)/i },
    { name: 'Opera', regex: /(?:OPR|Opera)\/([\d.]+)/i },
    { name: 'Vivaldi', regex: /Vivaldi\/([\d.]+)/i },
    { name: 'Samsung Internet', regex: /SamsungBrowser\/([\d.]+)/i },
    { name: 'Firefox', regex: /(?:Firefox|FxiOS)\/([\d.]+)/i },
    { name: 'Chrome', regex: /(?:Chrome|CriOS)\/([\d.]+)/i },
    { name: 'Safari', regex: /Version\/([\d.]+).*Safari\//i },
    { name: 'Safari', regex: /Safari\/([\d.]+)/i },
    { name: 'curl', regex: /curl\/([\d.]+)/i },
  ];

  for (const matcher of browserMatchers) {
    const match = ua.match(matcher.regex);
    if (match) {
      browserName = matcher.name;
      browserVersion = match[1].split('.').slice(0, 2).join('.');
      break;
    }
  }

  return {
    browserName: sanitizeText(browserName, DOWNLOAD_EVENT_LIMITS.browserName, 'Lainnya'),
    browserVersion: sanitizeText(browserVersion, DOWNLOAD_EVENT_LIMITS.browserVersion, '-'),
    osName: sanitizeText(osName, DOWNLOAD_EVENT_LIMITS.osName, 'Lainnya'),
    osVersion: sanitizeText(osVersion, DOWNLOAD_EVENT_LIMITS.osVersion, '-'),
    deviceType,
  };
}

function validateReferrerHostname(rawReferrer: unknown, requestHost: string | undefined): string {
  if (typeof rawReferrer !== 'string' || !rawReferrer.trim()) return 'Langsung';
  const trimmed = rawReferrer.trim();
  if (trimmed.length > 1024) return 'Langsung';

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return 'Langsung';
    }
    const hostname = parsed.hostname.toLowerCase();
    if (!hostname) return 'Langsung';

    const currentHost = (requestHost ?? '').split(':')[0].toLowerCase();
    if (currentHost && hostname === currentHost) {
      return 'Langsung';
    }
    return sanitizeText(hostname, DOWNLOAD_EVENT_LIMITS.referrer, 'Langsung');
  } catch {
    return 'Langsung';
  }
}

function parseAcceptLanguage(headerVal: unknown): string {
  if (typeof headerVal !== 'string' || !headerVal.trim()) return 'id-ID';
  const first = headerVal.split(',')[0]?.split(';')[0]?.trim();
  return sanitizeText(first, DOWNLOAD_EVENT_LIMITS.language, 'id-ID');
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '8kb' }));

  // Ensure private admin route always carries strict noindex/nofollow headers
  app.use(['/ngadimin', '/ngadimin/*'], (_req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    next();
  });

  // Server-side download analytics ingestion endpoint
  app.post('/api/analytics/download', async (req: Request, res: Response) => {
    const ip = extractClientIp(req);
    if (isRateLimited(ip)) {
      res.status(429).json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi nanti.' });
      return;
    }

    const body =
      req.body && typeof req.body === 'object' && !Array.isArray(req.body)
        ? (req.body as Record<string, unknown>)
        : {};

    const fileName = sanitizeText(body.fileName, DOWNLOAD_EVENT_LIMITS.fileName, 'TempelSleman.dmg');
    const appVersion = sanitizeText(body.appVersion, DOWNLOAD_EVENT_LIMITS.appVersion, 'v1.1.2');
    const sourceAction = sanitizeText(body.sourceAction, DOWNLOAD_EVENT_LIMITS.sourceAction, 'download_cta');

    const rawReferrer =
      typeof body.referrer === 'string' && body.referrer.trim()
        ? body.referrer
        : typeof req.headers.referer === 'string'
          ? req.headers.referer
          : '';
    const referrer = validateReferrerHostname(rawReferrer, req.get('host'));

    const language = sanitizeText(
      body.language,
      DOWNLOAD_EVENT_LIMITS.language,
      parseAcceptLanguage(req.headers['accept-language'])
    );
    const timezone = sanitizeText(body.timezone, DOWNLOAD_EVENT_LIMITS.timezone, '-');
    const screenResolution = sanitizeText(
      body.screenResolution,
      DOWNLOAD_EVENT_LIMITS.screenResolution,
      '-'
    );

    const uaHeader = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
    const uaInfo = parseUserAgent(uaHeader);
    const geoInfo = await lookupGeoIp(ip);

    const docPayload = {
      fileName,
      appVersion,
      sourceAction,
      ip: sanitizeText(ip, DOWNLOAD_EVENT_LIMITS.ip, 'Tidak diketahui'),
      country: geoInfo.country,
      countryCode: geoInfo.countryCode,
      region: geoInfo.region,
      city: geoInfo.city,
      isp: geoInfo.isp,
      browserName: uaInfo.browserName,
      browserVersion: uaInfo.browserVersion,
      osName: uaInfo.osName,
      osVersion: uaInfo.osVersion,
      deviceType: uaInfo.deviceType,
      referrer,
      language,
      timezone,
      screenResolution,
      createdAt: serverTimestamp(),
    };

    try {
      const ref = await addDoc(collection(firestoreDb, 'download_events'), docPayload);
      res.status(201).json({ ok: true, id: ref.id });
    } catch (err) {
      console.error('Failed to persist download analytics event to Firestore:', err);
      res.status(500).json({ ok: false, error: 'Gagal mencatat analitik unduhan.' });
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TempelSleman server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
