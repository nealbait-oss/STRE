import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Bell,
  Check,
  CheckSquare,
  ChevronDown,
  Copy,
  Home,
  LogIn,
  LogOut,
  Menu,
  MessageSquare,
  Minus,
  Moon,
  RefreshCw,
  Settings,
  Square,
  Sun,
  Target,
  User,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { StreLogo } from '../common/StreLogo';
import { RoleBadge } from '../ui/StatusIndicator';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { isTaskAtRisk, isTaskOverdue } from '../../services/tasksService';
import { getDirectSupervisor } from '../../services/teamService';
import { getOpenShiftToday } from '../../services/attendanceService';
import { computeSlaAlerts } from '../../services/slaService';
import { StreView } from '../../types/stre';

interface ShellHeaderProps {
  onOpenSettings: () => void;
}

export const ShellHeader: React.FC<ShellHeaderProps> = ({ onOpenSettings }) => {
  const activeView = useStreStore((s) => s.activeView);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const taskComments = useStreStore((s) => s.taskComments);
  const realtimeConnected = useStreStore((s) => s.realtimeConnected);
  const loadingData = useStreStore((s) => s.loadingData);
  const setDirectionQuickFilter = useStreStore((s) => s.setDirectionQuickFilter);
  const themeMode = useStreStore((s) => s.themeMode);
  const setThemeMode = useStreStore((s) => s.setThemeMode);
  const isOnline = useStreStore((s) => s.isOnline);
  const pendingOfflineCount = useStreStore((s) => s.pendingOfflineCount);
  const syncingOffline = useStreStore((s) => s.syncingOffline);
  const syncOfflineQueue = useStreStore((s) => s.syncOfflineQueue);
  const attendanceLogs = useStreStore((s) => s.attendanceLogs);
  const checkInShift = useStreStore((s) => s.checkInShift);
  const checkOutShift = useStreStore((s) => s.checkOutShift);
  const navigateToTask = useStreStore((s) => s.navigateToTask);
  const setOrgSection = useStreStore((s) => s.setOrgSection);
  const signOut = useStreStore((s) => s.signOut);

  const [isMaximized, setIsMaximized] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [shiftBusy, setShiftBusy] = useState(false);
  const [confirmingCheckOut, setConfirmingCheckOut] = useState(false);

  const popoverRef = useRef<HTMLDivElement>(null);
  const desktopBridge =
    typeof window !== 'undefined' ? window.electronAPI ?? window.streDesktop : undefined;
  const isTauri = Boolean(typeof window !== 'undefined' && window.__TAURI__);
  const isDesktopApp = Boolean(desktopBridge?.isElectron || isTauri);
  const {
    companyRoles,
    permissions,
    roleName,
    isCompanyOwner,
    canManageCompany,
    canManageRoles,
    canManageTeam,
    canManageObjectives,
    canAssignTasks,
    canApproveTasks,
    canViewAllKpis,
    canViewActivity,
  } = useAuthRole();
  const canInviteMembers =
    canManageTeam || canManageRoles || canManageCompany || isCompanyOwner;
  const isOperario =
    !canViewAllKpis &&
    !canManageTeam &&
    !canManageObjectives &&
    !canAssignTasks &&
    !canApproveTasks;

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
        setStatusMenuOpen(false);
        setConfirmingCheckOut(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, []);

  const userDept = departments.find((d) => d.id === currentProfile?.department_id);
  const firstName = (currentProfile?.full_name ?? 'Usuario').split(' ')[0];
  const roleDisplayTitle = isOperario
    ? firstName
    : currentProfile?.role === 'gerente'
      ? roleName || 'Gerencia General'
      : currentProfile
        ? getMemberDisplayTitle(currentProfile, companyRoles)
        : firstName;

  const openShift = currentProfile
    ? getOpenShiftToday(attendanceLogs, currentProfile.id)
    : null;
  const isInicioDashboard =
    activeView === 'inicio' && (controlSection === 'dashboard' || !canViewActivity);
  const shiftStartedTime = openShift
    ? new Date(openShift.check_in_at).toLocaleTimeString('es-PE', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  useEffect(() => {
    if (!openShift || !isInicioDashboard) {
      setConfirmingCheckOut(false);
    }
  }, [openShift, isInicioDashboard]);

  useEffect(() => {
    if (!confirmingCheckOut) return;
    const timer = window.setTimeout(() => setConfirmingCheckOut(false), 6000);
    return () => window.clearTimeout(timer);
  }, [confirmingCheckOut]);

  const handleStartShift = async () => {
    if (shiftBusy) return;
    setShiftBusy(true);
    try {
      await checkInShift();
    } finally {
      setShiftBusy(false);
    }
  };

  const handleConfirmEndShift = async () => {
    if (shiftBusy) return;
    setShiftBusy(true);
    try {
      await checkOutShift();
      setConfirmingCheckOut(false);
    } finally {
      setShiftBusy(false);
    }
  };

  const renderShiftControl = (compactMobile = false) => {
    if (!currentProfile) return null;

    if (!openShift) {
      return (
        <button
          type="button"
          disabled={shiftBusy}
          onClick={() => void handleStartShift()}
          className="inline-flex min-h-[44px] md:min-h-0 md:h-9 items-center gap-2 rounded-full bg-emerald-600 px-4 md:px-3.5 text-[13px] md:text-[12.5px] font-semibold text-white shadow-[0_1px_2px_rgba(16,185,129,0.25)] hover:bg-emerald-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          title={`Iniciar jornada laboral (horario asignado: ${currentProfile.shift_start} - ${currentProfile.shift_end})`}
        >
          <LogIn className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>Iniciar turno</span>
          {!compactMobile && (
            <span className="hidden lg:inline font-mono text-[11px] font-medium text-emerald-100/90 tabular-nums">
              {currentProfile.shift_start} - {currentProfile.shift_end}
            </span>
          )}
        </button>
      );
    }

    if (confirmingCheckOut) {
      return (
        <div
          className={`inline-flex min-h-[44px] md:min-h-0 md:h-9 items-center gap-1.5 rounded-full border pl-3 pr-1.5 text-[12px] transition-colors ${
            themeMode === 'dark'
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              : 'border-rose-200 bg-rose-50/90 text-rose-700'
          }`}
        >
          <span className="font-medium whitespace-nowrap">¿Finalizar?</span>
          <button
            type="button"
            disabled={shiftBusy}
            onClick={() => void handleConfirmEndShift()}
            className="inline-flex h-8 md:h-6 items-center rounded-full bg-rose-600 px-3 md:px-2.5 text-[12px] md:text-[11.5px] font-semibold text-white hover:bg-rose-700 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            Confirmar
          </button>
          <button
            type="button"
            disabled={shiftBusy}
            onClick={() => setConfirmingCheckOut(false)}
            className={`flex h-8 w-8 md:h-6 md:w-6 items-center justify-center rounded-full transition-colors ${
              themeMode === 'dark'
                ? 'text-rose-300 hover:bg-rose-500/20'
                : 'text-rose-500 hover:bg-rose-100'
            }`}
            title="Cancelar"
            aria-label="Cancelar cierre de turno"
          >
            <X className="h-3.5 w-3.5 md:h-3 md:w-3" strokeWidth={2} />
          </button>
        </div>
      );
    }

    return (
      <div className="inline-flex items-center gap-2">
        {!compactMobile && (
          <span
            className={`hidden lg:inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[12px] font-medium ${
              themeMode === 'dark'
                ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
                : 'border-emerald-200 bg-emerald-50/80 text-emerald-800'
            }`}
          >
            <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
            <span className="whitespace-nowrap">En turno desde {shiftStartedTime}</span>
          </span>
        )}
        <button
          type="button"
          disabled={shiftBusy}
          onClick={() => setConfirmingCheckOut(true)}
          className={`inline-flex min-h-[44px] md:min-h-0 md:h-9 items-center gap-1.5 rounded-full border px-4 md:px-3.5 text-[13px] md:text-[12.5px] font-semibold disabled:opacity-60 transition-colors whitespace-nowrap ${
            themeMode === 'dark'
              ? 'border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
              : 'border-rose-200 bg-[#FFFFFF] text-rose-600 hover:bg-rose-50'
          }`}
          title={`En turno desde las ${shiftStartedTime}. Clic para finalizar`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span>Finalizar turno</span>
        </button>
      </div>
    );
  };

  const alerts = useMemo(() => {
    const pendingVal = tasks.filter((t) => t.status === 'en_validacion');
    const atRiskTasks = tasks.filter((t) => isTaskAtRisk(t, taskComments));
    const atRiskObj = objectives.filter((o) => o.status === 'at_risk');
    const slaAlerts = computeSlaAlerts({
      currentProfile,
      profiles,
      tasks,
      attendanceLogs,
      permissions,
      companyRoles,
      company,
    });
    return {
      pendingVal,
      atRiskTasks,
      atRiskObj,
      slaAlerts,
      total: pendingVal.length + atRiskTasks.length + atRiskObj.length + slaAlerts.length,
    };
  }, [
    tasks,
    objectives,
    taskComments,
    currentProfile,
    profiles,
    attendanceLogs,
    permissions,
    companyRoles,
    company,
  ]);

  const headerCopy = useMemo<{
    title: string;
    subtitle: string;
    companyLine?: string | null;
    missionTitle?: string;
  }>(() => {
    if (activeView === 'inicio') {
      if (controlSection !== 'dashboard' && canViewActivity) {
        return {
          title: 'Actividad',
          subtitle: 'Historial de movimientos operativos.',
        };
      }
      const companyLine = company?.name
        ? `${company.name}${company.sector ? ` · ${company.sector}` : ''}`
        : null;
      const missionText = company?.mission?.trim() || '';
      if (isOperario) {
        return {
          title: `Hola, ${firstName}`,
          companyLine,
          subtitle: missionText || 'Tus tareas del día.',
          missionTitle: missionText || undefined,
        };
      }
      return {
        title: `Bienvenido, ${roleDisplayTitle}`,
        companyLine,
        subtitle: missionText || 'Resumen general.',
        missionTitle: missionText || undefined,
      };
    }
    if (activeView === 'metas') {
      return {
        title: 'Metas',
        subtitle: 'Objetivos estratégicos y avance.',
      };
    }
    if (activeView === 'tareas') {
      return isOperario
        ? { title: 'Mis Tareas', subtitle: 'Tareas asignadas.' }
        : { title: 'Tareas', subtitle: 'Seguimiento operativo.' };
    }
    if (activeView === 'equipo') {
      return isOperario
        ? { title: 'Mi Equipo', subtitle: 'Compañeros y asistencia.' }
        : { title: 'Equipo', subtitle: 'Miembros, áreas y asistencia.' };
    }
    if (activeView === 'perfil') {
      return {
        title: 'Mi Perfil',
        subtitle: 'Datos personales y cuenta.',
      };
    }
    return {
      title: 'Canales',
      subtitle: 'Comunicación del equipo.',
    };
  }, [
    activeView,
    controlSection,
    canViewActivity,
    isOperario,
    firstName,
    roleDisplayTitle,
    company?.name,
    company?.sector,
    company?.mission,
  ]);

  const handleCopyCompanyId = async () => {
    if (!company?.id) return;
    try {
      await navigator.clipboard.writeText(company.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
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

  const statusLabel = !isOnline
    ? pendingOfflineCount > 0
      ? `Offline (${pendingOfflineCount})`
      : 'Sin conexión'
    : pendingOfflineCount > 0
      ? `Pendientes (${pendingOfflineCount})`
      : realtimeConnected
        ? 'En línea'
        : 'Sincronizando';

  const statusDotColor = !isOnline
    ? '#EF4444'
    : pendingOfflineCount > 0 || !realtimeConnected
      ? '#F59E0B'
      : '#10B981';

  return (
    <div ref={popoverRef} className="relative z-30 shrink-0 select-none">
      {/* Desktop Native Window Title Bar (ONLY in Electron .exe / Tauri) */}
      {isDesktopApp && (
        <div
          data-tauri-drag-region
          className="app-drag-region flex h-8 items-center justify-between bg-[#0F172A] pl-4 pr-0 text-[#94A3B8]"
        >
          <span className="text-[11px] font-medium tracking-wide text-[#94A3B8]">
            {company ? `${company.name} — STRE` : 'STRE'}
          </span>
          <div className="app-no-drag flex h-full items-center">
            <button
              type="button"
              onClick={handleMinimize}
              className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors"
              title="Minimizar"
              aria-label="Minimizar ventana"
            >
              <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <button
              type="button"
              onClick={handleToggleMaximize}
              className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors"
              title={isMaximized ? 'Restaurar' : 'Maximizar'}
              aria-label={isMaximized ? 'Restaurar ventana' : 'Maximizar ventana'}
            >
              {isMaximized ? (
                <Copy className="h-3 w-3" strokeWidth={1.75} />
              ) : (
                <Square className="h-3 w-3" strokeWidth={1.75} />
              )}
            </button>
            <button
              type="button"
              onClick={handleClose}
              className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-red-500/80 hover:text-white transition-colors"
              title="Cerrar"
              aria-label="Cerrar aplicación"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace Header */}
      <header className="bg-[#F8FAFC] px-4 pt-3 pb-2 md:px-8 md:pt-6 md:pb-3">
        {/* Mobile Minimalist Header (< 768px): Bell | Centered Logo | Menu */}
        <div className="grid grid-cols-3 items-center md:hidden">
          <div className="flex items-center justify-start">
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setStatusMenuOpen(false);
              }}
              className="relative flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#475569] hover:bg-white transition-colors"
              aria-label="Alertas"
            >
              <Bell className="h-5 w-5" strokeWidth={1.75} />
              {alerts.total > 0 && (
                <span className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-[#EF4444]" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setControlSection('dashboard');
              setActiveView('inicio');
            }}
            className="flex min-h-[44px] items-center justify-center justify-self-center"
          >
            <StreLogo size={22} showWordmark variant={themeMode === 'dark' ? 'dark' : 'light'} />
          </button>

          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#0F172A] hover:bg-white transition-colors"
              aria-label="Abrir menú"
            >
              <Menu className="h-5 w-5" strokeWidth={1.8} />
            </button>
          </div>
        </div>

        {/* Mobile Direct Shift Bar on Inicio (< 768px) */}
        {isInicioDashboard && currentProfile && (
          <div className="mt-2 flex items-center justify-between gap-2.5 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 md:hidden">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#475569]">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: statusDotColor }}
                />
                <span className="truncate">{statusLabel}</span>
                {openShift && (
                  <span className="text-[#94A3B8]">·</span>
                )}
                {openShift && (
                  <span className="truncate font-semibold text-[#15803D]">
                    En turno {shiftStartedTime}
                  </span>
                )}
              </div>
              {!openShift && (
                <p className="truncate font-mono text-[11px] text-[#64748B]">
                  Turno {currentProfile.shift_start} – {currentProfile.shift_end}
                </p>
              )}
            </div>
            <div className="shrink-0">{renderShiftControl(true)}</div>
          </div>
        )}

        {/* Desktop Minimalist Header (>= 768px): Title | Direct Shift Control + Bell + "• En línea" Pill */}
        <div className="hidden md:flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] leading-tight">
              {headerCopy.title}
            </h1>
            {headerCopy.companyLine && (
              <p className="mt-1 truncate text-[13px] font-semibold text-[#334155]">
                {headerCopy.companyLine}
              </p>
            )}
            <p
              className={`${
                headerCopy.companyLine
                  ? 'mt-0.5 line-clamp-2 max-w-2xl text-[12.5px]'
                  : 'mt-1 truncate text-[13.5px]'
              } text-[#64748B]`}
              title={headerCopy.missionTitle}
            >
              {headerCopy.subtitle}
            </p>
          </div>

          <div className="flex shrink-0 items-center gap-2.5 pt-0.5">
            {isInicioDashboard && currentProfile && renderShiftControl(false)}

            {/* Discreet Alerts Trigger */}
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                setStatusMenuOpen(false);
              }}
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-[#64748B] hover:bg-[#FFFFFF] hover:text-[#0F172A] transition-colors"
              title="Alertas y validaciones"
              aria-label="Alertas y validaciones"
            >
              <Bell className="h-[18px] w-[18px]" strokeWidth={1.75} />
              {alerts.total > 0 && (
                <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-[#EF4444]" />
              )}
            </button>

            {/* Discreet "• En línea" Pill + Unified Account/Quick Menu */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setStatusMenuOpen((v) => !v);
                  setNotifOpen(false);
                }}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 text-[12.5px] font-medium text-[#0F172A] hover:border-[#CBD5E1] transition-colors"
                title="Estado de conexión y cuenta"
              >
                {!isOnline ? (
                  <WifiOff className="h-3.5 w-3.5 text-[#EF4444]" strokeWidth={2} />
                ) : (
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: statusDotColor }}
                  />
                )}
                <span>{statusLabel}</span>
                {(loadingData || syncingOffline) ? (
                  <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#64748B]" strokeWidth={1.8} />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.8} />
                )}
              </button>

              {statusMenuOpen && currentProfile && (
                <div className="absolute right-0 top-11 z-50 w-72 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-3 shadow-xl">
                  <div className="flex items-start gap-3">
                    {currentProfile.avatar_url ? (
                      <img
                        src={currentProfile.avatar_url}
                        alt={currentProfile.full_name}
                        className="h-10 w-10 shrink-0 rounded-full object-cover border border-[#E2E8F0]"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B]">
                        <User className="h-5 w-5" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-bold text-[#0F172A]">
                        {currentProfile.full_name}
                      </p>
                      <p className="truncate text-[12px] text-[#64748B]">{getMemberDisplayTitle(currentProfile, companyRoles)}</p>
                      {userDept && (
                        <p className="mt-0.5 truncate text-[11.5px] text-[#64748B]">{userDept.name}</p>
                      )}
                      <div className="mt-2">
                        <RoleBadge role={currentProfile.role} roleId={currentProfile.role_id} />
                      </div>
                    </div>
                  </div>

                  {/* Compact Account Menu Actions */}
                  <div className="border-t border-[#F1F5F9] pt-2.5 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusMenuOpen(false);
                        setActiveView('perfil');
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                    >
                      <User className="h-4 w-4 text-[#2563EB]" />
                      <span>Mi Perfil</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
                      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                    >
                      {themeMode === 'dark' ? (
                        <Sun className="h-4 w-4 text-amber-400" />
                      ) : (
                        <Moon className="h-4 w-4 text-[#64748B]" />
                      )}
                      <span>Tema {themeMode === 'dark' ? 'Claro' : 'Oscuro'}</span>
                    </button>

                    {canInviteMembers && company && (
                      <button
                        type="button"
                        onClick={() => void handleCopyCompanyId()}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
                        title={`ID de empresa: ${company.id}`}
                      >
                        <span className="flex items-center gap-2">
                          {copiedId ? (
                            <Check className="h-4 w-4 text-[#10B981]" />
                          ) : (
                            <Copy className="h-4 w-4 text-[#64748B]" />
                          )}
                          <span>{copiedId ? 'ID copiado' : 'Copiar ID de empresa'}</span>
                        </span>
                      </button>
                    )}

                    {pendingOfflineCount > 0 && isOnline && (
                      <button
                        type="button"
                        onClick={() => {
                          void syncOfflineQueue();
                          setStatusMenuOpen(false);
                        }}
                        className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-[#0F172A] hover:bg-[#F8FAFC]"
                      >
                        <span className="flex items-center gap-2">
                          <RefreshCw className="h-4 w-4 text-[#F59E0B]" />
                          Sincronizar ({pendingOfflineCount})
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2 border-t border-[#F1F5F9] pt-3">
                    <button
                      type="button"
                      onClick={() => {
                        setStatusMenuOpen(false);
                        onOpenSettings();
                      }}
                      className="flex-1 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] py-1.5 text-[12px] font-semibold text-[#334155] hover:bg-[#F8FAFC]"
                    >
                      Configuración
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusMenuOpen(false);
                        void signOut();
                      }}
                      className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-1.5 text-[12px] font-semibold text-[#DC2626] hover:bg-[#FEE2E2]"
                    >
                      <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                      Salir
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Responsive Notifications Popover (Desktop + Mobile) */}
      {notifOpen && (
        <div className="fixed left-4 top-14 md:left-auto md:right-8 md:top-20 z-50 w-[calc(100vw-2rem)] max-w-80 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] shadow-xl">
          <div className="flex items-center justify-between border-b border-[#F1F5F9] px-4 py-3">
            <span className="text-[13px] font-bold text-[#0F172A]">
              Alertas y validaciones
            </span>
            <span className="rounded-full bg-[#F8FAFC] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
              {alerts.total}
            </span>
          </div>

          <div className="max-h-80 divide-y divide-[#F1F5F9] overflow-y-auto">
            {alerts.slaAlerts.map((sa) => (
              <button
                key={sa.id}
                type="button"
                onClick={() => {
                  if (sa.taskId) {
                    navigateToTask(sa.taskId);
                  } else if (sa.kind === 'missing_checkin') {
                    setOrgSection('attendance');
                    setActiveView('equipo');
                  }
                  setNotifOpen(false);
                }}
                className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-[#F8FAFC]"
              >
                <span
                  className="mt-1.5 h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor: sa.severity === 'danger' ? '#EF4444' : '#F59E0B',
                  }}
                />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-[#0F172A]">
                    {sa.title}
                  </p>
                  <p className="text-[11.5px] text-[#64748B]">{sa.subtitle}</p>
                </div>
              </button>
            ))}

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
                  className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-[#F8FAFC]"
                >
                  <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
                  <div className="min-w-0">
                    <p className="truncate text-[12.5px] font-semibold text-[#0F172A]">
                      {t.title}
                    </p>
                    <p className="text-[11.5px] text-[#64748B]">
                      En validación ·{' '}
                      {directSup ? `Valida: ${directSup.full_name}` : 'Supervisión'}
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
                className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-[#F8FAFC]"
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#EF4444]" />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-[#0F172A]">
                    {t.title}
                  </p>
                  <p className="text-[11.5px] text-[#64748B]">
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
                className="flex w-full items-start gap-2.5 px-4 py-3 text-left hover:bg-[#F8FAFC]"
              >
                <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#F59E0B]" />
                <div className="min-w-0">
                  <p className="truncate text-[12.5px] font-semibold text-[#0F172A]">
                    {o.title}
                  </p>
                  <p className="text-[11.5px] text-[#64748B]">
                    Meta en riesgo · Límite {o.deadline}
                  </p>
                </div>
              </button>
            ))}

            {alerts.total === 0 && (
              <div className="px-4 py-6 text-center text-[12.5px] text-[#64748B]">
                Sin alertas pendientes.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Slide-Over Hamburger Drawer (< 768px) */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/50 backdrop-blur-[1px] md:hidden"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            className="flex h-full w-72 flex-col justify-between bg-[#0F172A] p-5 text-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <div className="flex items-center justify-between pb-5 border-b border-white/10">
                <StreLogo size={24} showWordmark variant="dark" />
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-white/10 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {currentProfile && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('perfil');
                    setMobileMenuOpen(false);
                  }}
                  className="my-4 flex w-full items-center justify-between gap-2 rounded-xl bg-white/[0.06] p-3 text-left hover:bg-white/[0.09] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {currentProfile.avatar_url ? (
                      <img
                        src={currentProfile.avatar_url}
                        alt={currentProfile.full_name}
                        className="h-9 w-9 shrink-0 rounded-full object-cover border border-white/15"
                      />
                    ) : (
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-slate-300">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-bold text-white">
                        {currentProfile.full_name}
                      </p>
                      <p className="truncate text-[11.5px] text-slate-400">
                        {getMemberDisplayTitle(currentProfile, companyRoles)}
                      </p>
                    </div>
                  </div>
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: statusDotColor }}
                  />
                </button>
              )}

              <nav className="space-y-1">
                {[
                  {
                    id: 'inicio',
                    label: 'Inicio',
                    icon: <Home className="h-4 w-4" />,
                    active: activeView === 'inicio' && controlSection === 'dashboard',
                    onClick: () => {
                      setControlSection('dashboard');
                      setActiveView('inicio');
                      setMobileMenuOpen(false);
                    },
                  },
                  {
                    id: 'metas',
                    label: 'Metas',
                    icon: <Target className="h-4 w-4" />,
                    active: activeView === 'metas',
                    onClick: () => {
                      setActiveView('metas' as StreView);
                      setMobileMenuOpen(false);
                    },
                  },
                  {
                    id: 'tareas',
                    label: 'Tareas',
                    icon: <CheckSquare className="h-4 w-4" />,
                    active: activeView === 'tareas',
                    onClick: () => {
                      setActiveView('tareas' as StreView);
                      setMobileMenuOpen(false);
                    },
                  },
                  {
                    id: 'equipo',
                    label: 'Equipo',
                    icon: <Users className="h-4 w-4" />,
                    active: activeView === 'equipo',
                    onClick: () => {
                      setActiveView('equipo' as StreView);
                      setMobileMenuOpen(false);
                    },
                  },
                  {
                    id: 'canales',
                    label: 'Canales',
                    icon: <MessageSquare className="h-4 w-4" />,
                    active: activeView === 'canales',
                    onClick: () => {
                      setActiveView('canales' as StreView);
                      setMobileMenuOpen(false);
                    },
                  },
                  ...(canViewActivity
                    ? [
                        {
                          id: 'actividad',
                          label: 'Actividad',
                          icon: <Activity className="h-4 w-4" />,
                          active: activeView === 'inicio' && controlSection !== 'dashboard',
                          onClick: () => {
                            setControlSection('logs');
                            setActiveView('inicio');
                            setMobileMenuOpen(false);
                          },
                        },
                      ]
                    : []),
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={m.onClick}
                    className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] font-medium ${
                      m.active
                        ? 'bg-[#2563EB] text-white font-semibold'
                        : 'text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    {m.icon}
                    <span>{m.label}</span>
                  </button>
                ))}
              </nav>
            </div>

            <div className="space-y-1 border-t border-white/10 pt-3">
              {canInviteMembers && company && (
                <button
                  type="button"
                  onClick={() => void handleCopyCompanyId()}
                  className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium text-slate-300 hover:bg-white/10"
                >
                  {copiedId ? (
                    <Check className="h-4 w-4 text-[#10B981]" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                  <span>{copiedId ? 'ID copiado' : 'Copiar ID de empresa'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setThemeMode(themeMode === 'dark' ? 'light' : 'dark')}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium text-slate-300 hover:bg-white/10"
              >
                {themeMode === 'dark' ? (
                  <Sun className="h-4 w-4 text-amber-400" />
                ) : (
                  <Moon className="h-4 w-4" />
                )}
                <span>Tema {themeMode === 'dark' ? 'Claro' : 'Oscuro'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenSettings();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium text-slate-300 hover:bg-white/10"
              >
                <Settings className="h-4 w-4" />
                <span>Configuración</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  void signOut();
                }}
                className="flex w-full items-center gap-3 rounded-xl px-3.5 py-2 text-[13px] font-medium text-red-400 hover:bg-red-500/10"
              >
                <LogOut className="h-4 w-4" />
                <span>Cerrar sesión</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
