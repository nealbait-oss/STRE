import React from 'react';
import { X } from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';

export const ToastContainer: React.FC = () => {
  const toasts = useStreStore((s) => s.toasts);
  const dismissToast = useStreStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-14 right-4 z-[60] flex w-80 flex-col gap-2 pointer-events-none">
      {toasts.map((toast) => {
        const dotColor =
          toast.tone === 'ok'
            ? '#22C55E'
            : toast.tone === 'risk'
              ? '#F59E0B'
              : toast.tone === 'danger'
                ? '#EF4444'
                : '#2563EB';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3 shadow-lg"
          >
            <span
              className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-[#0F172A] leading-snug">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-[12px] text-[#64748B] leading-snug">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-0.5 text-[#94A3B8] hover:text-[#0F172A]"
              aria-label="Cerrar notificación"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
