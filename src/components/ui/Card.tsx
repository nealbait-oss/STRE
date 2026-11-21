import React from 'react';

interface CardProps {
  title?: string;
  subtitle?: string;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  noPadding?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Card: React.FC<CardProps> = ({
  title,
  subtitle,
  meta,
  actions,
  noPadding = false,
  className = '',
  children,
}) => {
  return (
    <section
      className={`rounded-[6px] border border-white/[0.07] bg-[#12151B] ${className}`}
    >
      {(title || actions || meta) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {title && (
                <h2 className="text-[12.5px] font-semibold tracking-[-0.01em] text-[#F5F5F5]">
                  {title}
                </h2>
              )}
              {meta && <span className="font-mono text-[11px] text-[#6B7280]">{meta}</span>}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-[11.5px] text-[#9CA3AF]">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5'}>{children}</div>
    </section>
  );
};
