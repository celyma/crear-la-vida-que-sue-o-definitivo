import type { Request, Response } from 'express';
import { verifyOwnerBearer, verifyPinWithRateLimit } from '../../../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const forwardedFor = req.headers['x-forwarded-for'];
  const ip =
    typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0].trim()
      : req.socket?.remoteAddress || 'unknown';
  const key = `${authResult.uid}:${ip}`;

  const result = verifyPinWithRateLimit(key, (req.body || {}) as Record<string, unknown>);
  if (result.ok === false) {
    return res.status(result.status).json({
      error: result.error,
      retryAfterSeconds: result.retryAfterSeconds,
      remainingAttempts: result.remainingAttempts,
    });
  }

  return res.status(200).json({
    unlocked: true,
    unlockedAt: result.unlockedAt,
  });
}
