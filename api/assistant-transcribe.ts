import type { Request, Response } from 'express';
import { transcribeAssistantAudio, verifyOwnerBearer } from '../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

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
  return res.status(200).json({ text: result.text });
}
