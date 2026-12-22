import React, { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Star, Volume2, X } from 'lucide-react';
import type { FsrsProgressRecord, VocabEntry } from '../types';
import type { VocabCorpus } from '../lib/vocabStore';
import { speakJapanese } from '../lib/tts';
import { PitchAccentGraph } from './PitchAccentGraph';
import { SmartMnemonicDrawer } from './SmartMnemonicDrawer';

interface WordDetailModalProps {
  entry: VocabEntry | null;
  corpus: VocabCorpus;
  progressMap: Map<string, FsrsProgressRecord>;
  onClose: () => void;
  onSelectWord: (word: VocabEntry) => void;
  onToggleStar: (word: VocabEntry) => void;
  onToggleSuspend: (word: VocabEntry) => void;
  ttsRate: number;
  ttsVoiceName: string;
}

export const WordDetailModal: React.FC<WordDetailModalProps> = ({
  entry,
  corpus,
  progressMap,
  onClose,
  onSelectWord,
  onToggleStar,
  onToggleSuspend,
  ttsRate,
  ttsVoiceName,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(true);

  useEffect(() => {
    if (!entry) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [entry, onClose]);

  if (!entry) return null;

  const rec = progressMap.get(entry.id);
  const encoded = encodeURIComponent(entry.word);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(20, 17, 13, 0.52)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${entry.word} 词条详情`}
        className="washi-card w-full sm:max-w-xl max-h-[88dvh] overflow-y-auto rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 animate-gentle-in"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Bar */}
        <div className="flex items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <span
              className="text-xs font-semibold px-2 py-0.5 rounded-md"
              style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
            >
              {entry.level}
            </span>
            {entry.pos.map((p) => (
              <span
                key={p}
                className="text-xs px-2 py-0.5 rounded-md"
                style={{ backgroundColor: 'var(--washi-surface-alt)', color: 'var(--ink-secondary)' }}
              >
                {p}
              </span>
            ))}
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onToggleStar(entry)}
              className="p-2 rounded-lg cursor-pointer hover:opacity-80"
              style={{ color: rec?.starred ? 'var(--ochre)' : 'var(--ink-muted)' }}
              title={rec?.starred ? '取消收藏' : '加入收藏'}
            >
              <Star className="w-4 h-4" fill={rec?.starred ? 'currentColor' : 'none'} />
            </button>
            <button
              type="button"
              onClick={() => onToggleSuspend(entry)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium cursor-pointer hover:opacity-85"
              style={{
                backgroundColor: rec?.suspended ? 'var(--matcha-soft)' : 'var(--washi-surface-alt)',
                color: rec?.suspended ? 'var(--matcha)' : 'var(--ink-secondary)',
              }}
              title="标熟后将跳过复习"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>{rec?.suspended ? '已标熟' : '标熟'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg cursor-pointer hover:opacity-80"
              style={{ color: 'var(--ink-muted)' }}
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Headword + TTS */}
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-jp-serif text-3xl sm:text-4xl font-semibold tracking-wide" style={{ color: 'var(--ink-primary)' }}>
              {entry.word}
            </h2>
            {entry.altWords && entry.altWords.length > 0 && (
              <div className="text-xs mt-1" style={{ color: 'var(--ink-muted)' }}>
                异体写法：{entry.altWords.join(' / ')}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => speakJapanese(entry.reading, { rate: ttsRate, voiceName: ttsVoiceName })}
            className="p-2.5 rounded-xl cursor-pointer transition-opacity hover:opacity-80 shrink-0"
            style={{ backgroundColor: 'var(--ai-soft)', color: 'var(--ai)' }}
            title="朗读发音"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        </div>

        {/* Pitch Accent */}
        <div className="mt-3">
          <PitchAccentGraph reading={entry.reading} pitch={entry.pitch} compact />
        </div>

        {/* Chinese Meanings */}
        <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--washi-border)' }}>
          <div className="text-lg font-medium leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
            {entry.meaning}
          </div>
          {entry.senses && entry.senses.length > 1 && (
            <ol className="mt-2 space-y-1 text-sm" style={{ color: 'var(--ink-secondary)' }}>
              {entry.senses.map((s, idx) => (
                <li key={idx} className="flex items-baseline gap-2">
                  <span className="text-xs tabular-nums" style={{ color: 'var(--ink-muted)' }}>
                    {idx + 1}.
                  </span>
                  <span>{s.zh}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {/* Examples */}
        {entry.examples && entry.examples.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {entry.examples.map((ex, idx) => (
              <div
                key={idx}
                className="rounded-xl p-3 flex items-start justify-between gap-2"
                style={{ backgroundColor: 'var(--washi-surface-alt)' }}
              >
                <div className="space-y-1 min-w-0">
                  <p className="font-jp-sans text-sm leading-relaxed" style={{ color: 'var(--ink-primary)' }}>
                    {ex.ja}
                  </p>
                  {ex.zh && (
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--ink-secondary)' }}>
                      {ex.zh}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => speakJapanese(ex.ja, { rate: ttsRate, voiceName: ttsVoiceName })}
                  className="p-1.5 rounded-lg shrink-0 cursor-pointer hover:opacity-80"
                  style={{ color: 'var(--ink-muted)' }}
                  title="朗读例句"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Smart Mnemonic Drawer */}
        <SmartMnemonicDrawer
          entry={entry}
          corpus={corpus}
          progressMap={progressMap}
          isOpen={drawerOpen}
          onToggle={() => setDrawerOpen((v) => !v)}
          onSelectWord={onSelectWord}
          ttsRate={ttsRate}
          ttsVoiceName={ttsVoiceName}
        />

        {/* External Dict Links */}
        <div
          className="mt-4 pt-3 border-t flex items-center justify-between flex-wrap gap-2 text-xs"
          style={{ borderColor: 'var(--washi-border)', color: 'var(--ink-muted)' }}
        >
          <span>外部权威辞书深查</span>
          <div className="flex items-center gap-3">
            <a
              href={`https://www.weblio.jp/content/${encoded}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ai)' }}
            >
              Weblio <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://dict.hjenglish.com/jp/jc/${encoded}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ai)' }}
            >
              沪江小D <ExternalLink className="w-3 h-3" />
            </a>
            <a
              href={`https://jisho.org/search/${encoded}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 hover:underline"
              style={{ color: 'var(--ai)' }}
            >
              Jisho <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      </div>
    </div>
  );
};
