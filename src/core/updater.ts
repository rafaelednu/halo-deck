import { isTauri, platform } from './platform.ts';
import type { UpdateInfo } from './types.ts';

const REPO_LATEST_RELEASE_API = 'https://api.github.com/repos/rafaelednu/halo-deck/releases/latest';
const FALLBACK_VERSION = '0.6.0';

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

function normalizeSemver(version: string): [number, number, number] {
  const clean = version.trim().replace(/^v/i, '').split('-')[0];
  const parts = clean.split('.').map((p) => parseInt(p, 10) || 0);
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const a = normalizeSemver(latest);
  const b = normalizeSemver(current);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return false;
}

export async function getCurrentAppVersion(): Promise<string> {
  if (isTauri) {
    try {
      const { getVersion } = await import('@tauri-apps/api/app');
      return await getVersion();
    } catch {
      return FALLBACK_VERSION;
    }
  }
  return FALLBACK_VERSION;
}

export async function checkForUpdates(): Promise<UpdateInfo> {
  const currentVersion = await getCurrentAppVersion();
  const resp = await platform.httpFetch(REPO_LATEST_RELEASE_API, {
    headers: {
      Accept: 'application/vnd.github+json',
    },
  });

  if (!resp.ok) {
    throw new Error(`GitHub API devolvió HTTP ${resp.status}`);
  }

  const data = (await resp.json()) as GitHubReleaseResponse;
  const rawTag = (data.tag_name ?? currentVersion).replace(/^v/i, '');
  const assets = Array.isArray(data.assets) ? data.assets : [];
  const exeAsset = assets.find((a) => (a.name ?? '').toLowerCase().endsWith('-setup.exe'));

  return {
    currentVersion,
    latestVersion: rawTag,
    releaseUrl: data.html_url ?? 'https://github.com/rafaelednu/halo-deck/releases',
    downloadUrl: exeAsset?.browser_download_url ?? null,
    fileName: exeAsset?.name ?? null,
    notes: data.body ?? '',
    publishedAt: data.published_at ?? '',
    hasUpdate: isNewerVersion(rawTag, currentVersion),
  };
}

export async function downloadAndInstallUpdate(
  info: UpdateInfo,
  onStatus?: (msg: string) => void
): Promise<void> {
  if (!isTauri || !info.downloadUrl || !info.fileName) {
    await platform.launchTarget(info.releaseUrl);
    return;
  }

  onStatus?.(`Descargando ${info.fileName}...`);
  const resp = await platform.httpFetch(info.downloadUrl);
  if (!resp.ok) {
    throw new Error(`No se pudo descargar el instalador (HTTP ${resp.status})`);
  }

  const buffer = await resp.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buffer));
  onStatus?.('Iniciando instalador de actualización...');
  await platform.windows.saveAndRunInstaller(info.fileName, bytes);
}
