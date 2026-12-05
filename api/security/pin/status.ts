import type { Request, Response } from 'express';
import { getPinConfigStatus } from '../../../lib/apiCore.ts';

export default function handler(req: Request, res: Response) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }
  return res.status(200).json(getPinConfigStatus());
}
