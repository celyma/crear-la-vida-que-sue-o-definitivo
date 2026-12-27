import React, { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Pencil, Plus, Trash2, X } from 'lucide-react';
import { formatMoney, getMonthLabelEs, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  ILLUSTRATIONS,
  type Budget,
  type CurrencyCode,
  type Transaction,
} from '../../types.ts';
import {
  ConfirmModal,
  EmptyStateCard,
  IllustratedProgressBar,
  IllustrationImg,
} from '../DoodleChrome.tsx';

interface PresupuestoSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  budgets: Budget[];
  transactions: Transaction[];
  defaultCurrency: CurrencyCode;
  alertThresholdPct: number;
  busy: boolean;
  onCreateBudget: (payload: {
    name: string;
    scope: 'general' | 'category';
    category: string;
    limitAmount: number;
    currency: CurrencyCode;
    period: string;
  }) => Promise<void>;
  onUpdateBudget: (
    id: string,
    payload: {
      name: string;
      scope: 'general' | 'category';
      category: string;
      limitAmount: number;
      currency: CurrencyCode;
      period: string;
    }
  ) => Promise<void>;
  onDeleteBudget: (id: string) => Promise<void>;
}

function getBudgetPageSize(): number {
  if (typeof window === 'undefined') return 3;
  if (window.innerWidth < 768) return window.innerHeight < 760 ? 1 : 2;
  if (window.innerWidth < 1280) return window.innerHeight < 760 ? 2 : 4;
  return window.innerHeight < 760 ? 3 : 6;
}

export function PresupuestoSection({
  selectedPeriod,
  onChangePeriod,
  availablePeriods,
  budgets,
  transactions,
  defaultCurrency,
  alertThresholdPct,
  busy,
  onCreateBudget,
  onUpdateBudget,
  onDeleteBudget,
}: PresupuestoSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'general' | 'category'>('general');
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [limitStr, setLimitStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [period, setPeriod] = useState(selectedPeriod);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Budget | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(() => getBudgetPageSize());

  useEffect(() => {
    const onResize = () => setPageSize(getBudgetPageSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) setModalOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, busy]);

  const periodBudgets = useMemo(
    () => budgets.filter((b) => b.period === selectedPeriod),
    [budgets, selectedPeriod]
  );

  const periodExpenses = useMemo(
    () =>
      transactions.filter(
        (t) => t.type === 'expense' && t.date.startsWith(selectedPeriod)
      ),
    [transactions, selectedPeriod]
  );

  const enrichedBudgets = useMemo(() => {
    return periodBudgets.map((b) => {
      const matchingExpenses = periodExpenses.filter((t) => {
        if (t.currency !== b.currency) return false;
        if (b.scope === 'general') return true;
        return t.category === b.category;
      });
      const spent = sumMoney(matchingExpenses.map((t) => t.amount));
      const remaining = roundMoney(b.limitAmount - spent);
      const pct = b.limitAmount > 0 ? roundMoney((spent / b.limitAmount) * 100) : 0;
      const status: 'ok' | 'warn' | 'over' =
        pct >= 100 ? 'over' : pct >= alertThresholdPct ? 'warn' : 'ok';
      return {
        ...b,
        spent,
        remaining,
        pct,
        status,
      };
    });
  }, [periodBudgets, periodExpenses, alertThresholdPct]);

  const totalPages = Math.max(1, Math.ceil(enrichedBudgets.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedBudgets = useMemo(
    () => enrichedBudgets.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [enrichedBudgets, currentPage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [selectedPeriod, budgets.length]);

  const openCreate = () => {
    setEditing(null);
    setScope('general');
    setName('Presupuesto mensual');
    setCategory(EXPENSE_CATEGORIES[0]);
    setLimitStr('');
    setCurrency(defaultCurrency);
    setPeriod(selectedPeriod);
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (b: Budget) => {
    setEditing(b);
    setScope(b.scope);
    setName(b.name);
    setCategory(b.scope === 'category' ? b.category : EXPENSE_CATEGORIES[0]);
    setLimitStr(String(b.limitAmount));
    setCurrency(b.currency);
    setPeriod(b.period);
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const limitAmount = Number(limitStr.replace(',', '.'));
    if (!name.trim()) {
      setFormError('Escribe un nombre para el presupuesto.');
      return;
    }
    if (!Number.isFinite(limitAmount) || limitAmount <= 0) {
      setFormError('El importe límite debe ser mayor a cero.');
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(period)) {
      setFormError('Selecciona un período válido.');
      return;
    }
    const payload = {
      name: name.trim(),
      scope,
      category: scope === 'general' ? 'General' : category,
      limitAmount,
      currency,
      period,
    };
    try {
      if (editing) {
        await onUpdateBudget(editing.id, payload);
      } else {
        await onCreateBudget(payload);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar el presupuesto.');
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-y-auto overscroll-contain md:overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between md:justify-between gap-2">
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <IllustrationImg src={ILLUSTRATIONS.presupuesto} alt="" className="w-16 h-16 lg:w-20 lg:h-20" />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Presupuesto
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Controla tus límites de gasto por período y categoría en tiempo real
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between md:justify-end gap-1.5 sm:gap-2 w-full md:w-auto">
          <select
            aria-label="Período de presupuesto"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-2.5 sm:px-3 py-1 text-xs sm:text-sm font-display font-semibold cursor-pointer min-h-[38px]"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {getMonthLabelEs(p)}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={openCreate}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 sm:px-3.5 py-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <Plus className="w-4 h-4" />
            <span>Crear presupuesto</span>
          </button>
        </div>
      </div>

      {/* Budgets List */}
      {enrichedBudgets.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
          <EmptyStateCard
            title={`Sin presupuestos en ${getMonthLabelEs(selectedPeriod)}`}
            description="Define un presupuesto general o por categoría para saber cuánto llevas gastado y cuánto tienes disponible."
            actionLabel="Crear presupuesto"
            onAction={openCreate}
            illustration={ILLUSTRATIONS.presupuesto}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-[240px] md:min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 content-start flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
            {pagedBudgets.map((b) => (
              <article key={b.id} className="doodle-card p-2.5 min-[360px]:p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-1.5 min-[360px]:gap-2">
                  <div className="flex items-center gap-2 min-[360px]:gap-2.5 min-w-0">
                    <IllustrationImg
                      src={b.scope === 'general' ? ILLUSTRATIONS.estrella : ILLUSTRATIONS.presupuesto}
                      alt=""
                      className="w-16 h-16 sm:w-20 sm:h-20 shrink-0"
                    />
                    <div className="min-w-0">
                      <h2 className="font-display text-sm min-[360px]:text-base font-bold text-[#4A2E1B] truncate">
                        {b.name}
                      </h2>
                      <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] truncate">
                        {b.scope === 'general' ? 'General' : b.category} · {b.currency} ·{' '}
                        {getMonthLabelEs(b.period)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEdit(b)}
                      aria-label={`Editar ${b.name}`}
                      className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(b)}
                      aria-label={`Eliminar ${b.name}`}
                      className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-[11px] font-bold text-[#7B583E]">Consumo del período</span>
                    <span className="font-display font-bold text-base font-numeric text-[#4A2E1B]">
                      {Math.round(b.pct)}%
                    </span>
                  </div>
                  <IllustratedProgressBar
                    percent={b.pct}
                    variant={
                      b.status === 'over'
                        ? 'budget-over'
                        : b.status === 'warn'
                        ? 'budget-warn'
                        : 'budget-ok'
                    }
                    heightClass="h-5"
                  />
                </div>

                <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-1 min-[360px]:gap-1.5 text-left min-[360px]:text-center rounded-2xl border-2 border-[#4A2E1B]/15 bg-[#FBF5E6] p-2">
                  <div className="min-w-0 flex items-baseline justify-between gap-2 min-[360px]:block">
                    <p className="text-[10px] text-[#7B583E]">Límite</p>
                    <p className="font-numeric font-bold text-[11px] sm:text-xs text-[#4A2E1B] truncate">
                      {formatMoney(b.limitAmount, b.currency)}
                    </p>
                  </div>
                  <div className="min-w-0 flex items-baseline justify-between gap-2 min-[360px]:block">
                    <p className="text-[10px] text-[#7B583E]">Gastado</p>
                    <p className="font-numeric font-bold text-[11px] sm:text-xs text-[#C5422D] truncate">
                      {formatMoney(b.spent, b.currency)}
                    </p>
                  </div>
                  <div className="min-w-0 flex items-baseline justify-between gap-2 min-[360px]:block">
                    <p className="text-[10px] text-[#7B583E]">Disponible</p>
                    <p
                      className={`font-numeric font-bold text-[11px] sm:text-xs truncate ${
                        b.remaining >= 0 ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                      }`}
                    >
                      {formatMoney(b.remaining, b.currency)}
                    </p>
                  </div>
                </div>

                {b.status !== 'ok' && (
                  <div
                    role="status"
                    className={`rounded-2xl border-2 border-[#4A2E1B] px-3 py-1.5 flex items-center gap-2 text-[11px] font-bold ${
                      b.status === 'over' ? 'bg-[#FAD3CB]' : 'bg-[#FCE79C]'
                    }`}
                  >
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {b.status === 'over'
                        ? `Superado por ${formatMoney(Math.abs(b.remaining), b.currency)}`
                        : `Atención: alcanzaste el ${Math.round(b.pct)}%`}
                    </span>
                  </div>
                )}
              </article>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="shrink-0 flex items-center justify-center gap-3 pt-1">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <span className="text-xs font-numeric font-bold text-[#4A2E1B]">
                Página {currentPage} de {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModalOpen(false);
          }}
        >
          <div className="doodle-card modal-card-vv w-full sm:max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <IllustrationImg src={ILLUSTRATIONS.presupuesto} alt="" className="w-14 h-14" />
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#4A2E1B]">
                  {editing ? 'Editar presupuesto' : 'Nuevo presupuesto'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3">
              {formError && (
                <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3.5 py-2 text-sm font-semibold">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-2 gap-2 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
                <button
                  type="button"
                  onClick={() => {
                    setScope('general');
                    if (!editing) setName('Presupuesto general');
                  }}
                  className={`py-1.5 px-3 rounded-full text-sm font-display font-bold cursor-pointer ${
                    scope === 'general'
                      ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]'
                      : 'text-[#7B583E] border-2 border-transparent'
                  }`}
                >
                  General
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setScope('category');
                    if (!editing) setName(`Presupuesto ${category}`);
                  }}
                  className={`py-1.5 px-3 rounded-full text-sm font-display font-bold cursor-pointer ${
                    scope === 'category'
                      ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]'
                      : 'text-[#7B583E] border-2 border-transparent'
                  }`}
                >
                  Por categoría
                </button>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#7B583E]" htmlFor="bdg-name">
                  Nombre del presupuesto
                </label>
                <input
                  id="bdg-name"
                  type="text"
                  maxLength={80}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3.5 py-2 text-sm"
                />
              </div>

              {scope === 'category' && (
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="bdg-cat">
                    Categoría de gasto
                  </label>
                  <select
                    id="bdg-cat"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3.5 py-2 text-sm font-semibold"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="bdg-limit">
                    Importe límite
                  </label>
                  <input
                    id="bdg-limit"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={limitStr}
                    onChange={(e) => setLimitStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-sm font-numeric"
                  />
                </div>
                <div className="space-y-1">
                  <span className="block text-xs font-bold text-[#7B583E]">Moneda</span>
                  <div className="grid grid-cols-3 gap-1.5">
                    {CURRENCIES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setCurrency(c.code)}
                        className={`py-2 px-1 rounded-2xl border-2 font-display font-bold text-[11px] min-[360px]:text-xs transition-colors cursor-pointer ${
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
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="bdg-period">
                    Período (Mes)
                  </label>
                  <input
                    id="bdg-period"
                    type="month"
                    required
                    value={period}
                    onChange={(e) => setPeriod(e.target.value)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-sm font-numeric"
                  />
                </div>
              </div>

              <div className="modal-footer-sticky flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="doodle-pill-btn bg-[#FFFDF7] px-5 py-2 text-sm font-semibold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2 text-sm font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
                >
                  {busy ? 'Guardando...' : editing ? 'Guardar cambios' : 'Guardar presupuesto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Eliminar presupuesto"
        message={
          deleteTarget
            ? `¿Seguro que deseas eliminar "${deleteTarget.name}" (${getMonthLabelEs(
                deleteTarget.period
              )})?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        danger
        busy={busy}
        illustration={ILLUSTRATIONS.presupuesto}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          void onDeleteBudget(id).then(() => setDeleteTarget(null));
        }}
      />
    </div>
  );
}
