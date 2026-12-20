import React from 'react';
import {
  Activity,
  CheckSquare,
  Home,
  MessageSquare,
  Settings,
  Target,
  User,
  Users,
} from 'lucide-react';
import { StreLogo } from '../common/StreLogo';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { StreView } from '../../types/stre';

interface ModuleSidebarProps {
  onOpenSettings: () => void;
}

export const ModuleSidebar: React.FC<ModuleSidebarProps> = ({ onOpenSettings }) => {
  const activeView = useStreStore((s) => s.activeView);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const controlSection = useStreStore((s) => s.controlSection);
  const setControlSection = useStreStore((s) => s.setControlSection);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const companyRoles = useStreStore((s) => s.companyRoles);
  const { canViewActivity } = useAuthRole();

  const isActividadActive = canViewActivity && activeView === 'inicio' && controlSection !== 'dashboard';
  const isInicioActive = activeView === 'inicio' && (!canViewActivity || controlSection === 'dashboard');

  const navItems: {
    id: string;
    label: string;
    icon: React.ReactNode;
    active: boolean;
    onClick: () => void;
  }[] = [
    {
      id: 'inicio',
      label: 'Inicio',
      icon: <Home className="h-[18px] w-[18px]" strokeWidth={1.9} />,
      active: isInicioActive,
      onClick: () => {
        setControlSection('dashboard');
        setActiveView('inicio');
      },
    },
    {
      id: 'metas',
      label: 'Metas',
      icon: <Target className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      active: activeView === 'metas',
      onClick: () => setActiveView('metas' as StreView),
    },
    {
      id: 'tareas',
      label: 'Tareas',
      icon: <CheckSquare className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      active: activeView === 'tareas',
      onClick: () => setActiveView('tareas' as StreView),
    },
    {
      id: 'equipo',
      label: 'Equipo',
      icon: <Users className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      active: activeView === 'equipo',
      onClick: () => setActiveView('equipo' as StreView),
    },
    {
      id: 'canales',
      label: 'Canales',
      icon: <MessageSquare className="h-[18px] w-[18px]" strokeWidth={1.8} />,
      active: activeView === 'canales',
      onClick: () => setActiveView('canales' as StreView),
    },
    ...(canViewActivity
      ? [
          {
            id: 'actividad',
            label: 'Actividad',
            icon: <Activity className="h-[18px] w-[18px]" strokeWidth={1.8} />,
            active: isActividadActive,
            onClick: () => {
              setControlSection('logs');
              setActiveView('inicio');
            },
          },
        ]
      : []),
  ];

  return (
    <aside className="hidden md:flex w-[220px] shrink-0 flex-col justify-between bg-[#0F172A] text-[#F8FAFC] select-none">
      {/* Top: Brand Logo + Simple Vertical Navigation */}
      <div>
        <div className="app-drag-region flex h-16 items-center px-5">
          <button
            type="button"
            onClick={() => {
              setControlSection('dashboard');
              setActiveView('inicio');
            }}
            className="app-no-drag flex items-center hover:opacity-95 transition-opacity"
            title="STRE — Strategic Task & Resource Engine"
          >
            <StreLogo size={25} showWordmark variant="dark" />
          </button>
        </div>

        <nav className="mt-1 px-3 space-y-1" aria-label="Navegación principal">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className={`group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] transition-all duration-150 ${
                item.active
                  ? 'bg-[#2563EB] font-semibold text-[#FFFFFF]'
                  : 'font-medium text-[#CBD5E1]/80 hover:bg-white/[0.06] hover:text-[#FFFFFF]'
              }`}
            >
              <span
                className={
                  item.active
                    ? 'text-[#FFFFFF]'
                    : 'text-[#94A3B8] group-hover:text-[#FFFFFF] transition-colors'
                }
              >
                {item.icon}
              </span>
              <span>{item.label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* Bottom: User Profile Link + Configuración */}
      <div className="border-t border-white/[0.06] p-3 space-y-1">
        {currentProfile && (
          <button
            type="button"
            onClick={() => setActiveView('perfil')}
            className={`group flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left transition-colors ${
              activeView === 'perfil'
                ? 'bg-[#2563EB] text-[#FFFFFF]'
                : 'text-[#CBD5E1]/90 hover:bg-white/[0.06] hover:text-[#FFFFFF]'
            }`}
            title="Ir a Mi Perfil"
          >
            {currentProfile.avatar_url ? (
              <img
                src={currentProfile.avatar_url}
                alt={currentProfile.full_name}
                className="h-8 w-8 shrink-0 rounded-full object-cover border border-white/15"
              />
            ) : (
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  activeView === 'perfil'
                    ? 'bg-white/20 text-white'
                    : 'bg-white/10 text-[#CBD5E1]'
                }`}
              >
                <User className="h-4 w-4" strokeWidth={1.8} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold leading-tight text-white">
                {currentProfile.full_name}
              </p>
              <p
                className={`truncate text-[11px] ${
                  activeView === 'perfil' ? 'text-blue-100' : 'text-[#94A3B8]'
                }`}
              >
                {getMemberDisplayTitle(currentProfile, companyRoles)}
              </p>
            </div>
          </button>
        )}

        <button
          type="button"
          onClick={onOpenSettings}
          className="group flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-[13.5px] font-medium text-[#CBD5E1]/80 hover:bg-white/[0.06] hover:text-[#FFFFFF] transition-colors"
        >
          <Settings
            className="h-[18px] w-[18px] text-[#94A3B8] group-hover:text-[#FFFFFF] transition-colors"
            strokeWidth={1.8}
          />
          <span>Configuración</span>
        </button>
      </div>
    </aside>
  );
};
