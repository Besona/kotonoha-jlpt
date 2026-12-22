import React, { useMemo, useState } from 'react';
import { Flame, Play, Star, Volume2 } from 'lucide-react';
import type { FsrsProgressRecord, VocabEntry } from '../types';
import type { VocabCorpus } from '../lib/vocabStore';
import { formatCircledPitch } from '../lib/pitch';
import { speakJapanese } from '../lib/tts';

interface NotebookViewProps {
  corpus: VocabCorpus;
  progressMap: Map<string, FsrsProgressRecord>;
  onSelectWord: (word: VocabEntry) => void;
  onToggleStar: (word: VocabEntry) => void;
  onStartDrill: (words: VocabEntry[], title: string) => void;
  ttsRate: number;
  ttsVoiceName: string;
}

export const NotebookView: React.FC<NotebookViewProps> = ({
  corpus,
  progressMap,
  onSelectWord,
  onToggleStar,
  onStartDrill,
  ttsRate,
  ttsVoiceName,
}) => {
  const [subTab, setSubTab] = useState<'leeches' | 'starred'>('leeches');

  const leechWords = useMemo(() => {
    const items: Array<{ word: VocabEntry; rec: FsrsProgressRecord }> = [];
    for (const rec of progressMap.values()) {
      if (rec.suspended) continue;
      const totalAgain = Math.max(rec.lapses, rec.againCount ?? 0);
      if (totalAgain >= 1 || (rec.reps >= 2 && rec.difficulty >= 7.2)) {
        const w = corpus.byId.get(rec.wordId);
        if (w) items.push({ word: w, rec });
      }
    }
    return items.sort((a, b) => {
      const aAgain = Math.max(a.rec.lapses, a.rec.againCount ?? 0);
      const bAgain = Math.max(b.rec.lapses, b.rec.againCount ?? 0);
      if (bAgain !== aAgain) return bAgain - aAgain;
      return b.rec.difficulty - a.rec.difficulty;
    });
  }, [corpus.byId, progressMap]);

  const starredWords = useMemo(() => {
    const items: Array<{ word: VocabEntry; rec: FsrsProgressRecord }> = [];
    for (const rec of progressMap.values()) {
      if (rec.starred) {
        const w = corpus.byId.get(rec.wordId);
        if (w) items.push({ word: w, rec });
      }
    }
    return items.sort((a, b) => (b.rec.updatedAt || 0) - (a.rec.updatedAt || 0));
  }, [corpus.byId, progressMap]);

  const activeList = subTab === 'leeches' ? leechWords : starredWords;

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-6">
      {/* Header & Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          className="inline-flex items-center p-1 rounded-xl gap-1"
          style={{ backgroundColor: 'var(--washi-surface-alt)', border: '1px solid var(--washi-border)' }}
        >
          <button
            type="button"
            onClick={() => setSubTab('leeches')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: subTab === 'leeches' ? 'var(--washi-surface)' : 'transparent',
              color: subTab === 'leeches' ? 'var(--shu)' : 'var(--ink-secondary)',
            }}
          >
            <Flame className="w-3.5 h-3.5" />
            <span>易忘难词 ({leechWords.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('starred')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
            style={{
              backgroundColor: subTab === 'starred' ? 'var(--washi-surface)' : 'transparent',
              color: subTab === 'starred' ? 'var(--ochre)' : 'var(--ink-secondary)',
            }}
          >
            <Star className="w-3.5 h-3.5" />
            <span>我的收藏 ({starredWords.length})</span>
          </button>
        </div>

        {activeList.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onStartDrill(
                activeList.slice(0, 30).map((x) => x.word),
                subTab === 'leeches' ? '易忘难词专项突击' : '收藏夹专项复习',
              )
            }
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer hover:opacity-90"
            style={{ backgroundColor: 'var(--ai-btn)', color: '#FCF9F2' }}
          >
            <Play className="w-3.5 h-3.5" />
            <span>专项突击复习 ({Math.min(activeList.length, 30)} 词)</span>
          </button>
        )}
      </div>

      {/* List Body */}
      <div className="washi-card rounded-2xl divide-y overflow-hidden" style={{ borderColor: 'var(--washi-border)' }}>
        {activeList.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <div className="font-jp-serif text-lg font-semibold" style={{ color: 'var(--ink-primary)' }}>
              {subTab === 'leeches' ? '暂无易忘难词' : '收藏夹还是空的'}
            </div>
            <p className="text-xs max-w-sm mx-auto leading-relaxed" style={{ color: 'var(--ink-muted)' }}>
              {subTab === 'leeches'
                ? '当你在背词时对某个单词点了「重来」，或 FSRS 判定它记忆难度较高时，它会自动汇集到这里，方便集中攻克。'
                : '在背词或词库浏览中点击星标（或按 S 键），即可将重点 N1/N2 词汇加入收藏夹。'}
            </p>
          </div>
        ) : (
          activeList.map(({ word: w, rec }) => (
            <div
              key={w.id}
              onClick={() => onSelectWord(w)}
              className="px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer hover:brightness-97"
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
                  {Math.max(rec.lapses, rec.againCount ?? 0) > 0 && (
                    <span
                      className="text-[11px] px-1.5 py-0.5 rounded-md tabular-nums"
                      style={{ backgroundColor: 'var(--ochre-soft)', color: 'var(--ochre)' }}
                    >
                      重来 {Math.max(rec.lapses, rec.againCount ?? 0)} 次
                    </span>
                  )}
                </div>
                <div className="text-xs truncate" style={{ color: 'var(--ink-secondary)' }}>
                  {w.meaning}
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => speakJapanese(w.reading, { rate: ttsRate, voiceName: ttsVoiceName })}
                  className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--ink-muted)' }}
                  title="朗读"
                >
                  <Volume2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleStar(w)}
                  className="p-1.5 rounded-lg cursor-pointer hover:opacity-80"
                  style={{ color: rec.starred ? 'var(--ochre)' : 'var(--ink-muted)' }}
                  title={rec.starred ? '取消收藏' : '收藏'}
                >
                  <Star className="w-4 h-4" fill={rec.starred ? 'currentColor' : 'none'} />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
