import { JLPT_LEVELS, type JlptLevel, type KanjiInfo, type VocabEntry, type VocabMeta } from '../types';

export interface VocabCorpus {
  meta: VocabMeta;
  words: VocabEntry[];
  byLevel: Record<JlptLevel, VocabEntry[]>;
  byId: Map<string, VocabEntry>;
  byReading: Map<string, VocabEntry[]>;
  byKanji: Map<string, VocabEntry[]>;
  kanjiMap: Record<string, KanjiInfo>;
}

let corpusPromise: Promise<VocabCorpus> | null = null;

function dataUrl(filename: string): string {
  const base = import.meta.env.BASE_URL || './';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}data/${filename}`;
}

async function fetchJson<T>(filename: string): Promise<T> {
  const res = await fetch(dataUrl(filename));
  if (!res.ok) {
    throw new Error(`加载词库文件 ${filename} 失败 (HTTP ${res.status})`);
  }
  return (await res.json()) as T;
}

export function normalizeKana(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x30a1 && code <= 0x30f6) {
      out += String.fromCharCode(code - 0x60);
    } else {
      out += text[i];
    }
  }
  return out;
}

export function loadVocabCorpus(): Promise<VocabCorpus> {
  if (corpusPromise) return corpusPromise;

  corpusPromise = (async () => {
    const [meta, kanjiMap, n5, n4, n3, n2, n1] = await Promise.all([
      fetchJson<VocabMeta>('meta.json'),
      fetchJson<Record<string, KanjiInfo>>('kanji.json'),
      fetchJson<VocabEntry[]>('n5.json'),
      fetchJson<VocabEntry[]>('n4.json'),
      fetchJson<VocabEntry[]>('n3.json'),
      fetchJson<VocabEntry[]>('n2.json'),
      fetchJson<VocabEntry[]>('n1.json'),
    ]);

    const byLevel: Record<JlptLevel, VocabEntry[]> = {
      N5: n5,
      N4: n4,
      N3: n3,
      N2: n2,
      N1: n1,
    };

    const words: VocabEntry[] = [];
    const byId = new Map<string, VocabEntry>();
    const byReading = new Map<string, VocabEntry[]>();
    const byKanji = new Map<string, VocabEntry[]>();

    for (const lvl of JLPT_LEVELS) {
      for (const entry of byLevel[lvl]) {
        words.push(entry);
        byId.set(entry.id, entry);

        const normReading = normalizeKana(entry.reading);
        const rList = byReading.get(normReading);
        if (rList) rList.push(entry);
        else byReading.set(normReading, [entry]);

        if (entry.kanjiChars) {
          for (const ch of entry.kanjiChars) {
            const kList = byKanji.get(ch);
            if (kList) kList.push(entry);
            else byKanji.set(ch, [entry]);
          }
        }
      }
    }

    return {
      meta,
      words,
      byLevel,
      byId,
      byReading,
      byKanji,
      kanjiMap,
    };
  })().catch((err) => {
    corpusPromise = null;
    throw err;
  });

  return corpusPromise;
}

export function getHomophones(corpus: VocabCorpus, entry: VocabEntry, limit = 8): VocabEntry[] {
  const norm = normalizeKana(entry.reading);
  const candidates = corpus.byReading.get(norm) ?? [];
  return candidates
    .filter((w) => w.id !== entry.id && w.word !== entry.word)
    .slice(0, limit);
}

export function getKanjiFamily(
  corpus: VocabCorpus,
  kanjiChar: string,
  excludeId: string,
  knownSet: Set<string>,
  limit = 10,
): VocabEntry[] {
  const candidates = (corpus.byKanji.get(kanjiChar) ?? []).filter((w) => w.id !== excludeId);
  // Prioritize words the user has already learned/mastered ("用熟词带生词"), then easier JLPT levels
  const levelRank: Record<JlptLevel, number> = { N5: 0, N4: 1, N3: 2, N2: 3, N1: 4 };
  return [...candidates]
    .sort((a, b) => {
      const aKnown = knownSet.has(a.id) ? 0 : 1;
      const bKnown = knownSet.has(b.id) ? 0 : 1;
      if (aKnown !== bKnown) return aKnown - bKnown;
      if (levelRank[a.level] !== levelRank[b.level]) return levelRank[a.level] - levelRank[b.level];
      return a.freq - b.freq;
    })
    .slice(0, limit);
}
