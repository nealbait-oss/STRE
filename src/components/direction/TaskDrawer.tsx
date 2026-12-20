import React, { useEffect, useState } from 'react';
import {
  Check,
  CheckSquare,
  Eye,
  Image as ImageIcon,
  Loader2,
  Lock,
  Maximize2,
  Plus,
  Repeat,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import {
  canAssignTaskToMember,
  canUserApproveTask,
  canUserManageTask,
  formatTaskCode,
  getRecurrenceLabel,
  isTaskAtRisk,
  isTaskOverdue,
} from '../../services/tasksService';
import { computeObjectiveProgress } from '../../services/objectivesService';
import { CommentType, TaskEvidence, TaskStatus } from '../../types/stre';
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

const DELIVERY_GROUP_WINDOW_MS = 3 * 60 * 1000;

function formatEvidenceTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Fecha no disponible';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} · ${hh}:${mm}`;
}

interface EvidenceDeliveryBatch {
  batchNumber: number;
  uploadedBy: string;
  createdAt: string;
  items: TaskEvidence[];
}

function groupEvidenceDeliveries(evidences: TaskEvidence[]): EvidenceDeliveryBatch[] {
  if (evidences.length === 0) return [];
  const sortedAsc = [...evidences].sort(
    (a, b) => Date.parse(a.created_at) - Date.parse(b.created_at)
  );
  const batches: EvidenceDeliveryBatch[] = [];
  for (const ev of sortedAsc) {
    const last = batches[batches.length - 1];
    const lastItem = last?.items[last.items.length - 1];
    const diffMs = lastItem
      ? Math.abs(Date.parse(ev.created_at) - Date.parse(lastItem.created_at))
      : Number.POSITIVE_INFINITY;

    if (
      last &&
      last.uploadedBy === ev.uploaded_by &&
      !Number.isNaN(diffMs) &&
      diffMs <= DELIVERY_GROUP_WINDOW_MS
    ) {
      last.items.push(ev);
    } else {
      batches.push({
        batchNumber: batches.length + 1,
        uploadedBy: ev.uploaded_by,
        createdAt: ev.created_at,
        items: [ev],
      });
    }
  }
  return batches;
}

export const TaskDrawer: React.FC<TaskDrawerProps> = ({ taskId, onClose }) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const taskEvidences = useStreStore((s) => s.taskEvidences);
  const taskComments = useStreStore((s) => s.taskComments);
  const taskChecklists = useStreStore((s) => s.taskChecklists);

  const transitionTaskStatus = useStreStore((s) => s.transitionTaskStatus);
  const openEvidenceModal = useStreStore((s) => s.openEvidenceModal);
  const reassignTask = useStreStore((s) => s.reassignTask);
  const approveTask = useStreStore((s) => s.approveTask);
  const rejectTask = useStreStore((s) => s.rejectTask);
  const addTaskComment = useStreStore((s) => s.addTaskComment);
  const addChecklistItem = useStreStore((s) => s.addChecklistItem);
  const toggleChecklistItem = useStreStore((s) => s.toggleChecklistItem);
  const deleteChecklistItem = useStreStore((s) => s.deleteChecklistItem);
  const deleteTask = useStreStore((s) => s.deleteTask);

  const [commentType, setCommentType] = useState<CommentType>('comentario');
  const [commentText, setCommentText] = useState('');
  const [newStepTitle, setNewStepTitle] = useState('');
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectInput, setShowRejectInput] = useState(false);
  const [rejectError, setRejectError] = useState('');
  const [sending, setSending] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [approving, setApproving] = useState(false);
  const [transitioning, setTransitioning] = useState(false);
  const [addingStep, setAddingStep] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [selectedDelivery, setSelectedDelivery] = useState<'latest' | 'all' | number>('latest');
  const [lightboxImage, setLightboxImage] = useState<{
    url: string;
    note: string;
    author?: string;
    timestamp?: string;
  } | null>(null);

  const { company, companyRoles, permissions, canAssignTasks, canViewAllKpis, canManageCompany } =
    useAuthRole();

  useEffect(() => {
    setShowRejectInput(false);
    setRejectReason('');
    setRejectError('');
    setCommentText('');
    setNewStepTitle('');
    setConfirmDelete(false);
    setDeleting(false);
    setApproving(false);
    setTransitioning(false);
    setAddingStep(false);
    setSelectedDelivery('latest');
    setLightboxImage(null);
  }, [taskId]);

  const task = taskId ? tasks.find((t) => t.id === taskId) ?? null : null;
  if (!task || !currentProfile) return null;

  const objective = task.objective_id
    ? objectives.find((o) => o.id === task.objective_id)
    : undefined;
  const assignee = task.assigned_to ? profiles.find((p) => p.id === task.assigned_to) : undefined;
  const approver = task.approved_by ? profiles.find((p) => p.id === task.approved_by) : undefined;
  const dept = task.department_id
    ? departments.find((d) => d.id === task.department_id)
    : undefined;
  const evidences = taskEvidences.filter((e) => e.task_id === task.id);
  const comments = taskComments.filter((c) => c.task_id === task.id);
  const checklist = taskChecklists.filter((c) => c.task_id === task.id);
  const checklistDone = checklist.filter((c) => c.is_completed).length;
  const checklistPct =
    checklist.length > 0 ? Math.round((checklistDone / checklist.length) * 100) : 0;
  const recurrenceLabel = getRecurrenceLabel(task.recurrence_rule);

  const canApprove = canUserApproveTask(currentProfile, task, profiles, permissions, companyRoles, company);
  const canManage = canUserManageTask(currentProfile, task, profiles, permissions, companyRoles, company);
  const isGlobalDept = canViewAllKpis || canManageCompany;
  const canReassign =
    canManage &&
    canAssignTasks &&
    (isGlobalDept || task.department_id === currentProfile.department_id);
  const canDelete =
    canManage &&
    canAssignTasks &&
    (isGlobalDept || task.department_id === currentProfile.department_id);
  const overdue = isTaskOverdue(task);
  const atRisk = isTaskAtRisk(task, comments);
  const objPct = objective ? computeObjectiveProgress(objective) : 0;

  const deliveryBatches = groupEvidenceDeliveries(evidences);
  const activeDeliveryIdx =
    deliveryBatches.length === 0
      ? -1
      : selectedDelivery === 'latest'
        ? deliveryBatches.length - 1
        : selectedDelivery === 'all'
          ? -1
          : Math.max(0, Math.min(selectedDelivery, deliveryBatches.length - 1));
  const displayedEvidences =
    selectedDelivery === 'all'
      ? [...evidences].sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      : activeDeliveryIdx >= 0
        ? deliveryBatches[activeDeliveryIdx]?.items ?? []
        : [];
  const activeDeliveryBatch =
    activeDeliveryIdx >= 0 ? deliveryBatches[activeDeliveryIdx] ?? null : null;

  const assignableProfiles = profiles.filter((p) =>
    canAssignTaskToMember(currentProfile, p, companyRoles, permissions, company)
  );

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

  const handleApprove = async () => {
    if (approving) return;
    setApproving(true);
    try {
      await approveTask(task.id);
    } finally {
      setApproving(false);
    }
  };

  const handleTransitionStatus = async (nextStatus: TaskStatus) => {
    if (transitioning) return;
    setTransitioning(true);
    try {
      await transitionTaskStatus(task.id, nextStatus);
    } finally {
      setTransitioning(false);
    }
  };

  const handleAddChecklistStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newStepTitle.trim() || addingStep) return;
    setAddingStep(true);
    try {
      await addChecklistItem(task.id, newStepTitle, true);
      setNewStepTitle('');
    } finally {
      setAddingStep(false);
    }
  };

  const handleConfirmDeleteTask = async () => {
    if (deleting) return;
    setDeleting(true);
    try {
      await deleteTask(task);
      setConfirmDelete(false);
      onClose();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <>
      <Drawer
        open={Boolean(task)}
        onClose={onClose}
        code={`${formatTaskCode(task.id)} · ${dept?.name ?? 'General'}${
          atRisk ? ' · En riesgo' : ''
        }`}
        title="Detalle de tarea"
        widthClass="max-w-[520px]"
        headerActions={
          canDelete ? (
            confirmDelete ? (
              <div className="flex items-center gap-1.5">
                <span className="text-[11.5px] font-medium text-[#DC2626]">¿Eliminar?</span>
                <Button
                  variant="destructive"
                  size="xs"
                  loading={deleting}
                  onClick={() => void handleConfirmDeleteTask()}
                >
                  Sí
                </Button>
                <Button
                  variant="tertiary"
                  size="xs"
                  disabled={deleting}
                  onClick={() => setConfirmDelete(false)}
                >
                  No
                </Button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                title="Eliminar tarea"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.6} />
              </button>
            )
          ) : undefined
        }
        footer={
          <form onSubmit={(e) => void handleSendComment(e)} className="space-y-2.5">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'comentario', label: 'Comentario' },
                  { id: 'sugerencia', label: 'Sugerencia' },
                  { id: 'bloqueo', label: 'Bloqueo' },
                ] as { id: CommentType; label: string }[]
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setCommentType(opt.id)}
                  className={`min-h-[40px] md:min-h-0 md:h-7 rounded-lg border px-2.5 text-[12px] md:text-[11.5px] font-medium transition-colors ${
                    commentType === opt.id
                      ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                      : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B] hover:text-[#0F172A]'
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
                    ? 'Describe el problema operativo...'
                    : commentType === 'sugerencia'
                      ? 'Propón una mejora...'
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
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </div>
          </form>
        }
      >
        {/* Summary Card (Check Circle + Title + Assignee/Date) */}
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4">
          <div className="flex items-start gap-3.5 min-w-0">
            <span
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white ${
                task.status === 'completado' || task.status === 'en_validacion'
                  ? 'bg-[#10B981]'
                  : 'bg-[#2563EB]'
              }`}
            >
              <Check className="h-4 w-4" strokeWidth={2.4} />
            </span>
            <div className="min-w-0">
              <h3 className="text-[15.5px] font-bold leading-snug text-[#0F172A]">{task.title}</h3>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#64748B]">
                <span>
                  Por: {assignee?.full_name ?? 'Sin asignar'} ·{' '}
                  <span className={overdue ? 'font-semibold text-[#DC2626]' : ''}>
                    {task.due_date}
                    {task.due_time ? `, ${task.due_time.slice(0, 5)}` : ''}
                  </span>
                </span>
                {overdue && (
                  <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#DC2626]">
                    Vencida
                  </span>
                )}
              </p>
              {task.description && (
                <p className="mt-2 text-[13px] leading-relaxed text-[#475569]">
                  {task.description}
                </p>
              )}
            </div>
          </div>
          {recurrenceLabel && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-blue-50 px-2.5 py-0.5 text-[11px] font-medium text-[#2563EB]">
              <Repeat className="h-3 w-3" />
              {recurrenceLabel}
            </span>
          )}
        </div>

        {/* Visual Evidence Gallery & Approve / Observe Actions */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="inline-flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0F172A]">
              <ImageIcon className="h-4 w-4 text-[#64748B]" strokeWidth={1.75} />
              Evidencia adjunta ({evidences.length})
            </h4>
            {canManage && task.status !== 'completado' && (
              <button
                type="button"
                onClick={() => openEvidenceModal(task.id)}
                className="text-[12px] font-semibold text-[#2563EB] hover:underline"
              >
                + Subir foto
              </button>
            )}
          </div>

          {evidences.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-6 text-center space-y-2">
              <p className="text-[12.5px] text-[#64748B]">
                Sin capturas adjuntas todavía (Min. 1 imagen para validar).
              </p>
              {canManage && (task.status === 'pendiente' || task.status === 'en_curso') && (
                <Button variant="primary" size="xs" onClick={() => openEvidenceModal(task.id)}>
                  <Upload className="h-3.5 w-3.5" />
                  Subir foto y entregar
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {deliveryBatches.length > 1 && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {deliveryBatches.map((batch, idx) => {
                      const isActive = selectedDelivery !== 'all' && activeDeliveryIdx === idx;
                      return (
                        <button
                          key={batch.batchNumber}
                          type="button"
                          onClick={() => setSelectedDelivery(idx)}
                          className={`h-7 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors ${
                            isActive
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-[#FFFFFF] text-[#475569] border border-[#E2E8F0] hover:text-[#0F172A]'
                          }`}
                        >
                          Entrega #{batch.batchNumber}
                        </button>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => setSelectedDelivery('all')}
                      className={`h-7 rounded-lg px-2.5 text-[11.5px] font-medium transition-colors ${
                        selectedDelivery === 'all'
                          ? 'bg-[#2563EB] text-white font-semibold'
                          : 'bg-[#FFFFFF] text-[#64748B] border border-[#E2E8F0] hover:text-[#0F172A]'
                      }`}
                    >
                      Todas
                    </button>
                  </div>
                  {activeDeliveryBatch && (
                    <span className="font-mono text-[10.5px] text-[#64748B]">
                      {formatEvidenceTimestamp(activeDeliveryBatch.createdAt)}
                    </span>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                {displayedEvidences.map((ev) => {
                  const uploader = profiles.find((p) => p.id === ev.uploaded_by);
                  const authorName = uploader?.full_name ?? 'Colaborador';
                  const formattedTs = formatEvidenceTimestamp(ev.created_at);
                  return (
                    <div
                      key={ev.id}
                      className="group overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: ev.image_url,
                            note: ev.note,
                            author: authorName,
                            timestamp: formattedTs,
                          })
                        }
                        className="relative block w-full overflow-hidden bg-[#F8FAFC]"
                        title="Ampliar"
                      >
                        <img
                          src={ev.image_url}
                          alt={ev.note || 'Evidencia de tarea'}
                          className="h-32 w-full object-cover transition-transform duration-150 group-hover:scale-[1.02]"
                        />
                        <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-lg bg-[#FFFFFF]/90 text-[#0F172A] opacity-0 group-hover:opacity-100 transition-opacity">
                          <Maximize2 className="h-3 w-3" />
                        </span>
                      </button>
                      <div className="border-t border-[#F1F5F9] px-3 py-2 text-[11.5px] space-y-0.5">
                        <p className="truncate font-semibold text-[#334155]">{authorName}</p>
                        <p className="font-mono text-[10.5px] text-[#64748B]">{formattedTs}</p>
                        {ev.note && (
                          <p className="pt-0.5 line-clamp-2 text-[11px] text-[#64748B]">{ev.note}</p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Primary Validation Buttons (Exact Match: Solid Green "Aprobar" + White Outlined "Observar") */}
          {task.status === 'en_validacion' &&
            (canApprove ? (
              <div className="space-y-3 pt-1">
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    disabled={approving}
                    onClick={() => void handleApprove()}
                    className="flex min-h-[44px] h-11 md:h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-[#10B981] px-4 text-[14px] md:text-[13.5px] font-semibold text-white hover:bg-[#059669] disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                  >
                    {approving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Check className="h-4 w-4" strokeWidth={2.2} />
                    )}
                    Aprobar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowRejectInput((v) => !v);
                      setRejectError('');
                    }}
                    className="flex min-h-[44px] h-11 md:h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 text-[14px] md:text-[13.5px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                  >
                    <Eye className="h-4 w-4 text-[#475569]" strokeWidth={1.9} />
                    Observar
                  </button>
                </div>

                {showRejectInput && (
                  <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                    <label className="block text-[12px] font-medium text-[#0F172A]">
                      Motivo de la observación *
                    </label>
                    <textarea
                      rows={2}
                      value={rejectReason}
                      onChange={(e) => {
                        setRejectReason(e.target.value);
                        if (rejectError) setRejectError('');
                      }}
                      placeholder="Indica qué falta corregir antes de volver a aprobar..."
                      className="ent-textarea resize-none"
                    />
                    {rejectError && <p className="text-[11.5px] text-[#DC2626]">{rejectError}</p>}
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
              <div className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[12px] font-medium text-[#B45309]">
                <Lock className="h-4 w-4 shrink-0" />
                <span>Pendiente de validación por un superior jerárquico</span>
              </div>
            ))}

          {task.status === 'completado' && approver && (
            <p className="text-[12px] font-medium text-[#10B981]">
              ✓ Aprobada por {approver.full_name}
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

        {/* Operational Checklist */}
        {(checklist.length > 0 || canReassign) && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-[#0F172A]">
                <CheckSquare className="h-4 w-4 text-[#2563EB]" strokeWidth={2} />
                <span>Checklist operativo</span>
              </div>
              {checklist.length > 0 && (
                <span className="font-mono text-[11.5px] font-semibold text-[#64748B]">
                  {checklistDone}/{checklist.length} ({checklistPct}%)
                </span>
              )}
            </div>

            {checklist.length > 0 && (
              <div className="ent-progress-track">
                <div
                  className="ent-progress-bar"
                  style={{
                    width: `${checklistPct}%`,
                    backgroundColor: checklistPct === 100 ? '#10B981' : '#2563EB',
                  }}
                />
              </div>
            )}

            {checklist.length > 0 ? (
              <ul className="divide-y divide-[#F1F5F9]">
                {checklist.map((item) => (
                  <li key={item.id} className="flex min-h-[44px] items-center justify-between gap-2 py-2">
                    <label className="flex min-w-0 flex-1 items-center gap-3 md:gap-2.5 cursor-pointer py-1">
                      <input
                        type="checkbox"
                        checked={item.is_completed}
                        disabled={task.status === 'completado'}
                        onChange={(e) =>
                          void toggleChecklistItem(item.id, e.target.checked)
                        }
                        className="h-5 w-5 md:h-4 md:w-4 shrink-0 rounded border-[#CBD5E1] accent-[#2563EB] cursor-pointer"
                      />
                      <span
                        className={`text-[13px] ${
                          item.is_completed
                            ? 'line-through text-[#64748B]'
                            : 'font-medium text-[#0F172A]'
                        }`}
                      >
                        {item.title}
                      </span>
                    </label>
                    {canReassign && task.status !== 'completado' && (
                      <button
                        type="button"
                        onClick={() => void deleteChecklistItem(item.id)}
                        className="p-1 text-[#64748B] hover:text-[#DC2626]"
                        title="Eliminar paso"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[12px] text-[#64748B]">
                Sin pasos configurados. Agrega puntos verificables para esta tarea.
              </p>
            )}

            {canReassign && task.status !== 'completado' && (
              <form
                onSubmit={(e) => void handleAddChecklistStep(e)}
                className="flex gap-2 border-t border-[#F1F5F9] pt-2.5"
              >
                <input
                  type="text"
                  value={newStepTitle}
                  onChange={(e) => setNewStepTitle(e.target.value)}
                  placeholder="Agregar paso..."
                  className="ent-input h-8 flex-1 text-[12.5px]"
                />
                <Button
                  type="submit"
                  variant="secondary"
                  size="xs"
                  loading={addingStep}
                  disabled={!newStepTitle.trim()}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Paso
                </Button>
              </form>
            )}
          </div>
        )}

        {/* Execution Status Switcher */}
        <div className="space-y-1.5">
          <p className="text-[12px] font-medium text-[#64748B]">Estado</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-1 sm:grid-cols-4">
            {STATUS_OPTIONS.map((st) => {
              const active = task.status === st.id;
              const lockedDone = st.id === 'completado' && !canApprove;
              const disabled = !canManage || transitioning;
              return (
                <button
                  key={st.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => void handleTransitionStatus(st.id)}
                  className={`flex min-h-[44px] md:min-h-0 md:h-7 items-center justify-center gap-1 rounded-lg text-[12px] md:text-[11.5px] font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[#2563EB] text-[#FFFFFF]'
                      : 'text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
                  }`}
                >
                  {lockedDone && <Lock className="h-2.5 w-2.5" strokeWidth={1.75} />}
                  {st.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Metadata + Inline Reassignment */}
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B]">Responsable</p>
            {canReassign ? (
              <select
                value={task.assigned_to ?? ''}
                onChange={(e) => {
                  const nextId = e.target.value || null;
                  const nextProf = nextId ? profiles.find((p) => p.id === nextId) : null;
                  void reassignTask(
                    task.id,
                    nextId,
                    isGlobalDept
                      ? nextProf?.department_id ?? task.department_id
                      : task.department_id
                  );
                }}
                className="mt-1 h-7 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 text-[12px] text-[#0F172A] focus:border-[#2563EB] focus:outline-none"
              >
                <option value="">Sin asignar</option>
                {task.assigned_to && !assignableProfiles.some((p) => p.id === task.assigned_to) && (
                  <option value={task.assigned_to} disabled>
                    {assignee?.full_name ?? 'Responsable actual'}
                  </option>
                )}
                {assignableProfiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name}
                  </option>
                ))}
              </select>
            ) : (
              <p className="mt-1 truncate text-[12.5px] font-semibold text-[#0F172A]">
                {assignee?.full_name ?? 'Sin asignar'}
              </p>
            )}
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B]">Fecha límite</p>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <p
                className={`font-mono text-[12.5px] font-medium ${
                  overdue ? 'text-[#DC2626]' : 'text-[#0F172A]'
                }`}
              >
                {task.due_date}
              </p>
              {overdue && (
                <span className="rounded-full border border-red-200 bg-red-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#DC2626]">
                  Vencida
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5">
            <p className="text-[11px] font-medium text-[#64748B]">Prioridad</p>
            <div className="mt-1">
              <PriorityIndicator priority={task.priority} />
            </div>
          </div>
        </div>

        {/* Linked Goal */}
        {objective && (
          <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5">
            <div className="flex items-center justify-between text-[12px]">
              <span className="font-medium text-[#64748B]">Meta vinculada</span>
              <span className="font-mono font-semibold text-[#0F172A]">{objPct}%</span>
            </div>
            <p className="mt-1 text-[13px] font-semibold text-[#0F172A]">{objective.title}</p>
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

        {/* Comments Thread */}
        <div className="space-y-2">
          <p className="text-[12.5px] font-semibold text-[#0F172A]">
            Comentarios ({comments.length})
          </p>
          {comments.length === 0 ? (
            <p className="rounded-xl border border-dashed border-[#CBD5E1] py-4 text-center text-[12px] text-[#64748B]">
              Sin mensajes todavía.
            </p>
          ) : (
            <div className="divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]">
              {comments.map((c) => {
                const author = profiles.find((p) => p.id === c.author_id);
                return (
                  <div key={c.id} className="px-3.5 py-2.5 text-[12.5px]">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-semibold text-[#0F172A] truncate">
                          {author?.full_name ?? 'Usuario'}
                        </span>
                        <CommentTypeTag type={c.type} />
                      </div>
                      <span className="font-mono text-[10.5px] text-[#64748B] shrink-0">
                        {new Date(c.created_at).toLocaleDateString('es-PE', {
                          day: '2-digit',
                          month: 'short',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 text-[#334155] leading-snug">{c.content}</p>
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
          className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-black/90 p-6"
          onClick={() => setLightboxImage(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
            aria-label="Cerrar vista previa"
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={lightboxImage.url}
            alt={lightboxImage.note || 'Evidencia ampliada'}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[84vh] max-w-[92vw] rounded-xl border border-[#E2E8F0] object-contain"
          />
          {(lightboxImage.author || lightboxImage.timestamp || lightboxImage.note) && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="mt-3 max-w-2xl rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-2 text-[12.5px] text-[#0F172A] space-y-0.5"
            >
              {(lightboxImage.author || lightboxImage.timestamp) && (
                <p className="font-mono text-[11px] text-[#64748B]">
                  {lightboxImage.author}
                  {lightboxImage.author && lightboxImage.timestamp ? ' · ' : ''}
                  {lightboxImage.timestamp}
                </p>
              )}
              {lightboxImage.note && <p>{lightboxImage.note}</p>}
            </div>
          )}
        </div>
      )}
    </>
  );
};
