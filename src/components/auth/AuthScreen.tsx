import React, { useEffect, useState } from 'react';
import { Copy, Database, LogOut, Minus, Square, X } from 'lucide-react';
import { StreLogo } from '../common/StreLogo';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { authService } from '../../services/authService';
import {
  getSupabaseCredentials,
  saveRuntimeSupabaseCredentials,
} from '../../services/supabaseClient';
import { useStreStore } from '../../store/useStreStore';

export const AuthScreen: React.FC = () => {
  const authStatus = useStreStore((s) => s.authStatus);
  const userEmail = useStreStore((s) => s.userEmail);
  const initializeAuth = useStreStore((s) => s.initializeAuth);
  const handleSessionChange = useStreStore((s) => s.handleSessionChange);
  const signOut = useStreStore((s) => s.signOut);

  // Supabase connection form (when .env is not yet populated)
  const existingCreds = getSupabaseCredentials();
  const [sbUrl, setSbUrl] = useState(existingCreds.url);
  const [sbKey, setSbKey] = useState(existingCreds.anonKey);

  // Auth tabs: login | register
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Onboarding tabs: create company | join company
  const [onboardingTab, setOnboardingTab] = useState<'create' | 'join'>('create');
  const [companyName, setCompanyName] = useState('');
  const [sector, setSector] = useState('');
  const [mission, setMission] = useState('');
  const [vision, setVision] = useState('');
  const [fullName, setFullName] = useState('');
  const [createJobTitle, setCreateJobTitle] = useState('Gerente General');
  const [departmentName, setDepartmentName] = useState('Dirección General');

  // Join existing company fields
  const [joinCompanyId, setJoinCompanyId] = useState('');
  const [joinRole, setJoinRole] = useState<'jefe' | 'operario'>('operario');
  const [joinJobTitle, setJoinJobTitle] = useState('');
  const [joinDepartment, setJoinDepartment] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [isMaximized, setIsMaximized] = useState(false);

  const desktopBridge =
    typeof window !== 'undefined' ? window.electronAPI ?? window.streDesktop : undefined;
  const isTauri = Boolean(
    typeof window !== 'undefined' && (window.__TAURI__ || '__TAURI_INTERNALS__' in window)
  );
  const isDesktopApp = Boolean(desktopBridge?.isElectron || isTauri);

  useEffect(() => {
    if (desktopBridge) {
      desktopBridge.isMaximized().then(setIsMaximized).catch(() => {});
      return desktopBridge.onMaximizedChange((val) => setIsMaximized(val));
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      const win = window.__TAURI__.window.getCurrentWindow();
      win.isMaximized().then(setIsMaximized).catch(() => {});
    }
    return undefined;
  }, [desktopBridge, isTauri]);

  const handleMinimize = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowMinimize === 'function') {
        desktopBridge.windowMinimize();
      } else {
        desktopBridge.minimize();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      void window.__TAURI__.window.getCurrentWindow().minimize();
    }
  };

  const handleToggleMaximize = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowToggleMaximize === 'function') {
        desktopBridge.windowToggleMaximize();
      } else {
        desktopBridge.toggleMaximize();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      const win = window.__TAURI__.window.getCurrentWindow();
      void win.toggleMaximize().then(() => win.isMaximized().then(setIsMaximized));
    }
  };

  const handleClose = () => {
    if (desktopBridge) {
      if (typeof desktopBridge.windowClose === 'function') {
        desktopBridge.windowClose();
      } else {
        desktopBridge.close();
      }
      return;
    }
    if (isTauri && window.__TAURI__?.window?.getCurrentWindow) {
      void window.__TAURI__.window.getCurrentWindow().close();
    }
  };

  const handleSaveSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!sbUrl.trim() || !sbKey.trim()) {
      setError('Ingresa tanto la URL del proyecto como la Anon Key de Supabase.');
      return;
    }
    saveRuntimeSupabaseCredentials(sbUrl, sbKey);
    await initializeAuth();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setSubmitting(true);
    try {
      const session = await authService.signIn(email, password);
      await handleSessionChange(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Credenciales inválidas.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegisterAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (password.length < 6) {
      setError('La contraseña debe tener al menos 6 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      const { session, needsEmailConfirmation } = await authService.signUp(email, password);
      if (session) {
        await handleSessionChange(session);
      } else if (needsEmailConfirmation) {
        setInfo(
          'Cuenta creada. Confirma tu correo electrónico desde el enlace enviado por Supabase y luego inicia sesión.'
        );
        setAuthTab('login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar la cuenta.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!companyName.trim() || !fullName.trim()) {
      setError('Completa el nombre de la empresa y tu nombre completo.');
      return;
    }
    setSubmitting(true);
    try {
      await authService.bootstrapCompanyOnboarding({
        companyName,
        sector: sector || 'Operaciones y Servicios',
        mission,
        vision,
        fullName,
        jobTitle: createJobTitle.trim() || 'Gerente General',
        departmentName: departmentName || 'Dirección General',
      });
      const session = await authService.getSession();
      await handleSessionChange(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo inicializar la empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoinCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!joinCompanyId.trim() || !fullName.trim()) {
      setError('Ingresa el ID de empresa y tu nombre completo.');
      return;
    }
    setSubmitting(true);
    try {
      await authService.joinExistingCompany({
        companyId: joinCompanyId,
        fullName,
        jobTitle: joinJobTitle.trim() || (joinRole === 'jefe' ? 'Jefe' : 'Operario'),
        role: joinRole,
        departmentName: joinDepartment,
      });
      const session = await authService.getSession();
      await handleSessionChange(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo unir a la empresa.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex h-[100dvh] min-h-[100dvh] w-screen max-w-[100vw] overflow-hidden flex-col bg-[#F8FAFC] text-[#0F172A]">
      {/* Minimal Top Bar + Desktop Window Controls */}
      <header
        data-tauri-drag-region
        className={`flex h-14 shrink-0 items-center justify-between bg-[#0F172A] pl-4 sm:pl-6 ${
          isDesktopApp ? 'app-drag-region pr-0' : 'pr-4 sm:pr-6'
        } text-white shadow-sm select-none`}
      >
        <StreLogo size={24} showWordmark variant="dark" />
        <div className="app-no-drag flex h-full items-center gap-2 sm:gap-3 text-[11.5px] text-[#CBD5E1]">
          {authStatus === 'needs_onboarding' && userEmail && (
            <div className={`flex items-center gap-2 ${isDesktopApp ? 'pr-2' : ''}`}>
              <span className="max-w-[140px] truncate sm:max-w-none font-mono text-[#E2E8F0]">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 py-1 text-[11.5px] font-medium text-white hover:bg-white/20 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.6} />
                Cerrar sesión
              </button>
            </div>
          )}

          {isDesktopApp && (
            <div className="app-no-drag flex h-full items-center">
              <button
                type="button"
                onClick={handleMinimize}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors"
                title="Minimizar"
                aria-label="Minimizar ventana"
              >
                <Minus className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={handleToggleMaximize}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-white/10 hover:text-white transition-colors"
                title={isMaximized ? 'Restaurar' : 'Maximizar'}
                aria-label={isMaximized ? 'Restaurar ventana' : 'Maximizar ventana'}
              >
                {isMaximized ? (
                  <Copy className="h-3 w-3" strokeWidth={1.75} />
                ) : (
                  <Square className="h-3 w-3" strokeWidth={1.75} />
                )}
              </button>
              <button
                type="button"
                onClick={handleClose}
                className="app-no-drag flex h-full w-10 items-center justify-center text-[#94A3B8] hover:bg-red-500/80 hover:text-white transition-colors"
                title="Cerrar"
                aria-label="Cerrar aplicación"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center overflow-y-auto p-6">
        <div className="w-full max-w-[460px] rounded-xl border border-[#E2E8F0] bg-[#FFFFFF]">
          {/* CASE 1: Supabase Credentials Needed */}
          {authStatus === 'unconfigured' && (
            <div className="p-6 space-y-5">
              <div>
                <div className="mb-2 inline-flex items-center gap-2 font-mono text-[11px] text-[#475569]">
                  <Database className="h-3.5 w-3.5" strokeWidth={1.5} />
                  CONEXIÓN A POSTGRESQL / SUPABASE
                </div>
                <h1 className="text-[16px] font-semibold text-[#0F172A]">
                  Conectar instancia de producción
                </h1>
                <p className="mt-1 text-[12px] text-[#475569] leading-relaxed">
                  Configura <code className="font-mono text-[#334155]">VITE_SUPABASE_URL</code> y{' '}
                  <code className="font-mono text-[#334155]">VITE_SUPABASE_ANON_KEY</code> en tu
                  archivo <code className="font-mono text-[#334155]">.env</code> o ingrésalos aquí
                  para conectar con tu base de datos.
                </p>
              </div>

              <form onSubmit={handleSaveSupabase} className="space-y-3.5">
                <FieldGroup label="Supabase Project URL" required>
                  <input
                    type="url"
                    required
                    value={sbUrl}
                    onChange={(e) => setSbUrl(e.target.value)}
                    placeholder="https://xxxxxxxxxxxx.supabase.co"
                    className="ent-input font-mono"
                  />
                </FieldGroup>

                <FieldGroup
                  label="Supabase Anon Key"
                  required
                  hint="Asegúrate de haber ejecutado supabase/schema.sql en el SQL Editor."
                >
                  <input
                    type="password"
                    required
                    value={sbKey}
                    onChange={(e) => setSbKey(e.target.value)}
                    placeholder="tu-clave-anon-publica"
                    className="ent-input font-mono"
                  />
                </FieldGroup>

                {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}

                <Button type="submit" variant="primary" size="md" className="w-full">
                  Conectar a Supabase
                </Button>
              </form>
            </div>
          )}

          {/* CASE 2: Unauthenticated (Login / Sign Up) */}
          {authStatus === 'unauthenticated' && (
            <div className="p-6 space-y-5">
              <div>
                <h1 className="text-[16px] font-semibold text-[#0F172A]">
                  Acceso corporativo STRE
                </h1>
                <p className="mt-1 text-[12px] text-[#475569]">
                  Inicia sesión con tu cuenta empresarial o registra un acceso nuevo.
                </p>
              </div>

              <div className="grid grid-cols-2 border-b border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('login');
                    setError('');
                  }}
                  className={`relative py-2 text-[12px] font-medium transition-colors ${
                    authTab === 'login' ? 'text-[#0F172A]' : 'text-[#64748B] hover:text-[#334155]'
                  }`}
                >
                  Iniciar sesión
                  {authTab === 'login' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab('register');
                    setError('');
                  }}
                  className={`relative py-2 text-[12px] font-medium transition-colors ${
                    authTab === 'register'
                      ? 'text-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#334155]'
                  }`}
                >
                  Crear cuenta
                  {authTab === 'register' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
                  )}
                </button>
              </div>

              <form
                onSubmit={authTab === 'login' ? handleLogin : handleRegisterAccount}
                className="space-y-3.5"
              >
                <FieldGroup label="Correo corporativo" required>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nombre@empresa.com"
                    className="ent-input"
                  />
                </FieldGroup>

                <FieldGroup label="Contraseña" required>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="ent-input"
                  />
                </FieldGroup>

                {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}
                {info && <p className="text-[12px] text-[#16A34A]">{info}</p>}

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={submitting}
                  className="w-full"
                >
                  {authTab === 'login' ? 'Ingresar al sistema' : 'Registrar cuenta'}
                </Button>
              </form>
            </div>
          )}

          {/* CASE 3: Authenticated but needs Company Onboarding */}
          {authStatus === 'needs_onboarding' && (
            <div className="p-6 space-y-5">
              <div>
                <h1 className="text-[16px] font-semibold text-[#0F172A]">
                  Configuración inicial de empresa
                </h1>
                <p className="mt-1 text-[12px] text-[#475569]">
                  Registra tu organización como Gerente o incorpórate con el ID de una empresa
                  existente.
                </p>
              </div>

              <div className="grid grid-cols-2 border-b border-[#E2E8F0]">
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingTab('create');
                    setError('');
                  }}
                  className={`relative py-2 text-[12px] font-medium transition-colors ${
                    onboardingTab === 'create'
                      ? 'text-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#334155]'
                  }`}
                >
                  Registrar nueva empresa
                  {onboardingTab === 'create' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setOnboardingTab('join');
                    setError('');
                  }}
                  className={`relative py-2 text-[12px] font-medium transition-colors ${
                    onboardingTab === 'join'
                      ? 'text-[#0F172A]'
                      : 'text-[#64748B] hover:text-[#334155]'
                  }`}
                >
                  Unirse a empresa
                  {onboardingTab === 'join' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#2563EB]" />
                  )}
                </button>
              </div>

              {onboardingTab === 'create' ? (
                <form onSubmit={handleCreateCompany} className="space-y-3">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldGroup label="Nombre de empresa" required>
                      <input
                        type="text"
                        required
                        value={companyName}
                        onChange={(e) => setCompanyName(e.target.value)}
                        placeholder="Andina Logística S.A.C."
                        className="ent-input"
                      />
                    </FieldGroup>
                    <FieldGroup label="Rubro / Sector">
                      <input
                        type="text"
                        value={sector}
                        onChange={(e) => setSector(e.target.value)}
                        placeholder="Logística y Distribución"
                        className="ent-input"
                      />
                    </FieldGroup>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldGroup label="Tu nombre completo" required>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Elena Morales"
                        className="ent-input"
                      />
                    </FieldGroup>
                    <FieldGroup label="Cargo">
                      <input
                        type="text"
                        value={createJobTitle}
                        onChange={(e) => setCreateJobTitle(e.target.value)}
                        className="ent-input"
                      />
                    </FieldGroup>
                  </div>

                  <FieldGroup label="Departamento principal">
                    <input
                      type="text"
                      value={departmentName}
                      onChange={(e) => setDepartmentName(e.target.value)}
                      className="ent-input"
                    />
                  </FieldGroup>

                  <FieldGroup label="Visión estratégica">
                    <textarea
                      rows={2}
                      value={vision}
                      onChange={(e) => setVision(e.target.value)}
                      placeholder="Norte estratégico de la organización..."
                      className="ent-textarea resize-none"
                    />
                  </FieldGroup>

                  <FieldGroup label="Misión">
                    <textarea
                      rows={2}
                      value={mission}
                      onChange={(e) => setMission(e.target.value)}
                      placeholder="Propósito operativo de la organización..."
                      className="ent-textarea resize-none"
                    />
                  </FieldGroup>

                  {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    className="w-full"
                  >
                    Inicializar empresa como Gerente
                  </Button>
                </form>
              ) : (
                <form onSubmit={handleJoinCompany} className="space-y-3">
                  <FieldGroup
                    label="ID de empresa (UUID)"
                    required
                    hint="Solicita el ID de empresa al Gerente desde su menú de perfil."
                  >
                    <input
                      type="text"
                      required
                      value={joinCompanyId}
                      onChange={(e) => setJoinCompanyId(e.target.value)}
                      placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                      className="ent-input font-mono"
                    />
                  </FieldGroup>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldGroup label="Nombre completo" required>
                      <input
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="ent-input"
                      />
                    </FieldGroup>
                    <FieldGroup label="Cargo">
                      <input
                        type="text"
                        value={joinJobTitle}
                        onChange={(e) => setJoinJobTitle(e.target.value)}
                        placeholder={
                          joinRole === 'jefe'
                            ? 'Ej. Jefe de Planta (opcional)'
                            : 'Ej. Operario de Producción (opcional)'
                        }
                        className="ent-input"
                      />
                    </FieldGroup>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <FieldGroup label="Rol de acceso">
                      <select
                        value={joinRole}
                        onChange={(e) => setJoinRole(e.target.value as 'jefe' | 'operario')}
                        className="ent-input"
                      >
                        <option value="operario">Operario</option>
                        <option value="jefe">Jefe de Área</option>
                      </select>
                    </FieldGroup>
                    <FieldGroup label="Departamento (nombre)">
                      <input
                        type="text"
                        value={joinDepartment}
                        onChange={(e) => setJoinDepartment(e.target.value)}
                        placeholder="Operaciones"
                        className="ent-input"
                      />
                    </FieldGroup>
                  </div>

                  {error && <p className="text-[12px] text-[#DC2626]">{error}</p>}

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    loading={submitting}
                    className="w-full"
                  >
                    Incorporarse a la empresa
                  </Button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
