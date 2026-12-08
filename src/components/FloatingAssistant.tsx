import React, { useEffect, useRef, useState } from 'react';
import { ExternalLink, Loader2, Send, Trash2, X } from 'lucide-react';
import type {
  AssistantChatHistoryItem,
  AssistantGroundingSource,
} from '../lib/assistantSummary.ts';
import { ILLUSTRATIONS } from '../types.ts';

interface FloatingMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  sources?: AssistantGroundingSource[];
}

interface FloatingAssistantProps {
  open: boolean;
  onToggleOpen: (open: boolean) => void;
  presetPrompt: { id: number; text: string } | null;
  onConsumePresetPrompt: () => void;
  onSendMessage: (
    question: string,
    history: AssistantChatHistoryItem[]
  ) => Promise<{ reply: string; sources?: AssistantGroundingSource[] }>;
}

const INITIAL_WELCOME_MESSAGE: FloatingMessage = {
  id: 'welcome',
  sender: 'assistant',
  text: '¡Hola! Soy **Clara**, tu asistente guía y contadora personal. Trabajo **100% con tus finanzas en la app (sin IA ni internet)**: podés pedirme que te anote un **ingreso o gasto**, consultar cuánto pagás de **Monotributo** (con dólar oficial y euros), o ver viajes, tarifas y metas.',
};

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
  onSendMessage,
}: FloatingAssistantProps) {
  const [messages, setMessages] = useState<FloatingMessage[]>([INITIAL_WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const lastConsumedPresetIdRef = useRef<number | null>(null);

  useEffect(() => {
    if (open) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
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

  const sendQuestion = async (rawQuestion: string) => {
    const clean = rawQuestion.trim();
    if (!clean || loading) return;

    const userMsg: FloatingMessage = {
      id: `u-${Date.now()}-${Math.random()}`,
      sender: 'user',
      text: clean,
    };

    const historyForApi: AssistantChatHistoryItem[] = messages
      .filter((m) => m.id !== 'welcome')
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
      setError(err instanceof Error ? err.message : 'No se pudo consultar a la contadora.');
    } finally {
      setLoading(false);
    }
  };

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [presetPrompt]);

  return (
    <div className="fixed bottom-[66px] right-2.5 md:bottom-5 md:right-5 z-40 flex flex-col items-end gap-2">
      {open && (
        <section
          aria-label="Chat con Contadora y Secretaria"
          className="doodle-card w-[calc(100vw-1.25rem)] sm:w-[395px] md:w-[410px] max-h-[68dvh] md:max-h-[74dvh] flex flex-col overflow-hidden shadow-[0_12px_30px_rgba(74,46,27,0.22)]"
        >
          {/* Header with Secretary Accountant Avatar */}
          <div className="shrink-0 bg-[#FCE79C] border-b-2 border-[#4A2E1B] px-3 py-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <img
                src={ILLUSTRATIONS.contadoraAvatar}
                alt="Clara, tu contadora y asistente guía"
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl border-2 border-[#4A2E1B] object-contain p-0.5 shrink-0 bg-[#FAF4E4]"
                draggable={false}
              />
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm text-[#4A2E1B] truncate">
                  Clara · Contadora y Guía
                </h2>
                <p className="text-[10.5px] font-semibold text-[#7B583E] truncate">
                  Asistente personal · Monotributo Cat. A
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMessages([INITIAL_WELCOME_MESSAGE]);
                  setError(null);
                }}
                title="Reiniciar conversación"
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
          <div className="flex-1 min-h-[90px] sm:min-h-[150px] max-h-[290px] overflow-y-auto px-2.5 sm:px-3 py-2 space-y-2 bg-[#FFFDF7]">
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex items-start gap-2 ${
                  msg.sender === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {msg.sender === 'assistant' && (
                  <img
                    src={ILLUSTRATIONS.contadoraAvatar}
                    alt=""
                    className="w-7 h-7 rounded-xl border border-[#4A2E1B] object-contain p-0.5 bg-[#FAF4E4] shrink-0 mt-0.5"
                    draggable={false}
                  />
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed border ${
                    msg.sender === 'user'
                      ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B] font-semibold rounded-tr-sm'
                      : 'bg-[#FBF5E6] border-[#4A2E1B]/25 text-[#4A2E1B] rounded-tl-sm'
                  }`}
                >
                  <p className="whitespace-pre-line">{renderFormattedText(msg.text)}</p>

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
            ))}

            {loading && (
              <div className="flex items-center gap-2">
                <img
                  src={ILLUSTRATIONS.contadoraAvatar}
                  alt=""
                  className="w-7 h-7 rounded-xl border border-[#4A2E1B] object-contain p-0.5 bg-[#FAF4E4] shrink-0"
                  draggable={false}
                />
                <div className="rounded-2xl border border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 text-xs font-semibold text-[#7B583E] inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B85B14]" />
                  <span>Clara está revisando tus números...</span>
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

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuestion(input);
            }}
            className="shrink-0 p-2 border-t-2 border-[#4A2E1B]/15 bg-[#FBF5E6] flex items-center gap-1.5"
          >
            <input
              type="text"
              maxLength={800}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Escribile a Clara lo que quieras..."
              aria-label="Consulta a Clara"
              className="flex-1 min-w-0 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-xs sm:text-sm"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Enviar consulta"
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 inline-flex items-center gap-1 text-xs font-display font-bold cursor-pointer disabled:opacity-50 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Enviar</span>
            </button>
          </form>
        </section>
      )}

      {/* Persistent Floating Launcher Button (Image Only) */}
      <button
        type="button"
        onClick={() => onToggleOpen(!open)}
        title={open ? 'Cerrar chat con Clara' : 'Consultar a Clara'}
        aria-label={open ? 'Cerrar chat con Clara' : 'Abrir chat con Clara'}
        aria-expanded={open}
        className="group relative w-12 h-12 sm:w-16 sm:h-16 rounded-2xl border-2 border-[#4A2E1B] bg-[#FAF4E4] hover:bg-[#FCE79C] p-1 shadow-[0_3px_0_#4A2E1B] sm:shadow-[0_4px_0_#4A2E1B] active:translate-y-0.5 active:shadow-[0_2px_0_#4A2E1B] transition-all cursor-pointer flex items-center justify-center"
      >
        <img
          src={ILLUSTRATIONS.contadoraAvatar}
          alt="Clara, contadora y asistente guía"
          className="w-full h-full object-contain"
          draggable={false}
        />
      </button>
    </div>
  );
}
