import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Loader2,
  MessageCircle,
  Mic,
  Plus,
  Send,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { useVoiceAssistant } from '../../hooks/useVoiceAssistant.ts';
import type { AutomationOverview } from '../../lib/automationEngine.ts';
import type { AssistantChatHistoryItem } from '../../lib/assistantSummary.ts';
import {
  formatMoney,
  getMonthLabelEs,
  getTodayDateStr,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import {
  buildGoalDescription,
  CURRENCIES,
  EXPENSE_CATEGORIES,
  GOAL_ILLUSTRATION_OPTIONS,
  ILLUSTRATIONS,
  resolveGoalIllustrationSrc,
  INCOME_CATEGORY_ICONS,
  parseGoalMeta,
  type ClaraActionCard,
  type CurrencyCode,
  type Goal,
  type GoalContribution,
  type GoalIllustrationKey,
  type SectionId,
  type Transaction,
  type TransactionType,
  type UserSettings,
} from '../../types.ts';
import { ClaraActionCardView } from '../ClaraActionCardView.tsx';
import { IllustratedProgressBar, IllustrationImg, PhotoIllustrationImg } from '../DoodleChrome.tsx';

interface AssistantRequestSummary {
  periodLabel: string;
  question?: string;
  history?: AssistantChatHistoryItem[];
  currencies: {
    currency: string;
    income: number;
    expense: number;
    balance: number;
    savingsPct: number;
    incomeByCategory: { category: string; amount: number }[];
    expenseByCategory: { category: string; amount: number }[];
  }[];
  goals: {
    name: string;
    currency: string;
    savedAmount: number;
    targetAmount: number;
    remaining: number;
    status: string;
    isMercadoPago?: boolean;
    isFlexibleTarget?: boolean;
  }[];
}

interface AsistenteSectionProps {
  selectedPeriod: string;
  onChangePeriod: (period: string) => void;
  availablePeriods: string[];
  transactions: Transaction[];
  goals: Goal[];
  goalContributions: GoalContribution[];
  automationOverview?: AutomationOverview;
  onOpenAutomations?: () => void;
  settings: UserSettings;
  busy: boolean;
  onCreateTransaction: (payload: {
    type: TransactionType;
    description: string;
    amount: number;
    currency: CurrencyCode;
    category: string;
    date: string;
    notes: string;
  }) => Promise<void>;
  onCreateGoal: (payload: {
    name: string;
    description: string;
    targetAmount: number;
    savedAmount: number;
    currency: CurrencyCode;
    targetDate: string;
    illustration: GoalIllustrationKey;
  }) => Promise<void>;
  onContributeGoal: (goal: Goal, amount: number, date: string, note: string) => Promise<boolean>;
  onCelebration: (goalName: string) => void;
  onAskAssistant: (
    summary: AssistantRequestSummary,
    meta?: { viaVoice?: boolean }
  ) => Promise<{
    reply: string;
    sources?: unknown[];
    appliedChanges?: string[];
    appliedCards?: ClaraActionCard[];
  }>;
  onEditAgendaItem?: (itemId: string) => void;
  onUndoActionCard?: (card: ClaraActionCard) => Promise<void>;
  isOnline: boolean;
  getAuthToken: () => Promise<string | null>;
  onNavigate: (section: SectionId) => void;
}

interface ChatBubble {
  id: number;
  sender: 'user' | 'assistant';
  text: string;
}

const INCOME_STREAMS: {
  category: string;
  shortLabel: string;
  placeholder: string;
  iconSrc: string;
  isCustomPhoto?: boolean;
}[] = [
  {
    category: 'Profesora de Pilates',
    shortLabel: 'Profe de Pilates',
    placeholder: 'Clases o abonos del mes',
    iconSrc: ILLUSTRATIONS.profePilates,
    isCustomPhoto: true,
  },
  {
    category: 'Secretaria virtual',
    shortLabel: 'Secretaria virtual',
    placeholder: 'Honorarios de asistencia',
    iconSrc: ILLUSTRATIONS.secretariaVirtual,
    isCustomPhoto: true,
  },
  {
    category: 'Membresías web',
    shortLabel: 'Membresías webs',
    placeholder: 'Suscripciones de mis webs',
    iconSrc: ILLUSTRATIONS.estrella,
  },
  {
    category: 'Productos digitales',
    shortLabel: 'Productos digitales',
    placeholder: 'Ventas pasivas / cursos',
    iconSrc: ILLUSTRATIONS.agregarIngreso,
  },
  {
    category: 'Otros ingresos',
    shortLabel: 'Otros ingresos',
    placeholder: 'Bonos, extras o ventas',
    iconSrc: ILLUSTRATIONS.agregarAhorro,
  },
];

const CORE_GOAL_TEMPLATES: {
  key: GoalIllustrationKey;
  name: string;
  description: string;
  defaultTargetArs: number;
  defaultTargetOther: number;
}[] = [
  {
    key: 'vacaciones',
    name: 'Viajar',
    description: 'Fondo para viajes y vacaciones soñadas',
    defaultTargetArs: 1500000,
    defaultTargetOther: 2000,
  },
  {
    key: 'jubilacion',
    name: 'Jubilarme',
    description: 'Ahorro a largo plazo para mi tranquilidad futura',
    defaultTargetArs: 10000000,
    defaultTargetOther: 25000,
  },
  {
    key: 'mudarme_sola',
    name: 'Mudarme sola',
    description: 'Depósito, mudanza y equipamiento de mi espacio',
    defaultTargetArs: 3000000,
    defaultTargetOther: 4000,
  },
];

const QUICK_EXPENSE_CHIPS = [
  'Papá',
  'Monotributo',
  'Wifi',
  'Hogar y servicios',
  'Supermercado',
  'Alimentación',
  'Transporte',
  'Salud y bienestar',
  'Otros gastos',
];

function renderBoldText(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-[#4A2E1B]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function getDefaultDateForPeriod(period: string): string {
  const today = getTodayDateStr();
  if (today.startsWith(period)) return today;
  return `${period}-28`;
}

function getPrevPeriod(period: string): string {
  const [yStr, mStr] = period.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m)) return period;
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, '0')}`;
}

function getGoalsPerPage(): number {
  if (typeof window === 'undefined') return 2;
  if (window.innerWidth < 768) return window.innerHeight < 780 ? 1 : 2;
  return window.innerHeight < 760 ? 2 : 3;
}

export function AsistenteSection({
  selectedPeriod,
  onChangePeriod,
  availablePeriods,
  transactions,
  goals,
  goalContributions,
  automationOverview,
  onOpenAutomations,
  settings,
  busy,
  onCreateTransaction,
  onCreateGoal,
  onContributeGoal,
  onCelebration,
  onAskAssistant,
  onEditAgendaItem,
  onUndoActionCard,
  isOnline,
  getAuthToken,
  onNavigate,
}: AsistenteSectionProps) {
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [visitedSteps, setVisitedSteps] = useState<number[]>([1]);
  const [recentMessages, setRecentMessages] = useState<ChatBubble[]>([]);
  const [focusedCurrency, setFocusedCurrency] = useState<CurrencyCode>(settings.defaultCurrency);

  // Step 1: Quick income loader
  const [selectedStream, setSelectedStream] = useState<string>(INCOME_STREAMS[0].category);
  const [incomeAmount, setIncomeAmount] = useState('');
  const [incomeCurrency, setIncomeCurrency] = useState<CurrencyCode>(settings.defaultCurrency);
  const [incomeNote, setIncomeNote] = useState('');

  // Step 2: Quick expense loader
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCurrency, setExpCurrency] = useState<CurrencyCode>(settings.defaultCurrency);
  const [expCat, setExpCat] = useState(EXPENSE_CATEGORIES[3]);

  // Step 3: Goals pagination, inline amounts, & inline occasional goal modal
  const [goalsPage, setGoalsPage] = useState(1);
  const [goalsPerPage, setGoalsPerPage] = useState<number>(() => getGoalsPerPage());
  const [contribDrafts, setContribDrafts] = useState<Record<string, string>>({});
  const [newGoalOpen, setNewGoalOpen] = useState(false);
  const [newGoalName, setNewGoalName] = useState('');
  const [newGoalTarget, setNewGoalTarget] = useState('');
  const [newGoalSaved, setNewGoalSaved] = useState('0');
  const [newGoalCurrency, setNewGoalCurrency] = useState<CurrencyCode>(settings.defaultCurrency);
  const [newGoalIllustration, setNewGoalIllustration] = useState<GoalIllustrationKey>('autoregalo');
  const [newGoalIsMP, setNewGoalIsMP] = useState(false);
  const [newGoalFlexible, setNewGoalFlexible] = useState(false);

  // Step 4: Conversational advisor (100% offline with local finances)
  const [aiQuestion, setAiQuestion] = useState('');
  const [aiReply, setAiReply] = useState<string | null>(null);
  const [copiedMsgKey, setCopiedMsgKey] = useState<string | null>(null);
  const [aiAppliedChanges, setAiAppliedChanges] = useState<string[]>([]);
  const [aiAppliedCards, setAiAppliedCards] = useState<ClaraActionCard[]>([]);
  const [aiHistory, setAiHistory] = useState<AssistantChatHistoryItem[]>([]);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const askAiRef = useRef<(presetOrEvent?: string | React.FormEvent, viaVoice?: boolean) => Promise<void>>(async () => {});

  const handleVoiceTranscript = useCallback((transcript: string) => {
    setStep(4);
    setVisitedSteps((prev) => (prev.includes(4) ? prev : [...prev, 4]));
    void askAiRef.current(transcript, true);
  }, []);

  const voice = useVoiceAssistant({
    isOnline,
    getAuthToken,
    onTranscriptReady: handleVoiceTranscript,
    onVoiceError: (err) => {
      if (err) {
        setStep(4);
        setVisitedSteps((prev) => (prev.includes(4) ? prev : [...prev, 4]));
      }
      setAiError(err);
    },
  });

  const pushChat = (sender: 'user' | 'assistant', text: string) => {
    const id = Date.now() + Math.random();
    setRecentMessages((prev) => [...prev.slice(-1), { id, sender, text }]);
    if (sender === 'assistant' && text.trim()) {
      voice.speakIfAutoEnabled(`asistente-recent-${id}`, text);
    }
  };

  const goToStep = (next: 1 | 2 | 3 | 4, userActionText?: string) => {
    if (userActionText) {
      pushChat('user', userActionText);
    }
    setStep(next);
    setVisitedSteps((prev) => (prev.includes(next) ? prev : [...prev, next]));
  };

  useEffect(() => {
    const onResize = () => setGoalsPerPage(getGoalsPerPage());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    setRecentMessages([]);
    setAiReply(null);
    setAiAppliedChanges([]);
    setAiAppliedCards([]);
    setAiHistory([]);
    setAiError(null);
  }, [selectedPeriod]);

  const isMonthEnd = useMemo(() => new Date().getDate() >= 25, []);

  const monthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(selectedPeriod)),
    [transactions, selectedPeriod]
  );

  const prevPeriod = useMemo(() => getPrevPeriod(selectedPeriod), [selectedPeriod]);
  const prevMonthTransactions = useMemo(
    () => transactions.filter((t) => t.date.startsWith(prevPeriod)),
    [transactions, prevPeriod]
  );

  const monthContributions = useMemo(
    () => goalContributions.filter((c) => c.date.startsWith(selectedPeriod)),
    [goalContributions, selectedPeriod]
  );

  const currencySummaries = useMemo(() => {
    const codes = new Set<CurrencyCode>([settings.defaultCurrency]);
    monthTransactions.forEach((t) => codes.add(t.currency));
    monthContributions.forEach((c) => codes.add(c.currency));
    goals.forEach((g) => codes.add(g.currency));

    return CURRENCIES.filter((c) => codes.has(c.code)).map((c) => {
      const txs = monthTransactions.filter((t) => t.currency === c.code);
      const income = sumMoney(txs.filter((t) => t.type === 'income').map((t) => t.amount));
      const expense = sumMoney(txs.filter((t) => t.type === 'expense').map((t) => t.amount));
      const balance = roundMoney(income - expense);
      const savingsCapacity = Math.max(0, balance);
      const contributedThisMonth = sumMoney(
        monthContributions.filter((ct) => ct.currency === c.code).map((ct) => ct.amount)
      );
      const availableToAllocate = Math.max(0, roundMoney(savingsCapacity - contributedThisMonth));
      const savingsPct = income > 0 ? Math.max(0, Math.round((savingsCapacity / income) * 100)) : 0;

      const incCatMap = new Map<string, number>();
      txs
        .filter((t) => t.type === 'income')
        .forEach((t) =>
          incCatMap.set(t.category, roundMoney((incCatMap.get(t.category) || 0) + t.amount))
        );

      const expCatMap = new Map<string, number>();
      txs
        .filter((t) => t.type === 'expense')
        .forEach((t) =>
          expCatMap.set(t.category, roundMoney((expCatMap.get(t.category) || 0) + t.amount))
        );

      const prevTxs = prevMonthTransactions.filter((t) => t.currency === c.code);
      const prevIncome = sumMoney(prevTxs.filter((t) => t.type === 'income').map((t) => t.amount));

      return {
        currency: c.code,
        income,
        expense,
        balance,
        savingsCapacity,
        contributedThisMonth,
        availableToAllocate,
        savingsPct,
        prevIncome,
        incomeByCategory: Array.from(incCatMap.entries())
          .map(([category, amount]) => ({ category, amount }))
          .sort((a, b) => b.amount - a.amount),
        expenseByCategory: Array.from(expCatMap.entries())
          .map(([category, amount]) => ({ category, amount }))
          .sort((a, b) => b.amount - a.amount),
      };
    });
  }, [monthTransactions, monthContributions, prevMonthTransactions, goals, settings.defaultCurrency]);

  const activeSummary =
    currencySummaries.find((s) => s.currency === focusedCurrency) ||
    currencySummaries.find((s) => s.currency === settings.defaultCurrency) ||
    currencySummaries[0];

  const streamTotals = useMemo(() => {
    return INCOME_STREAMS.map((stream) => {
      const matching = monthTransactions.filter(
        (t) =>
          t.type === 'income' &&
          (stream.category === 'Otros ingresos'
            ? !INCOME_STREAMS.slice(0, 4).some((s) => s.category === t.category)
            : t.category === stream.category)
      );
      const byCurrency = CURRENCIES.map((c) => ({
        currency: c.code,
        total: sumMoney(matching.filter((t) => t.currency === c.code).map((t) => t.amount)),
      })).filter((r) => r.total > 0);
      return { ...stream, byCurrency };
    });
  }, [monthTransactions]);

  const activeGoals = useMemo(() => goals.filter((g) => g.status !== 'completed'), [goals]);

  const missingCoreTemplates = useMemo(() => {
    return CORE_GOAL_TEMPLATES.filter(
      (tpl) =>
        !goals.some(
          (g) =>
            g.illustration === tpl.key ||
            g.name.trim().toLowerCase() === tpl.name.toLowerCase()
        )
    );
  }, [goals]);

  const suggestedByGoalId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const s of currencySummaries) {
      const matchingGoals = activeGoals.filter((g) => g.currency === s.currency);
      if (matchingGoals.length === 0 || s.availableToAllocate <= 0) continue;
      const evenShare = roundMoney(s.availableToAllocate / matchingGoals.length);
      for (const g of matchingGoals) {
        const meta = parseGoalMeta(g.description);
        if (meta.isFlexibleTarget) {
          map[g.id] = evenShare;
        } else {
          const remainingNeed = Math.max(0, roundMoney(g.targetAmount - g.savedAmount));
          map[g.id] = Math.min(remainingNeed, evenShare);
        }
      }
    }
    return map;
  }, [currencySummaries, activeGoals]);

  const totalGoalsPages = Math.max(1, Math.ceil(activeGoals.length / goalsPerPage));
  const currentGoalsPage = Math.min(goalsPage, totalGoalsPages);
  const pagedGoals = useMemo(
    () =>
      activeGoals.slice(
        (currentGoalsPage - 1) * goalsPerPage,
        currentGoalsPage * goalsPerPage
      ),
    [activeGoals, currentGoalsPage, goalsPerPage]
  );

  // Dynamic conversational prompt from the Assistant for each step
  const assistantPromptText = useMemo(() => {
    const periodName = getMonthLabelEs(selectedPeriod);
    if (!activeSummary) return `Ordenemos ${periodName} paso a paso.`;

    if (step === 1) {
      if (activeSummary.income > 0) {
        return `En ${periodName} ganaste +${formatMoney(
          activeSummary.income,
          activeSummary.currency
        )}. Tocá cualquiera de tus actividades para sumar más ingresos o seguí con tus egresos.`;
      }
      return isMonthEnd
        ? `¡Llegó fin de mes! Empecemos el cierre de ${periodName}: tocá abajo tus ingresos de Pilates, secretaria virtual, webs o productos digitales.`
        : `¡Hola! Vamos a ordenar ${periodName}. Tocá una de tus actividades abajo para cargar lo que ganaste.`;
    }

    if (step === 2) {
      if (activeSummary.expense > 0) {
        return `Tenés +${formatMoney(
          activeSummary.income,
          activeSummary.currency
        )} de ingresos y -${formatMoney(
          activeSummary.expense,
          activeSummary.currency
        )} de gastos. ¿Falta sumar algún egreso de ${periodName}?`;
      }
      return `¡Genial! Ahora carguemos tus gastos de ${periodName} para calcular exactamente cuánto te queda libre para ahorrar.`;
    }

    if (step === 3) {
      if (activeSummary.savingsCapacity > 0) {
        return `Según tus ingresos y gastos en ${activeSummary.currency}, podés ahorrar ${formatMoney(
          activeSummary.savingsCapacity,
          activeSummary.currency
        )} (${activeSummary.savingsPct}%). Te quedan ${formatMoney(
          activeSummary.availableToAllocate,
          activeSummary.currency
        )} para poner en tus metas y frasquitos:`;
      }
      return `En ${activeSummary.currency} tus gastos igualan o superan tus ingresos este mes. Mirá abajo cuánto tenés hoy en cada meta o frasquito.`;
    }

    // Step 4
    const totalRemainingInCurrency = sumMoney(
      activeGoals
        .filter(
          (g) => g.currency === activeSummary.currency && !parseGoalMeta(g.description).isFlexibleTarget
        )
        .map((g) => Math.max(0, roundMoney(g.targetAmount - g.savedAmount)))
    );
    return `Balance de ${periodName} (${activeSummary.currency}): ganaste +${formatMoney(
      activeSummary.income,
      activeSummary.currency
    )}, gastaste -${formatMoney(
      activeSummary.expense,
      activeSummary.currency
    )} y podés ahorrar ${formatMoney(
      activeSummary.savingsCapacity,
      activeSummary.currency
    )}.${
      totalRemainingInCurrency > 0
        ? ` Te faltan ${formatMoney(totalRemainingInCurrency, activeSummary.currency)} en tus metas con objetivo fijo.`
        : ''
    }`;
  }, [selectedPeriod, activeSummary, activeGoals, step, isMonthEnd]);

  const handleAddStreamIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(incomeAmount.replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      pushChat('assistant', 'Necesito un importe mayor a cero para guardarlo.');
      return;
    }
    const streamMeta = INCOME_STREAMS.find((s) => s.category === selectedStream);
    const desc =
      incomeNote.trim() ||
      `${streamMeta?.shortLabel || selectedStream} (${getMonthLabelEs(selectedPeriod)})`;
    try {
      await onCreateTransaction({
        type: 'income',
        description: desc,
        amount: parsed,
        currency: incomeCurrency,
        category: selectedStream,
        date: getDefaultDateForPeriod(selectedPeriod),
        notes: 'Cargado con Asistente mensual',
      });
      setFocusedCurrency(incomeCurrency);
      setIncomeAmount('');
      setIncomeNote('');
      pushChat('user', `+${formatMoney(parsed, incomeCurrency)} en ${selectedStream}`);
      pushChat('assistant', `¡Listo! Sumé ese ingreso en ${selectedStream}.`);
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude guardar el ingreso.');
    }
  };

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(expAmount.replace(',', '.'));
    if (!expDesc.trim()) {
      pushChat('assistant', 'Contame brevemente en qué fue el gasto para registrarlo.');
      return;
    }
    if (!Number.isFinite(parsed) || parsed <= 0) {
      pushChat('assistant', 'Necesito un importe mayor a cero para el gasto.');
      return;
    }
    try {
      await onCreateTransaction({
        type: 'expense',
        description: expDesc.trim(),
        amount: parsed,
        currency: expCurrency,
        category: expCat,
        date: getDefaultDateForPeriod(selectedPeriod),
        notes: 'Cargado con Asistente mensual',
      });
      setFocusedCurrency(expCurrency);
      pushChat('user', `-${formatMoney(parsed, expCurrency)} (${expDesc.trim()})`);
      pushChat('assistant', `Anotado en ${expCat}.`);
      setExpDesc('');
      setExpAmount('');
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude guardar el gasto.');
    }
  };

  const handleCreateTemplateGoal = async (tpl: (typeof CORE_GOAL_TEMPLATES)[number]) => {
    const cur = focusedCurrency;
    const targetAmount = cur === 'ARS' ? tpl.defaultTargetArs : tpl.defaultTargetOther;
    try {
      await onCreateGoal({
        name: tpl.name,
        description: tpl.description,
        targetAmount,
        savedAmount: 0,
        currency: cur,
        targetDate: '',
        illustration: tpl.key,
      });
      pushChat('user', `Crear meta "${tpl.name}"`);
      pushChat('assistant', `¡Creé tu meta "${tpl.name}"! Ya podés aportarle desde acá.`);
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude crear la meta.');
    }
  };

  const handleCreateOccasionalGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const savedAmt = Number((newGoalSaved || '0').replace(',', '.'));
    if (!newGoalName.trim()) {
      pushChat('assistant', 'Escribí un nombre para tu meta o frasquito.');
      return;
    }
    if (!Number.isFinite(savedAmt) || savedAmt < 0) {
      pushChat('assistant', 'El saldo inicial de hoy debe ser cero o mayor.');
      return;
    }

    const rawTarget = Number(newGoalTarget.replace(',', '.'));
    let target = rawTarget;
    if (newGoalFlexible && (!newGoalTarget.trim() || !Number.isFinite(rawTarget) || rawTarget <= 0)) {
      const baseFloor = newGoalCurrency === 'ARS' ? 100000 : 500;
      target = Math.max(baseFloor, savedAmt > 0 ? roundMoney(savedAmt * 2) : baseFloor);
    }

    if (!Number.isFinite(target) || target <= 0) {
      pushChat('assistant', 'Ingresá un monto objetivo o activá ahorro libre sin tope.');
      return;
    }

    try {
      await onCreateGoal({
        name: newGoalName.trim(),
        description: buildGoalDescription(
          newGoalIsMP
            ? 'Frasco de ahorro en Mercado Pago'
            : 'Meta ocasional agregada desde el asistente',
          { isMercadoPago: newGoalIsMP, isFlexibleTarget: newGoalFlexible }
        ),
        targetAmount: roundMoney(target),
        savedAmount: roundMoney(savedAmt),
        currency: newGoalCurrency,
        targetDate: '',
        illustration: newGoalIllustration,
      });
      setFocusedCurrency(newGoalCurrency);
      pushChat(
        'user',
        `${newGoalIsMP ? 'Nuevo frasquito' : 'Nueva meta'} "${newGoalName.trim()}"`
      );
      pushChat(
        'assistant',
        savedAmt > 0
          ? `¡Listo! Guardé "${newGoalName.trim()}" con ${formatMoney(savedAmt, newGoalCurrency)} acumulados hasta hoy.`
          : `¡"${newGoalName.trim()}" listo! Ya te digo cuánto podés poner este mes.`
      );
      setNewGoalName('');
      setNewGoalTarget('');
      setNewGoalSaved('0');
      setNewGoalIsMP(false);
      setNewGoalFlexible(false);
      setNewGoalOpen(false);
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude crear la meta.');
    }
  };

  const handleQuickContribute = async (goal: Goal) => {
    const raw = contribDrafts[goal.id] ?? String(suggestedByGoalId[goal.id] || '');
    const amount = Number(raw.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      pushChat('assistant', `Escribí cuánto querés aportar a "${goal.name}".`);
      return;
    }
    try {
      const completedNow = await onContributeGoal(
        goal,
        amount,
        getDefaultDateForPeriod(selectedPeriod),
        'Aporte desde Asistente mensual'
      );
      setContribDrafts((prev) => ({ ...prev, [goal.id]: '' }));
      pushChat('user', `Aportar ${formatMoney(amount, goal.currency)} a ${goal.name}`);
      if (completedNow) {
        onCelebration(goal.name);
        pushChat('assistant', `¡Cumpliste tu meta "${goal.name}"!`);
      } else {
        pushChat('assistant', `¡Genial! Apartaste ${formatMoney(amount, goal.currency)} para "${goal.name}".`);
      }
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude registrar el aporte.');
    }
  };

  const handleAutoDistributeSavings = async () => {
    if (!activeSummary || activeSummary.availableToAllocate <= 0) return;
    const targets = activeGoals.filter(
      (g) => g.currency === activeSummary.currency && (suggestedByGoalId[g.id] || 0) > 0
    );
    if (targets.length === 0) return;
    try {
      let count = 0;
      for (const g of targets) {
        const amt = suggestedByGoalId[g.id];
        if (amt > 0) {
          const completedNow = await onContributeGoal(
            g,
            amt,
            getDefaultDateForPeriod(selectedPeriod),
            'Reparto sugerido por Asistente mensual'
          );
          count += 1;
          if (completedNow) onCelebration(g.name);
        }
      }
      if (count > 0) {
        pushChat('user', `Repartir ahorro entre ${count} meta(s)`);
        pushChat('assistant', `¡Listo! Distribuí tu ahorro disponible entre tus metas en ${activeSummary.currency}.`);
      }
    } catch (err) {
      pushChat('assistant', err instanceof Error ? err.message : 'No pude repartir el ahorro.');
    }
  };

  const handleAskAI = async (presetOrEvent?: string | React.FormEvent, viaVoice = false) => {
    voice.primeAudioPlayback();
    let questionText = aiQuestion.trim();
    if (typeof presetOrEvent === 'string') {
      questionText = presetOrEvent;
    } else if (presetOrEvent) {
      presetOrEvent.preventDefault();
    }

    setAiLoading(true);
    setAiError(null);
    setAiAppliedChanges([]);
    setAiAppliedCards([]);
    if (questionText) {
      pushChat('user', questionText);
    }

    try {
      const result = await onAskAssistant(
        {
          periodLabel: getMonthLabelEs(selectedPeriod),
          question: questionText,
          history: aiHistory.slice(-16),
          currencies: currencySummaries.map((s) => ({
            currency: s.currency,
            income: s.income,
            expense: s.expense,
            balance: s.balance,
            savingsPct: s.savingsPct,
            incomeByCategory: s.incomeByCategory,
            expenseByCategory: s.expenseByCategory,
          })),
          goals: goals.map((g) => {
            const meta = parseGoalMeta(g.description);
            return {
              name: g.name,
              currency: g.currency,
              savedAmount: g.savedAmount,
              targetAmount: g.targetAmount,
              remaining: meta.isFlexibleTarget
                ? 0
                : Math.max(0, roundMoney(g.targetAmount - g.savedAmount)),
              status: g.status,
              isMercadoPago: meta.isMercadoPago,
              isFlexibleTarget: meta.isFlexibleTarget,
            };
          }),
        },
        { viaVoice }
      );
      setAiReply(result.reply);
      setAiAppliedChanges(result.appliedChanges || []);
      setAiAppliedCards(result.appliedCards || []);
      if (questionText) {
        const nextIdx = Math.min(aiHistory.length, 18) + 1;
        voice.speakIfAutoEnabled(`asistente-msg-${nextIdx}`, result.reply);
        setAiHistory((prev) => [
          ...prev.slice(-18),
          { sender: 'user', text: questionText },
          { sender: 'assistant', text: result.reply },
        ]);
      } else {
        voice.speakIfAutoEnabled('asistente-reply', result.reply);
      }
      if (typeof presetOrEvent !== 'string') {
        setAiQuestion('');
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'No pudimos consultar al asistente.');
    } finally {
      setAiLoading(false);
    }
  };
  askAiRef.current = handleAskAI;

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-hidden">
      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-between md:justify-between gap-2">
        <div className="hidden md:flex items-center gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.contadoraAvatar}
            alt="Clara"
            framed
            className="w-16 h-16 sm:w-20 sm:h-20"
          />
          <div className="min-w-0">
            <h1 className="font-display text-lg lg:text-xl font-bold text-[#4A2E1B] truncate flex items-center gap-1.5">
              <span>Clara · Asistente guía</span>
              <MessageCircle className="w-4 h-4 text-[#F58E3C] shrink-0" />
            </h1>
            <p className="text-[11px] text-[#7B583E] truncate">
              {isMonthEnd
                ? 'Cierre de fin de mes · Te guío paso a paso en tu economía'
                : 'Finanzas, webs, negocios online, automatizaciones y marcas personales'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between md:justify-end gap-1.5 w-full md:w-auto flex-wrap">
          <button
            type="button"
            disabled={aiLoading || voice.isTranscribing}
            onClick={() => {
              voice.primeAudioPlayback();
              if (voice.isRecording) {
                voice.stopAndSendRecording();
              } else {
                setStep(4);
                setVisitedSteps((prev) => (prev.includes(4) ? prev : [...prev, 4]));
                void voice.startRecording();
              }
            }}
            title={voice.isRecording ? 'Enviar audio a Clara' : 'Hablar con Clara por audio'}
            aria-label={voice.isRecording ? 'Enviar audio a Clara' : 'Hablar con Clara por audio'}
            className={`doodle-pill-btn px-2.5 py-1 font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
              voice.isRecording
                ? 'bg-[#FAD3CB] text-[#4A2E1B]'
                : 'bg-[#FCE79C] hover:bg-[#F6D55C] text-[#4A2E1B]'
            }`}
          >
            {voice.isRecording ? (
              <>
                <span className="w-2 h-2 rounded-full bg-[#C8432E] animate-pulse" />
                <span className="font-numeric">
                  {Math.floor(voice.recordingSeconds / 60)}:{String(voice.recordingSeconds % 60).padStart(2, '0')}
                </span>
              </>
            ) : (
              <>
                <Mic className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Audio</span>
              </>
            )}
          </button>

          {voice.speakingId || voice.loadingSpeechId ? (
            <button
              type="button"
              onClick={voice.stopSpeaking}
              title="Detener este audio (la próxima respuesta igual sale con audio)"
              aria-label="Detener audio actual"
              className="doodle-pill-btn px-2.5 py-1 font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer bg-[#FAD3CB] text-[#4A2E1B]"
            >
              <Square className="w-3 h-3 fill-current" />
              <span className="hidden sm:inline">Parar</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={voice.primeAudioPlayback}
              title="Clara siempre responde en texto y audio"
              aria-label="Audio de Clara siempre activo"
              className="doodle-pill-btn px-2.5 py-1 font-display font-bold text-xs inline-flex items-center gap-1 cursor-pointer bg-[#E8F2DF] text-[#3C6E29]"
            >
              <Volume2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Voz</span>
            </button>
          )}

          {onOpenAutomations && (() => {
            const pendingAuto =
              (automationOverview?.pendingExecutableRules.length || 0) +
              (automationOverview?.unlinkedSecretariaPlans.length || 0);
            return (
              <button
                type="button"
                onClick={onOpenAutomations}
                title="Abrir centro de automatización de finanzas y negocios"
                className="doodle-pill-btn bg-[#FFF3CF] hover:bg-[#FCE79C] px-2.5 py-1 font-display font-bold text-xs text-[#4A2E1B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#B85B14]" />
                <span>Automatizar</span>
                {pendingAuto > 0 && (
                  <span className="rounded-full bg-[#4A2E1B] text-[#FFFDF7] px-1.5 py-0 text-[10px] font-numeric">
                    {pendingAuto}
                  </span>
                )}
              </button>
            );
          })()}

          {currencySummaries.length > 1 && (
            <div className="flex items-center gap-0.5 p-0.5 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
              {currencySummaries.map((c) => (
                <button
                  key={c.currency}
                  type="button"
                  onClick={() => setFocusedCurrency(c.currency)}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-display font-bold cursor-pointer ${
                    activeSummary?.currency === c.currency
                      ? 'bg-[#FCE79C] text-[#4A2E1B]'
                      : 'text-[#7B583E]'
                  }`}
                >
                  {c.currency}
                </button>
              ))}
            </div>
          )}

          <select
            aria-label="Mes a revisar"
            value={selectedPeriod}
            onChange={(e) => onChangePeriod(e.target.value)}
            className="doodle-pill-btn bg-[#FFFDF7] px-3 py-1 font-display font-semibold text-xs text-[#4A2E1B] cursor-pointer"
          >
            {availablePeriods.map((p) => (
              <option key={p} value={p}>
                {getMonthLabelEs(p)}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4-Step Guided Progress Bar */}
      <div className="shrink-0 grid grid-cols-4 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        {([
          { id: 1, label: '1. Ingresos', shortLabel: '1. Ingr.' },
          { id: 2, label: '2. Egresos', shortLabel: '2. Egr.' },
          { id: 3, label: '3. Metas', shortLabel: '3. Metas' },
          { id: 4, label: '4. Balance', shortLabel: '4. Bal.' },
        ] as const).map((s) => {
          const active = step === s.id;
          const done = visitedSteps.includes(s.id) && !active;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => goToStep(s.id)}
              className={`py-1 px-0.5 min-[360px]:px-1 rounded-full text-[9px] min-[340px]:text-[9.5px] min-[380px]:text-[10.5px] sm:text-xs font-display font-bold cursor-pointer transition-colors whitespace-nowrap truncate inline-flex items-center justify-center gap-1 ${
                active
                  ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
                  : done
                  ? 'bg-[#E8F2DF]/70 text-[#3C6E29] border-2 border-transparent'
                  : 'text-[#7B583E] border-2 border-transparent hover:text-[#4A2E1B]'
              }`}
            >
              {done && <Check className="w-3 h-3 shrink-0 hidden sm:inline" />}
              <span className="hidden min-[380px]:inline">{s.label}</span>
              <span className="min-[380px]:hidden">{s.shortLabel}</span>
            </button>
          );
        })}
      </div>

      {/* Conversational Chat Workspace */}
      <div className="flex-1 min-h-0 doodle-card p-2.5 sm:p-3.5 flex flex-col justify-between gap-2 overflow-y-auto overscroll-contain lg:overflow-hidden">
        {/* Chat Thread Header (only for guided Steps 1-3; Step 4 chat stays blank until asked) */}
        {step < 4 && (
          <div className="shrink-0 space-y-1.5">
            <div className="flex items-start gap-2">
              <PhotoIllustrationImg
                src={ILLUSTRATIONS.contadoraAvatar}
                alt="Clara"
                framed
                className="w-16 h-16 sm:w-20 sm:h-20"
              />
              <div className="flex-1 min-w-0 rounded-2xl rounded-tl-sm border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-3 py-1.5 sm:py-2 flex items-start justify-between gap-2">
                <p className="text-[11.5px] sm:text-xs font-semibold text-[#4A2E1B] leading-snug line-clamp-2 sm:line-clamp-3">
                  {assistantPromptText}
                </p>
                <button
                  type="button"
                  onClick={() => void voice.toggleSpeakText(`step-prompt-${step}`, assistantPromptText)}
                  title={
                    voice.speakingId === `step-prompt-${step}`
                      ? 'Detener voz'
                      : 'Escuchar a Clara'
                  }
                  aria-label={
                    voice.speakingId === `step-prompt-${step}`
                      ? 'Detener voz'
                      : 'Escuchar a Clara'
                  }
                  className={`shrink-0 w-7 h-7 rounded-full border flex items-center justify-center cursor-pointer transition-colors ${
                    voice.speakingId === `step-prompt-${step}`
                      ? 'border-[#4A2E1B] bg-[#FAD3CB] text-[#4A2E1B]'
                      : 'border-[#4A2E1B]/25 bg-[#FFFDF7] hover:bg-[#FCE79C] text-[#7B583E]'
                  }`}
                >
                  {voice.loadingSpeechId === `step-prompt-${step}` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : voice.speakingId === `step-prompt-${step}` ? (
                    <Square className="w-2.5 h-2.5 fill-current" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>

            {recentMessages.length > 0 && (
              <div className="flex items-center justify-end gap-1.5">
                {recentMessages.slice(-1).map((msg) => (
                  <div
                    key={msg.id}
                    className={`max-w-[92%] rounded-full border px-3 py-0.5 text-[10.5px] sm:text-[11px] font-bold truncate ${
                      msg.sender === 'user'
                        ? 'bg-[#FCE79C] border-[#4A2E1B]/40 text-[#4A2E1B]'
                        : 'bg-[#E8F2DF] border-[#3C6E29]/40 text-[#3C6E29]'
                    }`}
                  >
                    {msg.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Interactive Reply Area */}
        <div className="flex-1 min-h-0 flex flex-col justify-start lg:justify-center gap-2 overflow-y-auto overscroll-contain">
          {/* STEP 1: INGRESOS */}
          {step === 1 && (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1 sm:gap-1.5 shrink-0">
                {streamTotals.map((st, idx) => {
                  const active = selectedStream === st.category;
                  const firstTotal = st.byCurrency[0];
                  return (
                    <button
                      key={st.category}
                      type="button"
                      onClick={() => setSelectedStream(st.category)}
                      className={`rounded-2xl border-2 px-2 py-1 sm:py-1.5 text-left transition-colors cursor-pointer flex items-center gap-1.5 sm:gap-2 ${
                        idx === streamTotals.length - 1 ? 'col-span-2 sm:col-span-1' : ''
                      } ${
                        active
                          ? 'bg-[#FCE79C] border-[#4A2E1B]'
                          : 'bg-[#FBF5E6] border-[#4A2E1B]/25 hover:border-[#4A2E1B]'
                      }`}
                    >
                      {st.isCustomPhoto ? (
                        <PhotoIllustrationImg
                          src={st.iconSrc}
                          alt=""
                          framed
                          className="w-14 h-14 sm:w-16 sm:h-16"
                        />
                      ) : (
                        <IllustrationImg src={st.iconSrc} alt="" className="w-14 h-14 sm:w-16 sm:h-16" />
                      )}
                      <div className="min-w-0">
                        <p className="font-display font-bold text-xs text-[#4A2E1B] truncate">
                          {st.shortLabel}
                        </p>
                        <p className="font-numeric text-[10.5px] sm:text-xs font-bold text-[#3C6E29] truncate">
                          {firstTotal ? formatMoney(firstTotal.total, firstTotal.currency) : 'Sin cargar'}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <form
                onSubmit={(e) => void handleAddStreamIncome(e)}
                className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6]/80 p-2.5 sm:p-3 space-y-1.5 my-auto"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate inline-flex items-center gap-2">
                    {INCOME_CATEGORY_ICONS[selectedStream] && (
                      <PhotoIllustrationImg
                        src={INCOME_CATEGORY_ICONS[selectedStream]}
                        alt=""
                        className="w-12 h-12"
                      />
                    )}
                    <span className="truncate">Sumar en: {selectedStream}</span>
                  </span>
                  <div className="flex gap-1 shrink-0">
                    {CURRENCIES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setIncomeCurrency(c.code)}
                        className={`px-2 py-0.5 rounded-full border text-[10px] sm:text-[11px] font-display font-bold cursor-pointer ${
                          incomeCurrency === c.code
                            ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                            : 'bg-[#FFFDF7] border-[#4A2E1B]/30 text-[#7B583E]'
                        }`}
                      >
                        {c.code}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-2 items-center">
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={incomeAmount}
                    onChange={(e) => setIncomeAmount(e.target.value)}
                    placeholder={`Importe (${incomeCurrency})`}
                    aria-label="Importe del ingreso"
                    className="sm:col-span-4 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1 sm:py-1.5 text-sm font-numeric font-bold"
                  />
                  <input
                    type="text"
                    maxLength={120}
                    value={incomeNote}
                    onChange={(e) => setIncomeNote(e.target.value)}
                    placeholder={
                      INCOME_STREAMS.find((s) => s.category === selectedStream)?.placeholder ||
                      'Detalle opcional'
                    }
                    aria-label="Detalle del ingreso"
                    className="sm:col-span-5 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1 sm:py-1.5 text-xs sm:text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="sm:col-span-3 doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 sm:py-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Guardando...' : '+ Guardar'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 2: EGRESOS */}
          {step === 2 && (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {activeSummary && activeSummary.expenseByCategory.length > 0 && (
                <div className="shrink-0 flex flex-wrap gap-1.5">
                  {activeSummary.expenseByCategory.slice(0, 4).map((item) => (
                    <span
                      key={item.category}
                      className="rounded-2xl border border-[#4A2E1B]/25 bg-[#FBF5E6] px-2.5 py-0.5 text-[11px] text-[#4A2E1B]"
                    >
                      {item.category}:{' '}
                      <strong className="font-numeric">
                        {formatMoney(item.amount, activeSummary.currency)}
                      </strong>
                    </span>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => void handleAddExpense(e)}
                className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6]/80 p-2.5 sm:p-3 space-y-2 my-auto"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex flex-wrap gap-1">
                    {QUICK_EXPENSE_CHIPS.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setExpCat(cat)}
                        className={`px-2 py-0.5 rounded-full border text-[10px] sm:text-[11px] font-semibold cursor-pointer ${
                          expCat === cat
                            ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B] font-bold'
                            : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <div className="flex gap-1 shrink-0">
                    {CURRENCIES.map((c) => (
                      <button
                        key={c.code}
                        type="button"
                        onClick={() => setExpCurrency(c.code)}
                        className={`px-2 py-0.5 rounded-full border text-[10px] sm:text-[11px] font-display font-bold cursor-pointer ${
                          expCurrency === c.code
                            ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                            : 'bg-[#FFFDF7] border-[#4A2E1B]/30 text-[#7B583E]'
                        }`}
                      >
                        {c.code}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-1.5 sm:gap-2 items-center">
                  <input
                    type="text"
                    maxLength={120}
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="Ej. Alquiler, internet o súper"
                    aria-label="Descripción del gasto"
                    className="sm:col-span-5 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1 sm:py-1.5 text-xs sm:text-sm"
                  />
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                    placeholder={`Importe (${expCurrency})`}
                    aria-label="Importe del gasto"
                    className="sm:col-span-4 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1 sm:py-1.5 text-sm font-numeric font-bold"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="sm:col-span-3 doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3 py-1 sm:py-1.5 text-xs sm:text-sm font-display font-bold cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Guardando...' : '+ Sumar gasto'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* STEP 3: METAS Y REPARTO */}
          {step === 3 && (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              <div className="shrink-0 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  {missingCoreTemplates.map((tpl) => (
                    <button
                      key={tpl.key}
                      type="button"
                      disabled={busy}
                      onClick={() => void handleCreateTemplateGoal(tpl)}
                      className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-0.5 text-[11px] font-display font-bold cursor-pointer"
                    >
                      + Meta {tpl.name}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setNewGoalName('Frasco Mercado Pago');
                      setNewGoalTarget('');
                      setNewGoalSaved('');
                      setNewGoalIsMP(true);
                      setNewGoalFlexible(true);
                      setNewGoalIllustration('metas');
                      setNewGoalCurrency(activeSummary?.currency || settings.defaultCurrency);
                      setNewGoalOpen(true);
                    }}
                    className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Frasco Mercado Pago</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNewGoalName('');
                      setNewGoalTarget('');
                      setNewGoalSaved('0');
                      setNewGoalIsMP(false);
                      setNewGoalFlexible(false);
                      setNewGoalIllustration('autoregalo');
                      setNewGoalCurrency(activeSummary?.currency || settings.defaultCurrency);
                      setNewGoalOpen(true);
                    }}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Meta ocasional</span>
                  </button>
                </div>

                {activeSummary && activeSummary.availableToAllocate > 0 && activeGoals.some((g) => g.currency === activeSummary.currency) && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleAutoDistributeSavings()}
                    className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-0.5 text-[10.5px] sm:text-[11px] font-display font-bold cursor-pointer disabled:opacity-50"
                  >
                    Repartir {formatMoney(activeSummary.availableToAllocate, activeSummary.currency)} en metas
                  </button>
                )}
              </div>

              {activeGoals.length === 0 ? (
                <div className="my-auto text-center space-y-2 p-3">
                  <p className="font-display font-bold text-sm text-[#4A2E1B]">
                    Creá tus metas o frasquitos con 1 toque arriba
                  </p>
                  <p className="text-xs text-[#7B583E]">
                    Viajar, Jubilarme, Mudarme sola, frascos de Mercado Pago o metas ocasionales.
                  </p>
                </div>
              ) : (
                <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-hidden">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 content-start flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
                    {pagedGoals.map((goal) => {
                      const meta = parseGoalMeta(goal.description);
                      const remaining = Math.max(0, roundMoney(goal.targetAmount - goal.savedAmount));
                      const pct =
                        goal.targetAmount > 0
                          ? Math.min(100, roundMoney((goal.savedAmount / goal.targetAmount) * 100))
                          : 0;
                      const suggested = suggestedByGoalId[goal.id] || 0;
                      const draftVal =
                        contribDrafts[goal.id] ?? (suggested > 0 ? String(suggested) : '');
                      const matchingCurrencySummary = currencySummaries.find(
                        (s) => s.currency === goal.currency
                      );
                      const hasMarginThisMonth = (matchingCurrencySummary?.availableToAllocate || 0) > 0;

                      return (
                        <div
                          key={goal.id}
                          className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6]/75 p-2.5 space-y-1.5 flex flex-col justify-between"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <IllustrationImg
                                src={resolveGoalIllustrationSrc(goal)}
                                alt={goal.name}
                                className="w-12 h-12 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1 min-w-0">
                                  <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                                    {goal.name}
                                  </p>
                                  {meta.isMercadoPago && (
                                    <span className="rounded-full border border-[#3C6E29]/30 bg-[#E8F2DF] px-1.5 py-0 text-[9px] font-bold text-[#3C6E29] shrink-0">
                                      MP
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] font-numeric text-[#7B583E] truncate">
                                  Hoy:{' '}
                                  <strong className="text-[#4A2E1B]">
                                    {formatMoney(goal.savedAmount, goal.currency)}
                                  </strong>
                                  {meta.isFlexibleTarget
                                    ? ' · Libre'
                                    : ` · Falta ${formatMoney(remaining, goal.currency)}`}
                                </p>
                              </div>
                            </div>
                            <span className="font-numeric font-bold text-[11px] text-[#4A2E1B] shrink-0">
                              {meta.isFlexibleTarget ? 'Libre' : `${Math.round(pct)}%`}
                            </span>
                          </div>

                          <IllustratedProgressBar
                            percent={meta.isFlexibleTarget ? Math.max(18, pct) : pct}
                            variant="goal"
                            heightClass="h-3.5"
                          />

                          <p
                            className={`text-[10px] font-numeric font-bold truncate ${
                              suggested > 0 && hasMarginThisMonth
                                ? 'text-[#3C6E29]'
                                : 'text-[#B85B14]'
                            }`}
                          >
                            {suggested > 0 && hasMarginThisMonth
                              ? `Podés poner este mes: ~${formatMoney(suggested, goal.currency)}`
                              : 'Mes ajustado: sin margen libre'}
                          </p>

                          <div className="flex items-center gap-1.5 pt-0.5">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={draftVal}
                              onChange={(e) =>
                                setContribDrafts((prev) => ({
                                  ...prev,
                                  [goal.id]: e.target.value,
                                }))
                              }
                              placeholder={`Aporte (${goal.currency})`}
                              aria-label={`Aporte para ${goal.name}`}
                              className="w-full min-w-0 rounded-xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1 text-xs font-numeric font-bold"
                            />
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleQuickContribute(goal)}
                              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 text-[11px] font-display font-bold whitespace-nowrap cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              Aportar
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {totalGoalsPages > 1 && (
                    <div className="shrink-0 flex items-center justify-center gap-3">
                      <button
                        type="button"
                        disabled={currentGoalsPage <= 1}
                        onClick={() => setGoalsPage((p) => Math.max(1, p - 1))}
                        className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        Anterior
                      </button>
                      <span className="text-[11px] font-numeric font-bold text-[#4A2E1B]">
                        {currentGoalsPage} / {totalGoalsPages}
                      </span>
                      <button
                        type="button"
                        disabled={currentGoalsPage >= totalGoalsPages}
                        onClick={() => setGoalsPage((p) => Math.min(totalGoalsPages, p + 1))}
                        className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-0.5 text-[11px] font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                      >
                        Siguiente
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* STEP 4: BALANCE Y CHAT INTELIGENTE */}
          {step === 4 && (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
              {activeSummary && (
                <div className="shrink-0 grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#E8F2DF]/70 px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Ganado ({activeSummary.currency})</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#3C6E29] truncate">
                      +{formatMoney(activeSummary.income, activeSummary.currency)}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FAD3CB]/55 px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Gastado ({activeSummary.currency})</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#C5422D] truncate">
                      -{formatMoney(activeSummary.expense, activeSummary.currency)}
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FCE79C]/65 px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Podés ahorrar</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      {formatMoney(activeSummary.savingsCapacity, activeSummary.currency)} (
                      {activeSummary.savingsPct}%)
                    </p>
                  </div>
                  <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6] px-2.5 py-1.5">
                    <p className="text-[10px] text-[#7B583E]">Apartado a metas</p>
                    <p className="font-numeric font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                      {formatMoney(activeSummary.contributedThisMonth, activeSummary.currency)}
                    </p>
                  </div>
                </div>
              )}

              {/* Automatic Breakdown + Offline Accountant Chat */}
              <div className="flex-1 min-h-[150px] rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6]/80 p-2.5 flex flex-col justify-between gap-1.5 overflow-hidden">

                <div className="flex-1 min-h-0 flex flex-col justify-end overflow-y-auto overscroll-contain space-y-2">
                  {aiHistory.length === 0 && !aiReply && !aiLoading && !voice.isTranscribing && !aiError && (
                    <div className="h-full min-h-[40px]" aria-hidden="true" />
                  )}

                  {aiHistory.map((item, idx) => {
                    const isLastAssistant =
                      item.sender === 'assistant' && idx === aiHistory.length - 1;
                    const msgKey = `asistente-msg-${idx}`;
                    return (
                      <div
                        key={msgKey}
                        className={`flex ${
                          item.sender === 'user' ? 'justify-end' : 'justify-start'
                        }`}
                      >
                        <div
                          className={`max-w-[88%] rounded-2xl px-3 py-2 text-xs sm:text-[13px] leading-snug border ${
                            item.sender === 'user'
                              ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B] font-semibold rounded-tr-sm'
                              : 'bg-[#FFFDF7] border-[#4A2E1B]/20 text-[#4A2E1B] rounded-tl-sm space-y-1.5'
                          }`}
                        >
                          <p className="whitespace-pre-line">{renderBoldText(item.text)}</p>
                          {isLastAssistant && aiAppliedCards.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {aiAppliedCards.map((card) => (
                                <ClaraActionCardView
                                  key={card.id}
                                  card={card}
                                  onEditAgendaItem={onEditAgendaItem}
                                  onUndoActionCard={
                                    onUndoActionCard
                                      ? async (targetCard) => {
                                          await onUndoActionCard(targetCard);
                                          setAiAppliedCards((prev) =>
                                            prev.map((c) =>
                                              c.id === targetCard.id ? { ...c, undone: true } : c
                                            )
                                          );
                                        }
                                      : undefined
                                  }
                                />
                              ))}
                            </div>
                          )}
                          {isLastAssistant &&
                            aiAppliedChanges.length > 0 &&
                            aiAppliedCards.length === 0 && (
                              <div className="flex flex-wrap gap-1 pt-0.5">
                                {aiAppliedChanges.map((change, cIdx) => (
                                  <span
                                    key={`${change}-${cIdx}`}
                                    className="inline-flex items-center rounded-full border border-[#3C6E29]/35 bg-[#E8F2DF] px-2 py-0.5 text-[10px] font-bold text-[#3C6E29]"
                                  >
                                    {change}
                                  </span>
                                ))}
                              </div>
                            )}
                          {item.sender === 'assistant' && (
                            <div className="flex justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  const textToCopy = item.text.replace(/\*\*([^*]+)\*\*/g, '$1');
                                  navigator.clipboard?.writeText(textToCopy).catch(() => {});
                                  setCopiedMsgKey(msgKey);
                                  window.setTimeout(() => {
                                    setCopiedMsgKey((curr) => (curr === msgKey ? null : curr));
                                  }, 1600);
                                }}
                                title="Copiar respuesta"
                                aria-label="Copiar respuesta"
                                className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#FCE79C] px-2 py-0.5 text-[10px] font-bold text-[#7B583E] cursor-pointer transition-colors"
                              >
                                {copiedMsgKey === msgKey ? (
                                  <Check className="w-2.5 h-2.5 text-[#3C6E29]" />
                                ) : (
                                  <Copy className="w-2.5 h-2.5" />
                                )}
                                <span>{copiedMsgKey === msgKey ? 'Copiado' : 'Copiar'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => void voice.toggleSpeakText(msgKey, item.text)}
                                title={
                                  voice.speakingId === msgKey
                                    ? 'Detener audio'
                                    : 'Escuchar respuesta'
                                }
                                aria-label={
                                  voice.speakingId === msgKey
                                    ? 'Detener audio'
                                    : 'Escuchar respuesta'
                                }
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer transition-colors ${
                                  voice.speakingId === msgKey
                                    ? 'border-[#4A2E1B] bg-[#FAD3CB] text-[#4A2E1B]'
                                    : voice.pendingAudioId === msgKey
                                    ? 'border-[#4A2E1B] bg-[#FCE79C] text-[#4A2E1B] animate-pulse'
                                    : 'border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#FCE79C] text-[#7B583E]'
                                }`}
                              >
                                {voice.loadingSpeechId === msgKey ? (
                                  <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                ) : voice.speakingId === msgKey ? (
                                  <Square className="w-2.5 h-2.5 fill-current" />
                                ) : (
                                  <Volume2 className="w-3 h-3" />
                                )}
                                <span>
                                  {voice.speakingId === msgKey
                                    ? 'Parar'
                                    : voice.pendingAudioId === msgKey
                                    ? 'Tocá para oír'
                                    : 'Escuchar'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {aiHistory.length === 0 && aiReply && (
                    <div className="w-full rounded-2xl border border-[#4A2E1B]/20 bg-[#FFFDF7] px-3 py-2 space-y-1.5">
                      <p className="text-xs sm:text-[13px] text-[#4A2E1B] leading-snug whitespace-pre-line">
                        {renderBoldText(aiReply)}
                      </p>
                      <div className="flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            const textToCopy = aiReply.replace(/\*\*([^*]+)\*\*/g, '$1');
                            navigator.clipboard?.writeText(textToCopy).catch(() => {});
                            setCopiedMsgKey('asistente-reply');
                            window.setTimeout(() => {
                              setCopiedMsgKey((curr) =>
                                curr === 'asistente-reply' ? null : curr
                              );
                            }, 1600);
                          }}
                          title="Copiar respuesta"
                          aria-label="Copiar respuesta"
                          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#FCE79C] px-2 py-0.5 text-[10px] font-bold text-[#7B583E] cursor-pointer transition-colors"
                        >
                          {copiedMsgKey === 'asistente-reply' ? (
                            <Check className="w-2.5 h-2.5 text-[#3C6E29]" />
                          ) : (
                            <Copy className="w-2.5 h-2.5" />
                          )}
                          <span>{copiedMsgKey === 'asistente-reply' ? 'Copiado' : 'Copiar'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void voice.toggleSpeakText('asistente-reply', aiReply)}
                          title={
                            voice.speakingId === 'asistente-reply'
                              ? 'Detener audio'
                              : 'Escuchar respuesta'
                          }
                          aria-label={
                            voice.speakingId === 'asistente-reply'
                              ? 'Detener audio'
                              : 'Escuchar respuesta'
                          }
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold cursor-pointer transition-colors ${
                            voice.speakingId === 'asistente-reply'
                              ? 'border-[#4A2E1B] bg-[#FAD3CB] text-[#4A2E1B]'
                              : voice.pendingAudioId === 'asistente-reply'
                              ? 'border-[#4A2E1B] bg-[#FCE79C] text-[#4A2E1B] animate-pulse'
                              : 'border-[#4A2E1B]/25 bg-[#FBF5E6] hover:bg-[#FCE79C] text-[#7B583E]'
                          }`}
                        >
                          {voice.loadingSpeechId === 'asistente-reply' ? (
                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                          ) : voice.speakingId === 'asistente-reply' ? (
                            <Square className="w-2.5 h-2.5 fill-current" />
                          ) : (
                            <Volume2 className="w-3 h-3" />
                          )}
                          <span>
                            {voice.speakingId === 'asistente-reply'
                              ? 'Parar'
                              : voice.pendingAudioId === 'asistente-reply'
                              ? 'Tocá para oír'
                              : 'Escuchar'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  {(aiLoading || voice.isTranscribing) && (
                    <p className="text-xs font-semibold text-[#7B583E] italic inline-flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B85B14]" />
                      <span>
                        {voice.isTranscribing
                          ? 'Clara está escuchando tu audio...'
                          : 'Clara está pensando...'}
                      </span>
                    </p>
                  )}

                  {aiError && (
                    <div className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1.5 text-xs font-semibold text-[#4A2E1B]">
                      {aiError}
                    </div>
                  )}
                </div>

                <form onSubmit={(e) => void handleAskAI(e)} className="shrink-0 flex items-center gap-1.5">
                  {voice.isRecording ? (
                    <div className="flex-1 min-w-0 flex items-center justify-between gap-1.5 rounded-full border-2 border-[#4A2E1B] bg-[#FAD3CB]/60 px-2.5 py-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#C8432E] animate-pulse shrink-0" />
                        <span className="font-numeric font-bold text-xs text-[#4A2E1B] shrink-0">
                          {Math.floor(voice.recordingSeconds / 60)}:
                          {String(voice.recordingSeconds % 60).padStart(2, '0')}
                        </span>
                        <span className="text-[11px] text-[#7B583E] truncate">
                          {voice.liveTranscript || 'Grabando audio...'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={voice.cancelRecording}
                          aria-label="Cancelar audio"
                          className="w-7 h-7 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5 text-[#4A2E1B]" />
                        </button>
                        <button
                          type="button"
                          onClick={voice.stopAndSendRecording}
                          aria-label="Enviar audio"
                          className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-1 inline-flex items-center gap-1 text-[11px] font-display font-bold cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Enviar</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={aiLoading || voice.isTranscribing}
                        onClick={() => {
                          voice.primeAudioPlayback();
                          void voice.startRecording();
                        }}
                        aria-label="Hablar con Clara por audio"
                        title="Grabar audio para Clara"
                        className="w-8 h-8 sm:w-9 sm:h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FCE79C] hover:bg-[#F6D55C] flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {voice.isTranscribing ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4A2E1B]" />
                        ) : (
                          <Mic className="w-3.5 h-3.5 text-[#4A2E1B]" />
                        )}
                      </button>
                      <input
                        type="text"
                        maxLength={800}
                        value={aiQuestion}
                        onChange={(e) => setAiQuestion(e.target.value)}
                        placeholder="Escribile o hablá con Clara..."
                        aria-label="Consulta a Clara"
                        className="flex-1 min-w-0 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1 text-xs sm:text-sm"
                      />
                      <button
                        type="submit"
                        disabled={aiLoading || voice.isTranscribing || !aiQuestion.trim()}
                        aria-label="Enviar consulta"
                        className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3.5 py-1 inline-flex items-center gap-1.5 text-xs font-display font-bold cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">Enviar</span>
                      </button>
                    </>
                  )}
                </form>
              </div>
            </div>
          )}
        </div>

        {/* Guided Chat Step Action Footer */}
        <div className="shrink-0 flex items-center justify-between gap-2 pt-1 border-t border-[#4A2E1B]/10">
          <button
            type="button"
            disabled={step === 1}
            onClick={() => goToStep((step > 1 ? step - 1 : 1) as 1 | 2 | 3 | 4)}
            className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Atrás</span>
          </button>

          {step === 1 && (
            <button
              type="button"
              onClick={() => goToStep(2, 'Listo con ingresos → Ver egresos')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Sigamos con Egresos</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {step === 2 && (
            <button
              type="button"
              onClick={() => goToStep(3, 'Listo con gastos → Ver cuánto ahorro')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Calcular ahorro y Metas</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {step === 3 && (
            <button
              type="button"
              onClick={() => goToStep(4, 'Ver balance final del mes')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-3.5 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Ver Balance y Consultar</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
          {step === 4 && (
            <button
              type="button"
              onClick={() => onNavigate('inicio')}
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3.5 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Volver al Inicio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Inline Occasional Goal / Mercado Pago Jar Creator Modal */}
      {newGoalOpen && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setNewGoalOpen(false);
          }}
        >
          <div className="doodle-card modal-card-vv max-w-md w-full overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-bold text-[#4A2E1B]">
                {newGoalIsMP ? 'Nuevo frasquito Mercado Pago' : 'Agregar meta o frasquito'}
              </h3>
              <button
                type="button"
                onClick={() => setNewGoalOpen(false)}
                aria-label="Cerrar"
                className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleCreateOccasionalGoal(e)} className="space-y-2.5">
              <input
                type="text"
                required
                maxLength={100}
                value={newGoalName}
                onChange={(e) => setNewGoalName(e.target.value)}
                placeholder="Ej. Frasco Mercado Pago, Autoregalo, Curso"
                aria-label="Nombre de la meta"
                className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-sm"
              />

              <div className="flex flex-wrap gap-2">
                <label className="flex-1 min-w-[130px] flex items-center gap-2 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-2.5 py-1.5 text-[11px] font-semibold text-[#4A2E1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGoalIsMP}
                    onChange={(e) => setNewGoalIsMP(e.target.checked)}
                    className="accent-[#3C6E29]"
                  />
                  <span>Es frasco de Mercado Pago</span>
                </label>
                <label className="flex-1 min-w-[130px] flex items-center gap-2 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] px-2.5 py-1.5 text-[11px] font-semibold text-[#4A2E1B] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newGoalFlexible}
                    onChange={(e) => setNewGoalFlexible(e.target.checked)}
                    className="accent-[#3C6E29]"
                  />
                  <span>Ahorro libre (sin tope)</span>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] font-bold text-[#7B583E] mb-0.5">
                    ¿Cuánto tenés hasta hoy?
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={newGoalSaved}
                    onChange={(e) => setNewGoalSaved(e.target.value)}
                    placeholder="0"
                    aria-label="¿Cuánto tenés hasta hoy?"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric font-bold"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-[#7B583E] mb-0.5">
                    {newGoalFlexible ? 'Objetivo (opcional)' : 'Monto objetivo'}
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required={!newGoalFlexible}
                    value={newGoalTarget}
                    onChange={(e) => setNewGoalTarget(e.target.value)}
                    placeholder={newGoalFlexible ? 'Sin tope' : 'Meta final'}
                    aria-label="Monto objetivo"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm font-numeric font-bold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {CURRENCIES.map((c) => (
                  <button
                    key={c.code}
                    type="button"
                    onClick={() => setNewGoalCurrency(c.code)}
                    className={`rounded-2xl border-2 py-1 text-xs font-display font-bold cursor-pointer ${
                      newGoalCurrency === c.code
                        ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                        : 'bg-[#FFFDF7] border-[#4A2E1B]/30 text-[#7B583E]'
                    }`}
                  >
                    {c.code}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {GOAL_ILLUSTRATION_OPTIONS.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setNewGoalIllustration(opt.key)}
                    className={`p-1.5 rounded-2xl border-2 cursor-pointer flex items-center gap-1 text-[11px] font-semibold ${
                      newGoalIllustration === opt.key
                        ? 'bg-[#FCE79C] border-[#4A2E1B]'
                        : 'bg-[#FBF5E6] border-[#4A2E1B]/25'
                    }`}
                  >
                    <IllustrationImg src={opt.src} alt={opt.label} className="w-6 h-6" />
                    <span>{opt.label}</span>
                  </button>
                ))}
              </div>

              <div className="modal-footer-sticky flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewGoalOpen(false)}
                  className="doodle-pill-btn bg-[#FFFDF7] px-4 py-2 text-xs font-bold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2 text-xs font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
                >
                  {busy ? 'Guardando...' : newGoalIsMP ? 'Guardar frasquito' : 'Crear meta'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
