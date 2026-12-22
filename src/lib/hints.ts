import type { VocabEntry } from '../types';
import { formatCircledPitch, splitMorae } from './pitch';

export interface ProgressiveHints {
  step1Label: string;
  step1Text: string;
  step2Label: string;
  step2Text: string;
}

/**
 * Mask target word (or its kanji/kana stem) inside an example sentence
 * to create an authentic cued-recall cloze prompt.
 */
function maskSentence(sentence: string, word: string, reading: string): string {
  if (word && sentence.includes(word)) {
    return sentence.split(word).join('＿＿');
  }
  if (reading && sentence.includes(reading)) {
    return sentence.split(reading).join('＿＿');
  }
  // For verbs/adjectives, try masking the stem (all chars except last okurigana)
  if (word.length >= 2) {
    const stem = word.slice(0, -1);
    if (stem.length >= 1 && sentence.includes(stem)) {
      return sentence.replace(stem, '＿＿');
    }
  }
  if (reading.length >= 3) {
    const rStem = reading.slice(0, -1);
    if (sentence.includes(rStem)) {
      return sentence.replace(rStem, '＿＿');
    }
  }
  return sentence;
}

export function buildProgressiveHints(entry: VocabEntry, frontMode: string): ProgressiveHints {
  const firstEx = entry.examples?.[0];
  let step1Label = '语境线索';
  let step1Text = '';

  if (frontMode === 'zh-to-ja') {
    // When prompting with Chinese meaning, give POS + kanji count or cloze sentence
    step1Label = '词性与语境';
    if (firstEx) {
      step1Text = `【${entry.pos.join('·')}】${maskSentence(firstEx.ja, entry.word, entry.reading)}`;
    } else {
      step1Text = `词性：${entry.pos.join(' / ')} · 共 ${entry.word.length} 字`;
    }
  } else if (firstEx) {
    step1Label = '语境例句（目标词挖空）';
    step1Text = maskSentence(firstEx.ja, entry.word, entry.reading);
  } else {
    step1Label = '词性与结构';
    step1Text = `词性：${entry.pos.join(' / ')}${entry.jukujikun ? ' · 特殊读音（熟字训）' : ''}`;
  }

  // Step 2: first mora + remaining blanks + pitch accent number
  const morae = splitMorae(entry.reading);
  const revealedCount = morae.length >= 5 ? 2 : 1;
  const maskedMorae =
    morae.slice(0, revealedCount).join('') +
    ' ' +
    Array(Math.max(0, morae.length - revealedCount))
      .fill('○')
      .join(' ');
  const pitchHint = entry.pitch && entry.pitch.length > 0 ? `  ${formatCircledPitch(entry.pitch[0])}` : '';

  const step2Label = frontMode === 'audio-only' ? '汉字结构与词性' : '读音首拍与声调线索';
  const step2Text =
    frontMode === 'audio-only'
      ? `词性：${entry.pos.join('·')} · ${entry.kanjiChars?.length ? `含 ${entry.kanjiChars.length} 个汉字` : '纯假名词'} · 共 ${morae.length} 拍${pitchHint}`
      : `${maskedMorae.trim()}（共 ${morae.length} 拍）${pitchHint}`;

  return {
    step1Label,
    step1Text,
    step2Label,
    step2Text,
  };
}
