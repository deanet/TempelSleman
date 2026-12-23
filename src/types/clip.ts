export type ClipType = 'text' | 'link' | 'image' | 'code' | 'color';

export type ClipCategoryFilter = 'all' | 'text' | 'link' | 'image' | 'code_color' | 'pinned';

export type SortMode = 'recent' | 'frequent';

export type ViewMode = 'workspace' | 'compact';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface ClipItem {
  id: string;
  hash: string;
  type: ClipType;
  /** Primary text, URL, code snippet, color string, or image filename/title */
  content: string;
  /** Normalized single-line preview for ultra-fast list rendering */
  preview: string;
  /** Pre-lowercased searchable string */
  searchIndex: string;
  /** Data URL or local asset URL for image clips */
  imageUrl?: string;
  /** MIME type for image clips */
  mimeType?: string;
  /** Image dimensions */
  width?: number;
  height?: number;
  /** Byte size for image or UTF-8 text length */
  sizeBytes: number;
  /** Domain hostname for link clips */
  domain?: string;
  /** Normalized hex color string for color clips */
  colorHex?: string;
  /** Optional short note / source tag */
  sourceLabel?: string;
  pinned: boolean;
  copyCount: number;
  createdAt: number;
  lastCopiedAt: number;
}

export interface AppSettings {
  maxHistory: number;
  autoCaptureOnFocus: boolean;
  moveToTopOnCopy: boolean;
  plainTextDefault: boolean;
  ignoreDuplicates: boolean;
  theme: ThemePreference;
  viewMode: ViewMode;
}

export interface MatchRange {
  start: number;
  end: number;
}

export interface ScoredClip {
  item: ClipItem;
  score: number;
  ranges: MatchRange[];
}
