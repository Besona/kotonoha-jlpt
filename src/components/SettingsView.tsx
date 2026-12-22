import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  Download,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import {
  JLPT_LEVELS,
  type BackupPayload,
  type JlptLevel,
  type ThemeMode,
  type UserSettings,
} from '../types';
import { getJapaneseVoices, isTtsSupported, speakJapanese } from '../lib/tts';

interface SettingsViewProps {
  settings: UserSettings;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onExportJson: () => Promise<void>;
  onImportJson: (payload: BackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onSyncGist: () => Promise<{ createdNew: boolean; totalRecords: number }>;
  onClearProgress: () => Promise<void>;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  onUpdateSettings,
  onExportJson,
  onImportJson,
  onSyncGist,
  onClearProgress,
}) => {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isTtsSupported()) return;
    const refresh = () => setVoices(getJapaneseVoices());
    refresh();
    window.speechSynthesis.onvoiceschanged = refresh;
    return () => {
      window.speechSynthesis.onvoiceschanged = null;
    };
  }, []);

  const toggleLevel = (lvl: JlptLevel) => {
    const exists = settings.activeLevels.includes(lvl);
    const next = exists
      ? settings.activeLevels.filter((x) => x !== lvl)
      : [...settings.activeLevels, lvl];
    if (next.length === 0) return;
    onUpdateSettings({ activeLevels: next });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as BackupPayload;
      if (!parsed || parsed.app !== 'kotonoha-jlpt' || !Array.isArray(parsed.progress)) {
        throw new Error('文件格式不正确，请选择本应用导出的 JSON 备份文件。');
      }
      await onImportJson(parsed, 'merge');
      setImportMessage(`已成功合并导入 ${parsed.progress.length} 条单词学习记录。`);
    } catch (err) {
      setImportMessage(err instanceof Error ? err.message : '导入失败');
    } finally {
      e.target.value = '';
    }
  };

  const handleGistSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const res = await onSyncGist();
      setSyncMessage({
        kind: 'ok',
        text: `${res.createdNew ? '已创建私密 Gist 并上传' : '双向合并同步完成'}（共 ${res.totalRecords} 条记忆进度）`,
      });
    } catch (err) {
      setSyncMessage({
        kind: 'err',
        text: err instanceof Error ? err.message : '同步失败，请稍后重试',
      });
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-8">
      {/* 1. 每日学习计划 */}
      <section className="washi-card rounded-2xl p-5 space-y-4">
        <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
          学习计划与词书范围
        </h2>

        <div className="space-y-2">
          <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
            启用的 JLPT 词书级别（至少保留一个）
          </label>
          <div className="flex flex-wrap gap-2">
            {JLPT_LEVELS.map((lvl) => {
              const active = settings.activeLevels.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => toggleLevel(lvl)}
                  className="px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer transition-all"
                  style={{
                    backgroundColor: active ? 'var(--ai-btn)' : 'var(--washi-surface-alt)',
                    color: active ? '#FCF9F2' : 'var(--ink-secondary)',
                    border: `1px solid ${active ? 'var(--ai-btn)' : 'var(--washi-border)'}`,
                  }}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
              每日新词目标：<strong className="tabular-nums">{settings.dailyNewLimit} 词</strong>
            </label>
            <input
              type="range"
              min={5}
              max={100}
              step={5}
              value={settings.dailyNewLimit}
              onChange={(e) => onUpdateSettings({ dailyNewLimit: Number(e.target.value) })}
              className="w-full accent-[var(--ai)] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              <span>5</span>
              <span>20（推荐）</span>
              <span>50</span>
              <span>100</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
              每日复习上限
            </label>
            <select
              value={settings.dailyReviewLimit}
              onChange={(e) => onUpdateSettings({ dailyReviewLimit: Number(e.target.value) })}
              className="w-full px-3 py-2 rounded-xl text-sm outline-none"
              style={{
                backgroundColor: 'var(--washi-surface-alt)',
                border: '1px solid var(--washi-border)',
                color: 'var(--ink-primary)',
              }}
            >
              <option value={0}>不设上限（FSRS 推荐，确保按时复习）</option>
              <option value={80}>每天最多 80 词</option>
              <option value={150}>每天最多 150 词</option>
              <option value={300}>每天最多 300 词</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
            新词出场顺序
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['freq', '从低级别到高级别顺序推进（推荐）'],
                ['random', '在已启用级别内每日随机抽取'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => onUpdateSettings({ newWordOrder: id })}
                className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor:
                    settings.newWordOrder === id ? 'var(--ink-primary)' : 'var(--washi-surface-alt)',
                  color:
                    settings.newWordOrder === id ? 'var(--washi-surface)' : 'var(--ink-secondary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 2. 发音与主题外观 */}
      <section className="washi-card rounded-2xl p-5 space-y-4">
        <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
          语音朗读（TTS）与主题外观
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
              日语语音引擎
            </label>
            <div className="flex gap-2">
              <select
                value={settings.ttsVoiceName}
                onChange={(e) => onUpdateSettings({ ttsVoiceName: e.target.value })}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl text-xs outline-none"
                style={{
                  backgroundColor: 'var(--washi-surface-alt)',
                  border: '1px solid var(--washi-border)',
                  color: 'var(--ink-primary)',
                }}
              >
                <option value="">自动选择最佳日语发音人</option>
                {voices.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.lang})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  speakJapanese('日本語の単語を楽しく覚えましょう。', {
                    rate: settings.ttsRate,
                    voiceName: settings.ttsVoiceName,
                  })
                }
                className="px-3 py-2 rounded-xl text-xs font-medium inline-flex items-center gap-1 cursor-pointer hover:opacity-85 shrink-0"
                style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
              >
                <Volume2 className="w-3.5 h-3.5" /> 试听
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
              朗读语速：<strong className="tabular-nums">{settings.ttsRate.toFixed(2)}x</strong>
            </label>
            <div className="flex gap-1.5">
              {[0.75, 0.95, 1.15].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onUpdateSettings({ ttsRate: r })}
                  className="flex-1 py-2 rounded-xl text-xs font-medium cursor-pointer tabular-nums"
                  style={{
                    backgroundColor: settings.ttsRate === r ? 'var(--ai-btn)' : 'var(--washi-surface-alt)',
                    color: settings.ttsRate === r ? '#FCF9F2' : 'var(--ink-secondary)',
                  }}
                >
                  {r === 0.75 ? '慢速 0.75x' : r === 0.95 ? '标准 0.95x' : '进阶 1.15x'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs cursor-pointer" style={{ color: 'var(--ink-primary)' }}>
          <input
            type="checkbox"
            checked={settings.autoPlayOnReveal}
            onChange={(e) => onUpdateSettings({ autoPlayOnReveal: e.target.checked })}
            className="w-4 h-4 accent-[var(--ai)] rounded"
          />
          <span>翻面显示答案时自动朗读单词发音</span>
        </label>

        <div className="pt-2 border-t space-y-2" style={{ borderColor: 'var(--washi-border)' }}>
          <label className="text-xs font-medium block" style={{ color: 'var(--ink-secondary)' }}>
            界面色彩主题
          </label>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['light', '和纸浅色', <Sun key="s" className="w-3.5 h-3.5" />],
                ['dark', '墨夜护眼深色', <Moon key="m" className="w-3.5 h-3.5" />],
                ['system', '跟随系统', null],
              ] as Array<[ThemeMode, string, React.ReactNode]>
            ).map(([mode, label, icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateSettings({ theme: mode })}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                style={{
                  backgroundColor: settings.theme === mode ? 'var(--ink-primary)' : 'var(--washi-surface-alt)',
                  color: settings.theme === mode ? 'var(--washi-surface)' : 'var(--ink-secondary)',
                }}
              >
                {icon}
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 3. 本地备份 & 可选 GitHub Gist 云同步 */}
      <section className="washi-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
            数据备份与跨端云同步
          </h2>
          {settings.lastSyncAt && (
            <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              上次同步：{new Date(settings.lastSyncAt).toLocaleString('zh-CN')}
            </span>
          )}
        </div>

        {/* Local JSON Backup */}
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: 'var(--washi-surface-alt)',
              border: '1px solid var(--washi-border)',
              color: 'var(--ink-primary)',
            }}
          >
            <Download className="w-3.5 h-3.5" /> 导出 JSON 进度备份
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: 'var(--washi-surface-alt)',
              border: '1px solid var(--washi-border)',
              color: 'var(--ink-primary)',
            }}
          >
            <Upload className="w-3.5 h-3.5" /> 导入 JSON 并合并
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={handleFileChange}
          />
        </div>
        {importMessage && (
          <p className="text-xs" style={{ color: 'var(--matcha)' }}>
            {importMessage}
          </p>
        )}

        {/* GitHub Gist Cloud Sync */}
        <div
          className="rounded-xl p-4 space-y-3"
          style={{ backgroundColor: 'var(--washi-surface-alt)', border: '1px solid var(--washi-border)' }}
        >
          <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
            <Cloud className="w-4 h-4" style={{ color: 'var(--ai)' }} />
            <span>可选：GitHub Gist 免费云同步（跨电脑 / 手机）</span>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
            不配置即可纯本地离线使用。若需跨设备同步，可在 GitHub Settings → Developer settings → Personal access tokens (classic) 生成仅勾选{' '}
            <code className="px-1 py-0.5 rounded" style={{ backgroundColor: 'var(--washi-surface)' }}>
              gist
            </code>{' '}
            权限的 Token，保存在本机浏览器中（导出备份不会包含 Token）。
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                GitHub Token（仅需 gist 权限）
              </label>
              <input
                type="password"
                value={settings.gistToken}
                onChange={(e) => onUpdateSettings({ gistToken: e.target.value })}
                placeholder="ghp_xxxxxxxxxxxx"
                className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                style={{
                  backgroundColor: 'var(--washi-surface)',
                  border: '1px solid var(--washi-border)',
                  color: 'var(--ink-primary)',
                }}
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                Gist ID（首次可留空，自动创建私密 Gist）
              </label>
              <input
                type="text"
                value={settings.gistId}
                onChange={(e) => onUpdateSettings({ gistId: e.target.value })}
                placeholder="自动识别或生成"
                className="w-full px-3 py-2 rounded-lg text-xs outline-none"
                style={{
                  backgroundColor: 'var(--washi-surface)',
                  border: '1px solid var(--washi-border)',
                  color: 'var(--ink-primary)',
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            <button
              type="button"
              disabled={syncing || !settings.gistToken.trim()}
              onClick={handleGistSync}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:opacity-90"
              style={{ backgroundColor: 'var(--ai-btn)', color: '#FCF9F2' }}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>{syncing ? '正在双向同步…' : '立即双向同步'}</span>
            </button>
            {syncMessage && (
              <span
                className="text-xs"
                style={{ color: syncMessage.kind === 'ok' ? 'var(--matcha)' : 'var(--shu)' }}
              >
                {syncMessage.text}
              </span>
            )}
          </div>
        </div>

        {/* Reset Zone */}
        <div className="pt-2 border-t flex items-center justify-between flex-wrap gap-2" style={{ borderColor: 'var(--washi-border)' }}>
          <span className="text-xs" style={{ color: 'var(--ink-muted)' }}>
            清空本机学习记录（不可恢复，建议先导出备份）
          </span>
          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs cursor-pointer hover:opacity-85"
              style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
            >
              <Trash2 className="w-3.5 h-3.5" /> 重置学习进度
            </button>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={async () => {
                  await onClearProgress();
                  setConfirmClear(false);
                }}
                className="px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                style={{ backgroundColor: 'var(--shu)', color: '#FCF9F2' }}
              >
                确认清空
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-3 py-1.5 rounded-lg text-xs cursor-pointer"
                style={{ backgroundColor: 'var(--washi-surface-alt)', color: 'var(--ink-secondary)' }}
              >
                取消
              </button>
            </div>
          )}
        </div>
      </section>

      {/* 4. 开源语料致谢 */}
      <section className="px-2 text-[11px] leading-relaxed space-y-1" style={{ color: 'var(--ink-muted)' }}>
        <div className="font-semibold" style={{ color: 'var(--ink-secondary)' }}>
          开源语料与算法致谢
        </div>
        <p>
          词库与中文释义/例句衍生自 <strong>JMdict / jmdict-cn</strong>（CC BY-SA 4.0）与 <strong>Tatoeba</strong>（CC BY 2.0 FR）；东京声调核来自 <strong>Kanjium</strong>（CC BY-SA 4.0）；汉字音训来自 <strong>KANJIDIC2 / kanji-data</strong>（CC BY-SA 4.0）；汉字拼音映射来自 <strong>pinyin-data</strong>（MIT）；记忆调度采用开源 <strong>FSRS (ts-fsrs)</strong> 算法。
        </p>
      </section>
    </div>
  );
};
