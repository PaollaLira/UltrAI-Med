import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  MessageSquare,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import {
  ClinicChatChannel,
  ClinicChatMessage,
  ClinicProfile,
  ClinicRole,
} from '../../types/clinic';

interface ClinicChatViewProps {
  clinicProfile: ClinicProfile | null;
  messages: ClinicChatMessage[];
  activeRole: ClinicRole;
  defaultSenderName: string;
  onSendMessage: (input: {
    channel: ClinicChatChannel;
    senderName: string;
    senderRole: ClinicRole;
    text: string;
    priority: 'normal' | 'urgente';
  }) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
}

const ROLE_LABELS: Record<ClinicRole, string> = {
  gestor: 'Gestor',
  recepcao: 'Recepção',
  medico: 'Médico',
};

const QUICK_MESSAGES_BY_ROLE: Record<ClinicRole, string[]> = {
  recepcao: [
    'Paciente com bexiga cheia pronto na espera.',
    'Encaixe confirmado — já está na fila do dia.',
    'Paciente pediu previsão de entrega do laudo.',
  ],
  medico: [
    'Pode chamar o próximo paciente para a sala.',
    'Laudo liberado para entrega na recepção.',
    'Preciso de 5 minutos antes do próximo exame.',
  ],
  gestor: [
    'Favor conferir os valores dos exames particulares de hoje.',
    'Repasses do período atualizados no Financeiro.',
    'Bom expediente a todos! Qualquer urgência avisem aqui.',
  ],
};

function formatMessageTime(iso?: string): string {
  if (!iso) return 'Agora';
  try {
    const d = new Date(iso);
    const today = new Date();
    const sameDay =
      d.getFullYear() === today.getFullYear() &&
      d.getMonth() === today.getMonth() &&
      d.getDate() === today.getDate();
    if (sameDay) {
      return d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    }
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export const ClinicChatView: React.FC<ClinicChatViewProps> = ({
  clinicProfile,
  messages,
  activeRole,
  defaultSenderName,
  onSendMessage,
  onDeleteMessage,
}) => {
  const [text, setText] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const doctors = clinicProfile?.doctors || [];
  const resolvedSenderName =
    activeRole === 'recepcao'
      ? 'Recepção'
      : activeRole === 'medico'
        ? doctors[0]?.name || defaultSenderName || 'Médico'
        : defaultSenderName || 'Gestor';

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const container = messagesContainerRef.current;
    if (!container) return;
    container.scrollTop = container.scrollHeight;
  }, [messages.length]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || isSending) return;

    setIsSending(true);
    setSendError(null);
    try {
      await onSendMessage({
        channel: 'geral',
        senderName: resolvedSenderName.trim() || ROLE_LABELS[activeRole],
        senderRole: activeRole,
        text: clean,
        priority: isUrgent ? 'urgente' : 'normal',
      });
      setText('');
      setIsUrgent(false);
      requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Não foi possível enviar a mensagem.');
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmDelete = async (messageId: string) => {
    setDeletingId(messageId);
    try {
      await onDeleteMessage(messageId);
      setConfirmDeleteId(null);
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div>
        <span className="text-xs font-semibold text-teal-700 dark:text-cyan-400">
          Comunicação em Tempo Real
        </span>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white mt-0.5">
          Chat Interno da Clínica
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Conversa direta e instantânea entre Recepção, Médicos e Gestão.
        </p>
      </div>

      {/* Unified Chat Container with fixed flex geometry so composer never clips */}
      <div className="flex flex-col h-[min(620px,calc(100dvh-14.5rem))] min-h-[380px] border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {/* Top Bar */}
        <div className="shrink-0 px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <Users className="w-4 h-4 text-teal-700 dark:text-cyan-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white truncate">
                Equipe · {clinicProfile?.name || 'Clínica'}
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Gestão, Recepção{doctors.length > 0 ? ` e ${doctors.length} médico(s)` : ' e Médicos'}
              </p>
            </div>
          </div>
          <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">
            Perfil: {ROLE_LABELS[activeRole]}
          </span>
        </div>

        {/* Scrollable Messages List */}
        <div
          ref={messagesContainerRef}
          className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 bg-slate-50/40 dark:bg-slate-950/20"
        >
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-8 px-4">
              <MessageSquare className="w-8 h-8 text-slate-300 dark:text-slate-700 mb-2" />
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                Nenhuma mensagem ainda
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm">
                Escreva abaixo ou clique em um atalho rápido para falar com a equipe em tempo real.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderRole === activeRole;
              const isConfirming = confirmDeleteId === msg.messageId;
              return (
                <div
                  key={msg.messageId}
                  className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                >
                  <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400 mb-1 px-1">
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {msg.senderName}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{ROLE_LABELS[msg.senderRole]}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {formatMessageTime(msg.createdAt)}
                    </span>
                    {msg.priority === 'urgente' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-rose-600 dark:text-rose-400">
                          <AlertTriangle className="w-3 h-3" />
                          Urgente
                        </span>
                      </>
                    )}
                  </div>

                  <div
                    className={`group relative max-w-[85%] sm:max-w-[75%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed border ${
                      msg.priority === 'urgente'
                        ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900/70 text-slate-900 dark:text-slate-100'
                        : isMine
                          ? 'bg-teal-800 dark:bg-teal-900/80 border-teal-800 dark:border-teal-700 text-white'
                          : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                    {isConfirming ? (
                      <div className="mt-2 pt-2 border-t border-black/10 dark:border-white/15 flex items-center justify-end gap-2 text-[11px]">
                        <span className="opacity-85">Apagar?</span>
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(msg.messageId)}
                          disabled={deletingId === msg.messageId}
                          className="font-semibold underline hover:opacity-80"
                        >
                          {deletingId === msg.messageId ? 'Apagando...' : 'Confirmar'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="opacity-80 hover:opacity-100"
                        >
                          Cancelar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(msg.messageId)}
                        className={`opacity-0 group-hover:opacity-100 focus:opacity-100 absolute -top-2 -right-2 p-1 rounded-md border shadow-xs transition-opacity ${
                          isMine && msg.priority !== 'urgente'
                            ? 'bg-slate-900 border-slate-700 text-slate-300 hover:text-rose-400'
                            : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-400 hover:text-rose-600'
                        }`}
                        title="Excluir mensagem"
                        aria-label="Excluir mensagem"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Fixed Bottom Composer */}
        <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {QUICK_MESSAGES_BY_ROLE[activeRole].map((phrase) => (
              <button
                key={phrase}
                type="button"
                onClick={() => {
                  setText(phrase);
                  inputRef.current?.focus();
                }}
                className="px-2.5 py-1 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap shrink-0 transition-colors"
              >
                {phrase}
              </button>
            ))}
          </div>

          {sendError && (
            <p className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
              {sendError}
            </p>
          )}

          <form onSubmit={handleSubmit} className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIsUrgent((prev) => !prev)}
              className={`px-2.5 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-1 shrink-0 transition-colors ${
                isUrgent
                  ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                  : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
              title="Marcar aviso como urgente"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Urgente</span>
            </button>

            <input
              ref={inputRef}
              type="text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={1000}
              placeholder="Escreva uma mensagem para a equipe..."
              className="flex-1 min-w-0 px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-teal-600/40"
            />

            <button
              type="submit"
              disabled={!text.trim() || isSending}
              className="px-4 py-2 rounded-lg bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50 transition-colors"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Enviar</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
