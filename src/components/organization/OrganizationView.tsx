import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRightLeft,
  Calendar,
  Check,
  ChevronDown,
  Clock,
  Copy,
  Crown,
  Download,
  Edit2,
  GitBranch,
  Lock,
  LogIn,
  LogOut,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import {
  canManageTargetMember,
  deriveBaseUserRole,
  getMemberDisplayTitle,
  getRoleDisplayName,
  getRoleHierarchyLevel,
  isCompanyOwner as checkIsCompanyOwner,
  isGenericRoleJobTitle,
  resolveUserRole,
} from '../../services/rolesService';
import {
  formatWorkedDuration,
  getOpenShiftToday,
  getTodayIsoLocal,
  getTodayLogs,
  isAutoClosedLog,
  isShiftPastScheduledEnd,
} from '../../services/attendanceService';
import { canAssignTaskToMember, canUserManageTask } from '../../services/tasksService';
import { exportAttendanceCsv } from '../../services/exportService';
import { computeSlaAlerts } from '../../services/slaService';
import {
  buildHierarchyTree,
  computeJefePerformance,
  computeOperarioPerformance,
  formatValidationSpeed,
  OperarioPerformance,
} from '../../services/performanceService';
import {
  canViewSensitiveDossier,
  DEFAULT_WORK_DAYS,
  getShiftStatus,
  ShiftFilterState,
  WORK_DAY_OPTIONS,
} from '../../services/teamService';
import {
  AttendanceLog,
  CompanyRole,
  Department,
  OrgSection,
  UserProfile,
  UserRole,
} from '../../types/stre';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { KpiTile } from '../ui/KpiTile';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { RoleBadge } from '../ui/StatusIndicator';
import { FieldGroup } from '../ui/FormControls';
import { Modal } from '../common/Modal';

function getShiftPeriodLabel(shiftStart: string | null | undefined): string {
  if (!shiftStart) return 'Mañana';
  const hour = Number(shiftStart.split(':')[0]);
  if (Number.isNaN(hour)) return 'Mañana';
  if (hour < 12) return 'Mañana';
  if (hour < 19) return 'Tarde';
  return 'Noche';
}

function formatWorkDaysSummary(days: string[]): string {
  if (!days || days.length === 0) return 'Sin días';
  const ordered = WORK_DAY_OPTIONS.filter((d) => days.includes(d.code));
  if (ordered.length === 0) return days.join(', ');
  if (ordered.length === 5 && ordered[0].code === 'Lun' && ordered[4].code === 'Vie') {
    return 'Lun - Vie';
  }
  if (ordered.length === 6 && ordered[0].code === 'Lun' && ordered[5].code === 'Sáb') {
    return 'Lun - Sáb';
  }
  if (ordered.length === 7) return 'Todos los días';
  return ordered.map((d) => d.code).join(', ');
}

function formatShiftTimeHHMM(checkInIso: string): string {
  return new Date(checkInIso).toLocaleTimeString('es-PE', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

const ShiftPresenceBadge: React.FC<{
  member: UserProfile;
  isOnline: boolean;
  openShiftStart?: string | null;
  compact?: boolean;
}> = ({ member, isOnline, openShiftStart, compact = false }) => {
  const info = getShiftStatus(member, isOnline);
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap ${
          info.isOnline
            ? 'bg-emerald-50 text-[#15803D]'
            : 'bg-[#F1F5F9] text-[#475569]'
        }`}
      >
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: info.dotColor }}
        />
        <span>{info.presenceLabel}</span>
      </span>
      {!compact && (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-0.5 font-mono text-[11px] text-[#475569] whitespace-nowrap">
          <Clock className="h-3 w-3 text-[#64748B]" strokeWidth={1.6} />
          {openShiftStart ? `En turno · desde ${openShiftStart}` : info.shiftBadgeLabel}
        </span>
      )}
    </div>
  );
};

const OperarioTreeCard: React.FC<{
  stat: OperarioPerformance;
  companyRoles: CompanyRole[];
  isOnline: boolean;
  onSelect: () => void;
}> = ({ stat, companyRoles, isOnline, onSelect }) => {
  const tone =
    stat.complianceRate >= 75 ? '#10B981' : stat.complianceRate >= 45 ? '#2563EB' : '#F59E0B';
  const shiftInfo = getShiftStatus(stat.profile, isOnline);

  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onSelect();
      }}
      className={`cursor-pointer rounded-xl border p-4 transition-colors space-y-2.5 ${
        stat.profile.is_active === false
          ? 'border-[#FECACA] bg-[#FEF2F2] opacity-75'
          : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10.5px] text-[#64748B]">
              {stat.profile.employee_code}
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: shiftInfo.dotColor }}
              title={shiftInfo.presenceLabel}
            />
          </div>
          <p className="truncate text-[13.5px] font-semibold text-[#0F172A]">
            {stat.profile.full_name}
          </p>
          <p className="truncate text-[12px] text-[#64748B]">
            {getMemberDisplayTitle(stat.profile, companyRoles)}
          </p>
        </div>
        <span className="font-mono text-[13.5px] font-bold text-[#0F172A] tabular-nums">
          {stat.complianceRate}%
        </span>
      </div>

      <div className="ent-progress-track">
        <div
          className="ent-progress-bar"
          style={{ width: `${stat.complianceRate}%`, backgroundColor: tone }}
        />
      </div>

      <div className="flex items-center justify-between text-[11px] text-[#64748B]">
        <span>{getShiftPeriodLabel(stat.profile.shift_start)} ({shiftInfo.shiftBadgeLabel})</span>
        <span>{stat.completed}/{stat.totalAssigned} tareas</span>
      </div>
    </div>
  );
};

interface OrganizationViewProps {
  onOpenRolesSettings?: () => void;
}

export const OrganizationView: React.FC<OrganizationViewProps> = ({ onOpenRolesSettings }) => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const onlineUserIds = useStreStore((s) => s.onlineUserIds);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const attendanceLogs = useStreStore((s) => s.attendanceLogs);
  const orgSection = useStreStore((s) => s.orgSection);
  const setOrgSection = useStreStore((s) => s.setOrgSection);

  const checkInShift = useStreStore((s) => s.checkInShift);
  const checkOutShift = useStreStore((s) => s.checkOutShift);
  const closeMemberShift = useStreStore((s) => s.closeMemberShift);
  const reassignPendingTasks = useStreStore((s) => s.reassignPendingTasks);
  const createDepartment = useStreStore((s) => s.createDepartment);
  const updateDepartment = useStreStore((s) => s.updateDepartment);
  const deleteDepartment = useStreStore((s) => s.deleteDepartment);
  const updateMemberProfile = useStreStore((s) => s.updateMemberProfile);
  const toggleMemberStatus = useStreStore((s) => s.toggleMemberStatus);
  const deleteProfile = useStreStore((s) => s.deleteProfile);

  const {
    sortedCompanyRoles: companyRoles,
    assignableRoles,
    permissions,
    isCompanyOwner,
    canManageRoles,
    canAssignRoles,
    canManageTeam,
    canManageCompany,
    canViewAllKpis,
  } = useAuthRole();

  const canEditOrgTeam = canManageTeam || canManageRoles || canAssignRoles || isCompanyOwner;
  const canEditDepartments = canManageCompany || canManageTeam;
  const showGlobalTeam = canViewAllKpis || canManageRoles;
  const isLimitedOperario =
    !canViewAllKpis &&
    !canManageRoles &&
    !canAssignRoles &&
    !canManageTeam &&
    !permissions.assign_tasks &&
    !permissions.approve_tasks;
  const showSupervisorView = !showGlobalTeam && !isLimitedOperario;
  const canSeeAttendanceOverview = canViewAllKpis || canManageTeam;

  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftFilterState>('all');

  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [scheduleEditorOpen, setScheduleEditorOpen] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Drawer editable drafts for Member Profile, Role, Schedule & Dossier
  const [jobTitleDraft, setJobTitleDraft] = useState('');
  const [roleIdDraft, setRoleIdDraft] = useState('');
  const [roleBaseDraft, setRoleBaseDraft] = useState<UserRole>('operario');
  const [deptIdDraft, setDeptIdDraft] = useState('');
  const [reportsToDraft, setReportsToDraft] = useState('');
  const [responsibilitiesDraft, setResponsibilitiesDraft] = useState<string[]>([]);
  const [workDaysDraft, setWorkDaysDraft] = useState<string[]>(DEFAULT_WORK_DAYS);
  const [shiftStartDraft, setShiftStartDraft] = useState('08:00');
  const [shiftEndDraft, setShiftEndDraft] = useState('17:00');

  const [empCodeDraft, setEmpCodeDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState('');
  const [docIdDraft, setDocIdDraft] = useState('');
  const [hireDateDraft, setHireDateDraft] = useState('');
  const [emergencyDraft, setEmergencyDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [newSkillDraft, setNewSkillDraft] = useState('');
  const [newResp, setNewResp] = useState('');
  const [savingMember, setSavingMember] = useState(false);
  const [memberSaveError, setMemberSaveError] = useState('');

  // Department Modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [savingDept, setSavingDept] = useState(false);
  const [closingShiftId, setClosingShiftId] = useState<string | null>(null);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignTargetId, setReassignTargetId] = useState('');
  const [reassigning, setReassigning] = useState(false);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const openShiftByUserId = useMemo(() => {
    const map = new Map<string, AttendanceLog>();
    for (const p of profiles) {
      const open = getOpenShiftToday(attendanceLogs, p.id);
      if (open) map.set(p.id, open);
    }
    return map;
  }, [attendanceLogs, profiles]);
  const selectedProfile = selectedProfileId ? profileMap.get(selectedProfileId) ?? null : null;

  const selectedProfileSyncKey = selectedProfile
    ? [
        selectedProfile.id,
        selectedProfile.job_title,
        selectedProfile.role,
        selectedProfile.role_id ?? '',
        selectedProfile.department_id ?? '',
        selectedProfile.reports_to ?? '',
        selectedProfile.shift_start,
        selectedProfile.shift_end,
        selectedProfile.employee_code,
        selectedProfile.phone,
        selectedProfile.document_id,
        selectedProfile.hire_date ?? '',
        selectedProfile.emergency_contact,
        selectedProfile.manager_notes,
        (selectedProfile.work_days ?? []).join(','),
        (selectedProfile.responsibilities ?? []).join('|'),
        companyRoles.map((r) => `${r.id}:${r.name}:${r.base_type}`).join(','),
      ].join('::')
    : '';

  useEffect(() => {
    if (!selectedProfile) return;
    const matchedRole = resolveUserRole(selectedProfile, companyRoles);
    setJobTitleDraft(getMemberDisplayTitle(selectedProfile, companyRoles));
    setRoleIdDraft(selectedProfile.role_id ?? matchedRole?.id ?? '');
    setRoleBaseDraft(matchedRole ? deriveBaseUserRole(matchedRole) : selectedProfile.role);
    setDeptIdDraft(selectedProfile.department_id ?? '');
    setReportsToDraft(selectedProfile.reports_to ?? '');
    setResponsibilitiesDraft(selectedProfile.responsibilities ?? []);
    setWorkDaysDraft(selectedProfile.work_days ?? DEFAULT_WORK_DAYS);
    setShiftStartDraft(selectedProfile.shift_start || '08:00');
    setShiftEndDraft(selectedProfile.shift_end || '17:00');
    setEmpCodeDraft(selectedProfile.employee_code || '');
    setPhoneDraft(selectedProfile.phone || '');
    setDocIdDraft(selectedProfile.document_id || '');
    setHireDateDraft(selectedProfile.hire_date || '');
    setEmergencyDraft(selectedProfile.emergency_contact || '');
    setNotesDraft(selectedProfile.manager_notes || '');
    setNewSkillDraft('');
    setNewResp('');
    setMemberSaveError('');
    setScheduleEditorOpen(false);
    setReassignOpen(false);
    setReassignTargetId('');
    setReassigning(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedProfileSyncKey]);

  const matchesQuickFilters = (p: UserProfile): boolean => {
    if (deptFilter !== 'all' && p.department_id !== deptFilter) return false;
    if (shiftFilter !== 'all') {
      const st = getShiftStatus(p, onlineSet.has(p.id));
      if (st.filterState !== shiftFilter) return false;
    }
    const q = search.trim().toLowerCase();
    if (q) {
      const dept = p.department_id ? deptMap.get(p.department_id)?.name ?? '' : '';
      const skillsText = (p.skills ?? []).join(' ');
      const displayTitle = getMemberDisplayTitle(p, companyRoles);
      const roleLabel = getRoleDisplayName(p, companyRoles);
      const hay = `${p.full_name} ${displayTitle} ${roleLabel} ${p.employee_code} ${p.role} ${dept} ${skillsText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const filteredProfiles = useMemo(() => {
    const base =
      isLimitedOperario && currentProfile
        ? profiles.filter(
            (p) => p.id === currentProfile.id || p.id === currentProfile.reports_to
          )
        : !showGlobalTeam && currentProfile
          ? profiles.filter(
              (p) =>
                p.id === currentProfile.id ||
                p.department_id === currentProfile.department_id ||
                p.reports_to === currentProfile.id ||
                p.role === 'gerente'
            )
          : profiles;

    return base.filter(matchesQuickFilters);
  }, [profiles, isLimitedOperario, showGlobalTeam, currentProfile, deptFilter, shiftFilter, search, onlineSet, deptMap]);

  const scopedAttendanceLogs = useMemo(() => {
    if (!currentProfile) return [];
    if (isLimitedOperario) {
      return attendanceLogs.filter((l) => l.user_id === currentProfile.id);
    }
    if (!showGlobalTeam) {
      return attendanceLogs.filter((l) => {
        if (l.user_id === currentProfile.id) return true;
        const member = profileMap.get(l.user_id);
        if (!member) return false;
        return (
          member.department_id === currentProfile.department_id ||
          member.reports_to === currentProfile.id
        );
      });
    }
    return attendanceLogs;
  }, [attendanceLogs, currentProfile, isLimitedOperario, showGlobalTeam, profileMap]);

  const todayAttendanceLogs = useMemo(
    () => getTodayLogs(scopedAttendanceLogs),
    [scopedAttendanceLogs]
  );

  const myOpenShift = useMemo(
    () => (currentProfile ? getOpenShiftToday(attendanceLogs, currentProfile.id) : null),
    [attendanceLogs, currentProfile]
  );

  const missingCheckinAlerts = useMemo(() => {
    if (!currentProfile || !canSeeAttendanceOverview) return [];
    return computeSlaAlerts({
      currentProfile,
      profiles,
      tasks,
      attendanceLogs,
      permissions,
      companyRoles,
      company,
    }).filter((a) => a.kind === 'missing_checkin');
  }, [currentProfile, canSeeAttendanceOverview, profiles, tasks, attendanceLogs, permissions, companyRoles, company]);

  const personalPerf = useMemo(
    () =>
      currentProfile
        ? computeOperarioPerformance(currentProfile, tasks, departments, profiles)
        : null,
    [currentProfile, tasks, departments, profiles]
  );

  const jefePerf = useMemo(
    () =>
      currentProfile && showSupervisorView
        ? computeJefePerformance(currentProfile, profiles, tasks, departments)
        : null,
    [currentProfile, showSupervisorView, profiles, tasks, departments]
  );

  const hierarchyTree = useMemo(
    () => (showGlobalTeam ? buildHierarchyTree(profiles, tasks, departments) : null),
    [showGlobalTeam, profiles, tasks, departments]
  );

  const canEditMember = Boolean(
    selectedProfile &&
      canManageTargetMember(currentProfile, selectedProfile, companyRoles, company, 'team')
  );
  const canChangeMemberRole = Boolean(
    selectedProfile &&
      canManageTargetMember(currentProfile, selectedProfile, companyRoles, company, 'assign_role') &&
      (companyRoles.length === 0 || assignableRoles.length > 0) &&
      (isCompanyOwner || selectedProfile.id !== currentProfile?.id)
  );
  const canSuspendOrDeleteMember = Boolean(
    selectedProfile &&
      selectedProfile.id !== currentProfile?.id &&
      canManageTargetMember(currentProfile, selectedProfile, companyRoles, company, 'status')
  );
  const canSaveMemberChanges = canEditMember || canChangeMemberRole;

  const handleRoleDraftChange = (nextRoleIdOrBase: string) => {
    if (companyRoles.length > 0) {
      const chosen = companyRoles.find((r) => r.id === nextRoleIdOrBase);
      if (!chosen) return;
      setRoleIdDraft(chosen.id);
      setRoleBaseDraft(deriveBaseUserRole(chosen));
      if (!jobTitleDraft.trim() || isGenericRoleJobTitle(jobTitleDraft, companyRoles)) {
        setJobTitleDraft(chosen.name);
      }
      return;
    }
    const nextBase = nextRoleIdOrBase as UserRole;
    setRoleBaseDraft(nextBase);
    const label =
      nextBase === 'gerente' ? 'Gerente' : nextBase === 'jefe' ? 'Jefe' : 'Operario';
    if (!jobTitleDraft.trim() || isGenericRoleJobTitle(jobTitleDraft, companyRoles)) {
      setJobTitleDraft(label);
    }
  };

  const handleAddDraftResponsibility = () => {
    const clean = newResp.trim();
    if (!clean) return;
    setResponsibilitiesDraft((prev) => [...prev, clean]);
    setNewResp('');
  };

  const handleRemoveDraftResponsibility = (idx: number) => {
    setResponsibilitiesDraft((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveMemberChanges = async () => {
    if (!selectedProfile || !canSaveMemberChanges) return;
    setMemberSaveError('');
    setSavingMember(true);
    try {
      const chosenRole =
        companyRoles.length > 0
          ? companyRoles.find((r) => r.id === roleIdDraft) ?? null
          : null;
      const nextRoleBase: UserRole = chosenRole
        ? deriveBaseUserRole(chosenRole)
        : roleBaseDraft;
      const fallbackRoleLabel =
        chosenRole?.name ??
        (nextRoleBase === 'gerente'
          ? 'Gerente'
          : nextRoleBase === 'jefe'
            ? 'Jefe'
            : 'Operario');

      const patch: Parameters<typeof updateMemberProfile>[1] = {};

      if (canEditMember) {
        const nextResponsibilities = [
          ...responsibilitiesDraft.map((r) => r.trim()).filter(Boolean),
          ...(newResp.trim() ? [newResp.trim()] : []),
        ];
        patch.job_title = jobTitleDraft.trim() || fallbackRoleLabel;
        patch.department_id = deptIdDraft || null;
        patch.reports_to = reportsToDraft || null;
        patch.responsibilities = nextResponsibilities;
        patch.work_days = workDaysDraft;
        patch.shift_start = shiftStartDraft;
        patch.shift_end = shiftEndDraft;

        if (canViewSelectedSensitive) {
          patch.employee_code = empCodeDraft.trim();
          patch.phone = phoneDraft.trim();
          patch.document_id = docIdDraft.trim();
          patch.hire_date = hireDateDraft || null;
          patch.emergency_contact = emergencyDraft.trim();
          patch.manager_notes = notesDraft.trim();
        }
      }

      const roleChanged =
        companyRoles.length > 0
          ? Boolean(chosenRole) &&
            (chosenRole!.id !== selectedProfile.role_id ||
              nextRoleBase !== selectedProfile.role)
          : nextRoleBase !== selectedProfile.role;

      if (canChangeMemberRole && roleChanged) {
        if (chosenRole) {
          patch.role_id = chosenRole.id;
        }
        patch.role = nextRoleBase;
        if (!canEditMember && isGenericRoleJobTitle(selectedProfile.job_title, companyRoles)) {
          patch.job_title = fallbackRoleLabel;
        }
      }

      if (Object.keys(patch).length === 0) {
        setSavingMember(false);
        return;
      }

      await updateMemberProfile(selectedProfile.id, patch);
      setNewResp('');
    } catch (err) {
      setMemberSaveError(
        err instanceof Error ? err.message : 'No se pudieron guardar los cambios.'
      );
    } finally {
      setSavingMember(false);
    }
  };

  const handleAddSkill = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProfile || !newSkillDraft.trim()) return;
    const clean = newSkillDraft.trim();
    if (selectedProfile.skills.includes(clean)) {
      setNewSkillDraft('');
      return;
    }
    try {
      await updateMemberProfile(selectedProfile.id, {
        skills: [...selectedProfile.skills, clean],
      });
      setNewSkillDraft('');
    } catch {
      // handled by store toast
    }
  };

  const handleRemoveSkill = async (skill: string) => {
    if (!selectedProfile) return;
    try {
      await updateMemberProfile(selectedProfile.id, {
        skills: selectedProfile.skills.filter((s) => s !== skill),
      });
    } catch {
      // handled by store toast
    }
  };

  const handleCopyPhone = async (phone: string) => {
    if (!phone) return;
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 1600);
    } catch {
      // ignore
    }
  };

  const openNewDept = () => {
    setEditingDept(null);
    setDeptName('');
    setDeptDesc('');
    setDeptModalOpen(true);
  };

  const openEditDept = (dept: Department) => {
    setEditingDept(dept);
    setDeptName(dept.name);
    setDeptDesc(dept.description);
    setDeptModalOpen(true);
  };

  const handleSaveDept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim()) return;
    setSavingDept(true);
    try {
      if (editingDept) {
        await updateDepartment(editingDept.id, {
          name: deptName.trim(),
          description: deptDesc.trim(),
        });
      } else {
        await createDepartment(deptName.trim(), deptDesc.trim());
      }
      setDeptModalOpen(false);
    } finally {
      setSavingDept(false);
    }
  };

  const handleCopyInviteId = async () => {
    if (!company?.id) return;
    try {
      await navigator.clipboard.writeText(company.id);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // ignore
    }
  };

  const handleForceCloseShift = async (logId: string) => {
    if (closingShiftId) return;
    setClosingShiftId(logId);
    try {
      await closeMemberShift(logId);
    } finally {
      setClosingShiftId(null);
    }
  };

  const handleConfirmReassignPending = async (fromUserId: string) => {
    if (!reassignTargetId || reassigning) return;
    setReassigning(true);
    try {
      const moved = await reassignPendingTasks(fromUserId, reassignTargetId);
      if (moved > 0) {
        setReassignOpen(false);
        setReassignTargetId('');
      }
    } finally {
      setReassigning(false);
    }
  };

  // Minimalist 4-Column Team Table: Nombre | Cargo | Estado | Turno
  const teamColumns: DataTableColumn<UserProfile>[] = [
    {
      key: 'name',
      header: 'Nombre',
      sortable: true,
      sortAccessor: (p) => p.full_name,
      render: (p) => (
        <div className="flex items-center gap-3 min-w-[180px]">
          {p.avatar_url ? (
            <img
              src={p.avatar_url}
              alt={p.full_name}
              className="h-9 w-9 shrink-0 rounded-full object-cover border border-[#E2E8F0]"
            />
          ) : (
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#64748B]">
              <User className="h-4.5 w-4.5" strokeWidth={1.75} />
            </div>
          )}
          <div className="min-w-0 flex items-center gap-1.5">
            <span className="truncate font-semibold text-[#0F172A]">{p.full_name}</span>
            {checkIsCompanyOwner(p, company) && (
              <span
                title="Creador de la empresa"
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-[#B45309]"
              >
                <Crown className="h-2.5 w-2.5" />
                Propietario
              </span>
            )}
            {p.id === currentProfile?.id && (
              <span className="shrink-0 rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#2563EB]">
                Tú
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'job_title',
      header: 'Cargo',
      sortable: true,
      sortAccessor: (p) => getMemberDisplayTitle(p, companyRoles),
      render: (p) => (
        <span className="text-[13.5px] text-[#334155]">
          {getMemberDisplayTitle(p, companyRoles)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Estado',
      render: (p) => {
        const isActive = p.is_active !== false;
        const online = onlineSet.has(p.id);
        const activeShift = openShiftByUserId.get(p.id);
        if (!isActive) {
          return (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[12px] font-medium text-[#DC2626]">
              <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
              Suspendido
            </span>
          );
        }
        if (activeShift) {
          const startedAt = formatShiftTimeHHMM(activeShift.check_in_at);
          return (
            <span
              title={`En turno desde ${startedAt}${online ? ' · En línea' : ''}`}
              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-semibold text-[#15803D]"
            >
              <span className="h-2 w-2 rounded-full bg-[#10B981]" />
              En turno
            </span>
          );
        }
        return (
          <span
            title={online ? 'En línea en tiempo real' : 'Cuenta activa'}
            className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[12px] font-medium text-[#15803D]"
          >
            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
            Activo
          </span>
        );
      },
    },
    {
      key: 'shift',
      header: 'Turno',
      sortable: true,
      sortAccessor: (p) => p.shift_start || '08:00',
      render: (p) => (
        <span
          title={`${formatWorkDaysSummary(p.work_days)} · ${p.shift_start} - ${p.shift_end}`}
          className="text-[13.5px] font-medium text-[#334155]"
        >
          {getShiftPeriodLabel(p.shift_start)}
        </span>
      ),
    },
  ];

  const deptColumns: DataTableColumn<Department>[] = [
    {
      key: 'name',
      header: 'Departamento',
      sortable: true,
      sortAccessor: (d) => d.name,
      render: (d) => <span className="font-semibold text-[#0F172A]">{d.name}</span>,
    },
    {
      key: 'desc',
      header: 'Descripción',
      render: (d) => <span className="text-[#475569]">{d.description || '—'}</span>,
    },
    {
      key: 'members',
      header: 'Integrantes',
      align: 'center',
      render: (d) => (
        <span className="font-mono text-[12px] text-[#334155]">
          {profiles.filter((p) => p.department_id === d.id).length}
        </span>
      ),
    },
    ...(canEditDepartments
      ? [
          {
            key: 'actions',
            header: 'Acciones',
            align: 'right' as const,
            render: (d: Department) => (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditDept(d)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
                  title="Editar departamento"
                >
                  <Edit2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
                <button
                  type="button"
                  onClick={() => void deleteDepartment(d)}
                  className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475569] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                  title="Eliminar departamento"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const todayIso = getTodayIsoLocal();

  const attendanceColumns: DataTableColumn<AttendanceLog>[] = [
    {
      key: 'work_date',
      header: 'Fecha',
      sortable: true,
      sortAccessor: (l) => l.check_in_at,
      render: (l) => (
        <div className="flex items-center gap-1.5 font-mono text-[12px] text-[#0F172A]">
          <span>{l.work_date}</span>
          {l.work_date === todayIso && (
            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#2563EB]">
              Hoy
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'user',
      header: 'Colaborador',
      sortable: true,
      sortAccessor: (l) => profileMap.get(l.user_id)?.full_name ?? '',
      render: (l) => {
        const member = profileMap.get(l.user_id);
        const deptName = member?.department_id
          ? deptMap.get(member.department_id)?.name ?? 'General'
          : 'General';
        return (
          <div className="min-w-[160px]">
            <p className="font-semibold text-[#0F172A]">{member?.full_name ?? 'Colaborador'}</p>
            <p className="text-[11.5px] text-[#64748B]">
              {member?.employee_code || 'SIN-COD'} · {deptName}
            </p>
          </div>
        );
      },
    },
    {
      key: 'check_in',
      header: 'Entrada',
      sortable: true,
      sortAccessor: (l) => l.late_minutes,
      render: (l) => {
        const checkInTime = new Date(l.check_in_at).toLocaleTimeString('es-PE', {
          hour: '2-digit',
          minute: '2-digit',
        });
        const late = l.late_minutes > 0;
        return (
          <div className="flex items-center gap-2">
            <div>
              <p className="font-mono text-[12.5px] font-semibold text-[#0F172A]">{checkInTime}</p>
              <p className="font-mono text-[11px] text-[#64748B]">
                {l.scheduled_start?.slice(0, 5) || '--:--'} -{' '}
                {l.scheduled_end?.slice(0, 5) || '--:--'}
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                late
                  ? 'bg-amber-50 text-[#B45309]'
                  : 'bg-emerald-50 text-[#15803D]'
              }`}
            >
              {late ? `+${l.late_minutes} min` : 'Puntual'}
            </span>
          </div>
        );
      },
    },
    {
      key: 'check_out',
      header: 'Salida / Duración',
      render: (l) => {
        const member = profileMap.get(l.user_id) ?? null;
        const checkOutTime = l.check_out_at
          ? new Date(l.check_out_at).toLocaleTimeString('es-PE', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : null;
        const autoClosed = isAutoClosedLog(l);
        const canForceClose =
          !l.check_out_at && canSeeAttendanceOverview && isShiftPastScheduledEnd(l, member);
        return (
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-mono text-[12.5px] text-[#0F172A]">
                {checkOutTime ?? (
                  <span className="font-semibold text-[#2563EB]">En turno</span>
                )}
              </p>
              {autoClosed && (
                <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309]">
                  Cierre automático
                </span>
              )}
              {canForceClose && (
                <Button
                  variant="secondary"
                  size="xs"
                  loading={closingShiftId === l.id}
                  disabled={Boolean(closingShiftId)}
                  onClick={() => void handleForceCloseShift(l.id)}
                >
                  Cerrar turno
                </Button>
              )}
            </div>
            <p className="text-[11px] text-[#64748B]">
              {formatWorkedDuration(l.worked_minutes)}
            </p>
          </div>
        );
      },
    },
    {
      key: 'device',
      header: 'Dispositivo',
      render: (l) => (
        <div className="max-w-[180px]">
          <p className="truncate text-[12px] text-[#475569]">{l.device_info || 'Web'}</p>
          {l.notes && <p className="truncate text-[11px] text-[#64748B]">{l.notes}</p>}
        </div>
      ),
    },
  ];

  const tabs: { id: OrgSection; label: string }[] = isLimitedOperario
    ? [
        { id: 'hierarchy', label: 'Mi Ficha' },
        { id: 'attendance', label: 'Asistencia' },
      ]
    : [
        { id: 'hierarchy', label: 'Equipo' },
        { id: 'structure', label: 'Organigrama' },
        { id: 'departments', label: 'Departamentos' },
        { id: 'attendance', label: 'Asistencia' },
      ];

  const canViewSelectedSensitive = selectedProfile
    ? canViewSensitiveDossier(currentProfile, selectedProfile, permissions, companyRoles, company)
    : false;
  const selectedSupervisor = selectedProfile?.reports_to
    ? profileMap.get(selectedProfile.reports_to) ?? null
    : null;

  return (
    <div className="flex h-full flex-col overflow-y-auto px-4 pb-6 pt-2 md:px-8">
      <div className="space-y-5">
        {/* Clean Underline Tabs + Subtle Action Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
            {tabs.map((tab) => {
              const active = orgSection === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setOrgSection(tab.id)}
                  className={`relative inline-flex min-h-[44px] md:min-h-0 items-center shrink-0 pb-2 md:pb-3 text-[13.5px] transition-colors ${
                    active
                      ? 'font-semibold text-[#0F172A]'
                      : 'font-medium text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-[#2563EB]" />
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pb-2">
            {(canManageRoles || isCompanyOwner) && onOpenRolesSettings && (
              <button
                type="button"
                onClick={onOpenRolesSettings}
                className="text-[12px] font-medium text-[#64748B] hover:text-[#2563EB] transition-colors whitespace-nowrap"
              >
                Configurar roles →
              </button>
            )}

            {!isLimitedOperario && orgSection === 'attendance' && (
              <Button
                variant="secondary"
                size="xs"
                onClick={() =>
                  exportAttendanceCsv({
                    attendanceLogs: scopedAttendanceLogs,
                    profiles,
                    departments,
                  })
                }
              >
                <Download className="h-3.5 w-3.5" strokeWidth={1.7} />
                Exportar CSV
              </Button>
            )}

            {canEditDepartments && orgSection === 'departments' && (
              <Button variant="primary" size="xs" onClick={openNewDept}>
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Nuevo departamento
              </Button>
            )}
          </div>
        </div>

        {/* Clean Search Bar for Team & Org Chart */}
        {!isLimitedOperario && (orgSection === 'hierarchy' || orgSection === 'structure') && (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex w-full sm:w-auto flex-wrap items-center gap-2.5 flex-1">
              <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar colaborador..."
                  className="ent-input h-9 pl-9 text-[13px]"
                />
              </div>

              {departments.length > 0 && (
                <select
                  value={deptFilter}
                  onChange={(e) => setDeptFilter(e.target.value)}
                  className="ent-input h-9 w-full sm:w-auto text-[12.5px]"
                  aria-label="Filtrar por departamento"
                >
                  <option value="all">Todas las áreas</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              )}

              {(search || deptFilter !== 'all' || shiftFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setDeptFilter('all');
                    setShiftFilter('all');
                  }}
                  className="inline-flex h-9 items-center gap-1 rounded-lg px-2.5 text-[12.5px] font-medium text-[#64748B] hover:bg-white hover:text-[#0F172A]"
                >
                  <X className="h-3.5 w-3.5" />
                  Limpiar
                </button>
              )}
            </div>

            {canEditOrgTeam && company && (
              <button
                type="button"
                onClick={() => void handleCopyInviteId()}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 text-[11.5px] font-medium text-[#64748B] hover:text-[#0F172A]"
                title={`ID de empresa: ${company.id}`}
              >
                {copiedId ? (
                  <Check className="h-3.5 w-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                {copiedId ? 'ID copiado' : 'ID Empresa'}
              </button>
            )}
          </div>
        )}

        {/* ================================================================
            SECTION 1: TEAM DIRECTORY (Default Minimal 4-Column Table) OR OPERARIO CARD
            ================================================================ */}
        {orgSection === 'hierarchy' && (
          <>
            {isLimitedOperario && currentProfile && personalPerf ? (
              <Card
                title={currentProfile.full_name}
                subtitle={`${getMemberDisplayTitle(currentProfile, companyRoles)} · ${personalPerf.departmentName}`}
                actions={
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setSelectedProfileId(currentProfile.id)}
                  >
                    Ver ficha
                  </Button>
                }
              >
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <ShiftPresenceBadge
                      member={currentProfile}
                      isOnline={onlineSet.has(currentProfile.id)}
                      openShiftStart={
                        myOpenShift ? formatShiftTimeHHMM(myOpenShift.check_in_at) : null
                      }
                    />
                    <span className="text-[13px] font-semibold text-[#0F172A]">
                      Cumplimiento: {personalPerf.complianceRate}% ({personalPerf.completed}/
                      {personalPerf.totalAssigned} tareas)
                    </span>
                  </div>

                  <div className="ent-progress-track">
                    <div
                      className="ent-progress-bar"
                      style={{
                        width: `${personalPerf.complianceRate}%`,
                        backgroundColor:
                          personalPerf.complianceRate >= 75
                            ? '#10B981'
                            : personalPerf.complianceRate >= 45
                              ? '#2563EB'
                              : '#F59E0B',
                      }}
                    />
                  </div>
                </div>
              </Card>
            ) : (
              <>
                {/* Mobile Stacked Team Cards (< 768px) */}
                <div className="md:hidden space-y-2.5">
                  {filteredProfiles.length === 0 ? (
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-10 text-center">
                      <p className="text-[13.5px] font-semibold text-[#334155]">
                        Sin colaboradores coincidentes
                      </p>
                      <p className="mt-1 text-[12.5px] text-[#64748B]">
                        Ajusta la búsqueda o comparte el ID de empresa para sumar integrantes.
                      </p>
                    </div>
                  ) : (
                    filteredProfiles.map((p) => {
                      const isActive = p.is_active !== false;
                      const online = onlineSet.has(p.id);
                      const activeShift = openShiftByUserId.get(p.id);
                      const isSelected = selectedProfileId === p.id;
                      const deptName = p.department_id ? deptMap.get(p.department_id)?.name : null;

                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedProfileId(p.id)}
                          className={`flex min-h-[72px] w-full flex-col gap-2.5 rounded-xl border p-4 text-left transition-colors ${
                            isSelected
                              ? 'border-[#2563EB] bg-blue-50/40'
                              : 'border-[#E2E8F0] bg-[#FFFFFF] active:bg-[#F8FAFC]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-3">
                              {p.avatar_url ? (
                                <img
                                  src={p.avatar_url}
                                  alt={p.full_name}
                                  className="h-10 w-10 shrink-0 rounded-full object-cover border border-[#E2E8F0]"
                                />
                              ) : (
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#64748B]">
                                  <User className="h-5 w-5" strokeWidth={1.75} />
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="truncate text-[14px] font-semibold text-[#0F172A]">
                                    {p.full_name}
                                  </span>
                                  {checkIsCompanyOwner(p, company) && (
                                    <Crown className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                                  )}
                                  {p.id === currentProfile?.id && (
                                    <span className="shrink-0 rounded-full bg-blue-50 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                                      Tú
                                    </span>
                                  )}
                                </div>
                                <p className="truncate text-[12.5px] text-[#64748B]">
                                  {getMemberDisplayTitle(p, companyRoles)}
                                  {deptName ? ` · ${deptName}` : ''}
                                </p>
                              </div>
                            </div>

                            {!isActive ? (
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-[11.5px] font-medium text-[#DC2626]">
                                <span className="h-2 w-2 rounded-full bg-[#EF4444]" />
                                Suspendido
                              </span>
                            ) : activeShift ? (
                              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11.5px] font-semibold text-[#15803D]">
                                <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                                En turno
                              </span>
                            ) : (
                              <span
                                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-medium ${
                                  online
                                    ? 'bg-emerald-50 text-[#15803D]'
                                    : 'bg-[#F1F5F9] text-[#475569]'
                                }`}
                              >
                                <span
                                  className="h-2 w-2 rounded-full"
                                  style={{ backgroundColor: online ? '#10B981' : '#94A3B8' }}
                                />
                                {online ? 'En línea' : 'Activo'}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-2 text-[11.5px] text-[#64748B]">
                            <RoleBadge role={p.role} roleId={p.role_id} />
                            <span>
                              Turno {getShiftPeriodLabel(p.shift_start)} ({p.shift_start})
                            </span>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>

                {/* Desktop Table (>= 768px) */}
                <div className="hidden md:block">
                  <DataTable
                    data={filteredProfiles}
                    columns={teamColumns}
                    selectedRowId={selectedProfileId}
                    onRowClick={(p) => setSelectedProfileId(p.id)}
                    pageSize={12}
                    emptyTitle="Sin colaboradores coincidentes"
                    emptyDescription="Ajusta la búsqueda o comparte el ID de empresa para sumar integrantes."
                  />
                </div>
              </>
            )}
          </>
        )}

        {/* ================================================================
            SECTION 2: ORG CHART / HIERARCHY TREE & AREA METRICS
            ================================================================ */}
        {orgSection === 'structure' && (
          <div className="space-y-4">
            {showSupervisorView && jefePerf && (
              <div className="space-y-4">
                <Card
                  title={`${jefePerf.profile.full_name} · ${jefePerf.departmentName}`}
                  meta={`Eficiencia ${jefePerf.areaEfficiencyRate}%`}
                  actions={
                    <ShiftPresenceBadge
                      member={jefePerf.profile}
                      isOnline={onlineSet.has(jefePerf.profile.id)}
                      openShiftStart={
                        openShiftByUserId.get(jefePerf.profile.id)
                          ? formatShiftTimeHHMM(openShiftByUserId.get(jefePerf.profile.id)!.check_in_at)
                          : null
                      }
                    />
                  }
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-[12px]">
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5">
                      <span className="block text-[#64748B]">Eficiencia área</span>
                      <span className="mt-0.5 block text-[16px] font-bold text-[#0F172A]">
                        {jefePerf.areaEfficiencyRate}%
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5">
                      <span className="block text-[#64748B]">Vel. validación</span>
                      <span className="mt-0.5 block text-[16px] font-bold text-[#0F172A]">
                        {formatValidationSpeed(jefePerf.avgValidationHours)}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5">
                      <span className="block text-[#64748B]">En validación</span>
                      <span className="mt-0.5 block text-[16px] font-bold text-[#D97706]">
                        {jefePerf.pendingValidations}
                      </span>
                    </div>
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5">
                      <span className="block text-[#64748B]">Equipo directo</span>
                      <span className="mt-0.5 block text-[16px] font-bold text-[#0F172A]">
                        {jefePerf.teamSize}
                      </span>
                    </div>
                  </div>
                </Card>

                {jefePerf.subordinates.filter((s) => matchesQuickFilters(s.profile)).length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] p-6 text-center text-[12.5px] text-[#64748B]">
                    Sin colaboradores que coincidan con el filtro actual.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {jefePerf.subordinates
                      .filter((s) => matchesQuickFilters(s.profile))
                      .map((sub) => (
                        <OperarioTreeCard
                          key={sub.profile.id}
                          stat={sub}
                          companyRoles={companyRoles}
                          isOnline={onlineSet.has(sub.profile.id)}
                          onSelect={() => setSelectedProfileId(sub.profile.id)}
                        />
                      ))}
                  </div>
                )}
              </div>
            )}

            {showGlobalTeam && hierarchyTree && (
              <div className="space-y-4">
                <Card
                  title={`Dirección General (${hierarchyTree.gerentes.length})`}
                  actions={<GitBranch className="h-4 w-4 text-[#64748B]" />}
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                    {hierarchyTree.gerentes
                      .filter(matchesQuickFilters)
                      .map((g) => (
                        <div
                          key={g.id}
                          onClick={() => setSelectedProfileId(g.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') setSelectedProfileId(g.id);
                          }}
                          className="cursor-pointer rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 hover:border-[#2563EB] transition-colors space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-[14px] font-semibold text-[#0F172A]">
                              {g.full_name}
                            </p>
                            <RoleBadge role={g.role} roleId={g.role_id} />
                          </div>
                          <p className="text-[12.5px] text-[#64748B]">
                            {getMemberDisplayTitle(g, companyRoles)}
                          </p>
                          <ShiftPresenceBadge
                            member={g}
                            isOnline={onlineSet.has(g.id)}
                            openShiftStart={
                              openShiftByUserId.get(g.id)
                                ? formatShiftTimeHHMM(openShiftByUserId.get(g.id)!.check_in_at)
                                : null
                            }
                          />
                        </div>
                      ))}
                  </div>
                </Card>

                {hierarchyTree.jefes.map((jefe) => {
                  const visibleSubs = jefe.subordinates.filter((s) =>
                    matchesQuickFilters(s.profile)
                  );
                  const showJefeCard =
                    matchesQuickFilters(jefe.profile) || visibleSubs.length > 0;
                  if (!showJefeCard) return null;

                  return (
                    <Card
                      key={jefe.profile.id}
                      title={`${jefe.profile.full_name} · ${jefe.departmentName}`}
                      subtitle={`${getMemberDisplayTitle(jefe.profile, companyRoles)} · Eficiencia ${jefe.areaEfficiencyRate}%`}
                      actions={
                        <Button
                          variant="secondary"
                          size="xs"
                          onClick={() => setSelectedProfileId(jefe.profile.id)}
                        >
                          Ver ficha
                        </Button>
                      }
                    >
                      {visibleSubs.length > 0 ? (
                        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                          {visibleSubs.map((op) => (
                            <OperarioTreeCard
                              key={op.profile.id}
                              stat={op}
                              companyRoles={companyRoles}
                              isOnline={onlineSet.has(op.profile.id)}
                              onSelect={() => setSelectedProfileId(op.profile.id)}
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="text-[12.5px] text-[#64748B]">
                          Sin operarios bajo esta jefatura con el filtro actual.
                        </p>
                      )}
                    </Card>
                  );
                })}

                {hierarchyTree.unassignedOperarios.filter((s) => matchesQuickFilters(s.profile))
                  .length > 0 && (
                  <Card title="Reporte directo a Gerencia">
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {hierarchyTree.unassignedOperarios
                        .filter((s) => matchesQuickFilters(s.profile))
                        .map((op) => (
                          <OperarioTreeCard
                            key={op.profile.id}
                            stat={op}
                            companyRoles={companyRoles}
                            isOnline={onlineSet.has(op.profile.id)}
                            onSelect={() => setSelectedProfileId(op.profile.id)}
                          />
                        ))}
                    </div>
                  </Card>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION 3: DEPARTMENTS */}
        {orgSection === 'departments' && (
          <>
            <div className="md:hidden space-y-2.5">
              {departments.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-10 text-center">
                  <p className="text-[13.5px] font-semibold text-[#334155]">
                    Sin departamentos creados
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#64748B]">
                    Crea las áreas de la empresa para segmentar metas, horarios y canales.
                  </p>
                </div>
              ) : (
                departments.map((d) => {
                  const membersCount = profiles.filter((p) => p.department_id === d.id).length;
                  return (
                    <div
                      key={d.id}
                      className="flex items-start justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-[14px] text-[#0F172A] truncate">
                            {d.name}
                          </span>
                          <span className="shrink-0 rounded-full bg-[#F1F5F9] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#475569]">
                            {membersCount}
                          </span>
                        </div>
                        <p className="text-[12.5px] text-[#64748B]">
                          {d.description || 'Sin descripción registrada.'}
                        </p>
                      </div>

                      {canEditDepartments && (
                        <div className="flex shrink-0 items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditDept(d)}
                            className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#475569] hover:bg-[#F1F5F9]"
                            title="Editar departamento"
                            aria-label="Editar departamento"
                          >
                            <Edit2 className="h-4 w-4" strokeWidth={1.7} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteDepartment(d)}
                            className="flex h-[44px] w-[44px] min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#DC2626] hover:bg-[#FEE2E2]"
                            title="Eliminar departamento"
                            aria-label="Eliminar departamento"
                          >
                            <Trash2 className="h-4 w-4" strokeWidth={1.7} />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block">
              <DataTable
                data={departments}
                columns={deptColumns}
                pageSize={12}
                emptyTitle="Sin departamentos creados"
                emptyDescription="Crea las áreas de la empresa para segmentar metas, horarios y canales."
              />
            </div>
          </>
        )}

        {/* SECTION 4: ATTENDANCE */}
        {orgSection === 'attendance' && currentProfile && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-4">
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                    myOpenShift ? 'bg-emerald-50 text-[#10B981]' : 'bg-slate-100 text-[#475569]'
                  }`}
                >
                  <Clock className="h-5 w-5" strokeWidth={1.8} />
                </div>
                <div className="min-w-0">
                  <p className="text-[14px] font-semibold text-[#0F172A]">
                    {myOpenShift
                      ? `Turno en curso desde las ${new Date(
                          myOpenShift.check_in_at
                        ).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}`
                      : 'Sin marcación de entrada hoy'}
                  </p>
                  <p className="text-[12px] text-[#64748B]">
                    Horario: {currentProfile.shift_start} - {currentProfile.shift_end} ·{' '}
                    {myOpenShift?.late_minutes
                      ? `Tardanza de ${myOpenShift.late_minutes} min`
                      : 'Registro automático en tiempo real'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {myOpenShift ? (
                  <Button variant="secondary" size="sm" onClick={() => void checkOutShift('')}>
                    <LogOut className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Finalizar turno
                  </Button>
                ) : (
                  <Button variant="primary" size="sm" onClick={() => void checkInShift('')}>
                    <LogIn className="h-3.5 w-3.5" strokeWidth={1.7} />
                    Registrar entrada
                  </Button>
                )}
              </div>
            </div>

            {canSeeAttendanceOverview && (
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                <KpiTile
                  label="Marcaciones hoy"
                  value={todayAttendanceLogs.length}
                  subtext={todayIso}
                />
                <KpiTile
                  label="Puntuales hoy"
                  value={todayAttendanceLogs.filter((l) => l.late_minutes === 0).length}
                  subtext="En horario"
                  tone="ok"
                />
                <KpiTile
                  label="Tardanzas hoy"
                  value={todayAttendanceLogs.filter((l) => l.late_minutes > 0).length}
                  subtext="Posterior al inicio"
                  tone={
                    todayAttendanceLogs.filter((l) => l.late_minutes > 0).length > 0
                      ? 'warn'
                      : 'neutral'
                  }
                />
                <KpiTile
                  label="Sin marcación >15m"
                  value={missingCheckinAlerts.length}
                  subtext="En turno"
                  tone={missingCheckinAlerts.length > 0 ? 'danger' : 'neutral'}
                />
              </div>
            )}

            {canSeeAttendanceOverview && missingCheckinAlerts.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 space-y-2.5">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-[#B45309]">
                  <ShieldAlert className="h-4 w-4 shrink-0" strokeWidth={1.8} />
                  <span>
                    Personal en turno programado sin marcación ({missingCheckinAlerts.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 lg:grid-cols-3">
                  {missingCheckinAlerts.map((al) => (
                    <div
                      key={al.id}
                      onClick={() => al.userId && setSelectedProfileId(al.userId)}
                      className="cursor-pointer rounded-xl border border-amber-200 bg-[#FFFFFF] px-3.5 py-2.5 text-[12px] transition-colors hover:border-[#2563EB]"
                    >
                      <p className="font-semibold text-[#0F172A] truncate">{al.title}</p>
                      <p className="text-[11.5px] text-[#64748B] truncate">{al.subtitle}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="md:hidden space-y-2.5">
              {scopedAttendanceLogs.length === 0 ? (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-5 py-10 text-center">
                  <p className="text-[13.5px] font-semibold text-[#334155]">
                    Sin marcaciones registradas
                  </p>
                  <p className="mt-1 text-[12.5px] text-[#64748B]">
                    Inicia tu turno desde Inicio o desde este módulo.
                  </p>
                </div>
              ) : (
                scopedAttendanceLogs.slice(0, 40).map((l) => {
                  const member = profileMap.get(l.user_id);
                  const checkInTime = new Date(l.check_in_at).toLocaleTimeString('es-PE', {
                    hour: '2-digit',
                    minute: '2-digit',
                  });
                  const checkOutTime = l.check_out_at
                    ? new Date(l.check_out_at).toLocaleTimeString('es-PE', {
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : null;
                  const late = l.late_minutes > 0;
                  const autoClosed = isAutoClosedLog(l);
                  const canForceClose =
                    !l.check_out_at &&
                    canSeeAttendanceOverview &&
                    isShiftPastScheduledEnd(l, member ?? null);

                  return (
                    <div
                      key={l.id}
                      className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-[13.5px] font-semibold text-[#0F172A]">
                            {member?.full_name ?? 'Colaborador'}
                          </p>
                          <p className="font-mono text-[11px] text-[#64748B]">
                            {l.work_date}
                            {l.work_date === todayIso ? ' · Hoy' : ''}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                          {autoClosed && (
                            <span className="rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309]">
                              Cierre automático
                            </span>
                          )}
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                              late ? 'bg-amber-50 text-[#B45309]' : 'bg-emerald-50 text-[#15803D]'
                            }`}
                          >
                            {late ? `+${l.late_minutes} min` : 'Puntual'}
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-[#475569]">
                        <span className="font-mono">
                          {checkInTime} → {checkOutTime ?? 'En turno'}
                        </span>
                        <span className="font-mono text-[#64748B]">
                          {formatWorkedDuration(l.worked_minutes)}
                        </span>
                      </div>
                      {canForceClose && (
                        <div className="pt-1">
                          <Button
                            variant="secondary"
                            size="xs"
                            loading={closingShiftId === l.id}
                            disabled={Boolean(closingShiftId)}
                            onClick={() => void handleForceCloseShift(l.id)}
                          >
                            Cerrar turno
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="hidden md:block">
              <DataTable
                data={scopedAttendanceLogs}
                columns={attendanceColumns}
                pageSize={15}
                emptyTitle="Sin marcaciones registradas"
                emptyDescription="Inicia tu turno desde Inicio o desde este módulo."
              />
            </div>
          </div>
        )}
      </div>

      {/* ====================================================================
          RIGHT PANEL: "FICHA DEL COLABORADOR" (Exact Clean Match to Mockup)
          ==================================================================== */}
      <Drawer
        open={Boolean(selectedProfile)}
        onClose={() => setSelectedProfileId(null)}
        title="Ficha del Colaborador"
        widthClass="max-w-[440px]"
        headerActions={
          canSuspendOrDeleteMember && selectedProfile ? (
            <Button
              variant="destructive"
              size="xs"
              onClick={() => {
                void deleteProfile(selectedProfile).then(() => setSelectedProfileId(null));
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          ) : undefined
        }
      >
        {selectedProfile && (
          <div className="space-y-6">
            {/* Avatar + Name + Dynamic Cargo/Rol */}
            <div className="flex items-center gap-4">
              {selectedProfile.avatar_url ? (
                <img
                  src={selectedProfile.avatar_url}
                  alt={selectedProfile.full_name}
                  className="h-16 w-16 shrink-0 rounded-full object-cover border border-[#E2E8F0]"
                />
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[#64748B]">
                  <User className="h-8 w-8" strokeWidth={1.6} />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <h3 className="truncate text-[18px] font-bold text-[#0F172A]">
                    {selectedProfile.full_name}
                  </h3>
                  {checkIsCompanyOwner(selectedProfile, company) && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309]">
                      <Crown className="h-3 w-3" />
                      Propietario
                    </span>
                  )}
                </div>
                <p className="text-[13.5px] text-[#64748B]">
                  {getMemberDisplayTitle(selectedProfile, companyRoles)}
                  {selectedProfile.department_id
                    ? ` · ${deptMap.get(selectedProfile.department_id)?.name ?? ''}`
                    : ''}
                </p>
                <div className="mt-1.5">
                  <RoleBadge role={selectedProfile.role} roleId={selectedProfile.role_id} />
                </div>
              </div>
            </div>

            {currentProfile &&
              (() => {
                const openPendingTasks = tasks.filter(
                  (t) =>
                    t.assigned_to === selectedProfile.id &&
                    (t.status === 'pendiente' || t.status === 'en_curso') &&
                    canUserManageTask(currentProfile, t, profiles, permissions, companyRoles, company)
                );
                const candidates = profiles.filter(
                  (p) =>
                    p.id !== selectedProfile.id &&
                    p.is_active !== false &&
                    canAssignTaskToMember(currentProfile, p, companyRoles, permissions, company)
                );
                if (openPendingTasks.length === 0 || candidates.length === 0) return null;

                return (
                  <div className="space-y-2.5">
                    {!reassignOpen ? (
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => {
                          setReassignTargetId(candidates[0]?.id ?? '');
                          setReassignOpen(true);
                        }}
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5" strokeWidth={1.7} />
                        Reasignar pendientes ({openPendingTasks.length})
                      </Button>
                    ) : (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-2.5">
                        <p className="text-[12px] font-medium text-[#334155]">
                          Transferir {openPendingTasks.length}{' '}
                          {openPendingTasks.length === 1 ? 'tarea pendiente' : 'tareas pendientes'} a:
                        </p>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                          <select
                            value={reassignTargetId}
                            onChange={(e) => setReassignTargetId(e.target.value)}
                            className="ent-input flex-1"
                            aria-label="Seleccionar reemplazo"
                          >
                            {candidates.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              variant="primary"
                              size="xs"
                              loading={reassigning}
                              disabled={!reassignTargetId || reassigning}
                              onClick={() =>
                                void handleConfirmReassignPending(selectedProfile.id)
                              }
                            >
                              Transferir
                            </Button>
                            <Button
                              variant="tertiary"
                              size="xs"
                              disabled={reassigning}
                              onClick={() => setReassignOpen(false)}
                            >
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })()}

            {canEditOrgTeam &&
              !canSaveMemberChanges &&
              selectedProfile.id !== currentProfile?.id && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[12px] text-[#92400E]">
                  <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                  <div>
                    <p className="font-semibold">
                      {checkIsCompanyOwner(selectedProfile, company)
                        ? 'Creador de la empresa protegido'
                        : 'Jerarquía igual o superior a la tuya'}
                    </p>
                    <p className="mt-0.5 text-[11.5px] opacity-90">
                      Vista en modo solo lectura. Solo un rol de rango superior o el propietario
                      puede editar esta ficha o cambiar su rol.
                    </p>
                  </div>
                </div>
              )}

            {/* Cargo, Rol en el sistema, Departamento y Jefe directo */}
            <div className="space-y-3 border-t border-[#F1F5F9] pt-5">
              <h4 className="text-[14px] font-bold text-[#0F172A]">Cargo, Rol y Área</h4>

              {canSaveMemberChanges ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <FieldGroup label="Cargo">
                    {canEditMember ? (
                      <input
                        type="text"
                        value={jobTitleDraft}
                        onChange={(e) => setJobTitleDraft(e.target.value)}
                        placeholder="Ej. Jefe de Planta, Operario de Producción"
                        className="ent-input"
                      />
                    ) : (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-[13px] font-medium text-[#0F172A]">
                        {getMemberDisplayTitle(selectedProfile, companyRoles)}
                      </div>
                    )}
                  </FieldGroup>

                  <FieldGroup label="Rol en el sistema">
                    {!canChangeMemberRole ? (
                      <div className="flex h-9 items-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3">
                        <RoleBadge role={selectedProfile.role} roleId={selectedProfile.role_id} />
                      </div>
                    ) : companyRoles.length > 0 ? (
                      <select
                        value={roleIdDraft}
                        onChange={(e) => handleRoleDraftChange(e.target.value)}
                        className="ent-input"
                      >
                        {roleIdDraft &&
                          !assignableRoles.some((r) => r.id === roleIdDraft) &&
                          (() => {
                            const currentRoleObj = companyRoles.find((r) => r.id === roleIdDraft);
                            return currentRoleObj ? (
                              <option value={currentRoleObj.id} disabled>
                                {currentRoleObj.name} (actual)
                              </option>
                            ) : null;
                          })()}
                        {assignableRoles.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <select
                        value={roleBaseDraft}
                        onChange={(e) => handleRoleDraftChange(e.target.value)}
                        className="ent-input"
                      >
                        {isCompanyOwner && <option value="gerente">Gerente</option>}
                        {(isCompanyOwner ||
                          getRoleHierarchyLevel(currentProfile, companyRoles, company) > 50) && (
                          <option value="jefe">Jefe</option>
                        )}
                        <option value="operario">Operario</option>
                      </select>
                    )}
                  </FieldGroup>

                  {canEditMember && (
                    <>
                      <FieldGroup label="Departamento">
                        <select
                          value={deptIdDraft}
                          onChange={(e) => setDeptIdDraft(e.target.value)}
                          className="ent-input"
                        >
                          <option value="">Sin asignar</option>
                          {departments.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.name}
                            </option>
                          ))}
                        </select>
                      </FieldGroup>

                      <FieldGroup label="Jefe directo">
                        <select
                          value={reportsToDraft}
                          onChange={(e) => setReportsToDraft(e.target.value)}
                          className="ent-input"
                        >
                          <option value="">Dirección General</option>
                          {profiles
                            .filter((p) => p.id !== selectedProfile.id)
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.full_name} ({getMemberDisplayTitle(p, companyRoles)})
                              </option>
                            ))}
                        </select>
                      </FieldGroup>
                    </>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-[12.5px]">
                  <div>
                    <span className="block text-[11px] font-medium text-[#64748B]">Cargo</span>
                    <span className="mt-0.5 block font-semibold text-[#0F172A]">
                      {getMemberDisplayTitle(selectedProfile, companyRoles)}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-medium text-[#64748B]">
                      Rol en el sistema
                    </span>
                    <div className="mt-0.5">
                      <RoleBadge
                        role={selectedProfile.role}
                        roleId={selectedProfile.role_id}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="block text-[11px] font-medium text-[#64748B]">
                      Departamento
                    </span>
                    <span className="mt-0.5 block font-medium text-[#0F172A]">
                      {selectedProfile.department_id
                        ? deptMap.get(selectedProfile.department_id)?.name ?? 'Sin asignar'
                        : 'Sin asignar'}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-medium text-[#64748B]">
                      Reporta a
                    </span>
                    <span className="mt-0.5 block font-medium text-[#0F172A]">
                      {selectedSupervisor ? selectedSupervisor.full_name : 'Dirección General'}
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Responsabilidades */}
            <div className="space-y-2.5">
              <h4 className="text-[14px] font-bold text-[#0F172A]">Responsabilidades</h4>
              {(canEditMember ? responsibilitiesDraft : selectedProfile.responsibilities)
                .length === 0 ? (
                <p className="text-[13px] text-[#64748B]">Sin responsabilidades asignadas.</p>
              ) : (
                <ul className="space-y-1.5 pl-1">
                  {(canEditMember
                    ? responsibilitiesDraft
                    : selectedProfile.responsibilities
                  ).map((resp, idx) => (
                    <li
                      key={idx}
                      className="flex items-start justify-between gap-2 text-[13.5px] text-[#475569]"
                    >
                      <span className="flex items-start gap-2.5">
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#475569]" />
                        <span>{resp}</span>
                      </span>
                      {canEditMember && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDraftResponsibility(idx)}
                          className="p-0.5 text-[#94A3B8] hover:text-[#DC2626]"
                          title="Quitar"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {canEditMember && (
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newResp}
                    onChange={(e) => setNewResp(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddDraftResponsibility();
                      }
                    }}
                    placeholder="Agregar responsabilidad..."
                    className="ent-input h-8 flex-1 text-[12.5px]"
                  />
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    disabled={!newResp.trim()}
                    onClick={handleAddDraftResponsibility}
                  >
                    Añadir
                  </Button>
                </div>
              )}
            </div>

            {/* Horario */}
            <div className="space-y-2.5">
              <h4 className="text-[14px] font-bold text-[#0F172A]">Horario</h4>

              <button
                type="button"
                onClick={() => setScheduleEditorOpen((v) => !v)}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] font-medium text-[#0F172A] hover:border-[#CBD5E1] transition-colors"
              >
                <span className="flex items-center gap-2.5">
                  <Calendar className="h-4 w-4 text-[#475569]" strokeWidth={1.75} />
                  <span>
                    {formatWorkDaysSummary(
                      canEditMember ? workDaysDraft : selectedProfile.work_days
                    )}{' '}
                    | {canEditMember ? shiftStartDraft : selectedProfile.shift_start} –{' '}
                    {canEditMember ? shiftEndDraft : selectedProfile.shift_end}
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 text-[#64748B] transition-transform ${
                    scheduleEditorOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {scheduleEditorOpen && (
                <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 space-y-3">
                  <div className="grid grid-cols-7 gap-1.5">
                    {WORK_DAY_OPTIONS.map((day) => {
                      const daysSource = canEditMember
                        ? workDaysDraft
                        : selectedProfile.work_days;
                      const active = daysSource.includes(day.code);
                      return (
                        <button
                          key={day.code}
                          type="button"
                          disabled={!canEditMember}
                          onClick={() => {
                            setWorkDaysDraft((prev) =>
                              prev.includes(day.code)
                                ? prev.filter((d) => d !== day.code)
                                : [...prev, day.code]
                            );
                          }}
                          title={day.label}
                          className={`flex h-8 items-center justify-center rounded-lg border font-mono text-[11px] transition-colors disabled:cursor-default ${
                            active
                              ? 'border-[#2563EB] bg-[#2563EB] font-semibold text-[#FFFFFF]'
                              : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#64748B]'
                          }`}
                        >
                          {day.short}
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <FieldGroup label="Entrada">
                      <input
                        type="time"
                        value={canEditMember ? shiftStartDraft : selectedProfile.shift_start}
                        disabled={!canEditMember}
                        onChange={(e) => setShiftStartDraft(e.target.value)}
                        className="ent-input font-mono disabled:opacity-60"
                      />
                    </FieldGroup>
                    <FieldGroup label="Salida">
                      <input
                        type="time"
                        value={canEditMember ? shiftEndDraft : selectedProfile.shift_end}
                        disabled={!canEditMember}
                        onChange={(e) => setShiftEndDraft(e.target.value)}
                        className="ent-input font-mono disabled:opacity-60"
                      />
                    </FieldGroup>
                  </div>
                </div>
              )}
            </div>

            {/* Estado */}
            <div className="space-y-2">
              <h4 className="text-[14px] font-bold text-[#0F172A]">Estado</h4>
              <div className="flex items-center justify-between gap-3">
                {selectedProfile.is_active !== false ? (
                  <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50 px-3 py-1 text-[13px] font-semibold text-[#15803D]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#10B981]" />
                    Activo
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full bg-red-50 px-3 py-1 text-[13px] font-semibold text-[#DC2626]">
                    <span className="h-2.5 w-2.5 rounded-full bg-[#EF4444]" />
                    Suspendido
                  </span>
                )}

                {canSuspendOrDeleteMember && (
                  <Button
                    variant={selectedProfile.is_active !== false ? 'destructive' : 'primary'}
                    size="xs"
                    onClick={() =>
                      void toggleMemberStatus(
                        selectedProfile.id,
                        selectedProfile.is_active === false
                      )
                    }
                  >
                    {selectedProfile.is_active !== false ? 'Suspender' : 'Reactivar'}
                  </Button>
                )}
              </div>
            </div>

            {/* Confidential Reference Data (Jefe & Gerente only) */}
            {canViewSelectedSensitive && (
              <div className="border-t border-[#F1F5F9] pt-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h4 className="text-[13.5px] font-bold text-[#0F172A]">
                    Referencia y Contacto
                  </h4>
                  <span className="text-[11px] font-medium text-[#64748B]">
                    {selectedSupervisor
                      ? `Reporta a: ${selectedSupervisor.full_name}`
                      : 'Dirección General'}
                  </span>
                </div>

                {/* Habilidades */}
                <div className="space-y-2">
                  <p className="text-[12px] font-medium text-[#64748B]">
                    Habilidades ({selectedProfile.skills.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProfile.skills.map((skill) => (
                      <span
                        key={skill}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-0.5 text-[11.5px] text-[#334155]"
                      >
                        {skill}
                        {canEditMember && (
                          <button
                            type="button"
                            onClick={() => void handleRemoveSkill(skill)}
                            className="text-[#94A3B8] hover:text-[#DC2626]"
                            title="Quitar habilidad"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {canEditMember && (
                    <form onSubmit={(e) => void handleAddSkill(e)} className="flex gap-2">
                      <input
                        type="text"
                        value={newSkillDraft}
                        onChange={(e) => setNewSkillDraft(e.target.value)}
                        placeholder="Agregar habilidad..."
                        className="ent-input h-8 flex-1 text-[12.5px]"
                      />
                      <Button
                        type="submit"
                        variant="secondary"
                        size="xs"
                        disabled={!newSkillDraft.trim()}
                      >
                        + Añadir
                      </Button>
                    </form>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <FieldGroup label="Código interno">
                    <input
                      type="text"
                      value={empCodeDraft}
                      disabled={!canEditMember}
                      onChange={(e) => setEmpCodeDraft(e.target.value)}
                      placeholder="EMP-014"
                      className="ent-input font-mono disabled:opacity-60"
                    />
                  </FieldGroup>
                  <FieldGroup label="Documento ID">
                    <input
                      type="text"
                      value={docIdDraft}
                      disabled={!canEditMember}
                      onChange={(e) => setDocIdDraft(e.target.value)}
                      placeholder="DNI / ID"
                      className="ent-input font-mono disabled:opacity-60"
                    />
                  </FieldGroup>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <FieldGroup label="Teléfono">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={phoneDraft}
                        disabled={!canEditMember}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="+51 999 888 777"
                        className="ent-input font-mono flex-1 disabled:opacity-60"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyPhone(phoneDraft)}
                        disabled={!phoneDraft.trim()}
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:text-[#0F172A] disabled:opacity-40"
                        title="Copiar teléfono"
                      >
                        {copiedPhone ? (
                          <Check className="h-3.5 w-3.5 text-[#10B981]" />
                        ) : (
                          <Phone className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </FieldGroup>

                  <FieldGroup label="Ingreso">
                    <input
                      type="date"
                      value={hireDateDraft}
                      disabled={!canEditMember}
                      onChange={(e) => setHireDateDraft(e.target.value)}
                      className="ent-input font-mono disabled:opacity-60"
                    />
                  </FieldGroup>
                </div>

                <FieldGroup label="Contacto de emergencia">
                  <input
                    type="text"
                    value={emergencyDraft}
                    disabled={!canEditMember}
                    onChange={(e) => setEmergencyDraft(e.target.value)}
                    placeholder="Nombre y teléfono"
                    className="ent-input disabled:opacity-60"
                  />
                </FieldGroup>

                <FieldGroup label="Notas de jefatura (privadas)">
                  <textarea
                    rows={2}
                    value={notesDraft}
                    disabled={!canEditMember}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Observaciones operativas o certificaciones..."
                    className="ent-textarea resize-none disabled:opacity-60"
                  />
                </FieldGroup>
              </div>
            )}

            {memberSaveError && (
              <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] font-medium text-[#DC2626]">
                {memberSaveError}
              </div>
            )}

            {canSaveMemberChanges && (
              <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] pt-4">
                <Button
                  type="button"
                  variant="tertiary"
                  size="sm"
                  onClick={() => setSelectedProfileId(null)}
                  disabled={savingMember}
                >
                  Cerrar
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  loading={savingMember}
                  onClick={() => void handleSaveMemberChanges()}
                >
                  <Check className="h-3.5 w-3.5" />
                  Guardar cambios
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Department Modal */}
      <Modal
        open={deptModalOpen}
        onClose={() => setDeptModalOpen(false)}
        title={editingDept ? 'Editar departamento' : 'Nuevo departamento'}
        subtitle="Las jefaturas, horarios, tareas y canales se agrupan operativamente por departamento."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleSaveDept(e)} className="space-y-3.5">
          <FieldGroup label="Nombre del departamento" required>
            <input
              type="text"
              required
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Ej. Operaciones y Almacén"
              className="ent-input"
            />
          </FieldGroup>
          <FieldGroup label="Descripción">
            <textarea
              rows={2}
              value={deptDesc}
              onChange={(e) => setDeptDesc(e.target.value)}
              className="ent-textarea resize-none"
            />
          </FieldGroup>
          <div className="flex justify-end gap-2 border-t border-[#F1F5F9] pt-3.5">
            <Button variant="tertiary" onClick={() => setDeptModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingDept}>
              {editingDept ? 'Guardar cambios' : 'Crear departamento'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
