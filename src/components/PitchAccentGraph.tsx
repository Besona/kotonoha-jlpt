import React from 'react';
import { computePitchPattern, formatCircledPitch } from '../lib/pitch';

interface PitchAccentGraphProps {
  reading: string;
  pitch?: number[];
  compact?: boolean;
}

export const PitchAccentGraph: React.FC<PitchAccentGraphProps> = ({
  reading,
  pitch,
  compact = false,
}) => {
  if (!pitch || pitch.length === 0) {
    return (
      <span className="font-jp-sans text-lg tracking-wider" style={{ color: 'var(--ink-secondary)' }}>
        {reading}
      </span>
    );
  }

  const primaryAccent = pitch[0];
  const pattern = computePitchPattern(reading, primaryAccent);
  const { morae, levels, particleLevel, category, circledNum } = pattern;

  const stepW = compact ? 22 : 28;
  const padX = compact ? 12 : 16;
  const highY = compact ? 10 : 12;
  const lowY = compact ? 26 : 32;
  const textY = compact ? 44 : 52;
  const totalSlots = morae.length + 1; // +1 for trailing particle pitch indicator
  const svgW = padX * 2 + Math.max(0, totalSlots - 1) * stepW;
  const svgH = compact ? 50 : 60;

  const points: Array<{ x: number; y: number; isParticle: boolean; isDrop: boolean; label: string }> =
    morae.map((m, idx) => ({
      x: padX + idx * stepW,
      y: levels[idx] === 'H' ? highY : lowY,
      isParticle: false,
      isDrop: primaryAccent > 0 && idx === primaryAccent - 1,
      label: m,
    }));

  points.push({
    x: padX + morae.length * stepW,
    y: particleLevel === 'H' ? highY : lowY,
    isParticle: true,
    isDrop: false,
    label: 'が',
  });

  const polyPoints = points.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <div className="inline-flex flex-wrap items-center gap-3">
      <div className="overflow-x-auto max-w-full">
        <svg
          width={svgW}
          height={svgH}
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="block select-none"
          aria-label={`读音 ${reading}，声调 ${primaryAccent} 型（${category}）`}
        >
          {/* Subtle guide lines */}
          <line
            x1={padX - 4}
            y1={highY}
            x2={svgW - padX + 4}
            y2={highY}
            stroke="var(--washi-border)"
            strokeDasharray="2 3"
            strokeWidth="1"
          />
          <line
            x1={padX - 4}
            y1={lowY}
            x2={svgW - padX + 4}
            y2={lowY}
            stroke="var(--washi-border)"
            strokeDasharray="2 3"
            strokeWidth="1"
          />

          {/* Pitch contour line */}
          <polyline
            points={polyPoints}
            fill="none"
            stroke="var(--ai)"
            strokeWidth={compact ? 1.8 : 2.1}
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Mora dots and kana labels */}
          {points.map((p, idx) => (
            <g key={idx}>
              {p.isParticle ? (
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={compact ? 3 : 3.5}
                  fill="var(--washi-surface)"
                  stroke="var(--ink-muted)"
                  strokeWidth="1.5"
                  strokeDasharray="1.5 1.5"
                />
              ) : p.isDrop ? (
                <>
                  <circle cx={p.x} cy={p.y} r={compact ? 4 : 4.6} fill="var(--shu)" />
                  <circle cx={p.x} cy={p.y} r={compact ? 1.5 : 1.8} fill="var(--washi-surface)" />
                </>
              ) : (
                <circle cx={p.x} cy={p.y} r={compact ? 3.2 : 3.8} fill="var(--ai)" />
              )}

              <text
                x={p.x}
                y={textY}
                textAnchor="middle"
                fontSize={compact ? 12 : 14}
                fontWeight={p.isDrop ? 700 : 500}
                fill={
                  p.isParticle
                    ? 'var(--ink-muted)'
                    : p.isDrop
                      ? 'var(--shu)'
                      : 'var(--ink-primary)'
                }
                className="font-jp-sans"
              >
                {p.label}
              </text>
            </g>
          ))}
        </svg>
      </div>

      {/* Pitch numeric tag & category */}
      <div className="flex items-center gap-1.5 text-xs">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-medium tabular-nums"
          style={{
            backgroundColor: primaryAccent === 0 ? 'var(--ai-soft)' : 'var(--shu-soft)',
            color: primaryAccent === 0 ? 'var(--ai)' : 'var(--shu)',
          }}
        >
          <span>{circledNum}</span>
          <span>{category}</span>
        </span>
        {pitch.length > 1 && (
          <span className="tabular-nums" style={{ color: 'var(--ink-muted)' }}>
            / {pitch.slice(1).map(formatCircledPitch).join(' ')}
          </span>
        )}
      </div>
    </div>
  );
};
