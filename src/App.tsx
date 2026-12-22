import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  BookMarked,
  BookOpen,
  Flame,
  Moon,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type BackupPayload,
  type DailyActivityLog,
  type FsrsProgressRecord,
  type ReviewRating,
  type UserSettings,
  type VocabEntry,
} from './types';
import { loadVocabCorpus, type VocabCorpus } from './lib/vocabStore';
import {
  buildBackupPayload,
  clearAllProgress,
  deleteProgress,
  getLocalDateKey,
  loadAllDailyLogs,
  loadAllProgress,
  loadSettings,
  mergeBackups,
  putDailyLog,
  putProgress,
  replaceAllData,
  saveSettings,
} from './lib/storage';
import { applyFsrsReview, buildStudyQueue } from './lib/fsrsEngine';
import { syncWithGitHubGist } from './lib/gistSync';
import { StudyView } from './components/StudyView';
import { LexiconView } from './components/LexiconView';
import { NotebookView } from './components/NotebookView';
import { StatsView } from './components/StatsView';
import { SettingsView } from './components/SettingsView';
import { WordDetailModal } from './components/WordDetailModal';

type NavTab = 'study' | 'lexicon' | 'notebook' | 'stats' | 'settings';

interface UndoEntry {
  wordId: string;
  prevRecord: FsrsProgressRecord | undefined;
  dateKey: string;
  prevLog: DailyActivityLog | undefined;
}

export default function App() {
  const [corpus, setCorpus] = useState<VocabCorpus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [progressMap, setProgressMap] = useState<Map<string, FsrsProgressRecord>>(() => new Map());
  const [dailyLogsMap, setDailyLogsMap] = useState<Map<string, DailyActivityLog>>(() => new Map());
  const [hydrated, setHydrated] = useState(false);

  const [tab, setTab] = useState<NavTab>('study');
  const [selectedWord, setSelectedWord] = useState<VocabEntry | null>(null);

  // Reset scroll to top on tab switch
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  }, [tab]);
  const [undoStack, setUndoStack] = useState<UndoEntry[]>([]);
  const [extraNewAllowance, setExtraNewAllowance] = useState(0);

  // Optional focused drill session launched from Notebook
  const [drillSession, setDrillSession] = useState<{ title: string; queue: VocabEntry[] } | null>(
    null,
  );

  // Hydrate corpus + IndexedDB in parallel
  useEffect(() => {
    let active = true;
    Promise.all([loadVocabCorpus(), loadSettings(), loadAllProgress(), loadAllDailyLogs()])
      .then(([loadedCorpus, loadedSettings, loadedProgress, loadedLogs]) => {
        if (!active) return;
        setCorpus(loadedCorpus);
        setSettings(loadedSettings);
        setProgressMap(loadedProgress);
        setDailyLogsMap(loadedLogs);
        setHydrated(true);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : '加载词库数据失败');
      });
    return () => {
      active = false;
    };
  }, []);

  // Apply light/dark theme to <html>
  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark =
        settings.theme === 'dark' ||
        (settings.theme === 'system' &&
          window.matchMedia('(prefers-color-scheme: dark)').matches);
      root.classList.toggle('dark', dark);
    };
    apply();
    if (settings.theme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [settings.theme]);

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveSettings(next).catch(() => {});
      return next;
    });
  }, []);

  const todayKey = getLocalDateKey();
  const todayLog = dailyLogsMap.get(todayKey);

  // Compute FSRS study queue
  const studyQueueSummary = useMemo(() => {
    if (!corpus) {
      return {
        dueLearning: [],
        dueReview: [],
        newCards: [],
        queue: [],
        remainingNewAllowance: 0,
      };
    }
    const effectiveSettings: UserSettings = {
      ...settings,
      dailyNewLimit: settings.dailyNewLimit + extraNewAllowance,
    };
    return buildStudyQueue(corpus.words, progressMap, effectiveSettings, todayLog);
  }, [corpus, extraNewAllowance, progressMap, settings, todayLog]);

  const handleRate = useCallback(
    (word: VocabEntry, rating: ReviewRating) => {
      const now = new Date();
      const dateKey = getLocalDateKey(now);
      const prevRecord = progressMap.get(word.id);
      const prevLog = dailyLogsMap.get(dateKey);

      const { nextRecord, wasNew, wasAgain } = applyFsrsReview(word, prevRecord, rating, now);

      // Push undo snapshot
      setUndoStack((stack) => [
        ...stack.slice(-29),
        {
          wordId: word.id,
          prevRecord: prevRecord ? { ...prevRecord } : undefined,
          dateKey,
          prevLog: prevLog ? { ...prevLog } : undefined,
        },
      ]);

      // Update progress map & IndexedDB
      setProgressMap((prev) => {
        const next = new Map(prev);
        next.set(word.id, nextRecord);
        return next;
      });
      putProgress(nextRecord).catch(() => {});

      // Update daily activity log
      const nextLog: DailyActivityLog = {
        date: dateKey,
        reviewed: (prevLog?.reviewed ?? 0) + 1,
        newLearned: (prevLog?.newLearned ?? 0) + (wasNew ? 1 : 0),
        againCount: (prevLog?.againCount ?? 0) + (wasAgain ? 1 : 0),
        goodOrEasy: (prevLog?.goodOrEasy ?? 0) + (rating >= 3 ? 1 : 0),
        updatedAt: Date.now(),
      };
      setDailyLogsMap((prev) => {
        const next = new Map(prev);
        next.set(dateKey, nextLog);
        return next;
      });
      putDailyLog(nextLog).catch(() => {});

      // If currently in focused notebook drill, advance or re-queue on Again
      setDrillSession((curr) => {
        if (!curr) return null;
        const rest = curr.queue.slice(1);
        const updated = rating === 1 ? [...rest, word] : rest;
        return updated.length > 0 ? { ...curr, queue: updated } : null;
      });
    },
    [dailyLogsMap, progressMap],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((stack) => {
      if (stack.length === 0) return stack;
      const last = stack[stack.length - 1];

      setProgressMap((prev) => {
        const next = new Map(prev);
        if (last.prevRecord) {
          next.set(last.wordId, last.prevRecord);
          putProgress(last.prevRecord).catch(() => {});
        } else {
          next.delete(last.wordId);
          deleteProgress(last.wordId).catch(() => {});
        }
        return next;
      });

      setDailyLogsMap((prev) => {
        const next = new Map(prev);
        if (last.prevLog) {
          next.set(last.dateKey, last.prevLog);
          putDailyLog(last.prevLog).catch(() => {});
        } else {
          const emptyLog: DailyActivityLog = {
            date: last.dateKey,
            reviewed: 0,
            newLearned: 0,
            againCount: 0,
            goodOrEasy: 0,
            updatedAt: Date.now(),
          };
          next.set(last.dateKey, emptyLog);
          putDailyLog(emptyLog).catch(() => {});
        }
        return next;
      });

      return stack.slice(0, -1);
    });
  }, []);

  const ensureRecord = (word: VocabEntry, existing: FsrsProgressRecord | undefined): FsrsProgressRecord => {
    if (existing) return { ...existing };
    return {
      wordId: word.id,
      level: word.level,
      due: new Date().toISOString(),
      stability: 0,
      difficulty: 0,
      elapsed_days: 0,
      scheduled_days: 0,
      learning_steps: 0,
      reps: 0,
      lapses: 0,
      state: 0,
      suspended: false,
      starred: false,
      updatedAt: Date.now(),
    };
  };

  const handleToggleStar = useCallback((word: VocabEntry) => {
    setProgressMap((prev) => {
      const next = new Map(prev);
      const base = ensureRecord(word, next.get(word.id));
      const updated: FsrsProgressRecord = {
        ...base,
        starred: !base.starred,
        updatedAt: Date.now(),
      };
      next.set(word.id, updated);
      putProgress(updated).catch(() => {});
      return next;
    });
  }, []);

  const handleToggleSuspend = useCallback((word: VocabEntry) => {
    setProgressMap((prev) => {
      const next = new Map(prev);
      const base = ensureRecord(word, next.get(word.id));
      const updated: FsrsProgressRecord = {
        ...base,
        suspended: !base.suspended,
        updatedAt: Date.now(),
      };
      next.set(word.id, updated);
      putProgress(updated).catch(() => {});
      return next;
    });
  }, []);

  const handleExportJson = useCallback(async () => {
    const payload = await buildBackupPayload(settings, progressMap, dailyLogsMap);
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `kotonoha-backup-${getLocalDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }, [dailyLogsMap, progressMap, settings]);

  const handleImportJson = useCallback(
    async (payload: BackupPayload, mode: 'merge' | 'replace') => {
      let nextProgress: Map<string, FsrsProgressRecord>;
      let nextLogs: Map<string, DailyActivityLog>;

      if (mode === 'merge') {
        const merged = mergeBackups(progressMap, dailyLogsMap, payload);
        nextProgress = merged.mergedProgress;
        nextLogs = merged.mergedLogs;
      } else {
        nextProgress = new Map(payload.progress.map((p) => [p.wordId, p]));
        nextLogs = new Map(payload.dailyLogs.map((l) => [l.date, l]));
      }

      await replaceAllData(nextProgress, nextLogs);
      setProgressMap(nextProgress);
      setDailyLogsMap(nextLogs);
    },
    [dailyLogsMap, progressMap],
  );

  const handleSyncGist = useCallback(async () => {
    const result = await syncWithGitHubGist(settings, progressMap, dailyLogsMap);
    await replaceAllData(result.mergedProgress, result.mergedLogs);
    setProgressMap(result.mergedProgress);
    setDailyLogsMap(result.mergedLogs);
    handleUpdateSettings({ gistId: result.gistId, lastSyncAt: result.syncedAt });
    return { createdNew: result.createdNew, totalRecords: result.mergedProgress.size };
  }, [dailyLogsMap, handleUpdateSettings, progressMap, settings]);

  const handleClearProgress = useCallback(async () => {
    await clearAllProgress();
    setProgressMap(new Map());
    setDailyLogsMap(new Map());
    setUndoStack([]);
    setDrillSession(null);
  }, []);

  const toggleQuickTheme = () => {
    const isDark = document.documentElement.classList.contains('dark');
    handleUpdateSettings({ theme: isDark ? 'light' : 'dark' });
  };

  // Loading & Error screens
  if (loadError) {
    return (
      <div className="min-h-dvh flex items-center justify-center p-6">
        <div className="washi-card rounded-2xl p-6 max-w-md text-center space-y-3">
          <div className="font-jp-serif text-xl font-semibold" style={{ color: 'var(--shu)' }}>
            词库加载失败
          </div>
          <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
            style={{ backgroundColor: 'var(--ai)', color: '#FCF9F2' }}
          >
            重新加载
          </button>
        </div>
      </div>
    );
  }

  if (!corpus || !hydrated) {
    return (
      <div className="min-h-dvh flex flex-col items-center justify-center p-6 gap-4">
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center font-jp-serif text-2xl font-semibold animate-pulse"
          style={{
            backgroundColor: 'var(--washi-surface)',
            border: '1px solid var(--washi-border)',
            color: 'var(--shu)',
          }}
        >
          言
        </div>
        <div className="text-xs tracking-widest" style={{ color: 'var(--ink-muted)' }}>
          正在展开 N5–N1 和纸词卷…
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: NavTab; label: string; icon: React.ReactNode; badge?: number }> = [
    {
      id: 'study',
      label: '背词',
      icon: <BookOpen className="w-4 h-4" />,
      badge: studyQueueSummary.queue.length > 0 ? studyQueueSummary.queue.length : undefined,
    },
    { id: 'lexicon', label: '词库', icon: <BookMarked className="w-4 h-4" /> },
    { id: 'notebook', label: '难词本', icon: <Flame className="w-4 h-4" /> },
    { id: 'stats', label: '统计', icon: <BarChart3 className="w-4 h-4" /> },
    { id: 'settings', label: '设置', icon: <Settings className="w-4 h-4" /> },
  ];

  const isDarkNow =
    settings.theme === 'dark' ||
    (settings.theme === 'system' &&
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-color-scheme: dark)').matches);

  return (
    <div className="min-h-dvh flex flex-col">
      {/* === TOP HEADER === */}
      <header
        className="sticky top-0 z-30 backdrop-blur-md border-b"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--washi-bg) 88%, transparent)',
          borderColor: 'var(--washi-border)',
        }}
      >
        <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between gap-4">
          {/* Brand Seal */}
          <button
            type="button"
            onClick={() => {
              setDrillSession(null);
              setTab('study');
            }}
            className="flex items-center gap-2.5 cursor-pointer group"
          >
            <span
              className="w-8 h-8 rounded-lg flex items-center justify-center font-jp-serif text-base font-bold transition-transform group-hover:scale-105"
              style={{
                backgroundColor: 'var(--shu)',
                color: '#FCF9F2',
              }}
            >
              言
            </span>
            <div className="text-left leading-tight">
              <div className="font-jp-serif text-base font-semibold tracking-wider" style={{ color: 'var(--ink-primary)' }}>
                言の葉
              </div>
              <div className="text-[10px] tracking-widest uppercase" style={{ color: 'var(--ink-muted)' }}>
                JLPT N5–N1 · FSRS
              </div>
            </div>
          </button>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden sm:flex items-center gap-1" aria-label="主导航">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer transition-all"
                  style={{
                    backgroundColor: active ? 'var(--washi-surface)' : 'transparent',
                    color: active ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                    border: `1px solid ${active ? 'var(--washi-border)' : 'transparent'}`,
                  }}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {item.badge !== undefined && (
                    <span
                      className="text-[10px] px-1.5 py-0.2 rounded-full tabular-nums font-semibold"
                      style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right Utilities */}
          <div className="flex items-center gap-2">
            <span className="hidden md:inline text-xs tabular-nums" style={{ color: 'var(--ink-muted)' }}>
              今日已刷 {todayLog?.reviewed ?? 0}
            </span>
            <button
              type="button"
              onClick={toggleQuickTheme}
              className="p-2 rounded-xl cursor-pointer transition-colors hover:opacity-80"
              style={{
                backgroundColor: 'var(--washi-surface)',
                border: '1px solid var(--washi-border)',
                color: 'var(--ink-secondary)',
              }}
              title={isDarkNow ? '切换到和纸浅色模式' : '切换到墨夜护眼深色模式'}
              aria-label="切换浅色/深色主题"
            >
              {isDarkNow ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </header>

      {/* === MAIN CONTENT === */}
      <main className="flex-1 w-full max-w-5xl mx-auto px-4 pt-5 pb-24 sm:pb-10">
        {/* Focused Drill Banner */}
        {tab === 'study' && drillSession && (
          <div
            className="max-w-2xl mx-auto mb-3.5 px-4 py-2.5 rounded-xl flex items-center justify-between gap-2 text-xs"
            style={{
              backgroundColor: 'var(--shu-soft)',
              border: '1px solid color-mix(in srgb, var(--shu) 28%, transparent)',
              color: 'var(--shu)',
            }}
          >
            <span className="font-semibold">
              专项模式：{drillSession.title}（剩余 {drillSession.queue.length} 词）
            </span>
            <button
              type="button"
              onClick={() => setDrillSession(null)}
              className="inline-flex items-center gap-1 font-medium cursor-pointer hover:underline"
            >
              <X className="w-3.5 h-3.5" /> 退出返回常规计划
            </button>
          </div>
        )}

        {tab === 'study' && (
          <StudyView
            corpus={corpus}
            queue={drillSession ? drillSession.queue : studyQueueSummary.queue}
            dueLearningCount={drillSession ? 0 : studyQueueSummary.dueLearning.length}
            dueReviewCount={drillSession ? drillSession.queue.length : studyQueueSummary.dueReview.length}
            newCardCount={drillSession ? 0 : studyQueueSummary.newCards.length}
            progressMap={progressMap}
            todayLog={todayLog}
            settings={settings}
            canUndo={undoStack.length > 0}
            onRate={handleRate}
            onUndo={handleUndo}
            onToggleStar={handleToggleStar}
            onToggleSuspend={handleToggleSuspend}
            onUpdateSettings={handleUpdateSettings}
            onSelectWord={setSelectedWord}
            onAddExtraNewCards={(n) => setExtraNewAllowance((c) => c + n)}
          />
        )}

        {tab === 'lexicon' && (
          <LexiconView
            corpus={corpus}
            progressMap={progressMap}
            onSelectWord={setSelectedWord}
            onToggleStar={handleToggleStar}
            onToggleSuspend={handleToggleSuspend}
            ttsRate={settings.ttsRate}
            ttsVoiceName={settings.ttsVoiceName}
          />
        )}

        {tab === 'notebook' && (
          <NotebookView
            corpus={corpus}
            progressMap={progressMap}
            onSelectWord={setSelectedWord}
            onToggleStar={handleToggleStar}
            onStartDrill={(words, title) => {
              setDrillSession({ title, queue: words });
              setTab('study');
            }}
            ttsRate={settings.ttsRate}
            ttsVoiceName={settings.ttsVoiceName}
          />
        )}

        {tab === 'stats' && (
          <StatsView
            corpus={corpus}
            progressMap={progressMap}
            dailyLogsMap={dailyLogsMap}
          />
        )}

        {tab === 'settings' && (
          <SettingsView
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            onExportJson={handleExportJson}
            onImportJson={handleImportJson}
            onSyncGist={handleSyncGist}
            onClearProgress={handleClearProgress}
          />
        )}
      </main>

      {/* === MOBILE BOTTOM NAVIGATION BAR === */}
      <nav
        className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t backdrop-blur-md pb-safe"
        style={{
          backgroundColor: 'color-mix(in srgb, var(--washi-surface) 94%, transparent)',
          borderColor: 'var(--washi-border)',
        }}
        aria-label="移动端导航"
      >
        <div className="grid grid-cols-5 h-14">
          {navItems.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium cursor-pointer relative"
                style={{ color: active ? 'var(--shu)' : 'var(--ink-muted)' }}
              >
                {item.icon}
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className="absolute top-1.5 right-3 min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold flex items-center justify-center tabular-nums"
                    style={{ backgroundColor: 'var(--shu)', color: '#FCF9F2' }}
                  >
                    {item.badge > 99 ? '99+' : item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>

      {/* === WORD DETAIL PREVIEW MODAL === */}
      <WordDetailModal
        entry={selectedWord}
        corpus={corpus}
        progressMap={progressMap}
        onClose={() => setSelectedWord(null)}
        onSelectWord={setSelectedWord}
        onToggleStar={handleToggleStar}
        onToggleSuspend={handleToggleSuspend}
        ttsRate={settings.ttsRate}
        ttsVoiceName={settings.ttsVoiceName}
      />
    </div>
  );
}
