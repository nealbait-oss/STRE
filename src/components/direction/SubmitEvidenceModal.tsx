import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ClipboardPaste, ImagePlus, Upload, X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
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
  const submitTaskWithEvidence = useStreStore((s) => s.submitTaskWithEvidence);

  const task = evidenceModalTaskId
    ? tasks.find((t) => t.id === evidenceModalTaskId) ?? null
    : null;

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

  // Soporte nativo de pegado desde portapapeles (Ctrl + V) mientras el modal está abierto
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

  // Limpiar object URLs al cerrar o cambiar de tarea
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
          : 'No se pudo subir la evidencia. Verifica que el bucket task-evidences esté configurado.'
      );
    } finally {
      setUploading(false);
    }
  };

  return (
    <Modal
      open={Boolean(task)}
      onClose={handleClose}
      title="Entrega y Evidencia"
      subtitle={
        task
          ? `${formatTaskCode(task.id)} · ${task.title}`
          : 'Adjunta respaldo visual antes de enviar a validación.'
      }
      maxWidthClass="max-w-xl"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Dropzone + File Picker + Ctrl+V Paste Hint */}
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
          className={`flex cursor-pointer flex-col items-center justify-center rounded-[6px] border border-dashed px-4 py-6 text-center transition-colors ${
            dragging
              ? 'border-[#FFFFFF] bg-[#202020]'
              : 'border-[#383838] bg-[#101010] hover:border-[#555555] hover:bg-[#161616]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif"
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

          <div className="flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#303030] bg-[#1A1A1A] text-[#F5F5F5]">
            <ImagePlus className="h-4 w-4" strokeWidth={1.5} />
          </div>

          <p className="mt-2.5 text-[12.5px] font-medium text-[#F5F5F5]">
            Arrastra tus capturas aquí o selecciona desde tu dispositivo
          </p>

          <div
            className="mt-2.5 flex flex-wrap items-center justify-center gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            <Button
              variant="secondary"
              size="xs"
              onClick={() => cameraInputRef.current?.click()}
            >
              <Camera className="h-3.5 w-3.5" strokeWidth={1.5} />
              Tomar foto con cámara
            </Button>
            <Button
              variant="secondary"
              size="xs"
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Elegir de galería / archivos
            </Button>
          </div>

          <p className="mt-2 hidden sm:inline-flex items-center gap-1.5 text-[11.5px] text-[#A0A0A0]">
            <ClipboardPaste className="h-3.5 w-3.5 text-[#707070]" strokeWidth={1.5} />
            En escritorio también puedes pegar directo con{' '}
            <kbd className="rounded-[3px] border border-[#303030] bg-[#1A1A1A] px-1.5 py-0.5 font-mono text-[10px] text-[#F5F5F5]">
              Ctrl + V
            </kbd>
          </p>
          <p className="mt-1 font-mono text-[10px] text-[#707070]">
            PNG, JPG, WEBP o GIF · Máx. 10 MB por imagen · Mínimo 1 captura obligatoria
          </p>
        </div>

        {/* Attached Thumbnails Preview */}
        {items.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono uppercase text-[#A0A0A0]">
                CAPTURAS ADJUNTAS ({items.length})
              </span>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="text-[#D4D4D4] hover:text-[#FFFFFF]"
              >
                + Añadir más
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {items.map((item) => (
                <div
                  key={item.id}
                  className="group relative overflow-hidden rounded-[4px] border border-[#303030] bg-[#0D0D0D]"
                >
                  <img
                    src={item.previewUrl}
                    alt={item.file.name}
                    className="h-24 w-full object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-[3px] border border-[#303030] bg-[#0A0A0A]/90 text-[#F5F5F5] hover:border-[#C75B5B] hover:text-[#C75B5B]"
                    title="Quitar imagen"
                  >
                    <X className="h-3 w-3" />
                  </button>
                  <div className="border-t border-[#242424] px-2 py-1">
                    <p className="truncate font-mono text-[10px] text-[#A0A0A0]">
                      {item.file.name}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Optional Note */}
        <FieldGroup label="Nota de entrega (opcional)">
          <textarea
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Resume brevemente lo ejecutado o detalles clave para quien valida..."
            className="ent-textarea resize-none"
          />
        </FieldGroup>

        {error && (
          <div className="rounded-[4px] border border-[#4D2626] bg-[#1E1313] px-3 py-2 text-[12px] text-[#C75B5B]">
            {error}
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262626] pt-3.5">
          <span className="font-mono text-[10.5px] text-[#707070]">
            {items.length === 0
              ? 'REQUISITO: ADJUNTA AL MENOS 1 CAPTURA'
              : `${items.length} CAPTURA(S) LISTA(S) PARA VALIDACIÓN`}
          </span>

          <div className="flex items-center gap-2">
            <Button variant="tertiary" onClick={handleClose} disabled={uploading}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={uploading}
              disabled={items.length === 0 || uploading}
            >
              <Upload className="h-3.5 w-3.5" strokeWidth={1.5} />
              Enviar a Validación
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
