import {
  AIBottleneckFinding,
  AIConfig,
  AIControlDiagnosis,
  AIOperationalBreakdown,
  AIProvider,
  AISuggestedTask,
  Company,
  Department,
  Objective,
  Task,
  TaskComment,
  TaskPriority,
  UserProfile,
} from '../types/stre';

export const DEFAULT_AI_MODELS: Record<AIProvider, string> = {
  groq: 'openai/gpt-oss-120b',
  gemini: 'gemini-2.0-flash',
  openai: 'gpt-4o-mini',
  deepseek: 'deepseek-chat',
};

const VALID_PROVIDERS: AIProvider[] = ['groq', 'gemini', 'openai', 'deepseek'];

function isValidProvider(value: unknown): value is AIProvider {
  return typeof value === 'string' && (VALID_PROVIDERS as string[]).includes(value);
}

const RUNTIME_AI_KEY = 'stre_ai_runtime_config';

export function getAIConfig(): AIConfig {
  const rawEnvProvider = (import.meta.env.VITE_AI_PROVIDER as string | undefined)?.trim().toLowerCase();
  const envKey = (import.meta.env.VITE_AI_API_KEY as string | undefined)?.trim() ?? '';
  const envModel = (import.meta.env.VITE_AI_MODEL as string | undefined)?.trim() ?? '';
  const defaultEnvProvider: AIProvider = isValidProvider(rawEnvProvider)
    ? rawEnvProvider
    : envKey.startsWith('gsk_')
    ? 'groq'
    : 'gemini';

  try {
    const storedRaw = window.localStorage.getItem(RUNTIME_AI_KEY);
    if (storedRaw) {
      const parsed = JSON.parse(storedRaw) as Partial<AIConfig>;
      const provider: AIProvider = isValidProvider(parsed.provider)
        ? parsed.provider
        : defaultEnvProvider;
      return {
        provider,
        apiKey: (parsed.apiKey ?? envKey).trim(),
        model: (parsed.model ?? envModel) || DEFAULT_AI_MODELS[provider],
      };
    }
  } catch {
    // ignore storage read error
  }

  return {
    provider: defaultEnvProvider,
    apiKey: envKey,
    model: envModel || DEFAULT_AI_MODELS[defaultEnvProvider],
  };
}

export function saveRuntimeAIConfig(config: AIConfig): void {
  window.localStorage.setItem(RUNTIME_AI_KEY, JSON.stringify(config));
}

function addDaysISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function extractJsonBlock(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1].trim();
  const firstBrace = raw.indexOf('{');
  const lastBrace = raw.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return raw.slice(firstBrace, lastBrace + 1);
  }
  return raw.trim();
}

async function callProviderJson(
  config: AIConfig,
  systemPrompt: string,
  userPayload: unknown
): Promise<Record<string, unknown>> {
  if (!config.apiKey.trim()) {
    throw new Error(
      'No hay una API Key de IA configurada. Configura VITE_AI_API_KEY en .env o ingrésala en Configuración → Motor de IA.'
    );
  }

  const model = config.model.trim() || DEFAULT_AI_MODELS[config.provider];
  const userText = JSON.stringify(userPayload);
  let rawText = '';

  if (config.provider === 'gemini') {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Error Gemini API (${res.status}): ${errBody.slice(0, 180)}`);
    }
    const json = await res.json();
    rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  } else {
    const endpoint =
      config.provider === 'groq'
        ? 'https://api.groq.com/openai/v1/chat/completions'
        : config.provider === 'openai'
        ? 'https://api.openai.com/v1/chat/completions'
        : 'https://api.deepseek.com/chat/completions';

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.apiKey.trim()}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userText },
        ],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(
        `Error ${config.provider.toUpperCase()} API (${res.status}): ${errBody.slice(0, 180)}`
      );
    }
    const json = await res.json();
    rawText = json?.choices?.[0]?.message?.content ?? '';
  }

  if (!rawText) {
    throw new Error('El proveedor de IA devolvió una respuesta vacía.');
  }

  try {
    const parsed = JSON.parse(extractJsonBlock(rawText));
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('JSON raíz inválido.');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new Error('La respuesta de la IA no cumplió el formato JSON estructurado esperado.');
  }
}

export const aiService = {
  /**
   * 1. Desglose Operativo de Objetivos:
   * Envía título del objetivo, rubro de la empresa y puestos reales (profiles)
   * y valida un array JSON listo para persistir en PostgreSQL (public.tasks).
   */
  async breakdownObjectiveIntoTasks(
    config: AIConfig,
    params: {
      objectiveTitle: string;
      objectiveDescription: string;
      objectiveDeadline: string;
      company: Company;
      profiles: UserProfile[];
      departments: Department[];
    }
  ): Promise<AIOperationalBreakdown> {
    const systemPrompt = `Eres un consultor senior de operaciones empresariales integrado en STRE.
Dado un objetivo estratégico, el rubro de la empresa y el directorio real de puestos (profiles), desglosa entre 3 y 5 tareas operativas concretas listas para insertarse en PostgreSQL.
Responde EXCLUSIVAMENTE con un JSON válido que siga exactamente esta estructura:
{
  "rationale": "Breve justificación operativa en español (máx 2 frases).",
  "tasks": [
    {
      "title": "Acción concreta y medible",
      "description": "Entregable verificable",
      "assigned_to": "id exacto de un profile proporcionado",
      "department_id": "department_id exacto correspondiente o null",
      "priority": "baja" | "media" | "alta",
      "requires_approval": boolean,
      "due_date": "YYYY-MM-DD"
    }
  ]
}
Usa SOLO UUIDs exactos presentes en profiles y departments. Si una tarea implica control financiero, ajuste de inventario o decisión crítica, marca requires_approval: true.`;

    const parsed = await callProviderJson(config, systemPrompt, {
      empresa: params.company.name,
      rubro: params.company.sector,
      vision: params.company.vision,
      fecha_actual: new Date().toISOString().slice(0, 10),
      objetivo: {
        titulo: params.objectiveTitle,
        descripcion: params.objectiveDescription,
        fecha_limite: params.objectiveDeadline,
      },
      departamentos: params.departments.map((d) => ({ id: d.id, nombre: d.name })),
      puestos: params.profiles.map((p) => ({
        id: p.id,
        nombre: p.full_name,
        cargo: p.job_title,
        rol: p.role,
        department_id: p.department_id,
      })),
    });

    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks : [];
    if (rawTasks.length === 0) {
      throw new Error('La IA no devolvió tareas válidas en el desglose.');
    }

    const profileMap = new Map(params.profiles.map((p) => [p.id, p]));
    const deptIds = new Set(params.departments.map((d) => d.id));
    const fallbackProfile = params.profiles[0] ?? null;

    const tasks: AISuggestedTask[] = rawTasks.slice(0, 6).map((item, idx) => {
      const rec = (item ?? {}) as Record<string, unknown>;
      const candidateAssignee =
        typeof rec.assigned_to === 'string' && profileMap.has(rec.assigned_to)
          ? profileMap.get(rec.assigned_to)!
          : fallbackProfile;

      const candidateDept =
        typeof rec.department_id === 'string' && deptIds.has(rec.department_id)
          ? rec.department_id
          : candidateAssignee?.department_id ?? null;

      const rawPriority = String(rec.priority ?? 'media').toLowerCase();
      const priority: TaskPriority =
        rawPriority === 'alta' || rawPriority === 'baja' ? rawPriority : 'media';

      const dueDate =
        typeof rec.due_date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rec.due_date)
          ? rec.due_date
          : addDaysISO(7 + idx * 7);

      return {
        title: String(rec.title ?? `Acción operativa ${idx + 1}`).trim(),
        description: String(rec.description ?? '').trim(),
        assigned_to: candidateAssignee?.id ?? null,
        department_id: candidateDept,
        priority,
        requires_approval: Boolean(rec.requires_approval),
        due_date: dueDate,
        selected: true,
      };
    });

    return {
      rationale: String(parsed.rationale ?? 'Plan operativo generado por IA.'),
      tasks,
    };
  },

  /**
   * 2. Análisis Real de Cuellos de Botella, Bloqueos y Sugerencias de Operarios:
   */
  async analyzeBottlenecksAndSuggestions(
    config: AIConfig,
    params: {
      company: Company;
      objectives: Objective[];
      tasks: Task[];
      comments: TaskComment[];
      profiles: UserProfile[];
      departments: Department[];
    }
  ): Promise<AIControlDiagnosis> {
    const today = new Date().toISOString().slice(0, 10);
    const systemPrompt = `Eres un director de control de gestión empresarial integrado en STRE.
Analiza los registros reales de PostgreSQL: objetivos en alerta/desviación, tareas vencidas o retenidas en en_validacion, bloqueos reportados (type="bloqueo") y sugerencias de mejora enviadas por operarios (type="sugerencia").
Responde EXCLUSIVAMENTE con JSON válido siguiendo este esquema:
{
  "overall_health": "estable" | "atencion" | "critico",
  "executive_summary": [
    "Línea 1: Estado general cuantitativo de la empresa.",
    "Línea 2: Principales cuellos de botella, tareas vencidas y bloqueos reportados.",
    "Línea 3: Prioridad inmediata y recomendación clave basada en las sugerencias del equipo."
  ],
  "operator_insights": ["Síntesis concreta de sugerencias o bloqueos relevantes de operarios"],
  "findings": [
    {
      "entity_label": "Nombre corto del objetivo o departamento afectado",
      "objective_id": "uuid exacto del objetivo o null",
      "department_id": "uuid exacto del departamento o null",
      "severity": "ok" | "at_risk" | "critical",
      "issue": "Descripción precisa del cuello de botella o desvío",
      "recommended_action": "Acción concreta ejecutable para gerencia/jefatura",
      "suggested_owner_id": "uuid exacto de un profile o null"
    }
  ]
}`;

    const relevantComments = params.comments
      .filter((c) => c.type === 'bloqueo' || c.type === 'sugerencia')
      .slice(-25);

    const parsed = await callProviderJson(config, systemPrompt, {
      empresa: params.company.name,
      rubro: params.company.sector,
      fecha_actual: today,
      departamentos: params.departments.map((d) => ({ id: d.id, name: d.name })),
      personal: params.profiles.map((p) => ({
        id: p.id,
        full_name: p.full_name,
        job_title: p.job_title,
        role: p.role,
        department_id: p.department_id,
      })),
      objetivos: params.objectives.map((o) => ({
        id: o.id,
        title: o.title,
        current_value: o.current_value,
        target_value: o.target_value,
        metric_unit: o.metric_unit,
        deadline: o.deadline,
        status: o.status,
        department_id: o.department_id,
        owner_id: o.owner_id,
      })),
      tareas: params.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        objective_id: t.objective_id,
        department_id: t.department_id,
        assigned_to: t.assigned_to,
        status: t.status,
        priority: t.priority,
        requires_approval: t.requires_approval,
        due_date: t.due_date,
        vencida: t.status !== 'completado' && t.due_date < today,
      })),
      bloqueos_y_sugerencias: relevantComments.map((c) => ({
        task_id: c.task_id,
        type: c.type,
        content: c.content,
        created_at: c.created_at,
      })),
    });

    const rawSummary = Array.isArray(parsed.executive_summary)
      ? parsed.executive_summary.map((s) => String(s))
      : [];

    const executiveSummary: [string, string, string] = [
      rawSummary[0] || 'Análisis ejecutado sobre el estado actual de objetivos y tareas.',
      rawSummary[1] || 'Revisa los hallazgos priorizados para atender bloqueos y aprobaciones.',
      rawSummary[2] || 'Asigna las acciones correctivas recomendadas a los responsables de área.',
    ];

    const validObjIds = new Set(params.objectives.map((o) => o.id));
    const validDeptIds = new Set(params.departments.map((d) => d.id));
    const validProfileIds = new Set(params.profiles.map((p) => p.id));

    const findings: AIBottleneckFinding[] = (Array.isArray(parsed.findings) ? parsed.findings : [])
      .slice(0, 8)
      .map((item) => {
        const rec = (item ?? {}) as Record<string, unknown>;
        const sev =
          rec.severity === 'critical' || rec.severity === 'at_risk' ? rec.severity : 'ok';
        return {
          entity_label: String(rec.entity_label ?? 'Operación'),
          objective_id:
            typeof rec.objective_id === 'string' && validObjIds.has(rec.objective_id)
              ? rec.objective_id
              : null,
          department_id:
            typeof rec.department_id === 'string' && validDeptIds.has(rec.department_id)
              ? rec.department_id
              : null,
          severity: sev,
          issue: String(rec.issue ?? ''),
          recommended_action: String(rec.recommended_action ?? ''),
          suggested_owner_id:
            typeof rec.suggested_owner_id === 'string' && validProfileIds.has(rec.suggested_owner_id)
              ? rec.suggested_owner_id
              : null,
        };
      });

    const overall =
      parsed.overall_health === 'critico' || parsed.overall_health === 'atencion'
        ? parsed.overall_health
        : 'estable';

    return {
      generated_at: new Date().toISOString(),
      overall_health: overall,
      executive_summary: executiveSummary,
      operator_insights: Array.isArray(parsed.operator_insights)
        ? parsed.operator_insights.map((s) => String(s))
        : [],
      findings,
    };
  },

  async testConnection(config: AIConfig): Promise<{ ok: boolean; message: string }> {
    try {
      await callProviderJson(
        config,
        'Responde únicamente con JSON: {"status":"ok"}',
        { ping: true }
      );
      return {
        ok: true,
        message: `Conexión verificada con ${config.provider.toUpperCase()} (${
          config.model || DEFAULT_AI_MODELS[config.provider]
        }).`,
      };
    } catch (err) {
      return {
        ok: false,
        message: err instanceof Error ? err.message : 'No se pudo conectar con la API de IA.',
      };
    }
  },
};
