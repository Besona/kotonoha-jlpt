import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Search,
  Sparkles,
  Star,
  Volume2,
  X,
} from 'lucide-react';
import {
  JLPT_LEVELS,
  type FsrsProgressRecord,
  type JlptLevel,
  type VocabEntry,
} from '../types';
import { normalizeKana, type VocabCorpus } from '../lib/vocabStore';
import { isMastered } from '../lib/fsrsEngine';
import { formatCircledPitch } from '../lib/pitch';
import { speakJapanese } from '../lib/tts';

interface LexiconViewProps {
  corpus: VocabCorpus;
  progressMap: Map<string, FsrsProgressRecord>;
  onSelectWord: (word: VocabEntry) => void;
  onToggleStar: (word: VocabEntry) => void;
  onToggleSuspend: (word: VocabEntry) => void;
  ttsRate: number;
  ttsVoiceName: string;
}

type StatusFilter = 'all' | 'unseen' | 'learning' | 'mastered' | 'suspended';
type FeatureFilter = 'all' | 'falseFriend' | 'pair' | 'jukujikun' | 'affix';

const PAGE_SIZE = 60;

export const LexiconView: React.FC<LexiconViewProps> = ({
  corpus,
  progressMap,
  onSelectWord,
  onToggleStar,
  onToggleSuspend,
  ttsRate,
  ttsVoiceName,
}) => {
  const [query, setQuery] = useState('');
  const [levelFilter, setLevelFilter] = useState<'ALL' | JlptLevel>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [featureFilter, setFeatureFilter] = useState<FeatureFilter>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qKana = q ? normalizeKana(q) : '';

    const source = levelFilter === 'ALL' ? corpus.words : corpus.byLevel[levelFilter];

    return source.filter((w) => {
      // Feature filter
      if (featureFilter === 'falseFriend' && !w.falseFriend) return false;
      if (featureFilter === 'pair' && !w.pair) return false;
      if (featureFilter === 'jukujikun' && !w.jukujikun) return false;
      if (featureFilter === 'affix' && !w.affix) return false;

      // Status filter
      const rec = progressMap.get(w.id);
      if (statusFilter === 'unseen' && rec && (rec.state > 0 || rec.suspended)) return false;
      if (statusFilter === 'learning' && (!rec || rec.suspended || rec.state === 0 || isMastered(rec))) {
        return false;
      }
      if (statusFilter === 'mastered' && !isMastered(rec)) return false;
      if (statusFilter === 'suspended' && !rec?.suspended) return false;

      // Search text
      if (q) {
        const hitWord = w.word.toLowerCase().includes(q);
        const hitReading = normalizeKana(w.reading).includes(qKana);
        const hitMeaning = w.meaning.toLowerCase().includes(q);
        const hitAlt = w.altWords?.some((a) => a.toLowerCase().includes(q));
        if (!hitWord && !hitReading && !hitMeaning && !hitAlt) return false;
      }

      return true;
    });
  }, [corpus, featureFilter, levelFilter, progressMap, query, statusFilter]);

  const displayed = filtered.slice(0, visibleCount);

  const resetPage = () => setVisibleCount(PAGE_SIZE);

  return (
    <div className="max-w-4xl mx-auto space-y-4 pb-6">
      {/* Search & Filter Panel */}
      <div className="washi-card rounded-2xl p-4 sm:p-5 space-y-3.5">
        {/* Search Input */}
        <div className="relative">
          <Search
            className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            style={{ color: 'var(--ink-muted)' }}
          />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              resetPage();
            }}
            placeholder="搜索汉字、假名读音或中文释义（共 7,171 词覆盖 N5–N1）…"
            className="w-full pl-10 pr-9 py-2.5 rounded-xl text-sm outline-none transition-colors"
            style={{
              backgroundColor: 'var(--washi-surface-alt)',
              border: '1px solid var(--washi-border)',
              color: 'var(--ink-primary)',
            }}
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                resetPage();
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-1 cursor-pointer"
              style={{ color: 'var(--ink-muted)' }}
              aria-label="清空搜索"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Level Chips */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              setLevelFilter('ALL');
              resetPage();
            }}
            className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
            style={{
              backgroundColor: levelFilter === 'ALL' ? 'var(--ai-btn)' : 'var(--washi-surface-alt)',
              color: levelFilter === 'ALL' ? '#FCF9F2' : 'var(--ink-secondary)',
            }}
          >
            全部 ({corpus.words.length})
          </button>
          {JLPT_LEVELS.map((lvl) => {
            const active = levelFilter === lvl;
            return (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setLevelFilter(lvl);
                  resetPage();
                }}
                className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer tabular-nums"
                style={{
                  backgroundColor: active ? 'var(--ai-btn)' : 'var(--washi-surface-alt)',
                  color: active ? '#FCF9F2' : 'var(--ink-secondary)',
                }}
              >
                {lvl} ({corpus.byLevel[lvl].length})
              </button>
            );
          })}
        </div>

        {/* Status + Special Linguistic Feature Filters */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t" style={{ borderColor: 'var(--washi-border)' }}>
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['all', '全部状态'],
                ['unseen', '未学'],
                ['learning', '学习中'],
                ['mastered', '已掌握'],
                ['suspended', '已标熟'],
              ] as Array<[StatusFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setStatusFilter(id);
                  resetPage();
                }}
                className="px-2 py-1 rounded-md cursor-pointer transition-colors"
                style={{
                  backgroundColor: statusFilter === id ? 'var(--ink-primary)' : 'transparent',
                  color: statusFilter === id ? 'var(--washi-surface)' : 'var(--ink-muted)',
                }}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                ['all', '不限专题'],
                ['falseFriend', '⚠️ 日中异义'],
                ['pair', '⇄ 自他成对'],
                ['jukujikun', '✦ 熟字训'],
                ['affix', '构词/拟声'],
              ] as Array<[FeatureFilter, string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setFeatureFilter(id);
                  resetPage();
                }}
                className="px-2 py-1 rounded-md cursor-pointer transition-colors"
                style={{
                  backgroundColor: featureFilter === id ? 'var(--shu-soft)' : 'var(--washi-surface-alt)',
                  color: featureFilter === id ? 'var(--shu)' : 'var(--ink-secondary)',
                }}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Result Count */}
      <div className="flex items-center justify-between px-1 text-xs" style={{ color: 'var(--ink-muted)' }}>
        <span className="tabular-nums">匹配到 {filtered.length.toLocaleString()} 个词条</span>
        <span>点击任意词条查看声调折线、例句与巧记锦囊</span>
      </div>

      {/* Word List */}
      <div className="washi-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--washi-border)' }}>
        {displayed.length === 0 ? (
          <div className="p-10 text-center text-sm" style={{ color: 'var(--ink-muted)' }}>
            没有找到符合条件的词条，请尝试更换关键词或筛选条件。
          </div>
        ) : (
          displayed.map((w) => {
            const rec = progressMap.get(w.id);
            const mastered = isMastered(rec);
            return (
              <div
                key={w.id}
                onClick={() => onSelectWord(w)}
                className="px-4 py-3 flex items-center justify-between gap-3 cursor-pointer transition-colors hover:brightness-97"
                style={{ borderColor: 'var(--washi-border)' }}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span
                      className="text-[11px] font-semibold px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
                    >
                      {w.level}
                    </span>
                    <span className="font-jp-serif text-lg font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {w.word}
                    </span>
                    <span className="text-xs font-jp-sans" style={{ color: 'var(--ink-secondary)' }}>
                      {w.reading}
                    </span>
                    {w.pitch && w.pitch.length > 0 && (
                      <span className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                        {formatCircledPitch(w.pitch[0])}
                      </span>
                    )}
                    {w.falseFriend && (
                      <span title="日中同形异义防雷" style={{ color: 'var(--shu)' }}>
                        <AlertTriangle className="w-3.5 h-3.5 inline" />
                      </span>
                    )}
                    {w.pair && (
                      <span title={`配对${w.pair.role === 'vi' ? '自动' : '他动'}: ${w.pair.word}`} style={{ color: 'var(--ai)' }}>
                        <ArrowLeftRight className="w-3.5 h-3.5 inline" />
                      </span>
                    )}
                    {w.jukujikun && (
                      <span title="熟字训 / 特殊读音" style={{ color: 'var(--ochre)' }}>
                        <Sparkles className="w-3.5 h-3.5 inline" />
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span style={{ color: 'var(--ink-muted)' }}>[{w.pos[0]}]</span>
                    <span className="truncate" style={{ color: 'var(--ink-secondary)' }}>
                      {w.meaning}
                    </span>
                  </div>
                </div>

                {/* Quick Actions */}
                <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                  {mastered && (
                    <span
                      className="hidden sm:inline-flex text-[11px] px-1.5 py-0.5 rounded-md font-medium mr-1"
                      style={{ backgroundColor: 'var(--matcha-soft)', color: 'var(--matcha)' }}
                    >
                      {rec?.suspended ? '已标熟' : '已掌握'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => speakJapanese(w.reading, { rate: ttsRate, voiceName: ttsVoiceName })}
                    className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                    style={{ color: 'var(--ink-muted)' }}
                    title="朗读发音"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleStar(w)}
                    className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                    style={{ color: rec?.starred ? 'var(--ochre)' : 'var(--ink-muted)' }}
                    title="收藏"
                  >
                    <Star className="w-4 h-4" fill={rec?.starred ? 'currentColor' : 'none'} />
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleSuspend(w)}
                    className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                    style={{ color: rec?.suspended ? 'var(--matcha)' : 'var(--ink-muted)' }}
                    title={rec?.suspended ? '取消标熟' : '标熟（跳过复习）'}
                  >
                    <CheckCircle2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Load More */}
      {visibleCount < filtered.length && (
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
            className="px-5 py-2 rounded-xl text-xs font-medium cursor-pointer hover:opacity-85"
            style={{
              backgroundColor: 'var(--washi-surface)',
              border: '1px solid var(--washi-border)',
              color: 'var(--ink-primary)',
            }}
          >
            加载更多（剩余 {(filtered.length - visibleCount).toLocaleString()} 词）
          </button>
        </div>
      )}
    </div>
  );
};
