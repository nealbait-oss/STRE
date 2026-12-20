import { getSupabaseClient } from './supabaseClient';
import { TaskEvidence } from '../types/stre';

export const EVIDENCE_BUCKET = 'task-evidences';
const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/heic',
  'image/heif',
  'image/avif',
]);
const ALLOWED_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'heif', 'avif']);

function inferExtension(file: File): string {
  const fromMime: Record<string, string> = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'image/avif': 'avif',
  };
  if (fromMime[file.type]) return fromMime[file.type];
  const ext = file.name.split('.').pop()?.toLowerCase();
  return ext && /^[a-z0-9]{2,5}$/.test(ext) ? ext : 'png';
}

export function validateImageFile(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mimeOk = file.type
    ? file.type.startsWith('image/') && ALLOWED_MIME.has(file.type.toLowerCase())
    : ALLOWED_EXT.has(ext);
  if (!mimeOk && !ALLOWED_EXT.has(ext)) {
    return `Formato no admitido (${file.name || file.type}). Usa PNG, JPG, WEBP o GIF.`;
  }
  if (file.size > MAX_FILE_BYTES) {
    return `El archivo "${file.name}" supera el límite de 10 MB.`;
  }
  return null;
}

export function extractImageFilesFromClipboard(clipboardData: DataTransfer | null): File[] {
  if (!clipboardData) return [];
  const extracted: File[] = [];
  for (let i = 0; i < clipboardData.items.length; i += 1) {
    const item = clipboardData.items[i];
    if (item.kind === 'file' && item.type.startsWith('image/')) {
      const blob = item.getAsFile();
      if (blob) {
        const ext = blob.type === 'image/jpeg' ? 'jpg' : blob.type === 'image/webp' ? 'webp' : 'png';
        const namedFile =
          blob.name && blob.name !== 'image.png'
            ? blob
            : new File([blob], `captura-${Date.now()}-${i + 1}.${ext}`, { type: blob.type || 'image/png' });
        extracted.push(namedFile);
      }
    }
  }
  return extracted;
}

export const evidenceService = {
  async listCompanyEvidences(taskIds: string[]): Promise<TaskEvidence[]> {
    if (taskIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('task_evidences')
      .select('*')
      .in('task_id', taskIds)
      .order('created_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as TaskEvidence[];
  },

  async uploadImageToStorage(
    companyId: string,
    folder: string,
    file: File
  ): Promise<string> {
    const validationErr = validateImageFile(file);
    if (validationErr) throw new Error(validationErr);

    const supabase = getSupabaseClient();
    const ext = inferExtension(file);
    const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const objectPath = `${companyId}/${folder}/${uniqueName}`;

    const { error: uploadError } = await supabase.storage
      .from(EVIDENCE_BUCKET)
      .upload(objectPath, file, {
        cacheControl: '3600',
        contentType: file.type || `image/${ext}`,
        upsert: false,
      });

    if (uploadError) {
      throw new Error(
        `Error al subir imagen a Storage (${EVIDENCE_BUCKET}): ${uploadError.message}`
      );
    }

    const { data } = supabase.storage.from(EVIDENCE_BUCKET).getPublicUrl(objectPath);
    if (!data?.publicUrl) {
      throw new Error('No se pudo obtener la URL pública de la captura subida.');
    }
    return data.publicUrl;
  },

  async submitTaskEvidences(
    companyId: string,
    taskId: string,
    uploaderId: string,
    files: File[],
    note: string
  ): Promise<TaskEvidence[]> {
    if (files.length === 0) {
      throw new Error('Debes adjuntar al menos 1 captura de evidencia antes de enviar.');
    }

    const uploadedUrls = await Promise.all(
      files.map((file) => this.uploadImageToStorage(companyId, `task-${taskId}`, file))
    );

    const supabase = getSupabaseClient();
    const rows = uploadedUrls.map((imageUrl, idx) => ({
      task_id: taskId,
      uploaded_by: uploaderId,
      image_url: imageUrl,
      note: idx === 0 ? note.trim() : '',
    }));

    const { data, error } = await supabase
      .from('task_evidences')
      .insert(rows)
      .select('*');

    if (error) throw new Error(error.message);
    return (data ?? []) as TaskEvidence[];
  },

  async uploadChatAttachment(
    companyId: string,
    channelId: string,
    file: File
  ): Promise<string> {
    return this.uploadImageToStorage(companyId, `chat-${channelId}`, file);
  },
};
