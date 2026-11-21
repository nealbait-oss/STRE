import { useEffect, useRef } from 'react';
import { useStreStore } from '../store/useStreStore';
import { canUserApproveTask, formatTaskCode } from '../services/tasksService';

export function dispatchDesktopNotification(title: string, body: string): void {
  if (typeof window === 'undefined') return;

  // 1. Native Windows Desktop Executable (.exe via Electron IPC)
  if (window.streDesktop?.notify) {
    window.streDesktop.notify(title, body);
    return;
  }

  // 2. Web / Mobile PWA Notification API fallback
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body,
        icon: '/stre-icon-192.png',
      });
    } catch {
      // ignore on mobile browsers requiring SW showNotification
    }
  }
}

export function useRealtimeNotifications(): void {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const tasks = useStreStore((s) => s.tasks);
  const chatChannels = useStreStore((s) => s.chatChannels);
  const chatMembers = useStreStore((s) => s.chatMembers);
  const chatMessages = useStreStore((s) => s.chatMessages);

  const prevValidationIdsRef = useRef<Set<string> | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);

  // Request non-intrusive web notification permission once authenticated
  useEffect(() => {
    if (
      !currentProfile ||
      typeof window === 'undefined' ||
      window.streDesktop?.isElectron ||
      !('Notification' in window)
    ) {
      return;
    }
    if (Notification.permission === 'default') {
      Notification.requestPermission().catch(() => {});
    }
  }, [currentProfile]);

  // Watch for tasks newly entering 'en_validacion' that this user can approve
  useEffect(() => {
    if (!currentProfile) {
      prevValidationIdsRef.current = null;
      return;
    }

    const currentValidationTasks = tasks.filter((t) => t.status === 'en_validacion');
    const currentSet = new Set(currentValidationTasks.map((t) => t.id));

    if (prevValidationIdsRef.current !== null) {
      for (const task of currentValidationTasks) {
        if (
          !prevValidationIdsRef.current.has(task.id) &&
          task.assigned_to !== currentProfile.id &&
          canUserApproveTask(currentProfile, task, profiles)
        ) {
          const assignee = profiles.find((p) => p.id === task.assigned_to);
          dispatchDesktopNotification(
            `STRE · Evidencia en validación (${formatTaskCode(task.id)})`,
            `${assignee?.full_name ?? 'Un operario'} entregó "${task.title}" para tu revisión.`
          );
        }
      }
    }

    prevValidationIdsRef.current = currentSet;
  }, [tasks, currentProfile, profiles]);

  // Watch for incoming chat messages in assigned channels
  useEffect(() => {
    if (!currentProfile || chatMessages.length === 0) return;
    const latest = chatMessages[chatMessages.length - 1];
    if (!latest) return;

    if (
      prevLastMsgIdRef.current !== null &&
      prevLastMsgIdRef.current !== latest.id &&
      latest.sender_id !== currentProfile.id
    ) {
      const isAssigned =
        currentProfile.role === 'gerente' ||
        chatMembers.some(
          (m) => m.channel_id === latest.channel_id && m.user_id === currentProfile.id
        );

      if (isAssigned) {
        const channel = chatChannels.find((c) => c.id === latest.channel_id);
        const sender = profiles.find((p) => p.id === latest.sender_id);
        dispatchDesktopNotification(
          `STRE · #${channel?.name ?? 'Canal'}`,
          `${sender?.full_name ?? 'Colaborador'}: ${
            latest.content || (latest.attachment_url ? '[Imagen adjunta]' : '[Tarea etiquetada]')
          }`
        );
      }
    }

    prevLastMsgIdRef.current = latest.id;
  }, [chatMessages, currentProfile, chatChannels, chatMembers, profiles]);
}
