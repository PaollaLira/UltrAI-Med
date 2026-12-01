import React, { useState, useRef, useEffect } from 'react';
import { ChatMessage, ChatModelMode } from '../../types/chat';
import { Patient } from '../../types/patient';
import { UltrasoundExam } from '../../types/ultrasound';
import { StandardizedRadiologyReport } from '../../types/report';
import { ChatService } from '../../services/chatService';
import { useLanguage } from '../../i18n/LanguageContext';
import {
  MessageSquare,
  Send,
  X,
  Trash2,
  Image as ImageIcon,
  ImagePlus,
  Zap,
  Brain,
  AlertCircle,
  Eye,
  Copy,
  Check,
  ListChecks,
  PenLine,
  Camera,
} from 'lucide-react';
import { BrandLoader } from '../common/BrandLoader';
import { CameraModal } from '../camera/CameraModal';

async function resizeDataUrl(
  sourceDataUrl: string,
  maxDim: number,
  quality = 0.86
): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(sourceDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(sourceDataUrl);
    img.src = sourceDataUrl;
  });
}

function cleanChatMarkdown(text: string): string {
  return text
    .replace(/```[a-zA-Z]*\n?/g, '')
    .replace(/```/g, '')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/^[ \t]*\*+[ \t]+/gm, '• ')
    .replace(/\*{1,3}([^*\n]+)\*{1,3}/g, '$1')
    .replace(/\*/g, '')
    .replace(/`([^`\n]+)`/g, '$1')
    .trim();
}

interface RadiologyChatbotProps {
  isOpen: boolean;
  onClose: () => void;
  patient?: Patient;
  exam?: UltrasoundExam;
  report?: StandardizedRadiologyReport | null;
  imageDataUrl?: string | null;
  messages: ChatMessage[];
  onMessagesChange: (messages: ChatMessage[]) => void;
  onClearHistory: () => void;
}

export const RadiologyChatbot: React.FC<RadiologyChatbotProps> = ({
  isOpen,
  onClose,
  patient,
  exam,
  report,
  imageDataUrl,
  messages,
  onMessagesChange,
  onClearHistory,
}) => {
  const { lang, t } = useLanguage();
  const locale = lang === 'en' ? 'en-US' : lang === 'es' ? 'es-ES' : 'pt-BR';

  const [input, setInput] = useState('');
  const [modelMode, setModelMode] = useState<ChatModelMode>('fast');
  const [chatImageDataUrl, setChatImageDataUrl] = useState<string | null>(imageDataUrl || null);
  const [chatImageThumb, setChatImageThumb] = useState<string | null>(imageDataUrl || null);
  const [attachImage, setAttachImage] = useState<boolean>(!!imageDataUrl);
  const [isSending, setIsSending] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const [showQuickPrompts, setShowQuickPrompts] = useState<boolean>(false);
  const [isChatCameraOpen, setIsChatCameraOpen] = useState<boolean>(false);
  const threadEndRef = useRef<HTMLDivElement>(null);
  const fileUploadRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (imageDataUrl) {
      setChatImageDataUrl(imageDataUrl);
      resizeDataUrl(imageDataUrl, 360, 0.78).then(setChatImageThumb);
      setAttachImage(true);
    }
  }, [imageDataUrl]);

  useEffect(() => {
    if (isOpen) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen, isSending]);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!input) {
      el.style.height = '22px';
      return;
    }
    el.style.height = '22px';
    const nextHeight = Math.min(Math.max(el.scrollHeight, 22), 110);
    el.style.height = `${nextHeight}px`;
  }, [input, isOpen]);

  if (!isOpen) return null;

  const handleChatFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const rawDataUrl = ev.target?.result as string;
      if (!rawDataUrl) return;
      const [fullResized, thumbResized] = await Promise.all([
        resizeDataUrl(rawDataUrl, 1400, 0.88),
        resizeDataUrl(rawDataUrl, 360, 0.78),
      ]);
      setChatImageDataUrl(fullResized);
      setChatImageThumb(thumbResized);
      setAttachImage(true);
      setErrorMsg(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleClearChatImage = () => {
    setChatImageDataUrl(null);
    setChatImageThumb(null);
    setAttachImage(false);
  };

  const handleChatCameraCapture = async (capturedDataUrl: string) => {
    const thumb = await resizeDataUrl(capturedDataUrl, 360, 0.78);
    setChatImageDataUrl(capturedDataUrl);
    setChatImageThumb(thumb);
    setAttachImage(true);
    setErrorMsg(null);
  };

  const handleSend = async (customPrompt?: string, overrideMode?: ChatModelMode) => {
    const activeMode = overrideMode ?? modelMode;
    const shouldAttachImage = attachImage && !!chatImageDataUrl;
    const rawText = (customPrompt ?? input).trim();
    const effectiveText =
      rawText || (shouldAttachImage ? t.chat.defaultImagePrompt : '');

    if (!effectiveText || isSending) return;

    setErrorMsg(null);
    setShowQuickPrompts(false);

    const userMsg: ChatMessage = {
      id: `msg-${Date.now()}-u`,
      role: 'user',
      text: effectiveText,
      timestamp: new Date().toLocaleTimeString(locale, {
        hour: '2-digit',
        minute: '2-digit',
      }),
      attachedImage: shouldAttachImage,
      imagePreview: shouldAttachImage ? chatImageThumb || chatImageDataUrl || undefined : undefined,
    };

    const nextHistory = [...messages, userMsg];
    onMessagesChange(nextHistory);
    if (!customPrompt) setInput('');
    setIsSending(true);

    try {
      const { reply } = await ChatService.sendMessage({
        messages: nextHistory,
        patient,
        exam,
        report,
        imageDataUrl: shouldAttachImage ? chatImageDataUrl : undefined,
        attachImage: shouldAttachImage,
        modelMode: activeMode,
        language: lang,
      });

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-m`,
        role: 'model',
        text: reply,
        timestamp: new Date().toLocaleTimeString(locale, {
          hour: '2-digit',
          minute: '2-digit',
        }),
      };

      onMessagesChange([...nextHistory, assistantMsg]);
      if (shouldAttachImage) {
        setAttachImage(false);
      }
    } catch (err: unknown) {
      const fallbackErr =
        lang === 'en'
          ? 'Failed to get a response from UltrAI Med assistant.'
          : lang === 'es'
            ? 'Error al obtener respuesta del asistente UltrAI Med.'
            : 'Erro ao obter resposta do assistente UltrAI Med.';
      const message = err instanceof Error ? err.message : fallbackErr;
      setErrorMsg(message);
    } finally {
      setIsSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleCopyMessage = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => {
        setCopiedMsgId((prev) => (prev === msgId ? null : prev));
      }, 2000);
    } catch {
      // ignore clipboard failures in restricted environments
    }
  };

  const handlePrefillBriefDescription = () => {
    const prefix = t.chat.briefDescPrefill;
    setInput(prefix);
    setShowQuickPrompts(false);
    setTimeout(() => {
      if (inputRef.current) {
        inputRef.current.focus();
        const len = prefix.length;
        inputRef.current.setSelectionRange(len, len);
      }
    }, 0);
  };

  const examLabel = exam?.specialty ? t.specialties[exam.specialty] : 'USG';

  return (
    <>
      <aside
        className="fixed inset-0 sm:inset-y-0 sm:left-auto sm:right-0 z-50 w-full sm:w-[440px] h-dvh bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col"
        role="dialog"
        aria-label={t.chat.title}
      >
      {/* Header */}
      <div className="pt-[calc(1.25rem+env(safe-area-inset-top))] sm:pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 pl-[calc(1rem+env(safe-area-inset-left))] pr-[calc(1rem+env(safe-area-inset-right))] border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-teal-800 dark:bg-teal-700 text-cyan-300 flex items-center justify-center shrink-0">
            <MessageSquare className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {t.chat.title}
            </h2>
            {patient?.name && (
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {`${patient.name} · ${examLabel}`}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {messages.length > 0 && (
            <button
              onClick={onClearHistory}
              className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
              title={t.chat.clearHistory}
              aria-label={t.chat.clearHistory}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-200/60 dark:hover:bg-slate-800 transition-colors min-h-[40px] min-w-[40px] flex items-center justify-center"
            title={t.chat.close}
            aria-label={t.chat.close}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Model Mode Selector */}
      <div className="px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center justify-between gap-2 text-xs">
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {t.chat.profileLabel}
        </span>
        <div className="flex items-center gap-1 p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
          <button
            onClick={() => setModelMode('fast')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
              modelMode === 'fast'
                ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Zap className="w-3 h-3" />
            <span>{t.chat.modeFast}</span>
          </button>
          <button
            onClick={() => setModelMode('reasoning')}
            className={`px-2.5 py-1 rounded-md text-[11px] font-medium flex items-center gap-1 transition-colors whitespace-nowrap ${
              modelMode === 'reasoning'
                ? 'bg-white dark:bg-slate-700 text-teal-900 dark:text-cyan-200 shadow-xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
          >
            <Brain className="w-3 h-3" />
            <span>{t.chat.modeReasoning}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40 font-chat">
        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-[13px] text-slate-600 dark:text-slate-300 leading-relaxed">
              <span className="font-bold text-teal-800 dark:text-cyan-400 block mb-1">
                {t.chat.welcomeTitle}
              </span>
              {t.chat.welcomeBodyPrefix}{' '}
              <strong className="text-slate-900 dark:text-slate-100">
                {patient?.name || t.chat.activePatientFallback}
              </strong>
              .
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 block">
                {t.chat.quickPromptsTitle}
              </span>
              <button
                type="button"
                onClick={handlePrefillBriefDescription}
                className="w-full text-left p-2.5 rounded-lg text-[13px] bg-cyan-50/70 hover:bg-cyan-100/70 dark:bg-cyan-950/40 dark:hover:bg-cyan-900/50 border border-cyan-200 dark:border-cyan-800/80 text-teal-900 dark:text-cyan-200 transition-colors flex items-center gap-2 font-medium"
              >
                <PenLine className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-cyan-400" />
                <span>{t.chat.briefDescQuickBtn}</span>
              </button>
              {t.chat.quickPrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  onClick={() => handleSend(prompt)}
                  className="w-full text-left p-2.5 rounded-lg text-[13px] bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 transition-colors"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-[13.5px] sm:text-sm leading-[1.6] tracking-[0.005em] whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-teal-800 text-white dark:bg-teal-700'
                    : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200'
                }`}
              >
                {msg.imagePreview && (
                  <img
                    src={msg.imagePreview}
                    alt={t.chat.attachedImageTag}
                    className="w-full max-h-44 object-contain rounded-lg mb-2 bg-black/30 border border-teal-700/50"
                  />
                )}
                {msg.attachedImage && (
                  <div className="flex items-center gap-1 text-[10px] text-cyan-200 mb-1 pb-1 border-b border-teal-700/60">
                    <ImageIcon className="w-3 h-3" />
                    <span>{t.chat.attachedImageTag}</span>
                  </div>
                )}
                {cleanChatMarkdown(msg.text)}
              </div>
              <div className="mt-1 px-1 text-[10px] text-slate-400 font-mono tabular-nums flex items-center gap-1.5">
                <span>{msg.role === 'user' ? t.chat.you : 'UltrAI Med'}</span>
                <span aria-hidden="true">·</span>
                <span>{msg.timestamp}</span>
                {msg.role === 'model' && (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => handleCopyMessage(msg.id, cleanChatMarkdown(msg.text))}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-teal-700 dark:hover:text-cyan-400 transition-colors py-0.5 px-1 rounded"
                      title={t.chat.copyReply}
                      aria-label={t.chat.copyReply}
                    >
                      {copiedMsgId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-500" />
                          <span className="font-sans text-[10px] text-emerald-600 dark:text-emerald-400">
                            {t.chat.copiedReply}
                          </span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span className="font-sans text-[10px]">{t.chat.copyReply}</span>
                        </>
                      )}
                    </button>
                    {modelMode !== 'reasoning' && msg.text.length > 220 && (
                      <>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          disabled={isSending}
                          onClick={() => handleSend(t.chat.quickSummaryPrompt, 'fast')}
                          className="inline-flex items-center gap-1 text-slate-400 hover:text-teal-700 dark:hover:text-cyan-400 transition-colors py-0.5 px-1 rounded disabled:opacity-50"
                          title={t.chat.quickSummaryBtn}
                          aria-label={t.chat.quickSummaryBtn}
                        >
                          <Zap className="w-3 h-3" />
                          <span className="font-sans text-[10px]">{t.chat.quickSummaryBtn}</span>
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          ))
        )}

        {isSending && (
          <div className="flex items-start">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-slate-500 dark:text-slate-400 flex items-center gap-2">
              <BrandLoader size="sm" />
              <span>{t.chat.thinking}</span>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div ref={threadEndRef} />
      </div>

      {/* Input Area */}
      <div className="pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pl-[calc(0.75rem+env(safe-area-inset-left))] pr-[calc(0.75rem+env(safe-area-inset-right))] border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2.5">
        <input
          ref={fileUploadRef}
          type="file"
          accept="image/*"
          onChange={handleChatFileChange}
          className="hidden"
        />

        {chatImageDataUrl && (
          <div className="p-2 rounded-lg bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center gap-2.5">
            <img
              src={chatImageThumb || chatImageDataUrl}
              alt={t.chat.attachedPreviewLabel}
              className="w-11 h-11 rounded-md object-cover bg-black shrink-0 border border-slate-300 dark:border-slate-600"
            />
            <div className="min-w-0 flex-1 space-y-1">
              <label className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={attachImage}
                  onChange={(e) => setAttachImage(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-cyan-500"
                />
                <span className="truncate">{t.chat.attachedPreviewLabel}</span>
              </label>
              <button
                type="button"
                disabled={isSending}
                onClick={() => {
                  setAttachImage(true);
                  handleSend(t.chat.defaultImagePrompt);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 dark:text-cyan-400 hover:underline disabled:opacity-50"
              >
                <Eye className="w-3 h-3" />
                <span>{t.chat.analyzeImageQuickBtn}</span>
              </button>
            </div>
            <button
              type="button"
              onClick={handleClearChatImage}
              className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-200/60 dark:hover:bg-slate-700/60 transition-colors"
              title={t.chat.removeImage}
              aria-label={t.chat.removeImage}
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {messages.length > 0 && showQuickPrompts && (
          <div className="p-2 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 space-y-1.5 max-h-48 overflow-y-auto font-chat">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {t.chat.quickPromptsTitle}
              </span>
              <button
                type="button"
                onClick={() => setShowQuickPrompts(false)}
                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                aria-label={t.chat.close}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              disabled={isSending}
              onClick={handlePrefillBriefDescription}
              className="w-full text-left p-2 rounded-lg text-[12px] bg-cyan-50/70 hover:bg-cyan-100/70 dark:bg-cyan-950/40 dark:hover:bg-cyan-900/50 border border-cyan-200 dark:border-cyan-800/80 text-teal-900 dark:text-cyan-200 transition-colors flex items-center gap-1.5 font-medium disabled:opacity-50"
            >
              <PenLine className="w-3.5 h-3.5 shrink-0 text-teal-700 dark:text-cyan-400" />
              <span>{t.chat.briefDescQuickBtn}</span>
            </button>
            {t.chat.quickPrompts.map((prompt, idx) => (
              <button
                key={idx}
                type="button"
                disabled={isSending}
                onClick={() => handleSend(prompt)}
                className="w-full text-left p-2 rounded-lg text-[12px] bg-white hover:bg-slate-100 dark:bg-slate-900 dark:hover:bg-slate-800 border border-slate-200/80 dark:border-slate-700 text-slate-700 dark:text-slate-300 transition-colors disabled:opacity-50"
              >
                {prompt}
              </button>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setIsChatCameraOpen(true)}
            disabled={isSending}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
            <span>{t.chat.takePhotoBtn}</span>
          </button>

          <button
            type="button"
            onClick={() => fileUploadRef.current?.click()}
            disabled={isSending}
            className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <ImagePlus className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
            <span>{t.chat.uploadImageBtn}</span>
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setShowQuickPrompts((prev) => !prev)}
              disabled={isSending}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors inline-flex items-center gap-1.5 disabled:opacity-50 ${
                showQuickPrompts
                  ? 'bg-cyan-50 dark:bg-cyan-950/60 text-teal-900 dark:text-cyan-300 border-cyan-200 dark:border-cyan-800'
                  : 'bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-teal-700 dark:text-cyan-400" />
              <span>{t.chat.quickPromptsBtn}</span>
            </button>
          )}
        </div>

        <div className="flex items-end gap-2">
          <div className="flex-1 min-w-0 min-h-[46px] px-3 py-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus-within:ring-2 focus-within:ring-cyan-500/50 flex items-center">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={t.chat.placeholder}
              style={{ height: '22px' }}
              className="block w-full max-h-[110px] m-0 p-0 appearance-none bg-transparent font-chat text-[13.5px] sm:text-sm leading-[22px] text-slate-900 dark:text-slate-100 placeholder-slate-400 placeholder:truncate focus:outline-none resize-none overflow-y-auto"
            />
          </div>
          <button
            onClick={() => handleSend()}
            disabled={(!input.trim() && !(attachImage && !!chatImageDataUrl)) || isSending}
            className="h-[46px] w-[46px] m-0 appearance-none shrink-0 rounded-xl bg-teal-800 hover:bg-teal-700 dark:bg-teal-700 dark:hover:bg-teal-600 text-white transition-colors flex items-center justify-center disabled:opacity-50 disabled:pointer-events-none"
            title="Send"
            aria-label="Send message"
          >
            <Send className="w-4 h-4" />
          </button>
        </div>

        <p className="text-[10.5px] leading-snug text-slate-400 dark:text-slate-500 text-center px-1">
          {t.chat.aiDisclaimer}
        </p>
      </div>
    </aside>
    <CameraModal
      isOpen={isChatCameraOpen}
      onClose={() => setIsChatCameraOpen(false)}
      onCapture={handleChatCameraCapture}
    />
  </>
  );
};
