import React, { useEffect, useState } from 'react';
import { Sparkles, Trash2 } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { MetricUnit, Objective } from '../../types/stre';

interface ObjectiveModalProps {
  open: boolean;
  objective: Objective | null;
  onClose: () => void;
  onCreatedRequestAI?: (created: Objective) => void;
}

export const ObjectiveModal: React.FC<ObjectiveModalProps> = ({
  open,
  objective,
  onClose,
  onCreatedRequestAI,
}) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const createObjective = useStreStore((s) => s.createObjective);
  const updateObjective = useStreStore((s) => s.updateObjective);
  const deleteObjective = useStreStore((s) => s.deleteObjective);

  const { companyRoles, canManageObjectives, canManageCompany, canViewAllKpis } = useAuthRole();
  const isScopedDept = !canViewAllKpis && !canManageCompany;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [departmentId, setDepartmentId] = useState<string>('');
  const [ownerId, setOwnerId] = useState<string>('');
  const [metricUnit, setMetricUnit] = useState<MetricUnit>('%');
  const [currentValue, setCurrentValue] = useState(0);
  const [targetValue, setTargetValue] = useState(100);
  const [deadline, setDeadline] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setConfirmDelete(false);
    setDeleting(false);
    if (objective) {
      setTitle(objective.title);
      setDescription(objective.description);
      setDepartmentId(objective.department_id ?? '');
      setOwnerId(objective.owner_id ?? '');
      setMetricUnit(objective.metric_unit);
      setCurrentValue(objective.current_value);
      setTargetValue(objective.target_value);
      setDeadline(objective.deadline);
    } else {
      const defDate = new Date();
      defDate.setDate(defDate.getDate() + 45);
      setTitle('');
      setDescription('');
      setDepartmentId(
        isScopedDept ? currentProfile?.department_id ?? '' : departments[0]?.id ?? ''
      );
      setOwnerId(currentProfile?.id ?? profiles[0]?.id ?? '');
      setMetricUnit('%');
      setCurrentValue(0);
      setTargetValue(100);
      setDeadline(defDate.toISOString().slice(0, 10));
    }
  }, [open, objective, departments, profiles, currentProfile, isScopedDept]);

  const submitForm = async (launchAI: boolean) => {
    setError('');
    if (!title.trim() || !deadline) {
      setError('El título y la fecha límite son obligatorios.');
      return;
    }
    if (targetValue <= 0) {
      setError('El valor meta debe ser mayor a 0.');
      return;
    }

    setSaving(true);
    try {
      if (objective) {
        await updateObjective(objective.id, {
          title: title.trim(),
          description: description.trim(),
          department_id: departmentId || null,
          owner_id: ownerId || null,
          metric_unit: metricUnit,
          current_value: currentValue,
          target_value: targetValue,
          deadline,
        });
        onClose();
      } else {
        const created = await createObjective({
          title: title.trim(),
          description: description.trim(),
          department_id: departmentId || null,
          owner_id: ownerId || null,
          metric_unit: metricUnit,
          current_value: currentValue,
          target_value: targetValue,
          deadline,
        });
        if (launchAI && onCreatedRequestAI) {
          onCreatedRequestAI(created);
        } else {
          onClose();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el objetivo.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={objective ? 'Editar meta' : 'Nueva meta'}
      subtitle="Su avance se recalcula automáticamente al completar tareas vinculadas."
      maxWidthClass="max-w-lg"
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submitForm(false);
        }}
        className="space-y-3.5"
      >
        <FieldGroup label="Título de la meta" required>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej. Incrementar entregas a tiempo al 95%"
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

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <FieldGroup label="Departamento">
            <select
              value={departmentId}
              disabled={isScopedDept}
              onChange={(e) => setDepartmentId(e.target.value)}
              className="ent-input disabled:opacity-60"
            >
              {!isScopedDept && <option value="">General (Empresa)</option>}
              {departments
                .filter((d) => !isScopedDept || d.id === currentProfile?.department_id)
                .map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
            </select>
          </FieldGroup>

          <FieldGroup label="Responsable">
            <select
              value={ownerId}
              onChange={(e) => setOwnerId(e.target.value)}
              className="ent-input"
            >
              <option value="">Sin asignar</option>
              {profiles.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                </option>
              ))}
            </select>
          </FieldGroup>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <FieldGroup label="Unidad">
            <select
              value={metricUnit}
              onChange={(e) => setMetricUnit(e.target.value as MetricUnit)}
              className="ent-input"
            >
              <option value="%">Porcentaje (%)</option>
              <option value="unidades">Unidades</option>
              <option value="moneda">Moneda (S/)</option>
            </select>
          </FieldGroup>
          <FieldGroup label="Valor actual">
            <input
              type="number"
              step="any"
              value={currentValue}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) setCurrentValue(parsed);
              }}
              className="ent-input font-mono"
            />
          </FieldGroup>
          <FieldGroup label="Valor meta" required>
            <input
              type="number"
              step="any"
              required
              min={0.1}
              value={targetValue}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                if (Number.isFinite(parsed)) setTargetValue(parsed);
              }}
              className="ent-input font-mono"
            />
          </FieldGroup>
        </div>

        <FieldGroup label="Fecha límite" required>
          <input
            type="date"
            required
            value={deadline}
            onChange={(e) => setDeadline(e.target.value)}
            className="ent-input font-mono"
          />
        </FieldGroup>

        {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-3.5">
          <div>
            {objective &&
              canManageObjectives &&
              (confirmDelete ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-[11.5px] font-medium text-[#DC2626]">¿Eliminar meta?</span>
                  <Button
                    variant="destructive"
                    size="xs"
                    loading={deleting}
                    onClick={() => {
                      if (deleting) return;
                      setDeleting(true);
                      void deleteObjective(objective)
                        .then(onClose)
                        .finally(() => {
                          setDeleting(false);
                          setConfirmDelete(false);
                        });
                    }}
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
                <Button
                  variant="destructive"
                  size="xs"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Eliminar
                </Button>
              ))}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="tertiary" onClick={onClose}>
              Cancelar
            </Button>
            {!objective && onCreatedRequestAI && (
              <Button
                variant="secondary"
                loading={saving}
                onClick={() => void submitForm(true)}
              >
                <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
                Guardar y desglosar con IA
              </Button>
            )}
            <Button type="submit" variant="primary" loading={saving}>
              {objective ? 'Guardar cambios' : 'Crear meta'}
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
};
