import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerAppAutoUpdates } from './lib/appSync.ts';
import { initPWAInstallCapture } from './hooks/usePWAInstall.ts';

// Safe polyfill for older iOS Safari / WebKit (< 16.4) where AbortSignal.timeout does not exist.
if (
  typeof AbortSignal !== 'undefined' &&
  typeof (AbortSignal as unknown as { timeout?: (ms: number) => AbortSignal }).timeout !== 'function'
) {
  (AbortSignal as unknown as { timeout: (ms: number) => AbortSignal }).timeout = (ms: number) => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      try {
        controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
      } catch {
        controller.abort();
      }
    }, ms);
    controller.signal.addEventListener('abort', () => window.clearTimeout(timer), { once: true });
    return controller.signal;
  };
}

initPWAInstallCapture();
registerAppAutoUpdates();

createRoot(document.getElementById('root')!).render(<App />);
