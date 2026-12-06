import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Pencil, Trash2, X } from 'lucide-react';
import { formatMoney, roundMoney } from '../../lib/currency.ts';
import {
  CURRENCIES,
  GOAL_ILLUSTRATION_OPTIONS,
  ILLUSTRATIONS,
  type CurrencyCode,
  type Goal,
  type GoalIllustrationKey,
} from '../../types.ts';
import { ContributeModal } from '../ContributeModal.tsx';
import {
  ConfirmModal,
  EmptyStateCard,
  IllustratedProgressBar,
  IllustrationImg,
} from '../DoodleChrome.tsx';

interface MetasSectionProps {
  goals: Goal[];
  defaultCurrency: CurrencyCode;
  busy: boolean;
  onCreateGoal: (payload: {
    name: string;
    description: string;
    targetAmount: number;
    savedAmount: number;
    currency: CurrencyCode;
    targetDate: string;
    illustration: GoalIllustrationKey;
  }) => Promise<void>;
  onUpdateGoal: (
    id: string,
    payload: {
      name: string;
      description: string;
      targetAmount: number;
      savedAmount: number;
      currency: CurrencyCode;
      targetDate: string;
      illustration: GoalIllustrationKey;
    }
  ) => Promise<void>;
  onDeleteGoal: (id: string) => Promise<void>;
  onContribute: (goal: Goal, amount: number, date: string, note: string) => Promise<boolean>;
  onCompleteGoal: (goal: Goal) => Promise<void>;
}

function getGoalsPageSize(): number {
  if (typeof window === 'undefined') return 4;
  if (window.innerWidth < 768) return window.innerHeight < 700 ? 1 : 2;
  return window.innerHeight < 760 ? 2 : 4;
}

export function MetasSection({
  goals,
  defaultCurrency,
  busy,
  onCreateGoal,
  onUpdateGoal,
  onDeleteGoal,
  onContribute,
  onCompleteGoal,
}: MetasSectionProps) {
  const [goalModalOpen, setGoalModalOpen] = useState(false);
  const [editingGoal, setEditingGoal] = useState<Goal | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [targetAmountStr, setTargetAmountStr] = useState('');
  const [savedAmountStr, setSavedAmountStr] = useState('0');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [targetDate, setTargetDate] = useState('');
  const [illustration, setIllustration] = useState<GoalIllustrationKey>('vacaciones');
  const [formError, setFormError] = useState<string | null>(null);

  // Filter, Pagination & Contribution modal state
  const [goalFilter, setGoalFilter] = useState<'all' | 'active' | 'completed'>('all');
  const [contribGoal, setContribGoal] = useState<Goal | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(() => getGoalsPageSize());

  // Confirmations & Success celebration
  const [deleteTarget, setDeleteTarget] = useState<Goal | null>(null);
  const [completeTarget, setCompleteTarget] = useState<Goal | null>(null);
  const [celebratingGoalName, setCelebratingGoalName] = useState<string | null>(null);

  useEffect(() => {
    const onResize = () => setPageSize(getGoalsPageSize());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!goalModalOpen && !celebratingGoalName) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        setGoalModalOpen(false);
        setCelebratingGoalName(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goalModalOpen, celebratingGoalName, busy]);

  const filteredGoals = useMemo(
    () => goals.filter((g) => (goalFilter === 'all' ? true : g.status === goalFilter)),
    [goals, goalFilter]
  );

  const totalPages = Math.max(1, Math.ceil(filteredGoals.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedGoals = useMemo(
    () => filteredGoals.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredGoals, currentPage, pageSize]
  );

  useEffect(() => {
    setPage(1);
  }, [goalFilter]);

  const openCreateModal = (preset?: {
    illustration: GoalIllustrationKey;
    suggestedName?: string;
  }) => {
    setEditingGoal(null);
    setName(preset?.suggestedName || '');
    setDescription('');
    setTargetAmountStr('');
    setSavedAmountStr('0');
    setCurrency(defaultCurrency);
    setTargetDate('');
    setIllustration(preset?.illustration || 'crear_meta');
    setFormError(null);
    setGoalModalOpen(true);
  };

  const openEditModal = (goal: Goal) => {
    setEditingGoal(goal);
    setName(goal.name);
    setDescription(goal.description || '');
    setTargetAmountStr(String(goal.targetAmount));
    setSavedAmountStr(String(goal.savedAmount));
    setCurrency(goal.currency);
    setTargetDate(goal.targetDate || '');
    setIllustration(goal.illustration);
    setFormError(null);
    setGoalModalOpen(true);
  };

  const handleGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const target = Number(targetAmountStr.replace(',', '.'));
    const saved = Number((savedAmountStr || '0').replace(',', '.'));
    if (!name.trim()) {
      setFormError('Escribe un nombre para tu meta.');
      return;
    }
    if (!Number.isFinite(target) || target <= 0) {
      setFormError('El importe objetivo debe ser mayor a cero.');
      return;
    }
    if (!Number.isFinite(saved) || saved < 0) {
      setFormError('El importe ahorrado no puede ser negativo.');
      return;
    }
    const payload = {
      name: name.trim(),
      description: description.trim(),
      targetAmount: target,
      savedAmount: saved,
      currency,
      targetDate,
      illustration,
    };
    try {
      if (editingGoal) {
        await onUpdateGoal(editingGoal.id, payload);
      } else {
        await onCreateGoal(payload);
      }
      setGoalModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la meta.');
    }
  };

  const getIllustrationSrc = (key: GoalIllustrationKey) =>
    GOAL_ILLUSTRATION_OPTIONS.find((o) => o.key === key)?.src || ILLUSTRATIONS.metas;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Header */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-11 h-11 sm:w-12 sm:h-12" />
          <div className="min-w-0">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#4A2E1B] truncate">
              Sueños y metas
            </h1>
            <p className="text-[11px] sm:text-xs text-[#7B583E] truncate">
              Organiza tus objetivos de ahorro y celebra cada logro
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer whitespace-nowrap"
        >
          <IllustrationImg src={ILLUSTRATIONS.crearMeta} alt="" className="w-6 h-6" />
          <span>Crear meta</span>
        </button>
      </div>

      {/* Wrapped Quick Starters (NO horizontal scroll) + Status Filter */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {GOAL_ILLUSTRATION_OPTIONS.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() =>
                openCreateModal({
                  illustration: opt.key,
                  suggestedName:
                    opt.key === 'vacaciones'
                      ? 'Vacaciones'
                      : opt.key === 'mudarme_sola'
                      ? 'Mudarme sola'
                      : opt.key === 'jubilacion'
                      ? 'Jubilación'
                      : opt.key === 'autoregalo'
                      ? 'Autoregalo'
                      : opt.key === 'cumpleanos'
                      ? 'Cumpleaños'
                      : '',
                })
              }
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 flex items-center gap-1.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
            >
              <IllustrationImg src={opt.src} alt="" className="w-5 h-5 shrink-0" />
              <span className="whitespace-nowrap">+ {opt.label}</span>
            </button>
          ))}
        </div>

        {goals.length > 0 && (
          <div className="flex items-center gap-0.5 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
            {([
              { id: 'all', label: 'Todas' },
              { id: 'active', label: 'Activas' },
              { id: 'completed', label: 'Cumplidas' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setGoalFilter(tab.id)}
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-display font-bold cursor-pointer transition-colors ${
                  goalFilter === tab.id
                    ? 'bg-[#FCE79C] border border-[#4A2E1B] text-[#4A2E1B]'
                    : 'text-[#7B583E] border border-transparent'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Goals Grid (Paginated, zero scroll) */}
      {filteredGoals.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden">
          <EmptyStateCard
            title={
              goals.length === 0
                ? 'Todavía no creaste metas de ahorro'
                : 'No hay metas en esta categoría'
            }
            description="Elige una de las categorías de arriba o pulsa Crear meta para empezar a ahorrar hacia la vida que sueñas."
            actionLabel="Crear primera meta"
            onAction={() => openCreateModal()}
            illustration={ILLUSTRATIONS.estadoVacio}
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 content-start overflow-hidden">
            {pagedGoals.map((goal) => {
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, roundMoney((goal.savedAmount / goal.targetAmount) * 100))
                  : 0;
              const remaining = Math.max(0, roundMoney(goal.targetAmount - goal.savedAmount));
              const isCompleted = goal.status === 'completed';

              return (
                <article key={goal.id} className="doodle-card p-3.5 space-y-2 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <IllustrationImg
                          src={isCompleted ? ILLUSTRATIONS.exito : getIllustrationSrc(goal.illustration)}
                          alt={goal.name}
                          className="w-12 h-12 shrink-0"
                        />
                        <div className="min-w-0">
                          <h2 className="font-display text-base font-bold text-[#4A2E1B] truncate">
                            {goal.name}
                          </h2>
                          <p className="text-[11px] text-[#7B583E] truncate">
                            {isCompleted ? 'Meta cumplida' : 'Meta activa'}
                            {goal.targetDate ? ` · ${goal.targetDate}` : ''}
                          </p>
                        </div>
                      </div>

                      {!isCompleted ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(goal)}
                            aria-label={`Editar ${goal.name}`}
                            className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(goal)}
                            aria-label={`Eliminar ${goal.name}`}
                            className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(goal)}
                          aria-label={`Eliminar ${goal.name}`}
                          className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {goal.description && (
                      <p className="text-xs text-[#7B583E] truncate">{goal.description}</p>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-numeric text-[#7B583E] truncate">
                          Ahorrado:{' '}
                          <strong className="text-[#4A2E1B]">
                            {formatMoney(goal.savedAmount, goal.currency)}
                          </strong>
                        </span>
                        <span className="font-display font-bold font-numeric text-[#4A2E1B] shrink-0">
                          {Math.round(pct)}%
                        </span>
                      </div>
                      <IllustratedProgressBar percent={pct} variant="goal" heightClass="h-5" />
                      <div className="flex items-center justify-between text-[11px] text-[#7B583E] font-numeric">
                        <span className="truncate">Objetivo: {formatMoney(goal.targetAmount, goal.currency)}</span>
                        <span className="truncate">
                          {isCompleted
                            ? 'Alcanzado'
                            : `Falta: ${formatMoney(remaining, goal.currency)}`}
                        </span>
                      </div>
                    </div>
                  </div>

                  {!isCompleted ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#4A2E1B]/10">
                      <button
                        type="button"
                        onClick={() => setContribGoal(goal)}
                        className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 flex items-center gap-1.5 text-[11px] font-display font-bold cursor-pointer"
                      >
                        <IllustrationImg src={ILLUSTRATIONS.agregarAhorro} alt="" className="w-5 h-5" />
                        <span>Registrar aporte</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompleteTarget(goal)}
                        className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 flex items-center gap-1 text-[11px] font-display font-bold cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#3C6E29]" />
                        <span>Marcar cumplida</span>
                      </button>
                    </div>
                  ) : (
                    <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF] px-3 py-1.5 flex items-center gap-2">
                      <IllustrationImg src={ILLUSTRATIONS.exito} alt="Éxito" className="w-8 h-8" />
                      <p className="text-[11px] font-display font-bold text-[#4A2E1B]">
                        ¡Meta cumplida! Guardada en tu historial.
                      </p>
                    </div>
                  )}
                </article>
              );
            })}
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

      {/* Create / Edit Goal Modal */}
      {goalModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setGoalModalOpen(false);
          }}
        >
          <div className="doodle-card w-full sm:max-w-lg max-h-[94dvh] overflow-y-auto rounded-b-none sm:rounded-[26px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <IllustrationImg src={ILLUSTRATIONS.crearMeta} alt="" className="w-10 h-10" />
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#4A2E1B]">
                  {editingGoal ? 'Editar meta' : 'Nueva meta de ahorro'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGoalModalOpen(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleGoalSubmit(e)} className="space-y-2.5">
              {formError && (
                <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3.5 py-1.5 text-xs sm:text-sm font-semibold">
                  {formError}
                </div>
              )}

              <div className="space-y-1">
                <span className="block text-xs font-bold text-[#7B583E]">Ilustración</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {GOAL_ILLUSTRATION_OPTIONS.map((opt) => (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => setIllustration(opt.key)}
                      className={`p-1.5 rounded-2xl border-2 flex flex-col items-center gap-0.5 cursor-pointer transition-colors ${
                        illustration === opt.key
                          ? 'bg-[#FCE79C] border-[#4A2E1B]'
                          : 'bg-[#FBF5E6] border-transparent hover:border-[#4A2E1B]/30'
                      }`}
                    >
                      <IllustrationImg src={opt.src} alt={opt.label} className="w-8 h-8" />
                      <span className="text-[10px] font-bold text-center leading-tight truncate max-w-full">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-name">
                  Nombre de la meta
                </label>
                <input
                  id="goal-name"
                  type="text"
                  maxLength={100}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Vacaciones en la playa"
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-target">
                    Objetivo
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={targetAmountStr}
                    onChange={(e) => setTargetAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-saved">
                    Ahorrado actual
                  </label>
                  <input
                    id="goal-saved"
                    type="number"
                    step="0.01"
                    min="0"
                    value={savedAmountStr}
                    onChange={(e) => setSavedAmountStr(e.target.value)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric"
                  />
                </div>
                <div className="space-y-1">
                  <span className="block text-xs font-bold text-[#7B583E]">Moneda</span>
                  <div className="grid grid-cols-3 gap-1">
                    {CURRENCIES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setCurrency(c.code)}
                        className={`py-1.5 rounded-2xl border-2 font-display font-bold text-xs transition-colors cursor-pointer ${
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-date">
                    Fecha objetivo (opcional)
                  </label>
                  <input
                    id="goal-date"
                    type="date"
                    value={targetDate}
                    onChange={(e) => setTargetDate(e.target.value)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric"
                  />
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-desc">
                    Descripción (opcional)
                  </label>
                  <input
                    id="goal-desc"
                    type="text"
                    maxLength={300}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="¿Por qué es importante?"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="doodle-pill-btn bg-[#FFFDF7] px-5 py-2 text-sm font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2 text-sm font-display font-bold cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Guardando...' : editingGoal ? 'Guardar cambios' : 'Crear meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Register Contribution Modal */}
      <ContributeModal
        goal={contribGoal}
        busy={busy}
        onClose={() => setContribGoal(null)}
        onSubmit={onContribute}
        onCelebration={(goalName) => setCelebratingGoalName(goalName)}
      />

      {/* Delete Goal Confirmation */}
      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="Eliminar meta"
        message={
          deleteTarget
            ? `¿Seguro que deseas eliminar la meta "${deleteTarget.name}"? Tu historial de aportes pasados se mantendrá intacto.`
            : ''
        }
        confirmLabel="Sí, eliminar"
        danger
        busy={busy}
        illustration={ILLUSTRATIONS.metas}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          void onDeleteGoal(id).then(() => setDeleteTarget(null));
        }}
      />

      {/* Complete Goal Confirmation */}
      <ConfirmModal
        open={Boolean(completeTarget)}
        title="Marcar meta como cumplida"
        message={
          completeTarget
            ? `¿Confirmas que completaste tu meta "${completeTarget.name}"? Quedará celebrada y archivada en tu historial de logros.`
            : ''
        }
        confirmLabel="¡Sí, meta cumplida!"
        busy={busy}
        illustration={ILLUSTRATIONS.exito}
        onCancel={() => setCompleteTarget(null)}
        onConfirm={() => {
          if (!completeTarget) return;
          const target = completeTarget;
          void onCompleteGoal(target).then(() => {
            setCompleteTarget(null);
            setCelebratingGoalName(target.name);
          });
        }}
      />

      {/* Success Celebration Modal with Original Exito Illustration */}
      {celebratingGoalName && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="doodle-card max-w-sm w-full p-6 text-center space-y-4">
            <IllustrationImg
              src={ILLUSTRATIONS.exito}
              alt="¡Meta cumplida!"
              className="w-24 h-24 mx-auto"
            />
            <h3 className="font-display text-2xl font-bold text-[#4A2E1B]">
              ¡Felicidades!
            </h3>
            <p className="text-sm text-[#7B583E]">
              Cumpliste tu meta <strong className="text-[#4A2E1B]">{celebratingGoalName}</strong>.
              Un paso más hacia la vida que sueñas.
            </p>
            <button
              type="button"
              onClick={() => setCelebratingGoalName(null)}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2 font-display font-bold text-sm cursor-pointer"
            >
              Seguir avanzando
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
