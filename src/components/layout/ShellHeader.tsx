import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Edit2,
  GitBranch,
  LogOut,
  Minus,
  PanelLeft,
  RefreshCw,
  Settings,
  Square,
  X,
} from 'lucide-react';
import { StreLogo } from '../common/StreLogo';
import { RoleBadge } from '../ui/StatusIndicator';
import { useStreStore } from '../../store/useStreStore';
import { isTaskAtRisk, isTaskOverdue } from '../../services/tasksService';
import { getDirectSupervisor } from '../../services/teamService';
import { StreView } from '../../types/stre';

interface ShellHeaderProps {
  onOpenSettings: () => void;
}

const MODULES: { id: StreView; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'metas', label: 'Metas' },
  { id: 'tareas', label: 'Tareas' },
  { id: 'equipo', label: 'Equipo' },
  { id: 'canales', label: 'Canales' },
];

export const ShellHeader: React.FC<ShellHeaderProps> = ({ onOpenSettings }) => {
  const activeView = useStreStore((s) => s.activeView);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const toggleSidebar = useStreStore((s) => s.toggleSidebar);
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const taskComments = useStreStore((s) => s.taskComments);
  const unreadByChannel = useStreStore((s) => s.unreadByChannel);
  const realtimeConnected = useStreStore((s) => s.realtimeConnected);
  const loadingData = useStreStore((s) => s.loadingData);
  const refreshWorkspaceData = useStreStore((s) => s.refreshWorkspaceData);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);
  const updateMissionVision = useStreStore((s) => s.updateMissionVision);
  const signOut = useStreStore((s) => s.signOut);

  const [isMaximized, setIsMaximized] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  // Constant Vision header inline editor (gerente only)
  const [editingVision, setEditingVision] = useState(false);
  const [visionDraft, setVisionDraft] = useState('');
  const [savingVision, setSavingVision] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const desktopBridge =
    typeof window !== 'undefined' ? window.electronAPI ?? window.streDesktop : undefined;
  const isTauri = Boolean(typeof window !== 'undefined' && window.__TAURI__);
  const isDesktopApp = Boolean(desktopBridge?.isElectron || isTauri);
  const isGerente = currentProfile?.role === 'gerente';

  useEffect(() => {
    if (desktopBridge) {
      desktopBridge.isMaximized().then(setIsMaximized).catch(() => {});
      return desktopBridge.onMaximizedChange((val) => setIsMaximized(val));
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      const win = window.__TAURI__.window.getCurrentWindow();
      win.isMaximized().then(setIsMaximized).catch(() => {});
    }
    return undefined;
  }, [desktopBridge, isTauri]);

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const userDept = departments.find((d) => d.id === currentProfile?.department_id);
  const initials = (currentProfile?.full_name ?? 'US')
    .split(' ')
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();

  const alerts = useMemo(() => {
    const pendingVal = tasks.filter((t) => t.status === 'en_validacion');
    const atRiskTasks = tasks.filter((t) => isTaskAtRisk(t, taskComments));
    const atRiskObj = objectives.filter((o) => o.status === 'at_risk');
    const recentBlockers = taskComments.filter((c) => c.type === 'bloqueo').slice(-5);
    return {
      pendingVal,
      atRiskTasks,
      atRiskObj,
      recentBlockers,
      total: pendingVal.length + atRiskTasks.length + atRiskObj.length,
    };
  }, [tasks, objectives, taskComments]);

  const handleCopyCompanyId = async () => {
    if (!company?.id) return;
    try {
      await navigator.clipboard.writeText(company.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const handleStartEditVision = () => {
    if (!isGerente || !company) return;
    setVisionDraft(company.vision);
    setEditingVision(true);
  };

  const handleSaveVision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !isGerente) return;
    setSavingVision(true);
    try {
      await updateMissionVision(company.mission, visionDraft.trim());
      setEditingVision(false);
    } finally {
      setSavingVision(false);
    }
  };

  const handleMinimize = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowMinimize === 'function') {
        desktopBridge.windowMinimize();
      } else {
        desktopBridge.minimize();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      void window.__TAURI__.window.getCurrentWindow().minimize();
    }
  };

  const handleToggleMaximize = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowToggleMaximize === 'function') {
        desktopBridge.windowToggleMaximize();
      } else {
        desktopBridge.toggleMaximize();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      const win = window.__TAURI__.window.getCurrentWindow();
      void win.toggleMaximize().then(() => win.isMaximized().then(setIsMaximized));
    }
  };

  const handleClose = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowClose === 'function') {
        desktopBridge.windowClose();
      } else {
        desktopBridge.close();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      void window.__TAURI__.window.getCurrentWindow().close();
    }
  };

  return (
    <div className="relative z-30 shrink-0 select-none">
      {/* Primary Top Shell Bar */}
      <header
        data-tauri-drag-region
        className={`app-drag-region flex h-11 items-center justify-between gap-2 border-b border-white/[0.07] bg-[#0F1217] pl-3 ${
          isDesktopApp ? 'pr-0' : 'pr-3'
        }`}
      >
        {/* Left: Sidebar Toggle + Brand + Company Context + Organic Modules */}
        <div
          data-tauri-drag-region
          className="flex h-full min-w-0 flex-1 items-center gap-2.5 overflow-hidden"
        >
          <button
            type="button"
            onClick={toggleSidebar}
            className="app-no-drag hidden md:flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#FFFFFF] transition-colors"
            title="Alternar panel lateral"
            aria-label="Alternar panel lateral"
          >
            <PanelLeft className="h-4 w-4" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={() => setActiveView('inicio')}
            className="app-no-drag flex shrink-0 items-center px-1 hover:opacity-90"
            title="STRE — Strategic Task & Resource Engine"
          >
            <StreLogo size={19} showWordmark />
          </button>

          {company && (
            <div
              data-tauri-drag-region
              className="hidden sm:flex items-center gap-2 border-l border-white/[0.08] pl-2.5 text-[11.5px] shrink-0"
            >
              <span className="truncate max-w-[150px] font-medium text-[#D1D5DB]">
                {company.name}
              </span>
            </div>
          )}

          <div className="hidden md:block h-3.5 w-px shrink-0 bg-white/[0.08]" />

          {/* Horizontal Primary Navigation (Desktop >= 768px) */}
          <nav
            className="app-no-drag no-scrollbar hidden md:flex h-full min-w-0 items-center gap-0.5 overflow-x-auto"
            aria-label="Navegación principal"
          >
            {MODULES.map((mod) => {
              const isActive = activeView === mod.id;
              const totalUnread = Object.values(unreadByChannel).reduce((a, b) => a + b, 0);
              const badge =
                mod.id === 'tareas' && alerts.pendingVal.length > 0
                  ? alerts.pendingVal.length
                  : mod.id === 'metas' && alerts.atRiskObj.length > 0
                    ? alerts.atRiskObj.length
                    : mod.id === 'canales' && totalUnread > 0
                      ? totalUnread
                      : null;

              return (
                <button
                  key={mod.id}
                  type="button"
                  onClick={() => setActiveView(mod.id)}
                  className={`app-no-drag relative flex h-full shrink-0 items-center gap-1.5 px-3 text-[12px] font-medium transition-colors whitespace-nowrap ${
                    isActive
                      ? 'text-[#FFFFFF]'
                      : 'text-[#9CA3AF] hover:bg-white/[0.04] hover:text-[#F5F5F5]'
                  }`}
                >
                  <span>{mod.label}</span>
                  {badge !== null && (
                    <span className="font-mono text-[10px] text-[#C4934A] bg-white/[0.05] px-1.5 py-0.2 rounded-[3px]">
                      {badge}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute bottom-0 left-2 right-2 h-[1.5px] bg-[#FFFFFF]" />
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Right: Realtime Sync + Role Badge + Alerts + Settings + Profile + Desktop Window Controls */}
        <div ref={popoverRef} className="app-no-drag flex h-full shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshWorkspaceData()}
            className="app-no-drag hidden lg:inline-flex h-7 items-center gap-1.5 rounded-[4px] px-2 font-mono text-[10px] text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#F5F5F5] transition-colors"
            title="Sincronizar con PostgreSQL"
          >
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: realtimeConnected ? '#5E9E76' : '#C4934A' }}
            />
            <span>{realtimeConnected ? 'LIVE' : 'SYNC'}</span>
            <RefreshCw className={`h-3 w-3 ${loadingData ? 'animate-spin' : ''}`} strokeWidth={1.5} />
          </button>

          {currentProfile && (
            <div className="hidden md:flex items-center">
              <RoleBadge role={currentProfile.role} />
            </div>
          )}

          {/* Mobile Quick Access to Equipo / Jerarquía (< 768px) */}
          <button
            type="button"
            onClick={() => setActiveView('equipo')}
            className={`app-no-drag md:hidden flex h-7 items-center gap-1 rounded-[4px] px-2 text-[11px] font-medium transition-colors ${
              activeView === 'equipo'
                ? 'bg-white/[0.12] text-[#FFFFFF]'
                : 'text-[#9CA3AF] hover:bg-white/[0.06]'
            }`}
            title="Equipo y Jerarquía"
            aria-label="Equipo y Jerarquía"
          >
            <GitBranch className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          {/* Notifications Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setProfileOpen(false);
              }}
              className="app-no-drag relative flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#FFFFFF] transition-colors"
              title="Alertas y validaciones"
              aria-label="Alertas y validaciones"
            >
              <Bell className="h-3.5 w-3.5" strokeWidth={1.6} />
              {alerts.total > 0 && (
                <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#C4934A]" />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 top-9 z-50 w-80 rounded-[6px] border border-white/[0.09] bg-[#12151B] shadow-2xl">
                <div className="flex items-center justify-between border-b border-white/[0.07] px-3.5 py-2.5">
                  <span className="text-[12px] font-semibold text-[#F5F5F5]">
                    Alertas y validaciones
                  </span>
                  <span className="font-mono text-[10.5px] text-[#9CA3AF]">
                    {alerts.total} activas
                  </span>
                </div>

                <div className="max-h-72 divide-y divide-white/[0.06] overflow-y-auto">
                  {alerts.pendingVal.map((t) => {
                    const directSup = getDirectSupervisor(profiles, t.assigned_to);
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          setActiveView('tareas');
                          setDirectionQuickFilter('en_validacion');
                          setNotifOpen(false);
                        }}
                        className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-white/[0.04]"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4934A]" />
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-[#F5F5F5]">{t.title}</p>
                          <p className="text-[11px] text-[#9CA3AF]">
                            En validación ·{' '}
                            {directSup ? `Valida: ${directSup.full_name}` : 'Jefatura / Gerencia'}
                          </p>
                        </div>
                      </button>
                    );
                  })}

                  {alerts.atRiskTasks.map((t) => (
                    <button
                      key={`risk-${t.id}`}
                      type="button"
                      onClick={() => {
                        setActiveView('tareas');
                        setDirectionQuickFilter(isTaskOverdue(t) ? 'vencidas' : 'all');
                        setNotifOpen(false);
                      }}
                      className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-white/[0.04]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C75B5B]" />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-[#F5F5F5]">{t.title}</p>
                        <p className="text-[11px] text-[#9CA3AF]">
                          Tarea en riesgo · Límite {t.due_date}
                        </p>
                      </div>
                    </button>
                  ))}

                  {alerts.atRiskObj.map((o) => (
                    <button
                      key={`obj-${o.id}`}
                      type="button"
                      onClick={() => {
                        setActiveView('metas');
                        setNotifOpen(false);
                      }}
                      className="flex w-full items-start gap-2.5 px-3.5 py-2.5 text-left hover:bg-white/[0.04]"
                    >
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C4934A]" />
                      <div className="min-w-0">
                        <p className="truncate text-[12px] font-medium text-[#F5F5F5]">{o.title}</p>
                        <p className="text-[11px] text-[#9CA3AF]">
                          Meta en riesgo · Límite {o.deadline}
                        </p>
                      </div>
                    </button>
                  ))}

                  {alerts.total === 0 && (
                    <div className="px-4 py-6 text-center text-[12px] text-[#6B7280]">
                      Sin alertas pendientes.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Settings */}
          <button
            type="button"
            onClick={onOpenSettings}
            className="app-no-drag flex h-7 w-7 items-center justify-center rounded-[4px] text-[#9CA3AF] hover:bg-white/[0.06] hover:text-[#FFFFFF] transition-colors"
            title="Configuración de IA y conexión"
            aria-label="Configuración"
          >
            <Settings className="h-3.5 w-3.5" strokeWidth={1.6} />
          </button>

          {/* Authenticated User Profile Popover */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setProfileOpen((v) => !v);
                setNotifOpen(false);
              }}
              className="app-no-drag flex h-7 items-center gap-1.5 rounded-[4px] border border-white/[0.09] bg-[#12151B] px-2 text-[11px] font-medium text-[#F5F5F5] hover:border-white/[0.2] hover:bg-white/[0.06] transition-colors"
              title={
                currentProfile ? `${currentProfile.full_name} · ${currentProfile.job_title}` : 'Perfil'
              }
            >
              <span className="font-mono text-[10.5px] font-semibold">{initials}</span>
            </button>

            {profileOpen && currentProfile && (
              <div className="absolute right-0 top-9 z-50 w-72 rounded-[6px] border border-white/[0.09] bg-[#12151B] p-3.5 space-y-3 shadow-2xl">
                <div>
                  <p className="text-[13px] font-semibold text-[#FFFFFF]">
                    {currentProfile.full_name}
                  </p>
                  <p className="text-[11.5px] text-[#9CA3AF]">{currentProfile.job_title}</p>
                  {userDept && <p className="mt-0.5 text-[11px] text-[#6B7280]">{userDept.name}</p>}
                  <div className="mt-2">
                    <RoleBadge role={currentProfile.role} />
                  </div>
                </div>

                {company && (
                  <div className="border-t border-white/[0.07] pt-2.5 space-y-1.5">
                    <div className="flex items-center justify-between text-[10.5px] text-[#6B7280]">
                      <span>ID DE EMPRESA</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyCompanyId()}
                        className="inline-flex items-center gap-1 text-[#D1D5DB] hover:text-[#FFFFFF]"
                      >
                        {copiedId ? (
                          <>
                            <Check className="h-3 w-3 text-[#5E9E76]" />
                            Copiado
                          </>
                        ) : (
                          <>
                            <Copy className="h-3 w-3" />
                            Copiar
                          </>
                        )}
                      </button>
                    </div>
                    <p className="truncate rounded-[3px] border border-white/[0.07] bg-[#0B0D10] px-2 py-1 font-mono text-[10px] text-[#9CA3AF]">
                      {company.id}
                    </p>
                  </div>
                )}

                <div className="flex items-center gap-2 border-t border-white/[0.07] pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      onOpenSettings();
                    }}
                    className="flex-1 rounded-[4px] border border-white/[0.09] bg-white/[0.04] py-1.5 text-[11.5px] font-medium text-[#F5F5F5] hover:bg-white/[0.08]"
                  >
                    Configuración
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      void signOut();
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-[4px] border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11.5px] font-medium text-[#C75B5B] hover:bg-red-500/20"
                  >
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Salir
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Native Desktop Window Controls — Visible ONLY in Electron (.exe) or Tauri */}
          {isDesktopApp && (
            <div className="app-no-drag ml-1 flex h-full shrink-0 items-center border-l border-white/[0.07]">
              <button
                type="button"
                onClick={handleMinimize}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#9CA3AF] hover:bg-white/10 hover:text-[#FFFFFF] transition-colors"
                title="Minimizar"
                aria-label="Minimizar ventana"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
              <button
                type="button"
                onClick={handleToggleMaximize}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#9CA3AF] hover:bg-white/10 hover:text-[#FFFFFF] transition-colors"
                title={isMaximized ? 'Restaurar' : 'Maximizar'}
                aria-label={isMaximized ? 'Restaurar ventana' : 'Maximizar ventana'}
              >
                {isMaximized ? (
                  <Copy className="h-3 w-3" strokeWidth={1.5} />
                ) : (
                  <Square className="h-3 w-3" strokeWidth={1.5} />
                )}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#9CA3AF] hover:bg-red-500/80 hover:text-white transition-colors"
                title="Cerrar"
                aria-label="Cerrar aplicación"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Constant Strategic Vision Strip (editable only by gerente) */}
      {company && (company.vision || isGerente) && (
        <div className="flex min-h-[28px] items-center justify-between gap-3 border-b border-white/[0.05] bg-[#0B0D10] px-4 py-1">
          {editingVision ? (
            <form
              onSubmit={(e) => void handleSaveVision(e)}
              className="flex w-full items-center gap-2"
            >
              <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#6B7280]">
                VISIÓN
              </span>
              <input
                type="text"
                value={visionDraft}
                onChange={(e) => setVisionDraft(e.target.value)}
                placeholder="Define el norte estratégico de la empresa..."
                className="app-no-drag h-6 flex-1 rounded-[3px] border border-white/[0.15] bg-[#12151B] px-2 text-[11.5px] text-[#F5F5F5] focus:border-[#FFFFFF] focus:outline-none"
                autoFocus
              />
              <button
                type="submit"
                disabled={savingVision}
                className="app-no-drag inline-flex h-6 items-center gap-1 rounded-[3px] bg-[#FFFFFF] px-2 text-[11px] font-medium text-[#0B0D10] hover:bg-[#E5E5E5] disabled:opacity-50"
              >
                <Check className="h-3 w-3" />
                Guardar
              </button>
              <button
                type="button"
                onClick={() => setEditingVision(false)}
                className="app-no-drag inline-flex h-6 items-center rounded-[3px] border border-white/[0.1] px-2 text-[11px] text-[#9CA3AF] hover:text-[#F5F5F5]"
              >
                Cancelar
              </button>
            </form>
          ) : (
            <>
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="shrink-0 font-mono text-[9.5px] uppercase tracking-[0.08em] text-[#6B7280]">
                  VISIÓN
                </span>
                <p className="truncate text-[11px] text-[#9CA3AF]">
                  {company.vision || 'Define la visión corporativa como referencia constante para tu equipo.'}
                </p>
              </div>
              {isGerente && (
                <button
                  type="button"
                  onClick={handleStartEditVision}
                  className="app-no-drag inline-flex shrink-0 items-center gap-1 text-[10.5px] text-[#6B7280] hover:text-[#FFFFFF] transition-colors"
                  title="Editar Visión de la empresa"
                >
                  <Edit2 className="h-2.5 w-2.5" strokeWidth={1.5} />
                  <span className="hidden sm:inline">Editar</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
