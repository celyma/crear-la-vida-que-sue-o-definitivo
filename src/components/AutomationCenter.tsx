import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Globe,
  MessageCircle,
  PauseCircle,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Sparkles,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  AUTOMATION_QUICK_TEMPLATES,
  getStreamLabel,
  type AutomationOverview,
  type EvaluatedAutomationRule,
} from '../lib/automationEngine.ts';
import { formatMoney, roundMoney } from '../lib/currency.ts';
import type { AutomationRuleInput } from '../lib/firestoreService.ts';
import {
  AUTOMATION_STREAM_OPTIONS,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  type AutomationRule,
  type AutomationRuleKind,
  type AutomationStreamType,
  type CurrencyCode,
  type Goal,
  type ServicePlanRate,
} from '../types.ts';
import { SlimProgressBar } from './DoodleChrome.tsx';

interface AutomationCenterProps {
  overview: AutomationOverview;
  rules: AutomationRule[];
  goals: Goal[];
  defaultCurrency: CurrencyCode;
  busy: boolean;
  compactHeader?: boolean;
  onCreateRule: (input: AutomationRuleInput) => Promise<void>;
  onUpdateRule: (id: string, input: AutomationRuleInput) => Promise<void>;
  onToggleRule: (rule: AutomationRule) => Promise<void>;
  onDeleteRule: (id: string) => Promise<void>;
  onExecuteRule: (rule: AutomationRule, overrideAmount?: number) => Promise<void>;
  onRunPendingRules: () => Promise<void>;
  onAskClara?: (presetQuestion: string) => void;
}

type StreamFilter = 'all' | AutomationStreamType;

const KIND_LABELS: Record<AutomationRuleKind, string> = {
  recurring_income: 'Ingreso recurrente',
  recurring_expense: 'Gasto fijo',
  auto_allocate: 'Ahorro automático a meta',
  web_tracker: 'Cierre variable de web',
};

const STREAM_DEFAULT_META: Record<
  AutomationStreamType,
  { kind: AutomationRuleKind; category: string; requiresInvoice: boolean; sitePlaceholder: string }
> = {
  finanzas_personales: {
    kind: 'recurring_expense',
    category: 'Otros gastos',
    requiresInvoice: false,
    sitePlaceholder: 'Ej: Hogar, Banco o Personal',
  },
  pilates_estudio: {
    kind: 'recurring_income',
    category: 'Profesora de Pilates',
    requiresInvoice: true,
    sitePlaceholder: 'Ej: Estudio Alma, Estudio Centro',
  },
  pilates_freelance_online: {
    kind: 'recurring_income',
    category: 'Profesora de Pilates',
    requiresInvoice: true,
    sitePlaceholder: 'Ej: Alumnas particulares online',
  },
  secretaria_async: {
    kind: 'recurring_income',
    category: 'Secretaria virtual',
    requiresInvoice: true,
    sitePlaceholder: 'Ej: Plan 10h — Clienta Sofía',
  },
  membresias_web: {
    kind: 'recurring_income',
    category: 'Membresías web',
    requiresInvoice: true,
    sitePlaceholder: 'Ej: clubpilates.com / miweb.com',
  },
  productos_digitales_web: {
    kind: 'web_tracker',
    category: 'Productos digitales',
    requiresInvoice: true,
    sitePlaceholder: 'Ej: tienda.miweb.com / Hotmart',
  },
};

export function AutomationCenter({
  overview,
  rules,
  goals,
  defaultCurrency,
  busy,
  compactHeader = false,
  onCreateRule,
  onUpdateRule,
  onToggleRule,
  onDeleteRule,
  onExecuteRule,
  onRunPendingRules,
  onAskClara,
}: AutomationCenterProps) {
  const [streamFilter, setStreamFilter] = useState<StreamFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingRuleId, setEditingRuleId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [variableCloseRule, setVariableCloseRule] = useState<AutomationRule | null>(null);
  const [variableCloseAmount, setVariableCloseAmount] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  // Form state
  const [name, setName] = useState('');
  const [streamType, setStreamType] = useState<AutomationStreamType>('membresias_web');
  const [platformOrClient, setPlatformOrClient] = useState('');
  const [kind, setKind] = useState<AutomationRuleKind>('recurring_income');
  const [category, setCategory] = useState('Membresías web');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [dueDay, setDueDay] = useState('10');
  const [allocateGoalId, setAllocateGoalId] = useState('');
  const [allocatePct, setAllocatePct] = useState('15');
  const [requiresInvoice, setRequiresInvoice] = useState(true);
  const [notes, setNotes] = useState('');

  const activeGoals = useMemo(() => goals.filter((g) => g.status !== 'completed'), [goals]);

  const evaluatedById = useMemo(() => {
    const map = new Map<string, EvaluatedAutomationRule>();
    overview.evaluatedRules.forEach((ev) => map.set(ev.rule.id, ev));
    return map;
  }, [overview.evaluatedRules]);

  const filteredRules = useMemo(() => {
    if (streamFilter === 'all') return rules;
    return rules.filter((r) => r.streamType === streamFilter);
  }, [rules, streamFilter]);

  const categoryChoices = useMemo(() => {
    if (kind === 'recurring_expense' || kind === 'auto_allocate') {
      return EXPENSE_CATEGORIES;
    }
    return INCOME_CATEGORIES;
  }, [kind]);

  const openFromDefaults = (defaults: AutomationRuleInput, editId: string | null = null) => {
    setFeedback(null);
    setEditingRuleId(editId);
    setName(defaults.name);
    setStreamType(defaults.streamType);
    setPlatformOrClient(defaults.platformOrClient);
    setKind(defaults.kind);
    setCategory(defaults.category);
    setAmount(defaults.amount > 0 ? String(defaults.amount) : '');
    setCurrency(defaults.currency);
    setDueDay(String(defaults.dueDay || 10));
    setAllocateGoalId(defaults.allocateGoalId || '');
    setAllocatePct(String(defaults.allocatePct ?? 0));
    setRequiresInvoice(defaults.requiresInvoice);
    setNotes(defaults.notes || '');
    setFormOpen(true);
  };

  const handleStreamChange = (nextStream: AutomationStreamType) => {
    setStreamType(nextStream);
    if (!editingRuleId) {
      const meta = STREAM_DEFAULT_META[nextStream];
      setKind(meta.kind);
      setCategory(meta.category);
      setRequiresInvoice(meta.requiresInvoice);
    }
  };

  const handleKindChange = (nextKind: AutomationRuleKind) => {
    setKind(nextKind);
    if (nextKind === 'recurring_expense' || nextKind === 'auto_allocate') {
      if (!EXPENSE_CATEGORIES.includes(category)) {
        setCategory('Otros gastos');
      }
      if (nextKind === 'auto_allocate') {
        setAllocatePct('100');
      }
      setRequiresInvoice(false);
    } else if (!INCOME_CATEGORIES.includes(category)) {
      setCategory(STREAM_DEFAULT_META[streamType].category);
    }
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const parsedAmt = amount.trim() ? Number(amount.replace(',', '.')) : 0;
    if (!Number.isFinite(parsedAmt) || parsedAmt < 0) {
      setFeedback({ ok: false, msg: 'Ingresá un monto válido (0 para cierres variables).' });
      return;
    }
    const parsedDay = Math.min(31, Math.max(1, Math.round(Number(dueDay) || 1)));
    const parsedPct = Math.min(100, Math.max(0, Math.round(Number(allocatePct) || 0)));
    const selectedGoal = activeGoals.find((g) => g.id === allocateGoalId);

    const payload: AutomationRuleInput = {
      name: name.trim(),
      streamType,
      platformOrClient: platformOrClient.trim() || getStreamLabel(streamType),
      kind,
      category,
      amount: roundMoney(parsedAmt),
      currency,
      cadence: 'monthly',
      dueDay: parsedDay,
      allocateGoalId: selectedGoal ? selectedGoal.id : '',
      allocateGoalName: selectedGoal ? selectedGoal.name : '',
      allocatePct: selectedGoal ? parsedPct : 0,
      requiresInvoice,
      enabled: true,
      notes: notes.trim(),
    };

    try {
      if (editingRuleId) {
        await onUpdateRule(editingRuleId, payload);
        setFeedback({ ok: true, msg: `Regla "${payload.name}" actualizada.` });
      } else {
        await onCreateRule(payload);
        setFeedback({ ok: true, msg: `Regla "${payload.name}" lista para automatizar cada mes.` });
      }
      setFormOpen(false);
      setEditingRuleId(null);
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo guardar la automatización.',
      });
    }
  };

  const handleAutomateSecretariaPlan = async (plan: ServicePlanRate) => {
    setFeedback(null);
    try {
      await onCreateRule({
        name: `Plan ${plan.name}`,
        streamType: 'secretaria_async',
        platformOrClient: plan.name,
        kind: 'recurring_income',
        category: 'Secretaria virtual',
        amount: plan.amount,
        currency: plan.currency,
        cadence: 'monthly',
        dueDay: 5,
        allocateGoalId: activeGoals[0]?.id || '',
        allocateGoalName: activeGoals[0]?.name || '',
        allocatePct: activeGoals[0] ? 15 : 0,
        requiresInvoice: true,
        enabled: true,
        notes: plan.notes || `${plan.hoursPerMonth}h/mes asincrónico`,
      });
      setFeedback({
        ok: true,
        msg: `Plan "${plan.name}" conectado al centro de automatización.`,
      });
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo automatizar el plan.',
      });
    }
  };

  const handleConfirmVariableClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!variableCloseRule) return;
    const amt = Number(variableCloseAmount.replace(',', '.'));
    if (!Number.isFinite(amt) || amt <= 0) {
      setFeedback({ ok: false, msg: 'Ingresá el total vendido en el período.' });
      return;
    }
    try {
      await onExecuteRule(variableCloseRule, roundMoney(amt));
      setFeedback({
        ok: true,
        msg: `Cierre de "${variableCloseRule.platformOrClient}" (${formatMoney(
          amt,
          variableCloseRule.currency
        )}) registrado en Movimientos.`,
      });
      setVariableCloseRule(null);
      setVariableCloseAmount('');
    } catch (err) {
      setFeedback({
        ok: false,
        msg: err instanceof Error ? err.message : 'No se pudo registrar el cierre.',
      });
    }
  };

  const monotributoPct =
    overview.monotributoCatACapArs && overview.monotributoCatACapArs > 0
      ? Math.min(100, Math.round((overview.projectedAnnualArs / overview.monotributoCatACapArs) * 100))
      : null;

  return (
    <div className="space-y-3">
      {/* Header & 1-Tap Batch Execution */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {!compactHeader && (
          <div className="min-w-0">
            <h2 className="font-display text-sm sm:text-base font-bold text-[#4A2E1B] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#B85B14] shrink-0" />
              <span className="truncate">Automatizaciones de Clara</span>
            </h2>
            <p className="text-[11px] text-[#7B583E]">
              Finanzas personales, Pilates estudio/online, Secretaria asincrónica y cada web por separado.
            </p>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-1.5 ml-auto">
          {overview.pendingExecutableRules.length > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setFeedback(null);
                try {
                  await onRunPendingRules();
                  setFeedback({
                    ok: true,
                    msg: `Ejecutadas ${overview.pendingExecutableRules.length} automatizaciones de ${overview.currentPeriodLabel}.`,
                  });
                } catch (err) {
                  setFeedback({
                    ok: false,
                    msg: err instanceof Error ? err.message : 'Error al ejecutar pendientes.',
                  });
                }
              }}
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 min-h-[40px] whitespace-nowrap"
            >
              <Play className="w-3.5 h-3.5 text-[#3C6E29]" />
              <span>Ejecutar pendientes ({overview.pendingExecutableRules.length})</span>
            </button>
          )}

          {onAskClara && (
            <button
              type="button"
              onClick={() =>
                onAskClara(
                  'Revisá mis automatizaciones activas entre finanzas personales, Pilates estudio y online, Secretaria virtual, membresías y productos digitales de mis webs.'
                )
              }
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[40px] whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#B85B14]" />
              <span>Pedir consejo</span>
            </button>
          )}

          <button
            type="button"
            onClick={() =>
              openFromDefaults({
                name: '',
                streamType: streamFilter === 'all' ? 'membresias_web' : streamFilter,
                platformOrClient: '',
                kind:
                  streamFilter === 'all'
                    ? 'recurring_income'
                    : STREAM_DEFAULT_META[streamFilter].kind,
                category:
                  streamFilter === 'all'
                    ? 'Membresías web'
                    : STREAM_DEFAULT_META[streamFilter].category,
                amount: 0,
                currency: defaultCurrency,
                cadence: 'monthly',
                dueDay: 10,
                allocateGoalId: activeGoals[0]?.id || '',
                allocateGoalName: activeGoals[0]?.name || '',
                allocatePct: activeGoals[0] ? 15 : 0,
                requiresInvoice:
                  streamFilter === 'all'
                    ? true
                    : STREAM_DEFAULT_META[streamFilter].requiresInvoice,
                enabled: true,
                notes: '',
              })
            }
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1.5 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[40px] whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Nueva regla</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border-2 border-[#4A2E1B] px-3 py-2 text-xs font-bold ${
            feedback.ok ? 'bg-[#E8F2DF] text-[#3C6E29]' : 'bg-[#FAD3CB] text-[#4A2E1B]'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-2 min-w-0">
          <p className="text-[11px] font-semibold text-[#7B583E] truncate">Reglas activas</p>
          <p className="font-numeric font-bold text-base text-[#4A2E1B]">
            {overview.enabledCount}
            <span className="text-xs font-normal text-[#7B583E]">
              {' '}
              · {overview.appliedRules.length} aplicadas
            </span>
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#E8F2DF]/65 px-3 py-2 min-w-0">
          <p className="text-[11px] font-semibold text-[#7B583E] truncate">Ingreso automatizado</p>
          <p className="font-numeric font-bold text-sm sm:text-base text-[#3C6E29] truncate">
            {overview.projectedIncomeByCurrency.length > 0
              ? overview.projectedIncomeByCurrency
                  .map((i) => formatMoney(i.amount, i.currency))
                  .join(' · ')
              : formatMoney(0, defaultCurrency)}
          </p>
        </div>

        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFF3CF] px-3 py-2 min-w-0">
          <p className="text-[11px] font-semibold text-[#7B583E] truncate">Ahorro a frascos</p>
          <p className="font-numeric font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
            {overview.projectedGoalAllocations.length > 0
              ? overview.projectedGoalAllocations
                  .map((g) => `${formatMoney(g.amount, g.currency)} (${g.goalName})`)
                  .slice(0, 2)
                  .join(' · ')
              : 'Sin reparto aún'}
          </p>
        </div>

        <div
          className={`rounded-2xl border-2 px-3 py-2 min-w-0 space-y-1 ${
            overview.monotributoProjectionWarning
              ? 'border-[#B85B14] bg-[#FAD3CB]/60'
              : 'border-[#4A2E1B]/25 bg-[#FFFDF7]'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <p className="text-[11px] font-semibold text-[#7B583E] truncate">Proyección anual</p>
            {overview.monotributoProjectionWarning && (
              <AlertTriangle className="w-3.5 h-3.5 text-[#B85B14] shrink-0" />
            )}
          </div>
          <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
            {formatMoney(overview.projectedAnnualArs, 'ARS')}
          </p>
          {monotributoPct !== null && (
            <SlimProgressBar
              percent={monotributoPct}
              fillClass={overview.monotributoProjectionWarning ? 'bg-[#F58E3C]' : 'bg-[#A5C48D]'}
            />
          )}
        </div>
      </div>

      {/* Unlinked Secretaria Virtual Plans Auto-Discovery */}
      {overview.unlinkedSecretariaPlans.length > 0 && (
        <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FFF3CF] p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display font-bold text-xs text-[#4A2E1B]">
              Planes de Secretaria virtual detectados sin automatizar ({overview.unlinkedSecretariaPlans.length})
            </p>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {overview.unlinkedSecretariaPlans.map((plan) => (
              <button
                key={plan.id}
                type="button"
                disabled={busy}
                onClick={() => void handleAutomateSecretariaPlan(plan)}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#E8F2DF] px-2.5 py-1.5 text-[11px] font-display font-bold inline-flex items-center gap-1.5 cursor-pointer min-h-[36px]"
              >
                <Plus className="w-3 h-3 text-[#3C6E29]" />
                <span>
                  Automatizar {plan.name} ({formatMoney(plan.amount, plan.currency)})
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Variable Web Closer Drawer */}
      {variableCloseRule && (
        <form
          onSubmit={(e) => void handleConfirmVariableClose(e)}
          className="rounded-2xl border-2 border-[#4A2E1B] bg-[#E8F2DF]/85 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
              Cierre de {overview.currentPeriodLabel}: {variableCloseRule.platformOrClient}
            </p>
            <button
              type="button"
              onClick={() => {
                setVariableCloseRule(null);
                setVariableCloseAmount('');
              }}
              aria-label="Cerrar"
              className="w-7 h-7 rounded-full border border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="number"
              min="1"
              step="any"
              required
              value={variableCloseAmount}
              onChange={(e) => setVariableCloseAmount(e.target.value)}
              placeholder={`Total vendido en ${variableCloseRule.currency}`}
              aria-label="Total vendido en el período"
              className="flex-1 min-w-[160px] rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric font-bold"
            />
            <button
              type="submit"
              disabled={busy}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer min-h-[38px] whitespace-nowrap"
            >
              Guardar cierre {variableCloseRule.allocatePct > 0 ? `(+${variableCloseRule.allocatePct}% meta)` : ''}
            </button>
          </div>
        </form>
      )}

      {/* Create / Edit Rule Form */}
      {formOpen && (
        <form
          onSubmit={(e) => void handleSubmitForm(e)}
          className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FBF5E6] p-3 space-y-2.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display font-bold text-sm text-[#4A2E1B]">
              {editingRuleId ? 'Editar regla automática' : 'Nueva automatización mensual'}
            </h3>
            <button
              type="button"
              onClick={() => {
                setFormOpen(false);
                setEditingRuleId(null);
              }}
              aria-label="Cerrar formulario"
              className="w-7 h-7 rounded-full border border-[#4A2E1B] bg-[#FFFDF7] flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <label htmlFor="auto-stream" className="block text-[11px] font-bold text-[#7B583E]">
                Área / Pilar
              </label>
              <select
                id="auto-stream"
                value={streamType}
                onChange={(e) => handleStreamChange(e.target.value as AutomationStreamType)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-semibold"
              >
                {AUTOMATION_STREAM_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-0.5">
              <label htmlFor="auto-site" className="block text-[11px] font-bold text-[#7B583E]">
                Web, Estudio o Clienta (separá cada web propia)
              </label>
              <input
                id="auto-site"
                type="text"
                maxLength={80}
                required
                value={platformOrClient}
                onChange={(e) => setPlatformOrClient(e.target.value)}
                placeholder={STREAM_DEFAULT_META[streamType].sitePlaceholder}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div className="space-y-0.5">
              <label htmlFor="auto-name" className="block text-[11px] font-bold text-[#7B583E]">
                Nombre visible de la regla
              </label>
              <input
                id="auto-name"
                type="text"
                maxLength={90}
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Ej: Membresías Club Pilates · Web 1"
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs"
              />
            </div>

            <div className="space-y-0.5">
              <label htmlFor="auto-kind" className="block text-[11px] font-bold text-[#7B583E]">
                Tipo de automatización
              </label>
              <select
                id="auto-kind"
                value={kind}
                onChange={(e) => handleKindChange(e.target.value as AutomationRuleKind)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-semibold"
              >
                {(Object.keys(KIND_LABELS) as AutomationRuleKind[]).map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="space-y-0.5">
              <label htmlFor="auto-amount" className="block text-[11px] font-bold text-[#7B583E]">
                {kind === 'web_tracker' ? 'Estimado (0 = variable)' : 'Monto mensual'}
              </label>
              <input
                id="auto-amount"
                type="number"
                min={0}
                step="any"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="0"
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-numeric font-bold"
              />
            </div>

            <div className="space-y-0.5">
              <label htmlFor="auto-cur" className="block text-[11px] font-bold text-[#7B583E]">
                Moneda
              </label>
              <select
                id="auto-cur"
                value={currency}
                onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1.5 text-xs font-bold"
              >
                {CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-0.5">
              <label htmlFor="auto-day" className="block text-[11px] font-bold text-[#7B583E]">
                Día del mes (1-31)
              </label>
              <input
                id="auto-day"
                type="number"
                min={1}
                max={31}
                required
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-numeric"
              />
            </div>

            <div className="space-y-0.5">
              <label htmlFor="auto-cat" className="block text-[11px] font-bold text-[#7B583E]">
                Categoría
              </label>
              <select
                id="auto-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1.5 text-xs font-semibold"
              >
                {categoryChoices.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Automatic Goal Allocation */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end rounded-2xl border border-[#4A2E1B]/20 bg-[#FFFDF7] p-2.5">
            <div className="sm:col-span-7 space-y-0.5">
              <label htmlFor="auto-goal" className="block text-[11px] font-bold text-[#7B583E]">
                Separar automáticamente a meta / frasco
              </label>
              <select
                id="auto-goal"
                value={allocateGoalId}
                onChange={(e) => setAllocateGoalId(e.target.value)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">No separar a metas automáticamente</option>
                {activeGoals.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name} ({g.currency})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-5 space-y-0.5">
              <label htmlFor="auto-pct" className="block text-[11px] font-bold text-[#7B583E]">
                % a separar (0-100%)
              </label>
              <input
                id="auto-pct"
                type="number"
                min={0}
                max={100}
                disabled={!allocateGoalId}
                value={allocatePct}
                onChange={(e) => setAllocatePct(e.target.value)}
                className="w-full rounded-xl border-2 border-[#4A2E1B] bg-[#FBF5E6] px-2.5 py-1.5 text-xs font-numeric disabled:opacity-50"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#4A2E1B] cursor-pointer">
              <input
                type="checkbox"
                checked={requiresInvoice}
                onChange={(e) => setRequiresInvoice(e.target.checked)}
                className="w-4 h-4 accent-[#3C6E29]"
              />
              <span>Requiere emitir factura Monotributo al aplicarse</span>
            </label>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingRuleId(null);
                }}
                className="doodle-pill-btn bg-[#FFFDF7] px-3 py-1.5 text-xs font-display font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-1.5 text-xs font-display font-bold cursor-pointer disabled:opacity-50"
              >
                {editingRuleId ? 'Guardar cambios' : 'Crear automatización'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Quick Templates Bar when no form is open */}
      {!formOpen && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold text-[#7B583E]">
            Plantillas rápidas (podés agregar varias webs o estudios distintos):
          </p>
          <div className="flex gap-1.5 overflow-x-auto pb-1">
            {AUTOMATION_QUICK_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() =>
                  openFromDefaults({
                    ...tpl.defaults,
                    currency: defaultCurrency,
                    allocateGoalId: activeGoals[0]?.id || '',
                    allocateGoalName: activeGoals[0]?.name || '',
                  })
                }
                className="shrink-0 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C]/65 px-3 py-1.5 text-left cursor-pointer transition-colors"
              >
                <p className="font-display font-bold text-xs text-[#4A2E1B] whitespace-nowrap">
                  + {tpl.title}
                </p>
                <p className="text-[10px] text-[#7B583E] whitespace-nowrap">{tpl.subtitle}</p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filter Pills */}
      <div className="flex items-center gap-1 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => setStreamFilter('all')}
          className={`px-3 py-1 rounded-full border-2 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] ${
            streamFilter === 'all'
              ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
              : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
          }`}
        >
          Todas ({rules.length})
        </button>
        {AUTOMATION_STREAM_OPTIONS.map((opt) => {
          const count = rules.filter((r) => r.streamType === opt.id).length;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => setStreamFilter(opt.id)}
              className={`px-3 py-1 rounded-full border-2 text-[11px] font-display font-bold cursor-pointer whitespace-nowrap min-h-[34px] ${
                streamFilter === opt.id
                  ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                  : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
              }`}
            >
              {opt.shortLabel}
              {count > 0 ? ` (${count})` : ''}
            </button>
          );
        })}
      </div>

      {/* Rules List */}
      {filteredRules.length === 0 ? (
        <div className="rounded-2xl border-2 border-dashed border-[#4A2E1B]/25 bg-[#FBF5E6]/70 p-4 text-center space-y-1">
          <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B]">
            Sin reglas en esta categoría todavía
          </p>
          <p className="text-[11px] text-[#7B583E]">
            Tocá una plantilla arriba o decile a Clara por voz o chat qué web, estudio o gasto fijo querés automatizar.
          </p>
        </div>
      ) : (
        <ul className="space-y-2">
          {filteredRules.map((rule) => {
            const ev = evaluatedById.get(rule.id);
            const isApplied = Boolean(ev?.appliedThisMonth);
            const isDue = Boolean(ev?.isDueOrPast);
            const isVariable = rule.kind === 'web_tracker' || rule.amount === 0;
            const streamLabel = getStreamLabel(rule.streamType);

            return (
              <li
                key={rule.id}
                className={`rounded-2xl border-2 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                  !rule.enabled
                    ? 'border-[#4A2E1B]/15 bg-[#FFFDF7] opacity-65'
                    : isApplied
                    ? 'border-[#3C6E29]/45 bg-[#E8F2DF]/50'
                    : isDue
                    ? 'border-[#B85B14] bg-[#FFF3CF]'
                    : 'border-[#4A2E1B]/25 bg-[#FBF5E6]'
                }`}
              >
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      {rule.name}
                    </span>
                    <span className="rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] px-2 py-0.5 text-[10px] font-bold text-[#7B583E] inline-flex items-center gap-1 whitespace-nowrap">
                      <Globe className="w-2.5 h-2.5" />
                      <span>{rule.platformOrClient}</span>
                    </span>
                    {isApplied ? (
                      <span className="rounded-full border border-[#3C6E29]/40 bg-[#E8F2DF] px-2 py-0.5 text-[10px] font-bold text-[#3C6E29] inline-flex items-center gap-1 whitespace-nowrap">
                        <CheckCircle2 className="w-2.5 h-2.5" />
                        <span>Aplicada</span>
                      </span>
                    ) : isDue && rule.enabled ? (
                      <span className="rounded-full border border-[#B85B14]/50 bg-[#FAD3CB] px-2 py-0.5 text-[10px] font-bold text-[#4A2E1B] whitespace-nowrap">
                        En fecha (día {rule.dueDay})
                      </span>
                    ) : null}
                  </div>

                  <p className="text-[11px] text-[#7B583E] flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{streamLabel}</span>
                    <span>·</span>
                    <strong className="font-numeric text-[#4A2E1B]">
                      {rule.amount > 0
                        ? formatMoney(rule.amount, rule.currency)
                        : 'Cierre variable'}
                    </strong>
                    <span>· Día {rule.dueDay}</span>
                    {rule.allocateGoalName && rule.allocatePct > 0 && (
                      <span className="inline-flex items-center gap-1 text-[#3C6E29] font-semibold">
                        · <Wallet className="w-3 h-3" /> {rule.allocatePct}% a {rule.allocateGoalName}
                      </span>
                    )}
                    {rule.requiresInvoice && <span>· Chequea factura</span>}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {confirmDeleteId === rule.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          await onDeleteRule(rule.id);
                          setConfirmDeleteId(null);
                        }}
                        className="doodle-pill-btn bg-[#FAD3CB] px-2.5 py-1 text-[11px] font-bold cursor-pointer min-h-[34px]"
                      >
                        Confirmar borrar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="doodle-pill-btn bg-[#FFFDF7] px-2.5 py-1 text-[11px] font-bold cursor-pointer min-h-[34px]"
                      >
                        No
                      </button>
                    </>
                  ) : (
                    <>
                      {rule.enabled && !isApplied && (
                        isVariable ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setVariableCloseRule(rule);
                              setVariableCloseAmount(rule.amount > 0 ? String(rule.amount) : '');
                            }}
                            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[36px] whitespace-nowrap"
                          >
                            <PlayCircle className="w-3.5 h-3.5 text-[#3C6E29]" />
                            <span>Registrar cierre</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onExecuteRule(rule)}
                            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-1 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[36px] whitespace-nowrap"
                          >
                            <Play className="w-3 h-3 text-[#4A2E1B]" />
                            <span>Aplicar ahora</span>
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onToggleRule(rule)}
                        title={rule.enabled ? 'Pausar regla' : 'Activar regla'}
                        aria-label={rule.enabled ? `Pausar ${rule.name}` : `Activar ${rule.name}`}
                        className="w-9 h-9 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                      >
                        {rule.enabled ? (
                          <PauseCircle className="w-4 h-4 text-[#7B583E]" />
                        ) : (
                          <PlayCircle className="w-4 h-4 text-[#3C6E29]" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          openFromDefaults(
                            {
                              name: rule.name,
                              streamType: rule.streamType,
                              platformOrClient: rule.platformOrClient,
                              kind: rule.kind,
                              category: rule.category,
                              amount: rule.amount,
                              currency: rule.currency,
                              cadence: rule.cadence,
                              dueDay: rule.dueDay,
                              allocateGoalId: rule.allocateGoalId,
                              allocateGoalName: rule.allocateGoalName,
                              allocatePct: rule.allocatePct,
                              requiresInvoice: rule.requiresInvoice,
                              enabled: rule.enabled,
                              notes: rule.notes,
                            },
                            rule.id
                          )
                        }
                        aria-label={`Editar ${rule.name}`}
                        className="w-9 h-9 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5 text-[#4A2E1B]" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(rule.id)}
                        aria-label={`Eliminar ${rule.name}`}
                        className="w-9 h-9 rounded-full border border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5 text-[#B43C2E]" />
                      </button>
                    </>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {/* Separate Breakdown by Website, Studio & Mode */}
      {overview.webAndStudioBreakdown.length > 0 && (
        <div className="pt-2 border-t border-[#4A2E1B]/15 space-y-1.5">
          <p className="font-display font-bold text-xs text-[#4A2E1B]">
            Separado por cada web, estudio y modalidad ({overview.currentPeriodLabel})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {overview.webAndStudioBreakdown.map((item) => (
              <div
                key={`${item.streamType}-${item.platformOrClient}-${item.currency}`}
                className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FFFDF7] px-3 py-2 space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                    {item.platformOrClient}
                  </span>
                  <span className="text-[10px] font-bold text-[#7B583E] shrink-0">
                    {item.streamLabel}
                  </span>
                </div>
                <p className="text-[11px] font-numeric text-[#4A2E1B]">
                  Real:{' '}
                  <strong className="text-[#3C6E29]">
                    {formatMoney(item.actualThisMonth, item.currency)}
                  </strong>
                  {item.projectedMonthly > 0 && (
                    <span className="text-[#7B583E]">
                      {' '}
                      · Meta reg.: {formatMoney(item.projectedMonthly, item.currency)}
                    </span>
                  )}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

interface AutomationCenterModalProps extends AutomationCenterProps {
  open: boolean;
  onClose: () => void;
}

export function AutomationCenterModal({
  open,
  onClose,
  ...rest
}: AutomationCenterModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center md:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Centro de automatización de Clara"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="doodle-card w-full md:max-w-3xl max-h-[90dvh] rounded-b-none rounded-t-[26px] md:rounded-[26px] flex flex-col overflow-hidden pb-safe md:pb-0">
        <div className="md:hidden shrink-0 bg-[#FCE79C] pt-2 flex justify-center" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/25" />
        </div>
        <div className="shrink-0 bg-[#FCE79C] border-b-2 border-[#4A2E1B] px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles className="w-4 h-4 text-[#B85B14] shrink-0" />
            <h2 className="font-display font-bold text-sm sm:text-base text-[#4A2E1B] truncate">
              Centro de automatización · Clara
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar automatizaciones"
            className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4 text-[#4A2E1B]" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 sm:p-4 bg-[#FFFDF7]">
          <AutomationCenter {...rest} compactHeader />
        </div>
      </div>
    </div>
  );
}
