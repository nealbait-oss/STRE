import { getSupabaseClient } from './supabaseClient';
import { isCompanyOwner } from './rolesService';
import { teamService } from './teamService';
import {
  ChatChannel,
  ChatChannelMember,
  ChatChannelType,
  ChatMessage,
  Company,
  RolePermissions,
  UserProfile,
} from '../types/stre';

/**
 * Normaliza un nombre de canal a identificador slug estricto (`a-z`, `0-9`, `-`).
 * Ejemplo: "Planta Surco 1" -> "planta-surco-1".
 */
export function normalizeChannelName(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Normaliza entrada en vivo preservando un único guión final mientras el usuario escribe espacios.
 */
export function sanitizeChannelNameInput(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9-]+/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+/, '');
}

export function normalizeChannelRow(raw: Record<string, unknown>): ChatChannel {
  const rawName = String(raw.name ?? '');
  const normalizedName = normalizeChannelName(rawName) || rawName.toLowerCase();
  const channel_type: ChatChannelType =
    raw.channel_type === 'announcements' ? 'announcements' : 'messages';
  const allowed_posters = Array.isArray(raw.allowed_posters)
    ? Array.from(
        new Set(
          (raw.allowed_posters as unknown[])
            .map((id) => String(id).trim())
            .filter(Boolean)
        )
      )
    : [];

  return {
    id: String(raw.id ?? ''),
    company_id: String(raw.company_id ?? ''),
    department_id: raw.department_id ? String(raw.department_id) : null,
    name: normalizedName,
    description: String(raw.description ?? ''),
    channel_type,
    allowed_posters,
    created_by: raw.created_by ? String(raw.created_by) : null,
    created_at: String(raw.created_at ?? new Date().toISOString()),
  };
}

function isMissingColumnError(message: string): boolean {
  const low = message.toLowerCase();
  return (
    low.includes('does not exist') ||
    low.includes('schema cache') ||
    low.includes('pgrst204')
  );
}

export function canManageChannels(
  user: UserProfile | null,
  perms?: RolePermissions,
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (!user) return false;
  if (isCompanyOwner(user, company)) return true;
  if (perms) return perms.manage_channels;
  return user.role === 'gerente' || user.role === 'jefe';
}

export function canManageAnnouncementPosters(
  user: UserProfile | null,
  channel: Pick<ChatChannel, 'created_by'> | null,
  company?: Pick<Company, 'owner_id'> | null
): boolean {
  if (!user || !channel) return false;
  if (isCompanyOwner(user, company)) return true;
  return Boolean(channel.created_by && channel.created_by === user.id);
}

export function canUserPostInChannel(
  user: UserProfile | null,
  channel: ChatChannel | null,
  members: ChatChannelMember[],
  company?: Pick<Company, 'owner_id'> | null,
  perms?: RolePermissions
): boolean {
  if (!user || !channel) return false;
  if (isCompanyOwner(user, company)) return true;

  const isCreator = Boolean(channel.created_by && channel.created_by === user.id);
  const isMember = members.some(
    (m) => m.channel_id === channel.id && m.user_id === user.id
  );
  const isGlobal = Boolean(perms?.view_all_kpis);

  if (channel.channel_type === 'announcements') {
    if (isCreator) return true;
    return (isMember || isGlobal) && channel.allowed_posters.includes(user.id);
  }

  return isCreator || isMember || isGlobal;
}

export const chatService = {
  async listChannels(companyId: string): Promise<ChatChannel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channels')
      .select('*')
      .eq('company_id', companyId)
      .order('created_at', { ascending: true });
    if (error) throw new Error(error.message);
    return ((data ?? []) as Record<string, unknown>[]).map(normalizeChannelRow);
  },

  async listChannelMembers(channelIds: string[]): Promise<ChatChannelMember[]> {
    if (channelIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channel_members')
      .select('*')
      .in('channel_id', channelIds)
      .order('joined_at', { ascending: true });
    if (error) throw new Error(error.message);
    return (data ?? []) as ChatChannelMember[];
  },

  async listMessagesForChannels(channelIds: string[], limit = 250): Promise<ChatMessage[]> {
    if (channelIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .in('channel_id', channelIds)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []) as ChatMessage[];
  },

  async listChannelMessages(channelId: string, limit = 120): Promise<ChatMessage[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_messages')
      .select('*')
      .eq('channel_id', channelId)
      .order('created_at', { ascending: true })
      .limit(limit);
    if (error) throw new Error(error.message);
    return (data ?? []) as ChatMessage[];
  },

  async createChannel(
    companyId: string,
    actor: UserProfile,
    payload: {
      name: string;
      description: string;
      department_id: string | null;
      memberIds: string[];
      channel_type?: ChatChannelType;
      allowed_posters?: string[];
    },
    perms?: RolePermissions,
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<{ channel: ChatChannel; members: ChatChannelMember[] }> {
    if (!canManageChannels(actor, perms, company)) {
      throw new Error('Tu rol no tiene permiso para crear canales.');
    }

    const cleanName = normalizeChannelName(payload.name);
    if (!cleanName) {
      throw new Error('El nombre del canal debe contener letras o números.');
    }

    const channelType: ChatChannelType =
      payload.channel_type === 'announcements' ? 'announcements' : 'messages';
    const allowedPosters = Array.from(
      new Set((payload.allowed_posters ?? []).map((id) => id.trim()).filter(Boolean))
    );

    const baseRow = {
      company_id: companyId,
      department_id: payload.department_id,
      name: cleanName,
      description: payload.description.trim(),
      created_by: actor.id,
    };

    const supabase = getSupabaseClient();
    let { data, error } = await supabase
      .from('chat_channels')
      .insert({
        ...baseRow,
        channel_type: channelType,
        allowed_posters: allowedPosters,
      })
      .select('*')
      .single();

    if (error && isMissingColumnError(error.message)) {
      if (channelType === 'announcements') {
        throw new Error(
          'Aplica la migración SQL de Canales de Anuncios en Supabase para habilitar canales tipo Anuncios.'
        );
      }
      const retry = await supabase
        .from('chat_channels')
        .insert(baseRow)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw new Error(error.message);
    const channel = normalizeChannelRow(data as Record<string, unknown>);

    const uniqueMemberIds = Array.from(new Set([actor.id, ...payload.memberIds]));
    const memberRows = uniqueMemberIds.map((uid) => ({
      channel_id: channel.id,
      user_id: uid,
      added_by: actor.id,
    }));

    const { data: membersData, error: memErr } = await supabase
      .from('chat_channel_members')
      .insert(memberRows)
      .select('*');

    if (memErr) throw new Error(memErr.message);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Canal ${channel.channel_type === 'announcements' ? 'de anuncios ' : ''}creado: #${channel.name} (${uniqueMemberIds.length} participantes)`,
      'chat_channel',
      channel.id
    );

    return { channel, members: (membersData ?? []) as ChatChannelMember[] };
  },

  async updateChannel(
    companyId: string,
    actor: UserProfile,
    channelId: string,
    patch: {
      name?: string;
      description?: string;
      channel_type?: ChatChannelType;
      allowed_posters?: string[];
    },
    perms?: RolePermissions,
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<ChatChannel> {
    if (!canManageChannels(actor, perms, company)) {
      throw new Error('Tu rol no tiene permiso para editar canales.');
    }

    const payload: Record<string, unknown> = {};
    if (patch.name !== undefined) {
      const cleaned = normalizeChannelName(patch.name);
      if (!cleaned) {
        throw new Error('El nombre del canal debe contener letras o números.');
      }
      payload.name = cleaned;
    }
    if (patch.description !== undefined) {
      payload.description = patch.description.trim();
    }
    if (patch.channel_type !== undefined) {
      payload.channel_type =
        patch.channel_type === 'announcements' ? 'announcements' : 'messages';
    }
    if (patch.allowed_posters !== undefined) {
      payload.allowed_posters = Array.from(
        new Set(patch.allowed_posters.map((id) => id.trim()).filter(Boolean))
      );
    }

    const supabase = getSupabaseClient();
    let { data, error } = await supabase
      .from('chat_channels')
      .update(payload)
      .eq('id', channelId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (
      error &&
      isMissingColumnError(error.message) &&
      payload.channel_type === 'messages' &&
      payload.allowed_posters === undefined
    ) {
      const fallbackPayload = { ...payload };
      delete fallbackPayload.channel_type;
      const retry = await supabase
        .from('chat_channels')
        .update(fallbackPayload)
        .eq('id', channelId)
        .eq('company_id', companyId)
        .select('*')
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (error) throw new Error(error.message);
    const updated = normalizeChannelRow(data as Record<string, unknown>);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Canal actualizado: #${updated.name}`,
      'chat_channel',
      channelId
    );
    return updated;
  },

  async updateChannelAllowedPosters(
    companyId: string,
    actor: UserProfile,
    channel: ChatChannel,
    allowedPosters: string[],
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<ChatChannel> {
    if (!canManageAnnouncementPosters(actor, channel, company)) {
      throw new Error(
        'Solo el creador del canal o el creador de la empresa pueden gestionar quién publica anuncios.'
      );
    }

    const cleanPosters = Array.from(
      new Set(allowedPosters.map((id) => id.trim()).filter(Boolean))
    );

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channels')
      .update({ allowed_posters: cleanPosters })
      .eq('id', channel.id)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) {
      if (isMissingColumnError(error.message)) {
        throw new Error(
          'Aplica la migración SQL de Canales de Anuncios en Supabase para guardar permisos de publicación.'
        );
      }
      throw new Error(error.message);
    }

    const updated = normalizeChannelRow(data as Record<string, unknown>);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Permisos de anuncios actualizados en #${updated.name}`,
      'chat_channel',
      channel.id
    );
    return updated;
  },

  async deleteChannel(
    companyId: string,
    actor: UserProfile,
    channel: ChatChannel,
    perms?: RolePermissions,
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<void> {
    if (!canManageChannels(actor, perms, company)) {
      throw new Error('Tu rol no tiene permiso para eliminar canales.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('chat_channels')
      .delete()
      .eq('id', channel.id)
      .eq('company_id', companyId);
    if (error) throw new Error(error.message);

    await teamService.logAudit(
      companyId,
      actor.id,
      `Canal eliminado: #${channel.name}`,
      'chat_channel',
      channel.id
    );
  },

  async addChannelMember(
    companyId: string,
    actor: UserProfile,
    channelId: string,
    userId: string,
    perms?: RolePermissions,
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<ChatChannelMember> {
    if (!canManageChannels(actor, perms, company)) {
      throw new Error('Tu rol no tiene permiso para agregar miembros a un canal.');
    }
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channel_members')
      .insert({
        channel_id: channelId,
        user_id: userId,
        added_by: actor.id,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    await teamService.logAudit(
      companyId,
      actor.id,
      'Participante agregado a canal',
      'chat_channel',
      channelId
    );
    return data as ChatChannelMember;
  },

  async removeChannelMember(
    companyId: string,
    actor: UserProfile,
    channelId: string,
    userId: string,
    perms?: RolePermissions,
    company?: Pick<Company, 'owner_id'> | null
  ): Promise<void> {
    if (!canManageChannels(actor, perms, company)) {
      throw new Error('Tu rol no tiene permiso para remover miembros de un canal.');
    }
    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from('chat_channel_members')
      .delete()
      .eq('channel_id', channelId)
      .eq('user_id', userId);

    if (error) throw new Error(error.message);
    await teamService.logAudit(
      companyId,
      actor.id,
      'Participante removido de canal',
      'chat_channel',
      channelId
    );
  },

  async sendMessage(
    channelId: string,
    senderId: string,
    payload: {
      content: string;
      attachment_url?: string | null;
      linked_task_id?: string | null;
    }
  ): Promise<ChatMessage> {
    const text = payload.content.trim();
    if (!text && !payload.attachment_url && !payload.linked_task_id) {
      throw new Error('Escribe un mensaje, adjunta una captura o etiqueta una tarea.');
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_messages')
      .insert({
        channel_id: channelId,
        sender_id: senderId,
        content: text,
        attachment_url: payload.attachment_url ?? null,
        linked_task_id: payload.linked_task_id ?? null,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    return data as ChatMessage;
  },

  /**
   * Suscripción Realtime dedicada a nuevos mensajes en tiempo real.
   */
  subscribeToMessages(onInsert: (msg: ChatMessage) => void): () => void {
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`stre-chat-live-${Date.now()}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'chat_messages' },
        (payload) => {
          if (payload.new) {
            onInsert(payload.new as ChatMessage);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  },
};
