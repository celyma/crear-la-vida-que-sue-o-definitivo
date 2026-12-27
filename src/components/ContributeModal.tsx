import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { formatMoney, getTodayDateStr, roundMoney } from '../lib/currency.ts';
import { ILLUSTRATIONS, parseGoalMeta, type Goal } from '../types.ts';
import { IllustrationImg } from './DoodleChrome.tsx';

interface ContributeModalProps {
  goal: Goal | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (goal: Goal, amount: number, date: string, note: string) => Promise<boolean>;
  onCelebration?: (goalName: string) => void;
}

export function ContributeModal({
  goal,
  busy,
  onClose,
  onSubmit,
  onCelebration,
}: ContributeModalProps) {
  const [amountStr, setAmountStr] = useState('');
  const [date, setDate] = useState(getTodayDateStr());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!goal) return;
    setAmountStr('');
    setDate(getTodayDateStr());
    setNote('');
    setError(null);
  }, [goal]);

  useEffect(() => {
    if (!goal) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goal, busy, onClose]);

  if (!goal) return null;

  const meta = parseGoalMeta(goal.description);
  const remaining = Math.max(0, roundMoney(goal.targetAmount - goal.savedAmount));
  const quickPresets =
    goal.currency === 'ARS' ? [1000, 5000, 10000] : [20, 50, 100];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const amount = Number(amountStr.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setError('Ingresa un aporte mayor a cero.');
      return;
    }
    try {
      const completedNow = await onSubmit(goal, amount, date, note.trim());
      const goalTitle = goal.name;
      onClose();
      if (completedNow && onCelebration) {
        onCelebration(goalTitle);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo registrar el aporte.');
    }
  };

  return (
    <div
      className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="doodle-card modal-card-vv w-full sm:max-w-md overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-4 sm:p-6 space-y-2.5 sm:space-y-4">
        <div className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/25 mx-auto -mt-0.5 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <IllustrationImg src={ILLUSTRATIONS.agregarAhorro} alt="" className="w-11 h-11 sm:w-14 sm:h-14 shrink-0" />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold text-[#4A2E1B]">
                Registrar aporte
              </h2>
              <p className="text-xs text-[#7B583E] truncate">
                {goal.name} ·{' '}
                {meta.isFlexibleTarget
                  ? `Tenés hoy ${formatMoney(goal.savedAmount, goal.currency)} · Ahorro libre`
                  : `Falta ${formatMoney(remaining, goal.currency)}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5">
          {error && (
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3.5 py-2 text-sm font-semibold">
              {error}
            </div>
          )}

          {/* 1-tap quick amounts */}
          <div className="flex flex-wrap gap-1.5">
            {quickPresets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setAmountStr(String(preset))}
                className="px-3 py-1 rounded-full border-2 border-[#4A2E1B]/30 hover:border-[#4A2E1B] bg-[#FBF5E6] hover:bg-[#FCE79C] text-xs font-numeric font-bold text-[#4A2E1B] cursor-pointer transition-colors"
              >
                +{formatMoney(preset, goal.currency)}
              </button>
            ))}
            {!meta.isFlexibleTarget && remaining > 0 && (
              <button
                type="button"
                onClick={() => setAmountStr(String(remaining))}
                className="px-3 py-1 rounded-full border-2 border-[#4A2E1B] bg-[#E8F2DF] hover:bg-[#D8EAC8] text-xs font-display font-bold text-[#4A2E1B] cursor-pointer transition-colors"
              >
                Completar ({formatMoney(remaining, goal.currency)})
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2.5 sm:gap-3">
            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#7B583E]" htmlFor="contrib-amount">
                Importe ({goal.currency})
              </label>
              <input
                id="contrib-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3.5 py-2 text-base font-numeric font-bold"
                autoFocus
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-bold text-[#7B583E]" htmlFor="contrib-date">
                Fecha
              </label>
              <input
                id="contrib-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3.5 py-2 text-sm font-numeric"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-[#7B583E]" htmlFor="contrib-note">
              Nota (opcional)
            </label>
            <input
              id="contrib-note"
              type="text"
              maxLength={200}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ej. Ahorro de la quincena"
              className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3.5 py-2 text-sm"
            />
          </div>

          <div className="modal-footer-sticky flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="doodle-pill-btn bg-[#FFFDF7] px-4 py-2 text-sm font-semibold cursor-pointer min-h-[40px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2 text-sm font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
            >
              {busy ? 'Guardando...' : 'Guardar aporte'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
