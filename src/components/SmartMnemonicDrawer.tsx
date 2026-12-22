import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Layers,
  Sparkles,
  Volume2,
} from 'lucide-react';
import type { FsrsProgressRecord, VocabEntry } from '../types';
import { getHomophones, getKanjiFamily, type VocabCorpus } from '../lib/vocabStore';
import { speakJapanese } from '../lib/tts';

interface SmartMnemonicDrawerProps {
  entry: VocabEntry;
  corpus: VocabCorpus;
  progressMap: Map<string, FsrsProgressRecord>;
  isOpen: boolean;
  onToggle: () => void;
  autoOpenedReason?: string | null;
  onSelectWord: (word: VocabEntry) => void;
  ttsRate: number;
  ttsVoiceName: string;
}

export const SmartMnemonicDrawer: React.FC<SmartMnemonicDrawerProps> = ({
  entry,
  corpus,
  progressMap,
  isOpen,
  onToggle,
  autoOpenedReason,
  onSelectWord,
  ttsRate,
  ttsVoiceName,
}) => {
  const [selectedKanji, setSelectedKanji] = useState<string | null>(
    entry.kanjiChars?.[0] ?? null,
  );

  // Keep selectedKanji synced when entry changes
  React.useEffect(() => {
    setSelectedKanji(entry.kanjiChars?.[0] ?? null);
  }, [entry.id, entry.kanjiChars]);

  const knownSet = useMemo(() => {
    const set = new Set<string>();
    for (const [id, rec] of progressMap.entries()) {
      if (rec.state > 0 || rec.suspended) set.add(id);
    }
    return set;
  }, [progressMap]);

  const homophones = useMemo(() => getHomophones(corpus, entry, 6), [corpus, entry]);

  const kanjiItems = useMemo(() => {
    if (!entry.kanjiChars || entry.kanjiChars.length === 0) return [];
    return entry.kanjiChars
      .map((ch) => corpus.kanjiMap[ch])
      .filter((k): k is NonNullable<typeof k> => Boolean(k));
  }, [corpus.kanjiMap, entry.kanjiChars]);

  const activeKanjiFamily = useMemo(() => {
    if (!selectedKanji) return [];
    return getKanjiFamily(corpus, selectedKanji, entry.id, knownSet, 8);
  }, [corpus, selectedKanji, entry.id, knownSet]);

  const hasAnyDeepInsight =
    kanjiItems.length > 0 ||
    Boolean(entry.falseFriend) ||
    Boolean(entry.pair) ||
    Boolean(entry.affix) ||
    Boolean(entry.jukujikun) ||
    homophones.length > 0;

  if (!hasAnyDeepInsight) return null;

  // Compact summary tags shown on the collapsed toggle bar
  const previewTags: string[] = [];
  if (kanjiItems.length > 0) previewTags.push(`汉字拆解(${kanjiItems.length})`);
  if (entry.pair) previewTags.push('自他成对');
  if (entry.affix) previewTags.push(entry.affix.kind === 'onomatopoeia' ? '拟声规律' : '构词拆解');
  if (entry.falseFriend) previewTags.push('日中防雷');
  if (homophones.length > 0) previewTags.push(`同音辨析(${homophones.length})`);

  const activeKanjiInfo = selectedKanji ? corpus.kanjiMap[selectedKanji] : undefined;

  return (
    <div
      className="mt-4 rounded-xl transition-colors"
      style={{
        backgroundColor: 'var(--washi-surface-alt)',
        border: '1px solid var(--washi-border)',
      }}
    >
      {/* Toggle Header */}
      <button
        type="button"
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer rounded-xl transition-opacity hover:opacity-85"
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <Sparkles className="w-4 h-4 shrink-0" style={{ color: 'var(--ai)' }} />
          <span className="text-xs font-semibold tracking-wide" style={{ color: 'var(--ink-primary)' }}>
            巧记锦囊
          </span>
          {autoOpenedReason && isOpen && (
            <span
              className="text-[11px] px-1.5 py-0.5 rounded-md font-medium"
              style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
            >
              {autoOpenedReason}
            </span>
          )}
          {!isOpen && (
            <span className="text-xs truncate" style={{ color: 'var(--ink-muted)' }}>
              {previewTags.join(' · ')}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <span className="kbd-chip hidden sm:inline-flex">E</span>
          {isOpen ? (
            <ChevronUp className="w-4 h-4" style={{ color: 'var(--ink-muted)' }} />
          ) : (
            <ChevronDown className="w-4 h-4" style={{ color: 'var(--ink-muted)' }} />
          )}
        </div>
      </button>

      {/* Expandable Body */}
      {isOpen && (
        <div
          className="px-3.5 pb-3.5 pt-1 space-y-3.5 border-t animate-gentle-in"
          style={{ borderColor: 'var(--washi-border)' }}
        >
          {/* 1. 日中同形异义防雷 */}
          {entry.falseFriend && (
            <div
              className="rounded-lg p-3 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--shu-soft)',
                border: '1px solid color-mix(in srgb, var(--shu) 25%, transparent)',
              }}
            >
              <div className="flex items-center gap-1.5 font-semibold mb-1" style={{ color: 'var(--shu)' }}>
                <AlertTriangle className="w-3.5 h-3.5" />
                <span>日中同形异义防雷</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 mb-1.5">
                <div style={{ color: 'var(--ink-primary)' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>日语实际指：</span>
                  <strong>{entry.falseFriend.jaMeaning}</strong>
                </div>
                <div style={{ color: 'var(--ink-primary)' }}>
                  <span style={{ color: 'var(--ink-muted)' }}>中文易误解：</span>
                  <span className="line-through opacity-75">{entry.falseFriend.cnTrap}</span>
                </div>
              </div>
              <p style={{ color: 'var(--ink-secondary)' }}>{entry.falseFriend.tip}</p>
            </div>
          )}

          {/* 2. 熟字训提醒 */}
          {entry.jukujikun && (
            <div
              className="rounded-lg px-3 py-2 text-xs leading-relaxed"
              style={{
                backgroundColor: 'var(--ochre-soft)',
                color: 'var(--ink-primary)',
              }}
            >
              <span className="font-semibold" style={{ color: 'var(--ochre)' }}>
                ✦ 熟字训 / 特殊读音：
              </span>
              此词读音「{entry.reading}」属于整体约定俗成（或当て字），无法按单个汉字常规音训拼出，建议结合语音整体记忆。
            </div>
          )}

          {/* 3. 自他动词成对 + 构词词缀 / 拟声规律 */}
          {(entry.pair || entry.affix) && (
            <div className="space-y-2">
              {entry.pair && (
                <div
                  className="rounded-lg p-2.5 flex items-center justify-between gap-2"
                  style={{
                    backgroundColor: 'var(--washi-surface)',
                    border: '1px solid var(--washi-border)',
                  }}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-medium mb-0.5" style={{ color: 'var(--ai)' }}>
                      <ArrowLeftRight className="w-3.5 h-3.5" />
                      <span>
                        自他动词成对 · 本词为{entry.transitivity === 'vi' ? '自动词（状态自然发生）' : '他动词（人为施加动作）'}
                      </span>
                    </div>
                    <div className="flex items-baseline gap-2 flex-wrap">
                      <span
                        className="text-[11px] px-1.5 py-0.5 rounded font-medium"
                        style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
                      >
                        配对{entry.pair.role === 'vi' ? '自动' : '他动'}
                      </span>
                      <span className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
                        {entry.pair.word}
                      </span>
                      <span className="text-xs" style={{ color: 'var(--ink-secondary)' }}>
                        {entry.pair.reading}
                      </span>
                      <span className="text-xs truncate" style={{ color: 'var(--ink-muted)' }}>
                        {entry.pair.meaning}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        speakJapanese(entry.pair!.reading, { rate: ttsRate, voiceName: ttsVoiceName });
                      }}
                      className="p-1.5 rounded-lg hover:opacity-80 cursor-pointer"
                      style={{ color: 'var(--ink-muted)' }}
                      title="朗读配对词"
                    >
                      <Volume2 className="w-3.5 h-3.5" />
                    </button>
                    {entry.pair.id && corpus.byId.get(entry.pair.id) && (
                      <button
                        type="button"
                        onClick={() => onSelectWord(corpus.byId.get(entry.pair!.id!)!)}
                        className="text-xs px-2 py-1 rounded-md font-medium cursor-pointer hover:opacity-85"
                        style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
                      >
                        对照查看
                      </button>
                    )}
                  </div>
                </div>
              )}

              {entry.affix && (
                <div
                  className="rounded-lg p-2.5 text-xs leading-relaxed"
                  style={{
                    backgroundColor: 'var(--washi-surface)',
                    border: '1px solid var(--washi-border)',
                  }}
                >
                  <div className="flex items-center gap-1.5 font-semibold mb-1" style={{ color: 'var(--matcha)' }}>
                    <Layers className="w-3.5 h-3.5" />
                    <span>构词规律 · {entry.affix.affix}</span>
                  </div>
                  <p style={{ color: 'var(--ink-secondary)' }}>{entry.affix.hint}</p>
                </div>
              )}
            </div>
          )}

          {/* 4. 汉字音训拆解 + 汉语拼音声韵对应 + 同字族关联词 */}
          {kanjiItems.length > 0 && (
            <div
              className="rounded-lg p-3 space-y-2.5"
              style={{
                backgroundColor: 'var(--washi-surface)',
                border: '1px solid var(--washi-border)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold" style={{ color: 'var(--ink-primary)' }}>
                  <BookOpen className="w-3.5 h-3.5" style={{ color: 'var(--ai)' }} />
                  <span>汉字音训与同字族（点击单字切换）</span>
                </div>
                <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                  绿点 = 已学熟词
                </span>
              </div>

              {/* Kanji selector pills */}
              <div className="flex flex-wrap gap-1.5">
                {kanjiItems.map((k) => {
                  const active = k.char === selectedKanji;
                  return (
                    <button
                      key={k.char}
                      type="button"
                      onClick={() => setSelectedKanji(k.char)}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-sm cursor-pointer transition-all"
                      style={{
                        backgroundColor: active ? 'var(--ai-btn)' : 'var(--washi-surface-alt)',
                        color: active ? '#FCF9F2' : 'var(--ink-primary)',
                        border: `1px solid ${active ? 'var(--ai-btn)' : 'var(--washi-border)'}`,
                      }}
                    >
                      <span className="font-jp-serif text-base font-semibold">{k.char}</span>
                      {k.pinyin && (
                        <span className="text-[11px] opacity-80">{k.pinyin}</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Selected Kanji readings + phonetic rule + family */}
              {activeKanjiInfo && (
                <div className="space-y-2 pt-1 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    {activeKanjiInfo.on.length > 0 && (
                      <div>
                        <span style={{ color: 'var(--ink-muted)' }}>音读：</span>
                        <span className="font-jp-sans font-medium" style={{ color: 'var(--ai)' }}>
                          {activeKanjiInfo.on.join(' · ')}
                        </span>
                      </div>
                    )}
                    {activeKanjiInfo.kun.length > 0 && (
                      <div>
                        <span style={{ color: 'var(--ink-muted)' }}>训读：</span>
                        <span className="font-jp-sans font-medium" style={{ color: 'var(--ink-primary)' }}>
                          {activeKanjiInfo.kun.join(' · ')}
                        </span>
                      </div>
                    )}
                    {activeKanjiInfo.jlpt && (
                      <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                        N{activeKanjiInfo.jlpt} 汉字{activeKanjiInfo.strokes ? ` · ${activeKanjiInfo.strokes}画` : ''}
                      </span>
                    )}
                  </div>

                  {activeKanjiInfo.phoneticHint && (
                    <div
                      className="rounded-md px-2.5 py-1.5 text-[11px]"
                      style={{
                        backgroundColor: 'var(--ai-soft)',
                        color: 'var(--ai)',
                      }}
                    >
                      💡 音读声韵规律：{activeKanjiInfo.phoneticHint}
                    </div>
                  )}

                  {activeKanjiFamily.length > 0 && (
                    <div className="pt-1">
                      <div className="text-[11px] mb-1.5" style={{ color: 'var(--ink-muted)' }}>
                        含「{activeKanjiInfo.char}」的 N5–N1 关联词：
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {activeKanjiFamily.map((sib) => {
                          const learned = knownSet.has(sib.id);
                          return (
                            <button
                              key={sib.id}
                              type="button"
                              onClick={() => onSelectWord(sib)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs cursor-pointer transition-colors hover:opacity-85"
                              style={{
                                backgroundColor: 'var(--washi-surface-alt)',
                                border: '1px solid var(--washi-border)',
                                color: 'var(--ink-primary)',
                              }}
                              title={`${sib.word} (${sib.reading}) — ${sib.meaning}`}
                            >
                              {learned && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: 'var(--matcha)' }}
                                />
                              )}
                              <span className="font-jp-serif font-medium">{sib.word}</span>
                              <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                                {sib.reading}
                              </span>
                              <span
                                className="text-[10px] px-1 rounded"
                                style={{ backgroundColor: 'var(--washi-surface)', color: 'var(--ink-muted)' }}
                              >
                                {sib.level}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 5. 同音异义词辨析 */}
          {homophones.length > 0 && (
            <div
              className="rounded-lg p-3 text-xs"
              style={{
                backgroundColor: 'var(--washi-surface)',
                border: '1px solid var(--washi-border)',
              }}
            >
              <div className="font-semibold mb-1.5" style={{ color: 'var(--ink-primary)' }}>
                同音异义词辨析（同读「{entry.reading}」）
              </div>
              <div className="flex flex-wrap gap-1.5">
                {homophones.map((h) => (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => onSelectWord(h)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md cursor-pointer hover:opacity-85"
                    style={{
                      backgroundColor: 'var(--washi-surface-alt)',
                      border: '1px solid var(--washi-border)',
                    }}
                  >
                    <span className="font-jp-serif font-semibold" style={{ color: 'var(--ink-primary)' }}>
                      {h.word}
                    </span>
                    <span className="max-w-[140px] truncate" style={{ color: 'var(--ink-secondary)' }}>
                      {h.meaning}
                    </span>
                    <span className="text-[10px]" style={{ color: 'var(--ink-muted)' }}>
                      {h.level}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
