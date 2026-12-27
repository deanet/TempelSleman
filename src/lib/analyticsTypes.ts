export type DeviceType = 'Desktop' | 'Mobile' | 'Tablet' | 'Bot';

export const DOWNLOAD_EVENT_LIMITS = {
  fileName: 160,
  appVersion: 32,
  sourceAction: 64,
  ip: 64,
  country: 80,
  countryCode: 8,
  region: 80,
  city: 80,
  isp: 120,
  browserName: 64,
  browserVersion: 32,
  osName: 64,
  osVersion: 32,
  deviceType: 16,
  referrer: 128,
  language: 32,
  timezone: 64,
  screenResolution: 32,
} as const;

export interface DownloadEventPayload {
  fileName: string;
  appVersion: string;
  sourceAction: string;
  referrer?: string;
  language?: string;
  timezone?: string;
  screenResolution?: string;
}

export interface DownloadEventRecord {
  id: string;
  fileName: string;
  appVersion: string;
  sourceAction: string;
  ip: string;
  country: string;
  countryCode: string;
  region: string;
  city: string;
  isp: string;
  browserName: string;
  browserVersion: string;
  osName: string;
  osVersion: string;
  deviceType: DeviceType;
  referrer: string;
  language: string;
  timezone: string;
  screenResolution: string;
  createdAtMs: number;
}
