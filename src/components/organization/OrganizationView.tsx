import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Edit2,
  GitBranch,
  Minus,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import {
  buildHierarchyTree,
  computeJefePerformance,
  computeOperarioPerformance,
  formatValidationSpeed,
  OperarioPerformance,
} from '../../services/performanceService';
import {
  canEditMemberSchedule,
  canViewSensitiveDossier,
  DEFAULT_WORK_DAYS,
  getShiftStatus,
  ShiftFilterState,
  WORK_DAY_OPTIONS,
} from '../../services/teamService';
import { Department, OrgSection, UserProfile, UserRole } from '../../types/stre';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { KpiTile } from '../ui/KpiTile';
import { DataTable, DataTableColumn } from '../ui/DataTable';
import { Drawer } from '../ui/Drawer';
import { RoleBadge } from '../ui/StatusIndicator';
import { FieldGroup } from '../ui/FormControls';
import { Modal } from '../common/Modal';

const RBAC_MATRIX = [
  { module: 'Cabecera', action: 'Editar Visión de la empresa', gerente: true, jefe: false, operario: false },
  { module: 'Metas', action: 'Crear y editar metas (Gerente: todas · Jefe: su departamento)', gerente: true, jefe: true, operario: false },
  { module: 'Metas', action: 'Eliminar metas y desglose operativo con IA', gerente: true, jefe: false, operario: false },
  { module: 'Equipo', action: 'Registrar nuevos miembros, departamentos y activar/suspender cuentas', gerente: true, jefe: false, operario: false },
  { module: 'Equipo', action: 'Consultar y editar Ficha de Referencia, notas y horarios (según alcance)', gerente: true, jefe: true, operario: false },
  { module: 'Equipo', action: 'Consultar horario propio en modo lectura', gerente: true, jefe: true, operario: true },
  { module: 'Tareas', action: 'Crear, reasignar y eliminar tareas (alcance según área)', gerente: true, jefe: true, operario: false },
  { module: 'Tareas', action: 'Entregar tareas adjuntando mínimo 1 captura de evidencia', gerente: true, jefe: true, operario: true },
  { module: 'Tareas', action: 'Revisar evidencias, aprobar o devolver con observación obligatoria', gerente: true, jefe: true, operario: false },
  { module: 'Canales', action: 'Crear canales y agregar/quitar participantes', gerente: true, jefe: true, operario: false },
  { module: 'Canales', action: 'Participar en canales asignados con imágenes y etiquetas #T', gerente: true, jefe: true, operario: true },
];

const ShiftPresenceBadge: React.FC<{
  member: UserProfile;
  isOnline: boolean;
  compact?: boolean;
}> = ({ member, isOnline, compact = false }) => {
  const info = getShiftStatus(member, isOnline);
  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#303030] bg-[#141414] px-1.5 py-0.5 font-mono text-[10px] text-[#D4D4D4] whitespace-nowrap">
        <span
          className="h-1.5 w-1.5 shrink-0 rounded-full"
          style={{ backgroundColor: info.dotColor }}
        />
        <span>{info.presenceLabel}</span>
      </span>
      {!compact && (
        <span className="inline-flex items-center gap-1 rounded-[3px] border border-[#262626] bg-[#101010] px-1.5 py-0.5 font-mono text-[10px] text-[#A0A0A0] whitespace-nowrap">
          <Clock className="h-2.5 w-2.5 text-[#707070]" strokeWidth={1.5} />
          {info.shiftBadgeLabel}
        </span>
      )}
    </div>
  );
};

const OperarioTreeCard: React.FC<{
  stat: OperarioPerformance;
  isOnline: boolean;
  onSelect: () => void;
}> = ({ stat, isOnline, onSelect }) => {
  const tone =
    stat.complianceRate >= 75 ? '#5E9E76' : stat.complianceRate >= 45 ? '#C4934A' : '#C75B5B';
  const shiftInfo = getShiftStatus(stat.profile, isOnline);

  return (
    <div
      onClick={onSelect}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onSelect();
      }}
      className={`cursor-pointer rounded-[6px] border p-3 transition-colors space-y-2 ${
        stat.profile.is_active === false
          ? 'border-[#4D2626] bg-[#161111] opacity-75'
          : 'border-[#303030] bg-[#1A1A1A] hover:border-[#4A4A4A] hover:bg-[#1F1F1F]'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] text-[#707070]">
              {stat.profile.employee_code}
            </span>
            <span
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: shiftInfo.dotColor }}
              title={shiftInfo.presenceLabel}
            />
          </div>
          <p className="truncate text-[12.5px] font-semibold text-[#F5F5F5]">
            {stat.profile.full_name}
          </p>
          <p className="truncate text-[11px] text-[#A0A0A0]">{stat.profile.job_title}</p>
        </div>
        <span className="font-mono text-[13px] font-semibold text-[#FFFFFF] tabular-nums">
          {stat.complianceRate}%
        </span>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono text-[#A0A0A0]">
        <span>{shiftInfo.shiftBadgeLabel}</span>
        <span>{shiftInfo.presenceLabel}</span>
      </div>

      {stat.profile.skills.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {stat.profile.skills.slice(0, 3).map((sk, i) => (
            <span
              key={i}
              className="rounded-[2px] border border-[#2A2A2A] bg-[#121212] px-1.5 py-0.5 font-mono text-[9.5px] text-[#A0A0A0]"
            >
              {sk}
            </span>
          ))}
          {stat.profile.skills.length > 3 && (
            <span className="font-mono text-[9.5px] text-[#707070]">
              +{stat.profile.skills.length - 3}
            </span>
          )}
        </div>
      )}

      <div className="ent-progress-track">
        <div
          className="ent-progress-bar"
          style={{ width: `${stat.complianceRate}%`, backgroundColor: tone }}
        />
      </div>

      <div className="grid grid-cols-3 gap-2 border-t border-[#262626] pt-2 font-mono text-[10px]">
        <div>
          <span className="block text-[#707070]">A TIEMPO</span>
          <span className="text-[#F5F5F5]">
            {stat.onTimeRate}% ({stat.onTimeCompleted}/{stat.completed})
          </span>
        </div>
        <div>
          <span className="block text-[#707070]">1ª APROB.</span>
          <span className="text-[#5E9E76]">{stat.firstPassRate}%</span>
        </div>
        <div>
          <span className="block text-[#707070]">VAL / ATR</span>
          <span>
            <span className={stat.inValidation > 0 ? 'text-[#C4934A]' : 'text-[#A0A0A0]'}>
              {stat.inValidation}
            </span>
            <span className="text-[#606060]">/</span>
            <span className={stat.overdue > 0 ? 'text-[#C75B5B]' : 'text-[#A0A0A0]'}>
              {stat.overdue}
            </span>
          </span>
        </div>
      </div>
    </div>
  );
};

export const OrganizationView: React.FC = () => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const onlineUserIds = useStreStore((s) => s.onlineUserIds);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const orgSection = useStreStore((s) => s.orgSection);
  const setOrgSection = useStreStore((s) => s.setOrgSection);

  const createDepartment = useStreStore((s) => s.createDepartment);
  const updateDepartment = useStreStore((s) => s.updateDepartment);
  const deleteDepartment = useStreStore((s) => s.deleteDepartment);
  const createTeamMember = useStreStore((s) => s.createTeamMember);
  const updateMemberProfile = useStreStore((s) => s.updateMemberProfile);
  const updateMemberSchedule = useStreStore((s) => s.updateMemberSchedule);
  const toggleMemberStatus = useStreStore((s) => s.toggleMemberStatus);
  const deleteProfile = useStreStore((s) => s.deleteProfile);

  const isGerente = currentProfile?.role === 'gerente';
  const isJefe = currentProfile?.role === 'jefe';
  const isOperario = currentProfile?.role === 'operario';

  // Quick Header Filters
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [shiftFilter, setShiftFilter] = useState<'all' | ShiftFilterState>('all');

  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);

  // Drawer editable drafts for Schedule & Dossier
  const [workDaysDraft, setWorkDaysDraft] = useState<string[]>(DEFAULT_WORK_DAYS);
  const [shiftStartDraft, setShiftStartDraft] = useState('08:00');
  const [shiftEndDraft, setShiftEndDraft] = useState('17:00');
  const [savingSchedule, setSavingSchedule] = useState(false);

  const [empCodeDraft, setEmpCodeDraft] = useState('');
  const [phoneDraft, setPhoneDraft] = useState('');
  const [docIdDraft, setDocIdDraft] = useState('');
  const [hireDateDraft, setHireDateDraft] = useState('');
  const [emergencyDraft, setEmergencyDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [newSkillDraft, setNewSkillDraft] = useState('');
  const [newResp, setNewResp] = useState('');
  const [savingDossier, setSavingDossier] = useState(false);

  // "+ Nuevo Miembro" Modal (Gerente only)
  const [newMemberOpen, setNewMemberOpen] = useState(false);
  const [nmFullName, setNmFullName] = useState('');
  const [nmEmail, setNmEmail] = useState('');
  const [nmCode, setNmCode] = useState('');
  const [nmJobTitle, setNmJobTitle] = useState('');
  const [nmRole, setNmRole] = useState<UserRole>('operario');
  const [nmDeptId, setNmDeptId] = useState('');
  const [nmReportsTo, setNmReportsTo] = useState('');
  const [nmPhone, setNmPhone] = useState('');
  const [nmDocId, setNmDocId] = useState('');
  const [nmEmergency, setNmEmergency] = useState('');
  const [nmSkillsInput, setNmSkillsInput] = useState('');
  const [nmWorkDays, setNmWorkDays] = useState<string[]>(DEFAULT_WORK_DAYS);
  const [nmShiftStart, setNmShiftStart] = useState('08:00');
  const [nmShiftEnd, setNmShiftEnd] = useState('17:00');
  const [savingNewMember, setSavingNewMember] = useState(false);
  const [newMemberError, setNewMemberError] = useState('');

  // Department Modal
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptDesc, setDeptDesc] = useState('');
  const [savingDept, setSavingDept] = useState(false);

  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);
  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const deptMap = useMemo(() => new Map(departments.map((d) => [d.id, d])), [departments]);
  const selectedProfile = selectedProfileId ? profileMap.get(selectedProfileId) ?? null : null;

  // Synchronize Drawer drafts when a profile is selected
  useEffect(() => {
    if (!selectedProfile) return;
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
  }, [selectedProfile]);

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
      const hay = `${p.full_name} ${p.job_title} ${p.employee_code} ${p.role} ${dept} ${skillsText}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  };

  const filteredProfiles = useMemo(() => {
    const base =
      isOperario && currentProfile
        ? profiles.filter(
            (p) => p.id === currentProfile.id || p.id === currentProfile.reports_to
          )
        : isJefe && currentProfile
          ? profiles.filter(
              (p) =>
                p.id === currentProfile.id ||
                p.department_id === currentProfile.department_id ||
                p.reports_to === currentProfile.id ||
                p.role === 'gerente'
            )
          : profiles;

    return base.filter(matchesQuickFilters);
  }, [profiles, isOperario, isJefe, currentProfile, deptFilter, shiftFilter, search, onlineSet, deptMap]);

  const personalPerf = useMemo(
    () =>
      currentProfile
        ? computeOperarioPerformance(currentProfile, tasks, departments, profiles)
        : null,
    [currentProfile, tasks, departments, profiles]
  );

  const jefePerf = useMemo(
    () =>
      currentProfile && isJefe
        ? computeJefePerformance(currentProfile, profiles, tasks, departments)
        : null,
    [currentProfile, isJefe, profiles, tasks, departments]
  );

  const hierarchyTree = useMemo(
    () => (isGerente ? buildHierarchyTree(profiles, tasks, departments) : null),
    [isGerente, profiles, tasks, departments]
  );

  const openNewMemberModal = () => {
    const nextNum = String(profiles.length + 1).padStart(3, '0');
    setNmFullName('');
    setNmEmail('');
    setNmCode(`EMP-${nextNum}`);
    setNmJobTitle('');
    setNmRole('operario');
    setNmDeptId(departments[0]?.id ?? '');
    setNmReportsTo(currentProfile?.id ?? '');
    setNmPhone('');
    setNmDocId('');
    setNmEmergency('');
    setNmSkillsInput('');
    setNmWorkDays(DEFAULT_WORK_DAYS);
    setNmShiftStart('08:00');
    setNmShiftEnd('17:00');
    setNewMemberError('');
    setNewMemberOpen(true);
  };

  const handleCreateNewMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nmFullName.trim() || !nmJobTitle.trim()) {
      setNewMemberError('Completa el nombre completo y el cargo del colaborador.');
      return;
    }
    setSavingNewMember(true);
    setNewMemberError('');
    try {
      const skills = nmSkillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const created = await createTeamMember({
        full_name: nmFullName,
        email: nmEmail,
        employee_code: nmCode || `EMP-${String(profiles.length + 1).padStart(3, '0')}`,
        job_title: nmJobTitle,
        role: nmRole,
        department_id: nmDeptId || null,
        reports_to: nmReportsTo || null,
        phone: nmPhone,
        document_id: nmDocId,
        emergency_contact: nmEmergency,
        hire_date: new Date().toISOString().slice(0, 10),
        skills,
        work_days: nmWorkDays,
        shift_start: nmShiftStart,
        shift_end: nmShiftEnd,
      });
      setNewMemberOpen(false);
      setSelectedProfileId(created.id);
    } catch (err) {
      setNewMemberError(
        err instanceof Error ? err.message : 'No se pudo registrar el colaborador.'
      );
    } finally {
      setSavingNewMember(false);
    }
  };

  const handleSaveSchedule = async () => {
    if (!selectedProfile) return;
    setSavingSchedule(true);
    try {
      await updateMemberSchedule(selectedProfile.id, {
        work_days: workDaysDraft,
        shift_start: shiftStartDraft,
        shift_end: shiftEndDraft,
      });
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSaveDossier = async () => {
    if (!selectedProfile) return;
    setSavingDossier(true);
    try {
      await updateMemberProfile(selectedProfile.id, {
        employee_code: empCodeDraft.trim(),
        phone: phoneDraft.trim(),
        document_id: docIdDraft.trim(),
        hire_date: hireDateDraft || null,
        emergency_contact: emergencyDraft.trim(),
        manager_notes: notesDraft.trim(),
      });
    } finally {
      setSavingDossier(false);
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
    await updateMemberProfile(selectedProfile.id, {
      skills: [...selectedProfile.skills, clean],
    });
    setNewSkillDraft('');
  };

  const handleRemoveSkill = async (skill: string) => {
    if (!selectedProfile) return;
    await updateMemberProfile(selectedProfile.id, {
      skills: selectedProfile.skills.filter((s) => s !== skill),
    });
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

  const profileColumns: DataTableColumn<UserProfile>[] = [
    {
      key: 'code',
      header: 'Código',
      widthClass: 'w-24 whitespace-nowrap',
      render: (p) => (
        <span className="font-mono text-[11px] text-[#A0A0A0]">{p.employee_code}</span>
      ),
    },
    {
      key: 'name',
      header: 'Colaborador',
      sortable: true,
      sortAccessor: (p) => p.full_name,
      render: (p) => (
        <div className="min-w-[170px]">
          <div className="flex items-center gap-2">
            <span className="font-medium text-[#F5F5F5]">{p.full_name}</span>
            {p.id === currentProfile?.id && (
              <span className="rounded-[2px] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#0A0A0A]">
                TÚ
              </span>
            )}
            {p.is_active === false && (
              <span className="rounded-[2px] border border-[#4D2626] bg-[#1E1313] px-1.5 py-0.5 font-mono text-[9.5px] text-[#C75B5B]">
                SUSPENDIDO
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#707070]">{p.job_title}</p>
        </div>
      ),
    },
    {
      key: 'dept',
      header: 'Departamento',
      sortable: true,
      sortAccessor: (p) => (p.department_id ? deptMap.get(p.department_id)?.name ?? '' : ''),
      render: (p) => (
        <span className="text-[#A0A0A0] whitespace-nowrap">
          {p.department_id ? deptMap.get(p.department_id)?.name ?? '—' : 'General'}
        </span>
      ),
    },
    {
      key: 'shift',
      header: 'Estado y Turno',
      render: (p) => <ShiftPresenceBadge member={p} isOnline={onlineSet.has(p.id)} />,
    },
    {
      key: 'skills',
      header: 'Habilidades',
      render: (p) =>
        p.skills.length === 0 ? (
          <span className="text-[11px] text-[#606060]">—</span>
        ) : (
          <div className="flex flex-wrap gap-1 max-w-[200px]">
            {p.skills.slice(0, 3).map((sk, i) => (
              <span
                key={i}
                className="rounded-[2px] border border-[#303030] bg-[#141414] px-1.5 py-0.5 font-mono text-[10px] text-[#D4D4D4]"
              >
                {sk}
              </span>
            ))}
            {p.skills.length > 3 && (
              <span className="font-mono text-[10px] text-[#707070]">+{p.skills.length - 3}</span>
            )}
          </div>
        ),
    },
    {
      key: 'role',
      header: 'Rol',
      sortable: true,
      sortAccessor: (p) => p.role,
      render: (p) => <RoleBadge role={p.role} />,
    },
  ];

  const deptColumns: DataTableColumn<Department>[] = [
    {
      key: 'name',
      header: 'Departamento',
      sortable: true,
      sortAccessor: (d) => d.name,
      render: (d) => <span className="font-medium text-[#F5F5F5]">{d.name}</span>,
    },
    {
      key: 'desc',
      header: 'Descripción',
      render: (d) => <span className="text-[#A0A0A0]">{d.description || '—'}</span>,
    },
    {
      key: 'members',
      header: 'Integrantes',
      align: 'center',
      render: (d) => (
        <span className="font-mono text-[11.5px] text-[#D4D4D4]">
          {profiles.filter((p) => p.department_id === d.id).length}
        </span>
      ),
    },
    ...(isGerente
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
                  className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#A0A0A0] hover:bg-[#2A2A2A] hover:text-[#FFFFFF]"
                  title="Editar departamento"
                >
                  <Edit2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
                <button
                  type="button"
                  onClick={() => void deleteDepartment(d)}
                  className="flex h-7 w-7 items-center justify-center rounded-[4px] text-[#A0A0A0] hover:bg-[#261616] hover:text-[#C75B5B]"
                  title="Eliminar departamento"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              </div>
            ),
          },
        ]
      : []),
  ];

  const sectionLabel: Record<OrgSection, string> = {
    hierarchy: 'Cadena de Mando, Horarios y Desempeño',
    structure: 'Directorio y Fichas de Personal',
    departments: 'Departamentos',
    matrix: 'Permisos por Rol',
  };

  const tabs: { id: OrgSection; label: string }[] = isOperario
    ? [
        { id: 'hierarchy', label: 'Mi Ficha y Horario' },
        { id: 'matrix', label: 'Permisos' },
      ]
    : [
        { id: 'hierarchy', label: 'Jerarquía' },
        { id: 'structure', label: 'Directorio' },
        { id: 'departments', label: 'Departamentos' },
        { id: 'matrix', label: 'Permisos' },
      ];

  const canViewSelectedSensitive = selectedProfile
    ? canViewSensitiveDossier(currentProfile, selectedProfile)
    : false;
  const canEditSelectedSchedule = selectedProfile
    ? canEditMemberSchedule(currentProfile, selectedProfile)
    : false;
  const selectedSupervisor = selectedProfile?.reports_to
    ? profileMap.get(selectedProfile.reports_to) ?? null
    : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sub-Header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[#242424] bg-[#0F0F0F] px-5">
        <div className="flex items-center gap-2 text-[12px] min-w-0">
          <span className="text-[#707070]">Equipo</span>
          <span className="text-[#404040]">/</span>
          <h1 className="font-semibold text-[#F5F5F5] truncate">{sectionLabel[orgSection]}</h1>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="flex items-center rounded-[4px] border border-[#303030] bg-[#141414] p-0.5">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOrgSection(tab.id)}
                className={`h-6 rounded-[3px] px-2.5 text-[11.5px] font-medium transition-colors ${
                  orgSection === tab.id
                    ? 'bg-[#242424] text-[#FFFFFF]'
                    : 'text-[#A0A0A0] hover:text-[#F5F5F5]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isGerente && orgSection === 'departments' && (
            <Button variant="primary" size="xs" onClick={openNewDept}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              Nuevo departamento
            </Button>
          )}

          {isGerente && (orgSection === 'hierarchy' || orgSection === 'structure') && (
            <Button variant="primary" size="xs" onClick={openNewMemberModal}>
              <UserPlus className="h-3.5 w-3.5" strokeWidth={1.5} />
              + Nuevo Miembro
            </Button>
          )}
        </div>
      </div>

      {/* Main Workspace */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4">
        {!isOperario && (
          <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
            <KpiTile
              label="Personal activo"
              value={profiles.filter((p) => p.is_active !== false).length}
              subtext={`${profiles.length} registrados`}
            />
            <KpiTile
              label="En línea ahora"
              value={profiles.filter((p) => onlineSet.has(p.id)).length}
              subtext="Conectados en tiempo real"
              tone="ok"
            />
            <KpiTile
              label="En turno laboral"
              value={
                profiles.filter((p) => getShiftStatus(p, onlineSet.has(p.id)).inShift).length
              }
              subtext="Según horario asignado"
            />
            <KpiTile label="Departamentos" value={departments.length} subtext="Áreas operativas" />
          </div>
        )}

        {/* Quick Filters Bar for Hierarchy & Directory */}
        {!isOperario && (orgSection === 'hierarchy' || orgSection === 'structure') && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[6px] border border-[#303030] bg-[#141414] p-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative w-64">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#707070]"
                  strokeWidth={1.5}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nombre, código o habilidad..."
                  className="ent-input pl-8"
                />
              </div>

              <select
                value={deptFilter}
                onChange={(e) => setDeptFilter(e.target.value)}
                className="ent-input w-auto"
                aria-label="Filtrar por departamento"
              >
                <option value="all">Departamento: Todos</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>

              <select
                value={shiftFilter}
                onChange={(e) => setShiftFilter(e.target.value as 'all' | ShiftFilterState)}
                className="ent-input w-auto"
                aria-label="Filtrar por estado de horario"
              >
                <option value="all">Estado: Todos</option>
                <option value="en_linea">En línea</option>
                <option value="en_turno_sin_conexion">En turno sin conexión</option>
                <option value="fuera_de_horario">Fuera de horario</option>
              </select>

              {(search || deptFilter !== 'all' || shiftFilter !== 'all') && (
                <Button
                  variant="tertiary"
                  size="xs"
                  onClick={() => {
                    setSearch('');
                    setDeptFilter('all');
                    setShiftFilter('all');
                  }}
                >
                  <X className="h-3 w-3" />
                  Limpiar
                </Button>
              )}
            </div>

            {isGerente && company && (
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-[#707070]">ID Empresa:</span>
                <code className="rounded-[3px] border border-[#2A2A2A] bg-[#0D0D0D] px-2 py-0.5 font-mono text-[10.5px] text-[#D4D4D4]">
                  {company.id.slice(0, 8)}...
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyInviteId()}
                  className="inline-flex items-center gap-1 text-[#A0A0A0] hover:text-[#FFFFFF]"
                >
                  {copiedId ? (
                    <Check className="h-3 w-3 text-[#5E9E76]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  {copiedId ? 'Copiado' : 'Copiar UUID'}
                </button>
              </div>
            )}
          </div>
        )}

        {/* ================================================================
            SECTION 1: HIERARCHICAL TREE & SCALED PERFORMANCE METRICS
            ================================================================ */}
        {orgSection === 'hierarchy' && (
          <div className="space-y-4">
            {/* OPERARIO: Solo su propia ficha, horario en modo lectura y barra de rendimiento */}
            {isOperario && currentProfile && personalPerf && (
              <div className="space-y-4">
                <Card
                  title="Mi ficha operativa y horario asignado"
                  meta={`${currentProfile.employee_code} · ${personalPerf.departmentName}`}
                  actions={
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => setSelectedProfileId(currentProfile.id)}
                    >
                      Ver detalle de mi horario
                    </Button>
                  }
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-[14px] font-semibold text-[#FFFFFF]">
                          {currentProfile.full_name}
                        </p>
                        <p className="text-[12px] text-[#A0A0A0]">
                          {currentProfile.job_title}
                          {personalPerf.supervisorName
                            ? ` · Reporta a: ${personalPerf.supervisorName}`
                            : ''}
                        </p>
                      </div>
                      <ShiftPresenceBadge
                        member={currentProfile}
                        isOnline={onlineSet.has(currentProfile.id)}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 border-t border-[#262626] pt-3">
                      <span className="mr-2 font-mono text-[10.5px] uppercase text-[#707070]">
                        DÍAS LABORABLES:
                      </span>
                      {WORK_DAY_OPTIONS.map((d) => {
                        const active = currentProfile.work_days.includes(d.code);
                        return (
                          <span
                            key={d.code}
                            className={`flex h-6 w-6 items-center justify-center rounded-[3px] border font-mono text-[10.5px] ${
                              active
                                ? 'border-[#FFFFFF] bg-[#202020] font-semibold text-[#FFFFFF]'
                                : 'border-[#262626] bg-[#101010] text-[#555555]'
                            }`}
                          >
                            {d.short}
                          </span>
                        );
                      })}
                      <span className="ml-2 font-mono text-[11.5px] text-[#D4D4D4]">
                        {currentProfile.shift_start} - {currentProfile.shift_end}
                      </span>
                    </div>

                    <div className="space-y-1.5 border-t border-[#262626] pt-3">
                      <div className="flex items-baseline justify-between font-mono text-[12px]">
                        <span className="text-[#FFFFFF] font-semibold">
                          {personalPerf.complianceRate}% cumplimiento personal
                        </span>
                        <span className="text-[#A0A0A0]">
                          {personalPerf.completed} completadas ·{' '}
                          {personalPerf.pendingOrInProgress + personalPerf.inValidation} pendientes
                        </span>
                      </div>
                      <div className="ent-progress-track h-2">
                        <div
                          className="ent-progress-bar h-2"
                          style={{
                            width: `${personalPerf.complianceRate}%`,
                            backgroundColor:
                              personalPerf.complianceRate >= 75
                                ? '#5E9E76'
                                : personalPerf.complianceRate >= 45
                                  ? '#C4934A'
                                  : '#C75B5B',
                          }}
                        />
                      </div>
                    </div>
                  </div>
                </Card>
              </div>
            )}

            {/* JEFE: Su departamento + operarios bajo su cargo */}
            {isJefe && jefePerf && (
              <div className="space-y-4">
                <Card
                  title={`Jefatura · ${jefePerf.profile.full_name} (${jefePerf.profile.employee_code})`}
                  meta={`${jefePerf.departmentName} · Eficiencia ${jefePerf.areaEfficiencyRate}%`}
                  actions={
                    <ShiftPresenceBadge
                      member={jefePerf.profile}
                      isOnline={onlineSet.has(jefePerf.profile.id)}
                    />
                  }
                >
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 font-mono text-[11.5px]">
                    <div className="rounded-[4px] border border-[#262626] bg-[#141414] px-3 py-2">
                      <span className="block text-[10px] uppercase text-[#707070]">Eficiencia área</span>
                      <span className="mt-1 block text-[15px] font-semibold text-[#FFFFFF]">
                        {jefePerf.areaEfficiencyRate}%
                      </span>
                    </div>
                    <div className="rounded-[4px] border border-[#262626] bg-[#141414] px-3 py-2">
                      <span className="block text-[10px] uppercase text-[#707070]">Vel. validación</span>
                      <span className="mt-1 block text-[15px] font-semibold text-[#FFFFFF]">
                        {formatValidationSpeed(jefePerf.avgValidationHours)}
                      </span>
                    </div>
                    <div className="rounded-[4px] border border-[#262626] bg-[#141414] px-3 py-2">
                      <span className="block text-[10px] uppercase text-[#707070]">En validación</span>
                      <span className="mt-1 block text-[15px] font-semibold text-[#C4934A]">
                        {jefePerf.pendingValidations}
                      </span>
                    </div>
                    <div className="rounded-[4px] border border-[#262626] bg-[#141414] px-3 py-2">
                      <span className="block text-[10px] uppercase text-[#707070]">Operarios a cargo</span>
                      <span className="mt-1 block text-[15px] font-semibold text-[#FFFFFF]">
                        {jefePerf.teamSize}
                      </span>
                    </div>
                  </div>
                </Card>

                <div className="space-y-2.5">
                  <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#707070]">
                    Operarios bajo tu cargo (haz clic para abrir Ficha y Horario)
                  </p>
                  {jefePerf.subordinates.filter((s) => matchesQuickFilters(s.profile)).length ===
                  0 ? (
                    <div className="rounded-[6px] border border-dashed border-[#303030] p-6 text-center text-[12px] text-[#707070]">
                      Sin operarios que coincidan con el filtro actual.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
                      {jefePerf.subordinates
                        .filter((s) => matchesQuickFilters(s.profile))
                        .map((sub) => (
                          <OperarioTreeCard
                            key={sub.profile.id}
                            stat={sub}
                            isOnline={onlineSet.has(sub.profile.id)}
                            onSelect={() => setSelectedProfileId(sub.profile.id)}
                          />
                        ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* GERENTE: Árbol Jerárquico Completo */}
            {isGerente && hierarchyTree && (
              <div className="space-y-4">
                {/* Nivel 1: Gerencia */}
                <div className="rounded-[6px] border border-[#303030] bg-[#141414] p-4 space-y-3">
                  <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#A0A0A0]">
                    <GitBranch className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Nivel 1 · Dirección General ({hierarchyTree.gerentes.length})
                  </div>
                  <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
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
                          className="cursor-pointer rounded-[6px] border border-[#404040] bg-[#1A1A1A] p-3 hover:border-[#FFFFFF] transition-colors space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <span className="font-mono text-[10px] text-[#707070]">
                                {g.employee_code}
                              </span>
                              <p className="text-[13px] font-semibold text-[#FFFFFF]">
                                {g.full_name}
                              </p>
                            </div>
                            <RoleBadge role="gerente" />
                          </div>
                          <p className="text-[11.5px] text-[#A0A0A0]">{g.job_title}</p>
                          <ShiftPresenceBadge member={g} isOnline={onlineSet.has(g.id)} />
                        </div>
                      ))}
                  </div>
                </div>

                {/* Nivel 2 y 3: Jefes -> Operarios */}
                {hierarchyTree.jefes.length > 0 && (
                  <div className="space-y-3 pl-3 border-l border-[#303030]">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#707070]">
                      Nivel 2 y 3 · Jefaturas de Área y Operarios (clic en cualquier tarjeta para abrir Ficha y Horario)
                    </p>
                    {hierarchyTree.jefes.map((jefe) => {
                      const visibleSubs = jefe.subordinates.filter((s) =>
                        matchesQuickFilters(s.profile)
                      );
                      const showJefeCard =
                        matchesQuickFilters(jefe.profile) || visibleSubs.length > 0;
                      if (!showJefeCard) return null;

                      return (
                        <div
                          key={jefe.profile.id}
                          className="rounded-[6px] border border-[#303030] bg-[#141414] p-4 space-y-3"
                        >
                          <div
                            onClick={() => setSelectedProfileId(jefe.profile.id)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ')
                                setSelectedProfileId(jefe.profile.id);
                            }}
                            className="flex flex-wrap items-center justify-between gap-3 cursor-pointer"
                          >
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-[10.5px] text-[#707070]">
                                  {jefe.profile.employee_code}
                                </span>
                                <span className="text-[13.5px] font-semibold text-[#FFFFFF]">
                                  {jefe.profile.full_name}
                                </span>
                                <RoleBadge role="jefe" />
                                <ShiftPresenceBadge
                                  member={jefe.profile}
                                  isOnline={onlineSet.has(jefe.profile.id)}
                                />
                              </div>
                              <p className="text-[11.5px] text-[#A0A0A0]">
                                {jefe.profile.job_title} · {jefe.departmentName}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px]">
                              <div>
                                <span className="text-[#707070]">EFICIENCIA ÁREA </span>
                                <span className="font-semibold text-[#FFFFFF]">
                                  {jefe.areaEfficiencyRate}%
                                </span>
                              </div>
                              <div>
                                <span className="text-[#707070]">VEL. VALIDACIÓN </span>
                                <span className="text-[#D4D4D4]">
                                  {formatValidationSpeed(jefe.avgValidationHours)}
                                </span>
                              </div>
                              <div>
                                <span className="text-[#707070]">EN COLA </span>
                                <span
                                  className={
                                    jefe.pendingValidations > 0
                                      ? 'text-[#C4934A]'
                                      : 'text-[#5E9E76]'
                                  }
                                >
                                  {jefe.pendingValidations}
                                </span>
                              </div>
                            </div>
                          </div>

                          {visibleSubs.length > 0 ? (
                            <div className="border-t border-[#242424] pt-3 pl-3 border-l border-[#2A2A2A] grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                              {visibleSubs.map((op) => (
                                <OperarioTreeCard
                                  key={op.profile.id}
                                  stat={op}
                                  isOnline={onlineSet.has(op.profile.id)}
                                  onSelect={() => setSelectedProfileId(op.profile.id)}
                                />
                              ))}
                            </div>
                          ) : (
                            <p className="border-t border-[#242424] pt-2.5 text-[11.5px] text-[#707070]">
                              Sin operarios bajo esta jefatura con el filtro actual.
                            </p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {hierarchyTree.unassignedOperarios.filter((s) => matchesQuickFilters(s.profile))
                  .length > 0 && (
                  <div className="rounded-[6px] border border-[#303030] bg-[#141414] p-4 space-y-3">
                    <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#707070]">
                      Operarios con reporte directo a Gerencia
                    </p>
                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-3">
                      {hierarchyTree.unassignedOperarios
                        .filter((s) => matchesQuickFilters(s.profile))
                        .map((op) => (
                          <OperarioTreeCard
                            key={op.profile.id}
                            stat={op}
                            isOnline={onlineSet.has(op.profile.id)}
                            onSelect={() => setSelectedProfileId(op.profile.id)}
                          />
                        ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* SECTION 2: DIRECTORY TABLE */}
        {orgSection === 'structure' && (
          <DataTable
            data={filteredProfiles}
            columns={profileColumns}
            selectedRowId={selectedProfileId}
            onRowClick={(p) => setSelectedProfileId(p.id)}
            pageSize={12}
            emptyTitle="Sin colaboradores coincidentes"
            emptyDescription="Ajusta los filtros de departamento, estado de horario o habilidad."
          />
        )}

        {/* SECTION 3: DEPARTMENTS */}
        {orgSection === 'departments' && (
          <DataTable
            data={departments}
            columns={deptColumns}
            pageSize={12}
            emptyTitle="Sin departamentos creados"
            emptyDescription="Crea las áreas de la empresa para segmentar metas, horarios y canales."
          />
        )}

        {/* SECTION 4: RBAC PERMISSIONS MATRIX */}
        {orgSection === 'matrix' && (
          <div className="overflow-hidden rounded-[6px] border border-[#303030] bg-[#1A1A1A]">
            <table className="w-full border-collapse text-left">
              <thead className="border-b border-[#303030] bg-[#141414]">
                <tr className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#8A8A8A]">
                  <th className="px-4 py-2.5">Vista</th>
                  <th className="px-4 py-2.5">Permiso / Acción</th>
                  <th
                    className={`px-4 py-2.5 text-center ${
                      currentProfile?.role === 'gerente' ? 'text-[#FFFFFF] bg-[#202020]' : ''
                    }`}
                  >
                    Gerente
                  </th>
                  <th
                    className={`px-4 py-2.5 text-center ${
                      currentProfile?.role === 'jefe' ? 'text-[#FFFFFF] bg-[#202020]' : ''
                    }`}
                  >
                    Jefe de Área
                  </th>
                  <th
                    className={`px-4 py-2.5 text-center ${
                      currentProfile?.role === 'operario' ? 'text-[#FFFFFF] bg-[#202020]' : ''
                    }`}
                  >
                    Operario
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#242424] text-[12.5px]">
                {RBAC_MATRIX.map((row, idx) => (
                  <tr key={idx} className="hover:bg-[#202020]">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-[#A0A0A0]">
                      {row.module}
                    </td>
                    <td className="px-4 py-2.5 text-[#F5F5F5]">{row.action}</td>
                    {(
                      [
                        { allowed: row.gerente, role: 'gerente' },
                        { allowed: row.jefe, role: 'jefe' },
                        { allowed: row.operario, role: 'operario' },
                      ] as const
                    ).map((cell) => (
                      <td
                        key={cell.role}
                        className={`px-4 py-2.5 text-center ${
                          currentProfile?.role === cell.role ? 'bg-[#202020]' : ''
                        }`}
                      >
                        {cell.allowed ? (
                          <Check className="mx-auto h-4 w-4 text-[#5E9E76]" strokeWidth={1.75} />
                        ) : (
                          <Minus className="mx-auto h-3.5 w-3.5 text-[#484848]" strokeWidth={1.5} />
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ====================================================================
          DRAWER LATERAL: "FICHA DEL COLABORADOR" (Horario, Referencia y Acceso)
          ==================================================================== */}
      <Drawer
        open={Boolean(selectedProfile)}
        onClose={() => setSelectedProfileId(null)}
        code={
          selectedProfile
            ? `${selectedProfile.employee_code} · FICHA DEL COLABORADOR`
            : undefined
        }
        title={selectedProfile?.full_name ?? ''}
        subtitle={
          selectedProfile
            ? `${selectedProfile.job_title} · ${
                selectedProfile.department_id
                  ? deptMap.get(selectedProfile.department_id)?.name ?? 'General'
                  : 'General'
              }`
            : undefined
        }
        widthClass="max-w-[540px]"
        headerActions={
          isGerente && selectedProfile && selectedProfile.id !== currentProfile?.id ? (
            <Button
              variant="destructive"
              size="xs"
              onClick={() => {
                void deleteProfile(selectedProfile).then(() => setSelectedProfileId(null));
              }}
            >
              <Trash2 className="h-3 w-3" />
              Remover
            </Button>
          ) : undefined
        }
      >
        {selectedProfile && (
          <div className="space-y-4">
            {/* 1. Cabecera de Estado, Turno y Jefe Directo */}
            <div className="rounded-[6px] border border-[#303030] bg-[#1A1A1A] p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <RoleBadge role={selectedProfile.role} />
                <ShiftPresenceBadge
                  member={selectedProfile}
                  isOnline={onlineSet.has(selectedProfile.id)}
                />
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-[#262626] pt-2.5 text-[11.5px]">
                <div>
                  <span className="block text-[10px] uppercase text-[#707070]">Código interno</span>
                  <span className="font-mono text-[#F5F5F5]">{selectedProfile.employee_code}</span>
                </div>
                <div>
                  <span className="block text-[10px] uppercase text-[#707070]">Jefe directo</span>
                  <span className="text-[#F5F5F5]">
                    {selectedSupervisor
                      ? `${selectedSupervisor.full_name} (${selectedSupervisor.job_title})`
                      : 'Dirección General'}
                  </span>
                </div>
              </div>
            </div>

            {/* 2. Sección Horario de Trabajo (L M X J V S D + shift_start / shift_end) */}
            <div className="rounded-[6px] border border-[#303030] bg-[#1A1A1A] p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F5F5F5]">
                  Horario de Trabajo
                </span>
                <span className="font-mono text-[10.5px] text-[#A0A0A0]">
                  {canEditSelectedSchedule ? 'EDITABLE' : 'SOLO LECTURA'}
                </span>
              </div>

              <div>
                <p className="mb-1.5 text-[11px] text-[#A0A0A0]">Días laborables</p>
                <div className="grid grid-cols-7 gap-1.5">
                  {WORK_DAY_OPTIONS.map((day) => {
                    const active = workDaysDraft.includes(day.code);
                    return (
                      <button
                        key={day.code}
                        type="button"
                        disabled={!canEditSelectedSchedule}
                        onClick={() => {
                          setWorkDaysDraft((prev) =>
                            prev.includes(day.code)
                              ? prev.filter((d) => d !== day.code)
                              : [...prev, day.code]
                          );
                        }}
                        title={day.label}
                        className={`flex h-8 flex-col items-center justify-center rounded-[4px] border font-mono text-[11px] transition-colors disabled:cursor-default ${
                          active
                            ? 'border-[#FFFFFF] bg-[#FFFFFF] font-semibold text-[#0A0A0A]'
                            : 'border-[#303030] bg-[#101010] text-[#707070] hover:border-[#484848]'
                        }`}
                      >
                        {day.short}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <FieldGroup label="Hora de entrada">
                  <input
                    type="time"
                    value={shiftStartDraft}
                    disabled={!canEditSelectedSchedule}
                    onChange={(e) => setShiftStartDraft(e.target.value)}
                    className="ent-input font-mono disabled:opacity-60"
                  />
                </FieldGroup>
                <FieldGroup label="Hora de salida">
                  <input
                    type="time"
                    value={shiftEndDraft}
                    disabled={!canEditSelectedSchedule}
                    onChange={(e) => setShiftEndDraft(e.target.value)}
                    className="ent-input font-mono disabled:opacity-60"
                  />
                </FieldGroup>
              </div>

              {canEditSelectedSchedule && (
                <div className="flex justify-end border-t border-[#262626] pt-2.5">
                  <Button
                    variant="primary"
                    size="xs"
                    loading={savingSchedule}
                    onClick={() => void handleSaveSchedule()}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Guardar horario
                  </Button>
                </div>
              )}
            </div>

            {/* 3. Sección Información de Referencia (Solo visible para Jefe de su área y Gerente) */}
            {canViewSelectedSensitive && (
              <div className="rounded-[6px] border border-[#303030] bg-[#1A1A1A] p-3.5 space-y-3.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F5F5F5]">
                    Información de Referencia (Confidencial)
                  </span>
                  <span className="font-mono text-[10px] text-[#707070]">JEFE / GERENTE</span>
                </div>

                {/* Habilidades / Competencias */}
                <div className="space-y-2">
                  <p className="text-[11px] text-[#A0A0A0]">
                    Habilidades y certificaciones ({selectedProfile.skills.length})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProfile.skills.length === 0 ? (
                      <span className="text-[11.5px] text-[#707070]">
                        Sin habilidades registradas.
                      </span>
                    ) : (
                      selectedProfile.skills.map((skill) => (
                        <span
                          key={skill}
                          className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#383838] bg-[#121212] px-2 py-0.5 font-mono text-[11px] text-[#F5F5F5]"
                        >
                          {skill}
                          <button
                            type="button"
                            onClick={() => void handleRemoveSkill(skill)}
                            className="text-[#707070] hover:text-[#C75B5B]"
                            title="Quitar habilidad"
                          >
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))
                    )}
                  </div>
                  <form onSubmit={(e) => void handleAddSkill(e)} className="flex gap-2">
                    <input
                      type="text"
                      value={newSkillDraft}
                      onChange={(e) => setNewSkillDraft(e.target.value)}
                      placeholder="Agregar habilidad (ej. Montacargas, SAP, Inventario)..."
                      className="ent-input flex-1"
                    />
                    <Button
                      type="submit"
                      variant="secondary"
                      size="xs"
                      disabled={!newSkillDraft.trim()}
                    >
                      + Habilidad
                    </Button>
                  </form>
                </div>

                {/* Teléfono con botón de copia rápida, DNI, Fecha de ingreso y Emergencia */}
                <div className="grid grid-cols-2 gap-3 border-t border-[#262626] pt-3">
                  <FieldGroup label="Código de empleado">
                    <input
                      type="text"
                      value={empCodeDraft}
                      onChange={(e) => setEmpCodeDraft(e.target.value)}
                      placeholder="EMP-014"
                      className="ent-input font-mono"
                    />
                  </FieldGroup>

                  <FieldGroup label="Documento ID (DNI)">
                    <input
                      type="text"
                      value={docIdDraft}
                      onChange={(e) => setDocIdDraft(e.target.value)}
                      placeholder="DNI / Identificación"
                      className="ent-input font-mono"
                    />
                  </FieldGroup>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <FieldGroup label="Teléfono directo">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={phoneDraft}
                        onChange={(e) => setPhoneDraft(e.target.value)}
                        placeholder="+51 999 888 777"
                        className="ent-input font-mono flex-1"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCopyPhone(phoneDraft)}
                        disabled={!phoneDraft.trim()}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#303030] bg-[#121212] text-[#A0A0A0] hover:text-[#FFFFFF] disabled:opacity-40"
                        title="Copiar teléfono"
                      >
                        {copiedPhone ? (
                          <Check className="h-3.5 w-3.5 text-[#5E9E76]" />
                        ) : (
                          <Phone className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  </FieldGroup>

                  <FieldGroup label="Fecha de ingreso">
                    <input
                      type="date"
                      value={hireDateDraft}
                      onChange={(e) => setHireDateDraft(e.target.value)}
                      className="ent-input font-mono"
                    />
                  </FieldGroup>
                </div>

                <FieldGroup label="Contacto de emergencia (Nombre y teléfono)">
                  <input
                    type="text"
                    value={emergencyDraft}
                    onChange={(e) => setEmergencyDraft(e.target.value)}
                    placeholder="Ej. María Pérez (Esposa) · +51 987 654 321"
                    className="ent-input"
                  />
                </FieldGroup>

                {/* Notas de Referencia para Jefes y Gerentes */}
                <FieldGroup
                  label="Notas de referencia (Privadas para Jefatura y Gerencia)"
                  hint="Estos apuntes operativos nunca son visibles para los operarios."
                >
                  <textarea
                    rows={3}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Observaciones operativas, turnos especiales, certificaciones vigentes o acuerdos..."
                    className="ent-textarea resize-none"
                  />
                </FieldGroup>

                <div className="flex justify-end border-t border-[#262626] pt-2.5">
                  <Button
                    variant="primary"
                    size="xs"
                    loading={savingDossier}
                    onClick={() => void handleSaveDossier()}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Guardar ficha y notas
                  </Button>
                </div>
              </div>
            )}

            {/* 4. Estructura Organizacional (Solo Gerente) */}
            {isGerente && (
              <div className="space-y-3 rounded-[6px] border border-[#303030] bg-[#1A1A1A] p-3.5">
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#F5F5F5]">
                  Ubicación en el Organigrama
                </span>
                <div className="grid grid-cols-2 gap-3">
                  <FieldGroup label="Rol de acceso">
                    <select
                      value={selectedProfile.role}
                      onChange={(e) =>
                        void updateMemberProfile(selectedProfile.id, {
                          role: e.target.value as UserRole,
                        })
                      }
                      className="ent-input"
                    >
                      <option value="gerente">Gerente</option>
                      <option value="jefe">Jefe de Área</option>
                      <option value="operario">Operario</option>
                    </select>
                  </FieldGroup>

                  <FieldGroup label="Departamento">
                    <select
                      value={selectedProfile.department_id ?? ''}
                      onChange={(e) =>
                        void updateMemberProfile(selectedProfile.id, {
                          department_id: e.target.value || null,
                        })
                      }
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
                </div>

                <FieldGroup label="Reporta a (Jefe directo)">
                  <select
                    value={selectedProfile.reports_to ?? ''}
                    onChange={(e) =>
                      void updateMemberProfile(selectedProfile.id, {
                        reports_to: e.target.value || null,
                      })
                    }
                    className="ent-input"
                  >
                    <option value="">Ninguno (Dirección General)</option>
                    {profiles
                      .filter((p) => p.id !== selectedProfile.id)
                      .map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.full_name} ({p.job_title})
                        </option>
                      ))}
                  </select>
                </FieldGroup>
              </div>
            )}

            {/* 5. Funciones / Responsabilidades del Cargo */}
            <div className="space-y-2">
              <p className="ent-label">
                Funciones del puesto ({selectedProfile.responsibilities.length})
              </p>
              {selectedProfile.responsibilities.length === 0 ? (
                <p className="text-[12px] text-[#707070]">Sin funciones registradas.</p>
              ) : (
                <ul className="divide-y divide-[#242424] rounded-[6px] border border-[#303030] bg-[#1A1A1A]">
                  {selectedProfile.responsibilities.map((resp, idx) => (
                    <li
                      key={idx}
                      className="flex items-start justify-between gap-2 px-3 py-2 text-[12.5px] text-[#D4D4D4]"
                    >
                      <span>{resp}</span>
                      {isGerente && (
                        <button
                          type="button"
                          onClick={() =>
                            void updateMemberProfile(selectedProfile.id, {
                              responsibilities: selectedProfile.responsibilities.filter(
                                (_, i) => i !== idx
                              ),
                            })
                          }
                          className="p-0.5 text-[#707070] hover:text-[#C75B5B]"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}

              {isGerente && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newResp.trim()) return;
                    void updateMemberProfile(selectedProfile.id, {
                      responsibilities: [...selectedProfile.responsibilities, newResp.trim()],
                    }).then(() => setNewResp(''));
                  }}
                  className="flex gap-2 pt-1"
                >
                  <input
                    type="text"
                    value={newResp}
                    onChange={(e) => setNewResp(e.target.value)}
                    placeholder="Agregar función del puesto..."
                    className="ent-input flex-1"
                  />
                  <Button type="submit" variant="secondary" size="sm" disabled={!newResp.trim()}>
                    Añadir
                  </Button>
                </form>
              )}
            </div>

            {/* 6. Control de Acceso (Solo Gerente) */}
            {isGerente && selectedProfile.id !== currentProfile?.id && (
              <div className="flex items-center justify-between gap-3 rounded-[6px] border border-[#303030] bg-[#141414] p-3.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[12px] font-semibold text-[#F5F5F5]">
                    <ShieldAlert className="h-3.5 w-3.5 text-[#A0A0A0]" strokeWidth={1.5} />
                    <span>Control de acceso al sistema</span>
                  </div>
                  <p className="mt-0.5 text-[11px] text-[#A0A0A0]">
                    {selectedProfile.is_active !== false
                      ? 'Cuenta habilitada para operar tareas y canales.'
                      : 'Cuenta suspendida temporalmente.'}
                  </p>
                </div>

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
                  {selectedProfile.is_active !== false ? 'Suspender acceso' : 'Reactivar cuenta'}
                </Button>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* ====================================================================
          MODAL: "+ NUEVO MIEMBRO" (Exclusivo para Gerencia)
          ==================================================================== */}
      <Modal
        open={newMemberOpen}
        onClose={() => setNewMemberOpen(false)}
        title="Registrar nuevo miembro del equipo"
        subtitle="Configura puesto, departamento, jefe directo, ficha inicial y horario laboral."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={(e) => void handleCreateNewMember(e)} className="space-y-3.5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <FieldGroup label="Nombre completo" required>
                <input
                  type="text"
                  required
                  value={nmFullName}
                  onChange={(e) => setNmFullName(e.target.value)}
                  placeholder="Ej. Carlos Mendoza"
                  className="ent-input"
                />
              </FieldGroup>
            </div>
            <FieldGroup label="Código interno" required>
              <input
                type="text"
                required
                value={nmCode}
                onChange={(e) => setNmCode(e.target.value)}
                placeholder="EMP-014"
                className="ent-input font-mono"
              />
            </FieldGroup>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FieldGroup label="Correo corporativo">
              <input
                type="email"
                value={nmEmail}
                onChange={(e) => setNmEmail(e.target.value)}
                placeholder="carlos@empresa.com"
                className="ent-input"
              />
            </FieldGroup>
            <FieldGroup label="Cargo / Puesto" required>
              <input
                type="text"
                required
                value={nmJobTitle}
                onChange={(e) => setNmJobTitle(e.target.value)}
                placeholder="Ej. Operador de Despacho"
                className="ent-input"
              />
            </FieldGroup>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FieldGroup label="Rol de sistema">
              <select
                value={nmRole}
                onChange={(e) => setNmRole(e.target.value as UserRole)}
                className="ent-input"
              >
                <option value="operario">Operario</option>
                <option value="jefe">Jefe de Área</option>
                <option value="gerente">Gerente</option>
              </select>
            </FieldGroup>

            <FieldGroup label="Departamento">
              <select
                value={nmDeptId}
                onChange={(e) => setNmDeptId(e.target.value)}
                className="ent-input"
              >
                <option value="">General</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </FieldGroup>

            <FieldGroup label="Jefe directo (Reporta a)">
              <select
                value={nmReportsTo}
                onChange={(e) => setNmReportsTo(e.target.value)}
                className="ent-input"
              >
                <option value="">Dirección General</option>
                {profiles
                  .filter((p) => p.role === 'gerente' || p.role === 'jefe')
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.full_name} ({p.job_title})
                    </option>
                  ))}
              </select>
            </FieldGroup>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FieldGroup label="Teléfono directo">
              <input
                type="text"
                value={nmPhone}
                onChange={(e) => setNmPhone(e.target.value)}
                placeholder="+51 999 000 111"
                className="ent-input font-mono"
              />
            </FieldGroup>
            <FieldGroup label="Documento ID (DNI)">
              <input
                type="text"
                value={nmDocId}
                onChange={(e) => setNmDocId(e.target.value)}
                placeholder="45678901"
                className="ent-input font-mono"
              />
            </FieldGroup>
            <FieldGroup label="Contacto emergencia">
              <input
                type="text"
                value={nmEmergency}
                onChange={(e) => setNmEmergency(e.target.value)}
                placeholder="Nombre y teléfono"
                className="ent-input"
              />
            </FieldGroup>
          </div>

          <FieldGroup label="Habilidades / Certificaciones (separadas por coma)">
            <input
              type="text"
              value={nmSkillsInput}
              onChange={(e) => setNmSkillsInput(e.target.value)}
              placeholder="Ej. Montacargas, SAP, Inventario, Picking"
              className="ent-input"
            />
          </FieldGroup>

          {/* Horario Inicial */}
          <div className="rounded-[6px] border border-[#262626] bg-[#101010] p-3 space-y-2.5">
            <span className="text-[11px] font-medium uppercase tracking-[0.05em] text-[#A0A0A0]">
              Horario laboral inicial
            </span>
            <div className="grid grid-cols-7 gap-1.5">
              {WORK_DAY_OPTIONS.map((day) => {
                const active = nmWorkDays.includes(day.code);
                return (
                  <button
                    key={day.code}
                    type="button"
                    onClick={() =>
                      setNmWorkDays((prev) =>
                        prev.includes(day.code)
                          ? prev.filter((d) => d !== day.code)
                          : [...prev, day.code]
                      )
                    }
                    className={`flex h-7 items-center justify-center rounded-[3px] border font-mono text-[11px] transition-colors ${
                      active
                        ? 'border-[#FFFFFF] bg-[#FFFFFF] font-semibold text-[#0A0A0A]'
                        : 'border-[#303030] bg-[#161616] text-[#707070]'
                    }`}
                  >
                    {day.short}
                  </button>
                );
              })}
            </div>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <FieldGroup label="Hora entrada">
                <input
                  type="time"
                  value={nmShiftStart}
                  onChange={(e) => setNmShiftStart(e.target.value)}
                  className="ent-input font-mono"
                />
              </FieldGroup>
              <FieldGroup label="Hora salida">
                <input
                  type="time"
                  value={nmShiftEnd}
                  onChange={(e) => setNmShiftEnd(e.target.value)}
                  className="ent-input font-mono"
                />
              </FieldGroup>
            </div>
          </div>

          {newMemberError && <p className="text-[12px] text-[#C75B5B]">{newMemberError}</p>}

          <div className="flex justify-end gap-2 border-t border-[#262626] pt-3.5">
            <Button variant="tertiary" onClick={() => setNewMemberOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingNewMember}>
              <UserPlus className="h-3.5 w-3.5" />
              Registrar miembro
            </Button>
          </div>
        </form>
      </Modal>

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
          <div className="flex justify-end gap-2 border-t border-[#262626] pt-3.5">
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
