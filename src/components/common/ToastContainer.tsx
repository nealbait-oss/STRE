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
            ? '#5E9E76'
            : toast.tone === 'risk'
              ? '#C4934A'
              : toast.tone === 'danger'
                ? '#C75B5B'
                : '#FFFFFF';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-2.5 rounded-[4px] border border-[#3A3A3A] bg-[#1A1A1A] px-3.5 py-2.5"
          >
            <span
              className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
              style={{ backgroundColor: dotColor }}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium text-[#F5F5F5] leading-snug">
                {toast.title}
              </p>
              {toast.description && (
                <p className="mt-0.5 text-[11.5px] text-[#A0A0A0] leading-snug">
                  {toast.description}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              className="p-0.5 text-[#707070] hover:text-[#FFFFFF]"
              aria-label="Cerrar notificación"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>
        );
      })}
    </div>
  );
};
