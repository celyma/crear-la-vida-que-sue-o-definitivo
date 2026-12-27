import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getTodayDateStr } from '../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_ICONS,
  getTransactionIconSrc,
  hasCustomTransactionIcon,
  ILLUSTRATIONS,
  INCOME_CATEGORIES,
  INCOME_CATEGORY_ICONS,
  type CurrencyCode,
  type Transaction,
  type TransactionType,
} from '../types.ts';
import { IllustrationImg, PhotoIllustrationImg } from './DoodleChrome.tsx';

export interface TransactionDraft {
  type?: TransactionType;
  description?: string;
  amount?: number;
  currency?: CurrencyCode;
  category?: string;
  date?: string;
  notes?: string;
}

interface TransactionModalProps {
  open: boolean;
  initialType: TransactionType;
  initialDraft?: TransactionDraft | null;
  defaultCurrency: CurrencyCode;
  editingTransaction: Transaction | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    type: TransactionType;
    description: string;
    amount: number;
    currency: CurrencyCode;
    category: string;
    date: string;
    notes: string;
  }) => Promise<void>;
}

const QUICK_EXPENSE_CATS = [
  'Papá',
  'Monotributo',
  'Wifi',
  'Supermercado',
  'Café y salidas',
  'Transporte',
  'Hogar y servicios',
];

const QUICK_INCOME_CATS = [
  'Profesora de Pilates',
  'Secretaria virtual',
  'Membresías web',
  'Productos digitales',
];

export function TransactionModal({
  open,
  initialType,
  initialDraft = null,
  defaultCurrency,
  editingTransaction,
  busy,
  onClose,
  onSubmit,
}: TransactionModalProps) {
  const [type, setType] = useState<TransactionType>(initialType);
  const [description, setDescription] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [category, setCategory] = useState(
    initialType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]
  );
  const [date, setDate] = useState(getTodayDateStr());
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (editingTransaction) {
      setType(editingTransaction.type);
      setDescription(editingTransaction.description);
      setAmountStr(String(editingTransaction.amount));
      setCurrency(editingTransaction.currency);
      setCategory(editingTransaction.category);
      setDate(editingTransaction.date);
      setNotes(editingTransaction.notes || '');
    } else if (initialDraft) {
      const resolvedType = initialDraft.type || initialType;
      const validCats = resolvedType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
      setType(resolvedType);
      setDescription(initialDraft.description || '');
      setAmountStr(
        initialDraft.amount && initialDraft.amount > 0 ? String(initialDraft.amount) : ''
      );
      setCurrency(initialDraft.currency || defaultCurrency);
      setCategory(
        initialDraft.category && validCats.includes(initialDraft.category)
          ? initialDraft.category
          : validCats[0]
      );
      setDate(initialDraft.date || getTodayDateStr());
      setNotes(initialDraft.notes || '');
    } else {
      setType(initialType);
      setDescription('');
      setAmountStr('');
      setCurrency(defaultCurrency);
      setCategory(initialType === 'income' ? INCOME_CATEGORIES[0] : EXPENSE_CATEGORIES[0]);
      setDate(getTodayDateStr());
      setNotes('');
    }
  }, [open, editingTransaction, initialDraft, initialType, defaultCurrency]);

  useEffect(() => {
    if (!open) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);

  if (!open) return null;

  const categories = type === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  const quickCats = type === 'income' ? QUICK_INCOME_CATS : QUICK_EXPENSE_CATS;

  const handleTypeChange = (nextType: TransactionType) => {
    setType(nextType);
    const nextCats = nextType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
    if (!nextCats.includes(category)) {
      setCategory(nextCats[0]);
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedAmount = Number(amountStr.replace(',', '.'));
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Ingresa un importe mayor a cero.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      setError('Selecciona una fecha válida.');
      return;
    }
    const resolvedDescription =
      description.trim() || category.trim() || (type === 'income' ? 'Ingreso' : 'Gasto');
    try {
      await onSubmit({
        type,
        description: resolvedDescription,
        amount: parsedAmount,
        currency,
        category,
        date,
        notes: notes.trim(),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el movimiento.');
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
      <div className="doodle-card modal-card-vv w-full sm:max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-3.5 sm:p-5 space-y-2 sm:space-y-3">
        <div className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/25 mx-auto -mt-0.5 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2 min-w-0">
            {hasCustomTransactionIcon(type, category) ? (
              <PhotoIllustrationImg
                src={getTransactionIconSrc(type, category)}
                alt=""
                framed
                className="w-14 h-14 sm:w-16 sm:h-16"
              />
            ) : (
              <IllustrationImg
                src={getTransactionIconSrc(type, category)}
                alt=""
                className="w-14 h-14 sm:w-16 sm:h-16"
              />
            )}
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-xl font-bold text-[#4A2E1B] truncate">
                {editingTransaction
                  ? 'Editar movimiento'
                  : type === 'income'
                  ? 'Agregar ingreso'
                  : 'Agregar gasto'}
              </h2>
              <p className="text-[10.5px] sm:text-[11px] text-[#7B583E] truncate">
                Se guarda en su moneda original ({currency})
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana"
            className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={(e) => void handleFormSubmit(e)} className="space-y-2 sm:space-y-2.5">
          <div className="grid grid-cols-2 gap-1.5 sm:gap-2 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            <button
              type="button"
              onClick={() => handleTypeChange('expense')}
              className={`py-1.5 sm:py-2 px-3 rounded-full text-xs sm:text-sm font-display font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                type === 'expense'
                  ? 'bg-[#F58E3C] text-white border-2 border-[#4A2E1B]'
                  : 'text-[#7B583E] border-2 border-transparent'
              }`}
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5 sm:w-6 sm:h-6" />
              Gasto
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('income')}
              className={`py-1.5 sm:py-2 px-3 rounded-full text-xs sm:text-sm font-display font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                type === 'income'
                  ? 'bg-[#A5C48D] text-[#4A2E1B] border-2 border-[#4A2E1B]'
                  : 'text-[#7B583E] border-2 border-transparent'
              }`}
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5 sm:w-6 sm:h-6" />
              Ingreso
            </button>
          </div>

          {error && (
            <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#4A2E1B]">
              {error}
            </div>
          )}

          <div className="space-y-0.5 sm:space-y-1">
            <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="tx-desc">
              ¿Qué fue? (Descripción opcional)
            </label>
            <input
              id="tx-desc"
              type="text"
              maxLength={120}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={`Opcional — si lo dejás vacío usa "${category}"`}
              className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 sm:py-2.5 text-xs sm:text-sm text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3">
            <div className="space-y-0.5 sm:space-y-1">
              <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="tx-amount">
                Importe
              </label>
              <input
                id="tx-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                required
                autoFocus
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value)}
                placeholder="0.00"
                className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 sm:py-2 text-base font-numeric font-bold text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
              />
            </div>

            <div className="space-y-0.5 sm:space-y-1">
              <span className="block text-[11px] sm:text-xs font-bold text-[#7B583E]">Moneda (1 toque)</span>
              <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Moneda">
                {CURRENCIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setCurrency(c.code)}
                    className={`py-1.5 sm:py-2 rounded-2xl border-2 font-display font-bold text-xs sm:text-sm transition-colors cursor-pointer ${
                      currency === c.code
                        ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                        : 'bg-[#FFFDF7] border-[#4A2E1B]/30 text-[#7B583E] hover:border-[#4A2E1B]'
                    }`}
                  >
                    {c.code}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-1">
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-2 sm:gap-3">
              <div className="space-y-0.5 sm:space-y-1">
                <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="tx-category">
                  Categoría
                </label>
                <select
                  id="tx-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-0.5 sm:space-y-1">
                <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="tx-date">
                  Fecha
                </label>
                <input
                  id="tx-date"
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 sm:px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm font-numeric text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
                />
              </div>
            </div>

            {/* 1-Tap Quick Categories */}
            <div className="flex flex-wrap gap-1 pt-0.5">
              {quickCats.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => setCategory(q)}
                  className={`px-2 py-0.5 sm:px-2.5 sm:py-1 rounded-full border text-[10.5px] sm:text-[11px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                    category === q
                      ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B] font-bold'
                      : 'bg-[#FBF5E6] border-[#4A2E1B]/25 text-[#7B583E] hover:border-[#4A2E1B]'
                  }`}
                >
                  {type === 'income' && INCOME_CATEGORY_ICONS[q] && (
                    <PhotoIllustrationImg
                      src={INCOME_CATEGORY_ICONS[q]}
                      alt=""
                      className="w-5 h-5"
                    />
                  )}
                  {type === 'expense' && EXPENSE_CATEGORY_ICONS[q] && (
                    <IllustrationImg
                      src={EXPENSE_CATEGORY_ICONS[q]}
                      alt=""
                      className="w-4 h-4 sm:w-5 sm:h-5"
                    />
                  )}
                  <span>{q}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-0.5 sm:space-y-1">
            <label className="block text-[11px] sm:text-xs font-bold text-[#7B583E]" htmlFor="tx-notes">
              Notas opcionales
            </label>
            <input
              id="tx-notes"
              type="text"
              maxLength={300}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Detalles adicionales (opcional)"
              className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 sm:py-2 text-xs sm:text-sm text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
            />
          </div>

          <div className="modal-footer-sticky flex items-center justify-end gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FBF5E6] px-4 sm:px-5 py-2 text-xs sm:text-sm font-semibold cursor-pointer min-h-[40px]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busy}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 sm:px-6 py-2 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
            >
              {busy ? 'Guardando...' : editingTransaction ? 'Guardar cambios' : 'Guardar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
