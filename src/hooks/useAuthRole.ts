import { useMemo } from 'react';
import { useStreStore } from '../store/useStreStore';
import { getDirectSupervisor } from '../services/teamService';
import {
  getAssignableRolesForActor,
  getRoleDisplayName,
  getRoleRankOrder,
  isCompanyOwner as checkIsCompanyOwner,
  resolveUserPermissions,
  resolveUserRole,
  sortCompanyRolesByRank,
} from '../services/rolesService';
import { CompanyRole, RolePermissions, UserRole } from '../types/stre';

export function useAuthRole() {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const companyRoles = useStreStore((s) => s.companyRoles);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);

  const role: UserRole | null = currentProfile?.role ?? null;

  const sortedCompanyRoles: CompanyRole[] = useMemo(
    () => sortCompanyRolesByRank(companyRoles),
    [companyRoles]
  );

  const currentRole: CompanyRole | null = useMemo(
    () => resolveUserRole(currentProfile, sortedCompanyRoles),
    [currentProfile, sortedCompanyRoles]
  );

  const permissions: RolePermissions = useMemo(
    () => resolveUserPermissions(currentProfile, sortedCompanyRoles, company),
    [currentProfile, sortedCompanyRoles, company]
  );

  const roleName = useMemo(
    () =>
      currentProfile ? getRoleDisplayName(currentProfile, sortedCompanyRoles) : '',
    [currentProfile, sortedCompanyRoles]
  );

  const rankOrder = useMemo(
    () => getRoleRankOrder(currentProfile, sortedCompanyRoles, company),
    [currentProfile, sortedCompanyRoles, company]
  );

  const isCompanyOwner = useMemo(
    () => checkIsCompanyOwner(currentProfile, company),
    [currentProfile, company]
  );

  const assignableRoles: CompanyRole[] = useMemo(
    () => getAssignableRolesForActor(currentProfile, sortedCompanyRoles, company),
    [currentProfile, sortedCompanyRoles, company]
  );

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
    company,
    currentProfile,
    companyRoles: sortedCompanyRoles,
    sortedCompanyRoles,
    assignableRoles,
    role,
    currentRole,
    roleName,
    hierarchyLevel: rankOrder,
    rankOrder,
    permissions,
    isCompanyOwner,
    isGerente,
    isJefe,
    isOperario,
    userDepartment,
    directSupervisor,
    canManageCompany: permissions.manage_company,
    canManageRoles: permissions.manage_roles,
    canDelegateGerencia: permissions.delegate_gerencia || isCompanyOwner,
    canManageTeam: permissions.manage_team,
    canAssignRoles: permissions.assign_roles || permissions.manage_roles || isCompanyOwner,
    canManageObjectives: permissions.manage_objectives,
    canAssignTasks: permissions.assign_tasks,
    canApproveTasks: permissions.approve_tasks,
    canManageChannels: permissions.manage_channels,
    canViewAllKpis: permissions.view_all_kpis,
    canViewActivity: permissions.view_activity,
    canCreateGoals: permissions.manage_objectives,
    canCreateTasks: permissions.assign_tasks,
    canRunAI: permissions.manage_objectives,
  };
}
