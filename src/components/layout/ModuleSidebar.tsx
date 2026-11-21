import React, { useMemo } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  FileText,
  GitBranch,
  Kanban,
  Layers,
  List,
  Lock,
  Network,
  Target,
  User,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { isTaskOverdue } from '../../services/tasksService';
import { ObjectiveStatus } from '../../types/stre';

interface ModuleSidebarProps {
  onOpenSettings: () => void;
}

export const ModuleSidebar: React.FC<ModuleSidebarProps> = ({ onOpenSettings }) => {
  const activeView = useStreStore((s) => s.activeView);
  const sidebarCollapsed = useStreStore((s) => s.sidebarCollapsed);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const objectives = useStreStore((s) => s.objectives);
  const tasks = useStreStore((s) => s.tasks);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const auditLogs = useStreStore((s) => s.auditLogs);
  const aiConfig = useStreStore((s) => s.aiConfig);
  const realtimeConnected = useStreStore((s) => s.realtimeConnected);

  const planningStatusFilter = useStreStore((s) => s.planningStatusFilter);
  const setPlanningStatusFilter = useStreStore((s) => s.setPlanningStatusFilter);

  const orgSection = useStreStore((s) => s.orgSection);
  const setOrgSection = useStreStore((s) => s.setOrgSection);

  const directionViewMode = useStreStore((s) => s.directionViewMode);
  const setDirectionViewMode = useStreStore((s) => s.setDirectionViewMode);
  const directionQuickFilter = useStreStore((s) => s.directionQuickFilter);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);
  const selectedObjectiveFilter = useStreStore((s) => s.selectedObjectiveFilter);
  const navigateToDirectionForObjective = useStreStore((s) => s.navigateToDirectionForObjective);
  const clearObjectiveFilter = useStreStore((s) => s.clearObjectiveFilter);

  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);

  const scopedObjectives = useMemo(() => {
    if (!currentProfile) return [];
    if (currentProfile.role === 'operario') {
      return objectives.filter(
        (o) => !o.department_id || o.department_id === currentProfile.department_id
      );
    }
    return objectives;
  }, [objectives, currentProfile]);

  const counts = useMemo(() => {
    return {
      objTotal: scopedObjectives.length,
      objActive: scopedObjectives.filter((o) => o.status === 'active').length,
      objRisk: scopedObjectives.filter((o) => o.status === 'at_risk').length,
      objDone: scopedObjectives.filter((o) => o.status === 'completed').length,
      tskPendingVal: tasks.filter((t) => t.status === 'en_validacion').length,
      tskOverdue: tasks.filter((t) => isTaskOverdue(t)).length,
      tskMine: tasks.filter(
        (t) => t.assigned_to === currentProfile?.id && t.status !== 'completado'
      ).length,
    };
  }, [scopedObjectives, tasks, currentProfile?.id]);

  if (activeView === 'canales') {
    return null;
  }

  const isOperario = currentProfile?.role === 'operario';

  if (sidebarCollapsed) {
    return (
      <aside className="hidden md:flex w-11 shrink-0 flex-col items-center justify-between border-r border-white/[0.06] bg-[#0F1217] py-3">
        <span className="font-mono text-[10px] uppercase text-[#6B7280]">
          {activeView.slice(0, 2)}
        </span>
        <button
          type="button"
          onClick={onOpenSettings}
          title="Estado del sistema y configuración"
          className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#6B7280] hover:bg-white/[0.06] hover:text-[#FFFFFF]"
        >
          <Database className="h-3.5 w-3.5" strokeWidth={1.5} />
        </button>
      </aside>
    );
  }

  const NavItem: React.FC<{
    active: boolean;
    label: string;
    count?: number | string;
    dotColor?: string;
    icon?: React.ReactNode;
    onClick: () => void;
  }> = ({ active, label, count, dotColor, icon, onClick }) => (
    <button
      type="button"
      onClick={onClick}
      className={`group flex w-full items-center justify-between gap-2 rounded-[4px] px-2.5 py-1.5 text-left text-[12px] transition-colors ${
        active
          ? 'bg-white/[0.08] font-medium text-[#FFFFFF]'
          : 'text-[#9CA3AF] hover:bg-white/[0.04] hover:text-[#F5F5F5]'
      }`}
    >
      <span className="flex min-w-0 items-center gap-2">
        {icon ? (
          <span className={active ? 'text-[#FFFFFF]' : 'text-[#6B7280] group-hover:text-[#9CA3AF]'}>
            {icon}
          </span>
        ) : dotColor ? (
          <span
            className="h-1.5 w-1.5 shrink-0 rounded-full"
            style={{ backgroundColor: dotColor }}
          />
        ) : null}
        <span className="truncate">{label}</span>
      </span>
      {count !== undefined && (
        <span className="font-mono text-[10.5px] text-[#6B7280] tabular-nums">{count}</span>
      )}
    </button>
  );

  return (
    <aside className="hidden md:flex w-[200px] shrink-0 flex-col border-r border-white/[0.06] bg-[#0F1217]">
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {activeView === 'inicio' && (
          <div className="space-y-1">
            <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
              Inicio
            </p>
            <NavItem
              active={controlSection === 'dashboard'}
              label={isOperario ? 'Mi rendimiento' : 'Resumen operativo'}
              icon={<Activity className="h-3.5 w-3.5" strokeWidth={1.5} />}
              onClick={() => setControlSection('dashboard')}
            />
            {!isOperario && (
              <>
                <NavItem
                  active={controlSection === 'areas'}
                  label="Desempeño por área"
                  count={departments.length}
                  icon={<Layers className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => setControlSection('areas')}
                />
                <NavItem
                  active={controlSection === 'logs'}
                  label="Actividad reciente"
                  count={auditLogs.length}
                  icon={<FileText className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => setControlSection('logs')}
                />
              </>
            )}
          </div>
        )}

        {activeView === 'metas' && (
          <div className="space-y-1">
            <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
              Metas · Filtros
            </p>
            {(
              [
                { id: 'all', label: 'Todas las metas', count: counts.objTotal, dot: '#F5F5F5' },
                { id: 'active', label: 'Activas', count: counts.objActive, dot: '#5E9E76' },
                { id: 'at_risk', label: 'En riesgo', count: counts.objRisk, dot: '#C4934A' },
                { id: 'completed', label: 'Completadas', count: counts.objDone, dot: '#5E9E76' },
              ] as { id: 'all' | ObjectiveStatus; label: string; count: number; dot: string }[]
            ).map((item) => (
              <NavItem
                key={item.id}
                active={planningStatusFilter === item.id}
                label={item.label}
                count={item.count}
                dotColor={item.dot}
                onClick={() => setPlanningStatusFilter(item.id)}
              />
            ))}
          </div>
        )}

        {activeView === 'tareas' && (
          <>
            <div className="space-y-1">
              <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
                Vista
              </p>
              <NavItem
                active={directionViewMode === 'table'}
                label="Tabla operativa"
                icon={<List className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => setDirectionViewMode('table')}
              />
              <NavItem
                active={directionViewMode === 'kanban'}
                label="Tablero Kanban"
                icon={<Kanban className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => setDirectionViewMode('kanban')}
              />
            </div>

            <div className="space-y-1">
              <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
                Bandejas
              </p>
              <NavItem
                active={directionQuickFilter === 'all' && !selectedObjectiveFilter}
                label="Todas visibles"
                count={tasks.length}
                icon={<CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => {
                  clearObjectiveFilter();
                  setDirectionQuickFilter('all');
                }}
              />
              <NavItem
                active={directionQuickFilter === 'en_validacion'}
                label="En validación"
                count={counts.tskPendingVal}
                icon={<Lock className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => {
                  clearObjectiveFilter();
                  setDirectionQuickFilter('en_validacion');
                }}
              />
              <NavItem
                active={directionQuickFilter === 'vencidas'}
                label="Vencidas"
                count={counts.tskOverdue}
                icon={<AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => {
                  clearObjectiveFilter();
                  setDirectionQuickFilter('vencidas');
                }}
              />
              <NavItem
                active={directionQuickFilter === 'mias'}
                label="Asignadas a mí"
                count={counts.tskMine}
                icon={<User className="h-3.5 w-3.5" strokeWidth={1.5} />}
                onClick={() => {
                  clearObjectiveFilter();
                  setDirectionQuickFilter('mias');
                }}
              />
            </div>

            {scopedObjectives.length > 0 && (
              <div className="space-y-1">
                <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
                  Por meta
                </p>
                {scopedObjectives.map((o) => (
                  <NavItem
                    key={o.id}
                    active={selectedObjectiveFilter === o.id}
                    label={o.title}
                    icon={<Target className="h-3 w-3" strokeWidth={1.5} />}
                    onClick={() => navigateToDirectionForObjective(o.id)}
                  />
                ))}
              </div>
            )}
          </>
        )}

        {activeView === 'equipo' && (
          <div className="space-y-1">
            <p className="px-2.5 pb-1 text-[10.5px] font-medium uppercase tracking-[0.06em] text-[#707070]">
              Equipo
            </p>
            <NavItem
              active={orgSection === 'hierarchy'}
              label={isOperario ? 'Mi posición' : 'Jerarquía y desempeño'}
              icon={<GitBranch className="h-3.5 w-3.5" strokeWidth={1.5} />}
              onClick={() => setOrgSection('hierarchy')}
            />
            {!isOperario && (
              <>
                <NavItem
                  active={orgSection === 'structure'}
                  label="Directorio de puestos"
                  count={profiles.length}
                  icon={<Network className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => setOrgSection('structure')}
                />
                <NavItem
                  active={orgSection === 'departments'}
                  label="Departamentos"
                  count={departments.length}
                  icon={<Building2 className="h-3.5 w-3.5" strokeWidth={1.5} />}
                  onClick={() => setOrgSection('departments')}
                />
              </>
            )}
            <NavItem
              active={orgSection === 'matrix'}
              label="Permisos por Rol"
              icon={<Layers className="h-3.5 w-3.5" strokeWidth={1.5} />}
              onClick={() => setOrgSection('matrix')}
            />
          </div>
        )}
      </div>

      {/* Production Telemetry Footer */}
      <div className="border-t border-white/[0.06] p-2.5">
        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center justify-between rounded-[4px] px-2.5 py-1.5 text-left text-[10.5px] text-[#6B7280] hover:bg-white/[0.04] hover:text-[#D1D5DB] transition-colors"
        >
          <span>{realtimeConnected ? 'Supabase Live' : 'Supabase Sync'}</span>
          <span className="font-mono uppercase">
            {aiConfig.apiKey ? aiConfig.provider : 'IA'}
          </span>
        </button>
      </div>
    </aside>
  );
};
