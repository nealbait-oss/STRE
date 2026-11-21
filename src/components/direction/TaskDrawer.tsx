import React, { useState } from 'react';
import {
  Check,
  Image as ImageIcon,
  Lock,
  Maximize2,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import {
  canUserApproveTask,
  formatTaskCode,
  isTaskAtRisk,
} from '../../services/tasksService';
import { computeObjectiveProgress } from '../../services/objectivesService';
import { getDirectSupervisor } from '../../services/teamService';
import { CommentType, TaskStatus } from '../../types/stre';
import { Drawer } from '../ui/Drawer';
import { Button } from '../ui/Button';
import {
  CommentTypeTag,
  getObjectiveToneColor,
  PriorityIndicator,
} from '../ui/StatusIndicator';

interface TaskDrawerProps {
  taskId: string | null;
  onClose: () => void;
}

const STATUS_OPTIONS: { id: TaskStatus; label: string }[] = [
  { id: 'pendiente', label: 'Pendiente' },
  { id: 'en_curso', label: 'En curso' },
  { id: 'en_validacion', label: 'Validación' },
  { id: 'completado', label: 'Completado' },
];

export const TaskDrawer: React.FC<TaskDrawerProps> = ({ taskId, onClose }) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const taskComments = useStreStore((s) => s.taskComments);

  const transitionTaskStatus = useStreStore((s) => s.transitionTaskStatus);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const reassignTask = useStreStore((s) => s.reassignTask);
  const approveTask = useStreStore((s) => s.approveTask);
  const rejectTask = useStreStore((s) => s.rejectTask);
  const addTaskComment = useStreStore((s) => s.addTaskComment);
  const deleteTask = useStreStore((s) => s.deleteTask);

  const [commentType, setCommentType] = useState<CommentType>('comentario');
  const [commentText, setCommentText] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectError, setRejectError] = useState('');
  const [sending, setSending] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; note: string } | null>(null);

  const task = taskId ? tasks.find((t) => t.id === taskId) ?? null : null;
  if (!task || !currentProfile) return null;

  const objective = task.objective_id
    ? objectives.find((o) => o.id === task.objective_id)
    : undefined;
  const assignee = task.assigned_to ? profiles.find((p) => p.id === task.assigned_to) : undefined;
  const directSupervisor = getDirectSupervisor(profiles, task.assigned_to);
  const approver = task.approved_by ? profiles.find((p) => p.id === task.approved_by) : undefined;
  const dept = task.department_id
    ? departments.find((d) => d.id === task.department_id)
    : undefined;
  const evidences = taskEvidences.filter((e) => e.task_id === task.id);
  const comments = taskComments.filter((c) => c.task_id === task.id);

  const isOperario = currentProfile.role === 'operario';
  const canApprove = canUserApproveTask(currentProfile, task, profiles);
  const canReassign =
    currentProfile.role === 'gerente' ||
    (currentProfile.role === 'jefe' && task.department_id === currentProfile.department_id);
  const canDelete =
    currentProfile.role === 'gerente' ||
    (currentProfile.role === 'jefe' && task.department_id === currentProfile.department_id);
  const atRisk = isTaskAtRisk(task, comments);
  const objPct = objective ? computeObjectiveProgress(objective) : 0;

  const assignableProfiles =
    currentProfile.role === 'jefe'
      ? profiles.filter(
          (p) => p.department_id === currentProfile.department_id || p.reports_to === currentProfile.id
        )
      : profiles;

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) return;
    setSending(true);
    try {
      await addTaskComment(task.id, commentType, commentText);
      setCommentText('');
      setCommentType('comentario');
    } finally {
      setSending(false);
    }
  };

  const handleReject = async () => {
    if (!rejectReason.trim()) {
      setRejectError('Ingresa el motivo de la observación antes de devolver la tarea.');
      return;
    }
    setRejectError('');
    setRejecting(true);
    try {
      await rejectTask(task.id, rejectReason);
      setRejectReason('');
      setShowRejectInput(false);
    } catch {
      // handled by store toast
    } finally {
      setRejecting(false);
    }
  };

  return (
    <>
      <Drawer
        open={Boolean(task)}
        onClose={onClose}
        code={`${formatTaskCode(task.id)} · ${dept?.name.toUpperCase() ?? 'GENERAL'}${
          atRisk ? ' · EN RIESGO' : ''
        }`}
        title={task.title}
        widthClass="max-w-[540px]"
        headerActions={
          canDelete ? (
            <button
              type="button"
              onClick={() => {
                void deleteTask(task).then(onClose);
              }}
              className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#A0A0A0] hover:bg-[#261616] hover:text-[#C75B5B]"
              title="Eliminar tarea"
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          ) : undefined
        }
        footer={
          <form onSubmit={(e) => void handleSendComment(e)} className="space-y-2">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'comentario', label: 'Comentario' },
                  { id: 'sugerencia', label: 'Sugerencia' },
                  { id: 'bloqueo', label: 'Reportar bloqueo' },
                ] as { id: CommentType; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCommentType(opt.id)}
                  className={`h-6 rounded-[3px] border px-2 text-[11px] font-medium transition-colors ${
                    commentType === opt.id
                      ? 'border-[#FFFFFF] bg-[#242424] text-[#FFFFFF]'
                      : 'border-[#303030] bg-[#141414] text-[#A0A0A0] hover:text-[#F5F5F5]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={
                  commentType === 'bloqueo'
                    ? 'Describe el problema operativo (marcará la tarea en riesgo)...'
                    : commentType === 'sugerencia'
                      ? 'Propón una mejora de proceso...'
                      : 'Escribe un comentario...'
                }
                className="ent-input flex-1"
              />
              <Button
                type="submit"
                variant="primary"
                size="sm"
                loading={sending}
                disabled={!commentText.trim()}
              >
                <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
              </Button>
            </div>
          </form>
        }
      >
        {/* Status Switcher */}
        <div>
          <p className="ent-label">Estado de ejecución</p>
          <div className="grid grid-cols-4 gap-1 rounded-[4px] border border-[#303030] bg-[#0D0D0D] p-1">
            {STATUS_OPTIONS.map((st) => {
              const active = task.status === st.id;
              const lockedDone = st.id === 'completado' && isOperario;
              return (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => void transitionTaskStatus(task.id, st.id)}
                  className={`flex h-7 items-center justify-center gap-1 rounded-[3px] text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-[#FFFFFF] text-[#0A0A0A]'
                      : 'text-[#A0A0A0] hover:bg-[#202020] hover:text-[#F5F5F5]'
                  }`}
                >
                  {lockedDone && <Lock className="h-2.5 w-2.5" strokeWidth={1.75} />}
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Mandatory Evidence Delivery & Validation Gate */}
        <div className="rounded-[6px] border border-[#303030] bg-[#1A1A1A] p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#F5F5F5]">Validación con evidencia visual</span>
              {(task.rejection_count ?? 0) > 0 && (
                <span className="rounded-[2px] border border-[#3A3022] bg-[#181511] px-1.5 py-0.5 font-mono text-[10px] text-[#C4934A]">
                  {task.rejection_count} devolución(es)
                </span>
              )}
            </div>
            <span className="font-mono text-[10px] text-[#A0A0A0] truncate">
              {directSupervisor
                ? `VALIDA: ${directSupervisor.full_name.toUpperCase()}`
                : 'JEFE / GERENTE'}
            </span>
          </div>

          {/* Operario (or assignee) submit-with-evidence trigger */}
          {(task.status === 'pendiente' || task.status === 'en_curso') && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[4px] border border-[#262626] bg-[#141414] px-3 py-2.5">
              <p className="text-[11.5px] text-[#A0A0A0]">
                Adjunta al menos 1 captura para enviar esta tarea a validación.
              </p>
              <Button
                variant="primary"
                size="xs"
                onClick={() => openEvidenceModal(task.id)}
              >
                <Upload className="h-3 w-3" strokeWidth={1.5} />
                Entregar con evidencia
              </Button>
            </div>
          )}

          {/* Review Controls for Jefe / Gerente */}
          {task.status === 'en_validacion' &&
            (canApprove ? (
              <div className="space-y-2.5">
                <div className="flex items-center gap-2">
                  <Button
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    onClick={() => void approveTask(task.id)}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Aprobar
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowRejectInput((v) => !v);
                      setRejectError('');
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Observar / Devolver
                  </Button>
                </div>

                {showRejectInput && (
                  <div className="space-y-2 rounded-[4px] border border-[#3A3022] bg-[#15120E] p-2.5">
                    <label className="block text-[11px] font-medium text-[#D4D4D4]">
                      Motivo obligatorio de la observación *
                    </label>
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => {
                        setRejectReason(e.target.value);
                        if (rejectError) setRejectError('');
                      }}
                      placeholder="Indica qué falta o qué debe corregir el operario para volver a enviar evidencia..."
                      className="ent-textarea resize-none"
                    />
                    {rejectError && <p className="text-[11px] text-[#C75B5B]">{rejectError}</p>}
                    <div className="flex justify-end gap-2">
                      <Button
                        variant="tertiary"
                        size="xs"
                        onClick={() => {
                          setShowRejectInput(false);
                          setRejectReason('');
                          setRejectError('');
                        }}
                      >
                        Cancelar
                      </Button>
                      <Button
                        variant="destructive"
                        size="xs"
                        loading={rejecting}
                        disabled={!rejectReason.trim() || rejecting}
                        onClick={() => void handleReject()}
                      >
                        Devolver a En curso
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-[4px] border border-[#3A3022] bg-[#181511] px-2.5 py-2 text-[11.5px] text-[#C4934A]">
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span>
                  En espera de validación por{' '}
                  {directSupervisor
                    ? `${directSupervisor.full_name} (${directSupervisor.job_title})`
                    : 'Jefatura o Gerencia'}{' '}
                  antes de pasar a completado.
                </span>
              </div>
            ))}

          {task.status === 'completado' && approver && (
            <p className="font-mono text-[11px] text-[#5E9E76]">
              APROBADA POR {approver.full_name.toUpperCase()}
              {task.approved_at
                ? ` · ${new Date(task.approved_at).toLocaleString('es-PE', {
                    day: '2-digit',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}`
                : ''}
            </p>
          )}
        </div>

        {/* High-Resolution Evidence Gallery */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <p className="ent-label mb-0 inline-flex items-center gap-1.5">
              <ImageIcon className="h-3 w-3" strokeWidth={1.5} />
              Evidencias adjuntas ({evidences.length})
            </p>
            {task.status !== 'completado' && (
              <button
                type="button"
                onClick={() => openEvidenceModal(task.id)}
                className="text-[11px] text-[#A0A0A0] hover:text-[#FFFFFF]"
              >
                + Subir capturas
              </button>
            )}
          </div>

          {evidences.length === 0 ? (
            <div className="rounded-[4px] border border-dashed border-[#2A2A2A] py-4 text-center text-[12px] text-[#707070]">
              Sin capturas de evidencia registradas aún.
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5">
              {evidences.map((ev) => {
                const uploader = profiles.find((p) => p.id === ev.uploaded_by);
                return (
                  <div
                    key={ev.id}
                    className="group overflow-hidden rounded-[6px] border border-[#303030] bg-[#141414]"
                  >
                    <button
                      type="button"
                      onClick={() => setLightboxImage({ url: ev.image_url, note: ev.note })}
                      className="relative block w-full overflow-hidden bg-[#0A0A0A]"
                      title="Ampliar en alta resolución"
                    >
                      <img
                        src={ev.image_url}
                        alt={ev.note || 'Evidencia de tarea'}
                        className="h-28 w-full object-cover transition-transform duration-150 group-hover:scale-[1.02]"
                      />
                      <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-[3px] border border-[#383838] bg-[#0A0A0A]/85 text-[#F5F5F5] opacity-0 group-hover:opacity-100 transition-opacity">
                        <Maximize2 className="h-3 w-3" />
                      </span>
                    </button>
                    <div className="border-t border-[#242424] px-2.5 py-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-1 text-[#A0A0A0]">
                        <span className="truncate font-medium text-[#D4D4D4]">
                          {uploader?.full_name ?? 'Colaborador'}
                        </span>
                        <span className="font-mono text-[9.5px] text-[#707070] shrink-0">
                          {new Date(ev.created_at).toLocaleDateString('es-PE', {
                            day: '2-digit',
                            month: 'short',
                          })}
                        </span>
                      </div>
                      {ev.note && (
                        <p className="mt-0.5 line-clamp-2 text-[11px] text-[#A0A0A0]">{ev.note}</p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Description */}
        {task.description && (
          <div>
            <p className="ent-label">Detalle</p>
            <p className="text-[12.5px] leading-relaxed text-[#D4D4D4]">{task.description}</p>
          </div>
        )}

        {/* Metadata + Inline Reassignment */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-[4px] border border-[#262626] bg-[#1A1A1A] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.05em] text-[#707070]">Responsable</p>
            {canReassign ? (
              <select
                value={task.assigned_to ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const nextProf = nextId ? profiles.find((p) => p.id === nextId) : null;
                  void reassignTask(
                    task.id,
                    nextId,
                    currentProfile.role === 'gerente'
                      ? nextProf?.department_id ?? task.department_id
                      : task.department_id
                  );
                }}
                className="mt-1 h-6 w-full rounded-[3px] border border-[#303030] bg-[#0D0D0D] px-1.5 text-[11.5px] text-[#F5F5F5] focus:border-[#FFFFFF] focus:outline-none"
              >
                <option value="">Sin asignar</option>
                {assignableProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            ) : (
              <>
                <p className="mt-0.5 text-[12px] font-medium text-[#F5F5F5] truncate">
                  {assignee?.full_name ?? 'Sin asignar'}
                </p>
                <p className="text-[10.5px] text-[#A0A0A0] truncate">{assignee?.job_title ?? ''}</p>
              </>
            )}
          </div>
          <div className="rounded-[4px] border border-[#262626] bg-[#1A1A1A] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.05em] text-[#707070]">Fecha límite</p>
            <p className="mt-0.5 font-mono text-[12px] text-[#F5F5F5]">{task.due_date}</p>
            <p className="text-[10.5px] text-[#707070]">
              {task.completed_at
                ? `Cerrada ${task.completed_at.slice(0, 10)}`
                : atRisk
                  ? 'En riesgo'
                  : 'En plazo'}
            </p>
          </div>
          <div className="rounded-[4px] border border-[#262626] bg-[#1A1A1A] px-3 py-2">
            <p className="text-[10px] uppercase tracking-[0.05em] text-[#707070]">Prioridad</p>
            <div className="mt-1">
              <PriorityIndicator priority={task.priority} />
            </div>
          </div>
        </div>

        {/* Linked Goal */}
        {objective && (
          <div className="rounded-[6px] border border-[#262626] bg-[#1A1A1A] p-3">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono text-[#A0A0A0]">META VINCULADA</span>
              <span className="font-mono font-semibold text-[#FFFFFF]">{objPct}%</span>
            </div>
            <p className="mt-1 text-[12.5px] font-medium text-[#F5F5F5]">{objective.title}</p>
            <div className="ent-progress-track mt-2">
              <div
                className="ent-progress-bar"
                style={{
                  width: `${objPct}%`,
                  backgroundColor: getObjectiveToneColor(objective.status),
                }}
              />
            </div>
          </div>
        )}

        {/* Activity Thread */}
        <div className="space-y-2">
          <p className="ent-label">Actividad, observaciones y bloqueos ({comments.length})</p>
          {comments.length === 0 ? (
            <p className="rounded-[4px] border border-dashed border-[#2A2A2A] py-4 text-center text-[12px] text-[#707070]">
              Sin mensajes registrados todavía.
            </p>
          ) : (
            <div className="divide-y divide-[#242424] rounded-[6px] border border-[#262626] bg-[#1A1A1A]">
              {comments.map((c) => {
                const author = profiles.find((p) => p.id === c.author_id);
                return (
                  <div key={c.id} className="px-3 py-2.5 text-[12px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-medium text-[#F5F5F5] truncate">
                          {author?.full_name ?? 'Usuario'}
                        </span>
                        <CommentTypeTag type={c.type} />
                      </div>
                      <span className="font-mono text-[10px] text-[#707070] shrink-0">
                        {new Date(c.created_at).toLocaleDateString('es-PE', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-[#D4D4D4] leading-snug">{c.content}</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Drawer>

      {/* High-Res Evidence Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/92 p-6"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#383838] bg-[#141414] text-[#FFFFFF] hover:bg-[#222222]"
            aria-label="Cerrar vista previa"
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.note || 'Evidencia ampliada'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[84vh] max-w-[92vw] rounded-[6px] border border-[#303030] object-contain"
          />
          {lightboxImage.note && (
            <p
              onClick={(e) => e.stopPropagation()}
              className="mt-3 max-w-2xl rounded-[4px] border border-[#303030] bg-[#141414] px-4 py-2 text-[12.5px] text-[#F5F5F5]"
            >
              {lightboxImage.note}
            </p>
          )}
        </div>
      )}
    </>
  );
};
