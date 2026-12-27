import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Eye, Pencil, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { formatDateShortEs, formatMoney, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  EXPENSE_CATEGORIES,
  getTransactionIconSrc,
  hasCustomTransactionIcon,
  ILLUSTRATIONS,
  INCOME_CATEGORIES,
  type CurrencyCode,
  type Transaction,
  type TransactionType,
} from '../../types.ts';
import { ConfirmModal, EmptyStateCard, IllustrationImg, PhotoIllustrationImg } from '../DoodleChrome.tsx';

interface MovimientosSectionProps {
  transactions: Transaction[];
  busy: boolean;
  onOpenNew: (type: TransactionType) => void;
  onOpenEdit: (tx: Transaction) => void;
  onDelete: (id: string) => Promise<void>;
}

function getMovementsPageSize(hasFilterPanel: boolean): number {
  if (typeof window === 'undefined') return 5;
  const h = window.innerHeight;
  const w = window.innerWidth;
  if (w < 640) {
    if (h < 740) return hasFilterPanel ? 2 : 3;
    return hasFilterPanel ? 3 : 4;
  }
  if (h < 760) return hasFilterPanel ? 4 : 5;
  return hasFilterPanel ? 5 : 6;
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
  const [page, setPage] = useState(1);
  const [viewportTick, setViewportTick] = useState(0);

  useEffect(() => {
    const onResize = () => setViewportTick((t) => t + 1);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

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

  const pageSize = useMemo(() => {
    void viewportTick;
    return getMovementsPageSize(showMoreFilters);
  }, [showMoreFilters, viewportTick]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedTransactions = useMemo(
    () => filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filtered, currentPage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [search, typeFilter, categoryFilter, currencyFilter, dateFilter]);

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
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-y-auto overscroll-contain md:overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-end md:justify-between gap-2">
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <IllustrationImg src={ILLUSTRATIONS.movimientos} alt="" className="w-16 h-16 lg:w-20 lg:h-20" />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Movimientos
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Ingresos y gastos separados por moneda original
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => onOpenNew('income')}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 min-[360px]:px-3 py-1.5 flex items-center gap-1 text-[11px] min-[360px]:text-xs sm:text-sm font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenNew('expense')}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 min-[360px]:px-3 py-1.5 flex items-center gap-1 text-[11px] min-[360px]:text-xs sm:text-sm font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5" />
            <span>+ Gasto</span>
          </button>
        </div>
      </div>

      {/* Compact Native Search + Segmented Type Pills + Collapsible Filters */}
      <div className="shrink-0 doodle-card p-2 min-[360px]:p-2.5 space-y-2">
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="relative flex-1 min-w-[120px] basis-full min-[420px]:basis-auto">
            <Search className="w-3.5 h-3.5 text-[#7B583E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar movimientos..."
              aria-label="Buscar movimientos"
              className="w-full rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] pl-8 pr-3 py-1 text-xs sm:text-sm text-[#4A2E1B] focus:outline-none focus:ring-2 focus:ring-[#F58E3C]"
            />
          </div>

          <div className="flex items-center gap-0.5 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6]">
            {([
              { id: 'all', label: 'Todos' },
              { id: 'income', label: 'Ingresos' },
              { id: 'expense', label: 'Gastos' },
            ] as const).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-2 min-[360px]:px-2.5 py-0.5 rounded-full text-[10.5px] min-[360px]:text-[11px] sm:text-xs font-display font-bold cursor-pointer transition-colors ${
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
            className={`doodle-pill-btn px-2 min-[360px]:px-2.5 py-1 text-[10.5px] min-[360px]:text-[11px] sm:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer ml-auto min-[420px]:ml-0 ${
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 pt-1 border-t border-[#4A2E1B]/10">
            <select
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-semibold text-[#4A2E1B]"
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
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-semibold text-[#4A2E1B]"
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
              className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1 text-xs font-numeric text-[#4A2E1B]"
            />
          </div>
        )}

        {(search ||
          typeFilter !== 'all' ||
          categoryFilter !== 'ALL' ||
          currencyFilter !== 'ALL' ||
          dateFilter) && (
          <div className="flex items-center justify-between text-[11px] text-[#7B583E]">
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
        <div className="shrink-0 grid grid-cols-1 min-[380px]:grid-cols-2 sm:grid-cols-3 gap-2">
          {totalsByCurrency.slice(0, 3).map((row) => (
            <div key={row.currency} className="doodle-card py-1.5 px-2.5 min-[360px]:px-3 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs">
              <div className="min-w-0">
                <span className="font-display font-bold text-xs text-[#4A2E1B]">{row.currency}</span>
                <span className="block font-numeric font-bold text-[11px] text-[#4A2E1B] truncate">
                  {formatMoney(row.net, row.currency)}
                </span>
              </div>
              <div className="text-right font-numeric text-[10px] leading-tight shrink-0 ml-auto">
                <span className="block font-bold text-[#3C6E29]">+{formatMoney(row.income, row.currency)}</span>
                <span className="block font-bold text-[#C5422D]">-{formatMoney(row.expense, row.currency)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Paginated List (Zero scroll) */}
      {filtered.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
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
        </div>
      ) : (
        <div className="flex-1 min-h-[240px] md:min-h-0 doodle-card flex flex-col justify-between overflow-hidden">
          <div className="divide-y-2 divide-[#4A2E1B]/10 flex-1 min-h-0 overflow-y-auto overscroll-contain">
            {pagedTransactions.map((tx) => (
              <div
                key={tx.id}
                className="py-2 px-2 min-[360px]:px-2.5 sm:px-3.5 flex flex-wrap min-[420px]:flex-nowrap items-center justify-between gap-x-2 gap-y-1.5 hover:bg-[#FBF5E6]/60 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  {hasCustomTransactionIcon(tx.type, tx.category) ? (
                    <PhotoIllustrationImg
                      src={getTransactionIconSrc(tx.type, tx.category)}
                      alt={`Ingreso ${tx.category}`}
                      framed
                      className="w-14 h-14 sm:w-16 sm:h-16"
                    />
                  ) : (
                    <div
                      className={`w-14 h-14 sm:w-16 sm:h-16 rounded-2xl border-2 border-[#4A2E1B] flex items-center justify-center shrink-0 p-0.5 ${
                        tx.type === 'income' ? 'bg-[#E8F2DF]' : 'bg-[#FCE79C]'
                      }`}
                    >
                      <IllustrationImg
                        src={getTransactionIconSrc(tx.type, tx.category)}
                        alt={tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                        className="w-11 h-11 sm:w-12 sm:h-12"
                      />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      {tx.description}
                    </p>
                    <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] truncate">
                      {tx.category} · {formatDateShortEs(tx.date)} ·{' '}
                      {tx.type === 'income' ? 'Ingreso' : 'Gasto'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 min-[360px]:gap-2 shrink-0 ml-auto">
                  <span
                    className={`font-numeric font-bold text-xs sm:text-sm ${
                      tx.type === 'income' ? 'text-[#3C6E29]' : 'text-[#C5422D]'
                    }`}
                  >
                    {tx.type === 'income' ? '+' : '-'}
                    {formatMoney(tx.amount, tx.currency)}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setDetailTx(tx)}
                      aria-label={`Ver detalles de ${tx.description}`}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenEdit(tx)}
                      aria-label={`Editar ${tx.description}`}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(tx)}
                      aria-label={`Eliminar ${tx.description}`}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <div className="shrink-0 px-3 py-1.5 border-t-2 border-[#4A2E1B]/10 bg-[#FBF5E6]/70 flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Anterior
              </button>
              <span className="text-[11px] font-numeric font-bold text-[#4A2E1B]">
                Página {currentPage} de {totalPages}
              </span>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                Siguiente
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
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
          <div className="doodle-card max-w-md w-full p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {hasCustomTransactionIcon(detailTx.type, detailTx.category) ? (
                  <PhotoIllustrationImg
                    src={getTransactionIconSrc(detailTx.type, detailTx.category)}
                    alt=""
                    framed
                    className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                  />
                ) : (
                  <IllustrationImg
                    src={getTransactionIconSrc(detailTx.type, detailTx.category)}
                    alt=""
                    className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                  />
                )}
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
            <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] p-3.5 space-y-2 text-sm">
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
