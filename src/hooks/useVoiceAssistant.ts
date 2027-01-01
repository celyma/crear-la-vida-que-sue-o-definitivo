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

const AUTO_SPEAK_STORAGE_KEY = 'clara_auto_speak_v1';
const AUTO_SPEAK_EVENT = 'clara-autospeak-changed';
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';

function readStoredAutoSpeak(): boolean {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, '1');
    } catch {
      // ignore storage errors
    }
  }
  return true;
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/[*_`#•]/g, '')
    .replace(/\$\s*([\d.]+),00\s*ARS\b/gi, '$1 pesos')
    .replace(/\$\s*([\d.]+),(\d{2})\s*ARS\b/gi, '$1 con $2 pesos')
    .replace(/\bUS\$\s*([\d.]+),00(?:\s*USD)?\b/gi, '$1 dólares')
    .replace(/\bUS\$\s*([\d.]+),(\d{2})(?:\s*USD)?\b/gi, '$1 con $2 dólares')
    .replace(/€\s*([\d.]+),00(?:\s*EUR)?\b/gi, '$1 euros')
    .replace(/\bARS\b/g, 'pesos')
    .replace(/\bUSD\b/g, 'dólares')
    .replace(/\bEUR\b/g, 'euros')
    .replace(/\s*→\s*/g, ', ')
    .replace(/\s*·\s*/g, ', ')
    .replace(/\s*\n+\s*/g, '. ')
    .replace(/\.\s*\./g, '.')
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
  const [pendingAudioId, setPendingAudioId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState<boolean>(() => readStoredAutoSpeak());

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const recognitionTranscriptRef = useRef('');
  const sharedAudioElRef = useRef<HTMLAudioElement | null>(null);
  const audioPrimedRef = useRef(false);
  const audioCacheRef = useRef<Map<string, string>>(new Map());
  const speechSeqRef = useRef(0);
  const pendingAutoPlayRef = useRef<{
    id: string;
    url?: string;
    fallbackText?: string;
    seq: number;
  } | null>(null);
  const autoSpeakRef = useRef(true);
  autoSpeakRef.current = true;
  const onTranscriptReadyRef = useRef(onTranscriptReady);
  onTranscriptReadyRef.current = onTranscriptReady;
  const onVoiceErrorRef = useRef(onVoiceError);
  onVoiceErrorRef.current = onVoiceError;
  const getAuthTokenRef = useRef(getAuthToken);
  getAuthTokenRef.current = getAuthToken;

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

  const ensureAudioElement = useCallback((): HTMLAudioElement | null => {
    if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
    if (!sharedAudioElRef.current) {
      const el = new Audio();
      el.preload = 'auto';
      sharedAudioElRef.current = el;
    }
    return sharedAudioElRef.current;
  }, []);

  const primeAudioPlayback = useCallback(() => {
    if (audioPrimedRef.current) return;
    const el = ensureAudioElement();
    if (!el) return;
    try {
      el.muted = true;
      el.src = SILENT_WAV_DATA_URI;
      const playPromise = el.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            try {
              el.pause();
              el.currentTime = 0;
            } catch {
              // ignore
            }
            el.muted = false;
            audioPrimedRef.current = true;
          })
          .catch(() => {
            el.muted = false;
          });
      } else {
        el.pause();
        el.muted = false;
        audioPrimedRef.current = true;
      }
    } catch {
      el.muted = false;
    }
  }, [ensureAudioElement]);

  const stopSpeaking = useCallback(() => {
    speechSeqRef.current += 1;
    pendingAutoPlayRef.current = null;
    setPendingAudioId(null);
    if (sharedAudioElRef.current) {
      try {
        sharedAudioElRef.current.onended = null;
        sharedAudioElRef.current.onerror = null;
        sharedAudioElRef.current.pause();
        sharedAudioElRef.current.currentTime = 0;
      } catch {
        // ignore
      }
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

  const toggleAutoSpeak = useCallback(() => {
    // Clara always responds with both text and audio without exception.
    primeAudioPlayback();
    setAutoSpeak(true);
    try {
      window.localStorage.setItem(AUTO_SPEAK_STORAGE_KEY, '1');
      window.dispatchEvent(new CustomEvent<boolean>(AUTO_SPEAK_EVENT, { detail: true }));
    } catch {
      // ignore storage failures
    }
  }, [primeAudioPlayback]);

  useEffect(() => {
    const onSync = () => {
      setAutoSpeak(true);
    };
    window.addEventListener(AUTO_SPEAK_EVENT, onSync);
    return () => {
      window.removeEventListener(AUTO_SPEAK_EVENT, onSync);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const retryPendingAudio = () => {
      const pending = pendingAutoPlayRef.current;
      if (!pending || pending.seq !== speechSeqRef.current) return;
      pendingAutoPlayRef.current = null;
      setPendingAudioId(null);
      if (pending.url) {
        const el = sharedAudioElRef.current;
        if (!el) return;
        el.onended = () => {
          if (pending.seq === speechSeqRef.current) stopSpeaking();
        };
        el.onerror = () => {
          if (pending.seq === speechSeqRef.current) stopSpeaking();
        };
        el.muted = false;
        el.src = pending.url;
        el.currentTime = 0;
        setSpeakingId(pending.id);
        void el.play().then(
          () => {
            audioPrimedRef.current = true;
          },
          () => {
            setSpeakingId((cur) => (cur === pending.id ? null : cur));
          }
        );
      } else if (pending.fallbackText && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(pending.fallbackText);
          utter.lang = 'es-AR';
          const voices = window.speechSynthesis.getVoices();
          const esVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
          const preferredVoice =
            esVoices.find(
              (v) =>
                /natural|neural|google|elena|paulina|monica|sabina|sofia/i.test(v.name) &&
                v.lang.toLowerCase().startsWith('es-ar')
            ) ||
            esVoices.find((v) =>
              /natural|neural|google|elena|paulina|monica|sabina|sofia/i.test(v.name)
            ) ||
            esVoices.find((v) => v.lang.toLowerCase().startsWith('es-ar')) ||
            esVoices[0];
          if (preferredVoice) utter.voice = preferredVoice;
          utter.rate = 1.04;
          utter.pitch = 1.08;
          utter.onend = () => setSpeakingId((cur) => (cur === pending.id ? null : cur));
          utter.onerror = () => setSpeakingId((cur) => (cur === pending.id ? null : cur));
          setSpeakingId(pending.id);
          window.speechSynthesis.speak(utter);
        } catch {
          setSpeakingId(null);
        }
      }
    };
    window.addEventListener('pointerdown', retryPendingAudio, { passive: true });
    window.addEventListener('touchend', retryPendingAudio, { passive: true });
    window.addEventListener('click', retryPendingAudio, { passive: true });
    window.addEventListener('keydown', retryPendingAudio, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', retryPendingAudio);
      window.removeEventListener('touchend', retryPendingAudio);
      window.removeEventListener('click', retryPendingAudio);
      window.removeEventListener('keydown', retryPendingAudio);
    };
  }, [stopSpeaking]);

  useEffect(() => {
    const cache = audioCacheRef.current;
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
      cache.forEach((url) => {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      });
      cache.clear();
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
          onVoiceErrorRef.current?.('Activá el permiso del micrófono en tu navegador para hablarle a Clara.');
        } else if (ev.error === 'network' && typeof navigator !== 'undefined' && !navigator.onLine) {
          onVoiceErrorRef.current?.('Sin conexión este navegador no permite dictado por voz; podés escribirle igual a Clara offline.');
        } else if (ev.error && ev.error !== 'aborted' && ev.error !== 'no-speech') {
          onVoiceErrorRef.current?.('No pude escuchar el audio. Probá de nuevo o escribile a Clara.');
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
          onTranscriptReadyRef.current(text);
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
  }, [clearTimer]);

  const startRecording = useCallback(async () => {
    if (isRecording || isTranscribing) return;
    stopSpeaking();
    onVoiceErrorRef.current?.(null);

    const canMediaRecord =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined';

    if (!isOnline || !canMediaRecord) {
      const started = startBrowserDictation();
      if (!started) {
        onVoiceErrorRef.current?.(
          isOnline
            ? 'Tu navegador no permite grabar audio desde acá. Probá escribirle a Clara.'
            : 'Sin conexión este navegador no permite dictado por voz; podés escribirle igual a Clara offline.'
        );
      }
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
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

        if (blob.size < 100) {
          onVoiceErrorRef.current?.('El audio quedó muy cortito. Hablá un segundo más y tocá Enviar.');
          return;
        }

        setIsTranscribing(true);
        try {
          const token = await getAuthTokenRef.current();
          if (!token) {
            onVoiceErrorRef.current?.('Iniciá sesión primero para enviarle audios a Clara.');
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
            signal: AbortSignal.timeout(24000),
          });
          const data = (await res.json().catch(() => null)) as {
            text?: string;
            error?: string;
          } | null;

          if (!res.ok || !data?.text) {
            onVoiceErrorRef.current?.(
              data?.error || 'No pude transcribir el audio. Probá de nuevo o escribile a Clara.'
            );
            return;
          }
          onTranscriptReadyRef.current(data.text.trim());
        } catch {
          onVoiceErrorRef.current?.(
            'No se pudo procesar el audio por un corte de conexión. Probá de nuevo o escribile.'
          );
        } finally {
          setIsTranscribing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      // Record as a single complete container for maximum compatibility across Chrome/Safari/Android
      recorder.start();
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
        onVoiceErrorRef.current?.('Necesito permiso del micrófono para escucharte. Habilitalo y probá de nuevo.');
      } else {
        const started = startBrowserDictation();
        if (!started) {
          onVoiceErrorRef.current?.('No pude acceder al micrófono en este dispositivo.');
        }
      }
    }
  }, [
    clearTimer,
    isOnline,
    isRecording,
    isTranscribing,
    releaseStream,
    startBrowserDictation,
    stopSpeaking,
  ]);

  const stopAndSendRecording = useCallback(() => {
    primeAudioPlayback();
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
  }, [primeAudioPlayback]);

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
      const esVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
      const preferredVoice =
        esVoices.find((v) => /natural|neural|google|elena|paulina|monica|sabina|sofia/i.test(v.name) && v.lang.toLowerCase().startsWith('es-ar')) ||
        esVoices.find((v) => /natural|neural|google|elena|paulina|monica|sabina|sofia/i.test(v.name)) ||
        esVoices.find((v) => v.lang.toLowerCase().startsWith('es-ar')) ||
        esVoices[0];
      if (preferredVoice) utter.voice = preferredVoice;
      utter.rate = 1.04;
      utter.pitch = 1.08;
      utter.onend = () => setSpeakingId((cur) => (cur === id ? null : cur));
      utter.onerror = () => setSpeakingId((cur) => (cur === id ? null : cur));
      setSpeakingId(id);
      window.speechSynthesis.speak(utter);
    } catch {
      setSpeakingId(null);
    }
  }, []);

  const playWavUrl = useCallback(
    async (id: string, url: string, seq: number): Promise<'played' | 'blocked' | 'failed'> => {
      const audio = ensureAudioElement();
      if (!audio) return 'failed';
      try {
        audio.onended = null;
        audio.onerror = null;
        audio.pause();
        audio.muted = false;
        audio.src = url;
        audio.currentTime = 0;
        audio.onended = () => {
          if (seq === speechSeqRef.current) stopSpeaking();
        };
        audio.onerror = () => {
          if (seq === speechSeqRef.current) stopSpeaking();
        };
        setLoadingSpeechId(null);
        setSpeakingId(id);
        await audio.play();
        audioPrimedRef.current = true;
        return 'played';
      } catch (err) {
        if (seq !== speechSeqRef.current) return 'played';
        setSpeakingId((cur) => (cur === id ? null : cur));
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          return 'blocked';
        }
        return 'failed';
      }
    },
    [ensureAudioElement, stopSpeaking]
  );

  const speakText = useCallback(
    async (id: string, text: string) => {
      stopSpeaking();
      const seq = speechSeqRef.current;
      const clean = stripMarkdownForSpeech(text);
      if (!clean) return;

      const cacheKey = `clara-zephyr-v1::${id}::${clean.slice(0, 80)}::${clean.length}`;
      const cachedUrl = audioCacheRef.current.get(cacheKey);
      if (cachedUrl) {
        const outcome = await playWavUrl(id, cachedUrl, seq);
        if (outcome === 'played' || outcome === 'blocked') return;
      }

      const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      const tryOnlineTts = isOnline && browserOnline;
      let serverAudioFailedOrUnavailable = !tryOnlineTts;
      let networkUnreachable = !tryOnlineTts;

      if (tryOnlineTts) {
        setLoadingSpeechId(id);
        try {
          const token = await getAuthTokenRef.current();
          if (seq !== speechSeqRef.current) return;
          if (token) {
            let data: { audioBase64?: string; mimeType?: string } | null = null;
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                const res = await fetch('/api/assistant-speak', {
                  method: 'POST',
                  headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${token}`,
                  },
                  body: JSON.stringify({ text: clean }),
                  signal: AbortSignal.timeout(18000),
                });
                if (seq !== speechSeqRef.current) return;
                networkUnreachable = false;
                if (res.ok) {
                  data = (await res.json().catch(() => null)) as {
                    audioBase64?: string;
                    mimeType?: string;
                  } | null;
                  if (data?.audioBase64) break;
                }
                if (res.status < 500) break;
              } catch (fetchErr) {
                if (seq !== speechSeqRef.current) return;
                if (
                  (typeof navigator !== 'undefined' && navigator.onLine === false) ||
                  fetchErr instanceof TypeError
                ) {
                  networkUnreachable = true;
                  break;
                }
              }
            }

            if (seq !== speechSeqRef.current) return;
            if (data?.audioBase64) {
              const binary = atob(data.audioBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i++) {
                bytes[i] = binary.charCodeAt(i);
              }
              const wavBlob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
              const url = URL.createObjectURL(wavBlob);

              // Keep cache bounded to 12 clips
              if (audioCacheRef.current.size >= 12) {
                const oldestKey = audioCacheRef.current.keys().next().value;
                if (oldestKey) {
                  const oldUrl = audioCacheRef.current.get(oldestKey);
                  if (oldUrl) URL.revokeObjectURL(oldUrl);
                  audioCacheRef.current.delete(oldestKey);
                }
              }
              audioCacheRef.current.set(cacheKey, url);

              const outcome = await playWavUrl(id, url, seq);
              if (outcome === 'blocked' && seq === speechSeqRef.current) {
                pendingAutoPlayRef.current = { id, url, seq };
                setPendingAudioId(id);
                return;
              }
              if (outcome === 'played') {
                setPendingAudioId((cur) => (cur === id ? null : cur));
                return;
              }
            }
            serverAudioFailedOrUnavailable = true;
          } else {
            serverAudioFailedOrUnavailable = true;
            if (typeof navigator !== 'undefined' && navigator.onLine === false) {
              networkUnreachable = true;
            }
          }
        } catch {
          if (seq !== speechSeqRef.current) return;
          serverAudioFailedOrUnavailable = true;
        } finally {
          setLoadingSpeechId((cur) => (cur === id ? null : cur));
        }
      }

      if (seq !== speechSeqRef.current) return;
      // Clara must ALWAYS reply with audio as well as text — no exceptions.
      // Try Clara's server Zephyr voice first; if unavailable or playback fails for any reason,
      // immediately fall back to the device's Spanish voice so no reply is ever silent.
      if (serverAudioFailedOrUnavailable || networkUnreachable) {
        speakWithBrowserFallback(id, clean);
      }
    },
    [isOnline, playWavUrl, speakWithBrowserFallback, stopSpeaking]
  );

  const speakIfAutoEnabled = useCallback(
    (id: string, text: string) => {
      void speakText(id, text);
    },
    [speakText]
  );

  const toggleSpeakText = useCallback(
    async (id: string, text: string) => {
      primeAudioPlayback();
      if (speakingId === id || loadingSpeechId === id) {
        stopSpeaking();
        return;
      }
      await speakText(id, text);
    },
    [loadingSpeechId, primeAudioPlayback, speakText, speakingId, stopSpeaking]
  );

  return {
    isRecording,
    isTranscribing,
    recordingSeconds,
    liveTranscript,
    speakingId,
    loadingSpeechId,
    pendingAudioId,
    autoSpeak,
    toggleAutoSpeak,
    primeAudioPlayback,
    startRecording,
    stopAndSendRecording,
    cancelRecording,
    speakText,
    speakIfAutoEnabled,
    toggleSpeakText,
    stopSpeaking,
  };
}
