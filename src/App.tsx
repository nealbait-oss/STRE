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
import { SubmitEvidenceModal } from './components/direction/SubmitEvidenceModal';
import { SettingsModal } from './components/common/SettingsModal';
import { ToastContainer } from './components/common/ToastContainer';
import { useRealtimeNotifications } from './hooks/useRealtimeNotifications';
import { authService } from './services/authService';
import { useStreStore } from './store/useStreStore';

export const App: React.FC = () => {
  const authStatus = useStreStore((s) => s.authStatus);
  const activeView = useStreStore((s) => s.activeView);
  const initializeAuth = useStreStore((s) => s.initializeAuth);
  const handleSessionChange = useStreStore((s) => s.handleSessionChange);

  const [settingsOpen, setSettingsOpen] = useState(false);

  // Notificaciones nativas de escritorio (.exe) y Web ante nuevas validaciones o mensajes de chat
  useRealtimeNotifications();

  useEffect(() => {
    void initializeAuth();
    const unsubscribe = authService.onAuthStateChange((session) => {
      void handleSessionChange(session);
    });
    return unsubscribe;
  }, [initializeAuth, handleSessionChange]);

  if (authStatus === 'loading') {
    return (
      <div className="flex h-screen w-screen flex-col items-center justify-center gap-3 bg-[#0B0D10] text-[#9CA3AF]">
        <Loader2 className="h-5 w-5 animate-spin text-[#FFFFFF]" strokeWidth={1.5} />
        <p className="font-mono text-[11px] uppercase tracking-[0.12em]">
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
    <div className="flex h-screen w-screen max-w-[100vw] flex-col overflow-hidden bg-[#0B0D10] text-[#F5F5F5]">
      <ShellHeader onOpenSettings={() => setSettingsOpen(true)} />

      <div className="flex flex-1 min-w-0 overflow-hidden">
        <ModuleSidebar onOpenSettings={() => setSettingsOpen(true)} />

        <main className="flex-1 min-w-0 overflow-hidden bg-[#0B0D10]">
          {activeView === 'inicio' && <ControlView />}
          {activeView === 'metas' && <PlanningView />}
          {activeView === 'tareas' && <DirectionView />}
          {activeView === 'equipo' && <OrganizationView />}
          {activeView === 'canales' && <ChatView />}
        </main>
      </div>

      <MobileBottomNav />
      <SubmitEvidenceModal />
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <ToastContainer />
    </div>
  );
};

export default App;
