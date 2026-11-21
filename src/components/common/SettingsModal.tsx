import React, { useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { Modal } from './Modal';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { useStreStore } from '../../store/useStreStore';
import { AIProvider } from '../../types/stre';
import { aiService, DEFAULT_AI_MODELS } from '../../services/aiService';
import {
  clearRuntimeSupabaseCredentials,
  getSupabaseCredentials,
  saveRuntimeSupabaseCredentials,
} from '../../services/supabaseClient';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ open, onClose }) => {
  const aiConfig = useStreStore((s) => s.aiConfig);
  const setAIConfig = useStreStore((s) => s.setAIConfig);
  const initializeAuth = useStreStore((s) => s.initializeAuth);
  const signOut = useStreStore((s) => s.signOut);

  const creds = getSupabaseCredentials();
  const [tab, setTab] = useState<'ai' | 'database'>('ai');
  const [testingAI, setTestingAI] = useState(false);
  const [aiStatus, setAiStatus] = useState<{ ok: boolean; message: string } | null>(null);

  const [sbUrl, setSbUrl] = useState(creds.url);
  const [sbKey, setSbKey] = useState(creds.anonKey);

  const handleProviderChange = (provider: AIProvider) => {
    setAIConfig({ provider, model: DEFAULT_AI_MODELS[provider] });
    setAiStatus(null);
  };

  const handleTestAI = async () => {
    setTestingAI(true);
    const res = await aiService.testConnection(aiConfig);
    setAiStatus(res);
    setTestingAI(false);
  };

  const handleReconnectSupabase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sbUrl.trim() || !sbKey.trim()) return;
    saveRuntimeSupabaseCredentials(sbUrl, sbKey);
    onClose();
    await initializeAuth();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Configuración de producción"
      subtitle="Credenciales de Inteligencia Artificial y conexión a Supabase PostgreSQL."
      maxWidthClass="max-w-xl"
    >
      <div className="mb-4 flex border-b border-[#303030]">
        <button
          type="button"
          onClick={() => setTab('ai')}
          className={`relative px-3.5 py-2 text-[12px] font-medium transition-colors ${
            tab === 'ai' ? 'text-[#FFFFFF]' : 'text-[#A0A0A0] hover:text-[#F5F5F5]'
          }`}
        >
          Motor de IA
          {tab === 'ai' && (
            <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FFFFFF]" />
          )}
        </button>
        <button
          type="button"
          onClick={() => setTab('database')}
          className={`relative px-3.5 py-2 text-[12px] font-medium transition-colors ${
            tab === 'database' ? 'text-[#FFFFFF]' : 'text-[#A0A0A0] hover:text-[#F5F5F5]'
          }`}
        >
          Conexión Supabase
          {tab === 'database' && (
            <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#FFFFFF]" />
          )}
        </button>
      </div>

      {tab === 'ai' ? (
        <div className="space-y-4">
          <FieldGroup label="Proveedor REST">
            <div className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'groq', label: 'Groq' },
                  { id: 'gemini', label: 'Gemini' },
                  { id: 'openai', label: 'OpenAI' },
                  { id: 'deepseek', label: 'DeepSeek' },
                ] as { id: AIProvider; label: string }[]
              ).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleProviderChange(p.id)}
                  className={`h-8 rounded-[4px] border px-2.5 text-[12px] font-medium transition-colors ${
                    aiConfig.provider === p.id
                      ? 'border-[#FFFFFF] bg-[#202020] text-[#FFFFFF]'
                      : 'border-[#303030] bg-[#0D0D0D] text-[#A0A0A0] hover:border-[#484848] hover:text-[#F5F5F5]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </FieldGroup>

          <FieldGroup
            label={`API Key (${aiConfig.provider.toUpperCase()})`}
            hint="También puedes definir VITE_AI_API_KEY en el archivo .env."
          >
            <input
              type="password"
              value={aiConfig.apiKey}
              onChange={(e) => setAIConfig({ apiKey: e.target.value })}
              placeholder="Ingresa tu API Key real"
              className="ent-input font-mono"
            />
          </FieldGroup>

          <FieldGroup label="Modelo">
            <input
              type="text"
              value={aiConfig.model}
              onChange={(e) => setAIConfig({ model: e.target.value })}
              placeholder={DEFAULT_AI_MODELS[aiConfig.provider]}
              className="ent-input font-mono"
            />
          </FieldGroup>

          {aiStatus && (
            <div className="flex items-start gap-2 rounded-[4px] border border-[#303030] bg-[#1A1A1A] px-3 py-2.5 text-[12px] text-[#F5F5F5]">
              <span
                className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ backgroundColor: aiStatus.ok ? '#5E9E76' : '#C75B5B' }}
              />
              <span>{aiStatus.message}</span>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-[#262626] pt-3.5">
            <Button variant="secondary" onClick={() => void handleTestAI()} loading={testingAI}>
              <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} />
              Probar API
            </Button>
            <Button variant="primary" onClick={onClose}>
              Guardar
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={(e) => void handleReconnectSupabase(e)} className="space-y-4">
          <FieldGroup label="Supabase Project URL" required>
            <input
              type="url"
              required
              value={sbUrl}
              onChange={(e) => setSbUrl(e.target.value)}
              className="ent-input font-mono"
            />
          </FieldGroup>

          <FieldGroup label="Supabase Anon Key" required>
            <input
              type="password"
              required
              value={sbKey}
              onChange={(e) => setSbKey(e.target.value)}
              className="ent-input font-mono"
            />
          </FieldGroup>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#262626] pt-3.5">
            <Button
              variant="destructive"
              size="xs"
              onClick={() => {
                clearRuntimeSupabaseCredentials();
                onClose();
                void signOut().finally(() => void initializeAuth());
              }}
            >
              <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              Desconectar instancia
            </Button>
            <div className="flex gap-2">
              <Button variant="tertiary" onClick={onClose}>
                Cancelar
              </Button>
              <Button type="submit" variant="primary">
                Reconectar
              </Button>
            </div>
          </div>
        </form>
      )}
    </Modal>
  );
};
