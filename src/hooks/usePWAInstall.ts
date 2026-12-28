import { useEffect, useState } from 'react';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PWADeviceKind =
  | 'ios'
  | 'macos-safari'
  | 'android'
  | 'desktop'
  | 'other';

export interface PWAInstallSnapshot {
  deferredPrompt: BeforeInstallPromptEvent | null;
  isInstalled: boolean;
  isIOS: boolean;
  isMacSafari: boolean;
  isIOSInAppBrowser: boolean;
  canNativeShare: boolean;
  deviceKind: PWADeviceKind;
  isInIframe: boolean;
  installing: boolean;
  justInstalled: boolean;
}

const listeners = new Set<(snap: PWAInstallSnapshot) => void>();
let initialized = false;
let state: PWAInstallSnapshot = {
  deferredPrompt: null,
  isInstalled: false,
  isIOS: false,
  isMacSafari: false,
  isIOSInAppBrowser: false,
  canNativeShare: false,
  deviceKind: 'other',
  isInIframe: false,
  installing: false,
  justInstalled: false,
};

function computeStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as unknown as { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia !== 'function') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: window-controls-overlay)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches ||
    window.matchMedia('(display-mode: minimal-ui)').matches
  );
}

function detectDeviceInfo(): {
  isIOS: boolean;
  isMacSafari: boolean;
  isIOSInAppBrowser: boolean;
  canNativeShare: boolean;
  deviceKind: PWADeviceKind;
  isInIframe: boolean;
} {
  if (typeof window === 'undefined') {
    return {
      isIOS: false,
      isMacSafari: false,
      isIOSInAppBrowser: false,
      canNativeShare: false,
      deviceKind: 'other',
      isInIframe: false,
    };
  }
  const ua = window.navigator.userAgent || '';
  const uaLower = ua.toLowerCase();
  const isIOS =
    /iphone|ipad|ipod/.test(uaLower) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
  const isAndroid = /android/.test(uaLower);
  const isSafariEngine =
    /safari/i.test(ua) &&
    !/chrome|crios|chromium|edg|edgios|edga|opr|fxios|firefox|samsungbrowser/i.test(ua);
  const isMacSafari = !isIOS && /macintosh|mac os x/i.test(ua) && isSafariEngine;
  const isIOSInAppBrowser =
    isIOS &&
    /(instagram|fbav|fban|whatsapp|tiktok|bytedance|twitter|line|snapchat|micromessenger|gsa|telegram)/i.test(
      ua
    );
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';
  const isInIframe = (() => {
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();

  let deviceKind: PWADeviceKind = 'desktop';
  if (isIOS) deviceKind = 'ios';
  else if (isMacSafari) deviceKind = 'macos-safari';
  else if (isAndroid) deviceKind = 'android';

  return { isIOS, isMacSafari, isIOSInAppBrowser, canNativeShare, deviceKind, isInIframe };
}

function emit(patch: Partial<PWAInstallSnapshot>): void {
  state = { ...state, ...patch };
  listeners.forEach((cb) => cb(state));
}

/**
 * Inicializa el escuchador global de `beforeinstallprompt` antes de montar React
 * para no perder el evento al cambiar de pantalla (p. ej. al entrar a Ajustes).
 */
export function initPWAInstallCapture(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  const info = detectDeviceInfo();
  state = {
    ...state,
    ...info,
    isInstalled: computeStandalone(),
  };

  const handleBeforeInstallPrompt = (e: Event) => {
    e.preventDefault();
    emit({
      deferredPrompt: e as BeforeInstallPromptEvent,
      isInstalled: computeStandalone(),
    });
  };

  const handleAppInstalled = () => {
    emit({
      deferredPrompt: null,
      isInstalled: true,
      installing: false,
      justInstalled: true,
    });
  };

  window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  window.addEventListener('appinstalled', handleAppInstalled);

  if (typeof window.matchMedia === 'function') {
    const queries = [
      window.matchMedia('(display-mode: standalone)'),
      window.matchMedia('(display-mode: minimal-ui)'),
      window.matchMedia('(display-mode: window-controls-overlay)'),
    ];
    const onChange = () => emit({ isInstalled: computeStandalone() });
    queries.forEach((q) => {
      if (typeof q.addEventListener === 'function') {
        q.addEventListener('change', onChange);
      } else if (typeof q.addListener === 'function') {
        q.addListener(onChange);
      }
    });
  }
}

export async function triggerPWAInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  initPWAInstallCapture();
  const promptEvent = state.deferredPrompt;
  if (!promptEvent) return 'unavailable';

  emit({ installing: true });
  try {
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') {
      emit({
        deferredPrompt: null,
        isInstalled: true,
        installing: false,
        justInstalled: true,
      });
      return 'accepted';
    }
    emit({ deferredPrompt: null, installing: false });
    return 'dismissed';
  } catch {
    emit({ installing: false });
    return 'unavailable';
  }
}

/**
 * Abre directamente la hoja nativa de Compartir de iOS/iPadOS apuntando a la raíz de la app
 * para que la usuaria solo tenga que tocar "Agregar a inicio" -> "Agregar".
 */
export async function openIOSShareSheet(): Promise<'shared' | 'cancelled' | 'unavailable'> {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'unavailable';
  if (typeof navigator.share !== 'function') return 'unavailable';
  try {
    const rootUrl = `${window.location.origin}/`;
    await navigator.share({
      title: 'Creando la vida que sueño',
      text: 'Tocá «Agregar a inicio» para instalar la app en tu iPhone.',
      url: rootUrl,
    });
    return 'shared';
  } catch (err) {
    if (err && typeof err === 'object' && 'name' in err && (err as { name?: string }).name === 'AbortError') {
      return 'cancelled';
    }
    return 'unavailable';
  }
}

export function usePWAInstall() {
  const [snap, setSnap] = useState<PWAInstallSnapshot>(() => {
    initPWAInstallCapture();
    return state;
  });

  useEffect(() => {
    initPWAInstallCapture();
    setSnap(state);
    const listener = (next: PWAInstallSnapshot) => setSnap(next);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  return {
    isInstallable: Boolean(snap.deferredPrompt),
    isInstalled: snap.isInstalled,
    isIOS: snap.isIOS,
    isMacSafari: snap.isMacSafari,
    isIOSInAppBrowser: snap.isIOSInAppBrowser,
    canNativeShare: snap.canNativeShare,
    deviceKind: snap.deviceKind,
    isInIframe: snap.isInIframe,
    installing: snap.installing,
    justInstalled: snap.justInstalled,
    install: triggerPWAInstall,
    openShareSheet: openIOSShareSheet,
  };
}
