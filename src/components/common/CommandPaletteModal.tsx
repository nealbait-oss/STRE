import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Clock,
  FileDown,
  Hash,
  LogIn,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  Target,
  User,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { formatTaskCode } from '../../services/tasksService';
import { getOpenShiftToday } from '../../services/attendanceService';
import { exportExecutivePdfReport } from '../../services/exportService';

interface CommandPaletteModalProps {
  onOpenSettings: () => void;
}

interface PaletteItem {
  id: string;
  group: string;
  label: string;
  sublabel?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export const CommandPaletteModal: React.FC<CommandPaletteModalProps> = ({
  onOpenSettings,
}) => {
  const open = useStreStore((s) => s.commandPaletteOpen);
  const setOpen = useStreStore((s) => s.setCommandPaletteOpen);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const company = useStreStore((s) => s.company);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const profiles = useStreStore((s) => s.profiles);
  const chatChannels = useStreStore((s) => s.chatChannels);
  const attendanceLogs = useStreStore((s) => s.attendanceLogs);
  const themeMode = useStreStore((s) => s.themeMode);

  const navigateToTask = useStreStore((s) => s.navigateToTask);
  const navigateToDirectionForObjective = useStreStore(
    (s) => s.navigateToDirectionForObjective
  );
  const setActiveView = useStreStore((s) => s.setActiveView);
  const selectChannel = useStreStore((s) => s.selectChannel);
  const setOrgSection = useStreStore((s) => s.setOrgSection);
  const setThemeMode = useStreStore((s) => s.setThemeMode);
  const checkInShift = useStreStore((s) => s.checkInShift);
  const checkOutShift = useStreStore((s) => s.checkOutShift);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const openShift = currentProfile
    ? getOpenShiftToday(attendanceLogs, currentProfile.id)
    : null;

  const { companyRoles, canManageObjectives, canAssignTasks, canApproveTasks, canViewAllKpis, canManageCompany, canManageRoles } =
    useAuthRole();
  const isManager =
    canManageObjectives || canAssignTasks || canApproveTasks || canViewAllKpis || canManageCompany || canManageRoles;
  const isLimitedTaskScope = !canViewAllKpis && !canAssignTasks && !canApproveTasks;

  const items = useMemo<PaletteItem[]>(() => {
    const q = query.trim().toLowerCase();
    const list: PaletteItem[] = [];

    // 1. Acciones rápidas
    const quickActions: PaletteItem[] = [
      openShift
        ? {
            id: 'act-checkout',
            group: 'Acciones rápidas',
            label: 'Finalizar mi turno de trabajo (Check-out)',
            sublabel: `Iniciado ${new Date(openShift.check_in_at).toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })}`,
            icon: <LogOut className="h-4 w-4 text-[#EF4444]" />,
            onSelect: () => {
              setOpen(false);
              void checkOutShift();
            },
          }
        : {
            id: 'act-checkin',
            group: 'Acciones rápidas',
            label: 'Iniciar mi turno de trabajo (Check-in)',
            sublabel: `Horario programado: ${currentProfile?.shift_start ?? '08:00'}`,
            icon: <LogIn className="h-4 w-4 text-[#22C55E]" />,
            onSelect: () => {
              setOpen(false);
              void checkInShift();
            },
          },
      {
        id: 'act-theme',
        group: 'Acciones rápidas',
        label:
          themeMode === 'dark'
            ? 'Cambiar a modo Claro'
            : 'Cambiar a modo Oscuro',
        sublabel: 'Alternar tema visual de STRE',
        icon:
          themeMode === 'dark' ? (
            <Sun className="h-4 w-4 text-amber-500" />
          ) : (
            <Moon className="h-4 w-4 text-[#2563EB]" />
          ),
        onSelect: () => {
          setThemeMode(themeMode === 'dark' ? 'light' : 'dark');
          setOpen(false);
        },
      },
      {
        id: 'act-profile',
        group: 'Acciones rápidas',
        label: 'Ir a Mi Perfil',
        sublabel: 'Foto, datos personales, contraseña o salir de empresa',
        icon: <User className="h-4 w-4 text-[#2563EB]" />,
        onSelect: () => {
          setActiveView('perfil');
          setOpen(false);
        },
      },
      {
        id: 'act-settings',
        group: 'Acciones rápidas',
        label: 'Abrir Configuración',
        sublabel: 'Empresa, roles y apariencia',
        icon: <Settings className="h-4 w-4 text-[#64748B]" />,
        onSelect: () => {
          setOpen(false);
          onOpenSettings();
        },
      },
    ];

    if (isManager) {
      quickActions.push(
        {
          id: 'act-attendance',
          group: 'Acciones rápidas',
          label: 'Ver Control de Asistencia del Equipo',
          sublabel: 'Puntualidad y marcaciones del día',
          icon: <Clock className="h-4 w-4 text-[#2563EB]" />,
          onSelect: () => {
            setOrgSection('attendance');
            setActiveView('equipo');
            setOpen(false);
          },
        },
        {
          id: 'act-export-pdf',
          group: 'Acciones rápidas',
          label: 'Exportar Reporte Ejecutivo (PDF)',
          sublabel: 'Metas, cumplimiento y desempeño general',
          icon: <FileDown className="h-4 w-4 text-[#22C55E]" />,
          onSelect: () => {
            setOpen(false);
            exportExecutivePdfReport({
              company,
              objectives,
              tasks,
              profiles,
              departments,
              attendanceLogs,
            });
          },
        }
      );
    }

    for (const act of quickActions) {
      if (!q || `${act.label} ${act.sublabel ?? ''}`.toLowerCase().includes(q)) {
        list.push(act);
      }
    }

    // 2. Tareas
    const matchedTasks = tasks
      .filter((t) => {
        if (isLimitedTaskScope && currentProfile && t.assigned_to !== currentProfile.id) {
          return false;
        }
        if (!q) return true;
        return `${formatTaskCode(t.id)} ${t.title} ${t.status}`.toLowerCase().includes(q);
      })
      .slice(0, q ? 8 : 4);

    for (const t of matchedTasks) {
      list.push({
        id: `task-${t.id}`,
        group: 'Tareas',
        label: `${formatTaskCode(t.id)} · ${t.title}`,
        sublabel: `Estado: ${t.status.replace('_', ' ')} · Límite: ${t.due_date}`,
        icon: <CheckSquare className="h-4 w-4 text-[#2563EB]" />,
        onSelect: () => {
          navigateToTask(t.id);
          setOpen(false);
        },
      });
    }

    // 3. Metas
    const matchedObj = objectives
      .filter((o) => (!q ? true : `${o.title} ${o.description}`.toLowerCase().includes(q)))
      .slice(0, q ? 6 : 3);

    for (const o of matchedObj) {
      list.push({
        id: `obj-${o.id}`,
        group: 'Metas',
        label: o.title,
        sublabel: `Límite: ${o.deadline}`,
        icon: <Target className="h-4 w-4 text-[#22C55E]" />,
        onSelect: () => {
          navigateToDirectionForObjective(o.id);
          setOpen(false);
        },
      });
    }

    // 4. Canales
    const matchedChannels = chatChannels
      .filter((c) => (!q ? true : `${c.name} ${c.description}`.toLowerCase().includes(q)))
      .slice(0, q ? 5 : 2);

    for (const ch of matchedChannels) {
      list.push({
        id: `ch-${ch.id}`,
        group: 'Canales',
        label: `#${ch.name}`,
        sublabel: ch.description || 'Canal operativo',
        icon: <Hash className="h-4 w-4 text-[#64748B]" />,
        onSelect: () => {
          selectChannel(ch.id);
          setActiveView('canales');
          setOpen(false);
        },
      });
    }

    // 5. Colaboradores (para Jefes y Gerente, o búsqueda general)
    if (isManager) {
      const matchedProfiles = profiles
        .filter((p) => {
          const title = getMemberDisplayTitle(p, companyRoles);
          return !q
            ? true
            : `${p.full_name} ${p.employee_code} ${title}`.toLowerCase().includes(q);
        })
        .slice(0, q ? 6 : 2);

      for (const p of matchedProfiles) {
        const title = getMemberDisplayTitle(p, companyRoles);
        list.push({
          id: `prof-${p.id}`,
          group: 'Equipo',
          label: p.full_name,
          sublabel: `${p.employee_code} · ${title}`,
          icon: <User className="h-4 w-4 text-[#475569]" />,
          onSelect: () => {
            setOrgSection('structure');
            setActiveView('equipo');
            setOpen(false);
          },
        });
      }
    }

    return list;
  }, [
    query,
    openShift,
    currentProfile,
    themeMode,
    isManager,
    tasks,
    objectives,
    chatChannels,
    profiles,
    companyRoles,
    company,
    departments,
    attendanceLogs,
    setOpen,
    checkOutShift,
    checkInShift,
    setThemeMode,
    onOpenSettings,
    setOrgSection,
    setActiveView,
    navigateToTask,
    navigateToDirectionForObjective,
    selectChannel,
  ]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!open) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (items.length > 0 ? (prev + 1) % items.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) =>
        items.length > 0 ? (prev - 1 + items.length) % items.length : 0
      );
      return;
    }
    if (e.key === 'Enter' && items[activeIndex]) {
      e.preventDefault();
      items[activeIndex].onSelect();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 backdrop-blur-[2px] px-4 pt-16 md:pt-24"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Buscador rápido STRE"
        onKeyDown={handleKeyDown}
        className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[#2563EB]" strokeWidth={2} />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar tarea (#T-), meta, colaborador, canal o acción..."
            className="flex-1 bg-transparent text-[13.5px] font-medium text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none"
          />
          <kbd className="hidden sm:inline-flex rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-0.5 font-mono text-[10px] font-semibold text-[#64748B]">
            ESC
          </kbd>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            aria-label="Cerrar buscador"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-[#F1F5F9]">
          {items.length === 0 ? (
            <div className="px-5 py-10 text-center text-[13px] text-[#64748B]">
              Sin coincidencias para "{query}".
            </div>
          ) : (
            items.map((item, idx) => {
              const isSelected = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={item.onSelect}
                  className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-[#F8FAFC]'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]">
                      {item.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold text-[#0F172A]">
                        {item.label}
                      </p>
                      {item.sublabel && (
                        <p className="truncate text-[11.5px] text-[#64748B]">{item.sublabel}</p>
                      )}
                    </div>
                  </div>
                  <span className="shrink-0 rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B]">
                    {item.group}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
