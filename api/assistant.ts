import type { Request, Response } from 'express';
import {
  generateMonthlyAssistantAdvice,
  verifyOwnerBearer,
  type AssistantSummaryPayload,
} from '../lib/apiCore.ts';

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Método no permitido.' });
  }

  const authResult = await verifyOwnerBearer(req.headers.authorization);
  if (authResult.ok === false) {
    return res.status(authResult.status).json({ error: authResult.error });
  }

  const body = (req.body || {}) as Partial<AssistantSummaryPayload>;
  if (
    !body ||
    typeof body.periodLabel !== 'string' ||
    !Array.isArray(body.currencies) ||
    !Array.isArray(body.goals)
  ) {
    return res.status(400).json({ error: 'Resumen mensual inválido para consultar al asistente.' });
  }

  const result = await generateMonthlyAssistantAdvice({
    periodLabel: body.periodLabel,
    question: typeof body.question === 'string' ? body.question : '',
    history: Array.isArray(body.history) ? body.history : undefined,
    currencies: body.currencies,
    recentMonths: Array.isArray(body.recentMonths) ? body.recentMonths : undefined,
    budgets: Array.isArray(body.budgets) ? body.budgets : undefined,
    exchangeRates: body.exchangeRates ?? null,
    goals: body.goals,
    invoicing: body.invoicing,
    serviceRates: body.serviceRates ?? null,
    servicePlans: Array.isArray(body.servicePlans) ? body.servicePlans : undefined,
    benchmarks: body.benchmarks ?? null,
  });

  if (result.ok === false) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(200).json({ reply: result.reply, sources: result.sources });
}
