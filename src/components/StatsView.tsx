import React, { useMemo } from 'react';
import { CalendarDays, Flame, Target, TrendingUp } from 'lucide-react';
import type { DailyActivityLog, FsrsProgressRecord } from '../types';
import type { VocabCorpus } from '../lib/vocabStore';
import { computeLevelStats, computeSevenDayForecast } from '../lib/fsrsEngine';
import { getLocalDateKey } from '../lib/storage';

interface StatsViewProps {
  corpus: VocabCorpus;
  progressMap: Map<string, FsrsProgressRecord>;
  dailyLogsMap: Map<string, DailyActivityLog>;
}

function computeStreak(dailyLogsMap: Map<string, DailyActivityLog>): number {
  let streak = 0;
  const cursor = new Date();
  // If nothing today yet, allow checking from yesterday so streak doesn't look broken in the morning
  const todayKey = getLocalDateKey(cursor);
  const todayLog = dailyLogsMap.get(todayKey);
  if (!todayLog || todayLog.reviewed === 0) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while (true) {
    const key = getLocalDateKey(cursor);
    const log = dailyLogsMap.get(key);
    if (log && log.reviewed > 0) {
      streak++;
      cursor.setDate(cursor.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export const StatsView: React.FC<StatsViewProps> = ({
  corpus,
  progressMap,
  dailyLogsMap,
}) => {
  const levelStats = useMemo(
    () => computeLevelStats(corpus.byLevel, progressMap),
    [corpus.byLevel, progressMap],
  );

  const forecast = useMemo(() => computeSevenDayForecast(progressMap), [progressMap]);

  const summary = useMemo(() => {
    const todayKey = getLocalDateKey();
    const todayLog = dailyLogsMap.get(todayKey);
    const totalMastered = levelStats.reduce((acc, s) => acc + s.mastered, 0);
    const totalLearning = levelStats.reduce((acc, s) => acc + s.learning, 0);

    let totalReviews = 0;
    let totalGoodOrEasy = 0;
    for (const log of dailyLogsMap.values()) {
      totalReviews += log.reviewed;
      totalGoodOrEasy += log.goodOrEasy;
    }
    const retention = totalReviews > 0 ? Math.round((totalGoodOrEasy / totalReviews) * 100) : null;

    return {
      todayReviewed: todayLog?.reviewed ?? 0,
      todayNew: todayLog?.newLearned ?? 0,
      streak: computeStreak(dailyLogsMap),
      totalMastered,
      totalLearning,
      retention,
    };
  }, [dailyLogsMap, levelStats]);

  // Build 16-week (112 days) calendar heatmap ending today
  const heatmapWeeks = useMemo(() => {
    const today = new Date();
    const end = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    // Align end of grid to Saturday of current week
    const padRight = 6 - end.getDay();
    const gridEnd = new Date(end);
    gridEnd.setDate(end.getDate() + padRight);

    const totalDays = 16 * 7;
    const gridStart = new Date(gridEnd);
    gridStart.setDate(gridEnd.getDate() - (totalDays - 1));

    const weeks: Array<Array<{ key: string; count: number; future: boolean }>> = [];
    for (let w = 0; w < 16; w++) {
      const col: Array<{ key: string; count: number; future: boolean }> = [];
      for (let d = 0; d < 7; d++) {
        const cur = new Date(gridStart);
        cur.setDate(gridStart.getDate() + w * 7 + d);
        const key = getLocalDateKey(cur);
        const future = cur.getTime() > end.getTime();
        const count = future ? 0 : (dailyLogsMap.get(key)?.reviewed ?? 0);
        col.push({ key, count, future });
      }
      weeks.push(col);
    }
    return weeks;
  }, [dailyLogsMap]);

  const maxForecast = Math.max(10, ...forecast.map((d) => d.count));

  const heatColor = (count: number, future: boolean) => {
    if (future) return 'transparent';
    if (count === 0) return 'var(--washi-surface-alt)';
    if (count < 15) return 'color-mix(in srgb, var(--matcha) 30%, var(--washi-surface-alt))';
    if (count < 40) return 'color-mix(in srgb, var(--matcha) 58%, var(--washi-surface-alt))';
    if (count < 80) return 'color-mix(in srgb, var(--matcha) 82%, var(--washi-surface-alt))';
    return 'var(--matcha)';
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 pb-6">
      {/* KPI Summary Row */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="washi-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            <Target className="w-3.5 h-3.5" style={{ color: 'var(--ai)' }} />
            <span>今日学习</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
            {summary.todayReviewed}
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
            含新词 {summary.todayNew} 个
          </div>
        </div>

        <div className="washi-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            <Flame className="w-3.5 h-3.5" style={{ color: 'var(--shu)' }} />
            <span>连续打卡</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
            {summary.streak}
            <span className="text-xs font-normal ml-1" style={{ color: 'var(--ink-muted)' }}>
              天
            </span>
          </div>
          <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            持之以恒胜过突击
          </div>
        </div>

        <div className="washi-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            <TrendingUp className="w-3.5 h-3.5" style={{ color: 'var(--matcha)' }} />
            <span>累计已掌握</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
            {summary.totalMastered}
          </div>
          <div className="text-[11px] tabular-nums" style={{ color: 'var(--ink-muted)' }}>
            另有 {summary.totalLearning} 词巩固中
          </div>
        </div>

        <div className="washi-card rounded-2xl p-4 space-y-1">
          <div className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--ink-muted)' }}>
            <CalendarDays className="w-3.5 h-3.5" style={{ color: 'var(--ochre)' }} />
            <span>平均记忆保持率</span>
          </div>
          <div className="text-2xl font-semibold tabular-nums" style={{ color: 'var(--ink-primary)' }}>
            {summary.retention !== null ? `${summary.retention}%` : '—'}
          </div>
          <div className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            FSRS 目标保持率 90%
          </div>
        </div>
      </div>

      {/* N5-N1 Level Mastery Breakdown */}
      <section className="washi-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
            JLPT N5–N1 各级掌握进度
          </h2>
          <div className="flex items-center gap-3 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--matcha)' }} />
              已掌握/标熟
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ backgroundColor: 'var(--ai)' }} />
              复习巩固中
            </span>
          </div>
        </div>

        <div className="space-y-3">
          {levelStats.map((st) => {
            const masteredPct = st.total > 0 ? (st.mastered / st.total) * 100 : 0;
            const learningPct = st.total > 0 ? (st.learning / st.total) * 100 : 0;
            return (
              <div key={st.level} className="space-y-1">
                <div className="flex items-center justify-between text-xs tabular-nums">
                  <div className="flex items-center gap-2">
                    <span
                      className="font-semibold px-1.5 py-0.5 rounded"
                      style={{ backgroundColor: 'var(--shu-soft)', color: 'var(--shu)' }}
                    >
                      {st.level}
                    </span>
                    <span style={{ color: 'var(--ink-secondary)' }}>
                      掌握 {st.mastered} · 在学 {st.learning} / 共 {st.total} 词
                    </span>
                  </div>
                  <span style={{ color: 'var(--ink-muted)' }}>
                    {((masteredPct + learningPct)).toFixed(1)}%
                  </span>
                </div>
                <div
                  className="h-2.5 rounded-full overflow-hidden flex"
                  style={{ backgroundColor: 'var(--washi-surface-alt)' }}
                >
                  <div
                    className="h-full transition-all"
                    style={{ width: `${masteredPct}%`, backgroundColor: 'var(--matcha)' }}
                  />
                  <div
                    className="h-full transition-all"
                    style={{ width: `${learningPct}%`, backgroundColor: 'var(--ai)' }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Bottom 2-Column Row: Heatmap + 7-Day Forecast */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* 16-Week Activity Heatmap */}
        <section className="washi-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
              近 16 周打卡热力图
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              悬停查看每日复习量
            </span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="inline-flex gap-1">
              {heatmapWeeks.map((week, wIdx) => (
                <div key={wIdx} className="flex flex-col gap-1">
                  {week.map((cell) => (
                    <div
                      key={cell.key}
                      className="w-3.5 h-3.5 rounded-[3px] transition-transform hover:scale-125"
                      style={{
                        backgroundColor: heatColor(cell.count, cell.future),
                        border: cell.future ? 'none' : '1px solid color-mix(in srgb, var(--washi-border) 60%, transparent)',
                      }}
                      title={cell.future ? '' : `${cell.key}：复习 ${cell.count} 次`}
                    />
                  ))}
                </div>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-1.5 text-[11px]" style={{ color: 'var(--ink-muted)' }}>
            <span>少</span>
            {[0, 10, 30, 60, 100].map((v) => (
              <span
                key={v}
                className="w-3 h-3 rounded-[2px] inline-block"
                style={{ backgroundColor: heatColor(v, false) }}
              />
            ))}
            <span>多</span>
          </div>
        </section>

        {/* 7-Day Review Forecast */}
        <section className="washi-card rounded-2xl p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="font-jp-serif text-base font-semibold" style={{ color: 'var(--ink-primary)' }}>
              未来 7 天复习量预测
            </h2>
            <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
              基于 FSRS 下次到期时间
            </span>
          </div>

          <div className="grid grid-cols-7 gap-2 items-end h-36 pt-4">
            {forecast.map((d, idx) => {
              const heightPct = Math.max(4, Math.round((d.count / maxForecast) * 100));
              return (
                <div key={d.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <span className="text-[11px] tabular-nums font-medium" style={{ color: 'var(--ink-secondary)' }}>
                    {d.count}
                  </span>
                  <div
                    className="w-full max-w-[32px] rounded-t-md transition-all"
                    style={{
                      height: `${heightPct}%`,
                      backgroundColor: idx === 0 ? 'var(--shu)' : 'var(--ai)',
                      opacity: d.count === 0 ? 0.2 : 0.88,
                    }}
                  />
                  <span className="text-[11px]" style={{ color: 'var(--ink-muted)' }}>
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
