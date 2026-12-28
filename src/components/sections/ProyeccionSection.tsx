import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  Check,
  ChevronDown,
  Edit3,
  MessageCircle,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { IllustrationImg } from '../DoodleChrome.tsx';
import {
  IconJubilacion,
  IconMetaCustom,
  IconMonoambiente,
  IconProyeccion,
  PROYECCION_ICON_OPTIONS,
  ProyeccionGoalIcon,
} from '../icons/ProyeccionIcons.tsx';
import { formatMoney, getMonthLabelEs, getTodayDateStr, roundMoney } from '../../lib/currency.ts';
import { getOwnerCurrentAge } from '../../lib/assistantSummary.ts';
import type { ProjectionGoalInput } from '../../lib/firestoreService.ts';
import {
  RETURN_PRESETS,
  buildClaraChatPromptForGoal,
  buildClaraProyeccionDiagnostic,
  calculateJubilacionTarget,
  calculateMonthsToGoal,
  calculateMonoambienteTotal,
  computeProgressPct,
  computeSavingsAverages,
  convertTxAmountToMepUsd,
  formatProgressPctEs,
  formatTimelineFromMonths,
  getDefaultAnchorPeriod,
  getGoalAmountsWithLinkedUsd,
  getGoalEffectiveMonthlyUsd,
  getSuggestedMepRate,
  inferMatchingGoalIds,
  isValidYearMonth,
  loadSavedAnchorPeriod,
  loadSavedMepPreference,
  parseAnchorPeriodDate,
  parseProjectionDetails,
  saveAnchorPeriod,
  saveMepPreference,
  simulateScenario,
  type FondoEmergenciaDetails,
  type JubilacionDetails,
  type MonoambienteDetails,
} from '../../lib/proyeccionEngine.ts';
import {
  parseGoalMeta,
  resolveGoalIllustrationSrc,
  type ArgentinaBenchmarksData,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type ProjectionGoal,
  type ProjectionIconKey,
  type ProjectionTemplateType,
  type Transaction,
} from '../../types.ts';

interface ProyeccionSectionProps {
  projections: ProjectionGoal[];
  goals?: Goal[];
  transactions: Transaction[];
  ratesData: ExchangeRatesData | null;
  benchmarksData: ArgentinaBenchmarksData | null;
  defaultCurrency: CurrencyCode;
  selectedPeriod?: string;
  busy: boolean;
  onCreateProjection: (input: ProjectionGoalInput) => Promise<void>;
  onUpdateProjection: (id: string, patch: Partial<ProjectionGoalInput>) => Promise<void>;
  onDeleteProjection: (id: string) => Promise<void>;
  onContributeGoal?: (goal: Goal, amount: number, date: string, note: string) => Promise<void>;
  onAskClara: (prompt: string) => void;
}

const TEMPLATE_META: Record<
  ProjectionTemplateType,
  {
    title: string;
    shortTitle: string;
    subtitle: string;
    badge: string;
    defaultIcon: ProjectionIconKey;
    bgClass: string;
  }
> = {
  monoambiente: {
    title: 'Alquilar un monoambiente',
    shortTitle: 'Monoambiente',
    subtitle: 'Adelanto, depósito, garantía y mudanza en un solo número.',
    badge: 'Alquiler',
    defaultIcon: 'monoambiente',
    bgClass: 'bg-[#FFF3B0]/70 hover:bg-[#FFF3B0]',
  },
  jubilacion: {
    title: 'Mi jubilación',
    shortTitle: 'Jubilación',
    subtitle: 'Cuánto ahorrar de a poco para complementar ANSES.',
    badge: 'Retiro',
    defaultIcon: 'jubilacion',
    bgClass: 'bg-[#FFEBCC] hover:bg-[#FFE0B2]',
  },
  fondo_emergencia: {
    title: 'Fondo de emergencia',
    shortTitle: 'Emergencias',
    subtitle: 'Un colchón de meses para estar tranquila ante imprevistos.',
    badge: 'Respaldo',
    defaultIcon: 'fondo_emergencia',
    bgClass: 'bg-[#E8F5E9] hover:bg-[#D8EEDB]',
  },
  personalizada: {
    title: 'Otra meta',
    shortTitle: 'Otra meta',
    subtitle: 'Un viaje, tu casa o cualquier sueño que quieras planear.',
    badge: 'Personal',
    defaultIcon: 'meta_custom',
    bgClass: 'bg-[#FCE7F3] hover:bg-[#FAD2E8]',
  },
};

const DEFAULT_MONOAMBIENTE: MonoambienteDetails = {
  zone: 'CABA',
  monthlyRentCurrency: 'USD',
  monthlyRentAmount: 420,
  depositUsd: 420,
  caucionAmount: 650000,
  caucionCurrency: 'ARS',
  movingCostArs: 180000,
  basicEquipmentArs: 350000,
};

function getInitialJubilacion(
  benchmarksData: ArgentinaBenchmarksData | null,
  mepRate: number,
  anchorPeriod?: string
): JubilacionDetails {
  const ansesMinUsd = benchmarksData?.retirement?.totalMinPensionArs
    ? Math.max(100, Math.round(benchmarksData.retirement.totalMinPensionArs / mepRate))
    : 280;
  const currentAge = getOwnerCurrentAge(parseAnchorPeriodDate(anchorPeriod));
  return {
    currentAge,
    retirementAge: Math.max(60, currentAge + 1),
    desiredMonthlyIncomeUsd: 1200,
    hasAnsesContributions: true,
    estimatedAnsesUsd: ansesMinUsd,
  };
}

function fmtUsdShort(amount: number): string {
  return `US$ ${new Intl.NumberFormat('es-AR', {
    maximumFractionDigits: Math.abs(amount) < 100 ? 1 : 0,
  }).format(amount)}`;
}

function fmtArsShort(amount: number): string {
  return `$ ${new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(Math.round(amount))}`;
}

export function ProyeccionSection({
  projections,
  goals = [],
  transactions,
  ratesData,
  benchmarksData,
  selectedPeriod,
  busy,
  onCreateProjection,
  onUpdateProjection,
  onDeleteProjection,
  onContributeGoal,
  onAskClara,
}: ProyeccionSectionProps) {
  const todayPeriod = useMemo(() => getDefaultAnchorPeriod(), []);
  const [anchorPeriod, setAnchorPeriod] = useState<string>(() => {
    const saved = loadSavedAnchorPeriod();
    if (saved) return saved;
    if (isValidYearMonth(selectedPeriod)) return selectedPeriod;
    return getDefaultAnchorPeriod();
  });

  const handleAnchorPeriodChange = (next: string) => {
    if (!isValidYearMonth(next)) return;
    setAnchorPeriod(next);
    saveAnchorPeriod(next === todayPeriod ? null : next);
  };

  const suggestedMep = useMemo(() => getSuggestedMepRate(ratesData), [ratesData]);
  const [mepRate, setMepRate] = useState<number>(() => {
    const saved = loadSavedMepPreference();
    return saved || getSuggestedMepRate(ratesData);
  });
  const [mepInput, setMepInput] = useState<string>(() => String(mepRate));
  const [mepEditing, setMepEditing] = useState(false);

  // Período global de análisis (solo afecta la tarjeta de capacidad y valor por defecto de nuevas metas)
  const [globalPeriod, setGlobalPeriod] = useState<0 | 3 | 6 | 12>(6);
  const [globalManualUsd, setGlobalManualUsd] = useState<string>('250');
  const [showAdvancedCalc, setShowAdvancedCalc] = useState(false);
  const [showAdvancedForm, setShowAdvancedForm] = useState(false);

  // Modales
  const [modalOpen, setModalOpen] = useState(false);
  const [modalStep, setModalStep] = useState<'templates' | 'form'>('templates');
  const [editingGoal, setEditingGoal] = useState<ProjectionGoal | null>(null);

  // Form state
  const [formTemplate, setFormTemplate] = useState<ProjectionTemplateType>('monoambiente');
  const [formIcon, setFormIcon] = useState<ProjectionIconKey>('monoambiente');
  const [formName, setFormName] = useState('');
  const [formCurrency, setFormCurrency] = useState<'ARS' | 'USD'>('USD');
  const [formTarget, setFormTarget] = useState('');
  const [formSaved, setFormSaved] = useState('0');
  const [formAnnualReturn, setFormAnnualReturn] = useState<number>(4);
  const [formPeriod, setFormPeriod] = useState<0 | 3 | 6 | 12>(6);
  const [formManualUsd, setFormManualUsd] = useState('250');
  const [formNotes, setFormNotes] = useState('');
  const [formLinkedGoalIds, setFormLinkedGoalIds] = useState<string[]>([]);
  const [formLinkedTouched, setFormLinkedTouched] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);

  const activeSavingsGoals = useMemo(
    () => goals.filter((g) => g.status !== 'completed'),
    [goals]
  );

  const formLinkedSavedUsd = useMemo(() => {
    if (formLinkedGoalIds.length === 0) return 0;
    const idSet = new Set(formLinkedGoalIds);
    return roundMoney(
      activeSavingsGoals
        .filter((g) => idSet.has(g.id))
        .reduce(
          (sum, g) =>
            sum + convertTxAmountToMepUsd(Math.max(0, g.savedAmount), g.currency, mepRate, ratesData),
          0
        )
    );
  }, [formLinkedGoalIds, activeSavingsGoals, mepRate, ratesData]);

  // Template specific states
  const [monoDetails, setMonoDetails] = useState<MonoambienteDetails>(DEFAULT_MONOAMBIENTE);
  const [jubDetails, setJubDetails] = useState<JubilacionDetails>(() =>
    getInitialJubilacion(benchmarksData, mepRate, anchorPeriod)
  );
  const [emDetails, setEmDetails] = useState<FondoEmergenciaDetails>({ monthsCoverage: 6 });

  // Simulator / Detail modal
  const [detailGoalId, setDetailGoalId] = useState<string | null>(null);
  const [simExtraArs, setSimExtraArs] = useState<number>(0);
  const [simCutPct, setSimCutPct] = useState<number>(0);
  const [simAnnualRate, setSimAnnualRate] = useState<number>(4);

  // Quick "+ Sumar ahorro" modal
  const [addingToGoal, setAddingToGoal] = useState<ProjectionGoal | null>(null);
  const [addTargetJarId, setAddTargetJarId] = useState<string>('');
  const [addAmountStr, setAddAmountStr] = useState('');
  const [addError, setAddError] = useState<string | null>(null);

  // Mapa de qué frasquito ya está asignado a otra proyección para nunca duplicarlo
  const usedJarToProjection = useMemo(() => {
    const map = new Map<string, { projectionId: string; projectionName: string }>();
    for (const p of projections) {
      const info = getGoalAmountsWithLinkedUsd(p, activeSavingsGoals, mepRate, ratesData);
      for (const lg of info.linkedGoals) {
        if (!map.has(lg.id)) {
          map.set(lg.id, { projectionId: p.id, projectionName: p.name });
        }
      }
    }
    return map;
  }, [projections, activeSavingsGoals, mepRate, ratesData]);

  // Delete confirmation
  const [confirmDeleteGoal, setConfirmDeleteGoal] = useState<ProjectionGoal | null>(null);

  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const activeAverages = useMemo(() => {
    const p: 3 | 6 | 12 = globalPeriod === 3 || globalPeriod === 12 ? globalPeriod : 6;
    return computeSavingsAverages(transactions, p, mepRate, ratesData, anchorPeriod);
  }, [transactions, globalPeriod, mepRate, ratesData, anchorPeriod]);

  const effectiveSummaryNetUsd = useMemo(() => {
    if (globalPeriod === 0) {
      const parsed = Number(globalManualUsd.replace(',', '.'));
      return Number.isFinite(parsed) && parsed >= 0 ? roundMoney(parsed) : 0;
    }
    return activeAverages.avgMonthlyNetUsd;
  }, [globalPeriod, globalManualUsd, activeAverages.avgMonthlyNetUsd]);

  const effectiveSummaryNetArs = Math.round(effectiveSummaryNetUsd * mepRate);

  const handleApplyMep = (value: number) => {
    const clean = Math.round(value);
    if (!Number.isFinite(clean) || clean < 100 || clean > 10000000) return;
    setMepRate(clean);
    setMepInput(String(clean));
    saveMepPreference(clean);
    setMepEditing(false);
  };

  const resetFormForTemplate = (tpl: ProjectionTemplateType) => {
    setFormTemplate(tpl);
    setFormIcon(TEMPLATE_META[tpl].defaultIcon);
    setFormError(null);
    setFormPeriod(globalPeriod);
    setFormManualUsd(globalManualUsd);
    setFormNotes('');
    setFormSaved('0');

    let initialName = '';
    if (tpl === 'monoambiente') {
      const baseMono: MonoambienteDetails = { ...DEFAULT_MONOAMBIENTE };
      setMonoDetails(baseMono);
      initialName = 'Mi primer monoambiente';
      setFormName(initialName);
      setFormCurrency('USD');
      setFormAnnualReturn(4);
      const calc = calculateMonoambienteTotal(baseMono, mepRate);
      setFormTarget(String(Math.round(calc.totalUsd)));
    } else if (tpl === 'jubilacion') {
      const baseJub = getInitialJubilacion(benchmarksData, mepRate, anchorPeriod);
      setJubDetails(baseJub);
      initialName = 'Mi jubilación tranquila';
      setFormName(initialName);
      setFormCurrency('USD');
      setFormAnnualReturn(7);
      const calc = calculateJubilacionTarget(baseJub, benchmarksData, mepRate, anchorPeriod);
      setFormTarget(String(calc.requiredCapitalUsd));
    } else if (tpl === 'fondo_emergencia') {
      const cov = 6;
      setEmDetails({ monthsCoverage: cov });
      initialName = 'Fondo de emergencia';
      setFormName(initialName);
      setFormCurrency('USD');
      setFormAnnualReturn(0);
      const avgExp = Math.max(300, Math.round(activeAverages.avgMonthlyExpenseUsd));
      setFormTarget(String(Math.round(avgExp * cov)));
    } else {
      setFormName('');
      setFormCurrency('ARS');
      setFormAnnualReturn(4);
      setFormTarget('');
    }
    const alreadyUsedIds = new Set<string>(Array.from(usedJarToProjection.keys()));
    setFormLinkedTouched(false);
    setFormLinkedGoalIds(
      inferMatchingGoalIds(
        { templateType: tpl, name: initialName },
        activeSavingsGoals,
        alreadyUsedIds
      )
    );
  };

  const openNewGoalModal = () => {
    setEditingGoal(null);
    setFormError(null);
    setShowAdvancedForm(false);
    setModalStep('templates');
    setModalOpen(true);
  };

  const openEditGoalModal = (goal: ProjectionGoal) => {
    setEditingGoal(goal);
    setFormError(null);
    setFormTemplate(goal.templateType);
    setFormIcon(goal.iconKey);
    setFormName(goal.name);
    setFormCurrency(goal.currency);
    setFormTarget(String(goal.targetAmount));
    setFormSaved(String(goal.savedAmount));
    setFormAnnualReturn(goal.annualReturnPct);
    setFormPeriod(goal.analysisPeriodMonths);
    setFormManualUsd(String(goal.manualMonthlySavingsUsd || 250));
    setFormNotes(goal.notes || '');

    const parsed = parseProjectionDetails(goal.detailsJson);
    if (parsed.monoambiente) setMonoDetails(parsed.monoambiente);
    else setMonoDetails({ ...DEFAULT_MONOAMBIENTE });

    if (parsed.jubilacion) setJubDetails(parsed.jubilacion);
    else setJubDetails(getInitialJubilacion(benchmarksData, mepRate, anchorPeriod));

    if (parsed.fondo_emergencia) setEmDetails(parsed.fondo_emergencia);
    else setEmDetails({ monthsCoverage: 6 });

    const activeSet = new Set(activeSavingsGoals.map((g) => g.id));
    const validExplicit = Array.isArray(parsed.linkedGoalIds)
      ? parsed.linkedGoalIds.filter((id) => activeSet.has(id))
      : [];
    if (parsed.autoLinkDisabled) {
      setFormLinkedTouched(true);
      setFormLinkedGoalIds([]);
    } else if (validExplicit.length > 0) {
      setFormLinkedTouched(false);
      setFormLinkedGoalIds(validExplicit);
    } else {
      setFormLinkedTouched(false);
      const usedByOthers = new Set<string>();
      usedJarToProjection.forEach((entry, jarId) => {
        if (entry.projectionId !== goal.id) usedByOthers.add(jarId);
      });
      setFormLinkedGoalIds(
        inferMatchingGoalIds(
          { templateType: goal.templateType, name: goal.name },
          activeSavingsGoals,
          usedByOthers
        )
      );
    }

    setShowAdvancedForm(false);
    setModalStep('form');
    setModalOpen(true);
  };

  const openSimulator = (goal: ProjectionGoal) => {
    setDetailGoalId(goal.id);
    setSimExtraArs(0);
    setSimCutPct(0);
    setSimAnnualRate(goal.annualReturnPct);
  };

  // Totales asistidos en vivo dentro del formulario
  const monoCalc = useMemo(
    () => calculateMonoambienteTotal(monoDetails, mepRate),
    [monoDetails, mepRate]
  );

  const jubCalc = useMemo(
    () => calculateJubilacionTarget(jubDetails, benchmarksData, mepRate, anchorPeriod),
    [jubDetails, benchmarksData, mepRate, anchorPeriod]
  );

  const formAvgExpenseUsd = useMemo(() => {
    const p: 3 | 6 | 12 = formPeriod === 3 || formPeriod === 12 ? formPeriod : 6;
    return computeSavingsAverages(transactions, p, mepRate, ratesData, anchorPeriod)
      .avgMonthlyExpenseUsd;
  }, [transactions, formPeriod, mepRate, ratesData, anchorPeriod]);

  const emergencyCalcUsd = useMemo(() => {
    const baseExp = formAvgExpenseUsd > 0 ? formAvgExpenseUsd : 300;
    return Math.round(baseExp * emDetails.monthsCoverage);
  }, [formAvgExpenseUsd, emDetails.monthsCoverage]);

  const resolvedFormTargetAmount = useMemo(() => {
    if (formTemplate === 'monoambiente') return monoCalc.totalUsd;
    if (formTemplate === 'jubilacion') return jubCalc.requiredCapitalUsd;
    if (formTemplate === 'fondo_emergencia') return emergencyCalcUsd;
    const raw = Number(formTarget.replace(',', '.'));
    return Number.isFinite(raw) && raw > 0 ? roundMoney(raw) : 0;
  }, [formTemplate, monoCalc.totalUsd, jubCalc.requiredCapitalUsd, emergencyCalcUsd, formTarget]);

  const resolvedFormCurrency: 'ARS' | 'USD' =
    formTemplate === 'personalizada' ? formCurrency : 'USD';

  const formPreviewTimeline = useMemo(() => {
    const savedRaw = Number(formSaved.replace(',', '.')) || 0;
    const targetUsd =
      resolvedFormCurrency === 'USD'
        ? resolvedFormTargetAmount
        : resolvedFormTargetAmount / mepRate;
    const baseSavedUsd = resolvedFormCurrency === 'USD' ? savedRaw : savedRaw / mepRate;
    const savedUsd = formLinkedGoalIds.length > 0 ? formLinkedSavedUsd : baseSavedUsd;
    const monthlyUsd =
      formPeriod === 0
        ? Math.max(0, Number(formManualUsd.replace(',', '.')) || 0)
        : computeSavingsAverages(
            transactions,
            formPeriod === 3 || formPeriod === 12 ? formPeriod : 6,
            mepRate,
            ratesData,
            anchorPeriod
          ).avgMonthlyNetUsd;
    const months = calculateMonthsToGoal(targetUsd, savedUsd, monthlyUsd, formAnnualReturn);
    return {
      monthlyUsd,
      savedUsd,
      timeline: formatTimelineFromMonths(months, anchorPeriod),
    };
  }, [
    formSaved,
    formLinkedSavedUsd,
    resolvedFormCurrency,
    resolvedFormTargetAmount,
    mepRate,
    formPeriod,
    formManualUsd,
    transactions,
    ratesData,
    formAnnualReturn,
    anchorPeriod,
  ]);

  const handleSaveForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const cleanName = formName.trim();
    if (!cleanName) {
      setFormError('Poné un nombre para tu meta.');
      return;
    }
    if (resolvedFormTargetAmount <= 0) {
      setFormError('El monto objetivo debe ser mayor a cero.');
      return;
    }
    const hasLinkedJars = formLinkedGoalIds.length > 0;
    const savedNum = hasLinkedJars ? 0 : Math.max(0, Number(formSaved.replace(',', '.')) || 0);
    const manualNum = Math.max(0, Number(formManualUsd.replace(',', '.')) || 0);

    const cleanLinkedIds = formLinkedGoalIds.slice(0, 20);
    const detailsObj: Record<string, unknown> = {};
    if (cleanLinkedIds.length > 0) {
      detailsObj.linkedGoalIds = cleanLinkedIds;
    } else if (formLinkedTouched) {
      const potentialMatches = inferMatchingGoalIds(
        { templateType: formTemplate, name: cleanName },
        activeSavingsGoals
      );
      if (potentialMatches.length > 0) {
        detailsObj.autoLinkDisabled = true;
      }
    }
    if (formTemplate === 'monoambiente') detailsObj.monoambiente = monoDetails;
    else if (formTemplate === 'jubilacion') detailsObj.jubilacion = jubDetails;
    else if (formTemplate === 'fondo_emergencia') detailsObj.fondo_emergencia = emDetails;

    const payload: ProjectionGoalInput = {
      templateType: formTemplate,
      iconKey: formIcon,
      name: cleanName.slice(0, 100),
      currency: resolvedFormCurrency,
      targetAmount: roundMoney(resolvedFormTargetAmount),
      savedAmount: roundMoney(savedNum),
      annualReturnPct: Math.min(50, Math.max(0, roundMoney(formAnnualReturn))),
      analysisPeriodMonths: formPeriod,
      manualMonthlySavingsUsd: roundMoney(manualNum),
      mepRateRef: mepRate,
      detailsJson: JSON.stringify(detailsObj).slice(0, 1500),
      notes: formNotes.trim().slice(0, 300),
    };

    try {
      if (editingGoal) {
        await onUpdateProjection(editingGoal.id, payload);
        setFeedback({ ok: true, msg: `Actualizamos "${cleanName}".` });
      } else {
        await onCreateProjection(payload);
        setFeedback({ ok: true, msg: `¡Meta "${cleanName}" creada!` });
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No se pudo guardar la meta.');
    }
  };

  const handleAddSavingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addingToGoal) return;
    setAddError(null);
    const addVal = Number(addAmountStr.replace(',', '.'));
    if (!Number.isFinite(addVal) || addVal <= 0) {
      setAddError('Ingresá un monto mayor a cero.');
      return;
    }

    const linkedInfo = getGoalAmountsWithLinkedUsd(
      addingToGoal,
      activeSavingsGoals,
      mepRate,
      ratesData
    );

    try {
      if (linkedInfo.linkedGoals.length > 0 && onContributeGoal) {
        const targetJar =
          linkedInfo.linkedGoals.find((g) => g.id === addTargetJarId) || linkedInfo.linkedGoals[0];
        await onContributeGoal(
          targetJar,
          addVal,
          getTodayDateStr(),
          `Sumado desde Proyección: ${addingToGoal.name}`
        );
        setFeedback({
          ok: true,
          msg: `Sumamos ${formatMoney(addVal, targetJar.currency)} a tu frasquito "${targetJar.name}".`,
        });
      } else {
        const nextSaved = roundMoney(addingToGoal.savedAmount + addVal);
        await onUpdateProjection(addingToGoal.id, { savedAmount: nextSaved });
        setFeedback({
          ok: true,
          msg: `Sumamos ${addingToGoal.currency === 'USD' ? fmtUsdShort(addVal) : fmtArsShort(addVal)} a "${addingToGoal.name}".`,
        });
      }
      setAddingToGoal(null);
      setAddAmountStr('');
      setAddTargetJarId('');
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'No se pudo actualizar el ahorro.');
    }
  };

  // Goal activo dentro del detalle/simulador
  const detailGoal = useMemo(
    () => projections.find((g) => g.id === detailGoalId) || null,
    [projections, detailGoalId]
  );

  const detailMetrics = useMemo(() => {
    if (!detailGoal) return null;
    const amounts = getGoalAmountsWithLinkedUsd(detailGoal, activeSavingsGoals, mepRate, ratesData);
    const eff = getGoalEffectiveMonthlyUsd(
      detailGoal,
      transactions,
      mepRate,
      ratesData,
      anchorPeriod
    );
    const sim = simulateScenario({
      targetUsd: amounts.targetUsd,
      savedUsd: amounts.savedUsd,
      baseMonthlyUsd: eff.monthlyUsd,
      baseAnnualRatePct: detailGoal.annualReturnPct,
      avgExpenseUsd: eff.avgExpenseUsd,
      extraMonthlyArs: simExtraArs,
      variableExpenseCutPct: simCutPct,
      simulatedAnnualRatePct: simAnnualRate,
      mepRate,
      anchorPeriod,
    });
    const diagnostic = buildClaraProyeccionDiagnostic({
      goal: detailGoal,
      targetUsd: amounts.targetUsd,
      savedUsd: amounts.savedUsd,
      monthlyUsd: eff.monthlyUsd,
      avgExpenseUsd: eff.avgExpenseUsd,
      mepRate,
      timeline: sim.baseline,
      benchmarksData,
    });
    return {
      ...amounts,
      ...eff,
      sim,
      diagnostic,
    };
  }, [
    detailGoal,
    activeSavingsGoals,
    mepRate,
    transactions,
    ratesData,
    simExtraArs,
    simCutPct,
    simAnnualRate,
    benchmarksData,
    anchorPeriod,
  ]);

  const maxExtraSliderArs = Math.max(500000, Math.round((mepRate * 1000) / 50000) * 50000);

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 sm:gap-4 overflow-y-auto overscroll-contain pr-0.5 pb-6">
      {/* Header */}
      <header className="shrink-0 doodle-card bg-[#FFF3B0]/65 px-3.5 py-3 sm:px-5 sm:py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <IconProyeccion className="w-20 h-20 sm:w-24 sm:h-24" />
          <div className="min-w-0 space-y-0.5">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#3D2C2E] leading-tight">
              Proyección
            </h1>
            <p className="text-xs sm:text-sm font-semibold text-[#6F5347] leading-snug">
              Tu moneda base es pesos argentinos (ARS), con el equivalente en USD al Dólar MEP.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={openNewGoalModal}
          className="inline-flex items-center gap-2 rounded-full border-[2.5px] border-[#3D2C2E] bg-[#FF9F43] hover:bg-[#FF8C24] text-[#FFFDF5] px-4 py-2.5 sm:px-5 sm:py-3 font-display font-bold text-sm sm:text-base shadow-[0_3px_0_#3D2C2E] active:translate-y-0.5 active:shadow-[0_1px_0_#3D2C2E] transition-all cursor-pointer shrink-0 min-h-[46px]"
        >
          <Plus className="w-5 h-5 stroke-[2.8]" />
          <span>Nueva Meta</span>
        </button>
      </header>

      {feedback && (
        <div
          role="status"
          className={`shrink-0 rounded-2xl border-2 border-[#3D2C2E] px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs sm:text-sm font-bold text-[#3D2C2E] ${
            feedback.ok ? 'bg-[#E8F5E9]' : 'bg-[#FAD3CB]'
          }`}
        >
          <span>{feedback.msg}</span>
          <button
            type="button"
            aria-label="Cerrar mensaje"
            onClick={() => setFeedback(null)}
            className="p-1 rounded-full hover:bg-[#3D2C2E]/10 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Resumen simple de capacidad de ahorro + Ajustes opcionales colapsados */}
      <section
        aria-label="Resumen de ahorro"
        className="shrink-0 doodle-card bg-[#FFFDF5] p-2.5 min-[360px]:p-3.5 sm:p-4 space-y-2.5 sm:space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
          <div className="min-w-0 space-y-0.5">
            <p className="text-[11px] min-[360px]:text-xs font-display font-bold text-[#6F5347]">
              {globalPeriod === 0 ? 'Tu ahorro mensual elegido' : 'Tu ahorro mensual estimado'}
              {' · '}
              <span className="capitalize">{getMonthLabelEs(anchorPeriod)}</span>
            </p>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <p
                className={`font-numeric font-bold text-xl min-[360px]:text-2xl sm:text-3xl leading-tight ${
                  effectiveSummaryNetUsd > 0
                    ? 'text-[#3C6E29]'
                    : effectiveSummaryNetUsd < 0
                    ? 'text-[#C5422D]'
                    : 'text-[#3D2C2E]'
                }`}
              >
                {fmtArsShort(effectiveSummaryNetArs)}/mes
              </p>
              <span className="text-[11px] min-[360px]:text-xs sm:text-sm font-semibold text-[#6F5347]">
                ≈ {fmtUsdShort(effectiveSummaryNetUsd)}/mes
              </span>
            </div>
            {globalPeriod === 0 ? (
              <p className="text-[11px] min-[360px]:text-xs font-semibold text-[#6F5347]">
                Monto manual · Podés cambiarlo cuando quieras
              </p>
            ) : (
              <p className="text-[11px] min-[360px]:text-xs font-semibold text-[#6F5347]">
                Entran <strong className="font-numeric text-[#3C6E29]">{fmtArsShort(activeAverages.avgMonthlyIncomeArs)}</strong>
                {' · '}
                Salen <strong className="font-numeric text-[#A53B28]">{fmtArsShort(activeAverages.avgMonthlyExpenseArs)}</strong>
                {activeAverages.monthsCounted > 0
                  ? ` (últimos ${activeAverages.monthsCounted}m)`
                  : ''}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowAdvancedCalc((v) => !v)}
            aria-expanded={showAdvancedCalc}
            className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#3D2C2E]/30 bg-[#FFF3B0]/55 hover:bg-[#FFF3B0] px-2.5 min-[360px]:px-3.5 py-1.5 min-[360px]:py-2 text-[11px] min-[360px]:text-xs font-display font-bold text-[#3D2C2E] cursor-pointer shrink-0 transition-colors"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>{showAdvancedCalc ? 'Listo' : 'Ajustar cálculo'}</span>
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${showAdvancedCalc ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {showAdvancedCalc && (
          <div className="pt-3 border-t-2 border-[#3D2C2E]/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <label
                  htmlFor="proyeccion-anchor-month"
                  className="block text-xs font-display font-bold text-[#3D2C2E]"
                >
                  Fecha de inicio (mes y año)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    id="proyeccion-anchor-month"
                    type="month"
                    value={anchorPeriod}
                    onChange={(e) => handleAnchorPeriodChange(e.target.value)}
                    className="max-w-full rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-1 text-xs font-numeric font-bold text-[#3D2C2E] min-h-[34px]"
                  />
                  {anchorPeriod !== todayPeriod && (
                    <button
                      type="button"
                      onClick={() => handleAnchorPeriodChange(todayPeriod)}
                      className="rounded-full border-2 border-[#3D2C2E]/25 bg-[#FFF3B0]/60 hover:bg-[#FFF3B0] px-2.5 py-1 text-[11px] font-display font-bold text-[#3D2C2E] cursor-pointer min-h-[32px]"
                    >
                      Mes actual
                    </button>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-display font-bold text-[#3D2C2E]">
                  ¿Qué meses promediar?
                </p>
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Período de análisis">
                  {(
                    [
                      { value: 3, label: '3 meses' },
                      { value: 6, label: '6 meses' },
                      { value: 12, label: '12 meses' },
                      { value: 0, label: 'Manual' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setGlobalPeriod(opt.value)}
                      className={`px-3 py-1.5 rounded-full border-2 font-display font-bold text-xs cursor-pointer transition-colors min-h-[34px] ${
                        globalPeriod === opt.value
                          ? 'border-[#3D2C2E] bg-[#FF7F50] text-[#FFFDF5]'
                          : 'border-[#3D2C2E]/25 bg-[#FFFDF5] text-[#3D2C2E] hover:bg-[#FFF3B0]/50'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {globalPeriod === 0 && (
                    <div className="inline-flex items-center gap-1 ml-1">
                      <span className="text-xs font-bold text-[#3D2C2E]">US$</span>
                      <input
                        type="number"
                        min={0}
                        step={10}
                        value={globalManualUsd}
                        onChange={(e) => setGlobalManualUsd(e.target.value)}
                        aria-label="Ahorro mensual manual en dólares"
                        className="w-20 rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2 py-1 font-numeric font-bold text-xs text-[#3D2C2E]"
                      />
                      <span className="text-[11px] font-numeric font-semibold text-[#6F5347]">
                        ≈ {fmtArsShort(Math.max(0, Number(globalManualUsd.replace(',', '.')) || 0) * mepRate)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-1">
                <p className="text-xs font-display font-bold text-[#3D2C2E]">
                  Dólar usado (MEP recomendado)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0] px-3 py-1">
                    {mepEditing ? (
                      <form
                        className="inline-flex items-center gap-1"
                        onSubmit={(e) => {
                          e.preventDefault();
                          handleApplyMep(Number(mepInput));
                        }}
                      >
                        <input
                          type="number"
                          min={100}
                          max={10000000}
                          step={1}
                          value={mepInput}
                          onChange={(e) => setMepInput(e.target.value)}
                          aria-label="Cotización Dólar de referencia"
                          className="w-20 rounded-lg border-2 border-[#3D2C2E] bg-[#FFFDF5] px-1.5 py-0.5 font-numeric font-bold text-xs text-[#3D2C2E]"
                        />
                        <button
                          type="submit"
                          aria-label="Guardar cotización"
                          className="w-6 h-6 rounded-full border-2 border-[#3D2C2E] bg-[#FF9F43] text-[#FFFDF5] flex items-center justify-center cursor-pointer"
                        >
                          <Check className="w-3 h-3 stroke-[3]" />
                        </button>
                      </form>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setMepInput(String(mepRate));
                          setMepEditing(true);
                        }}
                        className="inline-flex items-center gap-1 font-numeric font-bold text-xs text-[#3D2C2E] hover:underline cursor-pointer"
                      >
                        <span>{fmtArsShort(mepRate)}</span>
                        <Edit3 className="w-3 h-3 opacity-70" />
                      </button>
                    )}
                  </div>

                  {[
                    ratesData?.mepVenta && ratesData.mepVenta > 100
                      ? { label: 'MEP', value: Math.round(ratesData.mepVenta) }
                      : null,
                    ratesData?.rates?.ARS && ratesData.rates.ARS > 100
                      ? { label: 'Oficial', value: Math.round(ratesData.rates.ARS) }
                      : null,
                    ratesData?.blueVenta && ratesData.blueVenta > 100
                      ? { label: 'Blue', value: Math.round(ratesData.blueVenta) }
                      : null,
                  ]
                    .filter((item): item is { label: string; value: number } => Boolean(item))
                    .map((opt) => {
                      const active = Math.abs(mepRate - opt.value) <= 1;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          onClick={() => handleApplyMep(opt.value)}
                          className={`inline-flex items-center gap-1 rounded-full border-2 px-2.5 py-1 text-[11px] font-display font-bold cursor-pointer transition-colors ${
                            active
                              ? 'border-[#3D2C2E] bg-[#FF9F43] text-[#FFFDF5]'
                              : 'border-[#3D2C2E]/25 bg-[#FFFDF5] hover:bg-[#FFF3B0]/60 text-[#3D2C2E]'
                          }`}
                        >
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  {!ratesData?.mepVenta && Math.abs(suggestedMep - mepRate) >= 1 && (
                    <button
                      type="button"
                      onClick={() => handleApplyMep(suggestedMep)}
                      className="inline-flex items-center gap-1 rounded-full border-2 border-[#3D2C2E]/30 bg-[#FFFDF5] hover:bg-[#FFF3B0]/60 px-2.5 py-1 text-[11px] font-bold text-[#3D2C2E] cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Actual ({fmtArsShort(suggestedMep)})</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Active Goals or Empty State */}
      {projections.length === 0 ? (
        <section className="doodle-card bg-[#FFFDF5] p-3.5 min-[360px]:p-5 sm:p-8 text-center space-y-4 sm:space-y-5">
          <div className="flex items-center justify-center gap-3 min-[360px]:gap-4 sm:gap-6 flex-wrap">
            <IconMonoambiente className="w-24 h-24 sm:w-28 sm:h-28" />
            <IconJubilacion className="w-24 h-24 sm:w-28 sm:h-28" />
          </div>
          <div className="max-w-lg mx-auto space-y-1.5">
            <h2 className="font-display text-lg min-[360px]:text-xl sm:text-2xl font-bold text-[#3D2C2E]">
              ¡Empezá a proyectar tu futuro con calma!
            </h2>
            <p className="text-xs min-[360px]:text-sm text-[#6F5347] leading-relaxed">
              Elegí qué querés lograr y la app hace todas las cuentas por vos.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3 max-w-3xl mx-auto pt-1">
            {(
              [
                { key: 'monoambiente', Icon: IconMonoambiente },
                { key: 'jubilacion', Icon: IconJubilacion },
                { key: 'personalizada', Icon: IconMetaCustom },
              ] as const
            ).map(({ key, Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setEditingGoal(null);
                  resetFormForTemplate(key);
                  setModalStep('form');
                  setModalOpen(true);
                }}
                className={`rounded-3xl border-[2.5px] border-[#3D2C2E] p-3 sm:p-4 flex flex-col items-center gap-1.5 sm:gap-2 text-center shadow-[0_3px_0_#3D2C2E] active:translate-y-0.5 active:shadow-[0_1px_0_#3D2C2E] transition-all cursor-pointer ${TEMPLATE_META[key].bgClass}`}
              >
                <Icon className="w-20 h-20 sm:w-[88px] sm:h-[88px]" />
                <span className="font-display font-bold text-sm sm:text-base text-[#3D2C2E] leading-tight">
                  {TEMPLATE_META[key].shortTitle}
                </span>
              </button>
            ))}
          </div>
        </section>
      ) : (
        <section aria-label="Metas de proyección activas" className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {projections.map((goal) => {
            const {
              targetUsd,
              savedUsd,
              linkedSavedUsd,
              linkedGoals,
              progressPct,
            } = getGoalAmountsWithLinkedUsd(goal, activeSavingsGoals, mepRate, ratesData);
            const eff = getGoalEffectiveMonthlyUsd(
              goal,
              transactions,
              mepRate,
              ratesData,
              anchorPeriod
            );
            const months = calculateMonthsToGoal(
              targetUsd,
              savedUsd,
              eff.monthlyUsd,
              goal.annualReturnPct
            );
            const timeline = formatTimelineFromMonths(months, anchorPeriod);
            const diag = buildClaraProyeccionDiagnostic({
              goal,
              targetUsd,
              savedUsd,
              monthlyUsd: eff.monthlyUsd,
              avgExpenseUsd: eff.avgExpenseUsd,
              mepRate,
              timeline,
              benchmarksData,
            });
            const tplMeta = TEMPLATE_META[goal.templateType];

            return (
              <article
                key={goal.id}
                className="doodle-card bg-[#FFFDF5] border-[2.5px] border-[#3D2C2E] p-3 min-[360px]:p-4 sm:p-5 flex flex-col gap-2.5 min-[360px]:gap-3.5"
              >
                <div className="flex items-start gap-2.5 min-[360px]:gap-3.5">
                  <ProyeccionGoalIcon
                    iconKey={goal.iconKey}
                    className="w-20 h-20 sm:w-24 sm:h-24 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1.5 min-[360px]:gap-2">
                      <div className="min-w-0">
                        <span className="inline-block rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0] px-2 min-[360px]:px-2.5 py-0.5 text-[10px] min-[360px]:text-[10.5px] font-display font-bold text-[#3D2C2E] mb-1">
                          {tplMeta.badge}
                        </span>
                        <h2 className="font-display font-bold text-base min-[360px]:text-lg sm:text-xl text-[#3D2C2E] leading-snug line-clamp-2">
                          {goal.name}
                        </h2>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditGoalModal(goal)}
                          aria-label={`Editar ${goal.name}`}
                          className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#3D2C2E]/25 bg-[#FFFDF5] hover:bg-[#FFF3B0] flex items-center justify-center text-[#3D2C2E] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteGoal(goal)}
                          aria-label={`Eliminar ${goal.name}`}
                          className="w-7 h-7 min-[360px]:w-8 min-[360px]:h-8 rounded-full border-2 border-[#3D2C2E]/25 bg-[#FFFDF5] hover:bg-[#FAD3CB] flex items-center justify-center text-[#A53B28] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <p className="text-[11px] min-[360px]:text-xs font-semibold text-[#6F5347] leading-snug">
                      Ahorrás <strong className="font-numeric text-[#3D2C2E]">{fmtArsShort(eff.monthlyUsd * mepRate)}/mes</strong>{' '}
                      <span className="font-numeric">(≈ {fmtUsdShort(eff.monthlyUsd)}/mes)</span>
                    </p>
                  </div>
                </div>

                {/* Progress bar */}
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2 text-xs sm:text-sm">
                    <div className="min-w-0">
                      <span className="font-numeric font-bold text-[#3D2C2E]">
                        {fmtArsShort(savedUsd * mepRate)}{' '}
                        <span className="font-semibold text-[#6F5347]">
                          de {fmtArsShort(targetUsd * mepRate)}
                        </span>
                      </span>
                      <p className="text-[11px] font-numeric font-semibold text-[#6F5347]">
                        ≈ {fmtUsdShort(savedUsd)} de {fmtUsdShort(targetUsd)}
                      </p>
                    </div>
                    <span className="font-display font-bold text-[#FF7F50] shrink-0 whitespace-nowrap">
                      {formatProgressPctEs(progressPct)}
                      <span className="ml-1 text-[10px] font-semibold text-[#6F5347]">
                        realizado
                      </span>
                    </span>
                  </div>
                  <div className="h-4 rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0]/60 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${Math.max(progressPct, savedUsd > 0 ? 4 : 0)}%`,
                        background:
                          timeline.alreadyReached
                            ? '#7FB069'
                            : 'linear-gradient(90deg, #FF9F43 0%, #FF7F50 100%)',
                      }}
                    />
                  </div>
                  {linkedGoals.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[11px] font-semibold text-[#543E3F]">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3D2C2E]/20 bg-[#E8F5E9]/85 px-2.5 py-0.5 text-[#3C6E29] max-w-full min-w-0">
                        <IllustrationImg
                          src={resolveGoalIllustrationSrc(linkedGoals[0])}
                          alt=""
                          className="w-4 h-4 shrink-0"
                        />
                        <span className="truncate min-w-0">
                          {linkedGoals.length === 1
                            ? `Basado en tu frasco: ${linkedGoals[0].name} (${formatMoney(
                                linkedGoals[0].savedAmount,
                                linkedGoals[0].currency
                              )})`
                            : `Basado en ${linkedGoals.length} frasquitos: ${linkedGoals
                                .map((g) => g.name)
                                .join(', ')}`}
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {/* Prominent estimated timeline */}
                <div
                  className={`rounded-2xl border-2 border-[#3D2C2E] px-2.5 min-[360px]:px-3.5 py-2 min-[360px]:py-2.5 flex flex-wrap items-center justify-between gap-2 ${
                    timeline.alreadyReached
                      ? 'bg-[#E8F5E9]'
                      : timeline.monthsNeeded === null
                      ? 'bg-[#FFE4DC]'
                      : 'bg-[#FFF3B0]'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[10.5px] min-[360px]:text-[11px] font-display font-bold text-[#6F5347] inline-flex items-center gap-1">
                      <CalendarClock className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {timeline.alreadyReached
                          ? 'Estado de tu meta'
                          : timeline.monthsNeeded === null
                          ? 'Flujo actual insuficiente'
                          : 'Tiempo estimado'}
                      </span>
                    </p>
                    <p className="font-display font-bold text-base min-[360px]:text-lg sm:text-xl text-[#3D2C2E] leading-tight">
                      {timeline.alreadyReached
                        ? '¡Meta alcanzada!'
                        : timeline.monthsNeeded === null
                        ? timeline.durationLabel
                        : `Te tomará ${timeline.durationLabel}`}
                    </p>
                  </div>
                  {!timeline.alreadyReached && timeline.monthsNeeded !== null && (
                    <div className="text-left min-[380px]:text-right shrink-0">
                      <p className="text-[10px] min-[360px]:text-[10.5px] font-bold text-[#6F5347]">Llegás en</p>
                      <p className="font-display font-bold text-xs min-[360px]:text-sm sm:text-base text-[#FF7F50] capitalize">
                        {timeline.estimatedCompletionLabel}
                      </p>
                    </div>
                  )}
                </div>

                {/* Compact Clara note */}
                <div className="rounded-2xl border-2 border-[#3D2C2E]/20 bg-[#FFFDF5] px-2.5 min-[360px]:px-3.5 py-2 min-[360px]:py-2.5">
                  <p className="text-[11px] min-[360px]:text-xs text-[#543E3F] leading-snug line-clamp-2">
                    <strong className="font-display text-[#3D2C2E]">Clara:</strong> {diag.headline}.{' '}
                    {diag.tip}
                  </p>
                </div>

                {/* Actions */}
                <div className="grid grid-cols-2 gap-1.5 min-[360px]:gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      const li = getGoalAmountsWithLinkedUsd(
                        goal,
                        activeSavingsGoals,
                        mepRate,
                        ratesData
                      );
                      setAddingToGoal(goal);
                      setAddTargetJarId(li.linkedGoals[0]?.id || '');
                      setAddAmountStr('');
                      setAddError(null);
                    }}
                    className="inline-flex items-center justify-center gap-1 min-[360px]:gap-1.5 rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] hover:bg-[#E8F5E9] px-2 min-[360px]:px-3 py-2 font-display font-bold text-[11px] min-[360px]:text-xs sm:text-sm text-[#3D2C2E] cursor-pointer min-h-[40px] sm:min-h-[42px] whitespace-nowrap"
                  >
                    <Wallet className="w-4 h-4 shrink-0" />
                    <span>Sumar ahorro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openSimulator(goal)}
                    className="inline-flex items-center justify-center gap-1 min-[360px]:gap-1.5 rounded-full border-2 border-[#3D2C2E] bg-[#FF9F43] hover:bg-[#FF8C24] px-2 min-[360px]:px-3 py-2 font-display font-bold text-[11px] min-[360px]:text-xs sm:text-sm text-[#FFFDF5] shadow-[0_2px_0_#3D2C2E] cursor-pointer min-h-[40px] sm:min-h-[42px] whitespace-nowrap"
                  >
                    <SlidersHorizontal className="w-4 h-4 shrink-0" />
                    <span>Simular</span>
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}

      {/* Modal: Elegir Plantilla / Crear o Editar Meta */}
      {modalOpen && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#3D2C2E]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={editingGoal ? 'Editar meta de proyección' : 'Nueva meta de proyección'}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModalOpen(false);
          }}
        >
          <div className="modal-card-vv w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl border-[3px] border-[#3D2C2E] bg-[#FFFDF5] p-4 sm:p-6 space-y-4 shadow-[0_10px_28px_rgba(61,44,46,0.28)]">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {!editingGoal && modalStep === 'form' && (
                  <button
                    type="button"
                    onClick={() => setModalStep('templates')}
                    aria-label="Volver a plantillas"
                    className="w-9 h-9 rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0] flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4 text-[#3D2C2E]" />
                  </button>
                )}
                <h2 className="font-display font-bold text-lg sm:text-2xl text-[#3D2C2E] truncate">
                  {editingGoal
                    ? `Editar: ${editingGoal.name}`
                    : modalStep === 'templates'
                    ? 'Elegí qué querés lograr'
                    : TEMPLATE_META[formTemplate].title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar modal"
                className="w-9 h-9 rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] hover:bg-[#FFF3B0] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#3D2C2E]" />
              </button>
            </div>

            {modalStep === 'templates' && !editingGoal ? (
              <div className="grid grid-cols-1 gap-3">
                {(
                  [
                    { key: 'monoambiente', Icon: IconMonoambiente },
                    { key: 'jubilacion', Icon: IconJubilacion },
                    { key: 'personalizada', Icon: IconMetaCustom },
                  ] as const
                ).map(({ key, Icon }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      resetFormForTemplate(key);
                      setModalStep('form');
                    }}
                    className={`rounded-3xl border-[2.5px] border-[#3D2C2E] p-3 min-[360px]:p-4 text-left flex items-center gap-2.5 min-[360px]:gap-3.5 shadow-[0_3px_0_#3D2C2E] active:translate-y-0.5 active:shadow-[0_1px_0_#3D2C2E] transition-all cursor-pointer ${TEMPLATE_META[key].bgClass}`}
                  >
                    <Icon className="w-20 h-20 shrink-0" />
                    <div className="min-w-0 space-y-0.5 min-[360px]:space-y-1">
                      <p className="font-display font-bold text-sm min-[360px]:text-base text-[#3D2C2E] leading-tight">
                        {TEMPLATE_META[key].title}
                      </p>
                      <p className="text-xs text-[#543E3F] leading-snug">
                        {TEMPLATE_META[key].subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <form onSubmit={handleSaveForm} className="space-y-4">
                {formError && (
                  <div className="rounded-2xl border-2 border-[#3D2C2E] bg-[#FAD3CB] px-3 py-2 text-xs font-bold text-[#3D2C2E]">
                    {formError}
                  </div>
                )}

                {/* Nombre + ícono */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block text-xs font-display font-bold text-[#3D2C2E]">
                      Nombre de la meta
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Ej: Mi monoambiente en Palermo"
                      className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3.5 py-2.5 text-sm font-semibold text-[#3D2C2E]"
                    />
                  </div>
                  <div className="space-y-1">
                    {formLinkedGoalIds.length > 0 ? (
                      <>
                        <span className="block text-xs font-display font-bold text-[#3D2C2E]">
                          Ya ahorrado (desde tu frasco)
                        </span>
                        <div className="w-full rounded-2xl border-2 border-[#3C6E29]/45 bg-[#E8F5E9] px-3 py-2 text-sm font-numeric font-bold text-[#3C6E29]">
                          <span>{fmtArsShort(formLinkedSavedUsd * mepRate)}</span>
                          <span className="block text-[10.5px] font-semibold text-[#5B7553]">
                            ≈ {fmtUsdShort(formLinkedSavedUsd)}
                            {resolvedFormTargetAmount > 0 && (
                              <>
                                {' · '}
                                {formatProgressPctEs(
                                  computeProgressPct(
                                    formLinkedSavedUsd,
                                    resolvedFormCurrency === 'USD'
                                      ? resolvedFormTargetAmount
                                      : resolvedFormTargetAmount / mepRate
                                  )
                                )}{' '}
                                realizado
                              </>
                            )}
                          </span>
                        </div>
                        <p className="text-[10px] font-semibold text-[#5B7553]">
                          Se toma directo del frasco, sin duplicar.
                        </p>
                      </>
                    ) : (
                      <>
                        <label className="block text-xs font-display font-bold text-[#3D2C2E]">
                          Ahorro ya acumulado ({resolvedFormCurrency})
                        </label>
                        <input
                          type="number"
                          min={0}
                          step="any"
                          value={formSaved}
                          onChange={(e) => setFormSaved(e.target.value)}
                          className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2.5 text-sm font-numeric font-bold text-[#3D2C2E]"
                        />
                      </>
                    )}
                  </div>
                </div>

                {/* Vincular frasquitos y metas de Mercado Pago */}
                {activeSavingsGoals.length > 0 && (
                  <div className="rounded-3xl border-2 border-[#3D2C2E]/25 bg-[#E8F5E9]/65 p-3.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-display font-bold text-xs sm:text-sm text-[#3D2C2E]">
                          Usar frasquitos / metas de Mercado Pago
                        </p>
                        <p className="text-[11px] font-semibold text-[#5B7553]">
                          Se usa solo el saldo real de lo que elijas, sin contarse dos veces.
                        </p>
                      </div>
                      {formLinkedGoalIds.length > 0 && (
                        <span className="rounded-full border border-[#3D2C2E]/25 bg-[#FFFDF5] px-2.5 py-0.5 text-[11px] font-numeric font-bold text-[#3C6E29]">
                          {fmtArsShort(formLinkedSavedUsd * mepRate)} · {fmtUsdShort(formLinkedSavedUsd)}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto pr-0.5">
                      {activeSavingsGoals.map((g) => {
                        const checked = formLinkedGoalIds.includes(g.id);
                        const meta = parseGoalMeta(g.description);
                        const usedBy = usedJarToProjection.get(g.id);
                        const usedByOther =
                          usedBy && (!editingGoal || usedBy.projectionId !== editingGoal.id)
                            ? usedBy.projectionName
                            : null;
                        const jarUsd = convertTxAmountToMepUsd(
                          Math.max(0, g.savedAmount),
                          g.currency,
                          mepRate,
                          ratesData
                        );
                        return (
                          <label
                            key={g.id}
                            className={`flex items-center gap-2 rounded-2xl border-2 px-2.5 py-1.5 cursor-pointer transition-colors ${
                              checked
                                ? 'border-[#3D2C2E] bg-[#FFFDF5] shadow-[0_2px_0_#3D2C2E]'
                                : 'border-[#3D2C2E]/15 bg-[#FFFDF5]/70 hover:bg-[#FFFDF5]'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setFormLinkedTouched(true);
                                setFormLinkedGoalIds((prev) =>
                                  prev.includes(g.id)
                                    ? prev.filter((id) => id !== g.id)
                                    : [...prev, g.id]
                                );
                              }}
                              className="w-4 h-4 accent-[#3C6E29] shrink-0"
                            />
                            <IllustrationImg
                              src={resolveGoalIllustrationSrc(g)}
                              alt=""
                              className="w-8 h-8 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-display font-bold text-[#3D2C2E] truncate">
                                {g.name}
                              </p>
                              <p className="text-[10px] font-numeric font-semibold text-[#5B7553] truncate">
                                {formatMoney(g.savedAmount, g.currency)}
                                {g.currency !== 'USD' && jarUsd > 0
                                  ? ` (≈ ${fmtUsdShort(jarUsd)})`
                                  : g.currency === 'USD' && g.savedAmount > 0
                                  ? ` (≈ ${fmtArsShort(g.savedAmount * mepRate)})`
                                  : ''}
                                {meta.isMercadoPago ? ' · MP' : ''}
                              </p>
                              {usedByOther && (
                                <p className="text-[9.5px] font-bold text-[#A53B28] truncate">
                                  Ya está en &ldquo;{usedByOther}&rdquo;
                                </p>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Template 1: Monoambiente */}
                {formTemplate === 'monoambiente' && (
                  <div className="rounded-3xl border-2 border-[#3D2C2E] bg-[#FFF3B0]/55 p-3.5 sm:p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-display font-bold text-sm text-[#3D2C2E]">
                        Gastos para entrar al monoambiente
                      </p>
                      <div className="flex gap-1">
                        {(['CABA', 'GBA', 'Interior'] as const).map((z) => (
                          <button
                            key={z}
                            type="button"
                            onClick={() => setMonoDetails((d) => ({ ...d, zone: z }))}
                            className={`px-2.5 py-1 rounded-full border-2 text-xs font-display font-bold cursor-pointer ${
                              monoDetails.zone === z
                                ? 'border-[#3D2C2E] bg-[#FF7F50] text-[#FFFDF5]'
                                : 'border-[#3D2C2E]/25 bg-[#FFFDF5] text-[#3D2C2E]'
                            }`}
                          >
                            {z}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          1 mes de adelanto ({monoDetails.monthlyRentCurrency})
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={monoDetails.monthlyRentAmount}
                            onChange={(e) =>
                              setMonoDetails((d) => ({
                                ...d,
                                monthlyRentAmount: Number(e.target.value) || 0,
                              }))
                            }
                            className="flex-1 min-w-0 rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                          />
                          <select
                            value={monoDetails.monthlyRentCurrency}
                            onChange={(e) =>
                              setMonoDetails((d) => ({
                                ...d,
                                monthlyRentCurrency: e.target.value as 'USD' | 'ARS',
                              }))
                            }
                            className="rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2 py-1.5 text-xs font-bold"
                          >
                            <option value="USD">USD</option>
                            <option value="ARS">ARS</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          1 mes de depósito (en USD)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={monoDetails.depositUsd}
                          onChange={(e) =>
                            setMonoDetails((d) => ({
                              ...d,
                              depositUsd: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                        <p className="text-[10px] font-numeric font-semibold text-[#6F5347]">
                          ≈ {fmtArsShort((monoDetails.depositUsd || 0) * mepRate)} ARS
                        </p>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          Seguro de caución / garantía ({monoDetails.caucionCurrency})
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            min={0}
                            value={monoDetails.caucionAmount}
                            onChange={(e) =>
                              setMonoDetails((d) => ({
                                ...d,
                                caucionAmount: Number(e.target.value) || 0,
                              }))
                            }
                            className="flex-1 min-w-0 rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                          />
                          <select
                            value={monoDetails.caucionCurrency}
                            onChange={(e) =>
                              setMonoDetails((d) => ({
                                ...d,
                                caucionCurrency: e.target.value as 'USD' | 'ARS',
                              }))
                            }
                            className="rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2 py-1.5 text-xs font-bold"
                          >
                            <option value="ARS">ARS</option>
                            <option value="USD">USD</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          Flete / mudanza (ARS)
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={monoDetails.movingCostArs}
                          onChange={(e) =>
                            setMonoDetails((d) => ({
                              ...d,
                              movingCostArs: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                      </div>

                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          Equipamiento básico inicial (heladera, cama, cortinas, bazar) en ARS
                        </label>
                        <input
                          type="number"
                          min={0}
                          value={monoDetails.basicEquipmentArs}
                          onChange={(e) =>
                            setMonoDetails((d) => ({
                              ...d,
                              basicEquipmentArs: Number(e.target.value) || 0,
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                      </div>
                    </div>

                    <div className="rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-display font-bold text-sm text-[#3D2C2E]">
                        Total para entrar
                      </span>
                      <div className="text-right">
                        <p className="font-numeric font-bold text-lg text-[#FF7F50]">
                          {fmtArsShort(monoCalc.totalArs)}
                        </p>
                        <p className="text-[11px] font-semibold text-[#6F5347]">
                          ≈ {fmtUsdShort(monoCalc.totalUsd)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Template 2: Jubilación Argentina */}
                {formTemplate === 'jubilacion' && (
                  <div className="rounded-3xl border-2 border-[#3D2C2E] bg-[#FFEBCC]/75 p-3.5 sm:p-4 space-y-3">
                    <p className="font-display font-bold text-sm text-[#3D2C2E]">
                      ¿Cómo te imaginás tu retiro?
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">Edad actual</label>
                        <input
                          type="number"
                          min={18}
                          max={90}
                          value={jubDetails.currentAge}
                          onChange={(e) =>
                            setJubDetails((d) => ({
                              ...d,
                              currentAge: Math.max(18, Number(e.target.value) || 18),
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">Edad de retiro</label>
                        <input
                          type="number"
                          min={30}
                          max={95}
                          value={jubDetails.retirementAge}
                          onChange={(e) =>
                            setJubDetails((d) => ({
                              ...d,
                              retirementAge: Math.max(30, Number(e.target.value) || 60),
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                      </div>
                      <div className="col-span-2 sm:col-span-1 space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          Ingreso deseado / mes (USD)
                        </label>
                        <input
                          type="number"
                          min={100}
                          step={50}
                          value={jubDetails.desiredMonthlyIncomeUsd}
                          onChange={(e) =>
                            setJubDetails((d) => ({
                              ...d,
                              desiredMonthlyIncomeUsd: Math.max(0, Number(e.target.value) || 0),
                            }))
                          }
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2.5 py-1.5 text-sm font-numeric font-bold"
                        />
                        <p className="text-[10px] font-numeric font-semibold text-[#6F5347]">
                          ≈ {fmtArsShort((jubDetails.desiredMonthlyIncomeUsd || 0) * mepRate)}/mes
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border-2 border-[#3D2C2E]/25 bg-[#FFFDF5] px-3 py-2">
                      <label className="inline-flex items-center gap-2 text-xs font-bold text-[#3D2C2E] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={jubDetails.hasAnsesContributions}
                          onChange={(e) =>
                            setJubDetails((d) => ({
                              ...d,
                              hasAnsesContributions: e.target.checked,
                            }))
                          }
                          className="w-4 h-4 accent-[#FF7F50]"
                        />
                        <span>Cuento con aportes ANSES (estimar haber mínimo)</span>
                      </label>
                      {jubDetails.hasAnsesContributions && (
                        <div className="inline-flex items-center gap-1.5">
                          <span className="text-[11px] font-bold text-[#6F5347]">Haber est. US$</span>
                          <input
                            type="number"
                            min={0}
                            step={10}
                            value={jubDetails.estimatedAnsesUsd}
                            onChange={(e) =>
                              setJubDetails((d) => ({
                                ...d,
                                estimatedAnsesUsd: Math.max(0, Number(e.target.value) || 0),
                              }))
                            }
                            className="w-20 rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-2 py-0.5 text-xs font-numeric font-bold"
                          />
                          <span className="text-[10px] font-numeric font-semibold text-[#6F5347]">
                            ≈ {fmtArsShort((jubDetails.estimatedAnsesUsd || 0) * mepRate)}
                          </span>
                        </div>
                      )}
                    </div>

                    <div className="rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3.5 py-2.5 grid grid-cols-2 gap-2">
                      <div>
                        <p className="text-[11px] font-bold text-[#6F5347]">Te falta cubrir por mes</p>
                        <p className="font-numeric font-bold text-base text-[#3D2C2E]">
                          {fmtArsShort(jubCalc.monthlyGapUsd * mepRate)}/mes
                        </p>
                        <p className="text-[10.5px] font-numeric font-semibold text-[#6F5347]">
                          ≈ {fmtUsdShort(jubCalc.monthlyGapUsd)}/mes · En {jubCalc.yearsToRetirement} años ({jubCalc.retirementPeriodLabel})
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="text-[11px] font-bold text-[#6F5347]">Meta estimada</p>
                        <p className="font-numeric font-bold text-lg text-[#FF7F50]">
                          {fmtArsShort(jubCalc.requiredCapitalArs)}
                        </p>
                        <p className="text-[10.5px] font-semibold text-[#6F5347]">
                          ≈ {fmtUsdShort(jubCalc.requiredCapitalUsd)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Template 3: Fondo de Emergencia */}
                {formTemplate === 'fondo_emergencia' && (
                  <div className="rounded-3xl border-2 border-[#3D2C2E] bg-[#E8F5E9]/85 p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <label className="font-display font-bold text-sm text-[#3D2C2E]">
                        Meses de cobertura: {emDetails.monthsCoverage} meses
                      </label>
                      <span className="text-xs font-semibold text-[#3C6E29]">
                        Egreso prom: {fmtArsShort((formAvgExpenseUsd > 0 ? formAvgExpenseUsd : 300) * mepRate)}/mes (≈ {fmtUsdShort(formAvgExpenseUsd > 0 ? formAvgExpenseUsd : 300)})
                      </span>
                    </div>
                    <input
                      type="range"
                      min={3}
                      max={12}
                      step={1}
                      value={emDetails.monthsCoverage}
                      onChange={(e) =>
                        setEmDetails({ monthsCoverage: Number(e.target.value) })
                      }
                      className="kawaii-slider"
                    />
                    <div className="flex justify-between text-[11px] font-bold text-[#5B7553]">
                      <span>3 meses</span>
                      <span>6 meses (recomendado)</span>
                      <span>12 meses</span>
                    </div>
                    <div className="rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3.5 py-2.5 flex items-center justify-between">
                      <span className="font-display font-bold text-sm text-[#3D2C2E]">
                        Meta automática ({emDetails.monthsCoverage}× egresos)
                      </span>
                      <div className="text-right">
                        <p className="font-numeric font-bold text-lg text-[#3C6E29]">
                          {fmtArsShort(emergencyCalcUsd * mepRate)}
                        </p>
                        <p className="text-[11px] font-semibold text-[#6F5347]">
                          ≈ {fmtUsdShort(emergencyCalcUsd)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Template 4: Meta Personalizada */}
                {formTemplate === 'personalizada' && (
                  <div className="rounded-3xl border-2 border-[#3D2C2E] bg-[#FCE7F3]/65 p-3.5 sm:p-4 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">Moneda</label>
                        <select
                          value={formCurrency}
                          onChange={(e) => setFormCurrency(e.target.value as 'ARS' | 'USD')}
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-sm font-bold"
                        >
                          <option value="ARS">Pesos (ARS)</option>
                          <option value="USD">Dólares (USD)</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <label className="text-[11px] font-bold text-[#543E3F]">
                          Monto objetivo ({formCurrency})
                        </label>
                        <input
                          type="number"
                          min={1}
                          step="any"
                          value={formTarget}
                          onChange={(e) => setFormTarget(e.target.value)}
                          placeholder={formCurrency === 'ARS' ? 'Ej: 3000000' : 'Ej: 2500'}
                          className="w-full rounded-xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-sm font-numeric font-bold"
                        />
                        {(() => {
                          const typed = Number(formTarget.replace(',', '.'));
                          if (!Number.isFinite(typed) || typed <= 0) return null;
                          return (
                            <p className="text-[10.5px] font-numeric font-semibold text-[#6F5347]">
                              {formCurrency === 'ARS'
                                ? `≈ ${fmtUsdShort(typed / mepRate)} MEP`
                                : `≈ ${fmtArsShort(typed * mepRate)} ARS`}
                            </p>
                          );
                        })()}
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold text-[#543E3F]">Elegí tu sticker kawaii</p>
                      <div className="grid grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-5 gap-1.5 sm:gap-2">
                        {PROYECCION_ICON_OPTIONS.map((opt) => (
                          <button
                            key={opt.key}
                            type="button"
                            onClick={() => setFormIcon(opt.key)}
                            className={`rounded-2xl border-2 p-2 flex flex-col items-center gap-1 cursor-pointer transition-all ${
                              formIcon === opt.key
                                ? 'border-[#3D2C2E] bg-[#FFF3B0] shadow-[0_2px_0_#3D2C2E]'
                                : 'border-[#3D2C2E]/20 bg-[#FFFDF5] hover:border-[#3D2C2E]/60'
                            }`}
                          >
                            <ProyeccionGoalIcon iconKey={opt.key} className="w-12 h-12" />
                            <span className="text-[10px] font-display font-bold text-[#3D2C2E] truncate max-w-full">
                              {opt.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Opciones avanzadas colapsadas para mantener el formulario simple */}
                <div className="rounded-2xl border-2 border-[#3D2C2E]/15 bg-[#FFFDF5]">
                  <button
                    type="button"
                    onClick={() => setShowAdvancedForm((v) => !v)}
                    aria-expanded={showAdvancedForm}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 text-xs font-display font-bold text-[#6F5347] hover:text-[#3D2C2E] cursor-pointer"
                  >
                    <span>Más opciones (inversión, meses y notas)</span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform ${showAdvancedForm ? 'rotate-180' : ''}`}
                    />
                  </button>

                  {showAdvancedForm && (
                    <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-[#3D2C2E]/10">
                      <div className="space-y-2">
                        <p className="text-xs font-display font-bold text-[#3D2C2E]">
                          ¿Pensás invertir este ahorro?
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          {RETURN_PRESETS.map((preset) => (
                            <button
                              key={preset.pct}
                              type="button"
                              onClick={() => setFormAnnualReturn(preset.pct)}
                              className={`rounded-2xl border-2 px-3 py-2 text-left cursor-pointer transition-colors ${
                                formAnnualReturn === preset.pct
                                  ? 'border-[#3D2C2E] bg-[#FF9F43] text-[#FFFDF5]'
                                  : 'border-[#3D2C2E]/25 bg-[#FFFDF5] text-[#3D2C2E] hover:bg-[#FFF3B0]/60'
                              }`}
                            >
                              <p className="font-display font-bold text-xs sm:text-sm">{preset.label}</p>
                              <p
                                className={`text-[10.5px] ${
                                  formAnnualReturn === preset.pct ? 'text-[#FFFDF5]/90' : 'text-[#6F5347]'
                                }`}
                              >
                                {preset.desc}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs font-display font-bold text-[#3D2C2E]">
                            ¿De dónde tomar tu ahorro mensual?
                          </label>
                          <select
                            value={formPeriod}
                            onChange={(e) => setFormPeriod(Number(e.target.value) as 0 | 3 | 6 | 12)}
                            className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-sm font-bold"
                          >
                            <option value={3}>Últimos 3 meses</option>
                            <option value={6}>Últimos 6 meses</option>
                            <option value={12}>Últimos 12 meses</option>
                            <option value={0}>Elegir monto manual (US$)</option>
                          </select>
                        </div>
                        {formPeriod === 0 && (
                          <div className="space-y-1">
                            <label className="text-xs font-display font-bold text-[#3D2C2E]">
                              Ahorro mensual manual (US$)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={10}
                              value={formManualUsd}
                              onChange={(e) => setFormManualUsd(e.target.value)}
                              className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-sm font-numeric font-bold"
                            />
                            <p className="text-[10.5px] font-numeric font-semibold text-[#6F5347]">
                              ≈ {fmtArsShort(Math.max(0, Number(formManualUsd.replace(',', '.')) || 0) * mepRate)}/mes
                            </p>
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <label className="text-xs font-display font-bold text-[#3D2C2E]">
                          Notas (opcional)
                        </label>
                        <input
                          type="text"
                          maxLength={300}
                          value={formNotes}
                          onChange={(e) => setFormNotes(e.target.value)}
                          placeholder="Ej: Priorizar zona cerca del subte..."
                          className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-sm"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Live preview */}
                <div className="rounded-2xl border-2 border-[#3D2C2E] bg-[#FFF3B0] px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-display font-bold text-[#6F5347]">
                      Estimación con {fmtArsShort(formPreviewTimeline.monthlyUsd * mepRate)}/mes (≈ {fmtUsdShort(formPreviewTimeline.monthlyUsd)}/mes) al {formAnnualReturn}% anual
                    </p>
                    <p className="font-display font-bold text-base sm:text-lg text-[#3D2C2E]">
                      {formPreviewTimeline.timeline.alreadyReached
                        ? '¡Meta alcanzada!'
                        : formPreviewTimeline.timeline.monthsNeeded === null
                        ? formPreviewTimeline.timeline.durationLabel
                        : `Te tomará ${formPreviewTimeline.timeline.durationLabel}`}
                    </p>
                  </div>
                  {!formPreviewTimeline.timeline.alreadyReached &&
                    formPreviewTimeline.timeline.monthsNeeded !== null && (
                      <span className="rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-1 font-display font-bold text-xs text-[#FF7F50] capitalize">
                        {formPreviewTimeline.timeline.estimatedCompletionLabel}
                      </span>
                    )}
                </div>

                <div className="modal-footer-sticky-proy flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] px-4 py-2.5 font-display font-bold text-sm text-[#3D2C2E] cursor-pointer min-h-[44px]"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="rounded-full border-[2.5px] border-[#3D2C2E] bg-[#FF9F43] hover:bg-[#FF8C24] px-5 py-2.5 font-display font-bold text-sm text-[#FFFDF5] shadow-[0_3px_0_#3D2C2E] cursor-pointer disabled:opacity-60 min-h-[44px]"
                  >
                    {busy ? 'Guardando...' : editingGoal ? 'Guardar cambios' : 'Crear meta'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal: Detalle + Simulador "¿Qué pasa si...?" + Diagnóstico de Clara */}
      {detailGoal && detailMetrics && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#3D2C2E]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Simulador de ${detailGoal.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailGoalId(null);
          }}
        >
          <div className="modal-card-vv w-full max-w-2xl overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl border-[3px] border-[#3D2C2E] bg-[#FFFDF5] p-4 sm:p-6 space-y-4 shadow-[0_10px_28px_rgba(61,44,46,0.28)]">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <ProyeccionGoalIcon iconKey={detailGoal.iconKey} className="w-16 h-16 sm:w-20 sm:h-20 shrink-0" />
                <div className="min-w-0">
                  <span className="inline-block rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0] px-2.5 py-0.5 text-[10px] font-display font-bold text-[#3D2C2E]">
                    Simulador "¿Qué pasa si...?"
                  </span>
                  <h2 className="font-display font-bold text-lg sm:text-2xl text-[#3D2C2E] truncate">
                    {detailGoal.name}
                  </h2>
                  <p className="text-xs font-semibold text-[#6F5347]">
                    {fmtArsShort(detailMetrics.savedUsd * mepRate)} de {fmtArsShort(detailMetrics.targetUsd * mepRate)} · ≈ {fmtUsdShort(detailMetrics.savedUsd)} de {fmtUsdShort(detailMetrics.targetUsd)} ({formatProgressPctEs(detailMetrics.progressPct)} realizado)
                  </p>
                  {detailMetrics.linkedGoals.length > 0 && (
                    <p className="text-[11px] font-semibold text-[#3C6E29] truncate">
                      Basado en tu frasco: {detailMetrics.linkedGoals.map((g) => g.name).join(', ')} (sin duplicar)
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailGoalId(null)}
                aria-label="Cerrar simulador"
                className="w-9 h-9 rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] hover:bg-[#FFF3B0] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#3D2C2E]" />
              </button>
            </div>

            {/* Baseline vs Simulated */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border-2 border-[#3D2C2E]/30 bg-[#FFFDF5] p-3 space-y-0.5">
                <p className="text-[11px] font-display font-bold text-[#6F5347]">Hoy (real)</p>
                <p className="font-display font-bold text-base sm:text-lg text-[#3D2C2E] leading-tight">
                  {detailMetrics.sim.baseline.alreadyReached
                    ? '¡Alcanzada!'
                    : detailMetrics.sim.baseline.durationLabel}
                </p>
                <p className="text-xs font-semibold text-[#6F5347] capitalize">
                  {detailMetrics.sim.baseline.estimatedCompletionLabel}
                </p>
                <p className="text-[11px] font-numeric font-bold text-[#6F5347]">
                  {fmtArsShort(detailMetrics.monthlyUsd * mepRate)}/mes (≈ {fmtUsdShort(detailMetrics.monthlyUsd)}/mes) · {detailGoal.annualReturnPct}% anual
                </p>
              </div>

              <div className="rounded-2xl border-[2.5px] border-[#3D2C2E] bg-[#FFF3B0] p-3 space-y-0.5">
                <p className="text-[11px] font-display font-bold text-[#3D2C2E] inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-[#FF7F50]" />
                  <span>Simulado</span>
                </p>
                <p className="font-display font-bold text-base sm:text-lg text-[#3D2C2E] leading-tight">
                  {detailMetrics.sim.simulated.alreadyReached
                    ? '¡Alcanzada!'
                    : detailMetrics.sim.simulated.durationLabel}
                </p>
                <p className="text-xs font-bold text-[#FF7F50] capitalize">
                  {detailMetrics.sim.simulated.estimatedCompletionLabel}
                </p>
                <p className="text-[11px] font-numeric font-bold text-[#3D2C2E]">
                  {fmtArsShort(detailMetrics.sim.simulatedMonthlyUsd * mepRate)}/mes (≈ {fmtUsdShort(detailMetrics.sim.simulatedMonthlyUsd)}/mes) · {simAnnualRate}% anual
                </p>
              </div>
            </div>

            {/* Badge "¡Ahorrás X meses de espera!" */}
            {detailMetrics.sim.monthsSaved !== null && detailMetrics.sim.monthsSaved > 0 && (
              <div className="rounded-2xl border-[2.5px] border-[#3D2C2E] bg-[#FF7F50] text-[#FFFDF5] px-4 py-2.5 flex items-center justify-between gap-2 shadow-[0_3px_0_#3D2C2E]">
                <span className="font-display font-bold text-sm sm:text-base inline-flex items-center gap-2">
                  <TrendingUp className="w-5 h-5" />
                  <span>
                    ¡Ahorrás {detailMetrics.sim.monthsSaved}{' '}
                    {detailMetrics.sim.monthsSaved === 1 ? 'mes' : 'meses'} de espera!
                  </span>
                </span>
                {simAnnualRate !== detailGoal.annualReturnPct && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await onUpdateProjection(detailGoal.id, { annualReturnPct: simAnnualRate });
                      setFeedback({
                        ok: true,
                        msg: `Actualizamos la tasa de "${detailGoal.name}" a ${simAnnualRate}% anual.`,
                      });
                    }}
                    className="rounded-full border-2 border-[#3D2C2E] bg-[#FFF3B0] text-[#3D2C2E] px-3 py-1 font-display font-bold text-[11px] cursor-pointer shrink-0"
                  >
                    Aplicar tasa
                  </button>
                )}
              </div>
            )}

            {/* 3 Kawaii Sliders */}
            <div className="rounded-3xl border-2 border-[#3D2C2E] bg-[#FFFDF5] p-4 space-y-4">
              {/* Slider 1 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs sm:text-sm font-display font-bold text-[#3D2C2E]">
                    1. ¿Si ahorro {fmtArsShort(simExtraArs)} más por mes?
                  </label>
                  <span className="font-numeric font-bold text-xs text-[#FF7F50]">
                    +{fmtUsdShort(simExtraArs / mepRate)}/mes
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={maxExtraSliderArs}
                  step={25000}
                  value={simExtraArs}
                  onChange={(e) => setSimExtraArs(Number(e.target.value))}
                  className="kawaii-slider"
                />
              </div>

              {/* Slider 2 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs sm:text-sm font-display font-bold text-[#3D2C2E]">
                    2. ¿Si reduzco mis gastos variables un {simCutPct}%?
                  </label>
                  <span className="font-numeric font-bold text-xs text-[#3C6E29]">
                    +{fmtArsShort(((detailMetrics.avgExpenseUsd * simCutPct) / 100) * mepRate)}/mes (≈ {fmtUsdShort((detailMetrics.avgExpenseUsd * simCutPct) / 100)})
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={50}
                  step={1}
                  value={simCutPct}
                  onChange={(e) => setSimCutPct(Number(e.target.value))}
                  className="kawaii-slider"
                />
                <p className="text-[11px] font-semibold text-[#6F5347]">
                  Equivale a liberar {fmtArsShort(((detailMetrics.avgExpenseUsd * simCutPct) / 100) * mepRate)} de tus egresos promedio mensuales.
                </p>
              </div>

              {/* Slider 3 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs sm:text-sm font-display font-bold text-[#3D2C2E]">
                    3. ¿Si invierto al {simAnnualRate}% anual en dólares?
                  </label>
                </div>
                <input
                  type="range"
                  min={0}
                  max={15}
                  step={0.5}
                  value={simAnnualRate}
                  onChange={(e) => setSimAnnualRate(Number(e.target.value))}
                  className="kawaii-slider"
                />
                <div className="flex flex-wrap gap-1.5 pt-0.5">
                  {RETURN_PRESETS.map((p) => (
                    <button
                      key={p.pct}
                      type="button"
                      onClick={() => setSimAnnualRate(p.pct)}
                      className={`px-2.5 py-0.5 rounded-full border text-[11px] font-display font-bold cursor-pointer ${
                        simAnnualRate === p.pct
                          ? 'border-[#3D2C2E] bg-[#FFF3B0] text-[#3D2C2E]'
                          : 'border-[#3D2C2E]/25 bg-[#FFFDF5] text-[#6F5347]'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Bloque de diagnóstico de Clara */}
            <div className="rounded-3xl border-[2.5px] border-[#3D2C2E] bg-[#FFF3B0]/70 p-4 space-y-3">
              <div className="space-y-1.5">
                <p className="font-display font-bold text-base text-[#3D2C2E] leading-tight">
                  {detailMetrics.diagnostic.headline}
                </p>
                <p className="text-xs sm:text-sm text-[#4D383A] leading-relaxed">
                  {detailMetrics.diagnostic.body}
                </p>
                <p className="text-xs font-semibold text-[#6F5347] leading-relaxed">
                  Tip de Clara: {detailMetrics.diagnostic.tip}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const linkedGoalsSummary =
                    detailMetrics.linkedGoals.length > 0
                      ? detailMetrics.linkedGoals
                          .map((g) => `${g.name} (${formatMoney(g.savedAmount, g.currency)})`)
                          .join(', ')
                      : undefined;
                  const prompt = buildClaraChatPromptForGoal({
                    goal: detailGoal,
                    targetUsd: detailMetrics.targetUsd,
                    savedUsd: detailMetrics.savedUsd,
                    monthlyUsd: detailMetrics.monthlyUsd,
                    mepRate,
                    timeline: detailMetrics.sim.baseline,
                    extraMonthlyArs: simExtraArs,
                    variableExpenseCutPct: simCutPct,
                    simulatedAnnualRatePct: simAnnualRate,
                    linkedGoalsSummary,
                  });
                  setDetailGoalId(null);
                  onAskClara(prompt);
                }}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full border-[2.5px] border-[#3D2C2E] bg-[#FF7F50] hover:bg-[#FF6B35] text-[#FFFDF5] px-4 py-2.5 font-display font-bold text-sm shadow-[0_3px_0_#3D2C2E] cursor-pointer min-h-[46px]"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Charlar esta meta con Clara</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick "+ Sumar ahorro" Modal */}
      {addingToGoal && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#3D2C2E]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`Sumar ahorro a ${addingToGoal.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setAddingToGoal(null);
          }}
        >
          <form
            onSubmit={handleAddSavingSubmit}
            className="modal-card-vv w-full max-w-sm overflow-y-auto overscroll-contain rounded-t-3xl sm:rounded-3xl border-[3px] border-[#3D2C2E] bg-[#FFFDF5] p-5 space-y-3.5 shadow-[0_10px_28px_rgba(61,44,46,0.28)]"
          >
            <div className="flex items-center gap-3">
              <ProyeccionGoalIcon iconKey={addingToGoal.iconKey} className="w-14 h-14 shrink-0" />
              <div className="min-w-0">
                <h3 className="font-display font-bold text-lg text-[#3D2C2E] truncate">
                  Sumar ahorro
                </h3>
                <p className="text-xs font-semibold text-[#6F5347] truncate">{addingToGoal.name}</p>
              </div>
            </div>

            {addError && (
              <div className="rounded-xl border-2 border-[#3D2C2E] bg-[#FAD3CB] px-3 py-1.5 text-xs font-bold">
                {addError}
              </div>
            )}

            {(() => {
              const linkedInfo = getGoalAmountsWithLinkedUsd(
                addingToGoal,
                activeSavingsGoals,
                mepRate,
                ratesData
              );
              const useJar = linkedInfo.linkedGoals.length > 0 && Boolean(onContributeGoal);
              const activeJar = useJar
                ? linkedInfo.linkedGoals.find((g) => g.id === addTargetJarId) ||
                  linkedInfo.linkedGoals[0]
                : null;
              const targetCurrency = activeJar ? activeJar.currency : addingToGoal.currency;
              return (
                <div className="space-y-2.5">
                  {useJar && linkedInfo.linkedGoals.length > 1 && (
                    <div className="space-y-1">
                      <label className="text-xs font-display font-bold text-[#3D2C2E]">
                        ¿A qué frasquito querés sumarlo?
                      </label>
                      <select
                        value={activeJar?.id || ''}
                        onChange={(e) => setAddTargetJarId(e.target.value)}
                        className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2 text-xs font-bold text-[#3D2C2E]"
                      >
                        {linkedInfo.linkedGoals.map((g) => (
                          <option key={g.id} value={g.id}>
                            {g.name} ({formatMoney(g.savedAmount, g.currency)})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="space-y-1">
                    <label className="text-xs font-display font-bold text-[#3D2C2E]">
                      {activeJar
                        ? `¿Cuánto querés sumar a "${activeJar.name}" (${targetCurrency})?`
                        : `¿Cuánto querés sumar (${targetCurrency})?`}
                    </label>
                    <input
                      type="number"
                      inputMode="decimal"
                      min={0.01}
                      step="any"
                      value={addAmountStr}
                      onChange={(e) => setAddAmountStr(e.target.value)}
                      placeholder={targetCurrency === 'USD' ? 'Ej: 150' : 'Ej: 100000'}
                      className="w-full rounded-2xl border-2 border-[#3D2C2E] bg-[#FFFDF5] px-3 py-2.5 font-numeric font-bold text-base text-[#3D2C2E]"
                    />
                    {(() => {
                      const typed = Number(addAmountStr.replace(',', '.'));
                      if (!Number.isFinite(typed) || typed <= 0) return null;
                      return (
                        <p className="text-[10.5px] font-numeric font-semibold text-[#6F5347]">
                          {targetCurrency === 'USD'
                            ? `≈ ${fmtArsShort(typed * mepRate)} ARS`
                            : `≈ ${fmtUsdShort(typed / mepRate)}`}
                        </p>
                      );
                    })()}
                    <p className="text-[11px] font-semibold text-[#3C6E29]">
                      {activeJar
                        ? `Hoy en el frasco: ${formatMoney(activeJar.savedAmount, activeJar.currency)} · Se actualiza en ambos lados sin duplicar.`
                        : `Acumulado hoy: ${formatMoney(addingToGoal.savedAmount, addingToGoal.currency)}`}
                    </p>
                  </div>
                </div>
              );
            })()}

            <div className="modal-footer-sticky-proy flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setAddingToGoal(null)}
                className="rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] px-4 py-2 font-display font-bold text-xs cursor-pointer min-h-[40px]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="rounded-full border-2 border-[#3D2C2E] bg-[#FF9F43] hover:bg-[#FF8C24] text-[#FFFDF5] px-4 py-2 font-display font-bold text-xs shadow-[0_2px_0_#3D2C2E] cursor-pointer disabled:opacity-60 min-h-[40px]"
              >
                {busy ? 'Guardando...' : 'Sumar ahora'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete confirmation modal (sin window.confirm) */}
      {confirmDeleteGoal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#3D2C2E]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setConfirmDeleteGoal(null);
          }}
        >
          <div className="w-full max-w-sm rounded-3xl border-[3px] border-[#3D2C2E] bg-[#FFFDF5] p-5 space-y-3.5 text-center shadow-[0_10px_28px_rgba(61,44,46,0.28)]">
            <ProyeccionGoalIcon iconKey={confirmDeleteGoal.iconKey} className="w-16 h-16 mx-auto" />
            <h3 className="font-display font-bold text-lg text-[#3D2C2E]">
              ¿Eliminar "{confirmDeleteGoal.name}"?
            </h3>
            <p className="text-xs text-[#6F5347]">
              No afecta tus ingresos, egresos ni tus frasquitos de ahorro.
            </p>
            <div className="flex justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteGoal(null)}
                className="rounded-full border-2 border-[#3D2C2E] bg-[#FFFDF5] px-4 py-2 font-display font-bold text-xs cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    await onDeleteProjection(confirmDeleteGoal.id);
                    setFeedback({ ok: true, msg: `Eliminamos "${confirmDeleteGoal.name}".` });
                  } finally {
                    setConfirmDeleteGoal(null);
                  }
                }}
                className="rounded-full border-2 border-[#3D2C2E] bg-[#C5422D] text-[#FFFDF5] px-4 py-2 font-display font-bold text-xs shadow-[0_2px_0_#3D2C2E] cursor-pointer disabled:opacity-60"
              >
                Sí, eliminar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
