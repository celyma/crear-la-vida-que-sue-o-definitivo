import type { Request, Response } from 'express';
import { hashPinValue, verifyOwnerBearer } from '../../../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const body = (req.body || {}) as { pin?: unknown };
  const hashed = hashPinValue(typeof body.pin === 'string' ? body.pin : '');
  if (hashed.ok === false) {
    return res.status(hashed.status).json({ error: hashed.error });
  }

  return res.status(200).json({
    pinHash: hashed.pinHash,
    pinSalt: hashed.pinSalt,
    pinUpdatedAt: hashed.pinUpdatedAt,
  });
}
