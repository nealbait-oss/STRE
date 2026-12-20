import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  CheckSquare,
  ClipboardPaste,
  ImagePlus,
  Loader2,
  WifiOff,
  X,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { FieldGroup } from '../ui/FormControls';
import { useStreStore } from '../../store/useStreStore';
import {
  extractImageFilesFromClipboard,
  validateImageFile,
} from '../../services/evidenceService';
import { formatTaskCode } from '../../services/tasksService';

interface PreviewItem {
  id: string;
  file: File;
  previewUrl: string;
}

export const SubmitEvidenceModal: React.FC = () => {
  const evidenceModalTaskId = useStreStore((s) => s.evidenceModalTaskId);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const tasks = useStreStore((s) => s.tasks);
  const departments = useStreStore((s) => s.departments);
  const taskChecklists = useStreStore((s) => s.taskChecklists);
  const toggleChecklistItem = useStreStore((s) => s.toggleChecklistItem);
  const isOnline = useStreStore((s) => s.isOnline);
  const submitTaskWithEvidence = useStreStore((s) => s.submitTaskWithEvidence);

  const task = evidenceModalTaskId
    ? tasks.find((t) => t.id === evidenceModalTaskId) ?? null
    : null;

  const taskDept = task?.department_id
    ? departments.find((d) => d.id === task.department_id) ?? null
    : null;
  const taskChecklist = task ? taskChecklists.filter((c) => c.task_id === task.id) : [];
  const pendingRequiredSteps = taskChecklist.filter(
    (c) => c.is_required && !c.is_completed
  ).length;

  const [items, setItems] = useState<PreviewItem[]>([]);
  const [note, setNote] = useState('');
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const cleanupPreviews = useCallback((list: PreviewItem[]) => {
    list.forEach((it) => URL.revokeObjectURL(it.previewUrl));
  }, []);

  const handleClose = useCallback(() => {
    if (uploading) return;
    setItems((prev) => {
      cleanupPreviews(prev);
      return [];
    });
    setNote('');
    setError('');
    setDragging(false);
    openEvidenceModal(null);
  }, [uploading, cleanupPreviews, openEvidenceModal]);

  const appendFiles = useCallback((incoming: File[]) => {
    setError('');
    const valid: PreviewItem[] = [];
    for (const file of incoming) {
      const err = validateImageFile(file);
      if (err) {
        setError(err);
        continue;
      }
      valid.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (valid.length > 0) {
      setItems((prev) => [...prev, ...valid].slice(0, 8));
    }
  }, []);

  useEffect(() => {
    if (!task) return;
    const onPaste = (e: ClipboardEvent) => {
      const pastedImages = extractImageFilesFromClipboard(e.clipboardData);
      if (pastedImages.length > 0) {
        e.preventDefault();
        appendFiles(pastedImages);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [task, appendFiles]);

  useEffect(() => {
    if (!task) {
      setItems((prev) => {
        cleanupPreviews(prev);
        return [];
      });
      setNote('');
      setError('');
    }
  }, [task, cleanupPreviews]);

  const removeItem = (id: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task) return;
    if (pendingRequiredSteps > 0) {
      setError('Marca todos los pasos obligatorios del checklist antes de enviar.');
      return;
    }
    if (items.length === 0) {
      setError('Debes adjuntar al menos 1 captura de evidencia para enviar a validación.');
      return;
    }

    setUploading(true);
    setError('');
    try {
      await submitTaskWithEvidence(
        task.id,
        items.map((i) => i.file),
        note
      );
      cleanupPreviews(items);
      setItems([]);
      setNote('');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo subir la evidencia. Verifica tu conexión.'
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={Boolean(task)}
      onClose={handleClose}
      title="Completar tarea"
      subtitle={task ? formatTaskCode(task.id) : undefined}
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Clean Task Summary Pill */}
        {task && (
          <div className="flex items-center gap-3.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#10B981] text-white">
              <Check className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[14px] font-bold text-[#0F172A]">{task.title}</p>
              <p className="text-[12px] text-[#64748B]">
                {taskDept?.name ?? 'General'} · {task.due_date}
                {task.due_time ? `, ${task.due_time.slice(0, 5)}` : ''}
              </p>
            </div>
          </div>
        )}

        {!isOnline && (
          <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-[12px] font-medium text-[#B45309]">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>
              Sin conexión. Tu entrega se guardará localmente y se subirá al volver internet.
            </span>
          </div>
        )}

        {taskChecklist.length > 0 && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2">
            <div className="flex items-center justify-between text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#0F172A]">
                <CheckSquare className="h-4 w-4 text-[#2563EB]" />
                Checklist ({taskChecklist.filter((c) => c.is_completed).length}/{taskChecklist.length})
              </span>
              {pendingRequiredSteps > 0 && (
                <span className="font-mono text-[10.5px] font-semibold text-[#D97706]">
                  {pendingRequiredSteps} pendiente(s)
                </span>
              )}
            </div>
            <ul className="space-y-1.5">
              {taskChecklist.map((step) => (
                <li key={step.id}>
                  <label className="flex items-center gap-2.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 text-[12.5px] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={step.is_completed}
                      onChange={(e) => void toggleChecklistItem(step.id, e.target.checked)}
                      className="h-4 w-4 accent-[#2563EB] cursor-pointer"
                    />
                    <span
                      className={
                        step.is_completed
                          ? 'line-through text-[#64748B]'
                          : 'font-medium text-[#0F172A]'
                      }
                    >
                      {step.title}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Dashed Photo Upload Box ("Adjuntar evidencia" -> Camera -> "Subir foto" -> "Min. 1 imagen") */}
        <div className="space-y-2">
          <p className="text-[13px] font-semibold text-[#0F172A]">Adjuntar evidencia</p>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const dropped = Array.from(e.dataTransfer.files);
              if (dropped.length > 0) appendFiles(dropped);
            }}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition-colors ${
              dragging
                ? 'border-[#2563EB] bg-blue-50/40'
                : 'border-[#CBD5E1] bg-[#F8FAFC] hover:border-[#94A3B8]'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => {
                const selected = e.target.files ? Array.from(e.target.files) : [];
                if (selected.length > 0) appendFiles(selected);
                e.target.value = '';
              }}
            />

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const selected = e.target.files ? Array.from(e.target.files) : [];
                if (selected.length > 0) appendFiles(selected);
                e.target.value = '';
              }}
            />

            <Camera className="h-9 w-9 text-[#334155]" strokeWidth={1.6} />
            <p className="mt-2.5 text-[14.5px] font-semibold text-[#0F172A]">Subir foto</p>
            <p className="mt-0.5 text-[12.5px] text-[#64748B]">Min. 1 imagen</p>

            <div
              className="mt-4 grid w-full max-w-xs grid-cols-2 gap-2.5"
              onClick={(e) => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#2563EB] bg-blue-50/70 md:border-[#E2E8F0] md:bg-[#FFFFFF] px-3 text-[13px] font-semibold text-[#2563EB] md:text-[#334155] hover:bg-[#F8FAFC] transition-colors"
              >
                <Camera className="h-4 w-4 shrink-0" />
                Cámara
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 text-[13px] font-semibold text-[#334155] hover:bg-[#F8FAFC] transition-colors"
              >
                <ImagePlus className="h-4 w-4 shrink-0" />
                Galería
              </button>
            </div>

            <p className="mt-2.5 hidden sm:inline-flex items-center gap-1.5 text-[11px] text-[#64748B]">
              <ClipboardPaste className="h-3 w-3" />
              O pega una captura con Ctrl + V
            </p>
          </div>
        </div>

        {/* Previews (large crisp view in mobile before sending) */}
        {items.length > 0 && (
          <div className={`grid gap-3 ${items.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
            {items.map((item) => (
              <div
                key={item.id}
                className="group relative overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]"
              >
                <img
                  src={item.previewUrl}
                  alt={item.file.name}
                  className={`w-full object-cover ${
                    items.length === 1 ? 'h-56 max-h-64' : 'h-36'
                  }`}
                />
                <button
                  type="button"
                  onClick={() => removeItem(item.id)}
                  className="absolute right-2 top-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFFFFF]/95 text-[#0F172A] shadow-sm hover:text-[#DC2626]"
                  title="Quitar imagen"
                  aria-label="Quitar imagen"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        <FieldGroup label="Nota (opcional)">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Comentarios breves de tu entrega..."
            className="ent-textarea resize-none"
          />
        </FieldGroup>

        {error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2 text-[12px] text-[#DC2626]">
            {error}
          </div>
        )}

        {/* Full-Width Primary Submit Button (high contrast in Light & Dark) */}
        <button
          type="submit"
          disabled={items.length === 0 || pendingRequiredSteps > 0 || uploading}
          className="flex min-h-[48px] h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#2563EB] text-[14.5px] font-semibold text-white hover:bg-[#1D4ED8] disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
        >
          {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
          {isOnline ? 'Enviar' : 'Guardar para Sincronizar'}
        </button>
      </form>
    </Modal>
  );
};
