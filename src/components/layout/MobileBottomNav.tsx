import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  CheckSquare,
  Home,
  LucideIcon,
  MessageSquare,
  MoreHorizontal,
  Settings,
  Target,
  User,
  Users,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { StreView } from '../../types/stre';

interface MobileBottomNavProps {
  onOpenSettings: () => void;
}

interface NavTabItem {
  id: 'inicio' | 'tareas' | 'canales' | 'equipo' | 'perfil';
  label: string;
  icon: LucideIcon;
  badge: number;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ onOpenSettings }) => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const activeView = useStreStore((s) => s.activeView);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);
  const tasks = useStreStore((s) => s.tasks);
  const unreadByChannel = useStreStore((s) => s.unreadByChannel);

  const {
    canViewAllKpis,
    canAssignTasks,
    canApproveTasks,
    canManageRoles,
    canManageTeam,
    canManageObjectives,
    canViewActivity,
  } = useAuthRole();

  const isOperario =
    !canViewAllKpis &&
    !canAssignTasks &&
    !canApproveTasks &&
    !canManageRoles &&
    !canManageTeam &&
    !canManageObjectives;

  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

  const { tasksBadge, chatBadge } = useMemo(() => {
    const myPending = currentProfile
      ? tasks.filter((t) => t.assigned_to === currentProfile.id && t.status !== 'completado').length
      : 0;
    const pendingValidation = tasks.filter((t) => t.status === 'en_validacion').length;
    const unreadChat = Object.values(unreadByChannel).reduce((a, b) => a + b, 0);

    return {
      tasksBadge: isOperario ? myPending : pendingValidation > 0 ? pendingValidation : myPending,
      chatBadge: unreadChat,
    };
  }, [tasks, currentProfile, unreadByChannel, isOperario]);

  const primaryTabs: NavTabItem[] = useMemo(() => {
    if (isOperario) {
      return [
        { id: 'inicio', label: 'Inicio', icon: Home, badge: 0 },
        { id: 'tareas', label: 'Tareas', icon: CheckSquare, badge: tasksBadge },
        { id: 'canales', label: 'Canales', icon: MessageSquare, badge: chatBadge },
        { id: 'perfil', label: 'Perfil', icon: User, badge: 0 },
      ];
    }
    return [
      { id: 'inicio', label: 'Inicio', icon: Home, badge: 0 },
      { id: 'tareas', label: 'Tareas', icon: CheckSquare, badge: tasksBadge },
      { id: 'canales', label: 'Canales', icon: MessageSquare, badge: chatBadge },
      { id: 'equipo', label: 'Equipo', icon: Users, badge: 0 },
    ];
  }, [isOperario, tasksBadge, chatBadge]);

  const isMoreSectionActive =
    moreOpen ||
    activeView === 'metas' ||
    activeView === 'perfil' ||
    (activeView === 'inicio' && controlSection !== 'dashboard');

  const navigatePrimary = (tabId: NavTabItem['id']) => {
    setMoreOpen(false);
    if (tabId === 'inicio') setControlSection('dashboard');
    setActiveView(tabId as StreView);
  };

  return (
    <>
      <nav
        aria-label="Navegación móvil inferior"
        className="md:hidden shrink-0 select-none border-t border-[#E2E8F0] bg-[#FFFFFF]"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className={`grid h-16 ${isOperario ? 'grid-cols-4' : 'grid-cols-5'}`}>
          {primaryTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              tab.id === 'inicio'
                ? activeView === 'inicio' && controlSection === 'dashboard' && !moreOpen
                : activeView === tab.id && !moreOpen;
            const badgeText = tab.badge > 99 ? '99+' : tab.badge > 0 ? String(tab.badge) : '';

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigatePrimary(tab.id)}
                title={tab.label}
                aria-label={tab.label}
                className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors ${
                  isActive ? 'text-[#2563EB]' : 'text-[#64748B] active:bg-slate-50'
                }`}
              >
                <div className="relative flex items-center justify-center">
                  <Icon className="h-5 w-5" strokeWidth={isActive ? 2.1 : 1.75} />
                  {badgeText && (
                    <span className="absolute -right-2.5 -top-1.5 inline-flex min-w-[16px] h-4 items-center justify-center rounded-full bg-[#2563EB] px-1 font-mono text-[9.5px] font-bold leading-none text-white">
                      {badgeText}
                    </span>
                  )}
                </div>
                <span className={`text-[11px] ${isActive ? 'font-semibold' : 'font-medium'}`}>
                  {tab.label}
                </span>
              </button>
            );
          })}

          {!isOperario && (
            <button
              type="button"
              onClick={() => setMoreOpen((v) => !v)}
              title="Más módulos"
              aria-label="Más módulos"
              aria-expanded={moreOpen}
              className={`relative flex min-h-[48px] flex-col items-center justify-center gap-0.5 transition-colors ${
                isMoreSectionActive ? 'text-[#2563EB]' : 'text-[#64748B] active:bg-slate-50'
              }`}
            >
              <MoreHorizontal
                className="h-5 w-5"
                strokeWidth={isMoreSectionActive ? 2.2 : 1.75}
              />
              <span
                className={`text-[11px] ${
                  isMoreSectionActive ? 'font-semibold' : 'font-medium'
                }`}
              >
                Más
              </span>
            </button>
          )}
        </div>
      </nav>

      {/* Bottom Sheet "Más" para Jefe / Gerente (< 768px) */}
      {!isOperario && moreOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end bg-slate-900/45 backdrop-blur-[1px] md:hidden"
          onClick={() => setMoreOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Más opciones"
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t border-[#E2E8F0] bg-[#FFFFFF] px-4 pt-2 shadow-2xl"
            style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom, 0px))' }}
          >
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-[#CBD5E1]" />

            <div className="mb-2 flex items-center justify-between px-1">
              <span className="text-[13px] font-bold text-[#0F172A]">Más módulos</span>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#64748B] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                aria-label="Cerrar menú"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={() => {
                  setActiveView('metas');
                  setMoreOpen(false);
                }}
                className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 text-left text-[14px] font-medium transition-colors ${
                  activeView === 'metas'
                    ? 'bg-blue-50 text-[#2563EB] font-semibold'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <Target className="h-4.5 w-4.5 shrink-0" />
                <span>Metas</span>
              </button>

              {canViewActivity && (
                <button
                  type="button"
                  onClick={() => {
                    setControlSection('logs');
                    setActiveView('inicio');
                    setMoreOpen(false);
                  }}
                  className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 text-left text-[14px] font-medium transition-colors ${
                    activeView === 'inicio' && controlSection !== 'dashboard'
                      ? 'bg-blue-50 text-[#2563EB] font-semibold'
                      : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                  }`}
                >
                  <Activity className="h-4.5 w-4.5 shrink-0" />
                  <span>Actividad</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setActiveView('perfil');
                  setMoreOpen(false);
                }}
                className={`flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 text-left text-[14px] font-medium transition-colors ${
                  activeView === 'perfil'
                    ? 'bg-blue-50 text-[#2563EB] font-semibold'
                    : 'text-[#0F172A] hover:bg-[#F8FAFC]'
                }`}
              >
                <User className="h-4.5 w-4.5 shrink-0" />
                <span>Mi Perfil</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  onOpenSettings();
                }}
                className="flex min-h-[48px] w-full items-center gap-3 rounded-xl px-3.5 text-left text-[14px] font-medium text-[#0F172A] hover:bg-[#F8FAFC] transition-colors"
              >
                <Settings className="h-4.5 w-4.5 shrink-0" />
                <span>Configuración</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
