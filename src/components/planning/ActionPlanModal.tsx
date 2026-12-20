import React, { useEffect, useState } from 'react';
import { Check, ShieldAlert, Sparkles } from 'lucide-react';
import { Modal } from '../common/Modal';
import { Button } from '../ui/Button';
import { useStreStore } from '../../store/useStreStore';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { aiService } from '../../services/aiService';
import { AISuggestedTask, Objective, TaskPriority } from '../../types/stre';

interface ActionPlanModalProps {
  open: boolean;
  objective: Objective | null;
  onClose: () => void;
}

export const ActionPlanModal: React.FC<ActionPlanModalProps> = ({
  open,
  objective,
  onClose,
}) => {
  const company = useStreStore((s) => s.company);
  const profiles = useStreStore((s) => s.profiles);
  const companyRoles = useStreStore((s) => s.companyRoles);
  const departments = useStreStore((s) => s.departments);
  const aiConfig = useStreStore((s) => s.aiConfig);
  const insertAITasksForObjective = useStreStore((s) => s.insertAITasksForObjective);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [rationale, setRationale] = useState('');
  const [tasks, setTasks] = useState<AISuggestedTask[]>([]);

  useEffect(() => {
    if (!open) {
      setError('');
      setRationale('');
      setTasks([]);
    }
  }, [open]);

  if (!objective || !company) return null;

  const handleGenerate = async () => {
    setLoading(true);
    setError('');
    try {
      const result = await aiService.breakdownObjectiveIntoTasks(aiConfig, {
        objectiveTitle: objective.title,
        objectiveDescription: objective.description,
        objectiveDeadline: objective.deadline,
        company,
        profiles,
        departments,
      });
      setRationale(result.rationale);
      setTasks(result.tasks);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo obtener respuesta de la IA.');
    } finally {
      setLoading(false);
    }
  };

  const toggleTask = (idx: number) => {
    setTasks((prev) =>
      prev.map((t, i) => (i === idx ? { ...t, selected: t.selected === false ? true : false } : t))
    );
  };

  const updateTask = <K extends keyof AISuggestedTask>(
    idx: number,
    key: K,
    val: AISuggestedTask[K]
  ) => {
    setTasks((prev) => prev.map((t, i) => (i === idx ? { ...t, [key]: val } : t)));
  };

  const handleSaveTasks = async (goToDirection: boolean) => {
    setSaving(true);
    setError('');
    try {
      await insertAITasksForObjective(objective.id, tasks);
      onClose();
      if (goToDirection) {
        navigateToDirectionForObjective(objective.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error al guardar las tareas.');
    } finally {
      setSaving(false);
    }
  };

  const selectedCount = tasks.filter((t) => t.selected !== false).length;

  return (
    <Modal
      open={open}
      onClose={() => !loading && !saving && onClose()}
      title="Desglose Operativo con IA"
      subtitle={`Objetivo: ${objective.title} · Rubro: ${company.sector}`}
      maxWidthClass="max-w-2xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-medium text-[#0F172A]">
              Contexto enviado al motor IA ({aiConfig.provider.toUpperCase()})
            </p>
            <p className="mt-0.5 text-[11.5px] text-[#475569]">
              {profiles.length} puesto(s) reales y {departments.length} departamento(s) · Límite{' '}
              <span className="font-mono">{objective.deadline}</span>
            </p>
          </div>
          <Button variant="primary" size="sm" loading={loading} onClick={() => void handleGenerate()}>
            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
            {tasks.length > 0 ? 'Regenerar tareas' : 'Generar tareas con IA'}
          </Button>
        </div>

        {error && (
          <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] text-[#DC2626]">
            {error}
          </div>
        )}

        {tasks.length > 0 && (
          <div className="space-y-3">
            {rationale && (
              <p className="text-[12px] text-[#475569] leading-relaxed">{rationale}</p>
            )}

            <div className="space-y-2">
              {tasks.map((task, idx) => {
                const selected = task.selected !== false;
                return (
                  <div
                    key={idx}
                    className={`rounded-xl border p-3 transition-opacity ${
                      selected
                        ? 'border-[#E2E8F0] bg-[#FFFFFF]'
                        : 'border-[#E2E8F0] bg-[#FFFFFF] opacity-45'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleTask(idx)}
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[2px] border ${
                          selected
                            ? 'border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]'
                            : 'border-[#484848] bg-[#F8FAFC]'
                        }`}
                      >
                        {selected && <Check className="h-3 w-3" strokeWidth={2.2} />}
                      </button>

                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <input
                            type="text"
                            value={task.title}
                            onChange={(e) => updateTask(idx, 'title', e.target.value)}
                            className="flex-1 bg-transparent text-[12.5px] font-medium text-[#0F172A] focus:outline-none border-b border-transparent focus:border-[#484848]"
                          />
                          {task.requires_approval && (
                            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#D97706]">
                              <ShieldAlert className="h-3 w-3" />
                              APROBACIÓN
                            </span>
                          )}
                        </div>
                        <p className="text-[11.5px] text-[#475569]">{task.description}</p>

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <select
                            value={task.assigned_to ?? ''}
                            onChange={(e) => {
                              const pid = e.target.value || null;
                              const p = profiles.find((x) => x.id === pid);
                              updateTask(idx, 'assigned_to', pid);
                              if (p?.department_id) {
                                updateTask(idx, 'department_id', p.department_id);
                              }
                            }}
                            className="ent-input h-7 w-auto text-[11.5px]"
                          >
                            <option value="">Sin asignar</option>
                            {profiles.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                              </option>
                            ))}
                          </select>

                          <select
                            value={task.priority}
                            onChange={(e) =>
                              updateTask(idx, 'priority', e.target.value as TaskPriority)
                            }
                            className="ent-input h-7 w-auto text-[11.5px]"
                          >
                            <option value="alta">P1 · Alta</option>
                            <option value="media">P2 · Media</option>
                            <option value="baja">P3 · Baja</option>
                          </select>

                          <input
                            type="date"
                            value={task.due_date}
                            onChange={(e) => updateTask(idx, 'due_date', e.target.value)}
                            className="ent-input h-7 w-auto font-mono text-[11px]"
                          />

                          <label className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] text-[#475569] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={task.requires_approval}
                              onChange={(e) =>
                                updateTask(idx, 'requires_approval', e.target.checked)
                              }
                              className="accent-[#FFFFFF]"
                            />
                            Requiere aprobación
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-3.5">
              <Button variant="tertiary" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                variant="secondary"
                loading={saving}
                disabled={selectedCount === 0}
                onClick={() => void handleSaveTasks(false)}
              >
                Guardar {selectedCount} tareas
              </Button>
              <Button
                variant="primary"
                loading={saving}
                disabled={selectedCount === 0}
                onClick={() => void handleSaveTasks(true)}
              >
                Guardar e ir a Dirección
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
