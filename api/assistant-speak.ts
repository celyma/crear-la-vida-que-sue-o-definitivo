import type { Request, Response } from 'express';
import { synthesizeClaraSpeech, verifyOwnerBearer } from '../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const body = (req.body || {}) as { text?: unknown };
  if (typeof body.text !== 'string' || !body.text.trim()) {
    return res.status(400).json({ error: 'Falta el texto para reproducir.' });
  }

  const result = await synthesizeClaraSpeech(body.text);
  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(200).json({ audioBase64: result.audioBase64, mimeType: result.mimeType });
}
