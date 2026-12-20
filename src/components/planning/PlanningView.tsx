import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Check,
  CheckCircle2,
  Edit2,
  Eye,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Target,
  Users,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import {
  canUserCreateObjective,
  canUserEditObjective,
  computeObjectiveProgress,
} from '../../services/objectivesService';
import { Objective, ObjectiveStatus } from '../../types/stre';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { KpiTile } from '../ui/KpiTile';
import { getObjectiveToneColor } from '../ui/StatusIndicator';
import { ActionPlanModal } from './ActionPlanModal';
import { ObjectiveModal } from './ObjectiveModal';
import { ObjectiveDetailDrawer } from './ObjectiveDetailDrawer';

export const PlanningView: React.FC = () => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const planningStatusFilter = useStreStore((s) => s.planningStatusFilter);
  const setPlanningStatusFilter = useStreStore((s) => s.setPlanningStatusFilter);
  const updateMissionVision = useStreStore((s) => s.updateMissionVision);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );

  const { permissions, canManageCompany, canManageObjectives, canViewAllKpis } = useAuthRole();
  const canCreate = canUserCreateObjective(currentProfile, permissions);

  const [search, setSearch] = useState('');
  const [selectedObjectiveId, setSelectedObjectiveId] = useState<string | null>(null);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [aiBreakdownTarget, setAiBreakdownTarget] = useState<Objective | null>(null);
  const [editingObjective, setEditingObjective] = useState<Objective | null>(null);
  const [newObjectiveOpen, setNewObjectiveOpen] = useState(false);

  const [editingVision, setEditingVision] = useState(false);
  const [visionDraft, setVisionDraft] = useState('');
  const [savingVision, setSavingVision] = useState(false);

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
    if (!canViewAllKpis && !canManageCompany && !canManageObjectives) {
      return objectives.filter(
        (o) => !o.department_id || o.department_id === currentProfile.department_id
      );
    }
    return objectives;
  }, [objectives, currentProfile, canViewAllKpis, canManageCompany, canManageObjectives]);

  const kpis = useMemo(() => {
    const pcts = scopedObjectives.map((o) => computeObjectiveProgress(o));
    const avgCompliance =
      pcts.length > 0 ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : 0;
    const activeTasks = tasks.filter((t) => t.status !== 'completado').length;
    const activeTasksPct =
      tasks.length > 0 ? Math.round((activeTasks / tasks.length) * 100) : 0;
    return {
      avgCompliance,
      activeTasks,
      activeTasksPct,
      collaborators: profiles.length,
    };
  }, [scopedObjectives, tasks, profiles.length]);

  const filteredObjectives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedObjectives.filter((o) => {
      if (planningStatusFilter !== 'all' && o.status !== planningStatusFilter) return false;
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
  }, [scopedObjectives, planningStatusFilter, search, profileMap, deptMap]);

  const handleSaveVision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !canManageCompany) return;
    setSavingVision(true);
    try {
      await updateMissionVision(company.mission, visionDraft.trim());
      setEditingVision(false);
    } finally {
      setSavingVision(false);
    }
  };

  return (
    <div
      className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8"
      ref={menuContainerRef}
    >
      <div className="space-y-5">
        {/* Clean Dark-Green Horizontal Vision Banner */}
        <div className="rounded-xl bg-[#064E3B] px-5 py-3.5 text-white shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
          {!editingVision ? (
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-400/15 text-[#34D399]">
                  <Target className="h-4.5 w-4.5" strokeWidth={2} />
                </div>
                <p className="min-w-0 flex-1 whitespace-normal break-words text-[13.5px] leading-relaxed font-medium text-white">
                  <span className="font-bold">Visión:</span>{' '}
                  {company?.vision || 'Define la visión estratégica de tu organización.'}
                </p>
              </div>
              {canManageCompany && (
                <button
                  type="button"
                  onClick={() => {
                    setVisionDraft(company?.vision ?? '');
                    setEditingVision(true);
                  }}
                  className="inline-flex shrink-0 self-end sm:self-start items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11.5px] font-medium text-emerald-100 hover:bg-white/20 transition-colors"
                >
                  <Edit2 className="h-3 w-3" />
                  Editar
                </button>
              )}
            </div>
          ) : (
            <form
              onSubmit={(e) => void handleSaveVision(e)}
              className="flex flex-wrap items-start gap-2"
            >
              <textarea
                rows={2}
                value={visionDraft}
                onChange={(e) => setVisionDraft(e.target.value)}
                placeholder="Visión estratégica de la empresa..."
                className="w-full sm:flex-1 min-w-[200px] rounded-lg border border-emerald-400/30 bg-white/10 px-3 py-2 text-[13px] leading-relaxed text-white placeholder:text-emerald-200/70 focus:outline-none focus:border-emerald-300 resize-y"
                autoFocus
              />
              <div className="flex shrink-0 items-center gap-2 ml-auto">
                <button
                  type="submit"
                  disabled={savingVision}
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#10B981] px-3 text-[12px] font-semibold text-white hover:bg-[#059669]"
                >
                  <Check className="h-3.5 w-3.5" />
                  Guardar
                </button>
                <button
                  type="button"
                  onClick={() => setEditingVision(false)}
                  className="inline-flex h-8 items-center rounded-lg bg-white/10 px-3 text-[12px] text-emerald-100 hover:bg-white/20"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Row of Clean White KPI Cards (2-col mobile, 3-col sm+) */}
        <section className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          <KpiTile
            icon={<BarChart3 className="h-4.5 w-4.5" strokeWidth={2} />}
            value={`${kpis.avgCompliance}%`}
            label="Cumplimiento de metas"
            tone="ok"
            progress={kpis.avgCompliance}
          />
          <KpiTile
            icon={<CheckCircle2 className="h-4.5 w-4.5" strokeWidth={2} />}
            value={kpis.activeTasks}
            label="Tareas activas"
            tone="blue"
            progress={kpis.activeTasksPct}
          />
          <div className="col-span-2 sm:col-span-1 flex flex-col [&>*]:flex-1">
            <KpiTile
              icon={<Users className="h-4.5 w-4.5" strokeWidth={2} />}
              value={kpis.collaborators}
              label="Colaboradores"
              tone="neutral"
              progress={Math.min(100, kpis.collaborators * 8)}
            />
          </div>
        </section>

        {/* Clean White Table Card: "Desglose de Metas" without vertical gridlines */}
        <Card
          title="Desglose de Metas"
          noPadding
          actions={
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <div className="relative w-full sm:w-52">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#94A3B8]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar meta..."
                  className="ent-input h-8 pl-8 text-[12.5px]"
                />
              </div>

              <select
                value={planningStatusFilter}
                onChange={(e) =>
                  setPlanningStatusFilter(e.target.value as 'all' | ObjectiveStatus)
                }
                className="ent-input h-8 w-auto text-[12px]"
                aria-label="Filtrar por estado"
              >
                <option value="all">Todas</option>
                <option value="active">Activas</option>
                <option value="at_risk">En riesgo</option>
                <option value="completed">Completadas</option>
              </select>

              {canCreate && (
                <Button variant="primary" size="xs" onClick={() => setNewObjectiveOpen(true)}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                  Nueva meta
                </Button>
              )}

              {planningStatusFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setPlanningStatusFilter('all')}
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-[#2563EB] hover:underline"
                >
                  Ver todas
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          }
        >
          {filteredObjectives.length === 0 ? (
            <div className="px-6 py-12 text-center space-y-3">
              <div>
                <p className="text-[14px] font-semibold text-[#334155]">Sin metas registradas</p>
                <p className="mt-1 text-[12.5px] text-[#64748B]">
                  {search.trim() || planningStatusFilter !== 'all'
                    ? 'No hay metas que coincidan con el filtro actual.'
                    : canCreate
                      ? 'Crea tu primera meta para asignar tareas y medir su progreso.'
                      : 'No hay metas asignadas a tu área.'}
                </p>
              </div>
              {search.trim() || planningStatusFilter !== 'all' ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setPlanningStatusFilter('all');
                  }}
                >
                  Limpiar filtros
                </Button>
              ) : (
                canCreate && (
                  <Button variant="primary" size="sm" onClick={() => setNewObjectiveOpen(true)}>
                    <Plus className="h-4 w-4" strokeWidth={2} />
                    Crear primera meta
                  </Button>
                )
              )}
            </div>
          ) : (
            <>
              {/* Mobile Vertical Goal Cards (< 768px) */}
              <div className="md:hidden divide-y divide-[#F1F5F9]">
                {filteredObjectives.map((obj) => {
                  const owner = obj.owner_id ? profileMap.get(obj.owner_id) : null;
                  const linked = tasks.filter((t) => t.objective_id === obj.id);
                  const pct = computeObjectiveProgress(obj);
                  const canEditThis = canUserEditObjective(currentProfile, obj, permissions);
                  const isMenuOpen = openMenuId === obj.id;
                  const dotColor = getObjectiveToneColor(obj.status);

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
                      className={`p-4 space-y-2.5 transition-colors cursor-pointer ${
                        selectedObjectiveId === obj.id ? 'bg-blue-50/40' : 'active:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: dotColor }}
                            />
                            <p className="font-semibold text-[14px] leading-snug text-[#0F172A]">
                              {obj.title}
                            </p>
                          </div>
                          <p className="text-[12px] text-[#64748B]">
                            {owner?.full_name ?? 'Sin asignar'} · Límite{' '}
                            <span className="font-mono tabular-nums">{obj.deadline}</span>
                          </p>
                        </div>

                        <div
                          className="relative shrink-0"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            onClick={() => setOpenMenuId(isMenuOpen ? null : obj.id)}
                            className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                            title="Opciones de meta"
                            aria-label="Opciones de meta"
                          >
                            <MoreHorizontal className="h-4.5 w-4.5" strokeWidth={1.8} />
                          </button>

                          {isMenuOpen && (
                            <div className="absolute right-0 top-11 z-40 w-48 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-1.5 text-left shadow-xl">
                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  setSelectedObjectiveId(obj.id);
                                }}
                                className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
                              >
                                <Eye className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                Ver detalle
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setOpenMenuId(null);
                                  navigateToDirectionForObjective(obj.id);
                                }}
                                className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
                              >
                                <ArrowUpRight className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                Ver tareas ({linked.length})
                              </button>

                              {canEditThis && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setEditingObjective(obj);
                                  }}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2 text-[13px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
                                >
                                  <Edit2 className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                  Editar meta
                                </button>
                              )}

                              {canManageObjectives && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenMenuId(null);
                                    setAiBreakdownTarget(obj);
                                  }}
                                  className="flex min-h-[44px] w-full items-center gap-2.5 px-3.5 py-2 text-[13px] font-semibold text-[#2563EB] hover:bg-blue-50/70"
                                >
                                  <Sparkles className="h-4 w-4 text-[#2563EB]" strokeWidth={1.8} />
                                  Desglosar con IA
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className="h-full rounded-full transition-all duration-300"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                pct >= 80 || obj.status === 'completed'
                                  ? '#10B981'
                                  : obj.status === 'at_risk'
                                    ? '#F59E0B'
                                    : '#2563EB',
                            }}
                          />
                        </div>
                        <span className="w-11 text-right font-mono text-[13px] font-bold text-[#0F172A] tabular-nums">
                          {pct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop Table (>= 768px) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#F1F5F9] text-[12.5px] font-medium text-[#64748B]">
                      <th className="px-6 py-3 font-medium">Objetivo</th>
                      <th className="px-4 py-3 font-medium">Responsable</th>
                      <th className="px-4 py-3 font-medium whitespace-nowrap">Fecha Límite</th>
                      <th className="px-4 py-3 font-medium">Progreso</th>
                      <th className="w-12 px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F1F5F9]">
                    {filteredObjectives.map((obj) => {
                      const owner = obj.owner_id ? profileMap.get(obj.owner_id) : null;
                      const linked = tasks.filter((t) => t.objective_id === obj.id);
                      const pct = computeObjectiveProgress(obj);
                      const canEditThis = canUserEditObjective(currentProfile, obj, permissions);
                      const isMenuOpen = openMenuId === obj.id;
                      const dotColor = getObjectiveToneColor(obj.status);

                      return (
                        <tr
                          key={obj.id}
                          onClick={() => setSelectedObjectiveId(obj.id)}
                          className={`group transition-colors cursor-pointer ${
                            selectedObjectiveId === obj.id ? 'bg-blue-50/40' : 'hover:bg-[#F8FAFC]'
                          }`}
                        >
                          <td className="px-6 py-4">
                            <div className="flex items-center gap-2.5 min-w-[210px]">
                              <span
                                className="h-2 w-2 shrink-0 rounded-full"
                                style={{ backgroundColor: dotColor }}
                              />
                              <span className="font-medium text-[#0F172A]">{obj.title}</span>
                            </div>
                          </td>

                          <td className="px-4 py-4 text-[13px] text-[#475569] whitespace-nowrap">
                            {owner?.full_name ?? 'Sin asignar'}
                          </td>

                          <td className="px-4 py-4 text-[13px] text-[#64748B] tabular-nums whitespace-nowrap">
                            {obj.deadline}
                          </td>

                          <td className="px-4 py-4">
                            <div className="flex items-center gap-3">
                              <div className="h-2 w-28 sm:w-36 overflow-hidden rounded-full bg-[#E2E8F0]">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${pct}%`,
                                    backgroundColor:
                                      pct >= 80 || obj.status === 'completed'
                                        ? '#10B981'
                                        : obj.status === 'at_risk'
                                          ? '#F59E0B'
                                          : '#2563EB',
                                  }}
                                />
                              </div>
                              <span className="w-10 text-right font-mono text-[12.5px] font-bold text-[#0F172A] tabular-nums">
                                {pct}%
                              </span>
                            </div>
                          </td>

                          <td
                            className="px-4 py-4 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="relative inline-flex">
                              <button
                                type="button"
                                onClick={() => setOpenMenuId(isMenuOpen ? null : obj.id)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A] transition-colors"
                                title="Opciones de meta"
                                aria-label="Opciones de meta"
                              >
                                <MoreHorizontal className="h-4 w-4" strokeWidth={1.8} />
                              </button>

                              {isMenuOpen && (
                                <div className="absolute right-0 top-9 z-40 w-48 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] py-1.5 text-left shadow-xl">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      setSelectedObjectiveId(obj.id);
                                    }}
                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                                  >
                                    <Eye className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                    Ver detalle
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenMenuId(null);
                                      navigateToDirectionForObjective(obj.id);
                                    }}
                                    className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                                  >
                                    <ArrowUpRight className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                    Ver tareas ({linked.length})
                                  </button>

                                  {canEditThis && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setEditingObjective(obj);
                                      }}
                                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-medium text-[#334155] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                                    >
                                      <Edit2 className="h-4 w-4 text-[#64748B]" strokeWidth={1.7} />
                                      Editar meta
                                    </button>
                                  )}

                                  {canManageObjectives && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setOpenMenuId(null);
                                        setAiBreakdownTarget(obj);
                                      }}
                                      className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[12.5px] font-semibold text-[#2563EB] hover:bg-blue-50/70"
                                    >
                                      <Sparkles className="h-4 w-4 text-[#2563EB]" strokeWidth={1.8} />
                                      Desglosar con IA
                                    </button>
                                  )}
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </Card>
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
          canManageObjectives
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
