import { Session } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabaseClient';
import { normalizeUserProfile } from './teamService';
import { UserProfile } from '../types/stre';

export const authService = {
  isConfigured(): boolean {
    return isSupabaseConfigured();
  },

  async getSession(): Promise<Session | null> {
    if (!isSupabaseConfigured()) return null;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  onAuthStateChange(callback: (session: Session | null) => void): () => void {
    if (!isSupabaseConfigured()) return () => {};
    const supabase = getSupabaseClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      callback(session);
    });
    return () => subscription.unsubscribe();
  },

  async signIn(email: string, password: string): Promise<Session> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('No se pudo establecer la sesión.');
    return data.session;
  },

  async signUp(email: string, password: string): Promise<{ session: Session | null; needsEmailConfirmation: boolean }> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
    });
    if (error) throw new Error(error.message);
    return {
      session: data.session,
      needsEmailConfirmation: !data.session,
    };
  },

  async signOut(): Promise<void> {
    if (!isSupabaseConfigured()) return;
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw new Error(error.message);
  },

  async fetchProfileByUserId(userId: string): Promise<UserProfile | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return data ? normalizeUserProfile(data as Record<string, unknown>, 1) : null;
  },

  async bootstrapCompanyOnboarding(payload: {
    companyName: string;
    sector: string;
    mission: string;
    vision: string;
    fullName: string;
    jobTitle: string;
    departmentName?: string;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('bootstrap_company', {
      p_company_name: payload.companyName,
      p_sector: payload.sector,
      p_mission: payload.mission,
      p_vision: payload.vision,
      p_full_name: payload.fullName,
      p_job_title: payload.jobTitle,
      p_department_name: payload.departmentName || 'Dirección General',
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async joinExistingCompany(payload: {
    companyId: string;
    fullName: string;
    jobTitle: string;
    role: 'jefe' | 'operario';
    departmentName?: string;
  }): Promise<string> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc('join_company_as_member', {
      p_company_id: payload.companyId.trim(),
      p_full_name: payload.fullName,
      p_job_title: payload.jobTitle,
      p_role: payload.role,
      p_department_name: payload.departmentName?.trim() || null,
    });
    if (error) throw new Error(error.message);
    return String(data);
  },

  async updatePassword(newPassword: string): Promise<void> {
    if (newPassword.length < 6) {
      throw new Error('La nueva contraseña debe tener al menos 6 caracteres.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) throw new Error(error.message);
  },

  async leaveCompany(): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.rpc('leave_company');
    if (error) throw new Error(error.message);
  },
};
