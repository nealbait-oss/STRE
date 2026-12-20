import React from 'react';

interface KpiTileProps {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: 'neutral' | 'ok' | 'warn' | 'danger' | 'blue';
  progress?: number;
  icon?: React.ReactNode;
  active?: boolean;
  onClick?: () => void;
}

const TONE_COLOR: Record<NonNullable<KpiTileProps['tone']>, string> = {
  neutral: '#94A3B8',
  blue: '#2563EB',
  ok: '#10B981',
  warn: '#F59E0B',
  danger: '#EF4444',
};

const TONE_BG: Record<NonNullable<KpiTileProps['tone']>, string> = {
  neutral: 'bg-slate-100 text-[#64748B]',
  blue: 'bg-blue-50 text-[#2563EB]',
  ok: 'bg-emerald-50 text-[#10B981]',
  warn: 'bg-amber-50 text-[#D97706]',
  danger: 'bg-red-50 text-[#DC2626]',
};

export const KpiTile: React.FC<KpiTileProps> = ({
  label,
  value,
  subtext,
  tone = 'blue',
  progress,
  icon,
  active = false,
  onClick,
}) => {
  const interactive = Boolean(onClick);
  const Tag = interactive ? 'button' : 'div';
  const barColor = TONE_COLOR[tone];

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`group relative flex flex-col justify-between rounded-xl border p-3.5 sm:p-5 text-left transition-colors duration-150 ${
        active
          ? 'border-[#2563EB] bg-[#FFFFFF] ring-2 ring-[#2563EB]/15'
          : 'border-[#E2E8F0] bg-[#FFFFFF]'
      } ${interactive ? 'cursor-pointer hover:border-[#CBD5E1]' : ''}`}
    >
      <div>
        {icon && (
          <div
            className={`mb-2.5 sm:mb-3.5 inline-flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-lg ${TONE_BG[tone]}`}
          >
            {icon}
          </div>
        )}

        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl sm:text-3xl font-bold leading-none tracking-tight text-[#0F172A] tabular-nums">
            {value}
          </span>
          {subtext && (
            <span className="truncate text-[11px] sm:text-[11.5px] font-medium text-[#64748B]">
              {subtext}
            </span>
          )}
        </div>

        <p className="mt-1.5 text-[12px] sm:text-[13px] font-medium text-[#64748B] leading-snug">
          {label}
        </p>
      </div>

      {typeof progress === 'number' && (
        <div className="ent-progress-track mt-3 sm:mt-4 h-1.5">
          <div
            className="ent-progress-bar"
            style={{
              width: `${Math.max(8, Math.min(100, progress))}%`,
              backgroundColor: barColor,
            }}
          />
        </div>
      )}
    </Tag>
  );
};
