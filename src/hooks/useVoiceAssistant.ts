import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript?: string;
}
interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0?: SpeechRecognitionAlternativeLike;
}
interface SpeechRecognitionEventLike {
  results?: ArrayLike<SpeechRecognitionResultLike>;
}
interface SpeechRecognitionErrorEventLike {
  error?: string;
}
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return 'audio/webm';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const mime of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(mime)) return mime;
    } catch {
      // ignore unsupported check
    }
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface UseVoiceAssistantOptions {
  isOnline: boolean;
  getAuthToken: () => Promise<string | null>;
  onTranscriptReady: (transcript: string) => void;
  onVoiceError?: (message: string | null) => void;
}

export function useVoiceAssistant({
  isOnline,
  getAuthToken,
  onTranscriptReady,
  onVoiceError,
}: UseVoiceAssistantOptions) {
  const [isRecording, setIsRecording] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingSpeechId, setLoadingSpeechId] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionTranscriptRef = useRef('');
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeObjectUrlRef = useRef<string | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseStream = useCallback(() => {
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          // ignore
        }
      });
      mediaStreamRef.current = null;
    }
  }, []);

  const stopSpeaking = useCallback(() => {
    if (audioElRef.current) {
      try {
        audioElRef.current.pause();
        audioElRef.current.currentTime = 0;
      } catch {
        // ignore
      }
      audioElRef.current = null;
    }
    if (activeObjectUrlRef.current) {
      URL.revokeObjectURL(activeObjectUrlRef.current);
      activeObjectUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingId(null);
    setLoadingSpeechId(null);
  }, []);

  useEffect(() => {
    return () => {
      clearTimer();
      releaseStream();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
      stopSpeaking();
    };
  }, [clearTimer, releaseStream, stopSpeaking]);

  const startBrowserDictation = useCallback((): boolean => {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return false;

    try {
      const rec = new Ctor();
      rec.lang = 'es-AR';
      rec.continuous = true;
      rec.interimResults = true;
      recognitionTranscriptRef.current = '';
      setLiveTranscript('');
      cancelledRef.current = false;

      rec.onresult = (ev) => {
        if (!ev.results) return;
        let combined = '';
        for (let i = 0; i < ev.results.length; i++) {
          const piece = ev.results[i]?.[0]?.transcript || '';
          if (piece) combined += (combined ? ' ' : '') + piece.trim();
        }
        recognitionTranscriptRef.current = combined.trim();
        setLiveTranscript(combined.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
          onVoiceError?.('Activá el permiso del micrófono en tu navegador para hablarle a Clara.');
        } else if (ev.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
          onVoiceError?.('No pude escuchar el audio. Probá de nuevo o escribile a Clara.');
        }
      };

      rec.onend = () => {
        clearTimer();
        setIsRecording(false);
        setRecordingSeconds(0);
        recognitionRef.current = null;
        const text = recognitionTranscriptRef.current.trim();
        setLiveTranscript('');
        if (!cancelledRef.current && text) {
          onTranscriptReady(text);
        }
      };

      recognitionRef.current = rec;
      rec.start();
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((s) => s + 1);
      }, 1000);
      return true;
    } catch {
      return false;
    }
  }, [clearTimer, onTranscriptReady, onVoiceError]);

  const startRecording = useCallback(async () => {
    if (isRecording || isTranscribing) return;
    stopSpeaking();
    onVoiceError?.(null);

    // Offline or no MediaRecorder: try browser SpeechRecognition directly
    const canMediaRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!isOnline || !canMediaRecord) {
      const started = startBrowserDictation();
      if (!started) {
        onVoiceError?.(
          isOnline
            ? 'Tu navegador no permite grabar audio desde acá. Probá escribirle a Clara.'
            : 'Sin conexión este navegador no permite dictado por voz; podés escribirle igual a Clara offline.'
        );
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      chunksRef.current = [];
      cancelledRef.current = false;

      const preferredMime = pickSupportedRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        clearTimer();
        releaseStream();
        mediaRecorderRef.current = null;
        setIsRecording(false);
        setRecordingSeconds(0);

        if (cancelledRef.current) {
          chunksRef.current = [];
          return;
        }

        const rawMime = recorder.mimeType || preferredMime || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: rawMime });
        chunksRef.current = [];

        if (blob.size < 250) {
          onVoiceError?.('El audio quedó muy cortito. Mantenelo un par de segundos mientras hablás.');
          return;
        }

        setIsTranscribing(true);
        try {
          const token = await getAuthToken();
          if (!token) {
            onVoiceError?.('Iniciá sesión primero para enviarle audios a Clara.');
            return;
          }
          const audioBase64 = await blobToBase64(blob);
          const res = await fetch('/api/assistant-transcribe', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ audioBase64, mimeType: rawMime }),
            signal: AbortSignal.timeout(22000),
          });
          const data = (await res.json().catch(() => null)) as {
            text?: string;
            error?: string;
          } | null;

          if (!res.ok || !data?.text) {
            onVoiceError?.(
              data?.error || 'No pude transcribir el audio. Probá de nuevo o escribile a Clara.'
            );
            return;
          }
          onTranscriptReady(data.text.trim());
        } catch {
          onVoiceError?.(
            'No se pudo procesar el audio por un corte de conexión. Probá de nuevo o escribile.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      setRecordingSeconds(0);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => {
          const next = prev + 1;
          if (next >= 90 && mediaRecorderRef.current?.state === 'recording') {
            mediaRecorderRef.current.stop();
          }
          return next;
        });
      }, 1000);
    } catch (err) {
      releaseStream();
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
        onVoiceError?.('Necesito permiso del micrófono para escucharte. Habilitalo y probá de nuevo.');
      } else {
        // Fallback to SpeechRecognition if getUserMedia fails on specific browsers
        const started = startBrowserDictation();
        if (!started) {
          onVoiceError?.('No pude acceder al micrófono en este dispositivo.');
        }
      }
    }
  }, [
    clearTimer,
    getAuthToken,
    isOnline,
    isRecording,
    isTranscribing,
    onTranscriptReady,
    onVoiceError,
    releaseStream,
    startBrowserDictation,
    stopSpeaking,
  ]);

  const stopAndSendRecording = useCallback(() => {
    cancelledRef.current = false;
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, []);

  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    clearTimer();
    setLiveTranscript('');
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // ignore
      }
      recognitionRef.current = null;
      setIsRecording(false);
      setRecordingSeconds(0);
      return;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop();
      } catch {
        // ignore
      }
    } else {
      releaseStream();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  }, [clearTimer, releaseStream]);

  const speakWithBrowserFallback = useCallback((id: string, cleanText: string) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setSpeakingId(null);
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = 'es-AR';
      const voices = window.speechSynthesis.getVoices();
      const esVoice =
        voices.find((v) => v.lang.toLowerCase().startsWith('es-ar')) ||
        voices.find((v) => v.lang.toLowerCase().startsWith('es'));
      if (esVoice) utter.voice = esVoice;
      utter.rate = 1.02;
      utter.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
      utter.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
      setSpeakingId(id);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingId(null);
    }
  }, []);

  const toggleSpeakText = useCallback(
    async (id: string, text: string) => {
      if (speakingId === id || loadingSpeechId === id) {
        stopSpeaking();
        return;
      }
      stopSpeaking();
      const clean = stripMarkdownForSpeech(text);
      if (!clean) return;

      if (isOnline) {
        setLoadingSpeechId(id);
        try {
          const token = await getAuthToken();
          if (token) {
            const res = await fetch('/api/assistant-speak', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify({ text: clean }),
              signal: AbortSignal.timeout(18000),
            });
            if (res.ok) {
              const data = (await res.json().catch(() => null)) as {
                audioBase64?: string;
                mimeType?: string;
              } | null;
              if (data?.audioBase64) {
                const binary = atob(data.audioBase64);
                const bytes = new Uint8Array(binary.length);
                for (let i = 0; i < binary.length; i++) {
                  bytes[i] = binary.charCodeAt(i);
                }
                const wavBlob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
                const url = URL.createObjectURL(wavBlob);
                activeObjectUrlRef.current = url;
                const audio = new Audio(url);
                audioElRef.current = audio;
                audio.onended = () => {
                  stopSpeaking();
                };
                audio.onerror = () => {
                  stopSpeaking();
                };
                setLoadingSpeechId(null);
                setSpeakingId(id);
                await audio.play();
                return;
              }
            }
          }
        } catch {
          // Fall back smoothly to local browser speechSynthesis
        } finally {
          setLoadingSpeechId((cur) => (cur === id ? null : cur));
        }
      }

      speakWithBrowserFallback(id, clean);
    },
    [getAuthToken, isOnline, loadingSpeechId, speakWithBrowserFallback, speakingId, stopSpeaking]
  );

  return {
    isRecording,
    isTranscribing,
    recordingSeconds,
    liveTranscript,
    speakingId,
    loadingSpeechId,
    startRecording,
    stopAndSendRecording,
    cancelRecording,
    toggleSpeakText,
    stopSpeaking,
  };
}
