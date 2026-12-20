import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { AuthScreen } from './components/auth/AuthScreen';
import { ShellHeader } from './components/layout/ShellHeader';
import { ModuleSidebar } from './components/layout/ModuleSidebar';
import { MobileBottomNav } from './components/layout/MobileBottomNav';
import { PlanningView } from './components/planning/PlanningView';
import { OrganizationView } from './components/organization/OrganizationView';
import { DirectionView } from './components/direction/DirectionView';
import { ControlView } from './components/control/ControlView';
import { ChatView } from './components/chat/ChatView';
import { ProfileView } from './components/profile/ProfileView';
import { SubmitEvidenceModal } from './components/direction/SubmitEvidenceModal';
import { SettingsModal, SettingsTab } from './components/common/SettingsModal';
import { CommandPaletteModal } from './components/common/CommandPaletteModal';
import { ToastContainer } from './components/common/ToastContainer';
import { useRealtimeNotifications } from './hooks/useRealtimeNotifications';
import { useOfflineSync } from './hooks/useOfflineSync';
import { authService } from './services/authService';
import { useStreStore } from './store/useStreStore';

export const App: React.FC = () => {
  const authStatus = useStreStore((s) => s.authStatus);
  const activeView = useStreStore((s) => s.activeView);
  const initializeAuth = useStreStore((s) => s.initializeAuth);
  const handleSessionChange = useStreStore((s) => s.handleSessionChange);
  const setCommandPaletteOpen = useStreStore((s) => s.setCommandPaletteOpen);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('company');

  const openSettings = (tab?: SettingsTab) => {
    setSettingsTab(tab ?? 'company');
    setSettingsOpen(true);
  };

  // Notificaciones nativas de escritorio (.exe), alertas SLA y sincronización offline IndexedDB
  useRealtimeNotifications();
  useOfflineSync();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const curr = useStreStore.getState().commandPaletteOpen;
        setCommandPaletteOpen(!curr);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen]);

  useEffect(() => {
    void initializeAuth();
    const unsubscribe = authService.onAuthStateChange((session) => {
      void handleSessionChange(session);
    });
    return unsubscribe;
  }, [initializeAuth, handleSessionChange]);

  if (authStatus === 'loading') {
    return (
      <div className="flex h-[100dvh] min-h-[100dvh] w-screen flex-col items-center justify-center gap-3 bg-[#0F172A] text-[#94A3B8]">
        <Loader2 className="h-6 w-6 animate-spin text-[#10B981]" strokeWidth={2} />
        <p className="font-mono text-[11.5px] uppercase tracking-[0.12em] text-white">
          Conectando con STRE...
        </p>
      </div>
    );
  }

  if (authStatus !== 'authenticated') {
    return (
      <>
        <AuthScreen />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="flex h-[100dvh] min-h-[100dvh] w-screen max-w-[100vw] overflow-hidden bg-[#F8FAFC] text-[#0F172A]">
      {/* Full-Height Left Dark Sidebar on Desktop (>= 768px) */}
      <ModuleSidebar onOpenSettings={() => openSettings()} />

      {/* Right Workspace Column: Header + Active View + Mobile Bottom Nav */}
      <div className="flex flex-1 min-w-0 flex-col overflow-hidden bg-[#F8FAFC]">
        <ShellHeader onOpenSettings={() => openSettings()} />

        <main className="flex-1 min-w-0 overflow-hidden bg-[#F8FAFC]">
          {activeView === 'inicio' && <ControlView />}
          {activeView === 'metas' && <PlanningView />}
          {activeView === 'tareas' && <DirectionView />}
          {activeView === 'equipo' && (
            <OrganizationView onOpenRolesSettings={() => openSettings('roles')} />
          )}
          {activeView === 'canales' && <ChatView />}
          {activeView === 'perfil' && <ProfileView />}
        </main>

        <MobileBottomNav onOpenSettings={() => openSettings()} />
      </div>

      <SubmitEvidenceModal />
      <SettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        onClose={() => setSettingsOpen(false)}
      />
      <CommandPaletteModal onOpenSettings={() => openSettings()} />
      <ToastContainer />
    </div>
  );
};

export default App;
