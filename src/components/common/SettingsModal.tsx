import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Crown,
  Lock,
  LogOut,
  Moon,
  Plus,
  ShieldCheck,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '../ui/Button';
import { FieldGroup, SwitchToggle } from '../ui/FormControls';
import { RoleBadge } from '../ui/StatusIndicator';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import { RolePermissions } from '../../types/stre';
import {
  canManageRole,
  canReorderRole,
  canToggleRolePermission,
  computeRankOrderForInsertion,
  getLowerRankedRoles,
  getMemberDisplayTitle,
  PERMISSION_GROUPS,
  resolveUserRole,
} from '../../services/rolesService';

export type SettingsTab = 'company' | 'roles' | 'preferences';

interface SettingsModalProps {
  open: boolean;
  initialTab?: SettingsTab;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  initialTab,
  onClose,
}) => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const themeMode = useStreStore((s) => s.themeMode);
  const setThemeMode = useStreStore((s) => s.setThemeMode);
  const notificationsEnabled = useStreStore((s) => s.notificationsEnabled);
  const setNotificationsEnabled = useStreStore((s) => s.setNotificationsEnabled);
  const signOut = useStreStore((s) => s.signOut);
  const createCompanyRole = useStreStore((s) => s.createCompanyRole);
  const updateCompanyRole = useStreStore((s) => s.updateCompanyRole);
  const moveCompanyRoleRank = useStreStore((s) => s.moveCompanyRoleRank);
  const deleteCompanyRole = useStreStore((s) => s.deleteCompanyRole);
  const updateCompanyProfile = useStreStore((s) => s.updateCompanyProfile);
  const deleteCompany = useStreStore((s) => s.deleteCompany);

  const {
    sortedCompanyRoles: companyRoles,
    rankOrder,
    isCompanyOwner,
    canManageRoles,
    canManageCompany,
  } = useAuthRole();

  const canSeeRolesTab = canManageRoles || isCompanyOwner;

  const [tab, setTab] = useState<SettingsTab>(company ? 'company' : 'preferences');

  // Company Institutional Profile state
  const [companyName, setCompanyName] = useState(company?.name ?? '');
  const [companySector, setCompanySector] = useState(company?.sector ?? '');
  const [companyMission, setCompanyMission] = useState(company?.mission ?? '');
  const [companyVision, setCompanyVision] = useState(company?.vision ?? '');
  const [savingCompany, setSavingCompany] = useState(false);
  const [companyError, setCompanyError] = useState('');
  const [copiedCompanyId, setCopiedCompanyId] = useState(false);

  // Roles & Permissions UI state
  const [selectedRoleId, setSelectedRoleId] = useState<string | null>(null);
  const [savingRoleId, setSavingRoleId] = useState<string | null>(null);
  const [reorderingRoleId, setReorderingRoleId] = useState<string | null>(null);
  const [deletingRoleId, setDeletingRoleId] = useState<string | null>(null);

  // "+ Crear rol" Modal
  const [newRoleModalOpen, setNewRoleModalOpen] = useState(false);
  const [newRoleName, setNewRoleName] = useState('');
  const [newRoleInsertIndex, setNewRoleInsertIndex] = useState<number>(1);
  const [creatingRole, setCreatingRole] = useState(false);
  const [newRoleError, setNewRoleError] = useState('');

  // "Eliminar Empresa" Modal (exclusivo owner_id)
  const [deleteCompanyModalOpen, setDeleteCompanyModalOpen] = useState(false);
  const [confirmCompanyInput, setConfirmCompanyInput] = useState('');
  const [deleteCompanyError, setDeleteCompanyError] = useState('');
  const [deletingCompany, setDeletingCompany] = useState(false);

  useEffect(() => {
    if (!open) return;
    const requested = initialTab;
    if (requested === 'roles' && canSeeRolesTab) {
      setTab('roles');
    } else if (requested === 'company' && company) {
      setTab('company');
    } else if (requested === 'preferences') {
      setTab('preferences');
    } else {
      setTab(company ? 'company' : 'preferences');
    }
    setCopiedCompanyId(false);
  }, [open, initialTab, canSeeRolesTab, company]);

  useEffect(() => {
    if (open && company) {
      setCompanyName(company.name ?? '');
      setCompanySector(company.sector ?? '');
      setCompanyMission(company.mission ?? '');
      setCompanyVision(company.vision ?? '');
      setCompanyError('');
    }
  }, [open, company]);

  useEffect(() => {
    if (open) {
      setSelectedRoleId((prev) =>
        prev && companyRoles.some((r) => r.id === prev)
          ? prev
          : companyRoles[0]?.id ?? null
      );
    }
  }, [open, companyRoles]);

  const selectedRole = useMemo(() => {
    if (companyRoles.length === 0) return null;
    return companyRoles.find((r) => r.id === selectedRoleId) ?? companyRoles[0];
  }, [companyRoles, selectedRoleId]);

  const memberCountByRoleId = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of profiles) {
      const matched = resolveUserRole(p, companyRoles);
      if (matched) {
        map.set(matched.id, (map.get(matched.id) ?? 0) + 1);
      }
    }
    return map;
  }, [profiles, companyRoles]);

  const hierarchySlots = useMemo(() => {
    const slots: { index: number; label: string; description: string; previewRank: number }[] = [];
    for (let i = 0; i <= companyRoles.length; i++) {
      const above = i > 0 ? companyRoles[i - 1] : null;
      const below = i < companyRoles.length ? companyRoles[i] : null;

      if (!isCompanyOwner) {
        if (above && !below && above.rank_order > rankOrder) continue;
        if (below && below.rank_order >= rankOrder) continue;
        if (!above && below && below.rank_order >= rankOrder) continue;
      }

      const { rankOrder: previewRank } = computeRankOrderForInsertion(
        companyRoles,
        i,
        rankOrder,
        isCompanyOwner
      );

      let label = 'Posición estándar';
      let description = 'Define su lugar dentro de la jerarquía.';
      if (!above && below) {
        label = `En la cima (por encima de ${below.name})`;
        description = `Máxima prioridad sobre ${below.name} y todos los inferiores.`;
      } else if (above && below) {
        label = `Debajo de ${above.name} y encima de ${below.name}`;
        description = `Supervisa a ${below.name} y subordinados; reporta por debajo de ${above.name}.`;
      } else if (above && !below) {
        label = `Debajo de ${above.name} (nivel base)`;
        description = `Subordinado a ${above.name}.`;
      } else {
        label = 'Posición inicial';
      }

      slots.push({ index: i, label, description, previewRank });
    }
    return slots;
  }, [companyRoles, isCompanyOwner, rankOrder]);

  const canCreateNewRole = useMemo(() => {
    if (isCompanyOwner) return true;
    return canManageRoles && rankOrder > 1 && hierarchySlots.length > 0;
  }, [isCompanyOwner, canManageRoles, rankOrder, hierarchySlots.length]);

  const subtitle = canSeeRolesTab
    ? 'Identidad empresarial, jerarquía de roles y preferencias.'
    : 'Ficha de empresa y preferencias de cuenta.';

  const hasCompanyChanges = Boolean(
    company &&
      (companyName.trim() !== (company.name ?? '').trim() ||
        companySector.trim() !== (company.sector ?? '').trim() ||
        companyMission.trim() !== (company.mission ?? '').trim() ||
        companyVision.trim() !== (company.vision ?? '').trim())
  );

  const handleCopyCompanyId = async () => {
    if (!company?.id) return;
    try {
      await navigator.clipboard.writeText(company.id);
      setCopiedCompanyId(true);
      window.setTimeout(() => setCopiedCompanyId(false), 2000);
    } catch {
      try {
        const input = document.createElement('input');
        input.value = company.id;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
        setCopiedCompanyId(true);
        window.setTimeout(() => setCopiedCompanyId(false), 2000);
      } catch {
        // ignore clipboard fallback failure
      }
    }
  };

  const handleSaveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !canManageCompany) return;
    if (!companyName.trim()) {
      setCompanyError('El nombre de la empresa es obligatorio.');
      return;
    }
    setCompanyError('');
    setSavingCompany(true);
    try {
      await updateCompanyProfile({
        name: companyName,
        sector: companySector,
        mission: companyMission,
        vision: companyVision,
      });
    } catch (err) {
      setCompanyError(
        err instanceof Error
          ? err.message
          : 'No se pudieron guardar los datos institucionales.'
      );
    } finally {
      setSavingCompany(false);
    }
  };

  const handleTogglePermission = async (key: keyof RolePermissions) => {
    if (!selectedRole) return;
    const permCheck = canToggleRolePermission(
      currentProfile,
      selectedRole,
      key,
      companyRoles,
      company
    );
    if (!permCheck.allowed) return;

    const nextPerms: RolePermissions = {
      ...selectedRole.permissions,
      [key]: !selectedRole.permissions[key],
    };

    setSavingRoleId(selectedRole.id);
    try {
      await updateCompanyRole(selectedRole.id, { permissions: nextPerms });
    } finally {
      setSavingRoleId(null);
    }
  };

  const handleToggleManageableRole = async (targetRoleId: string) => {
    if (!selectedRole || !canManageRole(currentProfile, selectedRole, companyRoles, company)) {
      return;
    }
    const lowerRoles = getLowerRankedRoles(selectedRole, companyRoles);
    const implicitAll =
      selectedRole.base_type === 'gerente' && selectedRole.manageable_role_ids.length === 0;
    const nextSet = new Set(
      implicitAll ? lowerRoles.map((r) => r.id) : selectedRole.manageable_role_ids
    );
    if (nextSet.has(targetRoleId)) {
      nextSet.delete(targetRoleId);
    } else {
      nextSet.add(targetRoleId);
    }

    setSavingRoleId(selectedRole.id);
    try {
      await updateCompanyRole(selectedRole.id, {
        manageable_role_ids: Array.from(nextSet),
      });
    } finally {
      setSavingRoleId(null);
    }
  };

  const handleSetAllManageableRoles = async (roleIds: string[]) => {
    if (!selectedRole || !canManageRole(currentProfile, selectedRole, companyRoles, company)) {
      return;
    }
    setSavingRoleId(selectedRole.id);
    try {
      await updateCompanyRole(selectedRole.id, {
        manageable_role_ids: roleIds,
      });
    } finally {
      setSavingRoleId(null);
    }
  };

  const handleMoveRole = async (roleId: string, direction: 'up' | 'down') => {
    if (reorderingRoleId) return;
    setReorderingRoleId(roleId);
    try {
      await moveCompanyRoleRank(roleId, direction);
    } finally {
      setReorderingRoleId(null);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoleName.trim()) {
      setNewRoleError('Ingresa un nombre para el rol.');
      return;
    }
    const chosenSlot =
      hierarchySlots.find((s) => s.index === newRoleInsertIndex) ?? hierarchySlots[0];
    const desiredRank = chosenSlot?.previewRank ?? 30;

    setNewRoleError('');
    setCreatingRole(true);
    try {
      const created = await createCompanyRole({
        name: newRoleName.trim(),
        hierarchy_level: Math.min(100, Math.max(1, desiredRank)),
        rank_order: desiredRank,
        insertIndex: chosenSlot?.index,
      });
      setSelectedRoleId(created.id);
      setNewRoleName('');
      setNewRoleInsertIndex(1);
      setNewRoleModalOpen(false);
    } catch (err) {
      setNewRoleError(err instanceof Error ? err.message : 'No se pudo crear el rol.');
    } finally {
      setCreatingRole(false);
    }
  };

  const handleDeleteCustomRole = async () => {
    if (
      !selectedRole ||
      selectedRole.is_default ||
      !canManageRole(currentProfile, selectedRole, companyRoles, company)
    ) {
      return;
    }
    setDeletingRoleId(selectedRole.id);
    try {
      await deleteCompanyRole(selectedRole);
      const next = companyRoles.find((r) => r.id !== selectedRole.id);
      setSelectedRoleId(next?.id ?? null);
    } finally {
      setDeletingRoleId(null);
    }
  };

  const expectedCompanyName = (company?.name ?? '').trim();
  const canConfirmCompanyDeletion =
    Boolean(expectedCompanyName) && confirmCompanyInput.trim() === expectedCompanyName;

  const handleConfirmDeleteCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!company || !isCompanyOwner || !canConfirmCompanyDeletion) return;
    setDeleteCompanyError('');
    setDeletingCompany(true);
    try {
      await deleteCompany(company.id);
      setDeleteCompanyModalOpen(false);
      onClose();
    } catch (err) {
      setDeleteCompanyError(
        err instanceof Error ? err.message : 'No se pudo eliminar la empresa.'
      );
    } finally {
      setDeletingCompany(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          if (!newRoleModalOpen && !deleteCompanyModalOpen) {
            onClose();
          }
        }}
        title="Configuración"
        subtitle={subtitle}
        maxWidthClass={
          tab === 'roles' ? 'max-w-4xl' : tab === 'company' ? 'max-w-2xl' : 'max-w-xl'
        }
      >
        {/* Navigation Tabs */}
        <div className="mb-5 flex overflow-x-auto no-scrollbar border-b border-[#E2E8F0]">
          {company && (
            <button
              type="button"
              onClick={() => setTab('company')}
              className={`relative flex min-h-[44px] md:min-h-0 shrink-0 items-center gap-2 px-4 py-2.5 text-[12.5px] font-semibold transition-colors ${
                tab === 'company'
                  ? 'text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Empresa</span>
              {tab === 'company' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
              )}
            </button>
          )}

          {canSeeRolesTab && (
            <button
              type="button"
              onClick={() => setTab('roles')}
              className={`relative flex min-h-[44px] md:min-h-0 shrink-0 items-center gap-2 px-4 py-2.5 text-[12.5px] font-semibold transition-colors ${
                tab === 'roles'
                  ? 'text-[#2563EB]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Roles y Permisos</span>
              {tab === 'roles' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab('preferences')}
            className={`relative flex min-h-[44px] md:min-h-0 shrink-0 items-center gap-2 px-4 py-2.5 text-[12.5px] font-semibold transition-colors ${
              tab === 'preferences'
                ? 'text-[#2563EB]'
                : 'text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Sun className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Apariencia y Cuenta</span>
            {tab === 'preferences' && (
              <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
            )}
          </button>
        </div>

        {/* TAB: Apariencia y Cuenta */}
        {tab === 'preferences' && (
          <div className="space-y-4">
            <div>
              <label className="ent-label">Tema visual</label>
              <div className="mt-1.5 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setThemeMode('light')}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                    themeMode === 'light'
                      ? 'border-[#2563EB] bg-blue-50/50'
                      : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Sun className="h-4.5 w-4.5 text-[#D97706]" strokeWidth={2} />
                    <span className="text-[13px] font-semibold text-[#0F172A]">Claro</span>
                  </div>
                  {themeMode === 'light' && (
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white">
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setThemeMode('dark')}
                  className={`flex items-center justify-between gap-3 rounded-xl border p-3 text-left transition-colors ${
                    themeMode === 'dark'
                      ? 'border-[#2563EB] bg-blue-50/50'
                      : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Moon className="h-4.5 w-4.5 text-[#64748B]" strokeWidth={2} />
                    <span className="text-[13px] font-semibold text-[#0F172A]">Oscuro</span>
                  </div>
                  {themeMode === 'dark' && (
                    <span className="flex h-4.5 w-4.5 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white">
                      <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3">
              <div className="flex items-center gap-3">
                <Bell className="h-4 w-4 shrink-0 text-[#2563EB]" strokeWidth={2} />
                <div>
                  <p className="text-[13px] font-semibold text-[#0F172A]">
                    Notificaciones en tiempo real
                  </p>
                  <p className="text-[11.5px] text-[#64748B]">
                    Alertas de chat y tareas listas para revisión.
                  </p>
                </div>
              </div>
              <SwitchToggle
                checked={notificationsEnabled}
                onChange={() => setNotificationsEnabled(!notificationsEnabled)}
                ariaLabel="Activar notificaciones en tiempo real"
              />
            </div>

            {currentProfile && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-bold text-[#0F172A]">
                    {currentProfile.full_name}
                  </p>
                  <p className="truncate text-[12px] text-[#64748B]">
                    {getMemberDisplayTitle(currentProfile, companyRoles)}
                    {company ? ` · ${company.name}` : ''}
                  </p>
                </div>
                <RoleBadge role={currentProfile.role} roleId={currentProfile.role_id} />
              </div>
            )}

            <div className="flex items-center justify-between border-t border-[#E2E8F0] pt-4">
              <Button
                variant="destructive"
                size="sm"
                onClick={() => {
                  onClose();
                  void signOut();
                }}
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.75} />
                Cerrar sesión
              </Button>

              <Button variant="primary" size="sm" onClick={onClose}>
                Listo
              </Button>
            </div>
          </div>
        )}

        {/* TAB 2: Company Institutional Profile (Visible for all roles) */}
        {tab === 'company' && company && (
          <div className="space-y-5">
            {/* ID de invitación de la empresa */}
            <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    ID de invitación
                  </p>
                  <p className="text-[11.5px] text-[#64748B]">
                    Código para unir nuevos miembros a{' '}
                    <span className="font-semibold text-[#334155]">{company.name}</span>.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => void handleCopyCompanyId()}
                >
                  {copiedCompanyId ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={2.2} />
                      Copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.8} />
                      Copiar ID
                    </>
                  )}
                </Button>
              </div>
              <p className="truncate rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2 font-mono text-[12px] text-[#0F172A] select-all">
                {company.id}
              </p>
            </div>

            {/* Ficha Institucional: editable si manage_company, lectura para el resto */}
            {canManageCompany ? (
              <form
                onSubmit={(e) => void handleSaveCompanyProfile(e)}
                className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-4"
              >
                <div className="border-b border-[#F1F5F9] pb-2.5">
                  <h3 className="text-[14px] font-bold text-[#0F172A]">
                    Identidad organizacional
                  </h3>
                </div>

                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <FieldGroup label="Nombre de la empresa" required>
                    <input
                      type="text"
                      required
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Ej. Andina Logística S.A.C."
                      className="ent-input"
                    />
                  </FieldGroup>

                  <FieldGroup label="Rubro / Sector">
                    <input
                      type="text"
                      value={companySector}
                      onChange={(e) => setCompanySector(e.target.value)}
                      placeholder="Ej. Manufactura y Operaciones"
                      className="ent-input"
                    />
                  </FieldGroup>
                </div>

                <FieldGroup label="Misión">
                  <textarea
                    rows={3}
                    value={companyMission}
                    onChange={(e) => setCompanyMission(e.target.value)}
                    placeholder="Propósito operativo diario de la organización..."
                    className="ent-textarea resize-none"
                  />
                </FieldGroup>

                <FieldGroup label="Visión estratégica">
                  <textarea
                    rows={3}
                    value={companyVision}
                    onChange={(e) => setCompanyVision(e.target.value)}
                    placeholder="Norte estratégico de la organización..."
                    className="ent-textarea resize-none"
                  />
                </FieldGroup>

                {companyError && (
                  <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12px] font-medium text-[#DC2626]">
                    {companyError}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 border-t border-[#F1F5F9] pt-3.5">
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={savingCompany}
                    disabled={!hasCompanyChanges || !companyName.trim() || savingCompany}
                  >
                    Guardar datos institucionales
                  </Button>
                </div>
              </form>
            ) : (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-4">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Nombre de la empresa
                    </p>
                    <p className="mt-1 text-[14px] font-bold text-[#0F172A]">{company.name}</p>
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                      Rubro / Sector
                    </p>
                    <p className="mt-1 text-[13.5px] font-medium text-[#334155]">
                      {company.sector?.trim() || 'Sin rubro especificado'}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5 border-t border-[#F1F5F9] pt-3.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Misión
                  </p>
                  <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#334155]">
                    {company.mission?.trim() || 'Sin misión registrada aún.'}
                  </p>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                    Visión estratégica
                  </p>
                  <p className="rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[13px] leading-relaxed text-[#334155]">
                    {company.vision?.trim() || 'Sin visión estratégica registrada aún.'}
                  </p>
                </div>

                <p className="border-t border-[#F1F5F9] pt-2.5 text-[11.5px] text-[#64748B]">
                  Solo los roles con permiso de administración empresarial pueden editar esta información.
                </p>
              </div>
            )}

            {/* Zona de Peligro: Eliminar Empresa (Exclusiva para el Creador owner_id) */}
            {isCompanyOwner && (
              <div className="rounded-xl border border-red-200/70 bg-[#FFFFFF] px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <h4 className="text-[13.5px] font-bold text-[#0F172A]">
                      Eliminar empresa permanentemente
                    </h4>
                    <p className="mt-0.5 text-[12px] text-[#64748B]">
                      Acción exclusiva para el creador de{' '}
                      <span className="font-semibold text-[#334155]">{company.name}</span>.
                      Elimina metas, tareas, evidencias, canales y roles, y desvincula a todo el
                      equipo.
                    </p>
                  </div>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setConfirmCompanyInput('');
                      setDeleteCompanyError('');
                      setDeleteCompanyModalOpen(true);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
                    Eliminar empresa permanentemente
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: Roles & Permissions (Discord-style Hierarchy) */}
        {tab === 'roles' && canSeeRolesTab && (
          <div className="space-y-5">
            {companyRoles.length === 0 ? (
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-5 text-[13px] text-[#64748B]">
                No se detectaron roles configurados para esta empresa. Ejecuta la migración SQL de{' '}
                <code className="font-mono text-[#0F172A]">company_roles</code> en Supabase para
                habilitar roles personalizables en vivo.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 md:grid-cols-[260px_1fr]">
                {/* Left: Ordered Role Hierarchy */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <span className="text-[11.5px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Jerarquía ({companyRoles.length})
                      </span>
                    </div>
                    {canCreateNewRole && (
                      <button
                        type="button"
                        onClick={() => {
                          setNewRoleName('');
                          const defaultSlot =
                            isCompanyOwner && hierarchySlots.length > 1
                              ? hierarchySlots[1].index
                              : hierarchySlots[0]?.index ?? 1;
                          setNewRoleInsertIndex(defaultSlot);
                          setNewRoleError('');
                          setNewRoleModalOpen(true);
                        }}
                        className="inline-flex min-h-[40px] md:min-h-0 items-center gap-1 rounded-lg bg-[#2563EB] px-3 md:px-2.5 py-1 text-[11.5px] font-semibold text-white hover:bg-[#1D4ED8] transition-colors"
                      >
                        <Plus className="h-3 w-3" strokeWidth={2.2} />
                        Crear rol
                      </button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {companyRoles.map((r, idx) => {
                      const active = selectedRole?.id === r.id;
                      const editableRole = canManageRole(
                        currentProfile,
                        r,
                        companyRoles,
                        company
                      );
                      const canMoveUp =
                        !reorderingRoleId &&
                        canReorderRole(currentProfile, companyRoles, idx, 'up', company);
                      const canMoveDown =
                        !reorderingRoleId &&
                        canReorderRole(currentProfile, companyRoles, idx, 'down', company);
                      const membersCount = memberCountByRoleId.get(r.id) ?? 0;

                      return (
                        <div
                          key={r.id}
                          onClick={() => setSelectedRoleId(r.id)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setSelectedRoleId(r.id);
                            }
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left transition-colors ${
                            active
                              ? 'border-[#2563EB] bg-blue-50/50 text-[#0F172A]'
                              : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#334155] hover:border-[#CBD5E1]'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[13px] font-semibold">{r.name}</span>
                              {!editableRole && (
                                <Lock
                                  className="h-3 w-3 shrink-0 text-[#94A3B8]"
                                  aria-label="Rango protegido"
                                />
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[#64748B]">
                              <span className="font-mono">#{idx + 1}</span>
                              <span>·</span>
                              <span className="inline-flex items-center gap-0.5">
                                <Users className="h-2.5 w-2.5" />
                                {membersCount}
                              </span>
                              {r.is_default && (
                                <span className="rounded bg-[#F8FAFC] border border-[#E2E8F0] px-1.5 py-px text-[9.5px] font-medium text-[#64748B]">
                                  Base
                                </span>
                              )}
                            </div>
                          </div>

                          <div
                            className="flex shrink-0 flex-col gap-0.5"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              disabled={!canMoveUp}
                              onClick={() => void handleMoveRole(r.id, 'up')}
                              title={
                                canMoveUp
                                  ? 'Subir rango en la jerarquía'
                                  : 'No puedes subir este rol por encima del techo permitido'
                              }
                              aria-label={`Subir rango de ${r.name}`}
                              className="flex h-5 w-5 items-center justify-center rounded border border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-30 transition-colors"
                            >
                              <ChevronUp className="h-3 w-3" strokeWidth={2.2} />
                            </button>
                            <button
                              type="button"
                              disabled={!canMoveDown}
                              onClick={() => void handleMoveRole(r.id, 'down')}
                              title={
                                canMoveDown
                                  ? 'Bajar rango en la jerarquía'
                                  : 'No puedes bajar este rol'
                              }
                              aria-label={`Bajar rango de ${r.name}`}
                              className="flex h-5 w-5 items-center justify-center rounded border border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#2563EB] hover:text-[#2563EB] disabled:cursor-not-allowed disabled:opacity-30 transition-colors"
                            >
                              <ChevronDown className="h-3 w-3" strokeWidth={2.2} />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-[11px] leading-relaxed text-[#64748B]">
                    Los roles superiores supervisan y controlan únicamente a rangos inferiores. El
                    creador de la empresa posee autoridad absoluta.
                  </p>
                </div>

                {/* Right: Selected Role Permissions & Delegation Matrix */}
                {selectedRole && (() => {
                  const selectedIdx = companyRoles.findIndex((r) => r.id === selectedRole.id);
                  const canEditSelected = canManageRole(
                    currentProfile,
                    selectedRole,
                    companyRoles,
                    company
                  );
                  const lowerRoles = getLowerRankedRoles(selectedRole, companyRoles);
                  const showManageableSelector =
                    selectedRole.permissions.assign_roles || selectedRole.permissions.manage_team;
                  const implicitAllLower =
                    selectedRole.base_type === 'gerente' &&
                    selectedRole.manageable_role_ids.length === 0;
                  const controlledSet = new Set(
                    implicitAllLower
                      ? lowerRoles.map((lr) => lr.id)
                      : selectedRole.manageable_role_ids
                  );
                  const selectedMembersCount = memberCountByRoleId.get(selectedRole.id) ?? 0;

                  return (
                    <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-4 space-y-4">
                      {!canEditSelected && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-[12px] text-[#92400E]">
                          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
                          <div>
                            <p className="font-semibold">
                              Este rol tiene una jerarquía igual o superior a la tuya
                            </p>
                            <p className="mt-0.5 text-[11.5px] opacity-90">
                              Vista en modo solo lectura. Solo un rango superior o el creador de la
                              empresa puede editar sus permisos o su alcance.
                            </p>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F1F5F9] pb-3.5">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[15px] font-bold text-[#0F172A]">
                              {selectedRole.name}
                            </h3>
                            <span className="rounded-full bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 font-mono text-[10.5px] font-medium text-[#64748B]">
                              Rango #{selectedIdx + 1}
                            </span>
                            <span className="inline-flex items-center gap-1 rounded-full bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 text-[10.5px] font-medium text-[#64748B]">
                              <Users className="h-3 w-3" />
                              {selectedMembersCount}{' '}
                              {selectedMembersCount === 1 ? 'miembro' : 'miembros'}
                            </span>
                            {selectedRole.is_default && (
                              <span className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-medium text-[#2563EB]">
                                Predeterminado
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-[12px] text-[#64748B]">
                            {selectedRole.base_type === 'gerente'
                              ? isCompanyOwner
                                ? 'Rol directivo. Como creador de la empresa puedes ajustar sus permisos o delegaciones.'
                                : 'Rol directivo de máximo nivel operativo; solo el creador de la empresa puede modificarlo.'
                              : selectedRole.is_default
                                ? 'Rol base configurable para rangos por debajo de tu jerarquía.'
                                : 'Rol personalizado. Ajusta sus permisos granulares o elimínalo si ya no se usa.'}
                          </p>
                        </div>

                        {!selectedRole.is_default && canEditSelected && (
                          <Button
                            variant="destructive"
                            size="xs"
                            loading={deletingRoleId === selectedRole.id}
                            onClick={() => void handleDeleteCustomRole()}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            Eliminar rol
                          </Button>
                        )}
                      </div>

                      <div className="space-y-4">
                        {PERMISSION_GROUPS.map((group) => (
                          <div key={group.id} className="space-y-2">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                              {group.title}
                            </p>
                            <div className="divide-y divide-[#F1F5F9] rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                              {group.items.map((item) => {
                                const check = canToggleRolePermission(
                                  currentProfile,
                                  selectedRole,
                                  item.key,
                                  companyRoles,
                                  company
                                );
                                const checked = Boolean(selectedRole.permissions[item.key]);
                                const disabled =
                                  !check.allowed || savingRoleId === selectedRole.id;

                                return (
                                  <div
                                    key={item.key}
                                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
                                    title={check.reason}
                                  >
                                    <div className="min-w-0">
                                      <div className="flex flex-wrap items-center gap-1.5">
                                        <p className="text-[12.5px] font-semibold text-[#0F172A]">
                                          {item.label}
                                        </p>
                                        {item.ownerOnly && (
                                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-[#B45309]">
                                            <Crown className="h-2.5 w-2.5" />
                                            Solo Creador
                                          </span>
                                        )}
                                        {canEditSelected && !check.allowed && !item.ownerOnly && (
                                          <span className="inline-flex items-center gap-0.5 text-[10.5px] text-[#64748B]">
                                            <Lock className="h-3 w-3" />
                                            Sin permiso propio
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[11.5px] text-[#64748B]">
                                        {item.description}
                                      </p>
                                    </div>
                                    <SwitchToggle
                                      checked={checked}
                                      disabled={disabled}
                                      onChange={() => void handleTogglePermission(item.key)}
                                      ariaLabel={item.label}
                                    />
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}

                        {/* Selector "Roles que este rol puede controlar / asignar" */}
                        {showManageableSelector && (
                          <div className="space-y-2 border-t border-[#F1F5F9] pt-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div>
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                                  Roles que este rol puede controlar / asignar
                                </p>
                                <p className="text-[11.5px] text-[#64748B]">
                                  Designa qué roles de rango inferior puede supervisar o asignar{' '}
                                  <strong>{selectedRole.name}</strong>.
                                </p>
                              </div>
                              {canEditSelected && lowerRoles.length > 0 && (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={savingRoleId === selectedRole.id}
                                    onClick={() =>
                                      void handleSetAllManageableRoles(
                                        lowerRoles.map((lr) => lr.id)
                                      )
                                    }
                                    className="text-[11px] font-semibold text-[#2563EB] hover:underline disabled:opacity-50"
                                  >
                                    Todos
                                  </button>
                                  {selectedRole.base_type !== 'gerente' && (
                                    <>
                                      <span className="text-[#CBD5E1]">·</span>
                                      <button
                                        type="button"
                                        disabled={savingRoleId === selectedRole.id}
                                        onClick={() => void handleSetAllManageableRoles([])}
                                        className="text-[11px] font-semibold text-[#64748B] hover:text-[#0F172A] hover:underline disabled:opacity-50"
                                      >
                                        Ninguno
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>

                            {lowerRoles.length === 0 ? (
                              <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-[12px] text-[#64748B]">
                                No existen roles con rango inferior a {selectedRole.name}.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {lowerRoles.map((lr) => {
                                  const isChecked = controlledSet.has(lr.id);
                                  const checkboxDisabled =
                                    !canEditSelected || savingRoleId === selectedRole.id;

                                  return (
                                    <label
                                      key={lr.id}
                                      className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2 transition-colors ${
                                        checkboxDisabled
                                          ? 'cursor-not-allowed opacity-70'
                                          : 'cursor-pointer hover:border-[#CBD5E1]'
                                      } ${
                                        isChecked
                                          ? 'border-[#2563EB] bg-blue-50/40'
                                          : 'border-[#E2E8F0] bg-[#F8FAFC]'
                                      }`}
                                    >
                                      <div className="flex min-w-0 items-center gap-2.5">
                                        <input
                                          type="checkbox"
                                          checked={isChecked}
                                          disabled={checkboxDisabled}
                                          onChange={() => void handleToggleManageableRole(lr.id)}
                                          className="h-4 w-4 rounded border-[#CBD5E1] text-[#2563EB] focus:ring-[#2563EB]"
                                        />
                                        <span className="truncate text-[12.5px] font-semibold text-[#0F172A]">
                                          {lr.name}
                                        </span>
                                      </div>
                                    </label>
                                  );
                                })}
                              </div>
                            )}

                            {implicitAllLower && lowerRoles.length > 0 && (
                              <p className="text-[11px] text-[#64748B]">
                                Automático: controla todos los roles estrictamente inferiores salvo
                                que selecciones un subconjunto específico.
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        )}

      </Modal>

      {/* Sibling Modal: + Crear Rol */}
      <Modal
        open={newRoleModalOpen}
        onClose={() => {
          if (!creatingRole) setNewRoleModalOpen(false);
        }}
        title="Crear nuevo rol personalizado"
        subtitle="Define el nombre y su ubicación exacta en la jerarquía organizacional."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleCreateRole(e)} className="space-y-4">
          <FieldGroup label="Nombre del rol" required>
            <input
              type="text"
              required
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              placeholder="Ej. Subgerente, Supervisor de Calidad, Coordinador"
              className="ent-input"
              autoFocus
            />
          </FieldGroup>

          <FieldGroup label="Posición en la jerarquía" required>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-0.5">
              {hierarchySlots.map((slot) => {
                const selected = newRoleInsertIndex === slot.index;
                return (
                  <button
                    key={slot.index}
                    type="button"
                    onClick={() => setNewRoleInsertIndex(slot.index)}
                    className={`w-full rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-[#2563EB] bg-blue-50/50 ring-1 ring-[#2563EB]/20'
                        : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-[#0F172A]">
                        {slot.label}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {selected && (
                          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-[#2563EB] text-white">
                            <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-[#64748B]">{slot.description}</p>
                  </button>
                );
              })}
            </div>
          </FieldGroup>

          {newRoleError && (
            <p className="text-[12px] font-medium text-[#DC2626]">{newRoleError}</p>
          )}

          <div className="flex justify-end gap-2 border-t border-[#F1F5F9] pt-4">
            <Button
              variant="tertiary"
              onClick={() => setNewRoleModalOpen(false)}
              disabled={creatingRole}
            >
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={creatingRole}>
              <Plus className="h-3.5 w-3.5" />
              Crear rol
            </Button>
          </div>
        </form>
      </Modal>

      {/* Sibling Modal: Confirmar Eliminación Total de Empresa */}
      <Modal
        open={deleteCompanyModalOpen}
        onClose={() => {
          if (!deletingCompany) setDeleteCompanyModalOpen(false);
        }}
        title="Eliminar empresa permanentemente"
        subtitle={company?.name}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmDeleteCompany(e)} className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-[#991B1B]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" />
            <div className="space-y-1">
              <p className="font-semibold">Esta acción es irreversible:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>
                  Se eliminarán permanentemente todas las metas, tareas, evidencias, canales de chat
                  y roles de <strong>{company?.name}</strong>.
                </li>
                <li>Todos los colaboradores serán desvinculados de la organización.</li>
                <li>Al finalizar regresarás al inicio para crear o unirte a otra empresa.</li>
              </ul>
            </div>
          </div>

          <FieldGroup label={`Escribe "${expectedCompanyName}" para confirmar`} required>
            <input
              type="text"
              required
              value={confirmCompanyInput}
              onChange={(e) => setConfirmCompanyInput(e.target.value)}
              placeholder={expectedCompanyName}
              className="ent-input"
              autoFocus
            />
          </FieldGroup>

          {deleteCompanyError && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
              {deleteCompanyError}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#F1F5F9] pt-4">
            <Button
              variant="tertiary"
              onClick={() => setDeleteCompanyModalOpen(false)}
              disabled={deletingCompany}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="destructive"
              loading={deletingCompany}
              disabled={!canConfirmCompanyDeletion || deletingCompany}
            >
              Eliminar permanentemente
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
};
