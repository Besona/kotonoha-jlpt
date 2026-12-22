const SMALL_KANA = new Set([
  'ゃ', 'ゅ', 'ょ', 'ぁ', 'ぃ', 'ぅ', 'ぇ', 'ぉ', 'ゎ',
  'ャ', 'ュ', 'ョ', 'ァ', 'ィ', 'ゥ', 'ェ', 'ォ', 'ヮ',
]);

export function splitMorae(reading: string): string[] {
  const clean = reading.replace(/[・\s〜～]/g, '');
  const morae: string[] = [];
  for (const ch of clean) {
    if (SMALL_KANA.has(ch) && morae.length > 0) {
      morae[morae.length - 1] += ch;
    } else {
      morae.push(ch);
    }
  }
  return morae;
}

export type PitchCategory = '平板' | '頭高' | '中高' | '尾高';

export interface PitchPattern {
  accent: number;
  category: PitchCategory;
  morae: string[];
  levels: Array<'H' | 'L'>;
  particleLevel: 'H' | 'L';
  circledNum: string;
}

const CIRCLED_DIGITS = ['⓪', '①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫'];

export function formatCircledPitch(n: number): string {
  return CIRCLED_DIGITS[n] ?? `(${n})`;
}

export function computePitchPattern(reading: string, accent: number): PitchPattern {
  const morae = splitMorae(reading);
  const len = morae.length;
  const levels: Array<'H' | 'L'> = [];
  let particleLevel: 'H' | 'L' = 'L';
  let category: PitchCategory = '平板';

  if (accent === 0) {
    category = '平板';
    for (let i = 0; i < len; i++) {
      levels.push(i === 0 ? 'L' : 'H');
    }
    particleLevel = 'H';
  } else if (accent === 1) {
    category = '頭高';
    for (let i = 0; i < len; i++) {
      levels.push(i === 0 ? 'H' : 'L');
    }
    particleLevel = 'L';
  } else {
    category = accent >= len ? '尾高' : '中高';
    for (let i = 0; i < len; i++) {
      if (i === 0) levels.push('L');
      else if (i < accent) levels.push('H');
      else levels.push('L');
    }
    particleLevel = 'L';
  }

  return {
    accent,
    category,
    morae,
    levels,
    particleLevel,
    circledNum: formatCircledPitch(accent),
  };
}
