import React, { useEffect } from 'react';
import { X } from 'lucide-react';

interface DrawerProps {
  open: boolean;
  onClose: () => void;
  code?: string;
  title: string;
  subtitle?: string;
  headerActions?: React.ReactNode;
  footer?: React.ReactNode;
  widthClass?: string;
  children: React.ReactNode;
}

export const Drawer: React.FC<DrawerProps> = ({
  open,
  onClose,
  code,
  title,
  subtitle,
  headerActions,
  footer,
  widthClass = 'max-w-[480px]',
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end bg-slate-900/45 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        className={`flex h-[94dvh] max-h-[94dvh] md:h-full md:max-h-none w-full ${widthClass} flex-col rounded-t-2xl md:rounded-none border-t md:border-t-0 md:border-l border-[#E2E8F0] bg-[#FFFFFF] shadow-xl overflow-hidden`}
      >
        <div className="md:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-[#CBD5E1] shrink-0" />
        <div className="flex items-start justify-between gap-3 border-b border-[#F1F5F9] bg-[#FFFFFF] px-4 py-3.5 md:px-6 md:py-4">
          <div className="min-w-0">
            {code && (
              <p className="font-mono text-[11px] font-medium text-[#2563EB] mb-0.5">{code}</p>
            )}
            <h2 className="text-[16px] font-bold leading-snug text-[#0F172A]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[12.5px] text-[#64748B]">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:h-8 md:w-8 items-center justify-center rounded-xl md:rounded-lg text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A] transition-colors"
              aria-label="Cerrar panel"
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        <div
          className="flex-1 overflow-y-auto px-4 py-4 md:px-6 md:py-5 space-y-5"
          style={
            !footer
              ? { paddingBottom: 'max(1.25rem, env(safe-area-inset-bottom, 0px))' }
              : undefined
          }
        >
          {children}
        </div>

        {footer && (
          <div
            className="shrink-0 border-t border-[#F1F5F9] bg-[#FFFFFF] px-4 py-3 md:px-6 md:py-4"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
          >
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
};
