import React, { useEffect, useState } from 'react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { useStreStore } from '../../store/useStreStore';
import { TaskPriority } from '../../types/stre';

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

  const isJefe = currentProfile?.role === 'jefe';

  const [objectiveId, setObjectiveId] = useState(defaultObjectiveId || '');
  const [departmentId, setDepartmentId] = useState(
    isJefe ? currentProfile?.department_id ?? '' : departments[0]?.id ?? ''
  );
  const [assignedTo, setAssignedTo] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('media');
  const [dueDate, setDueDate] = useState('');
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const availableProfiles = isJefe
    ? profiles.filter(
        (p) =>
          p.department_id === currentProfile?.department_id || p.reports_to === currentProfile?.id
      )
    : profiles;

  useEffect(() => {
    if (!open) return;
    const defDue = new Date();
    defDue.setDate(defDue.getDate() + 7);
    setObjectiveId(defaultObjectiveId || objectives[0]?.id || '');
    setDepartmentId(isJefe ? currentProfile?.department_id ?? '' : departments[0]?.id ?? '');
    setAssignedTo(availableProfiles[0]?.id ?? '');
    setTitle('');
    setDescription('');
    setPriority('media');
    setDueDate(defDue.toISOString().slice(0, 10));
    setRequiresApproval(true);
    setError('');
  }, [open, defaultObjectiveId, objectives, departments, isJefe, currentProfile?.department_id]);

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
      subtitle="Al completarse, actualiza automáticamente el avance de la meta vinculada."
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
            placeholder="Ej. Auditar guías de despacho turno mañana"
            className="ent-input"
          />
        </FieldGroup>

        <FieldGroup label="Descripción">
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="ent-textarea resize-none"
          />
        </FieldGroup>

        <div className="grid grid-cols-2 gap-3">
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
                  {p.full_name} ({p.job_title})
                </option>
              ))}
            </select>
          </FieldGroup>
        </div>

        <div className="grid grid-cols-2 gap-3">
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
        </div>

        <label className="flex items-center gap-2 rounded-[4px] border border-[#2A2A2A] bg-[#1A1A1A] px-3 py-2 text-[12px] text-[#D4D4D4] cursor-pointer">
          <input
            type="checkbox"
            checked={requiresApproval}
            onChange={(e) => setRequiresApproval(e.target.checked)}
            className="h-3.5 w-3.5 accent-[#FFFFFF]"
          />
          <span>Requiere aprobación (al finalizar pasa a En validación)</span>
        </label>

        {error && <p className="text-[12px] text-[#C75B5B]">{error}</p>}

        <div className="flex justify-end gap-2 border-t border-[#262626] pt-3.5">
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
