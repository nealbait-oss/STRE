import { useEffect, useMemo, useRef } from 'react';
import { useStreStore } from '../store/useStreStore';
import { canUserApproveTask, formatTaskCode } from '../services/tasksService';
import { computeSlaAlerts } from '../services/slaService';
import { resolveUserPermissions } from '../services/rolesService';

export function dispatchDesktopNotification(title: string, body: string): void {
  if (typeof window === 'undefined') return;
  if (window.localStorage.getItem('stre_notifications_enabled') === 'false') return;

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
        icon: '/stre-icon-192.png?v=2',
      });
    } catch {
      // ignore on mobile browsers requiring SW showNotification
    }
  }
}

export function useRealtimeNotifications(): void {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const companyRoles = useStreStore((s) => s.companyRoles);
  const profiles = useStreStore((s) => s.profiles);
  const tasks = useStreStore((s) => s.tasks);
  const attendanceLogs = useStreStore((s) => s.attendanceLogs);
  const chatChannels = useStreStore((s) => s.chatChannels);
  const chatMembers = useStreStore((s) => s.chatMembers);
  const chatMessages = useStreStore((s) => s.chatMessages);

  const permissions = useMemo(
    () => resolveUserPermissions(currentProfile, companyRoles, company),
    [currentProfile, companyRoles, company]
  );

  const prevValidationIdsRef = useRef<Set<string> | null>(null);
  const prevLastMsgIdRef = useRef<string | null>(null);
  const sentSlaKeysRef = useRef<Set<string>>(new Set());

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
          canUserApproveTask(currentProfile, task, profiles, permissions, companyRoles, company)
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
  }, [tasks, currentProfile, profiles, permissions, companyRoles, company]);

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
        permissions.view_all_kpis ||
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
  }, [chatMessages, currentProfile, chatChannels, chatMembers, profiles, permissions.view_all_kpis]);

  // Periodic SLA Check (every 5 minutes + initial check after 8s):
  // Upcoming deadlines, stalled validations, and late/missing shift check-ins
  useEffect(() => {
    if (!currentProfile) {
      sentSlaKeysRef.current.clear();
      return;
    }

    const evaluateSla = () => {
      const alerts = computeSlaAlerts({
        currentProfile,
        profiles,
        tasks,
        attendanceLogs,
        permissions,
        companyRoles,
        company,
      });

      for (const alert of alerts) {
        if (sentSlaKeysRef.current.has(alert.id)) continue;
        sentSlaKeysRef.current.add(alert.id);
        if (alert.kind === 'stalled_validation' || alert.kind === 'missing_checkin' || alert.kind === 'due_soon') {
          dispatchDesktopNotification(`STRE · ${alert.title}`, alert.subtitle);
        }
      }
    };

    const initialTimer = window.setTimeout(evaluateSla, 8000);
    const interval = window.setInterval(evaluateSla, 5 * 60 * 1000);

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(interval);
    };
  }, [currentProfile, profiles, tasks, attendanceLogs, permissions, companyRoles, company]);
}
