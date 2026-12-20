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
      className={`rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] ${className}`}
    >
      {(title || actions || meta) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F1F5F9] px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              {title && (
                <h2 className="text-[15.5px] font-bold tracking-[-0.01em] text-[#0F172A]">
                  {title}
                </h2>
              )}
              {meta && (
                <span className="rounded-full bg-[#F8FAFC] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#64748B]">
                  {meta}
                </span>
              )}
            </div>
            {subtitle && (
              <p className="mt-0.5 text-[12.5px] text-[#64748B]">{subtitle}</p>
            )}
          </div>
          {actions && (
            <div className="flex w-full sm:w-auto min-w-0 flex-wrap items-center gap-2">
              {actions}
            </div>
          )}
        </div>
      )}
      <div className={noPadding ? '' : 'p-4 sm:p-6'}>{children}</div>
    </section>
  );
};
