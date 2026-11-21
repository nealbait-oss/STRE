import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Edit2,
  Hash,
  ImagePlus,
  Paperclip,
  Plus,
  Send,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useStreStore } from '../../store/useStreStore';
import { canManageChannels } from '../../services/chatService';
import {
  extractImageFilesFromClipboard,
  validateImageFile,
} from '../../services/evidenceService';
import { formatTaskCode } from '../../services/tasksService';
import { ChatChannel } from '../../types/stre';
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
  const deleteChatChannel = useStreStore((s) => s.deleteChatChannel);
  const addChatMember = useStreStore((s) => s.addChatMember);
  const removeChatMember = useStreStore((s) => s.removeChatMember);
  const sendChatMessage = useStreStore((s) => s.sendChatMessage);
  const navigateToTask = useStreStore((s) => s.navigateToTask);

  const isManager = canManageChannels(currentProfile);

  const [showMembersPanel, setShowMembersPanel] = useState(true);
  const [mobilePane, setMobilePane] = useState<'list' | 'chat'>('list');
  const [mobileMembersOpen, setMobileMembersOpen] = useState(false);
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
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [savingChannel, setSavingChannel] = useState(false);

  // Add Member Select
  const [memberToAdd, setMemberToAdd] = useState('');

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const profileMap = useMemo(() => new Map(profiles.map((p) => [p.id, p])), [profiles]);
  const taskMap = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks]);

  // Operarios solo visualizan canales donde fueron agregados
  const visibleChannels = useMemo(() => {
    if (!currentProfile) return [];
    if (currentProfile.role === 'gerente') return chatChannels;
    const myChannelIds = new Set(
      chatMembers.filter((m) => m.user_id === currentProfile.id).map((m) => m.channel_id)
    );
    return chatChannels.filter(
      (c) => myChannelIds.has(c.id) || c.created_by === currentProfile.id
    );
  }, [chatChannels, chatMembers, currentProfile]);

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
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeChannel?.id]);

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
    setChDeptId(currentProfile.role === 'jefe' ? currentProfile.department_id ?? '' : '');
    setSelectedMemberIds(
      profiles
        .filter((p) => p.id !== currentProfile.id && (!currentProfile.department_id || currentProfile.role === 'gerente' || p.department_id === currentProfile.department_id))
        .map((p) => p.id)
    );
    setChannelModalOpen(true);
  };

  const openEditModal = (channel: ChatChannel) => {
    if (!isManager) return;
    setEditingChannel(channel);
    setChName(channel.name);
    setChDesc(channel.description);
    setChDeptId(channel.department_id ?? '');
    setChannelModalOpen(true);
  };

  const handleSaveChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chName.trim()) return;
    setSavingChannel(true);
    try {
      if (editingChannel) {
        await updateChatChannel(editingChannel.id, {
          name: chName,
          description: chDesc,
        });
      } else {
        await createChatChannel({
          name: chName,
          description: chDesc,
          department_id: chDeptId || null,
          memberIds: selectedMemberIds,
        });
      }
      setChannelModalOpen(false);
    } finally {
      setSavingChannel(false);
    }
  };

  const toggleMemberSelection = (uid: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const linkedTaskPreview = linkedTaskId ? taskMap.get(linkedTaskId) ?? null : null;

  return (
    <div className="flex h-full flex-col overflow-hidden">
      {/* Sub-Header */}
      <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-[#242424] bg-[#0F0F0F] px-3.5 md:px-5">
        <div className="flex items-center gap-2 text-[12px] min-w-0">
          {mobilePane === 'chat' && activeChannel && (
            <button
              type="button"
              onClick={() => setMobilePane('list')}
              className="md:hidden inline-flex h-7 items-center gap-1 rounded-[4px] border border-[#303030] bg-[#161616] px-2 text-[11px] font-medium text-[#F5F5F5]"
            >
              <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.6} />
              Canales
            </button>
          )}
          <span className="hidden md:inline text-[#707070]">Canales</span>
          <span className="hidden md:inline text-[#404040]">/</span>
          <h1 className="font-semibold text-[#F5F5F5] truncate">
            {mobilePane === 'list' ? (
              <>
                <span className="md:hidden">Canales Operativos</span>
                <span className="hidden md:inline">
                  {activeChannel ? `#${activeChannel.name}` : 'Mensajería Operativa'}
                </span>
              </>
            ) : activeChannel ? (
              `#${activeChannel.name}`
            ) : (
              'Mensajería Operativa'
            )}
          </h1>
          {activeChannel?.description && (
            <span className="hidden lg:inline truncate text-[11.5px] text-[#707070]">
              · {activeChannel.description}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {activeChannel && isManager && (
            <>
              <Button variant="tertiary" size="xs" onClick={() => openEditModal(activeChannel)}>
                <Edit2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span className="hidden sm:inline">Editar</span>
              </Button>
              <Button
                variant="tertiary"
                size="xs"
                onClick={() => void deleteChatChannel(activeChannel)}
              >
                <Trash2 className="h-3.5 w-3.5 text-[#C75B5B]" strokeWidth={1.5} />
              </Button>
            </>
          )}

          {activeChannel && (
            <Button
              variant={showMembersPanel ? 'secondary' : 'tertiary'}
              size="xs"
              onClick={() => {
                setShowMembersPanel((v) => !v);
                setMobileMembersOpen((v) => !v);
              }}
            >
              <Users className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Miembros</span> ({activeChannelMembers.length})
            </Button>
          )}

          {isManager && (
            <Button variant="primary" size="xs" onClick={openCreateModal}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Nuevo canal</span>
            </Button>
          )}
        </div>
      </div>

      {/* Main 3-Column Chat Workspace (Mobile: full-screen list OR full-screen chat) */}
      <div className="relative flex flex-1 overflow-hidden">
        {/* Left: Channel List */}
        <aside
          className={`${
            mobilePane === 'chat' ? 'hidden md:flex' : 'flex'
          } w-full md:w-56 shrink-0 flex-col border-r border-[#262626] bg-[#121212]`}
        >
          <div className="flex items-center justify-between border-b border-[#242424] px-3 py-2">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#707070]">
              Mis canales ({visibleChannels.length})
            </span>
            {isManager && (
              <button
                type="button"
                onClick={openCreateModal}
                className="flex h-5 w-5 items-center justify-center rounded-[3px] text-[#A0A0A0] hover:bg-[#202020] hover:text-[#FFFFFF]"
                title="Crear nuevo canal"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2 space-y-1 md:space-y-0.5">
            {visibleChannels.length === 0 ? (
              <div className="px-2.5 py-6 text-center text-[11.5px] text-[#707070] leading-relaxed">
                {isManager
                  ? 'Crea tu primer canal para coordinar al equipo en tiempo real.'
                  : 'Aún no has sido agregado a ningún canal. Solicita acceso a tu Jefe o Gerente.'}
              </div>
            ) : (
              visibleChannels.map((ch) => {
                const isSelected = activeChannel?.id === ch.id;
                const unread = unreadByChannel[ch.id] ?? 0;
                const memCount = chatMembers.filter((m) => m.channel_id === ch.id).length;

                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      selectChannel(ch.id);
                      setMobilePane('chat');
                    }}
                    className={`flex w-full items-center justify-between gap-2 rounded-[4px] px-3 py-2.5 md:px-2.5 md:py-2 text-left text-[13px] md:text-[12px] transition-colors ${
                      isSelected
                        ? 'bg-[#202020] font-medium text-[#FFFFFF]'
                        : 'text-[#A0A0A0] hover:bg-[#1A1A1A] hover:text-[#F5F5F5]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-1.5">
                      <Hash className="h-3.5 w-3.5 shrink-0 text-[#707070]" strokeWidth={1.6} />
                      <span className="truncate">{ch.name}</span>
                    </span>
                    {unread > 0 ? (
                      <span className="rounded-[2px] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#0A0A0A]">
                        {unread}
                      </span>
                    ) : (
                      <span className="font-mono text-[10px] text-[#606060]">{memCount}</span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Center: Message Feed & Composer */}
        <section
          className={`${
            mobilePane === 'list' ? 'hidden md:flex' : 'flex'
          } flex-1 flex-col overflow-hidden bg-[#0A0A0A]`}
        >
          {!activeChannel ? (
            <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
              <Hash className="h-7 w-7 text-[#404040]" strokeWidth={1.5} />
              <p className="mt-2 text-[13px] font-medium text-[#F5F5F5]">
                Sin canal seleccionado
              </p>
              <p className="mt-1 max-w-sm text-[12px] text-[#707070]">
                {isManager
                  ? 'Crea un canal por área o meta para coordinar tareas, compartir capturas y etiquetar entregas.'
                  : 'Cuando tu Jefe o Gerente te agregue a un canal, aparecerá automáticamente aquí.'}
              </p>
              {isManager && (
                <Button variant="primary" size="sm" className="mt-4" onClick={openCreateModal}>
                  <Plus className="h-3.5 w-3.5" />
                  Crear primer canal
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Messages List */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
                {activeMessages.length === 0 ? (
                  <div className="rounded-[6px] border border-dashed border-[#2A2A2A] px-4 py-8 text-center text-[12px] text-[#707070]">
                    Inicio del canal <span className="font-mono text-[#D4D4D4]">#{activeChannel.name}</span>.
                    Escribe un mensaje, pega una captura o etiqueta una tarea (<span className="font-mono">#T-...</span>).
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
                          className={`max-w-[78%] rounded-[6px] border px-3.5 py-2.5 ${
                            isMine
                              ? 'border-[#3A3A3A] bg-[#1A1A1A]'
                              : 'border-[#262626] bg-[#141414]'
                          }`}
                        >
                          <div className="mb-1 flex items-center gap-2 text-[11px]">
                            <span className="font-medium text-[#F5F5F5]">
                              {sender?.full_name ?? 'Usuario'}
                            </span>
                            {sender && (
                              <span className="font-mono text-[9.5px] uppercase text-[#707070]">
                                {sender.role}
                              </span>
                            )}
                            <span className="font-mono text-[10px] text-[#606060]">
                              {new Date(msg.created_at).toLocaleTimeString('es-PE', {
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </span>
                          </div>

                          {msg.content && (
                            <p className="text-[12.5px] leading-relaxed text-[#E5E5E5] whitespace-pre-wrap break-words">
                              {msg.content}
                            </p>
                          )}

                          {msg.attachment_url && (
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(msg.attachment_url)}
                              className="mt-2 block overflow-hidden rounded-[4px] border border-[#303030] bg-[#0D0D0D] hover:border-[#FFFFFF] transition-colors"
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
                              className="mt-2 flex w-full items-center justify-between gap-3 rounded-[4px] border border-[#303030] bg-[#0F0F0F] px-2.5 py-1.5 text-left hover:border-[#FFFFFF] transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="font-mono text-[10.5px] font-semibold text-[#FFFFFF]">
                                    {formatTaskCode(linkedTask.id)}
                                  </span>
                                  <TaskStatusIndicator status={linkedTask.status} />
                                </div>
                                <p className="truncate text-[11.5px] text-[#D4D4D4]">
                                  {linkedTask.title}
                                </p>
                              </div>
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#A0A0A0]" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Composer Area */}
              <div className="border-t border-[#262626] bg-[#111111] px-4 py-3 space-y-2">
                {/* Pending Attachments / Tagged Task Preview */}
                {(attachedImage || linkedTaskPreview) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {attachedImage && (
                      <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#303030] bg-[#1A1A1A] p-1 pr-2">
                        <img
                          src={attachedImage.url}
                          alt="Vista previa"
                          className="h-8 w-8 rounded-[2px] object-cover"
                        />
                        <span className="max-w-[140px] truncate font-mono text-[10.5px] text-[#D4D4D4]">
                          {attachedImage.file.name}
                        </span>
                        <button
                          type="button"
                          onClick={clearAttachedImage}
                          className="text-[#707070] hover:text-[#FFFFFF]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                    {linkedTaskPreview && (
                      <div className="inline-flex items-center gap-2 rounded-[4px] border border-[#303030] bg-[#1A1A1A] px-2.5 py-1 text-[11px]">
                        <span className="font-mono font-semibold text-[#FFFFFF]">
                          {formatTaskCode(linkedTaskPreview.id)}
                        </span>
                        <span className="max-w-[200px] truncate text-[#D4D4D4]">
                          {linkedTaskPreview.title}
                        </span>
                        <button
                          type="button"
                          onClick={() => setLinkedTaskId(null)}
                          className="text-[#707070] hover:text-[#FFFFFF]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Task Tagger Dropdown */}
                {taskPickerOpen && (
                  <div className="rounded-[6px] border border-[#303030] bg-[#141414] p-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10.5px] uppercase text-[#A0A0A0]">
                        Etiquetar tarea (#T-XXXX)
                      </span>
                      <button
                        type="button"
                        onClick={() => setTaskPickerOpen(false)}
                        className="text-[#707070] hover:text-[#FFFFFF]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <input
                      type="text"
                      value={taskSearch}
                      onChange={(e) => setTaskSearch(e.target.value)}
                      placeholder="Buscar por código o título de tarea..."
                      className="ent-input"
                      autoFocus
                    />
                    <div className="max-h-36 divide-y divide-[#242424] overflow-y-auto rounded-[4px] border border-[#262626] bg-[#0D0D0D]">
                      {filteredTasksForPicker.length === 0 ? (
                        <p className="px-3 py-2 text-[11.5px] text-[#707070]">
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
                            className="flex w-full items-center justify-between gap-2 px-2.5 py-1.5 text-left text-[11.5px] hover:bg-[#1E1E1E]"
                          >
                            <span className="truncate text-[#F5F5F5]">
                              <span className="mr-1.5 font-mono text-[#A0A0A0]">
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

                {composerError && <p className="text-[11.5px] text-[#C75B5B]">{composerError}</p>}

                <form onSubmit={(e) => void handleSend(e)} className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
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
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[4px] border border-[#303030] bg-[#161616] text-[#A0A0A0] hover:border-[#4A4A4A] hover:text-[#FFFFFF]"
                    title="Adjuntar imagen (también puedes pegar con Ctrl+V)"
                  >
                    <ImagePlus className="h-3.5 w-3.5" strokeWidth={1.5} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setTaskPickerOpen((v) => !v)}
                    className={`flex h-8 shrink-0 items-center gap-1 rounded-[4px] border px-2 font-mono text-[11px] transition-colors ${
                      taskPickerOpen || linkedTaskId
                        ? 'border-[#FFFFFF] bg-[#202020] text-[#FFFFFF]'
                        : 'border-[#303030] bg-[#161616] text-[#A0A0A0] hover:border-[#4A4A4A] hover:text-[#FFFFFF]'
                    }`}
                    title="Etiquetar tarea (#T-XXXX)"
                  >
                    <Paperclip className="h-3 w-3" strokeWidth={1.5} />
                    #T
                  </button>

                  <input
                    type="text"
                    value={composerText}
                    onChange={(e) => setComposerText(e.target.value)}
                    onPaste={handleComposerPaste}
                    placeholder={`Mensaje en #${activeChannel.name}... (pega imágenes con Ctrl+V)`}
                    className="ent-input flex-1"
                  />

                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    loading={sending}
                    disabled={!composerText.trim() && !attachedImage && !linkedTaskId}
                  >
                    <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
                    Enviar
                  </Button>
                </form>
              </div>
            </>
          )}
        </section>

        {/* Right: Channel Members Panel (Desktop docked + Mobile overlay) */}
        {activeChannel && (showMembersPanel || mobileMembersOpen) && (
          <aside
            className={`${
              mobileMembersOpen
                ? 'fixed inset-y-0 right-0 z-40 flex w-72 shadow-2xl lg:static lg:z-auto lg:w-64 lg:shadow-none'
                : 'hidden lg:flex w-64'
            } shrink-0 flex-col border-l border-[#262626] bg-[#121212]`}
          >
            <div className="flex items-center justify-between border-b border-[#242424] px-3.5 py-2.5">
              <p className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[#707070]">
                Participantes ({activeChannelMembers.length})
              </p>
              <button
                type="button"
                onClick={() => setMobileMembersOpen(false)}
                className="lg:hidden text-[#A0A0A0] hover:text-[#FFFFFF]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {isManager && nonMembers.length > 0 && (
              <div className="border-b border-[#242424] p-3 space-y-2">
                <p className="text-[11px] font-medium text-[#A0A0A0]">Agregar integrante</p>
                <div className="flex items-center gap-1.5">
                  <select
                    value={memberToAdd}
                    onChange={(e) => setMemberToAdd(e.target.value)}
                    className="ent-input flex-1"
                  >
                    <option value="">Seleccionar usuario...</option>
                    {nonMembers.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.full_name} ({u.role})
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

            <div className="flex-1 divide-y divide-[#202020] overflow-y-auto">
              {activeChannelMembers.map((member) => (
                <div
                  key={member.id}
                  className="flex items-center justify-between gap-2 px-3.5 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[12px] font-medium text-[#F5F5F5]">
                      {member.full_name}
                    </p>
                    <div className="mt-0.5 flex items-center gap-1.5">
                      <RoleBadge role={member.role} />
                    </div>
                  </div>
                  {isManager && member.id !== currentProfile?.id && (
                    <button
                      type="button"
                      onClick={() => void removeChatMember(activeChannel.id, member.id)}
                      className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] text-[#707070] hover:bg-[#261616] hover:text-[#C75B5B]"
                      title="Quitar del canal"
                    >
                      <UserMinus className="h-3.5 w-3.5" strokeWidth={1.5} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Create / Edit Channel Modal (strictly Gerente / Jefe) */}
      <Modal
        open={channelModalOpen}
        onClose={() => setChannelModalOpen(false)}
        title={editingChannel ? `Editar #${editingChannel.name}` : 'Nuevo canal operativo'}
        subtitle="Solo Gerencia y Jefatura pueden crear canales y gestionar sus participantes."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={(e) => void handleSaveChannel(e)} className="space-y-3.5">
          <div className="grid grid-cols-2 gap-3">
            <FieldGroup label="Nombre del canal" required>
              <input
                type="text"
                required
                value={chName}
                onChange={(e) => setChName(e.target.value)}
                placeholder="Ej. Operaciones, Almacén..."
                className="ent-input"
              />
            </FieldGroup>
            {!editingChannel && (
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

          <FieldGroup label="Descripción">
            <input
              type="text"
              value={chDesc}
              onChange={(e) => setChDesc(e.target.value)}
              placeholder="Propósito del canal..."
              className="ent-input"
            />
          </FieldGroup>

          {!editingChannel && (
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
                  className="text-[11px] text-[#A0A0A0] hover:text-[#FFFFFF]"
                >
                  Seleccionar todos
                </button>
              </div>
              <div className="max-h-44 divide-y divide-[#242424] overflow-y-auto rounded-[4px] border border-[#303030] bg-[#101010]">
                {profiles
                  .filter((p) => p.id !== currentProfile?.id)
                  .map((p) => {
                    const checked = selectedMemberIds.includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-[12px] hover:bg-[#1A1A1A]"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleMemberSelection(p.id)}
                            className="h-3.5 w-3.5 accent-[#FFFFFF]"
                          />
                          <span className="truncate text-[#F5F5F5]">{p.full_name}</span>
                          <span className="truncate text-[11px] text-[#707070]">{p.job_title}</span>
                        </div>
                        <RoleBadge role={p.role} />
                      </label>
                    );
                  })}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#262626] pt-3.5">
            <Button variant="tertiary" onClick={() => setChannelModalOpen(false)}>
              Cancelar
            </Button>
            <Button type="submit" variant="primary" loading={savingChannel}>
              {editingChannel ? 'Guardar cambios' : 'Crear canal'}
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
            className="absolute right-5 top-5 flex h-9 w-9 items-center justify-center rounded-[4px] border border-[#383838] bg-[#141414] text-[#FFFFFF] hover:bg-[#222222]"
          >
            <X className="h-4 w-4" />
          </button>
          <img
            src={lightboxUrl}
            alt="Vista ampliada"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[88vh] max-w-[92vw] rounded-[6px] border border-[#303030] object-contain"
          />
        </div>
      )}
    </div>
  );
};
