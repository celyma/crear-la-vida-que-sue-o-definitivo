import React, { useEffect, useMemo, useState } from 'react';
import { Eye, Pencil, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { formatDateShortEs, formatMoney, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  ILLUSTRATIONS,
  INCOME_CATEGORIES,
  type CurrencyCode,
  type Transaction,
  type TransactionType,
} from '../../types.ts';
import { ConfirmModal, EmptyStateCard, IllustrationImg } from '../DoodleChrome.tsx';

interface MovimientosSectionProps {
  transactions: Transaction[];
  busy: boolean;
  onOpenNew: (type: TransactionType) => void;
  onOpenEdit: (tx: Transaction) => void;
  onDelete: (id: string) => Promise<void>;
}

export function MovimientosSection({
  transactions,
  busy,
  onOpenNew,
  onOpenEdit,
  onDelete,
}: MovimientosSectionProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [currencyFilter, setCurrencyFilter] = useState<'ALL' | CurrencyCode>('ALL');
  const [dateFilter, setDateFilter] = useState<string>('');
  const [showMoreFilters, setShowMoreFilters] = useState(false);
  const [detailTx, setDetailTx] = useState<Transaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Transaction | null>(null);

  useEffect(() => {
    if (!detailTx) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setDetailTx(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [detailTx]);

  const allCategories = useMemo(() => {
    const set = new Set<string>([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES]);
    transactions.forEach((t) => set.add(t.category));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [transactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (categoryFilter !== 'ALL' && t.category !== categoryFilter) return false;
      if (currencyFilter !== 'ALL' && t.currency !== currencyFilter) return false;
      if (dateFilter && t.date !== dateFilter) return false;
      if (q) {
        const hay = `${t.description} ${t.category} ${t.notes}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, typeFilter, categoryFilter, currencyFilter, dateFilter, search]);

  const totalsByCurrency = useMemo(() => {
    const present = CURRENCIES.filter((c) => filtered.some((t) => t.currency === c.code));
    return present.map((c) => {
      const list = filtered.filter((t) => t.currency === c.code);
      const income = sumMoney(list.filter((t) => t.type === 'income').map((t) => t.amount));
      const expense = sumMoney(list.filter((t) => t.type === 'expense').map((t) => t.amount));
      return {
        currency: c.code,
        income,
        expense,
        net: roundMoney(income - expense),
      };
    });
  }, [filtered]);

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setCategoryFilter('ALL');
    setCurrencyFilter('ALL');
    setDateFilter('');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <IllustrationImg src={ILLUSTRATIONS.movimientos} alt="" className="w-16 h-16" />
          <div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#4A2E1B]">
              Movimientos
            </h1>
            <p className="text-xs sm:text-sm text-[#7B583E]">
              Ingresos y gastos separados por moneda original
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onOpenNew('income')}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3.5 py-1.5 flex items-center gap-2 text-sm font-display font-bold cursor-pointer"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-8 h-8" />
            <span>Agregar ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNew('expense')}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1.5 flex items-center gap-2 text-sm font-display font-bold cursor-pointer"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-8 h-8" />
            <span>Agregar gasto</span>
          </button>
        </div>
      </div>

      {/* Compact Native Search + Segmented Type Pills + Collapsible Filters */}
      <div className="doodle-card p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-[#7B583E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar movimientos..."
              aria-label="Buscar movimientos"
              className="w-full rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] pl-9 pr-3.5 py-1.5 text-sm text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
            />
          </div>

          <div className="flex items-center gap-1 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            {([
              { id: 'all', label: 'Todos' },
              { id: 'income', label: 'Ingresos' },
              { id: 'expense', label: 'Gastos' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-3 py-1 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
                  typeFilter === t.id
                    ? 'bg-[#FCE79C] border border-[#4A2E1B] text-[#4A2E1B]'
                    : 'text-[#7B583E] border border-transparent'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`doodle-pill-btn px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer ${
              showMoreFilters || categoryFilter !== 'ALL' || currencyFilter !== 'ALL' || dateFilter
                ? 'bg-[#FCE79C]'
                : 'bg-[#FFFDF7]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filtros</span>
          </button>
        </div>

        {showMoreFilters && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 border-t border-[#4A2E1B]/10">
            <select
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#4A2E1B]"
            >
              <option value="ALL">Todas las categorías</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por moneda"
              value={currencyFilter}
              onChange={(e) => setCurrencyFilter(e.target.value as 'ALL' | CurrencyCode)}
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs sm:text-sm font-semibold text-[#4A2E1B]"
            >
              <option value="ALL">Todas las monedas</option>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code}
                </option>
              ))}
            </select>

            <input
              type="date"
              aria-label="Filtrar por fecha"
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-3 py-1.5 text-xs font-numeric text-[#4A2E1B]"
            />
          </div>
        )}

        {(search ||
          typeFilter !== 'all' ||
          categoryFilter !== 'ALL' ||
          currencyFilter !== 'ALL' ||
          dateFilter) && (
          <div className="flex items-center justify-between text-xs text-[#7B583E]">
            <span>Mostrando {filtered.length} movimiento(s)</span>
            <button
              type="button"
              onClick={clearFilters}
              className="underline font-bold text-[#4A2E1B] cursor-pointer"
            >
              Limpiar filtros
            </button>
          </div>
        )}
      </div>

      {/* Per-Currency Totals Strip */}
      {totalsByCurrency.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {totalsByCurrency.map((row) => (
            <div key={row.currency} className="doodle-card py-2 px-3 flex items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-display font-bold text-sm text-[#4A2E1B]">{row.currency}</span>
                <span className="block font-numeric font-bold text-xs text-[#4A2E1B]">
                  {formatMoney(row.net, row.currency)}
                </span>
              </div>
              <div className="text-right font-numeric text-[11px] leading-tight">
                <span className="block font-bold text-[#3C6E29]">+{formatMoney(row.income, row.currency)}</span>
                <span className="block font-bold text-[#C5422D]">-{formatMoney(row.expense, row.currency)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* List */}
      {filtered.length === 0 ? (
        <EmptyStateCard
          title={
            transactions.length === 0
              ? 'Todavía no registraste movimientos'
              : 'No encontramos movimientos con esos filtros'
          }
          description={
            transactions.length === 0
              ? 'Comienza cargando un ingreso o un gasto. Tus totales y presupuestos se actualizarán al instante.'
              : 'Prueba cambiando la búsqueda, la categoría, la moneda o la fecha seleccionada.'
          }
          actionLabel={transactions.length === 0 ? 'Agregar gasto' : 'Limpiar filtros'}
          onAction={
            transactions.length === 0 ? () => onOpenNew('expense') : clearFilters
          }
          secondaryActionLabel={transactions.length === 0 ? 'Agregar ingreso' : undefined}
          onSecondaryAction={
            transactions.length === 0 ? () => onOpenNew('income') : undefined
          }
          illustration={ILLUSTRATIONS.estadoVacio}
        />
      ) : (
        <div className="doodle-card overflow-hidden">
          <div className="divide-y-2 divide-[#4A2E1B]/10 max-h-[54vh] overflow-y-auto">
            {filtered.map((tx) => (
              <div
                key={tx.id}
                className="py-2.5 px-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[#FBF5E6]/60 transition-colors"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-12 h-12 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 ${
                      tx.type === 'income' ? 'bg-[#E8F2DF]' : 'bg-[#FCE79C]'
                    }`}
                  >
                    <IllustrationImg
                      src={
                        tx.type === 'income'
                          ? ILLUSTRATIONS.agregarIngreso
                          : ILLUSTRATIONS.agregarGasto
                      }
                      alt={tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                      className="w-9 h-9"
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
                      {tx.description}
                    </p>
                    <p className="text-xs text-[#7B583E]">
                      {tx.category} · {tx.date} ({formatDateShortEs(tx.date)}) ·{' '}
                      {tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span
                    className={`font-numeric font-bold text-base ${
                      tx.type === 'income' ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatMoney(tx.amount, tx.currency)}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTx(tx)}
                      aria-label={`Ver detalles de ${tx.description}`}
                      className="w-9 h-9 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEdit(tx)}
                      aria-label={`Editar ${tx.description}`}
                      className="w-9 h-9 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tx)}
                      aria-label={`Eliminar ${tx.description}`}
                      className="w-9 h-9 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailTx && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/40 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTx(null);
          }}
        >
          <div className="doodle-card max-w-md w-full p-6 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <IllustrationImg
                  src={
                    detailTx.type === 'income'
                      ? ILLUSTRATIONS.agregarIngreso
                      : ILLUSTRATIONS.agregarGasto
                  }
                  alt=""
                  className="w-12 h-12"
                />
                <div>
                  <h3 className="font-display text-lg font-bold text-[#4A2E1B]">
                    Detalle del movimiento
                  </h3>
                  <p className="text-xs text-[#7B583E]">
                    {detailTx.type === 'income' ? 'Ingreso' : 'Gasto'} · {detailTx.currency}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-[#7B583E]">Descripción:</span>
                <span className="font-bold text-right">{detailTx.description}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7B583E]">Importe original:</span>
                <span className="font-numeric font-bold">
                  {formatMoney(detailTx.amount, detailTx.currency)}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7B583E]">Categoría:</span>
                <span className="font-semibold">{detailTx.category}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-[#7B583E]">Fecha:</span>
                <span className="font-numeric">{detailTx.date}</span>
              </div>
              {detailTx.notes && (
                <div className="pt-2 border-t border-[#4A2E1B]/15">
                  <span className="text-xs text-[#7B583E] block mb-0.5">Notas:</span>
                  <p className="text-sm text-[#4A2E1B]">{detailTx.notes}</p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Eliminar movimiento"
        message={
          deleteTarget
            ? `¿Seguro que deseas eliminar "${deleteTarget.description}" por ${formatMoney(
                deleteTarget.amount,
                deleteTarget.currency
              )}? Esta acción actualizará tus balances.`
            : ''
        }
        confirmLabel="Sí, eliminar"
        danger
        busy={busy}
        illustration={ILLUSTRATIONS.agregarGasto}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          void onDelete(id).then(() => setDeleteTarget(null));
        }}
      />
    </div>
  );
}
