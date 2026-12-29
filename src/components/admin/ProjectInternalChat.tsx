import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  Send,
  X,
  Tag,
  Clock,
  Sparkles,
  Package,
  ShoppingCart,
  CheckCircle2,
  Wrench,
  Briefcase,
} from 'lucide-react';
import {
  useUltraTeamStore,
  ProjectChatMessage,
  ProjectChatTag,
  ActorIdentity,
} from '../../store/ultraTeamStore';
import { getUltraRolePermissions } from '../../types/subscriptionPlans';

interface ProjectInternalChatProps {
  projectId: string;
  projectName: string;
  projectClient?: string;
  actor: ActorIdentity;
  isLight?: boolean;
  onClose?: () => void;
  variant?: 'modal' | 'inline';
}

const TAG_META: Record<
  ProjectChatTag,
  { label: string; badgeClass: string; icon: React.ReactNode }
> = {
  comentario: {
    label: 'Comentario',
    badgeClass: 'bg-zinc-500/15 text-zinc-300 border-zinc-500/30',
    icon: <MessageSquare size={10} />,
  },
  faltante_bodega: {
    label: 'Faltante bodega',
    badgeClass: 'bg-red-500/15 text-red-300 border-red-500/35',
    icon: <Package size={10} />,
  },
  oc_emitida: {
    label: 'OC emitida',
    badgeClass: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/35',
    icon: <ShoppingCart size={10} />,
  },
  recepcion_bodega: {
    label: 'Recepción bodega',
    badgeClass: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
    icon: <CheckCircle2 size={10} />,
  },
  vb_diseno: {
    label: 'VB Diseño',
    badgeClass: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
    icon: <Sparkles size={10} />,
  },
  avance_taller: {
    label: 'Avance taller',
    badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
    icon: <Wrench size={10} />,
  },
  crm_venta: {
    label: 'CRM / Venta',
    badgeClass: 'bg-pink-500/15 text-pink-300 border-pink-500/35',
    icon: <Briefcase size={10} />,
  },
};

const EMPTY_MESSAGES: ProjectChatMessage[] = [];

export function ProjectInternalChat({
  projectId,
  projectName,
  projectClient,
  actor,
  isLight = false,
  onClose,
  variant = 'modal',
}: ProjectInternalChatProps) {
  const messages = useUltraTeamStore(
    (s) => s.chatMessagesByProject[projectId] ?? EMPTY_MESSAGES
  );
  const addProjectChatMessage = useUltraTeamStore(
    (s) => s.addProjectChatMessage
  );

  const [draft, setDraft] = useState('');
  const [selectedTag, setSelectedTag] = useState<ProjectChatTag>('comentario');
  const [filterTag, setFilterTag] = useState<'all' | ProjectChatTag>('all');
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const filteredMessages =
    filterTag === 'all'
      ? messages
      : messages.filter((m) => m.tag === filterTag);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    addProjectChatMessage(
      projectId,
      {
        content: draft.trim(),
        tag: selectedTag,
      },
      actor
    );
    setDraft('');
  };

  const actorPerms = getUltraRolePermissions(actor.role);

  const chatBody = (
    <div
      className={`flex flex-col ${
        variant === 'modal'
          ? 'w-full max-w-2xl h-[82vh] rounded-2xl border shadow-2xl overflow-hidden'
          : 'w-full h-[540px] rounded-2xl border overflow-hidden'
      } ${
        isLight
          ? 'bg-white border-zinc-200 text-zinc-900'
          : 'bg-zinc-950 border-zinc-800 text-slate-100'
      }`}
    >
      {/* Header */}
      <div
        className={`px-5 py-4 border-b flex items-center justify-between gap-3 shrink-0 ${
          isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-900/90 border-zinc-800'
        }`}
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-violet-500/15 text-violet-400 border border-violet-500/30">
              <MessageSquare size={15} />
            </div>
            <h3 className="text-sm font-extrabold truncate">
              Chat Interno del Proyecto
            </h3>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-violet-500/15 text-violet-400 border border-violet-500/30">
              {messages.length}
            </span>
          </div>
          <p
            className={`text-xs mt-1 truncate ${
              isLight ? 'text-zinc-500' : 'text-zinc-400'
            }`}
          >
            <strong>{projectName}</strong>
            {projectClient ? ` · Cliente: ${projectClient}` : ''}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center px-2 py-1 rounded-lg text-[10px] font-bold border ${actorPerms.badgeClass}`}
          >
            Comentando como: {actorPerms.shortLabel}
          </span>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                isLight
                  ? 'text-zinc-500 hover:bg-zinc-200 hover:text-zinc-900'
                  : 'text-zinc-400 hover:bg-zinc-800 hover:text-white'
              }`}
              title="Cerrar chat"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div
        className={`px-4 py-2 border-b flex items-center gap-1.5 overflow-x-auto shrink-0 ${
          isLight ? 'bg-white border-zinc-200' : 'bg-zinc-950 border-zinc-800/80'
        }`}
      >
        <button
          type="button"
          onClick={() => setFilterTag('all')}
          className={`px-2.5 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
            filterTag === 'all'
              ? 'bg-violet-600 text-white'
              : isLight
              ? 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
              : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
          }`}
        >
          Todos ({messages.length})
        </button>
        {(Object.keys(TAG_META) as ProjectChatTag[]).map((tagKey) => {
          const count = messages.filter((m) => m.tag === tagKey).length;
          if (count === 0) return null;
          return (
            <button
              key={tagKey}
              type="button"
              onClick={() => setFilterTag(tagKey)}
              className={`px-2.5 py-1 rounded-lg text-[10px] font-bold whitespace-nowrap flex items-center gap-1 cursor-pointer transition-colors ${
                filterTag === tagKey
                  ? 'bg-violet-600 text-white'
                  : isLight
                  ? 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'
                  : 'bg-zinc-900 text-zinc-400 hover:bg-zinc-800'
              }`}
            >
              {TAG_META[tagKey].icon}
              <span>
                {TAG_META[tagKey].label} ({count})
              </span>
            </button>
          );
        })}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {filteredMessages.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <MessageSquare
              size={34}
              className={isLight ? 'text-zinc-300 mb-2' : 'text-zinc-700 mb-2'}
            />
            <p
              className={`text-xs font-bold ${
                isLight ? 'text-zinc-600' : 'text-zinc-400'
              }`}
            >
              Aún no hay comentarios en este proyecto.
            </p>
            <p
              className={`text-[11px] mt-1 max-w-sm ${
                isLight ? 'text-zinc-400' : 'text-zinc-500'
              }`}
            >
              Cualquier cambio de Bodega, OC de Compras, VB de Diseño, avance de Taller o comentario manual quedará registrado aquí en tiempo real.
            </p>
          </div>
        ) : (
          filteredMessages.map((msg) => {
            const roleMeta = getUltraRolePermissions(msg.authorRole);
            const tagInfo = TAG_META[msg.tag] || TAG_META.comentario;
            const isOwn =
              msg.authorEmail &&
              actor.email &&
              msg.authorEmail.toLowerCase() === actor.email.toLowerCase() &&
              !msg.isSystemEvent;

            return (
              <div
                key={msg.id}
                className={`rounded-xl p-3 border transition-colors ${
                  msg.isSystemEvent
                    ? isLight
                      ? 'bg-violet-50/70 border-violet-200'
                      : 'bg-violet-950/20 border-violet-500/25'
                    : isOwn
                    ? isLight
                      ? 'bg-orange-50/70 border-orange-200 ml-6'
                      : 'bg-orange-950/20 border-orange-500/25 ml-6'
                    : isLight
                    ? 'bg-zinc-50 border-zinc-200 mr-6'
                    : 'bg-zinc-900/80 border-zinc-800 mr-6'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs font-bold">{msg.authorName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider border ${roleMeta.badgeClass}`}
                    >
                      {roleMeta.shortLabel}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border ${tagInfo.badgeClass}`}
                    >
                      {tagInfo.icon}
                      <span>{tagInfo.label}</span>
                    </span>
                    {msg.relatedOcNumber && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/35">
                        {msg.relatedOcNumber}
                      </span>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-mono flex items-center gap-1 ${
                      isLight ? 'text-zinc-400' : 'text-zinc-500'
                    }`}
                  >
                    <Clock size={10} />
                    {new Date(msg.createdAt).toLocaleString('es-CL', {
                      day: '2-digit',
                      month: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
                <p
                  className={`text-xs leading-relaxed whitespace-pre-wrap ${
                    isLight ? 'text-zinc-700' : 'text-slate-200'
                  }`}
                >
                  {msg.content}
                </p>
              </div>
            );
          })
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className={`p-3.5 border-t space-y-2.5 shrink-0 ${
          isLight ? 'bg-zinc-50 border-zinc-200' : 'bg-zinc-900/90 border-zinc-800'
        }`}
      >
        <div className="flex items-center gap-1.5 overflow-x-auto">
          <span
            className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 ${
              isLight ? 'text-zinc-500' : 'text-zinc-400'
            }`}
          >
            <Tag size={10} /> Etiqueta:
          </span>
          {(Object.keys(TAG_META) as ProjectChatTag[]).map((tagKey) => (
            <button
              key={tagKey}
              type="button"
              onClick={() => setSelectedTag(tagKey)}
              className={`px-2 py-0.5 rounded-md text-[10px] font-bold whitespace-nowrap cursor-pointer border transition-colors ${
                selectedTag === tagKey
                  ? 'bg-violet-600 text-white border-violet-500'
                  : isLight
                  ? 'bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-100'
                  : 'bg-zinc-950 text-zinc-400 border-zinc-800 hover:bg-zinc-800'
              }`}
            >
              {TAG_META[tagKey].label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Escribe una actualización, observación o aviso para el equipo de este proyecto..."
            className={`flex-1 px-3.5 py-2.5 rounded-xl border text-xs outline-none focus:ring-2 focus:ring-violet-500 ${
              isLight
                ? 'bg-white border-zinc-300 text-zinc-900 placeholder:text-zinc-400'
                : 'bg-zinc-950 border-zinc-700 text-white placeholder:text-zinc-500'
            }`}
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-md shadow-violet-500/20"
          >
            <Send size={13} />
            <span>Enviar</span>
          </button>
        </div>
      </form>
    </div>
  );

  if (variant === 'inline') {
    return chatBody;
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-in fade-in duration-150">
      {chatBody}
    </div>
  );
}
