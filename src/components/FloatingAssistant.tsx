import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Mic, Send, Square, Trash2, Volume2, X } from 'lucide-react';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant.ts';
import type {
  AssistantChatHistoryItem,
  AssistantGroundingSource,
} from '../lib/assistantSummary.ts';
import { ILLUSTRATIONS } from '../types.ts';
import { PhotoIllustrationImg } from './DoodleChrome.tsx';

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

export function FloatingAssistant({
  open,
  onToggleOpen,
  presetPrompt,
  onConsumePresetPrompt,
  isOnline,
  getAuthToken,
  onSendMessage,
}: FloatingAssistantProps) {
  const [messages, setMessages] = useState<FloatingMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPresetIdRef = useRef<number | null>(null);
  const messagesRef = useRef<FloatingMessage[]>([]);
  messagesRef.current = messages;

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
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}-${Math.random()}`,
            sender: 'assistant',
            text: res.reply,
            sources: res.sources,
          },
        ]);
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
    <div className="fixed bottom-[64px] right-2 sm:bottom-4 sm:right-4 md:bottom-5 md:right-5 z-40 flex flex-col items-end gap-2">
      {open && (
        <section
          aria-label="Chat con Contadora y Secretaria"
          className="doodle-card w-[calc(100vw-1rem)] sm:w-[395px] md:w-[410px] max-h-[64dvh] sm:max-h-[72dvh] flex flex-col overflow-hidden shadow-[0_12px_30px_rgba(74,46,27,0.22)]"
        >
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
                onClick={() => {
                  voice.stopSpeaking();
                  setMessages([]);
                  setError(null);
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
                        <p className="text-[9.5px] font-bold uppercase tracking-wide text-[#7B583E]">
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
                  onClick={() => void voice.startRecording()}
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

      {/* Persistent Floating Launcher Button */}
      <button
        type="button"
        onClick={() => onToggleOpen(!open)}
        title={open ? 'Cerrar chat con Clara' : 'Consultar a Clara'}
        aria-label={open ? 'Cerrar chat con Clara' : 'Abrir chat con Clara'}
        aria-expanded={open}
        className="group relative w-11 h-11 sm:w-14 sm:h-14 rounded-2xl border-2 border-[#4A2E1B] bg-[#FAF4E4] hover:bg-[#FCE79C] p-1 shadow-[0_3px_0_#4A2E1B] sm:shadow-[0_4px_0_#4A2E1B] active:translate-y-0.5 active:shadow-[0_2px_0_#4A2E1B] transition-all cursor-pointer flex items-center justify-center"
      >
        <img
          src={ILLUSTRATIONS.contadoraAvatar}
          alt="Clara"
          className="w-full h-full max-w-full max-h-full object-contain object-center mix-blend-multiply select-none pointer-events-none"
          draggable={false}
        />
      </button>
    </div>
  );
}
