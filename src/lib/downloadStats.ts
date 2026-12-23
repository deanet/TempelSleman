/**
 * Live download counter for TempelSleman macOS releases.
 * Reads real `download_count` and `.dmg` file size from GitHub Releases API,
 * with optimistic click tracking and localStorage caching so the counter works
 * seamlessly even before the first GitHub Release is published or offline.
 */

const GITHUB_RELEASES_API =
  'https://api.github.com/repos/dgprasetya/tempelsleman/releases?per_page=30';
const STORAGE_KEY = 'tempelsleman_download_stats_v1';
const STATS_EVENT = 'tempelsleman:download-stats-updated';

export interface DownloadStats {
  count: number;
  fileSizeLabel: string | null;
  latestTag: string | null;
  source: 'github' | 'local';
}

interface StoredStats {
  githubCount: number;
  localClicks: number;
  fileSizeBytes: number | null;
  latestTag: string | null;
  fetchedAt: number;
}

interface GitHubAsset {
  name?: string;
  size?: number;
  download_count?: number;
}

interface GitHubRelease {
  tag_name?: string;
  draft?: boolean;
  assets?: GitHubAsset[];
}

export function formatFileSizeId(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${mb.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} MB`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${kb.toLocaleString('id-ID')} KB`;
}

function readStored(): StoredStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredStats>;
      return {
        githubCount: typeof parsed.githubCount === 'number' ? parsed.githubCount : 0,
        localClicks: typeof parsed.localClicks === 'number' ? parsed.localClicks : 0,
        fileSizeBytes: typeof parsed.fileSizeBytes === 'number' ? parsed.fileSizeBytes : null,
        latestTag: typeof parsed.latestTag === 'string' ? parsed.latestTag : null,
        fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : 0,
      };
    }
  } catch {
    // Ignore storage access errors
  }
  return {
    githubCount: 0,
    localClicks: 0,
    fileSizeBytes: null,
    latestTag: null,
    fetchedAt: 0,
  };
}

function writeStored(next: StoredStats): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  window.dispatchEvent(new CustomEvent(STATS_EVENT));
}

export function getCachedDownloadStats(): DownloadStats {
  const s = readStored();
  return {
    count: Math.max(s.githubCount, s.localClicks),
    fileSizeLabel: s.fileSizeBytes ? formatFileSizeId(s.fileSizeBytes) : null,
    latestTag: s.latestTag,
    source: s.githubCount > 0 ? 'github' : 'local',
  };
}

export function recordDownloadClick(): DownloadStats {
  const s = readStored();
  const nextCount = Math.max(s.githubCount, s.localClicks) + 1;
  const updated: StoredStats = {
    ...s,
    localClicks: nextCount,
  };
  writeStored(updated);
  return getCachedDownloadStats();
}

export async function refreshGitHubDownloadStats(): Promise<DownloadStats> {
  const current = readStored();
  try {
    const res = await fetch(GITHUB_RELEASES_API, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!res.ok) {
      return getCachedDownloadStats();
    }
    const releases = (await res.json()) as GitHubRelease[];
    if (!Array.isArray(releases) || releases.length === 0) {
      return getCachedDownloadStats();
    }

    let totalDownloads = 0;
    let latestDmgSize: number | null = null;
    let latestTag: string | null = null;

    for (const rel of releases) {
      if (rel.draft) continue;
      if (!latestTag && rel.tag_name) {
        latestTag = rel.tag_name;
      }
      const assets = Array.isArray(rel.assets) ? rel.assets : [];
      const dmgAssets = assets.filter((a) => a.name?.toLowerCase().endsWith('.dmg'));
      const countedAssets = dmgAssets.length > 0 ? dmgAssets : assets;

      for (const asset of countedAssets) {
        totalDownloads += typeof asset.download_count === 'number' ? asset.download_count : 0;
        if (latestDmgSize === null && asset.name?.toLowerCase().endsWith('.dmg') && asset.size) {
          latestDmgSize = asset.size;
        }
      }
    }

    const updated: StoredStats = {
      githubCount: totalDownloads,
      localClicks: Math.max(current.localClicks, totalDownloads),
      fileSizeBytes: latestDmgSize ?? current.fileSizeBytes,
      latestTag: latestTag ?? current.latestTag,
      fetchedAt: Date.now(),
    };
    writeStored(updated);
  } catch {
    // Keep cached stats silently if offline or rate-limited
  }

  return getCachedDownloadStats();
}

export function subscribeDownloadStats(listener: (stats: DownloadStats) => void): () => void {
  const handler = () => listener(getCachedDownloadStats());
  window.addEventListener(STATS_EVENT, handler);
  return () => window.removeEventListener(STATS_EVENT, handler);
}
