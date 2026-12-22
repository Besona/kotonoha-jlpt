import type { BackupPayload, DailyActivityLog, FsrsProgressRecord, UserSettings } from '../types';
import { buildBackupPayload, mergeBackups } from './storage';

const GIST_FILENAME = 'kotonoha-jlpt-sync.json';
const GIST_DESCRIPTION = '言の葉 Kotonoha JLPT N5-N1 背词进度云同步 (FSRS)';

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GistResponse {
  id: string;
  html_url: string;
  files: Record<string, GistFile>;
}

function authHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: 'application/vnd.github+json',
    'Content-Type': 'application/json',
  };
}

async function fetchJsonOrThrow<T>(url: string, init: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (res.status === 401) {
    throw new Error('GitHub Token 无效或已过期，请检查是否包含 gist 权限。');
  }
  if (res.status === 404) {
    throw new Error('未找到指定的 Gist，请留空 Gist ID 让系统自动创建或重新绑定。');
  }
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`GitHub API 请求失败 (HTTP ${res.status})${txt ? `: ${txt.slice(0, 120)}` : ''}`);
  }
  return (await res.json()) as T;
}

async function findExistingGist(token: string): Promise<GistResponse | null> {
  const list = await fetchJsonOrThrow<GistResponse[]>(
    'https://api.github.com/gists?per_page=50',
    { headers: authHeaders(token) },
  );
  for (const g of list) {
    if (g.files && g.files[GIST_FILENAME]) {
      return fetchJsonOrThrow<GistResponse>(`https://api.github.com/gists/${g.id}`, {
        headers: authHeaders(token),
      });
    }
  }
  return null;
}

async function extractPayloadFromGist(gist: GistResponse, token: string): Promise<BackupPayload | null> {
  const file = gist.files?.[GIST_FILENAME];
  if (!file) return null;
  let content = file.content ?? '';
  if (file.truncated && file.raw_url) {
    const rawRes = await fetch(file.raw_url, { headers: { Authorization: `Bearer ${token.trim()}` } });
    if (rawRes.ok) content = await rawRes.text();
  }
  if (!content.trim()) return null;
  try {
    const parsed = JSON.parse(content) as BackupPayload;
    if (parsed && parsed.app === 'kotonoha-jlpt') return parsed;
    return null;
  } catch {
    return null;
  }
}

export interface GistSyncResult {
  gistId: string;
  mergedProgress: Map<string, FsrsProgressRecord>;
  mergedLogs: Map<string, DailyActivityLog>;
  syncedAt: number;
  createdNew: boolean;
}

export async function syncWithGitHubGist(
  settings: UserSettings,
  localProgress: Map<string, FsrsProgressRecord>,
  localLogs: Map<string, DailyActivityLog>,
): Promise<GistSyncResult> {
  const token = settings.gistToken.trim();
  if (!token) {
    throw new Error('请先填写具有 gist 权限的 GitHub Personal Access Token。');
  }

  let gist: GistResponse | null = null;
  let createdNew = false;

  if (settings.gistId.trim()) {
    gist = await fetchJsonOrThrow<GistResponse>(
      `https://api.github.com/gists/${settings.gistId.trim()}`,
      { headers: authHeaders(token) },
    );
  } else {
    gist = await findExistingGist(token);
  }

  let mergedProgress = localProgress;
  let mergedLogs = localLogs;

  if (gist) {
    const remotePayload = await extractPayloadFromGist(gist, token);
    if (remotePayload) {
      const merged = mergeBackups(localProgress, localLogs, remotePayload);
      mergedProgress = merged.mergedProgress;
      mergedLogs = merged.mergedLogs;
    }
  }

  const finalPayload = await buildBackupPayload(settings, mergedProgress, mergedLogs);
  const serialized = JSON.stringify(finalPayload);

  if (!gist) {
    gist = await fetchJsonOrThrow<GistResponse>('https://api.github.com/gists', {
      method: 'POST',
      headers: authHeaders(token),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        public: false,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
    createdNew = true;
  } else {
    gist = await fetchJsonOrThrow<GistResponse>(`https://api.github.com/gists/${gist.id}`, {
      method: 'PATCH',
      headers: authHeaders(token),
      body: JSON.stringify({
        description: GIST_DESCRIPTION,
        files: {
          [GIST_FILENAME]: { content: serialized },
        },
      }),
    });
  }

  return {
    gistId: gist.id,
    mergedProgress,
    mergedLogs,
    syncedAt: Date.now(),
    createdNew,
  };
}
