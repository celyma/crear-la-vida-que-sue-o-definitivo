import type { Request, Response } from 'express';
import {
  clearSyncedOwnerPin,
  setSyncedOwnerPin,
  verifyOwnerBearer,
} from '../../../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  if (req.method === 'DELETE') {
    clearSyncedOwnerPin();
    return res.status(200).json({ synced: false });
  }

  const body = (req.body || {}) as {
    pinHash?: unknown;
    pinSalt?: unknown;
    pinUpdatedAt?: unknown;
  };
  const result = setSyncedOwnerPin(body.pinHash, body.pinSalt, body.pinUpdatedAt);
  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(200).json({ synced: true });
}
