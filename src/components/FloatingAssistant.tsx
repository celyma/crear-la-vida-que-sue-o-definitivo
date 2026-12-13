import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Mic, Send, Square, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
import type {
  AssistantChatHistoryItem,
  AssistantGroundingSource,
} from '../lib/assistantSummary.ts';
import type { CalendarEventsOverview } from '../lib/googleCalendar.ts';
import type { PaymentRemindersOverview } from '../lib/paymentReminders.ts';
import { ILLUSTRATIONS } from '../types.ts';
import { PhotoIllustrationImg } from './DoodleChrome.tsx';
import { GoogleCalendarConnectButton } from './GoogleCalendarConnectButton.tsx';

interface FloatingMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  sources?: AssistantGroundingSource[];
  viaVoice?: boolean;
}

interface FloatingAssistantProps {
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  presetPrompt: { id: number; text: string } | null;
  onConsumePresetPrompt: () => void;
  remindersOverview?: PaymentRemindersOverview;
  calendarOverview?: CalendarEventsOverview;
  calendarLoading?: boolean;
  onConnectCalendar?: () => void;
  isOnline: boolean;
  getAuthToken: () => Promise<string | null>;
  onSendMessage: (
    question: string,
    history: AssistantChatHistoryItem[]
  ) => Promise<{ reply: string; sources?: AssistantGroundingSource[] }>;
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function renderFormattedText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#4A2E1B]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const FLOATING_CHAT_SESSION_KEY = 'clara_floating_chat_v1';

function readStoredFloatingMessages(): FloatingMessage[] {
  try {
    const raw = sessionStorage.getItem(FLOATING_CHAT_SESSION_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (m): m is FloatingMessage =>
          Boolean(m) &&
          typeof m.id === 'string' &&
          (m.sender === 'user' || m.sender === 'assistant') &&
          typeof m.text === 'string'
      )
      .slice(-24);
  } catch {
    return [];
  }
}

export function FloatingAssistant({
  open,
  onToggleOpen,
  presetPrompt,
  onConsumePresetPrompt,
  remindersOverview,
  calendarOverview,
  calendarLoading = false,
  onConnectCalendar,
  isOnline,
  getAuthToken,
  onSendMessage,
}: FloatingAssistantProps) {
  const [messages, setMessages] = useState<FloatingMessage[]>(() => readStoredFloatingMessages());
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPresetIdRef = useRef<number | null>(null);
  const messagesRef = useRef<FloatingMessage[]>([]);
  messagesRef.current = messages;
  const speakIfAutoRef = useRef<(id: string, text: string) => void>(() => {});

  useEffect(() => {
    try {
      if (messages.length === 0) {
        sessionStorage.removeItem(FLOATING_CHAT_SESSION_KEY);
      } else {
        sessionStorage.setItem(FLOATING_CHAT_SESSION_KEY, JSON.stringify(messages.slice(-24)));
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  const sendQuestion = useCallback(
    async (rawQuestion: string, viaVoice = false) => {
      const clean = rawQuestion.trim();
      if (!clean || loading) return;

      const userMsg: FloatingMessage = {
        id: `u-${Date.now()}-${Math.random()}`,
        sender: 'user',
        text: clean,
        viaVoice,
      };

      const historyForApi: AssistantChatHistoryItem[] = messagesRef.current
        .slice(-6)
        .map((m) => ({ sender: m.sender, text: m.text }));

      setMessages((prev) => [...prev, userMsg]);
      setInput('');
      setError(null);
      setLoading(true);

      try {
        const res = await onSendMessage(clean, historyForApi);
        const assistantId = `a-${Date.now()}-${Math.random()}`;
        setMessages((prev) => [
          ...prev,
          {
            id: assistantId,
            sender: 'assistant',
            text: res.reply,
            sources: res.sources,
          },
        ]);
        speakIfAutoRef.current(assistantId, res.reply);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo consultar a Clara.');
      } finally {
        setLoading(false);
      }
    },
    [loading, onSendMessage]
  );

  const handleVoiceTranscript = useCallback(
    (transcript: string) => {
      void sendQuestion(transcript, true);
    },
    [sendQuestion]
  );

  const voice = useVoiceAssistant({
    isOnline,
    getAuthToken,
    onTranscriptReady: handleVoiceTranscript,
    onVoiceError: setError,
  });
  speakIfAutoRef.current = voice.speakIfAutoEnabled;

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } else {
      voice.stopSpeaking();
      if (voice.isRecording) voice.cancelRecording();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, messages, loading]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        onToggleOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onToggleOpen]);

  useEffect(() => {
    if (
      presetPrompt &&
      presetPrompt.id !== lastConsumedPresetIdRef.current &&
      presetPrompt.text.trim()
    ) {
      lastConsumedPresetIdRef.current = presetPrompt.id;
      onConsumePresetPrompt();
      void sendQuestion(presetPrompt.text);
    }
  }, [presetPrompt, onConsumePresetPrompt, sendQuestion]);

  return (
    <div
      className={
        open
          ? 'fixed inset-0 z-50 flex items-end justify-center bg-[#4A2E1B]/45 backdrop-blur-xs md:inset-auto md:bottom-5 md:right-5 md:bg-transparent md:backdrop-blur-none md:pointer-events-none md:flex-col md:items-end md:gap-2'
          : 'hidden md:flex fixed md:bottom-5 md:right-5 z-40 flex-col items-end gap-2'
      }
      onClick={(e) => {
        if (open && e.target === e.currentTarget) {
          onToggleOpen(false);
        }
      }}
    >
      {open && (
        <section
          role="dialog"
          aria-modal="true"
          aria-label="Chat con Contadora y Secretaria"
          className="pointer-events-auto doodle-card w-full md:w-[410px] rounded-b-none rounded-t-[26px] md:rounded-[26px] max-h-[84dvh] md:max-h-[72dvh] flex flex-col overflow-hidden shadow-[0_12px_30px_rgba(74,46,27,0.22)] pb-safe md:pb-0"
        >
          {/* Mobile sheet grab handle */}
          <div className="md:hidden shrink-0 bg-[#FCE79C] pt-2 flex justify-center" aria-hidden="true">
            <span className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/25" />
          </div>
          {/* Header with Secretary Accountant Avatar */}
          <div className="shrink-0 bg-[#FCE79C] border-b-2 border-[#4A2E1B] px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <PhotoIllustrationImg
                src={ILLUSTRATIONS.contadoraAvatar}
                alt="Clara"
                framed
                className="w-10 h-10"
              />
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
                  Clara
                </h2>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={voice.toggleAutoSpeak}
                title={
                  voice.autoSpeak
                    ? 'Voz de Clara activada (tocá para silenciar)'
                    : 'Voz de Clara silenciada (tocá para activar)'
                }
                aria-label={voice.autoSpeak ? 'Silenciar voz de Clara' : 'Activar voz de Clara'}
                className={`h-8 rounded-full border-2 px-2 flex items-center gap-1 text-[10.5px] font-display font-bold cursor-pointer transition-colors ${
                  voice.autoSpeak
                    ? 'border-[#4A2E1B] bg-[#E8F2DF] text-[#3C6E29]'
                    : 'border-[#4A2E1B]/40 bg-[#FFFDF7] text-[#7B583E]'
                }`}
              >
                {voice.autoSpeak ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span>{voice.autoSpeak ? 'Voz' : 'Silencio'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  voice.stopSpeaking();
                  setMessages([]);
                  setError(null);
                  try {
                    sessionStorage.removeItem(FLOATING_CHAT_SESSION_KEY);
                  } catch {
                    // Ignore
                  }
                }}
                title="Limpiar chat"
                aria-label="Limpiar chat"
                className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5 text-[#4A2E1B]" />
              </button>
              <button
                type="button"
                onClick={() => onToggleOpen(false)}
                aria-label="Cerrar chat"
                className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4 text-[#4A2E1B]" />
              </button>
            </div>
          </div>

          {/* Scrollable Internal Message Thread */}
          <div className="flex-1 min-h-[100px] overflow-y-auto overscroll-contain px-2.5 sm:px-3 py-2 space-y-2 bg-[#FFFDF7]">
            {messages.length === 0 && !loading && !voice.isTranscribing && (() => {
              const combinedBriefing = [
                remindersOverview?.briefingText,
                calendarOverview?.briefingText,
              ]
                .filter(Boolean)
                .join(' ');
              const topCal = calendarOverview?.anticipationEvents[0] || null;
              const starterChips = [
                topCal
                  ? {
                      label: `Ver ${topCal.kind === 'birthday' ? 'cumpleaños' : 'evento'}`,
                      prompt: topCal.claraChatPrompt,
                    }
                  : {
                      label: 'Cumples y agenda',
                      prompt:
                        '¿Qué cumpleaños o eventos tengo en mi Google Calendar en los próximos 7 días y qué conviene preparar?',
                    },
                {
                  label: '¿Qué tengo que pagar?',
                  prompt:
                    '¿Qué pagos tengo pendientes este mes y cómo vengo con las facturas del monotributo?',
                },
                {
                  label: 'Organizá mis facturas',
                  prompt:
                    'Organizame las facturas emitidas de este mes y decime si me falta facturar algún ingreso.',
                },
                {
                  label: 'Negocios digitales',
                  prompt:
                    'Dame un consejo práctico para administrar y hacer crecer mis negocios digitales y membresías este mes.',
                },
              ];

              return (
                <div className="space-y-2">
                  <div className="flex items-start gap-2">
                    <PhotoIllustrationImg
                      src={ILLUSTRATIONS.contadoraAvatar}
                      alt=""
                      framed
                      className="w-7 h-7 mt-0.5"
                    />
                    <div className="max-w-[88%] rounded-2xl rounded-tl-sm border border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 text-xs leading-relaxed text-[#4A2E1B] space-y-1.5">
                      <p>
                        {combinedBriefing ||
                          '¡Hola! Soy Clara. Podés escribirme o mandarme un audio para revisar tus pagos, cumpleaños del calendario, facturas o tus negocios digitales.'}
                      </p>
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        {!calendarOverview?.connectedInSession && onConnectCalendar && (
                          <GoogleCalendarConnectButton
                            compact
                            loading={calendarLoading}
                            label="Conectar Calendar"
                            onClick={onConnectCalendar}
                          />
                        )}
                        {combinedBriefing && (
                          <button
                            type="button"
                            onClick={() => {
                              voice.primeAudioPlayback();
                              void voice.toggleSpeakText('clara-briefing', combinedBriefing);
                            }}
                            className={`ml-auto inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer transition-colors ${
                              voice.speakingId === 'clara-briefing'
                                ? 'border-[#4A2E1B] bg-[#FAD3CB] text-[#4A2E1B]'
                                : 'border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#7B583E]'
                            }`}
                          >
                            {voice.loadingSpeechId === 'clara-briefing' ? (
                              <Loader2 className="w-2.5 h-2.5 animate-spin" />
                            ) : voice.speakingId === 'clara-briefing' ? (
                              <Square className="w-2.5 h-2.5 fill-current" />
                            ) : (
                              <Volume2 className="w-3 h-3" />
                            )}
                            <span>
                              {voice.speakingId === 'clara-briefing' ? 'Parar' : 'Escuchar aviso'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 pl-9">
                    {starterChips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          voice.primeAudioPlayback();
                          void sendQuestion(chip.prompt);
                        }}
                        className="rounded-xl border border-[#4A2E1B]/30 bg-[#FFF3CF] hover:bg-[#FCE79C] px-2.5 py-1 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer transition-colors"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })()}

            {messages.map((msg) => {
              const isSpeakingThis = voice.speakingId === msg.id;
              const isLoadingSpeechThis = voice.loadingSpeechId === msg.id;
              return (
                <div
                  key={msg.id}
                  className={`flex items-start gap-2 ${
                    msg.sender === 'user' ? 'justify-end' : 'justify-start'
                  }`}
                >
                  {msg.sender === 'assistant' && (
                    <PhotoIllustrationImg
                      src={ILLUSTRATIONS.contadoraAvatar}
                      alt=""
                      framed
                      className="w-7 h-7 mt-0.5"
                    />
                  )}
                  <div
                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed border ${
                      msg.sender === 'user'
                        ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B] font-semibold rounded-tr-sm'
                        : 'bg-[#FBF5E6] border-[#4A2E1B]/25 text-[#4A2E1B] rounded-tl-sm'
                    }`}
                  >
                    {msg.sender === 'user' && msg.viaVoice && (
                      <div className="flex items-center gap-1 text-[10px] font-bold text-[#7B583E] mb-0.5">
                        <Mic className="w-2.5 h-2.5" />
                        <span>Audio</span>
                      </div>
                    )}
                    <p className="whitespace-pre-line">{renderFormattedText(msg.text)}</p>

                    {msg.sender === 'assistant' && (
                      <div className="mt-1.5 flex items-center justify-end">
                        <button
                          type="button"
                          onClick={() => void voice.toggleSpeakText(msg.id, msg.text)}
                          title={isSpeakingThis ? 'Detener audio' : 'Escuchar respuesta'}
                          aria-label={isSpeakingThis ? 'Detener audio' : 'Escuchar respuesta'}
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer transition-colors ${
                            isSpeakingThis
                              ? 'border-[#4A2E1B] bg-[#FAD3CB] text-[#4A2E1B]'
                              : 'border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#7B583E]'
                          }`}
                        >
                          {isLoadingSpeechThis ? (
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          ) : isSpeakingThis ? (
                            <Square className="w-2.5 h-2.5 fill-current" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          <span>{isSpeakingThis ? 'Parar' : 'Escuchar'}</span>
                        </button>
                      </div>
                    )}

                    {msg.sources && msg.sources.length > 0 && (
                      <div className="mt-2 pt-1.5 border-t border-[#4A2E1B]/15 space-y-1">
                        <p className="text-[10px] font-bold text-[#7B583E]">
                          Fuentes actualizadas:
                        </p>
                        <div className="flex flex-wrap gap-1">
                          {msg.sources.map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#FFFDF7] hover:bg-[#E8F2DF] px-2 py-0.5 text-[10px] font-semibold text-[#3C6E29] max-w-full"
                            >
                              <span className="truncate max-w-[180px]">{src.title}</span>
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}

            {(loading || voice.isTranscribing) && (
              <div className="flex items-center gap-2">
                <PhotoIllustrationImg
                  src={ILLUSTRATIONS.contadoraAvatar}
                  alt=""
                  framed
                  className="w-7 h-7"
                />
                <div className="rounded-2xl border border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 text-xs font-semibold text-[#7B583E] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B85B14]" />
                  <span>
                    {voice.isTranscribing
                      ? 'Clara está escuchando tu audio...'
                      : 'Clara está pensando...'}
                  </span>
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1.5 text-xs font-semibold text-[#4A2E1B]">
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Input Bar with Text + Voice Recording */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              voice.primeAudioPlayback();
              void sendQuestion(input);
            }}
            className="shrink-0 p-2 border-t-2 border-[#4A2E1B]/15 bg-[#FBF5E6] flex items-center gap-1.5"
          >
            {voice.isRecording ? (
              <div className="flex-1 min-w-0 flex items-center justify-between gap-1.5 rounded-full border-2 border-[#4A2E1B] bg-[#FAD3CB]/60 px-2.5 py-1">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="w-2.5 h-2.5 rounded-full bg-[#C8432E] animate-pulse shrink-0" />
                  <span className="font-numeric font-bold text-xs text-[#4A2E1B] shrink-0">
                    {formatTimer(voice.recordingSeconds)}
                  </span>
                  <span className="text-[11px] text-[#7B583E] truncate">
                    {voice.liveTranscript || 'Grabando audio...'}
                  </span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={voice.cancelRecording}
                    aria-label="Cancelar audio"
                    title="Cancelar audio"
                    className="w-7 h-7 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 text-[#4A2E1B]" />
                  </button>
                  <button
                    type="button"
                    onClick={voice.stopAndSendRecording}
                    aria-label="Enviar audio"
                    title="Detener y enviar audio"
                    className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 inline-flex items-center gap-1 text-[11px] font-display font-bold cursor-pointer"
                  >
                    <Send className="w-3 h-3" />
                    <span>Enviar</span>
                  </button>
                </div>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  disabled={loading || voice.isTranscribing}
                  onClick={() => {
                    voice.primeAudioPlayback();
                    void voice.startRecording();
                  }}
                  aria-label="Hablar con Clara por audio"
                  title="Grabar audio para Clara"
                  className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FCE79C] hover:bg-[#F6D55C] flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {voice.isTranscribing ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#4A2E1B]" />
                  ) : (
                    <Mic className="w-4 h-4 text-[#4A2E1B]" />
                  )}
                </button>
                <input
                  type="text"
                  maxLength={800}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Escribile o hablá con Clara..."
                  aria-label="Consulta a Clara"
                  className="flex-1 min-w-0 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-xs sm:text-sm"
                />
                <button
                  type="submit"
                  disabled={loading || voice.isTranscribing || !input.trim()}
                  aria-label="Enviar consulta"
                  className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 inline-flex items-center gap-1 text-xs font-display font-bold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Enviar</span>
                </button>
              </>
            )}
          </form>
        </section>
      )}

      {/* Persistent Floating Launcher Button (Tablet & Desktop; mobile uses tab bar + top bar) */}
      <button
        type="button"
        onClick={() => {
          voice.primeAudioPlayback();
          onToggleOpen(!open);
        }}
        title={open ? 'Cerrar chat con Clara' : 'Consultar a Clara'}
        aria-label={open ? 'Cerrar chat con Clara' : 'Abrir chat con Clara'}
        aria-expanded={open}
        className="pointer-events-auto hidden md:flex group relative w-14 h-14 rounded-2xl border-2 border-[#4A2E1B] bg-[#FAF4E4] hover:bg-[#FCE79C] p-1 shadow-[0_4px_0_#4A2E1B] active:translate-y-0.5 active:shadow-[0_2px_0_#4A2E1B] transition-all cursor-pointer items-center justify-center"
      >
        <img
          src={ILLUSTRATIONS.contadoraAvatar}
          alt="Clara"
          className="w-full h-full max-w-full max-h-full object-contain object-center mix-blend-multiply select-none pointer-events-none"
          draggable={false}
        />
        {!open &&
          ((remindersOverview &&
            (remindersOverview.urgentItems.length > 0 ||
              remindersOverview.hasMonotributoInvoiceWarning ||
              remindersOverview.unbilledIncomeStreams.length > 0)) ||
            Boolean(calendarOverview && calendarOverview.anticipationEvents.length > 0)) && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full border-2 border-[#4A2E1B] bg-[#F58E3C]"
            />
          )}
      </button>
    </div>
  );
}
