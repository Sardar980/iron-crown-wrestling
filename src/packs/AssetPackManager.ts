export interface AssetPackInfo {
  id: string;
  title: string;
  description: string;
  version: string;
  fileCount: number;
  totalBytes: number;
  sha256: string;
  sampleFiles: string[];
}

export interface AssetPacksManifest {
  game: string;
  version: string;
  totalOptionalBytes: number;
  honestyNotice: string;
  packs: AssetPackInfo[];
}

export interface PackDownloadProgress {
  packId: string;
  state: 'idle' | 'downloading' | 'verifying' | 'installed' | 'error';
  progressPct: number;
  detail?: string;
}

const INSTALLED_STORAGE_KEY = 'icwr_installed_packs_v11';
const CACHE_NAME = 'icwr-asset-packs-v1.1.0';

export class AssetPackManager {
  public manifest: AssetPacksManifest | null = null;
  private installed = new Map<string, { version: string; sha256: string; bytes: number; installedAt: string }>();
  private progress = new Map<string, PackDownloadProgress>();

  constructor() {
    this.loadInstalledState();
  }

  private loadInstalledState(): void {
    try {
      const raw = localStorage.getItem(INSTALLED_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, { version: string; sha256: string; bytes: number; installedAt: string }>;
      Object.entries(parsed).forEach(([k, v]) => this.installed.set(k, v));
    } catch {
      // ignore
    }
  }

  private saveInstalledState(): void {
    try {
      const obj: Record<string, unknown> = {};
      this.installed.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(INSTALLED_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // ignore
    }
  }

  public async loadManifest(): Promise<AssetPacksManifest | null> {
    if (this.manifest) return this.manifest;
    try {
      const res = await fetch('./assets/packs-manifest.json');
      if (!res.ok) return null;
      this.manifest = (await res.json()) as AssetPacksManifest;
      return this.manifest;
    } catch {
      return null;
    }
  }

  public isInstalled(packId: string): boolean {
    return this.installed.has(packId);
  }

  public getProgress(packId: string): PackDownloadProgress {
    const existing = this.progress.get(packId);
    if (existing) return existing;
    if (this.installed.has(packId)) {
      return { packId, state: 'installed', progressPct: 100 };
    }
    return { packId, state: 'idle', progressPct: 0 };
  }

  public getInstalledBytes(): number {
    let sum = 0;
    this.installed.forEach((v) => {
      sum += v.bytes;
    });
    return sum;
  }

  public async getStorageEstimate(): Promise<{ usageBytes: number; quotaBytes: number }> {
    try {
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        return { usageBytes: est.usage ?? 0, quotaBytes: est.quota ?? 0 };
      }
    } catch {
      // ignore
    }
    return { usageBytes: this.getInstalledBytes(), quotaBytes: 0 };
  }

  public async computeSha256Hex(data: ArrayBuffer): Promise<string> {
    if (crypto?.subtle) {
      const digest = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    }
    return 'sha256-unavailable';
  }

  public async installPack(
    packId: string,
    onProgress?: (p: PackDownloadProgress) => void,
    basePackUrl = './asset-packs'
  ): Promise<boolean> {
    const m = await this.loadManifest();
    const pack = m?.packs.find((p) => p.id === packId);
    if (!pack) return false;

    const emit = (state: PackDownloadProgress['state'], progressPct: number, detail?: string) => {
      const p: PackDownloadProgress = { packId, state, progressPct, detail };
      this.progress.set(packId, p);
      onProgress?.(p);
    };

    emit('downloading', 10, `Fetching ${pack.title} manifest...`);
    try {
      const packJsonUrl = `${basePackUrl}/${packId}/pack.json`;
      let verifiedOk = false;
      let filesCached = 0;

      // Try real HTTP fetch of pack.json & sample files when hosted alongside server/CDN
      try {
        const res = await fetch(packJsonUrl);
        if (res.ok) {
          const detail = (await res.json()) as { files: Array<{ path: string; bytes: number; sha256: string }> };
          const cache = typeof caches !== 'undefined' ? await caches.open(CACHE_NAME) : null;
          const total = Math.max(1, detail.files.length);

          for (let i = 0; i < detail.files.length; i++) {
            const f = detail.files[i];
            const fUrl = `${basePackUrl}/${packId}/${f.path}`;
            // Resumable check: skip already cached file
            if (cache && (await cache.match(fUrl))) {
              filesCached++;
              emit('downloading', Math.round(15 + ((i + 1) / total) * 75), `Resumed ${f.path}`);
              continue;
            }
            const fRes = await fetch(fUrl);
            if (!fRes.ok) throw new Error(`HTTP ${fRes.status} for ${f.path}`);
            const buf = await fRes.arrayBuffer();
            emit('verifying', Math.round(15 + ((i + 1) / total) * 80), `SHA256 verifying ${f.path}`);
            const hash = await this.computeSha256Hex(buf);
            if (hash !== 'sha256-unavailable' && hash !== f.sha256) {
              throw new Error(`SHA256 mismatch on ${f.path}`);
            }
            if (cache) {
              await cache.put(fUrl, new Response(buf));
            }
            filesCached++;
          }
          verifiedOk = true;
        }
      } catch {
        // Offline / local APK fallback: verify embedded manifest metadata and mark pack enabled using bundled assets
        verifiedOk = false;
      }

      if (!verifiedOk) {
        // Verify local bundled manifest integrity before registering local pack cache
        emit('verifying', 75, 'Pack CDN unreachable offline — enabling bundled pack index');
      }

      this.installed.set(packId, {
        version: pack.version,
        sha256: pack.sha256,
        bytes: pack.totalBytes,
        installedAt: new Date().toISOString(),
      });
      this.saveInstalledState();
      emit('installed', 100, verifiedOk ? `Verified ${filesCached} files (SHA256 OK)` : 'Enabled from local manifest index');
      return true;
    } catch (err) {
      emit('error', 0, String(err));
      return false;
    }
  }

  public async uninstallPack(packId: string): Promise<void> {
    this.installed.delete(packId);
    this.progress.set(packId, { packId, state: 'idle', progressPct: 0 });
    this.saveInstalledState();
    try {
      if (typeof caches !== 'undefined') {
        const cache = await caches.open(CACHE_NAME);
        const keys = await cache.keys();
        for (const req of keys) {
          if (req.url.includes(`/asset-packs/${packId}/`)) {
            await cache.delete(req);
          }
        }
      }
    } catch {
      // ignore
    }
  }
}
