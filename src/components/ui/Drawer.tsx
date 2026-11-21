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
  widthClass = 'max-w-[460px]',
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
      className="fixed inset-0 top-11 z-40 flex justify-end bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-modal="true"
        className={`flex h-full w-full ${widthClass} flex-col border-l border-[#303030] bg-[#141414]`}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#303030] bg-[#101010] px-5 py-3.5">
          <div className="min-w-0">
            {code && (
              <p className="font-mono text-[11px] text-[#A0A0A0] mb-0.5">{code}</p>
            )}
            <h2 className="text-[14px] font-semibold leading-snug text-[#F5F5F5]">
              {title}
            </h2>
            {subtitle && (
              <p className="mt-0.5 text-[12px] text-[#A0A0A0]">{subtitle}</p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {headerActions}
            <button
              type="button"
              onClick={onClose}
              className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#A0A0A0] hover:bg-[#202020] hover:text-[#FFFFFF] transition-colors"
              aria-label="Cerrar panel"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">{children}</div>

        {footer && (
          <div className="shrink-0 border-t border-[#303030] bg-[#101010] px-5 py-3">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
};
