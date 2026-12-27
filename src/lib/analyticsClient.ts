import { DOWNLOAD_EVENT_LIMITS, DownloadEventPayload } from './analyticsTypes';

function clampString(value: string | undefined, maxLen: number, fallback: string): string {
  const cleaned = (value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

export function trackDownloadEvent(params: {
  fileName: string;
  appVersion?: string;
  sourceAction: string;
}): void {
  if (typeof window === 'undefined') return;

  const timezone = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || '-';
    } catch {
      return '-';
    }
  })();

  const screenResolution =
    typeof window.screen !== 'undefined' && window.screen.width && window.screen.height
      ? `${window.screen.width}x${window.screen.height}`
      : '-';

  const payload: DownloadEventPayload = {
    fileName: clampString(params.fileName, DOWNLOAD_EVENT_LIMITS.fileName, 'TempelSleman.dmg'),
    appVersion: clampString(params.appVersion, DOWNLOAD_EVENT_LIMITS.appVersion, 'v1.1.2'),
    sourceAction: clampString(params.sourceAction, DOWNLOAD_EVENT_LIMITS.sourceAction, 'download_cta'),
    referrer: clampString(document.referrer, 512, ''),
    language: clampString(navigator.language, DOWNLOAD_EVENT_LIMITS.language, 'id-ID'),
    timezone: clampString(timezone, DOWNLOAD_EVENT_LIMITS.timezone, '-'),
    screenResolution: clampString(screenResolution, DOWNLOAD_EVENT_LIMITS.screenResolution, '-'),
  };

  try {
    void fetch('/api/analytics/download', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => {
      // Never block or disrupt user download if telemetry endpoint fails
    });
  } catch {
    // Ignore client network failures silently
  }
}
