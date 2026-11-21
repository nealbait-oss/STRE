import React, { useMemo } from 'react';
import { Activity, CheckSquare, LucideIcon, MessageSquare, Target } from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { StreView } from '../../types/stre';

const MOBILE_TABS: {
  id: StreView;
  label: string;
  icon: LucideIcon;
}[] = [
  { id: 'inicio', label: 'Inicio', icon: Activity },
  { id: 'metas', label: 'Metas', icon: Target },
  { id: 'tareas', label: 'Tareas', icon: CheckSquare },
  { id: 'canales', label: 'Canales', icon: MessageSquare },
];

export const MobileBottomNav: React.FC = () => {
  const activeView = useStreStore((s) => s.activeView);
  const setActiveView = useStreStore((s) => s.setActiveView);
  const tasks = useStreStore((s) => s.tasks);
  const objectives = useStreStore((s) => s.objectives);
  const unreadByChannel = useStreStore((s) => s.unreadByChannel);

  const badges = useMemo(() => {
    const pendingVal = tasks.filter((t) => t.status === 'en_validacion').length;
    const atRiskGoals = objectives.filter((o) => o.status === 'at_risk').length;
    const unreadChat = Object.values(unreadByChannel).reduce((a, b) => a + b, 0);
    return {
      inicio: 0,
      metas: atRiskGoals,
      tareas: pendingVal,
      equipo: 0,
      canales: unreadChat,
    } satisfies Record<StreView, number>;
  }, [tasks, objectives, unreadByChannel]);

  return (
    <nav
      aria-label="Navegación móvil inferior"
      className="md:hidden shrink-0 select-none border-t border-white/[0.07] bg-[#0F1217]"
      style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
    >
      <div className="grid h-12 grid-cols-4">
        {MOBILE_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeView === tab.id;
          const badgeCount = badges[tab.id];

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveView(tab.id)}
              title={tab.label}
              aria-label={tab.label}
              className={`relative flex items-center justify-center transition-colors ${
                isActive ? 'text-[#FFFFFF]' : 'text-[#6B7280] active:bg-white/[0.04]'
              }`}
            >
              {isActive && (
                <span className="absolute left-6 right-6 top-0 h-[1.5px] bg-[#FFFFFF]" />
              )}

              <div className="relative flex items-center justify-center">
                <Icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 1.9 : 1.5} />
                {badgeCount > 0 && (
                  <span className="absolute -right-2.5 -top-1.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-[#FFFFFF] px-1 font-mono text-[8.5px] font-semibold text-[#0B0D10]">
                    {badgeCount > 9 ? '9+' : badgeCount}
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
