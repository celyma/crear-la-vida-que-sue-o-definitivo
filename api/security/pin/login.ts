import type { Request, Response } from 'express';
import { loginWithPin } from '../../../lib/apiCore.ts';

export default function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  const forwardedFor = req.headers['x-forwarded-for'];
  const ip =
    typeof forwardedFor === 'string'
      ? forwardedFor.split(',')[0].trim()
      : req.socket?.remoteAddress || 'unknown';
  const body = (req.body || {}) as { pin?: unknown };
  const result = loginWithPin(`pin-login:${ip}`, body.pin);
  if (result.ok === false) {
    return res.status(result.status).json({
      error: result.error,
      retryAfterSeconds: result.retryAfterSeconds,
      remainingAttempts: result.remainingAttempts,
    });
  }
  return res.status(200).json({
    unlocked: true,
    sessionToken: result.sessionToken,
  });
}
