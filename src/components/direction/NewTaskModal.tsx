import React, { useEffect, useState } from 'react';
import { Plus, Repeat, X } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { canAssignTaskToMember } from '../../services/tasksService';
import { TaskPriority, TaskRecurrence } from '../../types/stre';

interface NewTaskModalProps {
  open: boolean;
  defaultObjectiveId?: string | null;
  onClose: () => void;
}

export const NewTaskModal: React.FC<NewTaskModalProps> = ({
  open,
  defaultObjectiveId,
  onClose,
}) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const createTask = useStreStore((s) => s.createTask);

  const { company, companyRoles, permissions, canViewAllKpis, canManageCompany } = useAuthRole();
  const isJefe = !canViewAllKpis && !canManageCompany;

  const [objectiveId, setObjectiveId] = useState(defaultObjectiveId || '');
  const [departmentId, setDepartmentId] = useState(
    isJefe ? currentProfile?.department_id ?? '' : departments[0]?.id ?? ''
  );
  const [assignedTo, setAssignedTo] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('media');
  const [dueDate, setDueDate] = useState('');
  const [dueTime, setDueTime] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState<TaskRecurrence>('none');
  const [slaHours, setSlaHours] = useState(24);
  const [checklistInput, setChecklistInput] = useState('');
  const [checklistItems, setChecklistItems] = useState<{ title: string; is_required: boolean }[]>([]);
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const availableProfiles = currentProfile
    ? profiles.filter((p) =>
        canAssignTaskToMember(currentProfile, p, companyRoles, permissions, company)
      )
    : [];

  useEffect(() => {
    if (!open) return;
    const defDue = new Date();
    defDue.setDate(defDue.getDate() + 1);
    setObjectiveId(defaultObjectiveId || objectives[0]?.id || '');
    setDepartmentId(isJefe ? currentProfile?.department_id ?? '' : departments[0]?.id ?? '');
    setAssignedTo(availableProfiles[0]?.id ?? '');
    setTitle('');
    setDescription('');
    setPriority('media');
    setDueDate(defDue.toISOString().slice(0, 10));
    setDueTime('');
    setRecurrenceRule('none');
    setSlaHours(24);
    setChecklistInput('');
    setChecklistItems([]);
    setRequiresApproval(true);
    setError('');
  }, [open, defaultObjectiveId, objectives, departments, isJefe, currentProfile?.department_id]);

  const handleAddChecklistStep = () => {
    const clean = checklistInput.trim();
    if (!clean) return;
    setChecklistItems((prev) => [...prev, { title: clean, is_required: true }]);
    setChecklistInput('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueDate) return;
    setSaving(true);
    setError('');
    try {
      await createTask({
        objective_id: objectiveId || null,
        department_id: isJefe ? currentProfile?.department_id ?? null : departmentId || null,
        assigned_to: assignedTo || null,
        title: title.trim(),
        description: description.trim(),
        priority,
        requires_approval: requiresApproval,
        due_date: dueDate,
        due_time: dueTime || null,
        recurrence_rule: recurrenceRule,
        sla_hours: slaHours,
        checklistItems,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo crear la tarea.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Nueva tarea"
      subtitle="Define checklist operativo, recurrencia y evidencia requerida."
      maxWidthClass="max-w-lg"
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
        <FieldGroup label="Meta vinculada (opcional)">
          <select
            value={objectiveId}
            onChange={(e) => setObjectiveId(e.target.value)}
            className="ent-input"
          >
            <option value="">Tarea operativa sin meta vinculada</option>
            {objectives.map((o) => (
              <option key={o.id} value={o.id}>
                {o.title}
              </option>
            ))}
          </select>
        </FieldGroup>

        <FieldGroup label="Título de la tarea" required>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Inspección y cierre de almacén"
            className="ent-input"
          />
        </FieldGroup>

        <FieldGroup label="Descripción">
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Instrucciones claras para el responsable..."
            className="ent-textarea resize-none"
          />
        </FieldGroup>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FieldGroup label="Departamento">
            <select
              value={isJefe ? currentProfile?.department_id ?? '' : departmentId}
              disabled={isJefe}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="ent-input disabled:opacity-60"
            >
              <option value="">Sin departamento</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </FieldGroup>

          <FieldGroup label="Responsable">
            <select
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              className="ent-input"
            >
              <option value="">Sin asignar</option>
              {availableProfiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                </option>
              ))}
            </select>
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FieldGroup label="Prioridad">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="ent-input"
            >
              <option value="alta">P1 · Alta</option>
              <option value="media">P2 · Media</option>
              <option value="baja">P3 · Baja</option>
            </select>
          </FieldGroup>

          <FieldGroup label="Fecha límite" required>
            <input
              type="date"
              required
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="ent-input font-mono"
            />
          </FieldGroup>

          <FieldGroup label="Hora límite">
            <input
              type="time"
              value={dueTime}
              onChange={(e) => setDueTime(e.target.value)}
              className="ent-input font-mono"
            />
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FieldGroup label="Recurrencia automática">
            <div className="relative">
              <Repeat className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <select
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value as TaskRecurrence)}
                className="ent-input pl-8"
              >
                <option value="none">Única (sin repetir)</option>
                <option value="daily">Diaria (cada día)</option>
                <option value="weekly">Semanal (cada 7 días)</option>
                <option value="monthly">Mensual (cada mes)</option>
              </select>
            </div>
          </FieldGroup>

          <FieldGroup label="SLA validación (horas)">
            <input
              type="number"
              min={1}
              max={168}
              value={slaHours}
              onChange={(e) => setSlaHours(Math.max(1, Number(e.target.value) || 24))}
              className="ent-input font-mono"
            />
          </FieldGroup>
        </div>

        {/* Checklist Operativo Builder */}
        <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[11.5px] font-semibold text-[#475569]">
              Checklist de pasos ({checklistItems.length})
            </span>
            <span className="text-[11px] text-[#64748B]">Opcional</span>
          </div>

          {checklistItems.length > 0 && (
            <ul className="space-y-1.5">
              {checklistItems.map((it, idx) => (
                <li
                  key={idx}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-1.5 text-[12px]"
                >
                  <span className="truncate font-medium text-[#0F172A]">
                    {idx + 1}. {it.title}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setChecklistItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="text-[#64748B] hover:text-[#DC2626]"
                    aria-label="Quitar paso"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="flex gap-2">
            <input
              type="text"
              value={checklistInput}
              onChange={(e) => setChecklistInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddChecklistStep();
                }
              }}
              placeholder="Ej. Verificar temperatura, limpiar zona..."
              className="ent-input flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={!checklistInput.trim()}
              onClick={handleAddChecklistStep}
            >
              <Plus className="h-3.5 w-3.5" />
              Paso
            </Button>
          </div>
        </div>

        <label className="flex items-center gap-2 rounded-xl border border-[#CBD5E1] bg-[#FFFFFF] px-3 py-2 text-[12px] text-[#334155] cursor-pointer">
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#2563EB]"
          />
          <span>Requiere aprobación (al finalizar pasa a En validación)</span>
        </label>

        {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3.5">
          <Button variant="tertiary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" variant="primary" loading={saving}>
            Crear tarea
          </Button>
        </div>
      </form>
    </Modal>
  );
};
