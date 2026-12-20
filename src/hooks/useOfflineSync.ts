import { useEffect } from 'react';
import { useStreStore } from '../store/useStreStore';

export function useOfflineSync(): void {
  const authStatus = useStreStore((s) => s.authStatus);
  const currentProfileId = useStreStore((s) => s.currentProfile?.id);
  const setOnlineStatus = useStreStore((s) => s.setOnlineStatus);
  const refreshOfflineCount = useStreStore((s) => s.refreshOfflineCount);
  const syncOfflineQueue = useStreStore((s) => s.syncOfflineQueue);

  useEffect(() => {
    void refreshOfflineCount();

    const handleOnline = () => {
      setOnlineStatus(true);
      void syncOfflineQueue();
    };
    const handleOffline = () => {
      setOnlineStatus(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [setOnlineStatus, refreshOfflineCount, syncOfflineQueue]);

  useEffect(() => {
    if (authStatus === 'authenticated' && currentProfileId && navigator.onLine) {
      const timer = window.setTimeout(() => {
        void syncOfflineQueue();
      }, 1500);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [authStatus, currentProfileId, syncOfflineQueue]);
}
