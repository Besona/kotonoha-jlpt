export type JlptLevel = 'N5' | 'N4' | 'N3' | 'N2' | 'N1';

export const JLPT_LEVELS: JlptLevel[] = ['N5', 'N4', 'N3', 'N2', 'N1'];

export interface ExampleSentence {
  ja: string;
  zh?: string;
  src?: 't' | 'c' | 'm'; // t=Tatoeba bilingual, c=jmdict-cn bilingual, m=monolingual fallback
}

export interface TransitivePair {
  id?: string;
  word: string;
  reading: string;
  role: 'vi' | 'vt';
  meaning: string;
}

export interface AffixHint {
  affix: string;
  kind: 'prefix' | 'suffix' | 'compound_verb' | 'onomatopoeia';
  hint: string;
}

export interface FalseFriendAlert {
  jaMeaning: string;
  cnTrap: string;
  tip: string;
}

export interface VocabSense {
  pos?: string[];
  zh: string;
}

export interface VocabEntry {
  id: string;
  level: JlptLevel;
  word: string;
  altWords?: string[];
  reading: string;
  pitch?: number[];
  pos: string[];
  meaning: string;
  senses?: VocabSense[];
  examples?: ExampleSentence[];
  jukujikun?: boolean;
  transitivity?: 'vi' | 'vt';
  pair?: TransitivePair;
  falseFriend?: FalseFriendAlert;
  affix?: AffixHint;
  kanjiChars?: string[];
  freq: number;
}

export interface KanjiInfo {
  char: string;
  on: string[];
  kun: string[];
  pinyin?: string;
  meaning: string;
  strokes?: number;
  jlpt?: number;
  phoneticHint?: string;
}

export interface VocabMeta {
  version: string;
  generatedAt: string;
  totalWords: number;
  counts: Record<JlptLevel, number>;
  stats: {
    withPitch: number;
    withBilingualExample: number;
    withAnyExample: number;
    withFalseFriend: number;
    withPair: number;
    withAffix: number;
    withJukujikun: number;
  };
}

// --- FSRS & User Progress Types ---

export type CardState = 0 | 1 | 2 | 3; // 0=New, 1=Learning, 2=Review, 3=Relearning
export type ReviewRating = 1 | 2 | 3 | 4; // 1=Again(重来), 2=Hard(困难), 3=Good(良好), 4=Easy(简单)

export interface FsrsProgressRecord {
  wordId: string;
  level: JlptLevel;
  // Core ts-fsrs Card fields (ISO string dates for clean JSON/IndexedDB serialization)
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  againCount?: number; // Explicit count of Rating.Again clicks across all states (New/Learning/Review)
  state: CardState;
  last_review?: string;
  // User flags
  suspended?: boolean; // 已标熟 / 跳过
  starred?: boolean;   // 收藏
  updatedAt: number;   // ms epoch for Gist merge conflict resolution
}

export interface DailyActivityLog {
  date: string;        // YYYY-MM-DD (local time)
  reviewed: number;    // Total reviews completed
  newLearned: number;  // New cards introduced
  againCount: number;  // Lapses/Again clicks
  goodOrEasy: number;  // Successful recalls
  updatedAt: number;
}

export type FrontPromptMode =
  | 'kanji-silent'   // 默认：仅看汉字（隐藏假名），翻面揭晓并自动播音
  | 'kanji-audio'    // 正面显示汉字 + 自动播音
  | 'audio-only'     // 纯听音盲背（隐藏汉字与假名）
  | 'zh-to-ja';      // 中→日反查（正面看中文释义回忆日语）

export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserSettings {
  activeLevels: JlptLevel[];
  dailyNewLimit: number;
  dailyReviewLimit: number; // 0 means unlimited
  frontMode: FrontPromptMode;
  newWordOrder: 'freq' | 'sequential' | 'random';
  ttsRate: number;           // 0.75 | 0.9 | 1.0 | 1.15
  ttsVoiceName: string;      // empty = auto best ja-JP voice
  autoPlayOnReveal: boolean;
  theme: ThemeMode;
  gistToken: string;
  gistId: string;
  lastSyncAt?: number;
}

export const DEFAULT_SETTINGS: UserSettings = {
  activeLevels: ['N5', 'N4', 'N3', 'N2', 'N1'],
  dailyNewLimit: 20,
  dailyReviewLimit: 0,
  frontMode: 'kanji-silent',
  newWordOrder: 'freq',
  ttsRate: 0.95,
  ttsVoiceName: '',
  autoPlayOnReveal: true,
  theme: 'light',
  gistToken: '',
  gistId: '',
};

export interface BackupPayload {
  schemaVersion: 1;
  app: 'kotonoha-jlpt';
  exportedAt: string;
  settings: Omit<UserSettings, 'gistToken'>;
  progress: FsrsProgressRecord[];
  dailyLogs: DailyActivityLog[];
}
