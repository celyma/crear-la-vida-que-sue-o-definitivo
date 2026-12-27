import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import dotenv from 'dotenv';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  claimInitialPin,
  clearSyncedOwnerPin,
  ensureFirebaseAdminApp,
  fetchLiveArgentinaBenchmarks,
  fetchLiveExchangeRates,
  generateMonthlyAssistantAdvice,
  getPinConfigStatus,
  hashPinValue,
  loginWithPin,
  setSyncedOwnerPin,
  synthesizeClaraSpeech,
  transcribeAssistantAudio,
  verifyOwnerBearer,
  verifyPinWithRateLimit,
  type AssistantSummaryPayload,
} from './lib/apiCore.ts';

dotenv.config();

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = 3000;

ensureFirebaseAdminApp();

interface AuthenticatedRequest extends Request {
  authUser?: {
    uid: string;
    email: string;
  };
}

async function requireOwnerAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const result = await verifyOwnerBearer(req.headers.authorization);
  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error });
  }
  req.authUser = { uid: result.uid, email: result.email };
  return next();
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  app.set('trust proxy', 1);
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive, nosnippet');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), interest-cohort=()');
    next();
  });
  app.use(express.json({ limit: '10mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/security/pin/status', (_req: Request, res: Response) => {
    res.json(getPinConfigStatus());
  });

  app.post('/api/security/pin/sync', requireOwnerAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { pinHash?: unknown; pinSalt?: unknown; pinUpdatedAt?: unknown };
    const result = setSyncedOwnerPin(body.pinHash, body.pinSalt, body.pinUpdatedAt);
    if (result.ok === false) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json({ synced: true });
  });

  app.delete('/api/security/pin/sync', requireOwnerAuth, (_req: AuthenticatedRequest, res: Response) => {
    clearSyncedOwnerPin();
    return res.json({ synced: false });
  });

  app.post('/api/security/pin/claim', requireOwnerAuth, (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as { pin?: unknown };
    const result = claimInitialPin(body.pin);
    if (result.ok === false) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json({
      unlocked: true,
      pinHash: result.pinHash,
      pinSalt: result.pinSalt,
      pinUpdatedAt: result.pinUpdatedAt,
    });
  });

  app.post('/api/security/pin/login', (req: Request, res: Response) => {
    const body = (req.body || {}) as { pin?: unknown };
    const key = `pin-login:${req.ip || 'unknown'}`;
    const result = loginWithPin(key, body.pin);
    if (result.ok === false) {
      return res.status(result.status).json({
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        remainingAttempts: result.remainingAttempts,
      });
    }
    return res.json({
      unlocked: true,
      sessionToken: result.sessionToken,
    });
  });

  app.post('/api/security/pin/hash', requireOwnerAuth, (req: AuthenticatedRequest, res: Response) => {
    const { pin } = req.body as { pin?: unknown };
    const hashed = hashPinValue(typeof pin === 'string' ? pin : '');
    if (hashed.ok === false) {
      return res.status(hashed.status).json({ error: hashed.error });
    }
    return res.json({
      pinHash: hashed.pinHash,
      pinSalt: hashed.pinSalt,
      pinUpdatedAt: hashed.pinUpdatedAt,
    });
  });

  app.post('/api/security/pin/verify', requireOwnerAuth, (req: AuthenticatedRequest, res: Response) => {
    const key = `${req.authUser?.uid || 'anon'}:${req.ip || 'unknown'}`;
    const result = verifyPinWithRateLimit(key, (req.body || {}) as Record<string, unknown>);
    if (result.ok === false) {
      return res.status(result.status).json({
        error: result.error,
        retryAfterSeconds: result.retryAfterSeconds,
        remainingAttempts: result.remainingAttempts,
      });
    }
    return res.json({
      unlocked: true,
      unlockedAt: result.unlockedAt,
    });
  });

  app.get('/api/exchange-rates', requireOwnerAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const data = await fetchLiveExchangeRates(req.query.refresh === '1');
      return res.json(data);
    } catch (err) {
      console.error('Exchange rate fetch failed:', err);
      return res.status(503).json({
        error:
          'No se pudieron obtener las cotizaciones en tiempo real. Tus importes originales permanecen intactos.',
      });
    }
  });

  app.get(
    '/api/argentina-benchmarks',
    requireOwnerAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const data = await fetchLiveArgentinaBenchmarks(req.query.refresh === '1');
        return res.json(data);
      } catch (err) {
        console.error('Argentina benchmarks fetch failed:', err);
        return res.status(503).json({
          error: 'No se pudieron consultar las referencias actualizadas de Argentina.',
        });
      }
    }
  );

  app.post('/api/assistant', requireOwnerAuth, async (req: AuthenticatedRequest, res: Response) => {
    const body = (req.body || {}) as Partial<AssistantSummaryPayload>;
    if (!body || typeof body.periodLabel !== 'string' || !Array.isArray(body.currencies) || !Array.isArray(body.goals)) {
      return res.status(400).json({ error: 'Resumen mensual inválido para consultar al asistente.' });
    }
    const result = await generateMonthlyAssistantAdvice({
      periodLabel: body.periodLabel,
      selectedPeriod: typeof body.selectedPeriod === 'string' ? body.selectedPeriod : undefined,
      defaultCurrency: typeof body.defaultCurrency === 'string' ? body.defaultCurrency : undefined,
      question: typeof body.question === 'string' ? body.question : '',
      history: Array.isArray(body.history) ? body.history : undefined,
      memories: Array.isArray(body.memories) ? body.memories : undefined,
      recentTransactions: Array.isArray(body.recentTransactions) ? body.recentTransactions : undefined,
      recentInvoices: Array.isArray(body.recentInvoices) ? body.recentInvoices : undefined,
      currencies: body.currencies,
      recentMonths: Array.isArray(body.recentMonths) ? body.recentMonths : undefined,
      budgets: Array.isArray(body.budgets) ? body.budgets : undefined,
      exchangeRates: body.exchangeRates ?? null,
      goals: body.goals,
      invoicing: body.invoicing,
      serviceRates: body.serviceRates ?? null,
      servicePlans: Array.isArray(body.servicePlans) ? body.servicePlans : undefined,
      benchmarks: body.benchmarks ?? null,
      paymentRemindersSummary: body.paymentRemindersSummary ?? null,
      calendarSummary: body.calendarSummary ?? null,
      automationSummary: body.automationSummary ?? null,
    });
    if (result.ok === false) {
      return res.status(result.status).json({ error: result.error });
    }
    return res.json({
      reply: result.reply,
      sources: result.sources,
      memoriesToUpsert: result.memoriesToUpsert,
      actions: result.actions,
    });
  });

  app.post(
    '/api/assistant-transcribe',
    requireOwnerAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as { audioBase64?: unknown; mimeType?: unknown };
      if (typeof body.audioBase64 !== 'string' || !body.audioBase64.trim()) {
        return res.status(400).json({ error: 'Falta el audio para transcribir.' });
      }
      const result = await transcribeAssistantAudio({
        audioBase64: body.audioBase64,
        mimeType: typeof body.mimeType === 'string' ? body.mimeType : 'audio/webm',
      });
      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ text: result.text });
    }
  );

  app.post(
    '/api/assistant-speak',
    requireOwnerAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      const body = (req.body || {}) as { text?: unknown };
      if (typeof body.text !== 'string' || !body.text.trim()) {
        return res.status(400).json({ error: 'Falta el texto para reproducir.' });
      }
      const result = await synthesizeClaraSpeech(body.text);
      if (result.ok === false) {
        return res.status(result.status).json({ error: result.error });
      }
      return res.json({ audioBase64: result.audioBase64, mimeType: result.mimeType });
    }
  );

  app.get('/api/export-project', requireOwnerAuth, async (_req: AuthenticatedRequest, res: Response) => {
    const tmpZip = path.join(os.tmpdir(), `creando-export-${Date.now()}.zip`);
    const pyScript = `
import os, sys, zipfile
root = sys.argv[1]
out_zip = sys.argv[2]
allow_files = [
    'index.html', 'package.json', 'tsconfig.json', 'vite.config.ts',
    'vercel.json', 'eslint.config.js', 'firebase-applet-config.json',
    'firebase-blueprint.json', 'firestore.rules', 'metadata.json',
    'server.ts', '.env.example', '.gitignore'
]
allow_dirs = ['src', 'public', 'api', 'lib']
with zipfile.ZipFile(out_zip, 'w', zipfile.ZIP_DEFLATED) as zf:
    for f in allow_files:
        p = os.path.join(root, f)
        if os.path.isfile(p):
            zf.write(p, f)
    for d in allow_dirs:
        dp = os.path.join(root, d)
        if not os.path.isdir(dp):
            continue
        for cur, dirs, files in os.walk(dp):
            dirs[:] = [x for x in dirs if x not in ('node_modules', 'dist', '.git')]
            for fn in files:
                if fn.startswith('.env'):
                    continue
                full = os.path.join(cur, fn)
                rel = os.path.relpath(full, root)
                zf.write(full, rel)
`;
    try {
      await execFileAsync('python3', ['-c', pyScript, __dirname, tmpZip], { timeout: 15000 });
      const buf = await fs.readFile(tmpZip);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="creando-la-vida-que-sueno.zip"');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(buf);
    } catch (err) {
      console.error('Export zip failed:', err);
      return res.status(500).json({ error: 'No se pudo generar el archivo ZIP del proyecto.' });
    } finally {
      await fs.unlink(tmpZip).catch(() => {});
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Ruta de API no encontrada.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' && err !== null && 'status' in err
        ? Number((err as { status?: unknown }).status) || 500
        : 500;
    const message =
      status === 413
        ? 'La consulta es demasiado extensa para procesarse junta.'
        : err instanceof Error && err.message
        ? err.message
        : 'Error interno del servidor.';
    if (!res.headersSent) {
      res.status(status).json({ error: message });
    }
  });

  app.use((req: Request, res: Response, next) => {
    if (/\.jfif$/i.test(req.path)) {
      res.setHeader('Content-Type', 'image/jpeg');
    }
    next();
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: { server: httpServer },
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distDir, {
        setHeaders(res, filePath) {
          if (/\.jfif$/i.test(filePath)) {
            res.setHeader('Content-Type', 'image/jpeg');
          }
          const base = path.basename(filePath);
          if (base === 'sw.js' || base === 'sw-notifications.js') {
            res.setHeader('Service-Worker-Allowed', '/');
          }
          if (
            base === 'index.html' ||
            base === 'sw.js' ||
            base === 'sw-notifications.js' ||
            base === 'registerSW.js' ||
            base === 'manifest.webmanifest' ||
            base.startsWith('workbox-')
          ) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      })
    );
    app.get('*', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Creando la vida que sueño escuchando en http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Error al iniciar el servidor:', err);
  process.exit(1);
});
