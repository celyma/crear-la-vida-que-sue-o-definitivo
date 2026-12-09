import type { Request, Response } from 'express';
import { fetchLiveArgentinaBenchmarks, verifyOwnerBearer } from '../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  try {
    const data = await fetchLiveArgentinaBenchmarks(req.query?.refresh === '1');
    return res.status(200).json(data);
  } catch (err) {
    console.error('Argentina benchmarks fetch failed:', err);
    return res.status(503).json({
      error: 'No se pudieron consultar las referencias actualizadas de Argentina.',
    });
  }
}
