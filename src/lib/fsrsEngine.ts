import {
  createEmptyCard,
  fsrs,
  generatorParameters,
  Rating,
  State,
  type Card,
  type Grade,
} from 'ts-fsrs';
import {
  JLPT_LEVELS,
  type CardState,
  type DailyActivityLog,
  type FsrsProgressRecord,
  type JlptLevel,
  type ReviewRating,
  type UserSettings,
  type VocabEntry,
} from '../types';

const scheduler = fsrs(
  generatorParameters({
    enable_fuzz: true,
    enable_short_term: true,
    request_retention: 0.9,
  }),
);

function ratingToGrade(rating: ReviewRating): Grade {
  switch (rating) {
    case 1:
      return Rating.Again;
    case 2:
      return Rating.Hard;
    case 3:
      return Rating.Good;
    case 4:
      return Rating.Easy;
  }
}

export function recordToCard(record: FsrsProgressRecord | undefined, now: Date): Card {
  if (!record) {
    return createEmptyCard(now);
  }
  return {
    due: new Date(record.due),
    stability: record.stability,
    difficulty: record.difficulty,
    elapsed_days: record.elapsed_days,
    scheduled_days: record.scheduled_days,
    reps: record.reps,
    lapses: record.lapses,
    state: record.state as State,
    last_review: record.last_review ? new Date(record.last_review) : undefined,
  };
}

export function cardToRecord(
  wordId: string,
  level: JlptLevel,
  card: Card,
  existing?: FsrsProgressRecord,
): FsrsProgressRecord {
  return {
    wordId,
    level,
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: 0,
    reps: card.reps,
    lapses: card.lapses,
    againCount: existing?.againCount ?? 0,
    state: card.state as CardState,
    last_review: card.last_review ? card.last_review.toISOString() : undefined,
    suspended: existing?.suspended ?? false,
    starred: existing?.starred ?? false,
    updatedAt: Date.now(),
  };
}

export function formatIntervalZh(due: Date, now: Date): string {
  const diffMs = Math.max(0, due.getTime() - now.getTime());
  const mins = Math.round(diffMs / 60_000);
  if (mins < 1) return '<1分钟';
  if (mins < 60) return `${mins}分钟`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}小时`;
  const days = Math.round(diffMs / 86_400_000);
  if (days < 30) return `${days}天`;
  if (days < 365) {
    const months = (days / 30).toFixed(days < 90 ? 1 : 0);
    return `${months.replace(/\.0$/, '')}个月`;
  }
  const years = (days / 365).toFixed(1);
  return `${years.replace(/\.0$/, '')}年`;
}

export function previewIntervals(
  existing: FsrsProgressRecord | undefined,
  now = new Date(),
): Record<ReviewRating, string> {
  const card = recordToCard(existing, now);
  const res = scheduler.repeat(card, now);
  return {
    1: formatIntervalZh(res[Rating.Again].card.due, now),
    2: formatIntervalZh(res[Rating.Hard].card.due, now),
    3: formatIntervalZh(res[Rating.Good].card.due, now),
    4: formatIntervalZh(res[Rating.Easy].card.due, now),
  };
}

export function applyFsrsReview(
  word: VocabEntry,
  existing: FsrsProgressRecord | undefined,
  rating: ReviewRating,
  now = new Date(),
): {
  nextRecord: FsrsProgressRecord;
  wasNew: boolean;
  wasAgain: boolean;
} {
  const wasNew = !existing || existing.state === 0;
  const card = recordToCard(existing, now);
  const grade = ratingToGrade(rating);
  const outcome = scheduler.next(card, now, grade);
  const nextRecord = cardToRecord(word.id, word.level, outcome.card, existing);
  if (rating === 1) {
    nextRecord.againCount = (existing?.againCount ?? 0) + 1;
  }
  return {
    nextRecord,
    wasNew,
    wasAgain: rating === 1,
  };
}

export function isMastered(record: FsrsProgressRecord | undefined): boolean {
  if (!record) return false;
  if (record.suspended) return true;
  return record.state === 2 && record.scheduled_days >= 21;
}

export function isLeech(record: FsrsProgressRecord | undefined): boolean {
  if (!record || record.suspended) return false;
  const totalAgain = Math.max(record.lapses, record.againCount ?? 0);
  return totalAgain >= 2 || (record.reps >= 2 && record.difficulty >= 7.5);
}

export interface StudyQueueSummary {
  dueLearning: VocabEntry[];
  dueReview: VocabEntry[];
  newCards: VocabEntry[];
  queue: VocabEntry[];
  remainingNewAllowance: number;
}

function seededHash(str: string, seed: number): number {
  let h = seed ^ 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function buildStudyQueue(
  words: VocabEntry[],
  progressMap: Map<string, FsrsProgressRecord>,
  settings: UserSettings,
  todayLog: DailyActivityLog | undefined,
  now = new Date(),
): StudyQueueSummary {
  const activeSet = new Set<JlptLevel>(
    settings.activeLevels.length > 0 ? settings.activeLevels : ['N5'],
  );
  const nowMs = now.getTime();
  // Also surface short-term learning cards due within the next 15 minutes so a session finishes cleanly
  const learningHorizonMs = nowMs + 15 * 60_000;

  const dueLearning: VocabEntry[] = [];
  const dueReview: VocabEntry[] = [];
  const unseenPool: VocabEntry[] = [];

  for (const w of words) {
    if (!activeSet.has(w.level)) continue;
    const rec = progressMap.get(w.id);
    if (rec?.suspended) continue;

    if (!rec || rec.state === 0) {
      unseenPool.push(w);
    } else if (rec.state === 1 || rec.state === 3) {
      if (new Date(rec.due).getTime() <= learningHorizonMs) {
        dueLearning.push(w);
      }
    } else if (rec.state === 2) {
      if (new Date(rec.due).getTime() <= nowMs) {
        dueReview.push(w);
      }
    }
  }

  // Sort due learning by earliest due first
  dueLearning.sort((a, b) => {
    const da = new Date(progressMap.get(a.id)!.due).getTime();
    const db = new Date(progressMap.get(b.id)!.due).getTime();
    return da - db;
  });

  // Sort due review by most overdue first
  dueReview.sort((a, b) => {
    const da = new Date(progressMap.get(a.id)!.due).getTime();
    const db = new Date(progressMap.get(b.id)!.due).getTime();
    return da - db;
  });

  const reviewedToday = todayLog?.reviewed ?? 0;
  const limitedReview =
    settings.dailyReviewLimit > 0
      ? dueReview.slice(0, Math.max(0, settings.dailyReviewLimit - reviewedToday))
      : dueReview;

  // Order unseen pool according to preference
  const levelRank: Record<JlptLevel, number> = { N5: 0, N4: 1, N3: 2, N2: 3, N1: 4 };
  if (settings.newWordOrder === 'random') {
    const daySeed = Number(
      `${now.getFullYear()}${now.getMonth() + 1}${now.getDate()}`,
    );
    unseenPool.sort((a, b) => seededHash(a.id, daySeed) - seededHash(b.id, daySeed));
  } else {
    // freq or sequential: progress from easiest active level upward
    unseenPool.sort((a, b) => {
      if (levelRank[a.level] !== levelRank[b.level]) {
        return levelRank[a.level] - levelRank[b.level];
      }
      return a.freq - b.freq;
    });
  }

  const learnedToday = todayLog?.newLearned ?? 0;
  const remainingNewAllowance = Math.max(0, settings.dailyNewLimit - learnedToday);
  const newCards = unseenPool.slice(0, remainingNewAllowance);

  // Separate immediately due learning cards (due <= now) from short-term upcoming learning cards
  // so clicking "Again" spaces the card 2-3 items later instead of repeating immediately back-to-back.
  const immediateLearning: VocabEntry[] = [];
  const upcomingLearning: VocabEntry[] = [];
  for (const w of dueLearning) {
    const dueMs = new Date(progressMap.get(w.id)!.due).getTime();
    if (dueMs <= nowMs) immediateLearning.push(w);
    else upcomingLearning.push(w);
  }

  // Build primary stream mixing reviews & new cards (3 reviews : 1 new)
  const mainStream: VocabEntry[] = [];
  let rIdx = 0;
  let nIdx = 0;
  while (rIdx < limitedReview.length || nIdx < newCards.length) {
    for (let k = 0; k < 3 && rIdx < limitedReview.length; k++) {
      mainStream.push(limitedReview[rIdx++]);
    }
    if (nIdx < newCards.length) {
      mainStream.push(newCards[nIdx++]);
    }
  }

  // Interleave upcoming learning cards 2-3 cards down the queue (or append if fewer remain)
  const queue: VocabEntry[] = [...immediateLearning];
  let mIdx = 0;
  let uIdx = 0;
  while (mIdx < mainStream.length || uIdx < upcomingLearning.length) {
    for (let step = 0; step < 3 && mIdx < mainStream.length; step++) {
      queue.push(mainStream[mIdx++]);
    }
    if (uIdx < upcomingLearning.length) {
      queue.push(upcomingLearning[uIdx++]);
    }
  }

  return {
    dueLearning,
    dueReview: limitedReview,
    newCards,
    queue,
    remainingNewAllowance,
  };
}

export interface LevelProgressStat {
  level: JlptLevel;
  total: number;
  mastered: number;
  learning: number;
  dueToday: number;
  suspended: number;
  unseen: number;
}

export function computeLevelStats(
  byLevel: Record<JlptLevel, VocabEntry[]>,
  progressMap: Map<string, FsrsProgressRecord>,
  now = new Date(),
): LevelProgressStat[] {
  const endOfDay = new Date(now);
  endOfDay.setHours(23, 59, 59, 999);
  const endMs = endOfDay.getTime();

  return JLPT_LEVELS.map((level) => {
    const list = byLevel[level] ?? [];
    let mastered = 0;
    let learning = 0;
    let dueToday = 0;
    let suspended = 0;
    let unseen = 0;

    for (const w of list) {
      const rec = progressMap.get(w.id);
      if (!rec || (rec.state === 0 && !rec.suspended)) {
        unseen++;
        continue;
      }
      if (rec.suspended) {
        suspended++;
        mastered++;
        continue;
      }
      if (rec.state === 2 && rec.scheduled_days >= 21) {
        mastered++;
      } else {
        learning++;
      }
      if (new Date(rec.due).getTime() <= endMs) {
        dueToday++;
      }
    }

    return {
      level,
      total: list.length,
      mastered,
      learning,
      dueToday,
      suspended,
      unseen,
    };
  });
}

export interface ForecastDay {
  dateKey: string;
  label: string;
  count: number;
}

export function computeSevenDayForecast(
  progressMap: Map<string, FsrsProgressRecord>,
  now = new Date(),
): ForecastDay[] {
  const days: ForecastDay[] = [];
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const weekdays = ['日', '一', '二', '三', '四', '五', '六'];

  for (let offset = 0; offset < 7; offset++) {
    const d = new Date(startOfToday);
    d.setDate(startOfToday.getDate() + offset);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const label = offset === 0 ? '今天' : offset === 1 ? '明天' : `周${weekdays[d.getDay()]}`;
    days.push({ dateKey: key, label, count: 0 });
  }

  for (const rec of progressMap.values()) {
    if (rec.suspended || rec.state === 0) continue;
    const due = new Date(rec.due);
    const dueDayStart = new Date(due.getFullYear(), due.getMonth(), due.getDate());
    const diffDays = Math.floor((dueDayStart.getTime() - startOfToday.getTime()) / 86_400_000);
    if (diffDays <= 0) {
      days[0].count++;
    } else if (diffDays < 7) {
      days[diffDays].count++;
    }
  }

  return days;
}
