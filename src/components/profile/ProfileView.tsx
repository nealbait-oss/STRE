import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Briefcase,
  Camera,
  Check,
  KeyRound,
  LogOut,
  Plus,
  User,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { getMemberDisplayTitle } from '../../services/rolesService';
import { Card } from '../ui/Card';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { RoleBadge } from '../ui/StatusIndicator';
import { Modal } from '../common/Modal';

export const ProfileView: React.FC = () => {
  const company = useStreStore((s) => s.company);
  const currentProfile = useStreStore((s) => s.currentProfile);
  const userEmail = useStreStore((s) => s.userEmail);
  const profiles = useStreStore((s) => s.profiles);
  const companyRoles = useStreStore((s) => s.companyRoles);
  const departments = useStreStore((s) => s.departments);

  const updateOwnProfile = useStreStore((s) => s.updateOwnProfile);
  const uploadOwnAvatar = useStreStore((s) => s.uploadOwnAvatar);
  const updateOwnPassword = useStreStore((s) => s.updateOwnPassword);
  const leaveCompany = useStreStore((s) => s.leaveCompany);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tarjeta 1: Datos Personales Editables
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [documentId, setDocumentId] = useState('');
  const [emergencyContact, setEmergencyContact] = useState('');
  const [skills, setSkills] = useState<string[]>([]);
  const [newSkill, setNewSkill] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);

  // Tarjeta 3: Seguridad de Cuenta
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);

  // Zona de Salida: Modal Salir de la Empresa
  const [leaveModalOpen, setLeaveModalOpen] = useState(false);
  const [confirmCompanyInput, setConfirmCompanyInput] = useState('');
  const [leaveError, setLeaveError] = useState('');
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    if (!currentProfile) return;
    setFullName(currentProfile.full_name || '');
    setPhone(currentProfile.phone || '');
    setDocumentId(currentProfile.document_id || '');
    setEmergencyContact(currentProfile.emergency_contact || '');
    setSkills(currentProfile.skills ?? []);
  }, [currentProfile]);

  if (!currentProfile) return null;

  const dept = currentProfile.department_id
    ? departments.find((d) => d.id === currentProfile.department_id) ?? null
    : null;
  const supervisor = currentProfile.reports_to
    ? profiles.find((p) => p.id === currentProfile.reports_to) ?? null
    : null;

  const expectedConfirmText = (company?.name || 'SALIR').trim();
  const canConfirmLeave =
    confirmCompanyInput.trim().toLowerCase() === expectedConfirmText.toLowerCase();

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    try {
      await uploadOwnAvatar(file);
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleAddSkill = () => {
    const clean = newSkill.trim();
    if (!clean) return;
    if (!skills.includes(clean)) {
      setSkills((prev) => [...prev, clean]);
    }
    setNewSkill('');
  };

  const handleSavePersonal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return;
    setSavingProfile(true);
    try {
      await updateOwnProfile({
        full_name: fullName.trim(),
        phone: phone.trim(),
        document_id: documentId.trim(),
        emergency_contact: emergencyContact.trim(),
        skills,
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    if (newPassword.length < 6) {
      setPasswordError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('Las contraseñas no coinciden.');
      return;
    }
    setSavingPassword(true);
    try {
      await updateOwnPassword(newPassword);
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : 'No se pudo actualizar la contraseña.');
    } finally {
      setSavingPassword(false);
    }
  };

  const handleConfirmLeaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canConfirmLeave) return;
    setLeaveError('');
    setLeaving(true);
    try {
      await leaveCompany();
      setLeaveModalOpen(false);
    } catch (err) {
      setLeaveError(
        err instanceof Error ? err.message : 'No se pudo completar la salida de la empresa.'
      );
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto px-5 pb-10 pt-2 md:px-8">
      <div className="mx-auto w-full max-w-3xl space-y-5">
        {/* Tarjeta 1: Datos Personales (Editables) */}
        <Card title="Datos Personales">
          <form onSubmit={(e) => void handleSavePersonal(e)} className="space-y-5">
            {/* Avatar + Upload Trigger */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="relative">
                {currentProfile.avatar_url ? (
                  <img
                    src={currentProfile.avatar_url}
                    alt={currentProfile.full_name}
                    className="h-20 w-20 rounded-full object-cover border border-[#E2E8F0]"
                  />
                ) : (
                  <div className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-100 text-[#64748B] border border-[#E2E8F0]">
                    <User className="h-9 w-9" strokeWidth={1.6} />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => void handleAvatarSelected(e)}
                  className="hidden"
                />
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="xs"
                    loading={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Camera className="h-3.5 w-3.5" strokeWidth={1.75} />
                    {currentProfile.avatar_url ? 'Cambiar foto' : 'Subir foto'}
                  </Button>
                </div>
                <p className="text-[12px] text-[#64748B]">
                  {userEmail || currentProfile.email || 'JPG, PNG o WEBP · Máx. 5 MB'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FieldGroup label="Nombre completo" required>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Tu nombre completo"
                  className="ent-input"
                />
              </FieldGroup>

              <FieldGroup label="Teléfono de contacto">
                <input
                  type="text"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+51 999 888 777"
                  className="ent-input font-mono"
                />
              </FieldGroup>

              <FieldGroup label="Documento de identidad">
                <input
                  type="text"
                  value={documentId}
                  onChange={(e) => setDocumentId(e.target.value)}
                  placeholder="DNI / Identificación"
                  className="ent-input font-mono"
                />
              </FieldGroup>

              <FieldGroup label="Contacto de emergencia">
                <input
                  type="text"
                  value={emergencyContact}
                  onChange={(e) => setEmergencyContact(e.target.value)}
                  placeholder="Nombre y teléfono de emergencia"
                  className="ent-input"
                />
              </FieldGroup>
            </div>

            {/* Habilidades */}
            <div className="space-y-2">
              <label className="ent-label">Habilidades</label>
              <div className="flex flex-wrap gap-1.5">
                {skills.length === 0 ? (
                  <span className="text-[12.5px] text-[#64748B]">
                    Sin habilidades registradas todavía.
                  </span>
                ) : (
                  skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-1 text-[12px] font-medium text-[#334155]"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => setSkills((prev) => prev.filter((s) => s !== skill))}
                        className="text-[#94A3B8] hover:text-[#DC2626]"
                        aria-label={`Quitar ${skill}`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))
                )}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newSkill}
                  onChange={(e) => setNewSkill(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSkill();
                    }
                  }}
                  placeholder="Agregar habilidad (ej. Montacargas, SAP, Excel)..."
                  className="ent-input flex-1"
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!newSkill.trim()}
                  onClick={handleAddSkill}
                >
                  <Plus className="h-3.5 w-3.5" />
                  Añadir
                </Button>
              </div>
            </div>

            <div className="flex justify-end border-t border-[#F1F5F9] pt-4">
              <Button type="submit" variant="primary" size="sm" loading={savingProfile}>
                <Check className="h-4 w-4" strokeWidth={2} />
                Guardar cambios
              </Button>
            </div>
          </form>
        </Card>

        {/* Tarjeta 2: Información Laboral (Solo Lectura) */}
        <Card title="Información Laboral">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Empresa actual</span>
              <p className="mt-1 flex items-center gap-1.5 text-[13.5px] font-semibold text-[#0F172A]">
                <Briefcase className="h-3.5 w-3.5 text-[#64748B]" />
                {company?.name ?? 'Sin empresa'}
              </p>
            </div>

            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Cargo</span>
              <p className="mt-1 text-[13.5px] font-semibold text-[#0F172A]">
                {getMemberDisplayTitle(currentProfile, companyRoles)}
              </p>
            </div>

            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Rol de sistema</span>
              <div className="mt-1">
                <RoleBadge role={currentProfile.role} roleId={currentProfile.role_id} />
              </div>
            </div>

            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Departamento</span>
              <p className="mt-1 text-[13.5px] font-medium text-[#0F172A]">
                {dept?.name ?? 'General'}
              </p>
            </div>

            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Jefe directo</span>
              <p className="mt-1 text-[13.5px] font-medium text-[#0F172A]">
                {supervisor ? supervisor.full_name : 'Dirección General'}
              </p>
            </div>

            <div>
              <span className="text-[11.5px] font-medium text-[#64748B]">Horario asignado</span>
              <p className="mt-1 font-mono text-[12.5px] font-medium text-[#0F172A]">
                {currentProfile.shift_start} – {currentProfile.shift_end}
              </p>
              <p className="text-[11.5px] text-[#64748B]">
                {currentProfile.work_days.join(', ')}
              </p>
            </div>
          </div>
        </Card>

        {/* Tarjeta 3: Seguridad de Cuenta */}
        <Card title="Seguridad de Cuenta">
          <form onSubmit={(e) => void handleSavePassword(e)} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FieldGroup label="Nueva contraseña" required>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordError) setPasswordError('');
                  }}
                  placeholder="Mínimo 6 caracteres"
                  className="ent-input"
                />
              </FieldGroup>

              <FieldGroup label="Confirmar nueva contraseña" required>
                <input
                  type="password"
                  minLength={6}
                  required
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordError) setPasswordError('');
                  }}
                  placeholder="Repite la contraseña"
                  className="ent-input"
                />
              </FieldGroup>
            </div>

            {passwordError && (
              <p className="text-[12px] font-medium text-[#DC2626]">{passwordError}</p>
            )}

            <div className="flex justify-end border-t border-[#F1F5F9] pt-4">
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                loading={savingPassword}
                disabled={!newPassword || !confirmPassword}
              >
                <KeyRound className="h-3.5 w-3.5" strokeWidth={1.8} />
                Actualizar contraseña
              </Button>
            </div>
          </form>
        </Card>

        {/* Zona de Salida: Salir de la Empresa */}
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 flex-1">
              <h3 className="text-[14.5px] font-bold text-[#0F172A]">Salir de la empresa</h3>
              <p className="mt-1 text-[12.5px] text-[#64748B]">
                Desvincula tu cuenta de{' '}
                <span className="font-semibold text-[#334155]">
                  {company?.name ?? 'la organización actual'}
                </span>{' '}
                conservando tu historial.
              </p>
            </div>

            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                setConfirmCompanyInput('');
                setLeaveError('');
                setLeaveModalOpen(true);
              }}
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.8} />
              Salir de la empresa
            </Button>
          </div>
        </Card>
      </div>

      {/* Modal de Confirmación: Salir de la Empresa */}
      <Modal
        open={leaveModalOpen}
        onClose={() => {
          if (!leaving) setLeaveModalOpen(false);
        }}
        title="Confirmar salida de la empresa"
        subtitle={company?.name}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={(e) => void handleConfirmLeaveCompany(e)} className="space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[12.5px] text-[#991B1B]">
            <AlertTriangle className="mt-0.5 h-4.5 w-4.5 shrink-0 text-[#DC2626]" />
            <div className="space-y-1">
              <p className="font-semibold">Al salir de la empresa:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                <li>Perderás acceso a los canales, metas y tableros actuales.</li>
                <li>Tus tareas pendientes quedarán sin asignar para que tu jefe las reasigne.</li>
                <li>Se conservará el historial pasado de tareas completadas para auditoría.</li>
              </ul>
            </div>
          </div>

          <FieldGroup
            label={`Escribe "${expectedConfirmText}" para confirmar`}
            required
          >
            <input
              type="text"
              required
              value={confirmCompanyInput}
              onChange={(e) => setConfirmCompanyInput(e.target.value)}
              placeholder={expectedConfirmText}
              className="ent-input"
              autoFocus
            />
          </FieldGroup>

          {leaveError && (
            <div className="rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[12.5px] font-medium text-[#DC2626]">
              {leaveError}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#F1F5F9] pt-4">
            <Button
              variant="tertiary"
              onClick={() => setLeaveModalOpen(false)}
              disabled={leaving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="destructive"
              loading={leaving}
              disabled={!canConfirmLeave || leaving}
            >
              Confirmar salida
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
