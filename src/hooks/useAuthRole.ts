import { useMemo } from 'react';
import { useStreStore } from '../store/useStreStore';
import { canManageChannels } from '../services/chatService';
import { canUserCreateObjective } from '../services/objectivesService';
import { getDirectSupervisor } from '../services/teamService';
import { UserRole } from '../types/stre';

export function useAuthRole() {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);

  const role: UserRole | null = currentProfile?.role ?? null;
  const isGerente = role === 'gerente';
  const isJefe = role === 'jefe';
  const isOperario = role === 'operario';

  const userDepartment = useMemo(
    () =>
      currentProfile?.department_id
        ? departments.find((d) => d.id === currentProfile.department_id) ?? null
        : null,
    [currentProfile?.department_id, departments]
  );

  const directSupervisor = useMemo(
    () => getDirectSupervisor(profiles, currentProfile?.id),
    [profiles, currentProfile?.id]
  );

  return {
    currentProfile,
    role,
    isGerente,
    isJefe,
    isOperario,
    userDepartment,
    directSupervisor,
    canCreateGoals: canUserCreateObjective(currentProfile),
    canCreateTasks: isGerente || isJefe,
    canManageChannels: canManageChannels(currentProfile),
    canRunAI: isGerente || isJefe,
  };
}
