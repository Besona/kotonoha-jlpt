import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Ear,
  ExternalLink,
  Eye,
  Lightbulb,
  RotateCcw,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  JLPT_LEVELS,
  type DailyActivityLog,
  type FrontPromptMode,
  type FsrsProgressRecord,
  type JlptLevel,
  type ReviewRating,
  type UserSettings,
  type VocabEntry,
} from '../types';
import type { VocabCorpus } from '../lib/vocabStore';
import { buildProgressiveHints } from '../lib/hints';
import { isLeech, previewIntervals } from '../lib/fsrsEngine';
import { speakJapanese, stopSpeaking } from '../lib/tts';
import { PitchAccentGraph } from './PitchAccentGraph';
import { SmartMnemonicDrawer } from './SmartMnemonicDrawer';

interface StudyViewProps {
  corpus: VocabCorpus;
  queue: VocabEntry[];
  dueLearningCount: number;
  dueReviewCount: number;
  newCardCount: number;
  progressMap: Map<string, FsrsProgressRecord>;
  todayLog: DailyActivityLog | undefined;
  settings: UserSettings;
  canUndo: boolean;
  onRate: (word: VocabEntry, rating: ReviewRating) => void;
  onUndo: () => void;
  onToggleStar: (word: VocabEntry) => void;
  onToggleSuspend: (word: VocabEntry) => void;
  onUpdateSettings: (patch: Partial<UserSettings>) => void;
  onSelectWord: (word: VocabEntry) => void;
  onAddExtraNewCards: (extra: number) => void;
}

const FRONT_MODES: Array<{ id: FrontPromptMode; label: string; short: string; icon: React.ReactNode }> = [
  { id: 'kanji-silent', label: '仅看汉字（防猜读）', short: '仅汉字', icon: <VolumeX className="w-3.5 h-3.5" /> },
  { id: 'kanji-audio', label: '汉字 + 正面播音', short: '字+音', icon: <Volume2 className="w-3.5 h-3.5" /> },
  { id: 'audio-only', label: '纯听音盲背', short: '纯听音', icon: <Ear className="w-3.5 h-3.5" /> },
  { id: 'zh-to-ja', label: '中→日反查', short: '中→日', icon: <Eye className="w-3.5 h-3.5" /> },
];

export const StudyView: React.FC<StudyViewProps> = ({
  corpus,
  queue,
  dueLearningCount,
  dueReviewCount,
  newCardCount,
  progressMap,
  todayLog,
  settings,
  canUndo,
  onRate,
  onUndo,
  onToggleStar,
  onToggleSuspend,
  onUpdateSettings,
  onSelectWord,
  onAddExtraNewCards,
}) => {
  const currentWord = queue[0] ?? null;
  const currentRecord = currentWord ? progressMap.get(currentWord.id) : undefined;

  const [revealed, setRevealed] = useState(false);
  const [hintStep, setHintStep] = useState<0 | 1 | 2>(0);
  const [mnemonicOpen, setMnemonicOpen] = useState(false);
  const [autoReason, setAutoReason] = useState<string | null>(null);
  const [recentAgainIds, setRecentAgainIds] = useState<Set<string>>(() => new Set());

  // Reset card UI state whenever the active word changes
  useEffect(() => {
    stopSpeaking();
    setRevealed(false);
    setHintStep(0);
    setMnemonicOpen(false);
    setAutoReason(null);

    if (!currentWord) return;

    // Front-side auto-audio for kanji-audio and audio-only modes
    if (settings.frontMode === 'kanji-audio' || settings.frontMode === 'audio-only') {
      const timer = window.setTimeout(() => {
        speakJapanese(currentWord.reading, {
          rate: settings.ttsRate,
          voiceName: settings.ttsVoiceName,
        });
      }, 120);
      return () => window.clearTimeout(timer);
    }
  }, [currentWord?.id, settings.frontMode, settings.ttsRate, settings.ttsVoiceName]);

  const handleReveal = useCallback(() => {
    if (!currentWord || revealed) return;
    setRevealed(true);

    // Auto-play audio on reveal (especially critical for kanji-silent & zh-to-ja!)
    if (settings.autoPlayOnReveal) {
      speakJapanese(currentWord.reading, {
        rate: settings.ttsRate,
        voiceName: settings.ttsVoiceName,
      });
    }

    // Auto-open Smart Mnemonic Drawer ONLY if this word has lapses / was clicked Again
    const wasAgainJustNow = recentAgainIds.has(currentWord.id);
    const isStubborn = isLeech(currentRecord);
    if (wasAgainJustNow) {
      setMnemonicOpen(true);
      setAutoReason('刚才重来 · 已自动展开助记');
    } else if (isStubborn) {
      setMnemonicOpen(true);
      setAutoReason('顽固易忘词 · 已自动展开助记');
    }
  }, [
    currentWord,
    currentRecord,
    recentAgainIds,
    revealed,
    settings.autoPlayOnReveal,
    settings.ttsRate,
    settings.ttsVoiceName,
  ]);

  const handleNextHint = useCallback(() => {
    if (!currentWord || revealed) return;
    setHintStep((prev) => (prev < 2 ? ((prev + 1) as 1 | 2) : 2));
  }, [currentWord, revealed]);

  const handleRate = useCallback(
    (rating: ReviewRating) => {
      if (!currentWord || !revealed) return;
      stopSpeaking();
      if (rating === 1) {
        setRecentAgainIds((prev) => {
          const next = new Set(prev);
          next.add(currentWord.id);
          return next;
        });
      } else {
        setRecentAgainIds((prev) => {
          if (!prev.has(currentWord.id)) return prev;
          const next = new Set(prev);
          next.delete(currentWord.id);
          return next;
        });
      }
      // Always reset card UI immediately even if the same word stays at index 0 (e.g. last card in queue)
      setRevealed(false);
      setHintStep(0);
      setMnemonicOpen(false);
      setAutoReason(null);
      onRate(currentWord, rating);
    },
    [currentWord, revealed, onRate],
  );

  // Full desktop keyboard blind-operation support
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === ' ' || key === 'enter') {
        if (!revealed && currentWord) {
          e.preventDefault();
          handleReveal();
        }
      } else if (key === 'h') {
        if (!revealed && currentWord) {
          e.preventDefault();
          handleNextHint();
        }
      } else if (key === 'r' && currentWord) {
        e.preventDefault();
        speakJapanese(currentWord.reading, {
          rate: settings.ttsRate,
          voiceName: settings.ttsVoiceName,
        });
      } else if (key === 'e' && revealed) {
        e.preventDefault();
        setMnemonicOpen((v) => !v);
      } else if (key === 's' && currentWord) {
        e.preventDefault();
        onToggleStar(currentWord);
      } else if (key === 'z' && canUndo) {
        e.preventDefault();
        onUndo();
      } else if (revealed && (key === '1' || key === '2' || key === '3' || key === '4')) {
        e.preventDefault();
        handleRate(Number(key) as ReviewRating);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    canUndo,
    currentWord,
    handleNextHint,
    handleRate,
    handleReveal,
    onToggleStar,
    onUndo,
    revealed,
    settings.ttsRate,
    settings.ttsVoiceName,
  ]);

  const intervals = useMemo(
    () => (currentWord ? previewIntervals(currentRecord) : null),
    [currentWord, currentRecord],
  );

  const hints = useMemo(
    () => (currentWord ? buildProgressiveHints(currentWord, settings.frontMode) : null),
    [currentWord, settings.frontMode],
  );

  const toggleLevel = (lvl: JlptLevel) => {
    const exists = settings.activeLevels.includes(lvl);
    const next = exists
      ? settings.activeLevels.filter((x) => x !== lvl)
      : [...settings.activeLevels, lvl];
    if (next.length === 0) return; // Keep at least one level active
    onUpdateSettings({ activeLevels: next });
  };

  // --- Empty / Daily Goal Complete State ---
  if (!currentWord) {
    const reviewed = todayLog?.reviewed ?? 0;
    const newLearned = todayLog?.newLearned ?? 0;

    return (
      <div className="max-w-2xl mx-auto space-y-5">
        {/* Level Selector Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs mr-1" style={{ color: 'var(--ink-muted)' }}>
              当前词书：
            </span>
            {JLPT_LEVELS.map((lvl) => {
              const active = settings.activeLevels.includes(lvl);
              return (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => toggleLevel(lvl)}
                  className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer transition-all"
                  style={{
                    backgroundColor: active ? 'var(--ai)' : 'var(--washi-surface)',
                    color: active ? '#FCF9F2' : 'var(--ink-secondary)',
                    border: `1px solid ${active ? 'var(--ai)' : 'var(--washi-border)'}`,
                  }}
                >
                  {lvl}
                </button>
              );
            })}
          </div>
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg cursor-pointer hover:opacity-80"
              style={{ backgroundColor: 'var(--washi-surface)', border: '1px solid var(--washi-border)', color: 'var(--ink-secondary)' }}
            >
              <RotateCcw className="w-3.5 h-3.5" /> 撤销上一张
            </button>
          )}
        </div>

        <div className="washi-card rounded-2xl p-8 sm:p-12 text-center space-y-5">
          <div
            className="w-14 h-14 mx-auto rounded-2xl flex items-center justify-center font-jp-serif text-2xl font-semibold"
            style={{ backgroundColor: 'var(--matcha-soft)', color: 'var(--matcha)' }}
          >
            済
          </div>
          <div className="space-y-1.5">
            <h2 className="font-jp-serif text-2xl font-semibold" style={{ color: 'var(--ink-primary)' }}>
              今日计划已全部完成
            </h2>
            <p className="text-sm" style={{ color: 'var(--ink-secondary)' }}>
              今日已完成复习 <strong className="tabular-nums">{reviewed}</strong> 次，新学{' '}
              <strong className="tabular-nums">{newLearned}</strong> 词。FSRS 将在记忆衰减临界点前自动安排下次复习。
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onAddExtraNewCards(10)}
              className="px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-opacity hover:opacity-90"
              style={{ backgroundColor: 'var(--ai-btn)', color: '#FCF9F2' }}
            >
              再加学 10 个新词
            </button>
            <button
              type="button"
              onClick={() => onAddExtraNewCards(25)}
              className="px-4 py-2.5 rounded-xl text-sm font-medium cursor-pointer transition-opacity hover:opacity-85"
              style={{
                backgroundColor: 'var(--washi-surface-alt)',
                border: '1px solid var(--washi-border)',
                color: 'var(--ink-primary)',
              }}
            >
              冲刺加学 25 词
            </button>
          </div>
        </div>
      </div>
    );
  }

  const encodedWord = encodeURIComponent(currentWord.word);

  return (
    <div className="max-w-2xl mx-auto space-y-3.5 pb-4">
      {/* Top Status & Quick Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Queue Counters */}
        <div className="flex items-center gap-2 text-xs tabular-nums">
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium"
            style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
            title="今日待学新词"
          >
            <span>新词</span>
            <span>{newCardCount}</span>
          </span>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium"
            style={{ backgroundColor: 'var(--ochre-soft)', color: 'var(--ochre)' }}
            title="本轮巩固中"
          >
            <span>巩固</span>
            <span>{dueLearningCount}</span>
          </span>
          <span
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg font-medium"
            style={{ backgroundColor: 'var(--matcha-soft)', color: 'var(--matcha)' }}
            title="到期复习"
          >
            <span>复习</span>
            <span>{dueReviewCount}</span>
          </span>
        </div>

        {/* Active Level Quick Toggle */}
        <div className="flex items-center gap-1">
          {JLPT_LEVELS.map((lvl) => {
            const active = settings.activeLevels.includes(lvl);
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => toggleLevel(lvl)}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium cursor-pointer transition-colors"
                style={{
                  backgroundColor: active ? 'var(--ai-btn)' : 'transparent',
                  color: active ? '#FCF9F2' : 'var(--ink-muted)',
                  border: `1px solid ${active ? 'var(--ai-btn)' : 'var(--washi-border)'}`,
                }}
                title={active ? `关闭 ${lvl} 词书` : `开启 ${lvl} 词书`}
              >
                {lvl}
              </button>
            );
          })}
        </div>
      </div>

      {/* Front Recall Mode Switcher */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div
          className="inline-flex items-center p-0.5 rounded-xl gap-0.5 overflow-x-auto max-w-full"
          style={{ backgroundColor: 'var(--washi-surface-alt)', border: '1px solid var(--washi-border)' }}
        >
          {FRONT_MODES.map((m) => {
            const active = settings.frontMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onUpdateSettings({ frontMode: m.id })}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer whitespace-nowrap transition-all"
                style={{
                  backgroundColor: active ? 'var(--washi-surface)' : 'transparent',
                  color: active ? 'var(--ink-primary)' : 'var(--ink-muted)',
                  boxShadow: active ? '0 1px 2px rgba(0,0,0,0.06)' : 'none',
                }}
                title={m.label}
              >
                {m.icon}
                <span className="hidden sm:inline">{m.label}</span>
                <span className="sm:hidden">{m.short}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs cursor-pointer hover:opacity-80"
              style={{ color: 'var(--ink-muted)' }}
              title="撤销上一次评分 (Z)"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">撤销</span>
            </button>
          )}
        </div>
      </div>

      {/* === MAIN WASHI FLASHCARD === */}
      <article className="washi-card rounded-2xl p-5 sm:p-6 transition-all">
        {/* Card Header Bar */}
        <div className="flex items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className="text-xs font-semibold px-2 py-0.5 rounded-md tracking-wider"
              style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
            >
              {currentWord.level}
            </span>
            {currentRecord && Math.max(currentRecord.lapses, currentRecord.againCount ?? 0) >= 1 && (
              <span
                className="text-[11px] font-medium px-2 py-0.5 rounded-md"
                style={{ backgroundColor: 'var(--ochre-soft)', color: 'var(--ochre)' }}
              >
                易忘词 · 重来 {Math.max(currentRecord.lapses, currentRecord.againCount ?? 0)} 次
              </span>
            )}
            {(!currentRecord || currentRecord.state === 0) && (
              <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                新词
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() =>
                speakJapanese(currentWord.reading, {
                  rate: settings.ttsRate,
                  voiceName: settings.ttsVoiceName,
                })
              }
              className="p-2 rounded-lg cursor-pointer transition-colors hover:opacity-80"
              style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
              title="朗读发音 (R)"
              aria-label="朗读发音"
            >
              <Volume2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onToggleStar(currentWord)}
              className="p-2 rounded-lg cursor-pointer transition-colors hover:opacity-80"
              style={{ color: currentRecord?.starred ? 'var(--ochre)' : 'var(--ink-muted)' }}
              title="收藏到难词本 (S)"
              aria-label="收藏单词"
            >
              <Star className="w-4 h-4" fill={currentRecord?.starred ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => onToggleSuspend(currentWord)}
              className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs cursor-pointer transition-colors hover:opacity-80"
              style={{ color: 'var(--ink-muted)' }}
              title="直接标熟（不再进入复习队列）"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span className="hidden sm:inline">标熟</span>
            </button>
          </div>
        </div>

        {/* === CARD FRONT PROMPT AREA === */}
        <div
          className={`text-center ${revealed ? 'py-2' : 'py-8 sm:py-12 cursor-pointer select-none'}`}
          onClick={!revealed ? handleReveal : undefined}
        >
          {!revealed && settings.frontMode === 'audio-only' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  speakJapanese(currentWord.reading, {
                    rate: settings.ttsRate,
                    voiceName: settings.ttsVoiceName,
                  });
                }}
                className="w-20 h-20 mx-auto rounded-full flex items-center justify-center cursor-pointer transition-transform active:scale-95"
                style={{
                  backgroundColor: 'var(--ai-soft)',
                  color: 'var(--ai)',
                  border: '1px solid color-mix(in srgb, var(--ai) 30%, transparent)',
                }}
                title="点击重听 (R)"
              >
                <Volume2 className="w-9 h-9" />
              </button>
              <p className="text-sm" style={{ color: 'var(--ink-muted)' }}>
                纯听音盲背 · 按 <span className="kbd-chip">R</span> 重听，回忆汉字与中文释义
              </p>
            </div>
          ) : !revealed && settings.frontMode === 'zh-to-ja' ? (
            <div className="space-y-3">
              <div className="inline-flex items-center gap-1.5 flex-wrap justify-center">
                {currentWord.pos.map((p) => (
                  <span
                    key={p}
                    className="text-xs px-2 py-0.5 rounded-md"
                    style={{ backgroundColor: 'var(--washi-surface-alt)', color: 'var(--ink-secondary)' }}
                  >
                    {p}
                  </span>
                ))}
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold leading-snug px-2" style={{ color: 'var(--ink-primary)' }}>
                {currentWord.meaning}
              </h1>
              <p className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                请在脑中回忆对应的日语表达、假名读音与声调
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              <h1
                className="font-jp-serif text-4xl sm:text-6xl font-semibold tracking-wider leading-tight break-words"
                style={{ color: 'var(--ink-primary)' }}
              >
                {currentWord.word}
              </h1>
              {revealed && currentWord.altWords && currentWord.altWords.length > 0 && (
                <div className="text-xs" style={{ color: 'var(--ink-muted)' }}>
                  亦作：{currentWord.altWords.join(' / ')}
                </div>
              )}
              {!revealed && (
                <p className="text-xs pt-2" style={{ color: 'var(--ink-muted)' }}>
                  {settings.frontMode === 'kanji-silent'
                    ? '先在心中拼出假名读音与中文含义，再点击卡片或按空格翻面'
                    : '结合读音回忆完整假名与中文释义'}
                </p>
              )}
            </div>
          )}
        </div>

        {/* === FRONT PROGRESSIVE HINTS (Cued Recall via H key) === */}
        {!revealed && hints && (
          <div className="mt-2 space-y-2.5">
            {hintStep >= 1 && (
              <div
                className="rounded-xl px-4 py-3 text-sm animate-gentle-in"
                style={{
                  backgroundColor: 'var(--ochre-soft)',
                  border: '1px solid color-mix(in srgb, var(--ochre) 28%, transparent)',
                }}
              >
                <div className="text-[11px] font-semibold mb-1" style={{ color: 'var(--ochre)' }}>
                  提示 1 · {hints.step1Label}
                </div>
                <div className="font-jp-sans leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
                  {hints.step1Text}
                </div>
              </div>
            )}

            {hintStep >= 2 && (
              <div
                className="rounded-xl px-4 py-2.5 text-sm animate-gentle-in"
                style={{
                  backgroundColor: 'var(--ai-soft)',
                  border: '1px solid color-mix(in srgb, var(--ai) 25%, transparent)',
                }}
              >
                <div className="text-[11px] font-semibold mb-0.5" style={{ color: 'var(--ai)' }}>
                  提示 2 · {hints.step2Label}
                </div>
                <div className="font-jp-sans font-medium tracking-wider" style={{ color: 'var(--ink-primary)' }}>
                  {hints.step2Text}
                </div>
              </div>
            )}

            {/* Front Action Buttons */}
            <div className="pt-3 flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleNextHint}
                disabled={hintStep >= 2}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-3 rounded-xl text-sm font-medium cursor-pointer transition-opacity disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-85"
                style={{
                  backgroundColor: 'var(--washi-surface-alt)',
                  border: '1px solid var(--washi-border)',
                  color: 'var(--ink-secondary)',
                }}
                title="卡壳时逐级获取语境与首假名提示 (H)"
              >
                <Lightbulb className="w-4 h-4" style={{ color: 'var(--ochre)' }} />
                <span>{hintStep === 0 ? '提示' : hintStep === 1 ? '再给线索' : '已全提示'}</span>
                <span className="kbd-chip hidden sm:inline-flex">H</span>
              </button>

              <button
                type="button"
                onClick={handleReveal}
                className="flex-1 inline-flex items-center justify-center gap-2 py-3 px-5 rounded-xl text-sm font-semibold cursor-pointer transition-opacity hover:opacity-92"
                style={{ backgroundColor: 'var(--ai-btn)', color: '#FCF9F2' }}
              >
                <span>显示答案</span>
                <span
                  className="hidden sm:inline-flex text-[11px] px-1.5 py-0.5 rounded"
                  style={{ backgroundColor: 'rgba(255,255,255,0.18)' }}
                >
                  Space
                </span>
              </button>
            </div>
          </div>
        )}

        {/* === CARD BACK (REVEALED STATE — CALM & SILENTLY LAYERED) === */}
        {revealed && (
          <div className="mt-3 pt-4 border-t space-y-3.5 animate-gentle-in" style={{ borderColor: 'var(--washi-border)' }}>
            {/* 1. Pitch Accent Contour + Reading */}
            <div className="flex flex-col items-center justify-center">
              <PitchAccentGraph reading={currentWord.reading} pitch={currentWord.pitch} compact />
            </div>

            {/* 2. POS + Chinese Definitions */}
            <div className="space-y-2 text-center sm:text-left">
              <div className="flex items-center justify-center sm:justify-start gap-1.5 flex-wrap">
                {currentWord.pos.map((p) => (
                  <span
                    key={p}
                    className="text-xs px-2 py-0.5 rounded-md font-medium"
                    style={{ backgroundColor: 'var(--washi-surface-alt)', color: 'var(--ink-secondary)' }}
                  >
                    {p}
                  </span>
                ))}
              </div>
              <div className="text-xl sm:text-2xl font-semibold leading-snug" style={{ color: 'var(--ink-primary)' }}>
                {currentWord.meaning}
              </div>
              {currentWord.senses && currentWord.senses.length > 1 && (
                <ol className="space-y-1 text-sm text-left pt-1" style={{ color: 'var(--ink-secondary)' }}>
                  {currentWord.senses.map((s, idx) => (
                    <li key={idx} className="flex items-baseline gap-2">
                      <span className="text-xs tabular-nums shrink-0" style={{ color: 'var(--ink-muted)' }}>
                        {idx + 1}.
                      </span>
                      <span>{s.zh}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>

            {/* 3. Silent Single-Line Trigger Badges (ONLY when high-value linguistic flag hits!) */}
            {(currentWord.falseFriend || currentWord.pair || currentWord.jukujikun) && (
              <div className="flex flex-wrap gap-2">
                {currentWord.falseFriend && (
                  <button
                    type="button"
                    onClick={() => setMnemonicOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-85 text-left"
                    style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      <strong>日中异义</strong>：指「{currentWord.falseFriend.jaMeaning}」，非「{currentWord.falseFriend.cnTrap}」
                    </span>
                  </button>
                )}

                {currentWord.pair && (
                  <button
                    type="button"
                    onClick={() => {
                      if (currentWord.pair?.id && corpus.byId.get(currentWord.pair.id)) {
                        onSelectWord(corpus.byId.get(currentWord.pair.id)!);
                      } else {
                        setMnemonicOpen(true);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-85"
                    style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
                  >
                    <ArrowLeftRight className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      配对{currentWord.pair.role === 'vi' ? '自动' : '他动'}：
                      <strong className="font-jp-serif">{currentWord.pair.word}</strong>（{currentWord.pair.reading}）
                    </span>
                  </button>
                )}

                {currentWord.jukujikun && (
                  <button
                    type="button"
                    onClick={() => setMnemonicOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs cursor-pointer hover:opacity-85"
                    style={{ backgroundColor: 'var(--ochre-soft)', color: 'var(--ochre)' }}
                  >
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>熟字训 · 整体特殊读音</span>
                  </button>
                )}
              </div>
            )}

            {/* 4. Bilingual Example Sentences */}
            {currentWord.examples && currentWord.examples.length > 0 && (
              <div className="space-y-2 pt-1">
                {currentWord.examples.map((ex, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl p-3.5 flex items-start justify-between gap-2.5"
                    style={{ backgroundColor: 'var(--washi-surface-alt)' }}
                  >
                    <div className="space-y-1 min-w-0">
                      <p className="font-jp-sans text-sm sm:text-[15px] leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
                        {ex.ja}
                      </p>
                      {ex.zh && (
                        <p className="text-xs sm:text-sm leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                          {ex.zh}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        speakJapanese(ex.ja, {
                          rate: settings.ttsRate,
                          voiceName: settings.ttsVoiceName,
                        })
                      }
                      className="p-1.5 rounded-lg shrink-0 cursor-pointer hover:opacity-80"
                      style={{ color: 'var(--ink-muted)' }}
                      title="朗读例句"
                      aria-label="朗读例句"
                    >
                      <Volume2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* 5. Collapsible Smart Mnemonic Drawer (E key / auto-open on Again or Leech) */}
            <SmartMnemonicDrawer
              entry={currentWord}
              corpus={corpus}
              progressMap={progressMap}
              isOpen={mnemonicOpen}
              onToggle={() => setMnemonicOpen((v) => !v)}
              autoOpenedReason={autoReason}
              onSelectWord={onSelectWord}
              ttsRate={settings.ttsRate}
              ttsVoiceName={settings.ttsVoiceName}
            />

            {/* 6. Subtle External Dictionary Row */}
            <div
              className="pt-2 flex items-center justify-end gap-3 text-[11px]"
              style={{ color: 'var(--ink-muted)' }}
            >
              <span>辞书外链：</span>
              <a
                href={`https://www.weblio.jp/content/${encodedWord}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Weblio <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <a
                href={`https://dict.hjenglish.com/jp/jc/${encodedWord}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
                style={{ color: 'var(--ink-secondary)' }}
              >
                沪江小D <ExternalLink className="w-2.5 h-2.5" />
              </a>
              <a
                href={`https://jisho.org/search/${encodedWord}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 hover:underline"
                style={{ color: 'var(--ink-secondary)' }}
              >
                Jisho <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          </div>
        )}
      </article>

      {/* === FSRS 4-GRADE RATING DOCK (sticky above mobile nav / desktop bottom when revealed) === */}
      {revealed && intervals && (
        <div
          className="sticky bottom-16 sm:bottom-3 z-20 pt-1 rounded-2xl"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--washi-bg) 92%, transparent)',
            backdropFilter: 'blur(8px)',
          }}
        >
          <div className="grid grid-cols-4 gap-2 sm:gap-3 animate-gentle-in">
          {(
            [
              {
                rating: 1 as ReviewRating,
                label: '重来',
                sub: intervals[1],
                color: 'var(--shu)',
                bg: 'var(--shu-soft)',
                keyHint: '1',
              },
              {
                rating: 2 as ReviewRating,
                label: '困难',
                sub: intervals[2],
                color: 'var(--ochre)',
                bg: 'var(--ochre-soft)',
                keyHint: '2',
              },
              {
                rating: 3 as ReviewRating,
                label: '良好',
                sub: intervals[3],
                color: 'var(--ai)',
                bg: 'var(--ai-soft)',
                keyHint: '3',
              },
              {
                rating: 4 as ReviewRating,
                label: '简单',
                sub: intervals[4],
                color: 'var(--matcha)',
                bg: 'var(--matcha-soft)',
                keyHint: '4',
              },
            ]
          ).map((btn) => (
            <button
              key={btn.rating}
              type="button"
              onClick={() => handleRate(btn.rating)}
              className="washi-card rounded-xl py-2.5 sm:py-3 px-2 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-transform active:scale-97 hover:brightness-97"
              style={{
                borderColor: `color-mix(in srgb, ${btn.color} 36%, var(--washi-border))`,
              }}
            >
              <div className="flex items-center gap-1.5">
                <span className="text-sm sm:text-base font-semibold" style={{ color: btn.color }}>
                  {btn.label}
                </span>
                <span className="kbd-chip hidden sm:inline-flex">{btn.keyHint}</span>
              </div>
              <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                {btn.sub}
              </span>
            </button>
          ))}
          </div>
        </div>
      )}

      {/* Desktop Keyboard Shortcut Whisper Bar */}
      <div
        className="hidden sm:flex items-center justify-center flex-wrap gap-x-4 gap-y-1 pt-1 text-[11px]"
        style={{ color: 'var(--ink-muted)' }}
      >
        <span>
          <span className="kbd-chip mr-1">Space</span>翻面
        </span>
        <span>
          <span className="kbd-chip mr-1">H</span>渐进提示
        </span>
        <span>
          <span className="kbd-chip mr-1">1</span>–<span className="kbd-chip mx-1">4</span>评分
        </span>
        <span>
          <span className="kbd-chip mr-1">R</span>朗读
        </span>
        <span>
          <span className="kbd-chip mr-1">E</span>巧记锦囊
        </span>
        <span>
          <span className="kbd-chip mr-1">S</span>收藏
        </span>
        <span>
          <span className="kbd-chip mr-1">Z</span>撤销
        </span>
      </div>
    </div>
  );
};
