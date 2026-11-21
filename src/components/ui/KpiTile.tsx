import React from 'react';

interface KpiTileProps {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger';
  progress?: number;
  active?: boolean;
  onClick?: () => void;
}

const TONE_DOT: Record<NonNullable<KpiTileProps['tone']>, string> = {
  neutral: '#707070',
  ok: '#5E9E76',
  warn: '#C4934A',
  danger: '#C75B5B',
};

export const KpiTile: React.FC<KpiTileProps> = ({
  label,
  value,
  subtext,
  tone = 'neutral',
  progress,
  active = false,
  onClick,
}) => {
  const interactive = Boolean(onClick);
  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`group relative flex flex-col justify-center rounded-[6px] border px-4 py-3 text-left transition-colors duration-150 ${
        active
          ? 'border-white/30 bg-[#171B22]'
          : 'border-white/[0.07] bg-[#12151B]'
      } ${interactive ? 'cursor-pointer hover:border-white/20 hover:bg-[#161A22]' : ''}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: TONE_DOT[tone] }}
            aria-hidden="true"
          />
          <span className="truncate text-[12px] font-medium text-[#9CA3AF] group-hover:text-[#D1D5DB] transition-colors">
            {label}
          </span>
          {subtext && (
            <span className="hidden xl:inline truncate text-[11px] text-[#6B7280]">
              · {subtext}
            </span>
          )}
        </div>

        <span className="shrink-0 font-mono text-[17px] font-semibold leading-none tracking-tight text-[#FFFFFF] tabular-nums">
          {value}
        </span>
      </div>

      {typeof progress === 'number' && (
        <div className="ent-progress-track mt-2.5">
          <div
            className="ent-progress-bar"
            style={{
              width: `${Math.max(0, Math.min(100, progress))}%`,
              backgroundColor: tone === 'neutral' ? '#F5F5F5' : TONE_DOT[tone],
            }}
          />
        </div>
      )}
    </Tag>
  );
};
