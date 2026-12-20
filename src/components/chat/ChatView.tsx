import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Edit2,
  Hash,
  ImagePlus,
  Lock,
  Megaphone,
  MessageSquare,
  Paperclip,
  Plus,
  Search,
  Send,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { useAuthRole } from '../../hooks/useAuthRole';
import {
  canManageTargetMember,
  getMemberDisplayTitle,
  getRoleDisplayName,
} from '../../services/rolesService';
import {
  canManageAnnouncementPosters,
  canUserPostInChannel,
  normalizeChannelName,
  sanitizeChannelNameInput,
} from '../../services/chatService';
import {
  extractImageFilesFromClipboard,
  validateImageFile,
} from '../../services/evidenceService';
import { formatTaskCode } from '../../services/tasksService';
import { ChatChannel, ChatChannelType } from '../../types/stre';
import { Button } from '../ui/Button';
import { FieldGroup } from '../ui/FormControls';
import { RoleBadge, TaskStatusIndicator } from '../ui/StatusIndicator';
import { Modal } from '../common/Modal';

export const ChatView: React.FC = () => {
  const currentProfile = useStreStore((s) => s.currentProfile);
  const profiles = useStreStore((s) => s.profiles);
  const departments = useStreStore((s) => s.departments);
  const tasks = useStreStore((s) => s.tasks);
  const chatChannels = useStreStore((s) => s.chatChannels);
  const chatMembers = useStreStore((s) => s.chatMembers);
  const chatMessages = useStreStore((s) => s.chatMessages);
  const activeChannelId = useStreStore((s) => s.activeChannelId);
  const unreadByChannel = useStreStore((s) => s.unreadByChannel);

  const selectChannel = useStreStore((s) => s.selectChannel);
  const createChatChannel = useStreStore((s) => s.createChatChannel);
  const updateChatChannel = useStreStore((s) => s.updateChatChannel);
  const toggleChannelPoster = useStreStore((s) => s.toggleChannelPoster);
  const deleteChatChannel = useStreStore((s) => s.deleteChatChannel);
  const addChatMember = useStreStore((s) => s.addChatMember);
  const removeChatMember = useStreStore((s) => s.removeChatMember);
  const sendChatMessage = useStreStore((s) => s.sendChatMessage);
  const navigateToTask = useStreStore((s) => s.navigateToTask);

  const {
    company,
    companyRoles,
    permissions,
    isCompanyOwner,
    canManageChannels,
    canViewAllKpis,
  } = useAuthRole();
  const isManager = isCompanyOwner || canManageChannels;

  const [channelOpened, setChannelOpened] = useState(false);
  const [channelSearch, setChannelSearch] = useState('');
  const [showMembersPanel, setShowMembersPanel] = useState(false);
  const [composerText, setComposerText] = useState('');
  const [attachedImage, setAttachedImage] = useState<{ file: File; url: string } | null>(null);
  const [linkedTaskId, setLinkedTaskId] = useState<string | null>(null);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [taskSearch, setTaskSearch] = useState('');
  const [sending, setSending] = useState(false);
  const [composerError, setComposerError] = useState('');
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Create / Edit Channel Modal
  const [channelModalOpen, setChannelModalOpen] = useState(false);
  const [editingChannel, setEditingChannel] = useState<ChatChannel | null>(null);
  const [chName, setChName] = useState('');
  const [chDesc, setChDesc] = useState('');
  const [chDeptId, setChDeptId] = useState('');
  const [chType, setChType] = useState<ChatChannelType>('messages');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [savingChannel, setSavingChannel] = useState(false);
  const [togglingPosterId, setTogglingPosterId] = useState<string | null>(null);
  const [confirmDeleteChannel, setConfirmDeleteChannel] = useState(false);
  const [deletingChannel, setDeletingChannel] = useState(false);

  // Add Member Select
  const [memberToAdd, setMemberToAdd] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  // Colaboradores sin view_all_kpis ni propiedad solo visualizan canales donde participan o que crearon
  const visibleChannels = useMemo(() => {
    if (!currentProfile) return [];
    if (isCompanyOwner || canViewAllKpis) return chatChannels;
    const myChannelIds = new Set(
      chatMembers.filter((m) => m.user_id === currentProfile.id).map((m) => m.channel_id)
    );
    return chatChannels.filter(
      (c) => myChannelIds.has(c.id) || c.created_by === currentProfile.id
    );
  }, [chatChannels, chatMembers, currentProfile, isCompanyOwner, canViewAllKpis]);

  const filteredChannels = useMemo(() => {
    const q = channelSearch.trim().toLowerCase();
    if (!q) return visibleChannels;
    return visibleChannels.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q))
    );
  }, [visibleChannels, channelSearch]);

  const activeChannel = useMemo(() => {
    if (!activeChannelId) return visibleChannels[0] ?? null;
    return visibleChannels.find((c) => c.id === activeChannelId) ?? visibleChannels[0] ?? null;
  }, [visibleChannels, activeChannelId]);

  const activeChannelMembers = useMemo(() => {
    if (!activeChannel) return [];
    const ids = chatMembers
      .filter((m) => m.channel_id === activeChannel.id)
      .map((m) => m.user_id);
    return ids
      .map((id) => profileMap.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [activeChannel, chatMembers, profileMap]);

  const activeChannelMemberIdSet = useMemo(
    () => new Set(activeChannelMembers.map((m) => m.id)),
    [activeChannelMembers]
  );

  const nonMembers = useMemo(
    () => profiles.filter((p) => !activeChannelMemberIdSet.has(p.id)),
    [profiles, activeChannelMemberIdSet]
  );

  const activeMessages = useMemo(() => {
    if (!activeChannel) return [];
    return chatMessages.filter((m) => m.channel_id === activeChannel.id);
  }, [activeChannel, chatMessages]);

  const messageCountByChannel = useMemo(() => {
    const map = new Map<string, number>();
    for (const msg of chatMessages) {
      map.set(msg.channel_id, (map.get(msg.channel_id) ?? 0) + 1);
    }
    return map;
  }, [chatMessages]);

  const filteredTasksForPicker = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (!q) return true;
        return `${formatTaskCode(t.id)} ${t.title}`.toLowerCase().includes(q);
      })
      .slice(0, 12);
  }, [tasks, taskSearch]);

  useEffect(() => {
    if (channelOpened) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [channelOpened, activeMessages.length, activeChannel?.id]);

  useEffect(() => {
    setConfirmDeleteChannel(false);
  }, [activeChannel?.id, channelOpened]);

  useEffect(() => {
    return () => {
      if (attachedImage) URL.revokeObjectURL(attachedImage.url);
    };
  }, [attachedImage]);

  const attachFile = (file: File) => {
    const err = validateImageFile(file);
    if (err) {
      setComposerError(err);
      return;
    }
    setComposerError('');
    if (attachedImage) URL.revokeObjectURL(attachedImage.url);
    setAttachedImage({ file, url: URL.createObjectURL(file) });
  };

  const clearAttachedImage = () => {
    if (attachedImage) URL.revokeObjectURL(attachedImage.url);
    setAttachedImage(null);
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const imgs = extractImageFilesFromClipboard(e.clipboardData);
    if (imgs.length > 0) {
      e.preventDefault();
      attachFile(imgs[0]);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeChannel) return;
    if (!composerText.trim() && !attachedImage && !linkedTaskId) return;

    setSending(true);
    setComposerError('');
    try {
      await sendChatMessage(activeChannel.id, {
        content: composerText,
        imageFile: attachedImage?.file ?? null,
        linkedTaskId,
      });
      setComposerText('');
      clearAttachedImage();
      setLinkedTaskId(null);
      setTaskPickerOpen(false);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : 'No se pudo enviar el mensaje.');
    } finally {
      setSending(false);
    }
  };

  const openCreateModal = () => {
    if (!isManager || !currentProfile) return;
    setEditingChannel(null);
    setChName('');
    setChDesc('');
    setChType('messages');
    setChDeptId(!canViewAllKpis ? currentProfile.department_id ?? '' : '');
    setSelectedMemberIds(
      profiles
        .filter(
          (p) =>
            p.id !== currentProfile.id &&
            (!currentProfile.department_id ||
              canViewAllKpis ||
              p.department_id === currentProfile.department_id)
        )
        .map((p) => p.id)
    );
    setChannelModalOpen(true);
  };

  const openEditModal = (channel: ChatChannel) => {
    if (!isManager && channel.created_by !== currentProfile?.id) return;
    setEditingChannel(channel);
    setChName(normalizeChannelName(channel.name));
    setChDesc(channel.description);
    setChType(channel.channel_type);
    setChDeptId(channel.department_id ?? '');
    setChannelModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedName = normalizeChannelName(chName);
    if (!normalizedName) return;
    setSavingChannel(true);
    try {
      if (editingChannel) {
        const canChangeType =
          canManageAnnouncementPosters(currentProfile, editingChannel, company) &&
          chType !== editingChannel.channel_type;
        await updateChatChannel(editingChannel.id, {
          name: normalizedName,
          description: chDesc,
          ...(canChangeType ? { channel_type: chType } : {}),
        });
      } else {
        await createChatChannel({
          name: normalizedName,
          description: chDesc,
          department_id: chDeptId || null,
          memberIds: selectedMemberIds,
          channel_type: chType,
        });
      }
      setChannelModalOpen(false);
    } finally {
      setSavingChannel(false);
    }
  };

  const handleTogglePoster = async (channelId: string, userId: string) => {
    if (togglingPosterId) return;
    setTogglingPosterId(userId);
    try {
      await toggleChannelPoster(channelId, userId);
    } finally {
      setTogglingPosterId(null);
    }
  };

  const toggleMemberSelection = (uid: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const linkedTaskPreview = linkedTaskId ? taskMap.get(linkedTaskId) ?? null : null;
  const isAnnouncementsChannel = activeChannel?.channel_type === 'announcements';
  const canPostInActiveChannel = canUserPostInChannel(
    currentProfile,
    activeChannel,
    chatMembers,
    company,
    permissions
  );
  const canManagePosters = canManageAnnouncementPosters(currentProfile, activeChannel, company);
  const normalizedChannelSlugPreview = normalizeChannelName(chName);
  const editingChannelLive = editingChannel
    ? chatChannels.find((c) => c.id === editingChannel.id) ?? editingChannel
    : null;
  const editingChannelMembers = useMemo(() => {
    if (!editingChannelLive) return [];
    const ids = chatMembers
      .filter((m) => m.channel_id === editingChannelLive.id)
      .map((m) => m.user_id);
    return ids
      .map((id) => profileMap.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [editingChannelLive, chatMembers, profileMap]);
  const canEditModalChannelType =
    !editingChannelLive ||
    canManageAnnouncementPosters(currentProfile, editingChannelLive, company);

  return (
    <div
      className={
        channelOpened && activeChannel
          ? 'flex h-full flex-col overflow-hidden p-0 md:px-8 md:pb-6 md:pt-2'
          : 'flex h-full flex-col overflow-hidden px-4 pb-6 pt-2 md:px-8'
      }
    >
      {/* STATE 1: Clean Stacked Channel Cards List */}
      {(!channelOpened || !activeChannel) && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div className="flex items-center gap-3">
              <span className="text-[13.5px] font-semibold text-[#0F172A] border-b-2 border-[#2563EB] pb-3 -mb-[13px]">
                Canales ({visibleChannels.length})
              </span>
            </div>
            {isManager && (
              <Button variant="primary" size="xs" onClick={openCreateModal}>
                <Plus className="h-3.5 w-3.5" strokeWidth={2} />
                Nuevo canal
              </Button>
            )}
          </div>

          {visibleChannels.length > 0 && (
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={channelSearch}
                onChange={(e) => setChannelSearch(e.target.value)}
                placeholder="Buscar canal..."
                aria-label="Buscar canal"
                className="ent-input pl-9 pr-10"
              />
              {channelSearch && (
                <button
                  type="button"
                  onClick={() => setChannelSearch('')}
                  aria-label="Limpiar búsqueda"
                  className="absolute right-2 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-lg text-[#94A3B8] hover:text-[#0F172A]"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {visibleChannels.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-12 text-center">
              <Hash className="mx-auto h-8 w-8 text-[#CBD5E1]" strokeWidth={1.6} />
              <p className="mt-2.5 text-[14px] font-semibold text-[#0F172A]">
                Sin canales disponibles
              </p>
              <p className="mt-1 text-[12.5px] text-[#64748B]">
                {isManager
                  ? 'Crea un canal por área o proyecto para coordinar con tu equipo.'
                  : 'Aún no has sido agregado a ningún canal.'}
              </p>
              {isManager && (
                <Button variant="primary" size="sm" className="mt-4" onClick={openCreateModal}>
                  <Plus className="h-4 w-4" />
                  Crear canal
                </Button>
              )}
            </div>
          ) : filteredChannels.length === 0 ? (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-6 py-10 text-center space-y-2.5">
              <p className="text-[13.5px] font-semibold text-[#334155]">
                Sin canales que coincidan con &ldquo;{channelSearch}&rdquo;
              </p>
              <Button variant="secondary" size="xs" onClick={() => setChannelSearch('')}>
                Limpiar búsqueda
              </Button>
            </div>
          ) : (
            <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] divide-y divide-[#F1F5F9]">
              {filteredChannels.map((ch) => {
                const msgCount = messageCountByChannel.get(ch.id) ?? 0;
                const unread = unreadByChannel[ch.id] ?? 0;
                const memCount = chatMembers.filter((m) => m.channel_id === ch.id).length;
                const isAnnouncement = ch.channel_type === 'announcements';

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      selectChannel(ch.id);
                      setChannelOpened(true);
                    }}
                    className="flex min-h-[64px] w-full items-center justify-between gap-4 px-4 py-3.5 md:px-5 md:py-4 text-left hover:bg-[#F8FAFC] transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-4">
                      <div
                        className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${
                          isAnnouncement
                            ? 'bg-amber-50 text-[#B45309]'
                            : 'bg-slate-100 text-[#0F172A]'
                        }`}
                      >
                        {isAnnouncement ? (
                          <Megaphone className="h-5 w-5" strokeWidth={1.8} />
                        ) : (
                          <Hash className="h-5 w-5" strokeWidth={1.8} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-mono text-[14.5px] font-bold text-[#0F172A]">
                            #{ch.name}
                          </p>
                          {isAnnouncement && (
                            <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309]">
                              <Megaphone className="h-2.5 w-2.5" strokeWidth={2} />
                              Anuncios
                            </span>
                          )}
                          {unread > 0 && (
                            <span className="rounded-full bg-blue-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-[#2563EB]">
                              {unread} nuevo{unread > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 text-[12.5px] text-[#64748B]">
                          <span>
                            {msgCount} {msgCount === 1 ? 'mensaje' : 'mensajes'}
                          </span>
                          <span>·</span>
                          <span>{memCount} miembros</span>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#475569]">
                            Activo
                            <span className="h-2 w-2 rounded-full bg-[#10B981]" />
                          </span>
                        </div>
                      </div>
                    </div>

                    <ChevronRight className="h-4.5 w-4.5 shrink-0 text-[#94A3B8]" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* STATE 2: Clean Open Channel Conversation */}
      {channelOpened && activeChannel && (
        <div className="flex flex-1 flex-col overflow-hidden rounded-none border-0 md:rounded-xl md:border md:border-[#E2E8F0] bg-[#FFFFFF]">
          {/* Lightweight Channel Bar */}
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[#F1F5F9] px-3 py-2.5 md:px-4 md:py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setChannelOpened(false);
                  setShowMembersPanel(false);
                  setConfirmDeleteChannel(false);
                }}
                className="inline-flex min-h-[44px] md:min-h-0 md:h-8 items-center gap-1.5 rounded-xl md:rounded-lg border border-[#E2E8F0] bg-[#FFFFFF] px-3 md:px-2.5 text-[13px] md:text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC]"
              >
                <ArrowLeft className="h-4 w-4 md:h-3.5 md:w-3.5" />
                <span className="md:hidden">Volver</span>
                <span className="hidden md:inline">Canales</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  {isAnnouncementsChannel ? (
                    <Megaphone className="h-4 w-4 shrink-0 text-[#B45309]" strokeWidth={2} />
                  ) : (
                    <Hash className="h-4 w-4 shrink-0 text-[#64748B]" strokeWidth={2} />
                  )}
                  <h2 className="truncate font-mono text-[14px] font-bold text-[#0F172A]">
                    {activeChannel.name}
                  </h2>
                  {isAnnouncementsChannel && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-200 bg-amber-50/70 px-2 py-0.5 text-[10.5px] font-semibold text-[#B45309]">
                      Anuncios
                    </span>
                  )}
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" title="Activo" />
                </div>
                {activeChannel.description && (
                  <p className="truncate text-[11.5px] text-[#64748B]">
                    {activeChannel.description}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {isManager &&
                (confirmDeleteChannel ? (
                  <div className="flex items-center gap-1.5">
                    <span className="hidden sm:inline text-[11.5px] font-medium text-[#DC2626]">
                      ¿Eliminar canal?
                    </span>
                    <Button
                      variant="destructive"
                      size="xs"
                      loading={deletingChannel}
                      onClick={() => {
                        if (deletingChannel) return;
                        setDeletingChannel(true);
                        void deleteChatChannel(activeChannel)
                          .then(() => {
                            setConfirmDeleteChannel(false);
                            setChannelOpened(false);
                          })
                          .finally(() => setDeletingChannel(false));
                      }}
                    >
                      Eliminar
                    </Button>
                    <Button
                      variant="tertiary"
                      size="xs"
                      disabled={deletingChannel}
                      onClick={() => setConfirmDeleteChannel(false)}
                    >
                      No
                    </Button>
                  </div>
                ) : (
                  <>
                    <Button
                      variant="tertiary"
                      size="xs"
                      onClick={() => openEditModal(activeChannel)}
                    >
                      <Edit2 className="h-3.5 w-3.5" strokeWidth={1.6} />
                      <span className="hidden sm:inline">Editar</span>
                    </Button>
                    <Button
                      variant="tertiary"
                      size="xs"
                      onClick={() => setConfirmDeleteChannel(true)}
                      title="Eliminar canal"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" strokeWidth={1.6} />
                    </Button>
                  </>
                ))}

              <Button
                variant={showMembersPanel ? 'secondary' : 'tertiary'}
                size="xs"
                onClick={() => setShowMembersPanel((v) => !v)}
              >
                <Users className="h-3.5 w-3.5" strokeWidth={1.6} />
                <span className="hidden sm:inline">Miembros</span> ({activeChannelMembers.length})
              </Button>
            </div>
          </div>

          <div className="relative flex flex-1 overflow-hidden">
            {/* Messages & Composer */}
            <section className="flex flex-1 flex-col overflow-hidden bg-[#F8FAFC]">
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                {activeMessages.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[#CBD5E1] bg-[#FFFFFF] px-4 py-8 text-center text-[12.5px] text-[#64748B]">
                    Inicio del canal{' '}
                    <span className="font-mono font-semibold text-[#0F172A]">
                      #{activeChannel.name}
                    </span>
                    .{' '}
                    {isAnnouncementsChannel
                      ? 'Canal oficial de anuncios e instructivos.'
                      : 'Escribe un mensaje, pega una captura o etiqueta una tarea ('}
                    {!isAnnouncementsChannel && (
                      <>
                        <span className="font-mono">#T-...</span>).
                      </>
                    )}
                  </div>
                ) : (
                  activeMessages.map((msg) => {
                    const sender = profileMap.get(msg.sender_id);
                    const isMine = msg.sender_id === currentProfile?.id;
                    const linkedTask = msg.linked_task_id
                      ? taskMap.get(msg.linked_task_id) ?? null
                      : null;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                      >
                        <div
                          className={`max-w-[88%] sm:max-w-[78%] rounded-xl border px-3.5 py-2.5 ${
                            isMine
                              ? 'border-[#CBD5E1] bg-[#FFFFFF]'
                              : 'border-[#E2E8F0] bg-[#FFFFFF]'
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[11.5px]">
                            <span className="font-semibold text-[#0F172A]">
                              {sender?.full_name ?? 'Usuario'}
                            </span>
                            <span className="font-mono text-[10px] text-[#94A3B8]">
                              {new Date(msg.created_at).toLocaleTimeString('es-PE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          {msg.content && (
                            <p className="text-[13px] leading-relaxed text-[#1E293B] whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          )}

                          {msg.attachment_url && (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(msg.attachment_url)}
                              className="mt-2 block overflow-hidden rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] hover:border-[#2563EB] transition-colors"
                              title="Ver imagen en alta resolución"
                            >
                              <img
                                src={msg.attachment_url}
                                alt="Adjunto"
                                className="max-h-56 max-w-full object-contain"
                              />
                            </button>
                          )}

                          {linkedTask && (
                            <button
                              type="button"
                              onClick={() => navigateToTask(linkedTask.id)}
                              className="mt-2 flex w-full items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-left hover:border-[#2563EB] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[10.5px] font-semibold text-[#2563EB]">
                                    {formatTaskCode(linkedTask.id)}
                                  </span>
                                  <TaskStatusIndicator status={linkedTask.status} />
                                </div>
                                <p className="truncate text-[12px] font-medium text-[#334155]">
                                  {linkedTask.title}
                                </p>
                              </div>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#475569]" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer Area or Read-Only Announcement Notice */}
              <div className="border-t border-[#E2E8F0] bg-[#FFFFFF] px-4 py-3 space-y-2">
                {!canPostInActiveChannel ? (
                  <div className="flex items-center justify-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2.5 text-center text-[12px] font-medium text-[#64748B]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[#94A3B8]" strokeWidth={1.8} />
                    <span>
                      Canal de solo lectura · Solo administradores autorizados pueden publicar anuncios
                    </span>
                  </div>
                ) : (
                  <>
                    {(attachedImage || linkedTaskPreview) && (
                      <div className="flex flex-wrap items-center gap-2">
                        {attachedImage && (
                          <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-1 pr-2">
                            <img
                              src={attachedImage.url}
                              alt="Vista previa"
                              className="h-8 w-8 rounded-md object-cover"
                            />
                            <span className="max-w-[140px] truncate font-mono text-[10.5px] text-[#334155]">
                              {attachedImage.file.name}
                            </span>
                            <button
                              type="button"
                              onClick={clearAttachedImage}
                              className="text-[#64748B] hover:text-[#0F172A]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                        {linkedTaskPreview && (
                          <div className="inline-flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] px-2.5 py-1 text-[11px]">
                            <span className="font-mono font-semibold text-[#2563EB]">
                              {formatTaskCode(linkedTaskPreview.id)}
                            </span>
                            <span className="max-w-[200px] truncate text-[#334155]">
                              {linkedTaskPreview.title}
                            </span>
                            <button
                              type="button"
                              onClick={() => setLinkedTaskId(null)}
                              className="text-[#64748B] hover:text-[#0F172A]"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {taskPickerOpen && (
                      <div className="rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-semibold text-[#475569]">
                            Etiquetar tarea (#T-XXXX)
                          </span>
                          <button
                            type="button"
                            onClick={() => setTaskPickerOpen(false)}
                            className="text-[#64748B] hover:text-[#0F172A]"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <input
                          type="text"
                          value={taskSearch}
                          onChange={(e) => setTaskSearch(e.target.value)}
                          placeholder="Buscar por código o título..."
                          className="ent-input"
                          autoFocus
                        />
                        <div className="max-h-36 divide-y divide-[#F1F5F9] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                          {filteredTasksForPicker.length === 0 ? (
                            <p className="px-3 py-2 text-[12px] text-[#64748B]">
                              Sin tareas coincidentes.
                            </p>
                          ) : (
                            filteredTasksForPicker.map((t) => (
                              <button
                                key={t.id}
                                type="button"
                                onClick={() => {
                                  setLinkedTaskId(t.id);
                                  setTaskPickerOpen(false);
                                  setTaskSearch('');
                                }}
                                className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[12px] hover:bg-[#FFFFFF]"
                              >
                                <span className="truncate text-[#0F172A]">
                                  <span className="mr-1.5 font-mono text-[#2563EB]">
                                    {formatTaskCode(t.id)}
                                  </span>
                                  {t.title}
                                </span>
                                <TaskStatusIndicator status={t.status} />
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {composerError && <p className="text-[12px] text-[#DC2626]">{composerError}</p>}

                    <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) attachFile(f);
                          e.target.value = '';
                        }}
                      />

                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="flex min-h-[44px] min-w-[44px] md:min-h-0 md:min-w-0 md:h-9 md:w-9 shrink-0 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]"
                        title="Adjuntar imagen (o Ctrl+V)"
                      >
                        <ImagePlus className="h-4.5 w-4.5 md:h-4 md:w-4" strokeWidth={1.7} />
                      </button>

                      <button
                        type="button"
                        onClick={() => setTaskPickerOpen((v) => !v)}
                        className={`flex min-h-[44px] md:min-h-0 md:h-9 shrink-0 items-center gap-1 rounded-xl border px-3 md:px-2.5 font-mono text-[12px] md:text-[11.5px] transition-colors ${
                          taskPickerOpen || linkedTaskId
                            ? 'border-[#2563EB] bg-blue-50 text-[#2563EB]'
                            : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569] hover:border-[#CBD5E1] hover:text-[#0F172A]'
                        }`}
                        title="Etiquetar tarea (#T-XXXX)"
                      >
                        <Paperclip className="h-3.5 w-3.5" strokeWidth={1.7} />
                        #T
                      </button>

                      <input
                        type="text"
                        value={composerText}
                        onChange={(e) => setComposerText(e.target.value)}
                        onPaste={handleComposerPaste}
                        placeholder={
                          isAnnouncementsChannel
                            ? `Publicar anuncio en #${activeChannel.name}...`
                            : `Mensaje en #${activeChannel.name}...`
                        }
                        className="ent-input flex-1"
                      />

                      <Button
                        type="submit"
                        variant="primary"
                        size="sm"
                        loading={sending}
                        disabled={!composerText.trim() && !attachedImage && !linkedTaskId}
                      >
                        <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                        <span className="hidden sm:inline">Enviar</span>
                      </Button>
                    </form>
                  </>
                )}
              </div>
            </section>

            {/* Right: Participants Drawer Panel */}
            {showMembersPanel && (
              <aside
                className={`absolute inset-y-0 right-0 z-20 flex w-72 shrink-0 flex-col border-l border-[#E2E8F0] bg-[#FFFFFF] shadow-xl lg:static lg:z-auto lg:shadow-none ${
                  isAnnouncementsChannel ? 'lg:w-72' : 'lg:w-64'
                }`}
              >
                <div className="flex items-center justify-between border-b border-[#F1F5F9] px-4 py-3">
                  <div>
                    <p className="text-[12.5px] font-semibold text-[#0F172A]">
                      Participantes ({activeChannelMembers.length})
                    </p>
                    {isAnnouncementsChannel && (
                      <p className="text-[10.5px] text-[#64748B]">
                        {canManagePosters
                          ? 'Activa quién puede publicar anuncios.'
                          : 'Solo administradores autorizados publican.'}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowMembersPanel(false)}
                    className="text-[#64748B] hover:text-[#0F172A]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {isManager && nonMembers.length > 0 && (
                  <div className="border-b border-[#F1F5F9] p-3 space-y-2">
                    <p className="text-[11.5px] font-medium text-[#475569]">Agregar integrante</p>
                    <div className="flex items-center gap-1.5">
                      <select
                        value={memberToAdd}
                        onChange={(e) => setMemberToAdd(e.target.value)}
                        className="ent-input flex-1"
                      >
                        <option value="">Seleccionar...</option>
                        {nonMembers.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.full_name} ({getRoleDisplayName(u, companyRoles)})
                          </option>
                        ))}
                      </select>
                      <Button
                        variant="primary"
                        size="xs"
                        disabled={!memberToAdd}
                        onClick={() => {
                          if (!memberToAdd) return;
                          void addChatMember(activeChannel.id, memberToAdd).then(() =>
                            setMemberToAdd('')
                          );
                        }}
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex-1 divide-y divide-[#F1F5F9] overflow-y-auto">
                  {activeChannelMembers.map((member) => {
                    const memberIsOwner = Boolean(company?.owner_id && member.id === company.owner_id);
                    const memberIsCreator = Boolean(
                      activeChannel.created_by && member.id === activeChannel.created_by
                    );
                    const isAllowedPoster = activeChannel.allowed_posters.includes(member.id);
                    const showPosterToggle =
                      isAnnouncementsChannel &&
                      canManagePosters &&
                      !memberIsOwner &&
                      !memberIsCreator;

                    return (
                      <div
                        key={member.id}
                        className="flex items-center justify-between gap-2 px-4 py-2.5"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[12.5px] font-medium text-[#0F172A]">
                            {member.full_name}
                          </p>
                          <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                            <RoleBadge role={member.role} roleId={member.role_id} />
                            {isAnnouncementsChannel && memberIsOwner && (
                              <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#B45309]">
                                Propietario
                              </span>
                            )}
                            {isAnnouncementsChannel && !memberIsOwner && memberIsCreator && (
                              <span className="rounded-full bg-blue-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#2563EB]">
                                Creador
                              </span>
                            )}
                            {isAnnouncementsChannel &&
                              !canManagePosters &&
                              !memberIsOwner &&
                              !memberIsCreator &&
                              isAllowedPoster && (
                                <span className="rounded-full bg-emerald-50 px-1.5 py-0.5 text-[9.5px] font-semibold text-[#15803D]">
                                  Publica
                                </span>
                              )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {showPosterToggle && (
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isAllowedPoster}
                              aria-label={`Permitir publicar anuncios a ${member.full_name}`}
                              title={
                                isAllowedPoster
                                  ? 'Revocar permiso para publicar anuncios'
                                  : 'Autorizar para publicar anuncios'
                              }
                              disabled={togglingPosterId === member.id}
                              onClick={() => void handleTogglePoster(activeChannel.id, member.id)}
                              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
                                isAllowedPoster
                                  ? 'border-[#2563EB] bg-[#2563EB]'
                                  : 'border-[#CBD5E1] bg-[#E2E8F0]'
                              }`}
                            >
                              <span
                                className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                                  isAllowedPoster ? 'translate-x-4' : 'translate-x-0.5'
                                }`}
                              />
                            </button>
                          )}

                          {isManager &&
                            member.id !== currentProfile?.id &&
                            canManageTargetMember(
                              currentProfile,
                              member,
                              companyRoles,
                              company,
                              'channel_remove'
                            ) && (
                              <button
                                type="button"
                                onClick={() => void removeChatMember(activeChannel.id, member.id)}
                                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#64748B] hover:bg-[#FEE2E2] hover:text-[#DC2626]"
                                title="Quitar del canal"
                              >
                                <UserMinus className="h-3.5 w-3.5" strokeWidth={1.6} />
                              </button>
                            )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </aside>
            )}
          </div>
        </div>
      )}

      {/* Create / Edit Channel Modal (strictly roles con manage_channels o owner_id) */}
      <Modal
        open={channelModalOpen}
        onClose={() => setChannelModalOpen(false)}
        title={editingChannelLive ? `Editar #${editingChannelLive.name}` : 'Nuevo canal'}
        subtitle="Nombre normalizado automáticamente en minúsculas y guiones."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveChannel(e)} className="space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FieldGroup label="Nombre del canal" required>
              <input
                type="text"
                required
                value={chName}
                onChange={(e) => setChName(sanitizeChannelNameInput(e.target.value))}
                placeholder="Ej. planta-surco-1"
                className="ent-input font-mono text-[12.5px]"
              />
              <p className="mt-1 font-mono text-[11px] text-[#64748B]">
                Identificador:{' '}
                <span className="font-semibold text-[#2563EB]">
                  #{normalizedChannelSlugPreview || 'nombre-del-canal'}
                </span>
              </p>
            </FieldGroup>
            {!editingChannelLive && (
              <FieldGroup label="Departamento (opcional)">
                <select
                  value={chDeptId}
                  onChange={(e) => setChDeptId(e.target.value)}
                  className="ent-input"
                >
                  <option value="">General (toda la empresa)</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </FieldGroup>
            )}
          </div>

          <div>
            <label className="ent-label">Tipo de canal</label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={!canEditModalChannelType}
                onClick={() => setChType('messages')}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  chType === 'messages'
                    ? 'border-[#2563EB] bg-blue-50/50'
                    : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
                }`}
              >
                <MessageSquare
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    chType === 'messages' ? 'text-[#2563EB]' : 'text-[#64748B]'
                  }`}
                  strokeWidth={1.9}
                />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[#0F172A]">Mensajes</p>
                  <p className="text-[11px] text-[#64748B]">Todos los miembros escriben.</p>
                </div>
              </button>

              <button
                type="button"
                disabled={!canEditModalChannelType}
                onClick={() => setChType('announcements')}
                className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed ${
                  chType === 'announcements'
                    ? 'border-[#2563EB] bg-blue-50/50'
                    : 'border-[#E2E8F0] bg-[#FFFFFF] hover:border-[#CBD5E1]'
                }`}
              >
                <Megaphone
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    chType === 'announcements' ? 'text-[#B45309]' : 'text-[#64748B]'
                  }`}
                  strokeWidth={1.9}
                />
                <div className="min-w-0">
                  <p className="text-[12.5px] font-semibold text-[#0F172A]">Anuncios</p>
                  <p className="text-[11px] text-[#64748B]">Solo autorizados publican.</p>
                </div>
              </button>
            </div>
            {editingChannelLive && !canEditModalChannelType && (
              <p className="mt-1 text-[11px] text-[#64748B]">
                Solo el creador del canal o el propietario de la empresa pueden cambiar el tipo de canal.
              </p>
            )}
          </div>

          <FieldGroup label="Descripción">
            <input
              type="text"
              value={chDesc}
              onChange={(e) => setChDesc(e.target.value)}
              placeholder="Propósito del canal..."
              className="ent-input"
            />
          </FieldGroup>

          {editingChannelLive &&
            editingChannelLive.channel_type === 'announcements' &&
            canManageAnnouncementPosters(currentProfile, editingChannelLive, company) && (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="ent-label mb-0">Autorizados para publicar anuncios</span>
                  <span className="text-[11px] text-[#64748B]">
                    Propietario y creador siempre habilitados
                  </span>
                </div>
                <div className="max-h-40 divide-y divide-[#F1F5F9] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                  {editingChannelMembers
                    .filter(
                      (m) =>
                        m.id !== company?.owner_id && m.id !== editingChannelLive.created_by
                    )
                    .map((member) => {
                      const isAllowed = editingChannelLive.allowed_posters.includes(member.id);
                      return (
                        <div
                          key={member.id}
                          className="flex items-center justify-between gap-2 px-3 py-2 text-[12px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium text-[#0F172A]">
                              {member.full_name}
                            </span>
                            <RoleBadge role={member.role} roleId={member.role_id} />
                          </div>
                          <button
                            type="button"
                            role="switch"
                            aria-checked={isAllowed}
                            disabled={togglingPosterId === member.id}
                            onClick={() => void handleTogglePoster(editingChannelLive.id, member.id)}
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors disabled:opacity-50 ${
                              isAllowed
                                ? 'border-[#2563EB] bg-[#2563EB]'
                                : 'border-[#CBD5E1] bg-[#E2E8F0]'
                            }`}
                          >
                            <span
                              className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform ${
                                isAllowed ? 'translate-x-4' : 'translate-x-0.5'
                              }`}
                            />
                          </button>
                        </div>
                      );
                    })}
                  {editingChannelMembers.filter(
                    (m) => m.id !== company?.owner_id && m.id !== editingChannelLive.created_by
                  ).length === 0 && (
                    <p className="px-3 py-2.5 text-[11.5px] text-[#64748B]">
                      Agrega miembros desde la pestaña Miembros para delegarles publicación.
                    </p>
                  )}
                </div>
              </div>
            )}

          {!editingChannelLive && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="ent-label mb-0">
                  Participantes iniciales ({selectedMemberIds.length + 1})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedMemberIds(
                      profiles
                        .filter((p) => p.id !== currentProfile?.id)
                        .map((p) => p.id)
                    )
                  }
                  className="text-[11.5px] font-medium text-[#2563EB] hover:underline"
                >
                  Seleccionar todos
                </button>
              </div>
              <div className="max-h-44 divide-y divide-[#F1F5F9] overflow-y-auto rounded-xl border border-[#E2E8F0] bg-[#F8FAFC]">
                {profiles
                  .filter((p) => p.id !== currentProfile?.id)
                  .map((p) => {
                    const checked = selectedMemberIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[12px] hover:bg-[#FFFFFF]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMemberSelection(p.id)}
                            className="h-3.5 w-3.5 accent-[#2563EB]"
                          />
                          <span className="truncate text-[#0F172A]">{p.full_name}</span>
                          <span className="truncate text-[11px] text-[#64748B]">
                            {getMemberDisplayTitle(p, companyRoles)}
                          </span>
                        </div>
                        <RoleBadge role={p.role} roleId={p.role_id} />
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#F1F5F9] pt-3.5">
            <Button variant="tertiary" onClick={() => setChannelModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={savingChannel}
              disabled={!normalizedChannelSlugPreview || savingChannel}
            >
              {editingChannelLive ? 'Guardar cambios' : 'Crear canal'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* High-Res Image Lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-6"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#FFFFFF] text-[#0F172A] hover:bg-[#F8FAFC]"
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={lightboxUrl}
            alt="Vista ampliada"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-xl border border-[#E2E8F0] object-contain"
          />
        </div>
      )}
    </div>
  );
};
