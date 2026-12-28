import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerAppAutoUpdates } from './lib/appSync.ts';
import { initPWAInstallCapture } from './hooks/usePWAInstall.ts';

initPWAInstallCapture();
registerAppAutoUpdates();

createRoot(document.getElementById('root')!).render(<App />);
