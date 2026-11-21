import { createClient, SupabaseClient } from '@supabase/supabase-js';

const RUNTIME_URL_KEY = 'stre_supabase_url';
const RUNTIME_ANON_KEY = 'stre_supabase_anon_key';

let cachedClient: SupabaseClient | null = null;
let cachedSignature = '';

export function getSupabaseCredentials(): { url: string; anonKey: string } {
  const envUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const envKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

  if (envUrl && envKey) {
    return { url: envUrl, anonKey: envKey };
  }

  try {
    const runtimeUrl = window.localStorage.getItem(RUNTIME_URL_KEY)?.trim() ?? '';
    const runtimeKey = window.localStorage.getItem(RUNTIME_ANON_KEY)?.trim() ?? '';
    return { url: runtimeUrl, anonKey: runtimeKey };
  } catch {
    return { url: '', anonKey: '' };
  }
}

export function isSupabaseConfigured(): boolean {
  const { url, anonKey } = getSupabaseCredentials();
  return Boolean(url && anonKey && /^https?:\/\//i.test(url));
}

export function saveRuntimeSupabaseCredentials(url: string, anonKey: string): void {
  window.localStorage.setItem(RUNTIME_URL_KEY, url.trim());
  window.localStorage.setItem(RUNTIME_ANON_KEY, anonKey.trim());
  cachedClient = null;
  cachedSignature = '';
}

export function clearRuntimeSupabaseCredentials(): void {
  window.localStorage.removeItem(RUNTIME_URL_KEY);
  window.localStorage.removeItem(RUNTIME_ANON_KEY);
  cachedClient = null;
  cachedSignature = '';
}

export function getSupabaseClient(): SupabaseClient {
  const { url, anonKey } = getSupabaseCredentials();
  if (!url || !anonKey) {
    throw new Error(
      'Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.'
    );
  }
  const sig = `${url}::${anonKey}`;
  if (cachedClient && cachedSignature === sig) {
    return cachedClient;
  }
  cachedClient = createClient(url, anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedSignature = sig;
  return cachedClient;
}
