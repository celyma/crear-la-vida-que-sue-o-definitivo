import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { registerAppAutoUpdates } from './lib/appSync.ts';

registerAppAutoUpdates();

createRoot(document.getElementById('root')!).render(<App />);
