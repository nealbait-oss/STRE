import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Edit2,
  Eye,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import {
  canUserCreateObjective,
  canUserEditObjective,
  computeObjectiveProgress,
} from '../../services/objectivesService';
import { Objective, ObjectiveStatus } from '../../types/stre';
import { Button } from '../ui/Button';
import {
  getObjectiveToneColor,
  ObjectiveStatusIndicator,
} from '../ui/StatusIndicator';
import { ActionPlanModal } from './ActionPlanModal';
import { ObjectiveModal } from './ObjectiveModal';
import { ObjectiveDetailDrawer } from './ObjectiveDetailDrawer';

export const PlanningView: React.FC = () => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const planningStatusFilter = useStreStore((s) => s.planningStatusFilter);
  const setPlanningStatusFilter = useStreStore((s) => s.setPlanningStatusFilter);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );

  const isGerente = currentProfile?.role === 'gerente';
  const canCreate = canUserCreateObjective(currentProfile);

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [aiBreakdownTarget, setAiBreakdownTarget] = useState<Objective | null>(null);
  const [editingObjective, setEditingObjective] = useState<Objective | null>(null);
  const [newObjectiveOpen, setNewObjectiveOpen] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);

  const scopedObjectives = useMemo(() => {
    if (!currentProfile) return [];
    if (currentProfile.role === 'operario') {
      return objectives.filter(
        (o) => !o.department_id || o.department_id === currentProfile.department_id
      );
    }
    return objectives;
  }, [objectives, currentProfile]);

  const kpis = useMemo(() => {
    return {
      total: scopedObjectives.length,
      active: scopedObjectives.filter((o) => o.status === 'active').length,
      atRisk: scopedObjectives.filter((o) => o.status === 'at_risk').length,
      completed: scopedObjectives.filter((o) => o.status === 'completed').length,
    };
  }, [scopedObjectives]);

  const filteredObjectives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedObjectives.filter((o) => {
      if (planningStatusFilter !== 'all' && o.status !== planningStatusFilter) return false;
      if (deptFilter !== 'all' && o.department_id !== deptFilter) return false;
      if (q) {
        const owner = o.owner_id ? profileMap.get(o.owner_id) : null;
        const dept = o.department_id ? deptMap.get(o.department_id) : null;
        const hay = `${o.title} ${o.description} ${owner?.full_name ?? ''} ${
          dept?.name ?? ''
        }`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedObjectives, planningStatusFilter, deptFilter, search, profileMap, deptMap]);

  const formatMetricPair = (o: Objective) => {
    const fmt = (v: number) =>
      v >= 1000 ? v.toLocaleString('es-PE') : Number.isInteger(v) ? String(v) : v.toFixed(1);
    if (o.metric_unit === 'moneda') return `S/ ${fmt(o.current_value)} / ${fmt(o.target_value)}`;
    if (o.metric_unit === '%') return `${fmt(o.current_value)}% / ${fmt(o.target_value)}%`;
    return `${fmt(o.current_value)} / ${fmt(o.target_value)} u.`;
  };

  return (
    <div className="flex h-full flex-col overflow-hidden" ref={menuContainerRef}>
      {/* Sub-Header Command Bar */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#0F1217] px-5">
        <div className="flex items-center gap-2 text-[12.5px]">
          <h1 className="font-semibold text-[#F5F5F5]">
            {currentProfile?.role === 'operario' ? 'Metas de Área' : 'Metas'}
          </h1>
          <span className="font-mono text-[11px] text-[#6B7280]">{scopedObjectives.length}</span>
        </div>

        {canCreate && (
          <Button variant="primary" size="xs" onClick={() => setNewObjectiveOpen(true)}>
            <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
            Nueva meta
          </Button>
        )}
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto p-5 md:p-6 space-y-4">
        {/* Clean Single-Row Filter & Search Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 rounded-[5px] border border-white/[0.07] bg-[#12151B] p-1">
            {(
              [
                { id: 'all', label: 'Todas', count: kpis.total },
                { id: 'active', label: 'Activas', count: kpis.active },
                { id: 'at_risk', label: 'En riesgo', count: kpis.atRisk },
                { id: 'completed', label: 'Completadas', count: kpis.completed },
              ] as { id: 'all' | ObjectiveStatus; label: string; count: number }[]
            ).map((pill) => {
              const active = planningStatusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setPlanningStatusFilter(pill.id)}
                  className={`inline-flex h-6 items-center gap-1.5 rounded-[4px] px-2.5 text-[11.5px] font-medium transition-colors ${
                    active
                      ? 'bg-white/[0.12] text-[#FFFFFF]'
                      : 'text-[#9CA3AF] hover:text-[#F5F5F5]'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span className="font-mono text-[10px] text-[#6B7280]">{pill.count}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <div className="relative flex-1 sm:w-56">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]"
                strokeWidth={1.5}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar meta..."
                className="ent-input pl-8"
              />
            </div>

            {departments.length > 0 && currentProfile?.role !== 'operario' && (
              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="ent-input w-auto"
                aria-label="Filtrar por departamento"
              >
                <option value="all">Todas las áreas</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Ultra-Clean Minimalist List of Objectives */}
        <div className="rounded-[6px] border border-white/[0.07] bg-[#12151B] divide-y divide-white/[0.05]">
          {filteredObjectives.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[13px] font-medium text-[#D1D5DB]">Sin metas registradas</p>
              <p className="mt-1 text-[12px] text-[#6B7280]">
                {canCreate
                  ? 'Crea una meta para asignar tareas y medir su progreso.'
                  : 'No hay metas asignadas a tu área.'}
              </p>
            </div>
          ) : (
            filteredObjectives.map((obj) => {
              const owner = obj.owner_id ? profileMap.get(obj.owner_id) : null;
              const dept = obj.department_id ? deptMap.get(obj.department_id) : null;
              const linked = tasks.filter((t) => t.objective_id === obj.id);
              const done = linked.filter((t) => t.status === 'completado').length;
              const pct = computeObjectiveProgress(obj);
              const canEditThis = canUserEditObjective(currentProfile, obj);
              const isMenuOpen = openMenuId === obj.id;

              return (
                <div
                  key={obj.id}
                  onClick={() => setSelectedObjectiveId(obj.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedObjectiveId(obj.id);
                    }
                  }}
                  className={`group relative flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5 transition-colors cursor-pointer ${
                    selectedObjectiveId === obj.id
                      ? 'bg-white/[0.06]'
                      : 'hover:bg-white/[0.03]'
                  }`}
                >
                  {/* Title & Sub-meta */}
                  <div className="min-w-0 flex-1 pr-2">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h3 className="truncate text-[13px] font-medium text-[#F5F5F5]">
                        {obj.title}
                      </h3>
                      <ObjectiveStatusIndicator status={obj.status} />
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#6B7280]">
                      <span>{dept?.name ?? 'General'}</span>
                      <span>·</span>
                      <span>{owner?.full_name ?? 'Sin responsable'}</span>
                      <span>·</span>
                      <span className="font-mono text-[11px]">{obj.deadline}</span>
                      <span>·</span>
                      <span className="font-mono text-[11px] text-[#9CA3AF]">
                        {done}/{linked.length} tareas
                      </span>
                    </div>
                  </div>

                  {/* Progress + Contextual Menu (...) */}
                  <div className="flex items-center justify-between gap-4 sm:justify-end shrink-0">
                    <div className="w-36 sm:w-44">
                      <div className="flex items-baseline justify-between font-mono text-[11px]">
                        <span className="font-semibold text-[#FFFFFF] tabular-nums">{pct}%</span>
                        <span className="text-[#6B7280] tabular-nums">{formatMetricPair(obj)}</span>
                      </div>
                      <div className="ent-progress-track mt-1.5">
                        <div
                          className="ent-progress-bar"
                          style={{
                            width: `${pct}%`,
                            backgroundColor: getObjectiveToneColor(obj.status),
                          }}
                        />
                      </div>
                    </div>

                    {/* Contextual Menu Trigger (...) */}
                    <div
                      className="relative"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => setOpenMenuId(isMenuOpen ? null : obj.id)}
                        className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#6B7280] hover:bg-white/[0.08] hover:text-[#FFFFFF] transition-colors"
                        title="Opciones de meta"
                        aria-label="Opciones de meta"
                      >
                        <MoreHorizontal className="h-4 w-4" strokeWidth={1.6} />
                      </button>

                      {isMenuOpen && (
                        <div className="absolute right-0 top-8 z-40 w-44 rounded-[6px] border border-white/[0.1] bg-[#12151B] py-1 shadow-2xl">
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setSelectedObjectiveId(obj.id);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                          >
                            <Eye className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                            Ver detalle
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              navigateToDirectionForObjective(obj.id);
                            }}
                            className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                            Ver tareas ({linked.length})
                          </button>

                          {canEditThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setEditingObjective(obj);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                            >
                              <Edit2 className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                              Editar meta
                            </button>
                          )}

                          {isGerente && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setAiBreakdownTarget(obj);
                              }}
                              className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[#D1D5DB] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
                            >
                              <Sparkles className="h-3.5 w-3.5 text-[#9CA3AF]" strokeWidth={1.5} />
                              Desglosar con IA
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Drawers & Modals */}
      <ObjectiveDetailDrawer
        objectiveId={selectedObjectiveId}
        onClose={() => setSelectedObjectiveId(null)}
        onEdit={(obj) => setEditingObjective(obj)}
        onOpenAIBreakdown={(obj) => setAiBreakdownTarget(obj)}
      />

      <ActionPlanModal
        open={Boolean(aiBreakdownTarget)}
        objective={aiBreakdownTarget}
        onClose={() => setAiBreakdownTarget(null)}
      />

      <ObjectiveModal
        open={newObjectiveOpen || Boolean(editingObjective)}
        objective={editingObjective}
        onClose={() => {
          setNewObjectiveOpen(false);
          setEditingObjective(null);
        }}
        onCreatedRequestAI={
          isGerente
            ? (created) => {
                setNewObjectiveOpen(false);
                setAiBreakdownTarget(created);
              }
            : undefined
        }
      />
    </div>
  );
};
