import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Pencil, Trash2, X } from 'lucide-react';
import { formatMoney, getMonthLabelEs, roundMoney, sumMoney } from '../../lib/currency.ts';
import {
  buildGoalDescription,
  CURRENCIES,
  GOAL_ILLUSTRATION_OPTIONS,
  ILLUSTRATIONS,
  parseGoalMeta,
  resolveGoalIllustrationKey,
  resolveGoalIllustrationSrc,
  type CurrencyCode,
  type Goal,
  type GoalContribution,
  type GoalIllustrationKey,
  type Transaction,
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
  selectedPeriod?: string;
  transactions?: Transaction[];
  goalContributions?: GoalContribution[];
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

const REAL_MERCADOPAGO_JARS: {
  name: string;
  savedAmount: number;
  currency: CurrencyCode;
  illustration: GoalIllustrationKey;
  description: string;
}[] = [
  {
    name: 'Vacaciones',
    savedAmount: 1082838.83,
    currency: 'ARS',
    illustration: 'vacaciones',
    description: 'Frasco Mercado Pago · Viajes y vacaciones',
  },
  {
    name: 'Jubilación MONOTRIBUTO',
    savedAmount: 779010.28,
    currency: 'ARS',
    illustration: 'jubilacion',
    description: 'Frasco Mercado Pago · Fondo jubilación y Monotributo',
  },
  {
    name: 'Findes',
    savedAmount: 757696.29,
    currency: 'ARS',
    illustration: 'autoregalo',
    description: 'Frasco Mercado Pago · Salidas y fines de semana',
  },
  {
    name: 'FERIADOS PILATES',
    savedAmount: 263328.62,
    currency: 'ARS',
    illustration: 'feriados',
    description: 'Frasco Mercado Pago · Respaldo para feriados de Pilates',
  },
  {
    name: 'Emprendimiento',
    savedAmount: 187291.53,
    currency: 'ARS',
    illustration: 'crear_meta',
    description: 'Frasco Mercado Pago · Webs, membresías y proyectos',
  },
  {
    name: 'Wifi',
    savedAmount: 121745.75,
    currency: 'ARS',
    illustration: 'metas',
    description: 'Frasco Mercado Pago · Reserva internet y servicios',
  },
  {
    name: 'Aguinaldo',
    savedAmount: 115160.75,
    currency: 'ARS',
    illustration: 'metas',
    description: 'Frasco Mercado Pago · Aguinaldo propio',
  },
  {
    name: 'Yoga/ gym',
    savedAmount: 108103.88,
    currency: 'ARS',
    illustration: 'gym',
    description: 'Frasco Mercado Pago · Bienestar, yoga y gimnasio',
  },
  {
    name: 'Emergencia',
    savedAmount: 65828.4,
    currency: 'ARS',
    illustration: 'metas',
    description: 'Frasco Mercado Pago · Fondo de emergencia',
  },
  {
    name: 'Ahorro',
    savedAmount: 0,
    currency: 'USD',
    illustration: 'metas',
    description: 'Frasco Mercado Pago · Ahorro en dólares',
  },
];

function getGoalsPageSize(): number {
  if (typeof window === 'undefined') return 6;
  if (window.innerWidth < 768) return window.innerHeight < 780 ? 1 : 2;
  if (window.innerWidth >= 1024) return window.innerHeight < 760 ? 3 : 6;
  return window.innerHeight < 760 ? 2 : 4;
}

export function MetasSection({
  goals,
  defaultCurrency,
  selectedPeriod,
  transactions = [],
  goalContributions = [],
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
  const [isMercadoPago, setIsMercadoPago] = useState(false);
  const [isFlexibleTarget, setIsFlexibleTarget] = useState(false);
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
  const [importingJars, setImportingJars] = useState(false);

  const missingRealMpJars = useMemo(() => {
    const existingNames = new Set(goals.map((g) => g.name.trim().toLowerCase()));
    return REAL_MERCADOPAGO_JARS.filter(
      (jar) => !existingNames.has(jar.name.trim().toLowerCase())
    );
  }, [goals]);

  const handleImportRealMpJars = async () => {
    if (importingJars || missingRealMpJars.length === 0) return;
    setImportingJars(true);
    setFormError(null);
    try {
      for (const jar of missingRealMpJars) {
        const baseFloor = jar.currency === 'ARS' ? 500000 : 1000;
        const targetAmount = roundMoney(Math.max(jar.savedAmount * 2, baseFloor));
        await onCreateGoal({
          name: jar.name,
          description: buildGoalDescription(jar.description, {
            isMercadoPago: true,
            isFlexibleTarget: true,
          }),
          targetAmount,
          savedAmount: roundMoney(jar.savedAmount),
          currency: jar.currency,
          targetDate: '',
          illustration: jar.illustration,
        });
      }
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'No se pudieron cargar los frascos de Mercado Pago.'
      );
    } finally {
      setImportingJars(false);
    }
  };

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

  // Compute monthly savings capacity and suggested split per goal
  const monthlyGuidanceByCurrency = useMemo(() => {
    const map: Record<
      string,
      { income: number; expense: number; savingsCapacity: number; availableToAllocate: number }
    > = {};
    if (!selectedPeriod) return map;

    const monthTxs = transactions.filter((t) => t.date.startsWith(selectedPeriod));
    const monthContribs = goalContributions.filter((c) => c.date.startsWith(selectedPeriod));
    const codes = new Set<CurrencyCode>([defaultCurrency]);
    monthTxs.forEach((t) => codes.add(t.currency));
    goals.forEach((g) => codes.add(g.currency));

    for (const code of codes) {
      const inc = sumMoney(
        monthTxs.filter((t) => t.currency === code && t.type === 'income').map((t) => t.amount)
      );
      const exp = sumMoney(
        monthTxs.filter((t) => t.currency === code && t.type === 'expense').map((t) => t.amount)
      );
      const savingsCapacity = Math.max(0, roundMoney(inc - exp));
      const contributed = sumMoney(
        monthContribs.filter((c) => c.currency === code).map((c) => c.amount)
      );
      map[code] = {
        income: inc,
        expense: exp,
        savingsCapacity,
        availableToAllocate: Math.max(0, roundMoney(savingsCapacity - contributed)),
      };
    }
    return map;
  }, [selectedPeriod, transactions, goalContributions, goals, defaultCurrency]);

  const suggestedByGoalId = useMemo(() => {
    const map: Record<string, number> = {};
    const activeGoals = goals.filter((g) => g.status !== 'completed');
    for (const [currency, info] of Object.entries(monthlyGuidanceByCurrency)) {
      const matching = activeGoals.filter((g) => g.currency === currency);
      if (matching.length === 0 || info.availableToAllocate <= 0) continue;
      const share = roundMoney(info.availableToAllocate / matching.length);
      for (const g of matching) {
        const meta = parseGoalMeta(g.description);
        if (meta.isFlexibleTarget) {
          map[g.id] = share;
        } else {
          const need = Math.max(0, roundMoney(g.targetAmount - g.savedAmount));
          map[g.id] = Math.min(need, share);
        }
      }
    }
    return map;
  }, [goals, monthlyGuidanceByCurrency]);

  const defaultCurrencyGuide = monthlyGuidanceByCurrency[defaultCurrency];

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
    isMercadoPago?: boolean;
    isFlexibleTarget?: boolean;
  }) => {
    setEditingGoal(null);
    setName(preset?.suggestedName || '');
    setDescription('');
    setTargetAmountStr('');
    setSavedAmountStr('0');
    setCurrency(defaultCurrency);
    setTargetDate('');
    setIllustration(preset?.illustration || 'crear_meta');
    setIsMercadoPago(Boolean(preset?.isMercadoPago));
    setIsFlexibleTarget(Boolean(preset?.isFlexibleTarget));
    setFormError(null);
    setGoalModalOpen(true);
  };

  const openEditModal = (goal: Goal) => {
    const meta = parseGoalMeta(goal.description);
    setEditingGoal(goal);
    setName(goal.name);
    setDescription(meta.cleanDescription);
    setTargetAmountStr(String(goal.targetAmount));
    setSavedAmountStr(String(goal.savedAmount));
    setCurrency(goal.currency);
    setTargetDate(goal.targetDate || '');
    setIllustration(resolveGoalIllustrationKey(goal));
    setIsMercadoPago(meta.isMercadoPago);
    setIsFlexibleTarget(meta.isFlexibleTarget);
    setFormError(null);
    setGoalModalOpen(true);
  };

  const handleGoalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const saved = Number((savedAmountStr || '0').replace(',', '.'));
    if (!name.trim()) {
      setFormError('Escribe un nombre para tu meta o frasquito.');
      return;
    }
    if (!Number.isFinite(saved) || saved < 0) {
      setFormError('El importe que tenés hasta hoy no puede ser negativo.');
      return;
    }

    let target = Number(targetAmountStr.replace(',', '.'));
    if (isFlexibleTarget && (!targetAmountStr.trim() || !Number.isFinite(target) || target <= 0)) {
      const baseRef = currency === 'ARS' ? 500000 : 1000;
      target = roundMoney(Math.max(saved > 0 ? saved * 2 : baseRef, baseRef));
    } else if (!Number.isFinite(target) || target <= 0) {
      setFormError('El importe objetivo debe ser mayor a cero.');
      return;
    }

    const payload = {
      name: name.trim(),
      description: buildGoalDescription(description, { isMercadoPago, isFlexibleTarget }),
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

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain md:overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-end md:justify-between gap-2">
        <div className="hidden md:flex items-center gap-2 min-w-0">
          <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-16 h-16 lg:w-20 lg:h-20" />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Sueños y metas
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Organiza tus objetivos de ahorro y celebra cada logro
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal()}
          className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 sm:px-3.5 py-1.5 flex items-center gap-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer whitespace-nowrap min-h-[38px]"
        >
          <IllustrationImg src={ILLUSTRATIONS.crearMeta} alt="" className="w-5 h-5 sm:w-6 sm:h-6" />
          <span>Crear meta</span>
        </button>
      </div>

      {/* Wrapped Quick Starters + Status Filter */}
      <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {missingRealMpJars.length > 0 && (
            <button
              type="button"
              disabled={busy || importingJars}
              onClick={() => void handleImportRealMpJars()}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 flex items-center gap-1.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer disabled:opacity-50"
            >
              <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
              <span className="whitespace-nowrap">
                {importingJars
                  ? 'Cargando...'
                  : `Cargar mis ${missingRealMpJars.length} frascos MP`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              openCreateModal({
                illustration: 'metas',
                suggestedName: 'Frasco Mercado Pago',
                isMercadoPago: true,
                isFlexibleTarget: true,
              })
            }
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 flex items-center gap-1.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
          >
            <IllustrationImg src={ILLUSTRATIONS.metas} alt="" className="w-4 h-4 sm:w-5 sm:h-5 shrink-0" />
            <span className="whitespace-nowrap">+ Frasco MP</span>
          </button>

          {GOAL_ILLUSTRATION_OPTIONS.filter((o) => o.key !== 'metas').map((opt) => (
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
                      : opt.key === 'gym'
                      ? 'Gym'
                      : opt.key === 'feriados'
                      ? 'Feriados'
                      : opt.key === 'autoregalo'
                      ? 'Autoregalo'
                      : opt.key === 'cumpleanos'
                      ? 'Cumpleaños'
                      : '',
                })
              }
              className="hidden sm:flex doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 items-center gap-1.5 text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer"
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

      {/* Monthly Capacity Guidance Strip */}
      {selectedPeriod && defaultCurrencyGuide && (
        <div className="shrink-0 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FCE79C]/45 px-2.5 min-[360px]:px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#4A2E1B] leading-snug">
          <span className="font-semibold">
            {defaultCurrencyGuide.availableToAllocate > 0
              ? `En ${getMonthLabelEs(selectedPeriod)} te quedan ${formatMoney(
                  defaultCurrencyGuide.availableToAllocate,
                  defaultCurrency
                )} libres para aportar a tus metas y frasquitos.`
              : `En ${getMonthLabelEs(selectedPeriod)} no quedó saldo libre extra (${defaultCurrency}) para aportar este mes.`}
          </span>
        </div>
      )}

      {/* Goals Grid (Paginated, zero scroll) */}
      {filteredGoals.length === 0 ? (
        <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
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
        <div className="flex-1 min-h-[240px] md:min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 content-start flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
            {pagedGoals.map((goal) => {
              const meta = parseGoalMeta(goal.description);
              const pct =
                goal.targetAmount > 0
                  ? Math.min(100, roundMoney((goal.savedAmount / goal.targetAmount) * 100))
                  : 0;
              const remaining = Math.max(0, roundMoney(goal.targetAmount - goal.savedAmount));
              const isCompleted = goal.status === 'completed';
              const suggestedThisMonth = suggestedByGoalId[goal.id] || 0;
              const currencyGuide = monthlyGuidanceByCurrency[goal.currency];

              return (
                <article key={goal.id} className="doodle-card p-2.5 min-[360px]:p-3.5 space-y-2 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-1.5 min-[360px]:gap-2">
                      <div className="flex items-center gap-2 min-[360px]:gap-2.5 min-w-0">
                        <IllustrationImg
                          src={isCompleted ? ILLUSTRATIONS.exito : resolveGoalIllustrationSrc(goal)}
                          alt={goal.name}
                          className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 min-w-0">
                            <h2 className="font-display text-sm min-[360px]:text-base font-bold text-[#4A2E1B] leading-snug break-words">
                              {goal.name}
                            </h2>
                            {meta.isMercadoPago && (
                              <span className="rounded-full border border-[#4A2E1B]/30 bg-[#E8F2DF] px-1.5 py-0 text-[9px] min-[360px]:text-[9.5px] font-bold text-[#3C6E29] shrink-0 whitespace-nowrap">
                                Mercado Pago
                              </span>
                            )}
                          </div>
                          <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] truncate">
                            {isCompleted
                              ? 'Meta cumplida'
                              : meta.isFlexibleTarget
                              ? 'Frasquito flexible'
                              : 'Meta activa'}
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
                            className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(goal)}
                            aria-label={`Eliminar ${goal.name}`}
                            className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(goal)}
                          aria-label={`Eliminar ${goal.name}`}
                          className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#4A2E1B]/40 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {meta.cleanDescription && (
                      <p className="text-xs text-[#7B583E] truncate">{meta.cleanDescription}</p>
                    )}

                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="font-numeric text-[#7B583E] truncate">
                          Tenés hoy:{' '}
                          <strong className="text-[#4A2E1B]">
                            {formatMoney(goal.savedAmount, goal.currency)}
                          </strong>
                        </span>
                        <span className="font-display font-bold font-numeric text-[#4A2E1B] shrink-0">
                          {meta.isFlexibleTarget ? 'Libre' : `${Math.round(pct)}%`}
                        </span>
                      </div>
                      <IllustratedProgressBar
                        percent={meta.isFlexibleTarget ? Math.max(18, pct) : pct}
                        variant="goal"
                        heightClass="h-4"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] font-numeric">
                        <span>
                          {meta.isFlexibleTarget
                            ? 'Ahorro libre · sin tope'
                            : isCompleted
                            ? 'Objetivo alcanzado'
                            : `Falta: ${formatMoney(remaining, goal.currency)}`}
                        </span>
                        {!isCompleted && currencyGuide && (
                          <span
                            className={`font-bold ${
                              suggestedThisMonth > 0 ? 'text-[#3C6E29]' : 'text-[#B85B14]'
                            }`}
                          >
                            {suggestedThisMonth > 0
                              ? `Podés poner: ~${formatMoney(suggestedThisMonth, goal.currency)}`
                              : 'Mes sin margen'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {!isCompleted ? (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-[#4A2E1B]/10">
                      <button
                        type="button"
                        onClick={() => setContribGoal(goal)}
                        className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 min-[360px]:px-3 py-1 flex items-center gap-1 min-[360px]:gap-1.5 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap"
                      >
                        <IllustrationImg src={ILLUSTRATIONS.agregarAhorro} alt="" className="w-5 h-5" />
                        <span>Registrar aporte</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setCompleteTarget(goal)}
                        className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 min-[360px]:px-3 py-1 flex items-center gap-1 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap"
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
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setGoalModalOpen(false);
          }}
        >
          <div className="doodle-card modal-card-vv w-full sm:max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <IllustrationImg src={ILLUSTRATIONS.crearMeta} alt="" className="w-14 h-14" />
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
                <div className="grid grid-cols-3 gap-1.5">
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
                      <IllustrationImg src={opt.src} alt={opt.label} className="w-14 h-14 sm:w-16 sm:h-16" />
                      <span className="text-[9.5px] min-[360px]:text-[11px] font-bold text-center leading-tight truncate max-w-full">
                        {opt.label}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-name">
                  Nombre de la meta o frasquito
                </label>
                <input
                  id="goal-name"
                  type="text"
                  maxLength={100}
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Frasco Mercado Pago, Viajar o Mudarme sola"
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <label className="flex items-center gap-2 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 text-xs font-semibold text-[#4A2E1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isMercadoPago}
                    onChange={(e) => setIsMercadoPago(e.target.checked)}
                    className="w-4 h-4 accent-[#4A2E1B]"
                  />
                  <span>Es un frasquito de Mercado Pago</span>
                </label>

                <label className="flex items-center gap-2 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 text-xs font-semibold text-[#4A2E1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFlexibleTarget}
                    onChange={(e) => setIsFlexibleTarget(e.target.checked)}
                    className="w-4 h-4 accent-[#4A2E1B]"
                  />
                  <span>Ahorro libre (sin tope fijo)</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-saved">
                    ¿Cuánto tenés hasta hoy?
                  </label>
                  <input
                    id="goal-saved"
                    type="number"
                    step="0.01"
                    min="0"
                    value={savedAmountStr}
                    onChange={(e) => setSavedAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric font-bold"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold text-[#7B583E]" htmlFor="goal-target">
                    {isFlexibleTarget ? 'Meta de referencia (opc.)' : 'Objetivo'}
                  </label>
                  <input
                    id="goal-target"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required={!isFlexibleTarget}
                    value={targetAmountStr}
                    onChange={(e) => setTargetAmountStr(e.target.value)}
                    placeholder={isFlexibleTarget ? 'Opcional' : '0.00'}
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

              <div className="modal-footer-sticky flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setGoalModalOpen(false)}
                  className="doodle-pill-btn bg-[#FFFDF7] px-5 py-2 text-sm font-semibold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2 text-sm font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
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
