import { getSupabaseClient } from './supabaseClient';
import { teamService } from './teamService';
import {
  ChatChannel,
  ChatChannelMember,
  ChatMessage,
  UserProfile,
} from '../types/stre';

export function canManageChannels(user: UserProfile | null): boolean {
  return user?.role === 'gerente' || user?.role === 'jefe';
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
    return (data ?? []) as ChatChannel[];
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
    }
  ): Promise<{ channel: ChatChannel; members: ChatChannelMember[] }> {
    if (!canManageChannels(actor)) {
      throw new Error('Solo Gerencia o Jefatura de Área pueden crear canales.');
    }

    const cleanName = payload.name.trim().replace(/^#+/, '');
    if (!cleanName) throw new Error('El nombre del canal es obligatorio.');

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channels')
      .insert({
        company_id: companyId,
        department_id: payload.department_id,
        name: cleanName,
        description: payload.description.trim(),
        created_by: actor.id,
      })
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const channel = data as ChatChannel;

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
      `Canal creado: #${channel.name} (${uniqueMemberIds.length} participantes)`,
      'chat_channel',
      channel.id
    );

    return { channel, members: (membersData ?? []) as ChatChannelMember[] };
  },

  async updateChannel(
    companyId: string,
    actor: UserProfile,
    channelId: string,
    patch: { name?: string; description?: string }
  ): Promise<ChatChannel> {
    if (!canManageChannels(actor)) {
      throw new Error('Solo Gerencia o Jefatura pueden editar canales.');
    }

    const payload: Record<string, string> = {};
    if (patch.name !== undefined) {
      const cleaned = patch.name.trim().replace(/^#+/, '');
      if (!cleaned) throw new Error('El nombre del canal no puede quedar vacío.');
      payload.name = cleaned;
    }
    if (patch.description !== undefined) {
      payload.description = patch.description.trim();
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from('chat_channels')
      .update(payload)
      .eq('id', channelId)
      .eq('company_id', companyId)
      .select('*')
      .single();

    if (error) throw new Error(error.message);
    const updated = data as ChatChannel;

    await teamService.logAudit(
      companyId,
      actor.id,
      `Canal actualizado: #${updated.name}`,
      'chat_channel',
      channelId
    );
    return updated;
  },

  async deleteChannel(
    companyId: string,
    actor: UserProfile,
    channel: ChatChannel
  ): Promise<void> {
    if (!canManageChannels(actor)) {
      throw new Error('Solo Gerencia o Jefatura pueden eliminar canales.');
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
    userId: string
  ): Promise<ChatChannelMember> {
    if (!canManageChannels(actor)) {
      throw new Error('Solo Gerencia o Jefatura pueden agregar miembros a un canal.');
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
    userId: string
  ): Promise<void> {
    if (!canManageChannels(actor)) {
      throw new Error('Solo Gerencia o Jefatura pueden remover miembros de un canal.');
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
