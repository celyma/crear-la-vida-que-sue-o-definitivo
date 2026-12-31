import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  AlertCircle,
  Check,
  ChevronLeft,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  Fingerprint,
  KeyRound,
  Loader2,
  Lock,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthGate } from './components/AuthGate.tsx';
import { AutomationCenterModal } from './components/AutomationCenter.tsx';
import { ContributeModal } from './components/ContributeModal.tsx';
import { IllustrationImg, PhotoIllustrationImg } from './components/DoodleChrome.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FloatingAssistant } from './components/FloatingAssistant.tsx';
import { InAppAlertBanner } from './components/InAppAlertBanner.tsx';
import { NAV_ITEMS, Navigation } from './components/Navigation.tsx';
import { TouchZoomController } from './components/TouchZoomController.tsx';
import { TransactionModal, type TransactionDraft } from './components/TransactionModal.tsx';
import { AgendaSection } from './components/sections/AgendaSection.tsx';
import { AsistenteSection } from './components/sections/AsistenteSection.tsx';
import { AvisosSection } from './components/sections/AvisosSection.tsx';
import { ConfiguracionSection } from './components/sections/ConfiguracionSection.tsx';
import { CrecimientoSection } from './components/sections/CrecimientoSection.tsx';
import { FacturacionSection } from './components/sections/FacturacionSection.tsx';
import { FitnessSection } from './components/sections/FitnessSection.tsx';
import { HistorialSection } from './components/sections/HistorialSection.tsx';
import {
  BALANCE_ADJUSTMENT_NOTE_PREFIX,
  InicioSection,
} from './components/sections/InicioSection.tsx';
import { MetasSection } from './components/sections/MetasSection.tsx';
import { MovimientosSection } from './components/sections/MovimientosSection.tsx';
import { PresupuestoSection } from './components/sections/PresupuestoSection.tsx';
import { ProyeccionSection } from './components/sections/ProyeccionSection.tsx';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import {
  parseHealthShortcutUrl,
  type HealthShortcutDraft,
} from './lib/healthSync.ts';
import { inferAgendaCategory, parseOfflineAgendaDirectives } from './lib/agendaHelpers.ts';
import {
  clearGoogleSyncQueue,
  enqueueGoogleSyncOp,
  readGoogleSyncQueue,
  removeGoogleSyncOp,
} from './lib/agendaOfflineQueue.ts';
import {
  buildAssistantSummaryPayload,
  getOwnerCurrentAge,
  isRetirementGoalEntry,
  type AssistantChatHistoryItem,
  type AssistantGroundingSource,
} from './lib/assistantSummary.ts';
import {
  buildAutoTag,
  buildRuleExecutionDate,
  buildRuleExecutionDescription,
  evaluateAutomations,
} from './lib/automationEngine.ts';
import { askClaraWithActions } from './lib/claraAdvisor.ts';
import {
  executeClaraDataActionsAndMemories,
  undoClaraActionCard,
} from './lib/claraActionExecutor.ts';
import {
  buildIncomeInputFromInvoice,
  findMatchingIncomeForInvoice,
} from './lib/invoiceCollection.ts';
import {
  convertAmount,
  getCurrentPeriod,
  getTodayDateStr,
  readDiscreetMode,
  roundMoney,
  setMoneyAmountsMasked,
} from './lib/currency.ts';
import {
  clearAllPrivateClientStorage,
  clearBiometricEnrollment,
  clearOfflinePinVerifier,
  enrollDeviceBiometric,
  getAutoLockTimeoutMs,
  getEnrolledBiometricInfo,
  hasBiometricEnrolled,
  isBiometricPlatformSupported,
  readAutoLockPolicy,
  readCachedSecurityMeta,
  readCachedServicePlans,
  readCachedServiceRates,
  readCachedSettings,
  readPrivacyVeilEnabled,
  saveOfflinePinVerifier,
  verifyDeviceBiometric,
  verifyOfflinePin,
  writeAutoLockPolicy,
  writeCachedSecurityMeta,
  writeCachedServicePlans,
  writeCachedServiceRates,
  writeCachedSettings,
  writePrivacyVeilEnabled,
  type AutoLockPolicy,
} from './lib/offlineSecurity.ts';
import {
  auth,
  clearInMemoryGoogleAccessToken,
  formatGoogleAuthError,
  getInMemoryGoogleAccessToken,
  googleAuthProvider,
  googleCalendarProvider,
  isAuthorizedOwnerUser,
  setInMemoryGoogleAccessToken,
} from './lib/firebase.ts';
import {
  CalendarAuthExpiredError,
  clearCachedCalendarEvents,
  deleteGoogleCalendarEvent,
  deleteGoogleTask,
  evaluateUpcomingCalendarEvents,
  fetchGoogleCalendarUpcomingEvents,
  fetchGoogleTasks,
  readCachedCalendarEvents,
  upsertGoogleCalendarEvent,
  upsertGoogleTask,
  writeCachedCalendarEvents,
  type CalendarEventItem,
} from './lib/googleCalendar.ts';
import { checkForAppUpdate } from './lib/appSync.ts';
import {
  appendClaraMessage,
  contributeToGoal,
  createAgendaItem,
  createAutomationRule,
  createBudget,
  createFitnessCheckin,
  createFitnessWorkout,
  createGoal,
  createInvoice,
  createPaymentReminder,
  createProjectionGoal,
  createServicePlan,
  createTransaction,
  disableSecurityPin,
  ensureOwnerBootstrap,
  flushCloudWrites,
  markAutomationRuleApplied,
  markGoalCompleted,
  pruneOldClaraMessages,
  removeAgendaItem,
  removeAutomationRule,
  removeBudget,
  removeFitnessCheckin,
  removeFitnessWorkout,
  removeGoal,
  removeInvoice,
  removePaymentReminder,
  removeProjectionGoal,
  removeServicePlan,
  removeTransaction,
  saveFitnessProfile,
  saveSecurityPin,
  seedConfirmedAutomationsOnce,
  setFirestoreWriteListeners,
  subscribeAgendaItems,
  subscribeAlertStates,
  subscribeAutomationRules,
  subscribeBudgets,
  subscribeClaraMemories,
  subscribeClaraMessages,
  subscribeFirestoreInSync,
  subscribeFitnessCheckins,
  subscribeFitnessProfile,
  subscribeFitnessWorkouts,
  subscribeGoalContributions,
  subscribeGoals,
  subscribeInvoices,
  subscribePaymentReminders,
  subscribeProjectionGoals,
  subscribeSecurity,
  subscribeServicePlans,
  subscribeServiceRates,
  subscribeSettings,
  subscribeTransactions,
  toggleAgendaItemComplete,
  updateAgendaItem,
  updateAutomationRule,
  updateBudget,
  updateFitnessCheckin,
  updateFitnessWorkout,
  updateGoal,
  updateInvoice,
  updatePaymentReminder,
  updateProjectionGoal,
  updateServicePlan,
  updateSettings,
  updateTransaction,
  upsertAlertState,
  upsertServiceRates,
  removeAlertState,
  type AgendaItemInput,
  type AutomationRuleInput,
} from './lib/firestoreService.ts';
import {
  buildInAppAlerts,
  clearWorkerAlertsSnapshot,
  dispatchDueNativeNotifications,
  getNativeNotificationPermission,
  isDiscreetNotificationsEnabled,
  isNativeNotificationPreferred,
  loadLocalAlertStates,
  mergeAlertStates,
  registerBackgroundAlertSync,
  requestAndEnableNativeNotifications,
  saveLocalAlertStates,
  setDiscreetNotificationsEnabled,
  setNativeNotificationPreferred,
  showNativeSystemNotification,
  syncWorkerAlertsSnapshot,
  triggerWorkerDueCheck,
  type InAppAlertItem,
  type NativeNotificationPermissionState,
} from './lib/nativeNotifications.ts';
import { evaluatePaymentReminders } from './lib/paymentReminders.ts';
import {
  ILLUSTRATIONS,
  type AgendaItem,
  type AlertState,
  type AlertStateStatus,
  type ArgentinaBenchmarksData,
  type AutomationRule,
  type Budget,
  type ClaraActionCard,
  type ClaraDataAction,
  type ClaraMemory,
  type ClaraMemoryDraft,
  type ClaraMessage,
  type ClaraMessageChannel,
  type CurrencyCode,
  type ExchangeRatesData,
  type FitnessCheckin,
  type FitnessProfile,
  type FitnessWorkout,
  type Goal,
  type GoalContribution,
  type GoalIllustrationKey,
  type Invoice,
  type PaymentReminder,
  type ProjectionGoal,
  type SaveStatus,
  type SectionId,
  type ServicePlanRate,
  type Transaction,
  type TransactionType,
  type UserSecurity,
  type UserServiceRates,
  type UserSettings,
} from './types.ts';

const DEFAULT_SETTINGS: UserSettings = {
  ownerId: '',
  defaultCurrency: 'ARS',
  displayName: 'Cely',
  showConvertedTotals: false,
  monthlyBudgetAlertPct: 80,
};

const RATES_CACHE_KEY = 'cely_rates_cache_v1';
const BENCHMARKS_CACHE_KEY = 'cely_ar_benchmarks_v1';
const PENDING_CLOUD_WRITES_KEY = 'cely_pending_cloud_writes_v1';

function readPendingCloudWritesFlag(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(PENDING_CLOUD_WRITES_KEY) === '1'
    );
  } catch {
    return false;
  }
}

function writePendingCloudWritesFlag(pending: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (pending) {
      window.localStorage.setItem(PENDING_CLOUD_WRITES_KEY, '1');
    } else {
      window.localStorage.removeItem(PENDING_CLOUD_WRITES_KEY);
    }
  } catch {
    // Ignore storage issues
  }
}

function readCachedRates(): ExchangeRatesData | null {
  try {
    const raw = localStorage.getItem(RATES_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExchangeRatesData;
    if (parsed && parsed.rates && typeof parsed.rates.ARS === 'number') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedRates(data: ExchangeRatesData): void {
  try {
    localStorage.setItem(RATES_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues
  }
}

function readCachedBenchmarks(): ArgentinaBenchmarksData | null {
  try {
    const raw = localStorage.getItem(BENCHMARKS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ArgentinaBenchmarksData;
    if (parsed && parsed.monotributo?.scales?.A && parsed.inflation) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedBenchmarks(data: ArgentinaBenchmarksData): void {
  try {
    localStorage.setItem(BENCHMARKS_CACHE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues
  }
}

async function safeReadJson<T>(res: Response): Promise<T | null> {
  try {
    const text = await res.text();
    if (!text) return null;
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

const VALID_SECTION_IDS = new Set<SectionId>(NAV_ITEMS.map((item) => item.id));

function readSectionFromHash(): SectionId {
  if (typeof window === 'undefined') return 'inicio';
  const raw = window.location.hash.replace(/^#/, '').trim().toLowerCase() as SectionId;
  return VALID_SECTION_IDS.has(raw) ? raw : 'inicio';
}

function FinanceAppContent() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinSessionToken, setPinSessionToken] = useState<string | null>(null);
  const [pinPreVerified, setPinPreVerified] = useState(false);
  const [serverPinMode, setServerPinMode] = useState<'env' | 'owner_hash' | 'none'>('none');
  const [quickSecDismissed, setQuickSecDismissed] = useState<boolean>(() => {
    try {
      return (
        typeof window !== 'undefined' &&
        window.localStorage.getItem('cely_quick_sec_dismissed_v1') === '1'
      );
    } catch {
      return false;
    }
  });
  const [quickSecCompletedPin, setQuickSecCompletedPin] = useState(false);
  const [quickPin1, setQuickPin1] = useState('');
  const [quickPin2, setQuickPin2] = useState('');
  const [quickSecBusy, setQuickSecBusy] = useState(false);
  const [quickSecFeedback, setQuickSecFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [activeSection, setActiveSectionState] = useState<SectionId>(() => readSectionFromHash());
  const [navHistory, setNavHistory] = useState<SectionId[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<string>(getCurrentPeriod());

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [projectionGoals, setProjectionGoals] = useState<ProjectionGoal[]>([]);
  const [fitnessWorkouts, setFitnessWorkouts] = useState<FitnessWorkout[]>([]);
  const [fitnessCheckins, setFitnessCheckins] = useState<FitnessCheckin[]>([]);
  const [fitnessProfile, setFitnessProfile] = useState<FitnessProfile | null>(null);
  const [healthShortcutDraft, setHealthShortcutDraft] = useState<HealthShortcutDraft | null>(null);
  const [goalContributions, setGoalContributions] = useState<GoalContribution[]>([]);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [paymentReminders, setPaymentReminders] = useState<PaymentReminder[]>([]);
  const [automationRules, setAutomationRules] = useState<AutomationRule[]>([]);
  const [automationModalOpen, setAutomationModalOpen] = useState(false);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>([]);
  const [hiddenCalendarEventIds, setHiddenCalendarEventIds] = useState<string[]>([]);
  const [calendarSyncedAt, setCalendarSyncedAt] = useState<string | null>(null);
  const [calendarConnectedInSession, setCalendarConnectedInSession] = useState(false);
  const [calendarLoading, setCalendarLoading] = useState(false);
  const [calendarError, setCalendarError] = useState<string | null>(null);
  const [agendaItems, setAgendaItems] = useState<AgendaItem[]>([]);
  const [googleSyncQueueCount, setGoogleSyncQueueCount] = useState(0);
  const [googleCalendarNeedsReconnect, setGoogleCalendarNeedsReconnect] = useState(false);
  const [focusAgendaItemId, setFocusAgendaItemId] = useState<string | null>(null);
  const agendaItemsRef = useRef<AgendaItem[]>([]);
  agendaItemsRef.current = agendaItems;
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [serviceRates, setServiceRates] = useState<UserServiceRates | null>(null);
  const [servicePlans, setServicePlans] = useState<ServicePlanRate[]>([]);
  const [claraMemories, setClaraMemories] = useState<ClaraMemory[]>([]);
  const [claraMessages, setClaraMessages] = useState<ClaraMessage[]>([]);
  const [security, setSecurity] = useState<UserSecurity | null>(null);
  const [securityLoaded, setSecurityLoaded] = useState(false);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [hasPendingCloudWrites, setHasPendingCloudWrites] = useState<boolean>(() =>
    readPendingCloudWritesFlag()
  );
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [notificationPermission, setNotificationPermission] =
    useState<NativeNotificationPermissionState>(() => getNativeNotificationPermission());
  const [notificationsPreferred, setNotificationsPreferred] = useState<boolean>(() =>
    isNativeNotificationPreferred()
  );
  const [alertStates, setAlertStates] = useState<AlertState[]>([]);
  const restoredAlertKeysRef = useRef<Set<string>>(new Set());
  const [alertClockMs, setAlertClockMs] = useState<number>(() => Date.now());

  // Live Exchange Rates & Argentine Benchmarks (with offline local cache fallback)
  const [ratesData, setRatesData] = useState<ExchangeRatesData | null>(() => readCachedRates());
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [benchmarksData, setBenchmarksData] = useState<ArgentinaBenchmarksData | null>(() =>
    readCachedBenchmarks()
  );
  const [biometricSupported, setBiometricSupported] = useState(false);
  const [biometricEnrolled, setBiometricEnrolled] = useState(false);
  const [farewellScreen, setFarewellScreen] = useState(false);
  const [discreetMode, setDiscreetMode] = useState<boolean>(() => readDiscreetMode());
  const [autoLockPolicy, setAutoLockPolicy] = useState<AutoLockPolicy>(() => readAutoLockPolicy());
  const [privacyVeilEnabled, setPrivacyVeilEnabled] = useState<boolean>(() =>
    readPrivacyVeilEnabled()
  );
  const [discreetNotifications, setDiscreetNotifications] = useState<boolean>(() =>
    isDiscreetNotificationsEnabled()
  );
  const [manualPrivacyLock, setManualPrivacyLock] = useState(false);
  const [privacyVeilActive, setPrivacyVeilActive] = useState(false);

  // Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<TransactionType>('expense');
  const [txModalDraft, setTxModalDraft] = useState<TransactionDraft | null>(null);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Floating Secretary / Accountant Chat
  const [floatingChatOpen, setFloatingChatOpen] = useState(false);
  const [floatingChatPrompt, setFloatingChatPrompt] = useState<{
    id: number;
    text: string;
  } | null>(null);

  // Quick Goal Contribute from Inicio
  const [quickContribGoal, setQuickContribGoal] = useState<Goal | null>(null);
  const [celebratingGoalName, setCelebratingGoalName] = useState<string | null>(null);
  const lastRatesSyncMsRef = useRef(0);
  const lastCrossDeviceSyncRef = useRef(0);
  const wasOnlineForRatesRef = useRef(isOnline);
  const wasOnlineForSyncRef = useRef(isOnline);
  const calendarFetchedThisSessionRef = useRef(false);
  const confirmedSeedAttemptedForUidRef = useRef<string | null>(null);
  const hiddenAtMsRef = useRef<number | null>(null);
  const lastActivityMsRef = useRef<number>(Date.now());

  const markPendingCloudWrites = useCallback((pending: boolean) => {
    writePendingCloudWritesFlag(pending);
    setHasPendingCloudWrites(pending);
  }, []);

  useEffect(() => {
    setFirestoreWriteListeners({
      onQueuedLocally: () => {
        markPendingCloudWrites(true);
      },
      onAsyncError: (msg) => {
        setSyncError(msg);
      },
    });
    return () => {
      setFirestoreWriteListeners({});
    };
  }, [markPendingCloudWrites]);

  useEffect(() => {
    if (!farewellScreen) return;
    const timer = window.setTimeout(() => {
      setFarewellScreen(false);
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [farewellScreen]);

  useEffect(() => {
    if (saveStatus !== 'saved') return;
    const timer = window.setTimeout(() => {
      setSaveStatus('idle');
    }, 3000);
    return () => window.clearTimeout(timer);
  }, [saveStatus]);

  const navigateToSection = useCallback(
    (next: SectionId, options?: { replace?: boolean; fromPopState?: boolean }) => {
      if (!VALID_SECTION_IDS.has(next)) return;
      setActiveSectionState((prev) => {
        if (prev === next) return prev;
        if (!options?.replace && !options?.fromPopState) {
          setNavHistory((hist) => [...hist.slice(-19), prev]);
        }
        return next;
      });
      if (typeof window !== 'undefined' && !options?.fromPopState) {
        const targetHash = `#${next}`;
        if (window.location.hash !== targetHash) {
          if (options?.replace) {
            window.history.replaceState({ section: next }, '', targetHash);
          } else {
            window.history.pushState({ section: next }, '', targetHash);
          }
        }
      }
    },
    []
  );

  const navigateBack = useCallback(() => {
    const prev = navHistory[navHistory.length - 1];
    if (prev && prev !== activeSection) {
      setNavHistory((hist) => hist.slice(0, -1));
      setActiveSectionState(prev);
      if (typeof window !== 'undefined') {
        window.history.replaceState({ section: prev }, '', `#${prev}`);
      }
      return;
    }
    if (activeSection !== 'inicio') {
      setNavHistory([]);
      setActiveSectionState('inicio');
      if (typeof window !== 'undefined') {
        window.history.replaceState({ section: 'inicio' }, '', '#inicio');
      }
    }
  }, [navHistory, activeSection]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const initial = readSectionFromHash();
    window.history.replaceState({ section: initial }, '', `#${initial}`);

    const onPopState = (ev: PopStateEvent) => {
      const fromState = ev.state?.section as SectionId | undefined;
      const candidate =
        fromState && VALID_SECTION_IDS.has(fromState) ? fromState : readSectionFromHash();

      if (txModalOpen) {
        setTxModalOpen(false);
        setEditingTx(null);
        setTxModalDraft(null);
      }
      if (floatingChatOpen) {
        setFloatingChatOpen(false);
      }

      setNavHistory((hist) => {
        if (hist.length > 0 && hist[hist.length - 1] === candidate) {
          return hist.slice(0, -1);
        }
        return hist;
      });
      setActiveSectionState(candidate);
    };

    const onHashChange = () => {
      const candidate = readSectionFromHash();
      setActiveSectionState(candidate);
    };

    window.addEventListener('popstate', onPopState);
    window.addEventListener('hashchange', onHashChange);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('hashchange', onHashChange);
    };
  }, [txModalOpen, floatingChatOpen]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onKeyDown = (ev: KeyboardEvent) => {
      const target = ev.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (ev.altKey && !ev.ctrlKey && !ev.metaKey && !isTyping) {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          navigateBack();
          return;
        }
        const digit = Number(ev.key);
        if (digit >= 1 && digit <= NAV_ITEMS.length) {
          ev.preventDefault();
          navigateToSection(NAV_ITEMS[digit - 1].id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [navigateBack, navigateToSection]);

  useEffect(() => {
    let cancelled = false;
    void isBiometricPlatformSupported().then((supported) => {
      if (!cancelled) setBiometricSupported(supported);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setBiometricEnrolled(user ? hasBiometricEnrolled(user.uid) : false);
  }, [user]);

  useEffect(() => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;
    let cancelled = false;
    fetch('/api/security/pin/status')
      .then(async (r) =>
        r.ok ? await safeReadJson<{ mode?: 'env' | 'owner_hash' | 'none' }>(r) : null
      )
      .then((data) => {
        if (!cancelled && data?.mode) {
          setServerPinMode(data.mode);
        }
      })
      .catch(() => {
        // Ignore transient status fetch failure
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const pinSessionTokenRef = useRef<string | null>(pinSessionToken);
  pinSessionTokenRef.current = pinSessionToken;

  useEffect(() => {
    let settled = false;
    const authFallbackTimer = window.setTimeout(() => {
      if (!settled) {
        setAuthReady(true);
      }
    }, 4000);

    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      settled = true;
      window.clearTimeout(authFallbackTimer);
      if (!nextUser) {
        clearInMemoryGoogleAccessToken();
        setCalendarConnectedInSession(false);
        setCalendarEvents([]);
        setCalendarSyncedAt(null);
        calendarFetchedThisSessionRef.current = false;
        setUser(null);
        setPinUnlocked(false);
        setSecurity(null);
        setSecurityLoaded(false);
        setAuthReady(true);
        return;
      }

      const isOwner = await isAuthorizedOwnerUser(nextUser);
      if (!isOwner) {
        await signOut(auth);
        setUser(null);
        setAuthError('Acceso denegado. Esta aplicación es privada y exclusiva para la titular.');
        setAuthReady(true);
        return;
      }

      // Always unlock session state for the verified owner even if offline or Firestore bootstrap is slow.
      setUser(nextUser);
      setAuthError(null);
      if (pinSessionTokenRef.current) {
        setPinUnlocked(true);
      }
      setAuthReady(true);

      void ensureOwnerBootstrap(nextUser).catch((err) => {
        console.warn('No se pudo sincronizar el bootstrap inicial (se reintentará con conexión):', err);
      });
    });
    return () => {
      window.clearTimeout(authFallbackTimer);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;
    setSyncError(null);

    const cachedMeta = readCachedSecurityMeta(user.uid);
    const cachedSettings = readCachedSettings<UserSettings>(user.uid);
    if (cachedSettings) {
      setSettings(cachedSettings);
    }
    const cachedServiceRates = readCachedServiceRates<UserServiceRates>(user.uid);
    if (cachedServiceRates) {
      setServiceRates(cachedServiceRates);
    }
    const cachedServicePlans = readCachedServicePlans<ServicePlanRate>(user.uid);
    if (cachedServicePlans.length > 0) {
      setServicePlans(cachedServicePlans);
    }

    let resolvedFromSnapshot = false;
    const offlineFallbackTimer = window.setTimeout(() => {
      if (!resolvedFromSnapshot) {
        if (cachedMeta) {
          setSecurity((prev) =>
            prev || {
              ownerId: user.uid,
              pinEnabled: cachedMeta.pinEnabled,
              pinHash: '',
              pinSalt: '',
              pinUpdatedAt: cachedMeta.pinUpdatedAt,
            }
          );
        }
        setSecurityLoaded(true);
      }
    }, 1500);

    const unsubSecurity = subscribeSecurity(
      user.uid,
      (next) => {
        resolvedFromSnapshot = true;
        window.clearTimeout(offlineFallbackTimer);
        setSecurity(next);
        setSecurityLoaded(true);
        if (next && !next.pinEnabled) {
          clearOfflinePinVerifier();
        }
        writeCachedSecurityMeta({
          uid: user.uid,
          pinEnabled: Boolean(next?.pinEnabled),
          pinUpdatedAt: next?.pinUpdatedAt || '',
        });
      },
      (msg) => {
        resolvedFromSnapshot = true;
        window.clearTimeout(offlineFallbackTimer);
        setSyncError(msg);
        setSecurityLoaded(true);
      }
    );

    return () => {
      window.clearTimeout(offlineFallbackTimer);
      unsubSecurity();
    };
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !isOnline) return;
    if (!security?.pinEnabled || !security.pinHash || !security.pinSalt) return;
    let cancelled = false;
    void (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/security/pin/sync', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            pinHash: security.pinHash,
            pinSalt: security.pinSalt,
            pinUpdatedAt: security.pinUpdatedAt,
          }),
        });
        if (res.ok && !cancelled) {
          setServerPinMode((prev) => (prev === 'env' ? 'env' : 'owner_hash'));
        }
      } catch {
        // Ignore transient server sync failure
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    authReady,
    user,
    isOnline,
    security?.pinEnabled,
    security?.pinHash,
    security?.pinSalt,
    security?.pinUpdatedAt,
  ]);

  const pinLockAvailable = Boolean(security?.pinEnabled || serverPinMode === 'env');
  const needsPinUnlock = Boolean(user && securityLoaded && pinLockAvailable && !pinUnlocked);
  const isUnlocked = Boolean(user && securityLoaded && !needsPinUnlock && !manualPrivacyLock);

  const handleToggleDiscreetMode = useCallback(() => {
    setDiscreetMode((prev) => {
      const next = !prev;
      setMoneyAmountsMasked(next);
      return next;
    });
  }, []);

  const handleChangeAutoLockPolicy = useCallback((next: AutoLockPolicy) => {
    writeAutoLockPolicy(next);
    setAutoLockPolicy(next);
    lastActivityMsRef.current = Date.now();
  }, []);

  const handleTogglePrivacyVeil = useCallback((enabled: boolean) => {
    writePrivacyVeilEnabled(enabled);
    setPrivacyVeilEnabled(enabled);
    if (!enabled) {
      setPrivacyVeilActive(false);
    }
  }, []);

  const handleToggleDiscreetNotifications = useCallback(
    (enabled: boolean) => {
      setDiscreetNotificationsEnabled(enabled);
      setDiscreetNotifications(enabled);
    },
    []
  );

  // Automatic privacy lock on inactivity and background screen veil when tab/app is hidden
  useEffect(() => {
    if (!isUnlocked || typeof window === 'undefined' || typeof document === 'undefined') {
      setPrivacyVeilActive(false);
      hiddenAtMsRef.current = null;
      return;
    }

    lastActivityMsRef.current = Date.now();

    const triggerAutoLock = () => {
      setPrivacyVeilActive(false);
      if (pinLockAvailable) {
        setPinUnlocked(false);
      } else {
        setManualPrivacyLock(true);
      }
    };

    const bumpActivity = () => {
      lastActivityMsRef.current = Date.now();
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtMsRef.current = Date.now();
        if (privacyVeilEnabled) {
          setPrivacyVeilActive(true);
        }
        return;
      }

      setPrivacyVeilActive(false);
      const hiddenStarted = hiddenAtMsRef.current;
      hiddenAtMsRef.current = null;
      const timeoutMs = getAutoLockTimeoutMs(autoLockPolicy);
      if (hiddenStarted !== null && timeoutMs !== null) {
        const threshold = autoLockPolicy === 'immediate' ? 3000 : timeoutMs;
        if (Date.now() - hiddenStarted >= threshold) {
          triggerAutoLock();
          return;
        }
      }
      lastActivityMsRef.current = Date.now();
    };

    const idleInterval = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      if (autoLockPolicy === 'immediate' || autoLockPolicy === 'manual') return;
      const timeoutMs = getAutoLockTimeoutMs(autoLockPolicy);
      if (timeoutMs !== null && Date.now() - lastActivityMsRef.current >= timeoutMs) {
        triggerAutoLock();
      }
    }, 15000);

    const activityEvents: Array<keyof WindowEventMap> = [
      'pointerdown',
      'keydown',
      'touchstart',
      'scroll',
    ];
    for (const evName of activityEvents) {
      window.addEventListener(evName, bumpActivity, { passive: true });
    }
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(idleInterval);
      for (const evName of activityEvents) {
        window.removeEventListener(evName, bumpActivity);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [isUnlocked, autoLockPolicy, privacyVeilEnabled, pinLockAvailable]);

  useEffect(() => {
    if (!authReady || !user || !isUnlocked || typeof window === 'undefined') return;
    if (!window.location.search) return;
    const draft = parseHealthShortcutUrl(window.location.search);
    if (!draft) return;
    setHealthShortcutDraft(draft);
    setActiveSectionState('fitness');
    try {
      const cleanUrl = `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState(null, '', cleanUrl);
    } catch {
      // Ignore history errors on restricted browsers
    }
  }, [authReady, user, isUnlocked]);

  useEffect(() => {
    if (!authReady || !user || !isUnlocked) {
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      setProjectionGoals([]);
      setFitnessWorkouts([]);
      setFitnessCheckins([]);
      setFitnessProfile(null);
      setHealthShortcutDraft(null);
      setGoalContributions([]);
      setInvoices([]);
      setPaymentReminders([]);
      setAutomationRules([]);
      setCalendarEvents([]);
      setCalendarSyncedAt(null);
      setAgendaItems([]);
      setGoogleSyncQueueCount(0);
      setGoogleCalendarNeedsReconnect(false);
      setServicePlans([]);
      setClaraMemories([]);
      setClaraMessages([]);
      setAlertStates([]);
      return;
    }
    setSyncError(null);

    const cachedCal = readCachedCalendarEvents(user.uid);
    if (cachedCal.events.length > 0 || cachedCal.syncedAt) {
      setCalendarEvents(cachedCal.events);
      setCalendarSyncedAt(cachedCal.syncedAt);
    }
    setCalendarConnectedInSession(Boolean(getInMemoryGoogleAccessToken()));
    setGoogleSyncQueueCount(readGoogleSyncQueue(user.uid).length);

    const unsubs = [
      subscribeSettings(
        user.uid,
        (next) => {
          if (next) {
            setSettings(next);
            writeCachedSettings(user.uid, next);
          }
        },
        (msg) => setSyncError(msg)
      ),
      subscribeServiceRates(
        user.uid,
        (next) => {
          if (next) {
            setServiceRates(next);
            writeCachedServiceRates(user.uid, next);
          }
        },
        (msg) => setSyncError(msg)
      ),
      subscribeServicePlans(
        user.uid,
        (list) => {
          setServicePlans(list);
          writeCachedServicePlans(user.uid, list);
        },
        (msg) => setSyncError(msg)
      ),
      subscribeTransactions(
        user.uid,
        (list) => setTransactions(list),
        (msg) => setSyncError(msg)
      ),
      subscribeBudgets(
        user.uid,
        (list) => setBudgets(list),
        (msg) => setSyncError(msg)
      ),
      subscribeGoals(
        user.uid,
        (list) => setGoals(list),
        (msg) => setSyncError(msg)
      ),
      subscribeProjectionGoals(
        user.uid,
        (list) => setProjectionGoals(list),
        (msg) => setSyncError(msg)
      ),
      subscribeFitnessProfile(
        user.uid,
        (profile) => setFitnessProfile(profile),
        (msg) => setSyncError(msg)
      ),
      subscribeFitnessWorkouts(
        user.uid,
        (list) => setFitnessWorkouts(list),
        (msg) => setSyncError(msg)
      ),
      subscribeFitnessCheckins(
        user.uid,
        (list) => setFitnessCheckins(list),
        (msg) => setSyncError(msg)
      ),
      subscribeGoalContributions(
        user.uid,
        (list) => setGoalContributions(list),
        (msg) => setSyncError(msg)
      ),
      subscribeInvoices(
        user.uid,
        (list) => setInvoices(list),
        (msg) => setSyncError(msg)
      ),
      subscribePaymentReminders(
        user.uid,
        (list) => setPaymentReminders(list),
        (msg) => setSyncError(msg)
      ),
      subscribeAutomationRules(
        user.uid,
        (list) => setAutomationRules(list),
        (msg) => setSyncError(msg)
      ),
      subscribeClaraMemories(
        user.uid,
        (list) => setClaraMemories(list),
        (msg) => setSyncError(msg)
      ),
      subscribeClaraMessages(
        user.uid,
        (list) => setClaraMessages(list),
        (msg) => setSyncError(msg)
      ),
      subscribeAlertStates(
        user.uid,
        (list) => {
          const local = loadLocalAlertStates(user.uid);
          const merged = mergeAlertStates(list, local).filter(
            (item) =>
              !restoredAlertKeysRef.current.has(item.alertKey) &&
              !restoredAlertKeysRef.current.has(item.id)
          );
          setAlertStates(merged);
          saveLocalAlertStates(user.uid, merged);
        },
        (msg) => setSyncError(msg)
      ),
      subscribeAgendaItems(
        user.uid,
        (list) => setAgendaItems(list),
        (msg) => setSyncError(msg)
      ),
      subscribeFirestoreInSync(() => {
        if (typeof navigator === 'undefined' || navigator.onLine) {
          setLastCloudSyncAt(new Date().toISOString());
        }
      }),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, isUnlocked]);

  useEffect(() => {
    if (!authReady || !user || !isUnlocked || !isOnline) return;
    if (confirmedSeedAttemptedForUidRef.current === user.uid) return;
    confirmedSeedAttemptedForUidRef.current = user.uid;
    void seedConfirmedAutomationsOnce(user.uid).catch((err) => {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
      if (msg.includes('offline') || msg.includes('unavailable')) {
        confirmedSeedAttemptedForUidRef.current = null;
      }
      console.error('Error seeding confirmed automations:', err);
    });
  }, [authReady, user, isUnlocked, isOnline]);

  const fetchRates = useCallback(
    async (forceRefresh = false) => {
      if (!user || !isUnlocked) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const cached = readCachedRates();
        if (cached) {
          setRatesData(cached);
          setRatesError(null);
        } else if (forceRefresh) {
          setRatesError('Sin conexión. Se actualizarán cuando vuelvas a estar en línea.');
        }
        const cachedBench = readCachedBenchmarks();
        if (cachedBench) setBenchmarksData(cachedBench);
        return;
      }
      setRatesLoading(true);
      setRatesError(null);
      try {
        const token = await user.getIdToken();
        if (!token) return;
        const suffix = forceRefresh ? '?refresh=1' : '';
        const [ratesRes, benchRes] = await Promise.allSettled([
          fetch(`/api/exchange-rates${suffix}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(12000),
          }),
          fetch(`/api/argentina-benchmarks${suffix}`, {
            headers: { Authorization: `Bearer ${token}` },
            signal: AbortSignal.timeout(22000),
          }),
        ]);

        let ratesErrMsg: string | null = null;
        let updatedAny = false;

        if (ratesRes.status === 'fulfilled') {
          const res = ratesRes.value;
          const data = await safeReadJson<ExchangeRatesData & { error?: string }>(res);
          if (res.ok && data && data.rates) {
            setRatesData(data);
            writeCachedRates(data);
            updatedAny = true;
          } else {
            ratesErrMsg = data?.error || 'Error al obtener cotizaciones.';
          }
        } else {
          ratesErrMsg =
            ratesRes.reason instanceof Error
              ? ratesRes.reason.message
              : 'Error al obtener cotizaciones.';
        }

        if (benchRes.status === 'fulfilled' && benchRes.value.ok) {
          const bench = await safeReadJson<ArgentinaBenchmarksData>(benchRes.value);
          if (bench && bench.monotributo?.scales?.A) {
            setBenchmarksData(bench);
            writeCachedBenchmarks(bench);
            updatedAny = true;
          }
        }

        if (updatedAny) {
          lastRatesSyncMsRef.current = Date.now();
        }
        if (ratesErrMsg && !ratesData && forceRefresh) {
          setRatesError(ratesErrMsg);
        }
      } catch (err) {
        if (!ratesData) {
          setRatesError(
            err instanceof Error ? err.message : 'No se pudieron obtener las cotizaciones.'
          );
        }
      } finally {
        setRatesLoading(false);
      }
    },
    [user, isUnlocked, ratesData]
  );

  // Sincronización automática cuando hay Wi-Fi / conexión (al desbloquear, al reconectar, al volver a primer plano y cada 30 min)
  useEffect(() => {
    const justReconnected = !wasOnlineForRatesRef.current && isOnline;
    wasOnlineForRatesRef.current = isOnline;
    if (!isUnlocked || !isOnline || ratesLoading) return;

    const now = Date.now();
    const ratesStale =
      !ratesData?.updatedAt ||
      Number.isNaN(Date.parse(ratesData.updatedAt)) ||
      now - Date.parse(ratesData.updatedAt) > 20 * 60 * 1000;
    const benchStale =
      !benchmarksData?.fetchedAt ||
      Number.isNaN(Date.parse(benchmarksData.fetchedAt)) ||
      now - Date.parse(benchmarksData.fetchedAt) > 30 * 60 * 1000 ||
      !benchmarksData.monotributo?.isLive ||
      !benchmarksData.realEstateGbaNorte?.isLive;
    const needsSyncNow =
      lastRatesSyncMsRef.current === 0 || justReconnected || ratesStale || benchStale;

    if (needsSyncNow && now - lastRatesSyncMsRef.current > 60 * 1000) {
      lastRatesSyncMsRef.current = now;
      void fetchRates(justReconnected);
    }
  }, [isUnlocked, isOnline, ratesLoading, ratesData, benchmarksData, fetchRates]);

  useEffect(() => {
    if (!isUnlocked || !isOnline || typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastRatesSyncMsRef.current > 15 * 60 * 1000) {
        lastRatesSyncMsRef.current = Date.now();
        void fetchRates(false);
      }
    };
    const intervalId = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      if (Date.now() - lastRatesSyncMsRef.current > 28 * 60 * 1000) {
        lastRatesSyncMsRef.current = Date.now();
        void fetchRates(false);
      }
    }, 5 * 60 * 1000);

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isUnlocked, isOnline, fetchRates]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([getCurrentPeriod(), selectedPeriod]);
    transactions.forEach((t) => set.add(t.date.slice(0, 7)));
    budgets.forEach((b) => set.add(b.period));
    invoices.forEach((inv) => set.add(inv.period));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, budgets, invoices, selectedPeriod]);

  const remindersOverview = useMemo(
    () =>
      evaluatePaymentReminders({
        reminders: paymentReminders,
        transactions,
        invoices,
      }),
    [paymentReminders, transactions, invoices]
  );

  const visibleCalendarEvents = useMemo(
    () =>
      hiddenCalendarEventIds.length === 0
        ? calendarEvents
        : calendarEvents.filter((ev) => !hiddenCalendarEventIds.includes(ev.id)),
    [calendarEvents, hiddenCalendarEventIds]
  );

  const calendarOverview = useMemo(
    () =>
      evaluateUpcomingCalendarEvents({
        events: visibleCalendarEvents,
        syncedAt: calendarSyncedAt,
        connectedInSession: calendarConnectedInSession,
      }),
    [visibleCalendarEvents, calendarSyncedAt, calendarConnectedInSession]
  );

  const automationOverview = useMemo(
    () =>
      evaluateAutomations({
        rules: automationRules,
        servicePlans,
        transactions,
        invoices,
        goals,
        ratesData,
        benchmarksData,
        targetPeriod: selectedPeriod,
      }),
    [automationRules, servicePlans, transactions, invoices, goals, ratesData, benchmarksData, selectedPeriod]
  );

  const snapshotAgendaForQueue = (item: AgendaItem): Omit<AgendaItem, 'createdAt' | 'updatedAt'> => ({
    id: item.id,
    ownerId: item.ownerId,
    kind: item.kind,
    title: item.title,
    description: item.description,
    category: item.category,
    priority: item.priority,
    date: item.date,
    startTime: item.startTime,
    endTime: item.endTime,
    completed: item.completed,
    recurrence: item.recurrence,
    source: item.source,
    externalId: item.externalId,
    externalCalendarId: item.externalCalendarId,
    syncState: item.syncState,
    location: item.location,
    parentTaskId: item.parentTaskId,
    completedAt: item.completedAt,
    updatedAtMs: item.updatedAtMs,
  });

  const queueOrPushAgendaGoogleOp = useCallback(
    (op: 'upsert' | 'delete', item: AgendaItem) => {
      if (!user) return;
      if (item.kind === 'note') return;
      const isTask = item.kind === 'task';
      const queueOp =
        op === 'delete'
          ? isTask
            ? 'delete_task'
            : 'delete_event'
          : isTask
          ? 'upsert_task'
          : 'upsert_event';

      if (
        item.externalCalendarId === 'builtin' ||
        (item.externalId && item.externalId.startsWith('builtin-'))
      ) {
        return;
      }

      if (op === 'delete' && !item.externalId) {
        // Never existed remotely — drop all pending queued ops for this local item
        const allQueued = readGoogleSyncQueue(user.uid);
        for (const q of allQueued) {
          if (q.itemId === item.id) {
            removeGoogleSyncOp(user.uid, q.id);
          }
        }
        setGoogleSyncQueueCount(readGoogleSyncQueue(user.uid).length);
        return;
      }

      if (op === 'upsert' && !isTask && !item.date) {
        return;
      }

      const token = getInMemoryGoogleAccessToken();
      const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;

      if (!token || !online) {
        const next = enqueueGoogleSyncOp(user.uid, {
          op: queueOp,
          itemId: item.id,
          externalId: item.externalId || undefined,
          externalCalendarId: item.externalCalendarId || undefined,
          snapshot: op === 'upsert' ? snapshotAgendaForQueue(item) : undefined,
        });
        setGoogleSyncQueueCount(next.length);
        return;
      }

      void (async () => {
        try {
          if (op === 'delete') {
            const res = isTask
              ? await deleteGoogleTask(token, item.externalCalendarId || '@default', item.externalId)
              : await deleteGoogleCalendarEvent(token, item.externalCalendarId || 'primary', item.externalId);
            if (!res.ok) {
              if (res.needsReconnect) setGoogleCalendarNeedsReconnect(true);
              const next = enqueueGoogleSyncOp(user.uid, {
                op: queueOp,
                itemId: item.id,
                externalId: item.externalId,
                externalCalendarId: item.externalCalendarId,
              });
              setGoogleSyncQueueCount(next.length);
            }
          } else {
            const res = isTask
              ? await upsertGoogleTask(token, {
                  title: item.title,
                  description: item.description,
                  date: item.date,
                  completed: item.completed,
                  externalId: item.externalId,
                  externalCalendarId: item.externalCalendarId,
                })
              : await upsertGoogleCalendarEvent(token, {
                  title: item.title,
                  description: item.description,
                  location: item.location,
                  date: item.date,
                  startTime: item.startTime,
                  endTime: item.endTime,
                  externalId: item.externalId,
                  externalCalendarId: item.externalCalendarId,
                });
            if (res.ok) {
              setGoogleCalendarNeedsReconnect(false);
              await updateAgendaItem(user.uid, item.id, {
                externalId: res.externalId || item.externalId,
                externalCalendarId: res.externalCalendarId || item.externalCalendarId,
                syncState: 'synced',
              });
            } else {
              if (res.needsReconnect) setGoogleCalendarNeedsReconnect(true);
              const next = enqueueGoogleSyncOp(user.uid, {
                op: queueOp,
                itemId: item.id,
                externalId: item.externalId || undefined,
                externalCalendarId: item.externalCalendarId || undefined,
                snapshot: snapshotAgendaForQueue(item),
              });
              setGoogleSyncQueueCount(next.length);
            }
          }
        } catch {
          const next = enqueueGoogleSyncOp(user.uid, {
            op: queueOp,
            itemId: item.id,
            externalId: item.externalId || undefined,
            externalCalendarId: item.externalCalendarId || undefined,
            snapshot: op === 'upsert' ? snapshotAgendaForQueue(item) : undefined,
          });
          setGoogleSyncQueueCount(next.length);
        }
      })();
    },
    [user]
  );

  const flushGoogleAgendaQueue = useCallback(
    async (token: string) => {
      if (!user) return;
      const entries = readGoogleSyncQueue(user.uid);
      if (entries.length === 0) {
        setGoogleSyncQueueCount(0);
        return;
      }
      for (const entry of entries) {
        let res: { ok: boolean; externalId?: string; externalCalendarId?: string; needsReconnect?: boolean } = {
          ok: false,
        };
        if (entry.op === 'delete_event') {
          res = await deleteGoogleCalendarEvent(
            token,
            entry.externalCalendarId || 'primary',
            entry.externalId || ''
          );
        } else if (entry.op === 'delete_task') {
          res = await deleteGoogleTask(
            token,
            entry.externalCalendarId || '@default',
            entry.externalId || ''
          );
        } else if (entry.op === 'upsert_event' && entry.snapshot) {
          res = await upsertGoogleCalendarEvent(token, {
            title: entry.snapshot.title,
            description: entry.snapshot.description,
            location: entry.snapshot.location,
            date: entry.snapshot.date,
            startTime: entry.snapshot.startTime,
            endTime: entry.snapshot.endTime,
            externalId: entry.externalId || entry.snapshot.externalId,
            externalCalendarId: entry.externalCalendarId || entry.snapshot.externalCalendarId,
          });
        } else if (entry.op === 'upsert_task' && entry.snapshot) {
          res = await upsertGoogleTask(token, {
            title: entry.snapshot.title,
            description: entry.snapshot.description,
            date: entry.snapshot.date,
            completed: entry.snapshot.completed,
            externalId: entry.externalId || entry.snapshot.externalId,
            externalCalendarId: entry.externalCalendarId || entry.snapshot.externalCalendarId,
          });
        } else {
          // Malformed/obsolete entry — drop safely
          removeGoogleSyncOp(user.uid, entry.id);
          continue;
        }

        if (res.ok) {
          removeGoogleSyncOp(user.uid, entry.id);
          if (entry.snapshot && (entry.op === 'upsert_event' || entry.op === 'upsert_task')) {
            await updateAgendaItem(user.uid, entry.itemId, {
              externalId: res.externalId || entry.snapshot.externalId,
              externalCalendarId: res.externalCalendarId || entry.snapshot.externalCalendarId,
              syncState: 'synced',
            }).catch(() => {});
          }
        } else if (res.needsReconnect) {
          setGoogleCalendarNeedsReconnect(true);
          break;
        }
      }
      setGoogleSyncQueueCount(readGoogleSyncQueue(user.uid).length);
    },
    [user]
  );

  const syncGoogleCalendar = useCallback(
    async (interactiveIfNeeded = false) => {
      if (!user || !isUnlocked) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (interactiveIfNeeded) {
          setCalendarError('Necesitás conexión a internet para sincronizar Google Calendar.');
        }
        return;
      }

      setCalendarLoading(true);
      setCalendarError(null);
      try {
        let token = getInMemoryGoogleAccessToken();
        if (!token || (interactiveIfNeeded && googleCalendarNeedsReconnect)) {
          if (!interactiveIfNeeded) {
            setCalendarConnectedInSession(false);
            return;
          }
          const cred = await signInWithPopup(auth, googleCalendarProvider);
          const isOwner = await isAuthorizedOwnerUser(cred.user);
          if (!isOwner) {
            await signOut(auth);
            clearInMemoryGoogleAccessToken();
            setCalendarConnectedInSession(false);
            setCalendarError('Cuenta no autorizada para acceder a tu calendario.');
            return;
          }
          const oauthCred = GoogleAuthProvider.credentialFromResult(cred);
          token = oauthCred?.accessToken || null;
          if (!token) {
            throw new Error(
              'Google no devolvió permiso de lectura para Calendar. Probá aceptando el permiso del calendario.'
            );
          }
          setInMemoryGoogleAccessToken(token);
          setCalendarConnectedInSession(true);
          setGoogleCalendarNeedsReconnect(false);
        }

        // 1) Push offline queued changes first so local edits win before pulling remote updates
        await flushGoogleAgendaQueue(token);
        const queuedItemIds = new Set(readGoogleSyncQueue(user.uid).map((q) => q.itemId));

        // 2) Pull Calendar events and Google Tasks in parallel
        const [calRes, tasksRes] = await Promise.all([
          fetchGoogleCalendarUpcomingEvents(token),
          fetchGoogleTasks(token),
        ]);

        setCalendarEvents(calRes.events);
        setCalendarSyncedAt(calRes.syncedAt);
        setCalendarConnectedInSession(true);
        writeCachedCalendarEvents(user.uid, calRes.events, calRes.syncedAt);

        const localSnapshot = agendaItemsRef.current;

        // 3) Bidirectional Calendar → App sync for writable events (holidays/birthdays stay read-only)
        const remoteEditableIds = new Set<string>();
        const remoteAllIds = new Set<string>(calRes.events.map((ev) => ev.id));

        for (const ev of calRes.events) {
          if (!ev.isEditable) continue;
          remoteEditableIds.add(ev.id);
          const existing = localSnapshot.find(
            (i) => (i.kind === 'event' || i.kind === 'reminder') && i.externalId === ev.id
          );
          const nextStartTime = ev.isAllDay ? '' : ev.startTimeLabel || '';
          const nextEndTime = ev.isAllDay ? '' : ev.endTimeLabel || '';
          const nextDescription = ev.description || '';
          const nextLocation = ev.location || '';

          if (!existing) {
            await createAgendaItem(user.uid, {
              kind: 'event',
              title: ev.title,
              description: nextDescription,
              category: inferAgendaCategory(`${ev.title} ${nextDescription}`),
              priority: 'media',
              date: ev.startDate,
              startTime: nextStartTime,
              endTime: nextEndTime,
              completed: false,
              recurrence: 'none',
              source: 'google_calendar',
              externalId: ev.id,
              externalCalendarId: ev.calendarId,
              syncState: 'synced',
              location: nextLocation,
              parentTaskId: '',
              completedAt: '',
            }).catch(() => {});
          } else if (existing.syncState === 'synced' && !queuedItemIds.has(existing.id)) {
            const changed =
              existing.title !== ev.title ||
              existing.description !== nextDescription ||
              existing.location !== nextLocation ||
              existing.date !== ev.startDate ||
              existing.startTime !== nextStartTime ||
              existing.endTime !== nextEndTime;
            if (changed) {
              await updateAgendaItem(user.uid, existing.id, {
                title: ev.title,
                description: nextDescription,
                location: nextLocation,
                date: ev.startDate,
                startTime: nextStartTime,
                endTime: nextEndTime,
                syncState: 'synced',
              }).catch(() => {});
            }
          }
        }

        // Remove local synced Calendar events that were deleted on Google Calendar within the fetched window
        for (const item of localSnapshot) {
          if (
            (item.kind === 'event' || item.kind === 'reminder') &&
            item.source === 'google_calendar' &&
            item.syncState === 'synced' &&
            item.externalId &&
            !queuedItemIds.has(item.id) &&
            item.date &&
            item.date >= calRes.windowStart &&
            item.date <= calRes.windowEnd &&
            !remoteEditableIds.has(item.externalId) &&
            !remoteAllIds.has(item.externalId)
          ) {
            await removeAgendaItem(user.uid, item.id).catch(() => {});
          }
        }

        // 4) Bidirectional Google Tasks → App sync (Google Tasks with a date also show inside Google Calendar)
        if (tasksRes.needsReconnect) {
          setGoogleCalendarNeedsReconnect(true);
        } else if (tasksRes.ok) {
          setGoogleCalendarNeedsReconnect(false);
          const remoteTaskIds = new Set<string>(tasksRes.tasks.map((t) => t.id));
          for (const remoteTask of tasksRes.tasks.slice(0, 100)) {
            const existing = localSnapshot.find(
              (i) => i.kind === 'task' && i.externalId === remoteTask.id
            );
            if (!existing) {
              await createAgendaItem(user.uid, {
                kind: 'task',
                title: remoteTask.title,
                description: remoteTask.notes,
                category: inferAgendaCategory(`${remoteTask.title} ${remoteTask.notes}`),
                priority: 'media',
                date: remoteTask.dueDate,
                startTime: '',
                endTime: '',
                completed: remoteTask.completed,
                recurrence: 'none',
                source: 'google_tasks',
                externalId: remoteTask.id,
                externalCalendarId: remoteTask.taskListId,
                syncState: 'synced',
                location: '',
                parentTaskId: '',
                completedAt: remoteTask.completed ? new Date().toISOString() : '',
              }).catch(() => {});
            } else if (existing.syncState === 'synced' && !queuedItemIds.has(existing.id)) {
              const changed =
                existing.title !== remoteTask.title ||
                existing.description !== remoteTask.notes ||
                existing.date !== remoteTask.dueDate ||
                existing.completed !== remoteTask.completed;
              if (changed) {
                await updateAgendaItem(user.uid, existing.id, {
                  title: remoteTask.title,
                  description: remoteTask.notes,
                  date: remoteTask.dueDate,
                  completed: remoteTask.completed,
                  completedAt: remoteTask.completed
                    ? existing.completedAt || new Date().toISOString()
                    : '',
                  syncState: 'synced',
                }).catch(() => {});
              }
            }
          }

          // Remove local synced Google Tasks that were deleted on Google Tasks (only when list wasn't truncated)
          if (tasksRes.tasks.length < 100) {
            for (const item of localSnapshot) {
              if (
                item.kind === 'task' &&
                item.source === 'google_tasks' &&
                item.syncState === 'synced' &&
                item.externalId &&
                !queuedItemIds.has(item.id) &&
                !remoteTaskIds.has(item.externalId)
              ) {
                await removeAgendaItem(user.uid, item.id).catch(() => {});
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof CalendarAuthExpiredError) {
          clearInMemoryGoogleAccessToken();
          setCalendarConnectedInSession(false);
          setGoogleCalendarNeedsReconnect(true);
          setCalendarError('El permiso de Google Calendar expiró. Tocá Reconectar Google para renovarlo.');
        } else {
          setCalendarError(formatGoogleAuthError(err));
        }
      } finally {
        setCalendarLoading(false);
      }
    },
    [user, isUnlocked, googleCalendarNeedsReconnect, flushGoogleAgendaQueue]
  );

  const handleDisconnectGoogleCalendar = useCallback(() => {
    clearInMemoryGoogleAccessToken();
    setCalendarConnectedInSession(false);
    setGoogleCalendarNeedsReconnect(false);
    setCalendarEvents([]);
    setCalendarSyncedAt(null);
    setCalendarError(null);
    if (user) {
      clearCachedCalendarEvents(user.uid);
    }
  }, [user]);

  useEffect(() => {
    if (
      isUnlocked &&
      isOnline &&
      !calendarLoading &&
      !calendarFetchedThisSessionRef.current &&
      getInMemoryGoogleAccessToken()
    ) {
      calendarFetchedThisSessionRef.current = true;
      void syncGoogleCalendar(false);
    }
  }, [isUnlocked, isOnline, calendarLoading, syncGoogleCalendar]);

  const inAppAlerts = useMemo(() => {
    const retirementJars = goals.filter((g) => isRetirementGoalEntry(g));
    const retirementSavedArs = retirementJars.reduce((acc, g) => {
      const amount = Number(g.savedAmount) || 0;
      if (g.currency === 'ARS') return acc + amount;
      if (ratesData) {
        return acc + (convertAmount(amount, g.currency, 'ARS', ratesData) ?? 0);
      }
      return acc;
    }, 0);

    return buildInAppAlerts({
      remindersOverview,
      calendarOverview,
      automationOverview,
      agendaItems,
      retirementContext: {
        currentAge: getOwnerCurrentAge(),
        femaleAge: benchmarksData?.retirement?.femaleAge || 60,
        requiredYears: benchmarksData?.retirement?.requiredYears || 30,
        hasRetirementJar: retirementJars.length > 0,
        retirementJarName: retirementJars[0]?.name,
        retirementSavedArs: roundMoney(retirementSavedArs),
      },
      alertStates,
      nowMs: alertClockMs,
    });
  }, [
    remindersOverview,
    calendarOverview,
    automationOverview,
    agendaItems,
    goals,
    benchmarksData,
    ratesData,
    alertStates,
    alertClockMs,
  ]);

  const visibleInAppAlerts = inAppAlerts;

  useEffect(() => {
    if (!user) return;
    const cached = loadLocalAlertStates(user.uid);
    if (cached.length > 0) {
      setAlertStates((prev) => mergeAlertStates(prev, cached));
    }
  }, [user]);

  const handleResolveAlert = useCallback(
    async (
      alertKey: string,
      status: AlertStateStatus,
      period: string,
      snoozeHours = 4
    ) => {
      if (!user) return;
      const now = Date.now();
      const snoozeUntilMs =
        status === 'snoozed' ? now + Math.max(1, snoozeHours) * 60 * 60 * 1000 : 0;

      restoredAlertKeysRef.current.delete(alertKey);

      setAlertStates((prev) => {
        const nextEntry: AlertState = {
          id: alertKey,
          ownerId: user.uid,
          alertKey,
          status,
          snoozeUntilMs,
          period,
          updatedAtMs: now,
        };
        const rest = prev.filter((item) => item.alertKey !== alertKey && item.id !== alertKey);
        const nextList = [nextEntry, ...rest];
        saveLocalAlertStates(user.uid, nextList);
        return nextList;
      });

      try {
        await upsertAlertState(user.uid, {
          alertKey,
          status,
          snoozeUntilMs,
          period,
        });
      } catch {
        // Already saved locally; Firestore will sync when back online
      }
    },
    [user]
  );

  const handleRestoreAlert = useCallback(
    async (alertKey: string) => {
      if (!user) return;
      restoredAlertKeysRef.current.add(alertKey);
      setAlertStates((prev) => {
        const nextList = prev.filter((item) => item.alertKey !== alertKey && item.id !== alertKey);
        saveLocalAlertStates(user.uid, nextList);
        return nextList;
      });
      try {
        await removeAlertState(user.uid, alertKey);
      } catch {
        // Already removed locally
      }
    },
    [user]
  );

  const syncAllDevicesNow = useCallback(
    async (manual = false) => {
      if (!user || !isUnlocked) return;
      if (typeof navigator !== 'undefined' && !navigator.onLine) return;
      setCloudSyncing(true);
      try {
        const [flushRes] = await Promise.allSettled([
          flushCloudWrites(),
          checkForAppUpdate(manual),
          fetchRates(manual),
          getInMemoryGoogleAccessToken() ? syncGoogleCalendar(false) : Promise.resolve(),
        ]);
        lastCrossDeviceSyncRef.current = Date.now();
        const flushed = flushRes.status === 'fulfilled' && flushRes.value === true;
        if (flushed) {
          markPendingCloudWrites(false);
          setLastCloudSyncAt(new Date().toISOString());
        }
      } finally {
        setCloudSyncing(false);
      }
    },
    [user, isUnlocked, fetchRates, syncGoogleCalendar, markPendingCloudWrites]
  );

  useEffect(() => {
    const justReconnected = !wasOnlineForSyncRef.current && isOnline;
    wasOnlineForSyncRef.current = isOnline;
    if (!user || !isOnline) return;
    if (
      justReconnected ||
      hasPendingCloudWrites ||
      (googleSyncQueueCount > 0 && Boolean(getInMemoryGoogleAccessToken()))
    ) {
      if (isUnlocked) {
        void syncAllDevicesNow(false);
      } else {
        // Even behind the PIN screen, push queued offline loads & check app updates as soon as Wi-Fi returns
        void (async () => {
          const [flushRes] = await Promise.allSettled([
            flushCloudWrites(),
            checkForAppUpdate(false),
          ]);
          if (flushRes.status === 'fulfilled' && flushRes.value === true) {
            markPendingCloudWrites(false);
            setLastCloudSyncAt(new Date().toISOString());
          }
        })();
      }
    }
  }, [
    user,
    isUnlocked,
    isOnline,
    hasPendingCloudWrites,
    googleSyncQueueCount,
    syncAllDevicesNow,
    markPendingCloudWrites,
  ]);

  useEffect(() => {
    if (!isUnlocked || !isOnline || typeof document === 'undefined') return;
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      setAlertClockMs(Date.now());
      setNotificationPermission(getNativeNotificationPermission());
      if (
        hasPendingCloudWrites ||
        (googleSyncQueueCount > 0 && Boolean(getInMemoryGoogleAccessToken())) ||
        Date.now() - lastCrossDeviceSyncRef.current > 45 * 1000
      ) {
        void syncAllDevicesNow(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isUnlocked, isOnline, hasPendingCloudWrites, googleSyncQueueCount, syncAllDevicesNow]);

  useEffect(() => {
    if (!isUnlocked || typeof window === 'undefined') return;
    const id = window.setInterval(() => {
      setAlertClockMs(Date.now());
    }, 60 * 1000);
    return () => window.clearInterval(id);
  }, [isUnlocked]);

  useEffect(() => {
    if (!isUnlocked) return;
    const notificationsEnabled =
      notificationPermission === 'granted' && notificationsPreferred;
    void (async () => {
      await syncWorkerAlertsSnapshot({
        remindersOverview,
        calendarOverview,
        agendaItems,
        notificationsEnabled,
        alertStates,
      });
      if (notificationsEnabled) {
        void registerBackgroundAlertSync();
        await dispatchDueNativeNotifications(inAppAlerts);
        void triggerWorkerDueCheck();
      }
    })();
  }, [
    isUnlocked,
    discreetNotifications,
    remindersOverview,
    calendarOverview,
    agendaItems,
    alertStates,
    inAppAlerts,
    notificationPermission,
    notificationsPreferred,
  ]);

  useEffect(() => {
    if (!isUnlocked || typeof document === 'undefined') return;
    const onVisibleOrOnline = () => {
      if (document.visibilityState === 'hidden') return;
      setAlertClockMs(Date.now());
      const perm = getNativeNotificationPermission();
      setNotificationPermission(perm);
      if (perm === 'granted' && notificationsPreferred) {
        void dispatchDueNativeNotifications(inAppAlerts);
        void triggerWorkerDueCheck();
      }
    };
    document.addEventListener('visibilitychange', onVisibleOrOnline);
    window.addEventListener('online', onVisibleOrOnline);
    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; alertKey?: string } | null;
      if (payload?.type === 'NOTIFICATION_OK_PRESSED' && payload.alertKey) {
        void handleResolveAlert(payload.alertKey, 'done', '');
      }
    };
    const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
    sw?.addEventListener('message', onSwMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibleOrOnline);
      window.removeEventListener('online', onVisibleOrOnline);
      sw?.removeEventListener('message', onSwMessage);
    };
  }, [isUnlocked, notificationsPreferred, inAppAlerts, handleResolveAlert]);

  const handleEnableNativeNotifications = useCallback(async () => {
    const res = await requestAndEnableNativeNotifications();
    setNotificationPermission(res.permission);
    if (res.permission === 'granted') {
      setNotificationsPreferred(true);
      await syncWorkerAlertsSnapshot({
        remindersOverview,
        calendarOverview,
        agendaItems,
        notificationsEnabled: true,
        alertStates,
      });
      void dispatchDueNativeNotifications(inAppAlerts);
      void triggerWorkerDueCheck();
    }
  }, [remindersOverview, calendarOverview, agendaItems, alertStates, inAppAlerts]);

  const handleToggleNotificationsPreferred = useCallback(
    (enabled: boolean) => {
      setNativeNotificationPreferred(enabled);
      setNotificationsPreferred(enabled);
      void syncWorkerAlertsSnapshot({
        remindersOverview,
        calendarOverview,
        agendaItems,
        notificationsEnabled: notificationPermission === 'granted' && enabled,
        alertStates,
      });
    },
    [remindersOverview, calendarOverview, agendaItems, notificationPermission, alertStates]
  );

  const handleTestNativeNotification = useCallback(async () => {
    if (getNativeNotificationPermission() !== 'granted') {
      const res = await requestAndEnableNativeNotifications();
      setNotificationPermission(res.permission);
      if (res.permission !== 'granted') return;
    }
    await showNativeSystemNotification({
      title: 'Prueba de aviso de Clara',
      body: 'Así se van a ver tus alertas de vencimientos y recordatorios fuera de la app.',
      tag: 'cely-test-notif',
      url: '/#avisos',
      renotify: true,
    });
  }, []);

  const runMutation = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setMutationBusy(true);
    setSaveStatus('saving');
    setSyncError(null);
    try {
      const result = await fn();
      setSaveStatus('saved');
      return result;
    } catch (err) {
      setSaveStatus('error');
      const msg = err instanceof Error ? err.message : 'Error al guardar los datos.';
      setSyncError(msg);
      throw err;
    } finally {
      setMutationBusy(false);
    }
  }, []);

  const handleCreateAgendaItem = useCallback(
    async (input: AgendaItemInput): Promise<AgendaItem | null> => {
      if (!user) return null;
      const created = await runMutation(() =>
        createAgendaItem(user.uid, {
          ...input,
          syncState: input.kind === 'note' ? 'synced' : 'pending_push',
        })
      );
      queueOrPushAgendaGoogleOp('upsert', created);
      return created;
    },
    [user, runMutation, queueOrPushAgendaGoogleOp]
  );

  const handleUpdateAgendaItem = useCallback(
    async (id: string, patch: Partial<AgendaItemInput>, existing?: AgendaItem) => {
      if (!user) return;
      const base = existing || agendaItemsRef.current.find((i) => i.id === id);
      const nextSyncState = (patch.kind || base?.kind) === 'note' ? 'synced' : 'pending_push';
      await runMutation(() =>
        updateAgendaItem(user.uid, id, {
          ...patch,
          syncState: nextSyncState,
        }, base)
      );
      if (base) {
        queueOrPushAgendaGoogleOp('upsert', {
          ...base,
          ...patch,
          syncState: nextSyncState,
          updatedAtMs: Date.now(),
        });
      }
    },
    [user, runMutation, queueOrPushAgendaGoogleOp]
  );

  const handleToggleAgendaItem = useCallback(
    async (item: AgendaItem) => {
      if (!user) return;
      const nextCompleted = !item.completed;
      const nextSyncState = item.kind === 'note' ? 'synced' : 'pending_push';
      await runMutation(() =>
        toggleAgendaItemComplete(user.uid, item.id, nextCompleted, nextSyncState)
      );
      queueOrPushAgendaGoogleOp('upsert', {
        ...item,
        completed: nextCompleted,
        completedAt: nextCompleted ? new Date().toISOString() : '',
        syncState: nextSyncState,
        updatedAtMs: Date.now(),
      });
    },
    [user, runMutation, queueOrPushAgendaGoogleOp]
  );

  useEffect(() => {
    if (!user) {
      setHiddenCalendarEventIds([]);
      return;
    }
    try {
      const raw = localStorage.getItem(`cely_hidden_cal_events_v1_${user.uid}`);
      if (!raw) {
        setHiddenCalendarEventIds([]);
        return;
      }
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setHiddenCalendarEventIds(parsed.filter((v): v is string => typeof v === 'string'));
      }
    } catch {
      setHiddenCalendarEventIds([]);
    }
  }, [user]);

  const handleHideCalendarEvent = useCallback(
    (eventId: string) => {
      if (!user || !eventId) return;
      setHiddenCalendarEventIds((prev) => {
        if (prev.includes(eventId)) return prev;
        const next = [...prev, eventId].slice(-500);
        try {
          localStorage.setItem(`cely_hidden_cal_events_v1_${user.uid}`, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
    },
    [user]
  );

  const handleDeleteAgendaItem = useCallback(
    async (item: AgendaItem) => {
      if (!user) return;
      const childSteps = agendaItemsRef.current.filter((x) => x.parentTaskId === item.id);
      await runMutation(async () => {
        await removeAgendaItem(user.uid, item.id);
        for (const child of childSteps) {
          await removeAgendaItem(user.uid, child.id).catch(() => {});
        }
      });
      if (item.externalId) {
        setCalendarEvents((prev) => {
          const next = prev.filter((ev) => ev.id !== item.externalId);
          if (next.length !== prev.length && calendarSyncedAt) {
            writeCachedCalendarEvents(user.uid, next, calendarSyncedAt);
          }
          return next;
        });
      }
      queueOrPushAgendaGoogleOp('delete', item);
      for (const child of childSteps) {
        queueOrPushAgendaGoogleOp('delete', child);
      }
    },
    [user, calendarSyncedAt, runMutation, queueOrPushAgendaGoogleOp]
  );

  const handleDeleteCalendarEvent = useCallback(
    async (ev: CalendarEventItem) => {
      if (!user) return;
      const isBuiltin = ev.calendarId === 'builtin' || ev.id.startsWith('builtin-');
      handleHideCalendarEvent(ev.id);

      setCalendarEvents((prev) => {
        const next = prev.filter((c) => c.id !== ev.id);
        if (next.length !== prev.length && calendarSyncedAt) {
          writeCachedCalendarEvents(user.uid, next, calendarSyncedAt);
        }
        return next;
      });

      const linkedLocal = agendaItemsRef.current.find(
        (i) => i.externalId && i.externalId === ev.id
      );
      if (linkedLocal) {
        await handleDeleteAgendaItem(linkedLocal);
        return;
      }

      if (!isBuiltin && ev.isEditable) {
        const syntheticItem: AgendaItem = {
          id: `cal_${ev.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48) || Date.now()}`,
          ownerId: user.uid,
          kind: 'event',
          title: ev.title,
          description: ev.description || '',
          category: 'personal',
          priority: 'media',
          date: ev.startDate,
          startTime: ev.isAllDay ? '' : ev.startTimeLabel || '',
          endTime: ev.isAllDay ? '' : ev.endTimeLabel || '',
          completed: false,
          recurrence: 'none',
          source: 'google_calendar',
          externalId: ev.id,
          externalCalendarId: ev.calendarId || 'primary',
          syncState: 'pending_delete',
          location: ev.location || '',
          parentTaskId: '',
          completedAt: '',
          updatedAtMs: Date.now(),
        };
        queueOrPushAgendaGoogleOp('delete', syntheticItem);
      }
    },
    [user, calendarSyncedAt, handleHideCalendarEvent, handleDeleteAgendaItem, queueOrPushAgendaGoogleOp]
  );

  const handleUndoActionCard = useCallback(
    async (card: ClaraActionCard) => {
      if (!user) return;
      await runMutation(() => undoClaraActionCard(user.uid, card, queueOrPushAgendaGoogleOp));
    },
    [user, runMutation, queueOrPushAgendaGoogleOp]
  );

  const handleOpenAgendaItemFromChat = useCallback(
    (itemId: string) => {
      setFloatingChatOpen(false);
      setFocusAgendaItemId(itemId);
      navigateToSection('agenda');
    },
    [navigateToSection]
  );

  const executeAutomationRule = useCallback(
    async (rule: AutomationRule, overrideAmount?: number) => {
      if (!user) return;
      const targetPeriod = selectedPeriod || getCurrentPeriod();
      const execAmount =
        typeof overrideAmount === 'number' && overrideAmount > 0 ? roundMoney(overrideAmount) : rule.amount;
      if (execAmount <= 0) {
        throw new Error('Definí un monto mayor a cero para registrar esta automatización.');
      }
      const execDate = buildRuleExecutionDate(targetPeriod, rule.dueDay);
      const autoTag = buildAutoTag(rule.id);

      await runMutation(async () => {
        if (rule.kind !== 'auto_allocate') {
          const txType: TransactionType =
            rule.kind === 'recurring_expense' ? 'expense' : 'income';
          await createTransaction(user.uid, {
            type: txType,
            description: buildRuleExecutionDescription(rule),
            amount: execAmount,
            currency: rule.currency,
            category: rule.category,
            date: execDate,
            notes: `${rule.notes ? `${rule.notes} · ` : ''}${autoTag}`.slice(0, 300),
          });
        }

        if (
          (rule.allocateGoalId && rule.allocatePct > 0) ||
          (rule.kind === 'auto_allocate' && rule.allocateGoalId)
        ) {
          const targetGoal = goals.find((g) => g.id === rule.allocateGoalId);
          if (targetGoal && targetGoal.status !== 'completed') {
            const rawAlloc =
              rule.kind === 'auto_allocate'
                ? execAmount
                : roundMoney((execAmount * rule.allocatePct) / 100);
            const finalGoalAmount =
              targetGoal.currency === rule.currency
                ? rawAlloc
                : ratesData
                ? convertAmount(rawAlloc, rule.currency, targetGoal.currency, ratesData) ?? 0
                : 0;
            if (finalGoalAmount > 0) {
              const contribRes = await contributeToGoal(
                user.uid,
                targetGoal,
                finalGoalAmount,
                execDate,
                `Separación automática · ${rule.name} ${autoTag}`.slice(0, 200)
              );
              if (contribRes.completedNow) {
                setCelebratingGoalName(targetGoal.name);
              }
            }
          }
        }

        await markAutomationRuleApplied(user.uid, rule.id, targetPeriod);
      });
    },
    [user, selectedPeriod, goals, ratesData, runMutation]
  );

  const runPendingAutomations = useCallback(async () => {
    if (!user) return;
    const pending = automationOverview.pendingExecutableRules;
    for (const ev of pending) {
      await executeAutomationRule(ev.rule);
    }
  }, [user, automationOverview.pendingExecutableRules, executeAutomationRule]);

  const askContadoraLocal = useCallback(
    async (
      question: string,
      history?: AssistantChatHistoryItem[],
      channel: ClaraMessageChannel = 'floating',
      viaVoice = false
    ): Promise<{
      reply: string;
      sources?: AssistantGroundingSource[];
      appliedChanges?: string[];
      appliedCards?: ClaraActionCard[];
    }> => {
      let currentRates = ratesData;
      let currentBenchmarks = benchmarksData;
      let idToken: string | null = null;
      const trimmedQuestion = question.trim();

      // Merge persisted Firestore history with active UI history without duplicating overlapping turns
      const mergedHistory: AssistantChatHistoryItem[] = claraMessages
        .slice(-20)
        .map((m) => ({ sender: m.sender, text: m.text }));
      const uiHistory = (history || []).filter(
        (h) => h && (h.sender === 'user' || h.sender === 'assistant') && h.text?.trim()
      );
      if (uiHistory.length > 0) {
        if (mergedHistory.length === 0) {
          mergedHistory.push(...uiHistory);
        } else {
          // Find the longest suffix of mergedHistory that equals a prefix of uiHistory
          const normTurn = (t: AssistantChatHistoryItem) =>
            `${t.sender}:${t.text.trim().replace(/\s+/g, ' ').toLowerCase()}`;
          const maxOverlap = Math.min(mergedHistory.length, uiHistory.length);
          let overlap = 0;
          for (let k = maxOverlap; k >= 1; k--) {
            let matches = true;
            for (let i = 0; i < k; i++) {
              if (normTurn(mergedHistory[mergedHistory.length - k + i]) !== normTurn(uiHistory[i])) {
                matches = false;
                break;
              }
            }
            if (matches) {
              overlap = k;
              break;
            }
          }
          if (overlap > 0) {
            mergedHistory.push(...uiHistory.slice(overlap));
          } else {
            // Only append trailing UI messages not already present in the recent merged window
            const recentKeys = new Set(mergedHistory.map(normTurn));
            for (const h of uiHistory) {
              if (!recentKeys.has(normTurn(h))) {
                mergedHistory.push(h);
                recentKeys.add(normTurn(h));
              }
            }
          }
        }
      }
      // Remove duplicate of current user turn if snapshot already delivered it
      while (
        mergedHistory.length > 0 &&
        mergedHistory[mergedHistory.length - 1].sender === 'user' &&
        mergedHistory[mergedHistory.length - 1].text.trim() === trimmedQuestion
      ) {
        mergedHistory.pop();
      }
      const effectiveHistory = mergedHistory.slice(-20);

      if (user && isUnlocked && trimmedQuestion) {
        void appendClaraMessage(user.uid, {
          sender: 'user',
          text: trimmedQuestion,
          channel,
          period: selectedPeriod,
          viaVoice,
          createdAtMs: Date.now(),
        });
      }

      const persistAssistantTurn = (replyText: string, actionSummary = '') => {
        if (!user || !isUnlocked || !replyText.trim()) return;
        void appendClaraMessage(user.uid, {
          sender: 'assistant',
          text: replyText.trim(),
          channel,
          period: selectedPeriod,
          viaVoice: false,
          actionSummary,
          createdAtMs: Date.now() + 1,
        });
        if (claraMessages.length > 82) {
          void pruneOldClaraMessages(user.uid, claraMessages, 70);
        }
      };

      const isBenchStale =
        !currentBenchmarks?.fetchedAt ||
        Date.now() - new Date(currentBenchmarks.fetchedAt).getTime() > 30 * 60 * 1000;
      const isRatesStale =
        !currentRates?.updatedAt ||
        Date.now() - new Date(currentRates.updatedAt).getTime() > 30 * 60 * 1000;
      const explicitInternetAsk =
        /\b(actualiz|en internet|de internet|hoy|mercado|valores de hoy|inflacion|inflación|aumentar|aumento|poco|mucho|coaching|monotributo|arca|afip|recategor|negocio|inversion|plazo\s+fijo|fci|euro|mep|blue|dolar|dólar|usd|oficial|canasta|jubil|comercio|cotiz|wifi|wi-fi|dato)\b/i.test(
          question
        );

      if (user && isUnlocked && isOnline) {
        try {
          idToken = await user.getIdToken();
          if (idToken && (!currentRates || !currentBenchmarks || isRatesStale || isBenchStale || explicitInternetAsk)) {
            const needRates = !currentRates || isRatesStale || explicitInternetAsk;
            const needBench = !currentBenchmarks || isBenchStale || explicitInternetAsk;
            const suffix = explicitInternetAsk ? '?refresh=1' : '';
            if (needRates || needBench) {
              const [rRes, bRes] = await Promise.allSettled([
                needRates
                  ? fetch(`/api/exchange-rates${suffix}`, {
                      headers: { Authorization: `Bearer ${idToken}` },
                      signal: AbortSignal.timeout(4500),
                    })
                  : Promise.resolve(null),
                needBench
                  ? fetch(`/api/argentina-benchmarks${suffix}`, {
                      headers: { Authorization: `Bearer ${idToken}` },
                      signal: AbortSignal.timeout(4500),
                    })
                  : Promise.resolve(null),
              ]);
              if (rRes.status === 'fulfilled' && rRes.value && rRes.value.ok) {
                const rJson = await safeReadJson<ExchangeRatesData>(rRes.value);
                if (rJson?.rates) {
                  currentRates = rJson;
                  setRatesData(rJson);
                  writeCachedRates(rJson);
                }
              }
              if (bRes.status === 'fulfilled' && bRes.value && bRes.value.ok) {
                const bJson = await safeReadJson<ArgentinaBenchmarksData>(bRes.value);
                if (bJson?.monotributo?.scales?.A) {
                  currentBenchmarks = bJson;
                  setBenchmarksData(bJson);
                  writeCachedBenchmarks(bJson);
                }
              }
            }
          }
        } catch {
          // Use existing cached state seamlessly
        }
      }

      const browserOnline = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
      const isTinyGreeting =
        /^(?:hola+|holi+|buen\s+d[ií]a|buenas\s+tardes|buenas\s+noches|gracias|mil\s+gracias|muchas\s+gracias|chau|nos\s+vemos|ok|okey|dale|listo)[!.,?\s]*$/i.test(
          trimmedQuestion
        );

      let attemptedOnlineAi = false;

      // Always ask real Gemini (/api/assistant) FIRST when online so Clara reads every word in context
      // and offline regex heuristics can never hijack or misinterpret her actual question.
      if (isOnline && browserOnline && idToken && !isTinyGreeting) {
        attemptedOnlineAi = true;
        try {
          const payload = buildAssistantSummaryPayload({
            selectedPeriod,
            defaultCurrency: settings.defaultCurrency,
            transactions,
            budgets,
            goals,
            invoices,
            ratesData: currentRates,
            serviceRates,
            servicePlans,
            benchmarks: currentBenchmarks,
            paymentReminders,
            automationRules,
            agendaItems,
            calendarEvents,
            calendarSyncedAt,
            calendarConnectedInSession,
            memories: claraMemories,
            fitnessWorkouts,
            fitnessCheckins,
            fitnessProfile,
            question,
            history: effectiveHistory,
          });
          const aiRes = await fetch('/api/assistant', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${idToken}`,
            },
            body: JSON.stringify(payload),
            signal: AbortSignal.timeout(40000),
          });
          if (aiRes.ok) {
            const aiData = await safeReadJson<{
              reply?: string;
              sources?: AssistantGroundingSource[];
              memoriesToUpsert?: ClaraMemoryDraft[];
              actions?: ClaraDataAction[];
            }>(aiRes);
            if (aiData && typeof aiData.reply === 'string' && aiData.reply.trim()) {
              let finalReply = aiData.reply.trim();
              let appliedChanges: string[] = [];
              let appliedCards: ClaraActionCard[] = [];
              const aiActions = Array.isArray(aiData.actions) ? aiData.actions : [];
              const aiMemories = Array.isArray(aiData.memoriesToUpsert)
                ? aiData.memoriesToUpsert
                : [];

              if (user && (aiActions.length > 0 || aiMemories.length > 0)) {
                try {
                  const execRes = await executeClaraDataActionsAndMemories({
                    uid: user.uid,
                    actions: aiActions,
                    memoriesToUpsert: aiMemories,
                    context: {
                      selectedPeriod,
                      defaultCurrency: settings.defaultCurrency,
                      transactions,
                      budgets,
                      goals,
                      invoices,
                      paymentReminders,
                      serviceRates,
                      servicePlans,
                      automationRules,
                      agendaItems,
                      settings,
                      runPendingAutomations,
                      onCelebration: (goalName) => setCelebratingGoalName(goalName),
                      onSyncAgendaToGoogle: queueOrPushAgendaGoogleOp,
                    },
                    runMutation,
                  });
                  appliedChanges = [
                    ...execRes.appliedChanges,
                    ...execRes.memoryTopics.map((t) => `Memoria: ${t}`),
                  ];
                  appliedCards = execRes.appliedCards;
                  if (execRes.failedChanges.length > 0) {
                    finalReply = `${finalReply}\n\n(No pude actualizar: ${execRes.failedChanges.join(
                      ', '
                    )}.)`;
                  }
                } catch {
                  finalReply = `${finalReply}\n\n(No pude guardar algunos cambios en la base; probá de nuevo en un momento.)`;
                }
              }

              persistAssistantTurn(finalReply, appliedChanges.join(' · '));
              return {
                reply: finalReply,
                sources:
                  Array.isArray(aiData.sources) && aiData.sources.length > 0
                    ? aiData.sources
                    : undefined,
                appliedChanges: appliedChanges.length > 0 ? appliedChanges : undefined,
                appliedCards: appliedCards.length > 0 ? appliedCards : undefined,
              };
            }
          }
        } catch {
          // Fall through to honest retry or offline handler below
        }
      }

      // Offline path (or fallback if /api/assistant was unreachable / timed out / returned an error)
      const result = askClaraWithActions({
        selectedPeriod,
        transactions,
        budgets,
        goals,
        goalContributions,
        invoices,
        ratesData: currentRates,
        benchmarks: currentBenchmarks,
        serviceRates,
        servicePlans,
        paymentReminders,
        automationRules,
        calendarEvents,
        calendarSyncedAt,
        calendarConnected: calendarConnectedInSession,
        defaultCurrency: settings.defaultCurrency,
        question,
        history: effectiveHistory,
        memories: claraMemories,
        fitnessWorkouts,
        fitnessCheckins,
        fitnessProfile,
      });

      const offlineAgendaParse = parseOfflineAgendaDirectives({
        question: trimmedQuestion,
        todayYmd: getTodayDateStr(),
        agendaItems,
        calendarEvents,
        reminders: paymentReminders,
      });

      const offlineActions: ClaraDataAction[] = [...(result.actionsToExecute || [])];
      if (offlineAgendaParse.actions.length > 0) {
        offlineActions.push(...offlineAgendaParse.actions);
      }
      if (result.transactionToCreate) {
        offlineActions.push({
          actionType: 'create_transaction',
          txType: result.transactionToCreate.type,
          description: result.transactionToCreate.description,
          amount: result.transactionToCreate.amount,
          currency: result.transactionToCreate.currency,
          category: result.transactionToCreate.category,
          date: result.transactionToCreate.date,
          notes: result.transactionToCreate.notes,
          summaryLabel: `${result.transactionToCreate.type === 'income' ? 'Ingreso' : 'Gasto'}: ${
            result.transactionToCreate.description
          }`,
        });
      }
      if (result.invoiceToCreate) {
        offlineActions.push({
          actionType: 'create_invoice',
          ...result.invoiceToCreate,
          summaryLabel: `Factura archivada (${result.invoiceToCreate.voucherType})`,
        });
      }
      if (result.reminderToCreate) {
        offlineActions.push({
          actionType: 'create_reminder',
          ...result.reminderToCreate,
          summaryLabel: `Recordatorio: ${result.reminderToCreate.name}`,
        });
      }
      if (result.automationRuleToCreate) {
        offlineActions.push({
          actionType: 'create_automation_rule',
          name: result.automationRuleToCreate.name,
          streamType: result.automationRuleToCreate.streamType,
          platformOrClient: result.automationRuleToCreate.platformOrClient,
          ruleKind: result.automationRuleToCreate.kind,
          category: result.automationRuleToCreate.category,
          amount: result.automationRuleToCreate.amount,
          currency: result.automationRuleToCreate.currency,
          cadence: result.automationRuleToCreate.cadence,
          dueDay: result.automationRuleToCreate.dueDay,
          allocateGoalId: result.automationRuleToCreate.allocateGoalId,
          allocateGoalName: result.automationRuleToCreate.allocateGoalName,
          allocatePct: result.automationRuleToCreate.allocatePct,
          requiresInvoice: result.automationRuleToCreate.requiresInvoice,
          enabled: result.automationRuleToCreate.enabled,
          notes: result.automationRuleToCreate.notes,
          summaryLabel: `Automatización: ${result.automationRuleToCreate.name}`,
        });
      }
      if (result.executeAutomationAction) {
        offlineActions.push({
          actionType: 'execute_pending_automations',
          summaryLabel: 'Automatizaciones aplicadas',
        });
      }
      const offlineMemories = result.memoriesToUpsert || [];

      if (offlineActions.length > 0 || offlineMemories.length > 0) {
        if (!user) {
          return {
            reply:
              'Necesito que inicies sesión primero para poder guardar esos cambios en tu cuenta.',
          };
        }
        try {
          const execRes = await executeClaraDataActionsAndMemories({
            uid: user.uid,
            actions: offlineActions,
            memoriesToUpsert: offlineMemories,
            context: {
              selectedPeriod,
              defaultCurrency: settings.defaultCurrency,
              transactions,
              budgets,
              goals,
              invoices,
              paymentReminders,
              serviceRates,
              servicePlans,
              automationRules,
              agendaItems,
              settings,
              runPendingAutomations,
              onCelebration: (goalName) => setCelebratingGoalName(goalName),
              onSyncAgendaToGoogle: queueOrPushAgendaGoogleOp,
            },
            runMutation,
          });
          const appliedChanges = [
            ...execRes.appliedChanges,
            ...execRes.memoryTopics.map((t) => `Memoria: ${t}`),
          ];
          const baseReply = offlineAgendaParse.handled ? offlineAgendaParse.reply : result.reply;
          const finalReply =
            execRes.failedChanges.length > 0
              ? `${baseReply}\n\n(No pude completar: ${execRes.failedChanges.join(', ')}.)`
              : baseReply;
          persistAssistantTurn(finalReply, appliedChanges.join(' · '));
          return {
            reply: finalReply,
            appliedChanges: appliedChanges.length > 0 ? appliedChanges : undefined,
            appliedCards: execRes.appliedCards.length > 0 ? execRes.appliedCards : undefined,
          };
        } catch (err) {
          const errReply = `Entendí el cambio, pero no lo pude guardar todavía: ${
            err instanceof Error ? err.message : 'error al escribir en la base'
          }. Revisá e intentá de nuevo.`;
          persistAssistantTurn(errReply);
          return { reply: errReply };
        }
      }

      if (offlineAgendaParse.handled) {
        persistAssistantTurn(offlineAgendaParse.reply);
        return { reply: offlineAgendaParse.reply };
      }

      // If we actually tried online AI and it failed/timed out, never silently give an unrelated guessed reply.
      if (attemptedOnlineAi && result.isFallbackReply) {
        const retryReply =
          'Tuve un cortecito recién y no llegué a leer bien tu pregunta. ¿Me la mandás de nuevo en unos segundos así te respondo justo lo que me preguntaste?';
        persistAssistantTurn(retryReply);
        return { reply: retryReply };
      }

      persistAssistantTurn(result.reply);
      return { reply: result.reply };
    },
    [
      user,
      isUnlocked,
      isOnline,
      runMutation,
      runPendingAutomations,
      queueOrPushAgendaGoogleOp,
      selectedPeriod,
      transactions,
      budgets,
      goals,
      goalContributions,
      invoices,
      paymentReminders,
      automationRules,
      agendaItems,
      calendarEvents,
      calendarSyncedAt,
      calendarConnectedInSession,
      ratesData,
      benchmarksData,
      serviceRates,
      servicePlans,
      settings,
      claraMemories,
      claraMessages,
      fitnessWorkouts,
      fitnessCheckins,
      fitnessProfile,
    ]
  );

  const handleFloatingChatSend = useCallback(
    async (question: string, history: AssistantChatHistoryItem[], viaVoice = false) => {
      return askContadoraLocal(question, history, 'floating', viaVoice);
    },
    [askContadoraLocal]
  );

  const getAuthToken = useCallback(async (): Promise<string | null> => {
    if (user) {
      try {
        const token = await user.getIdToken();
        if (token) return token;
      } catch {
        // fall through to PIN session token if present
      }
    }
    return pinSessionToken || null;
  }, [user, pinSessionToken]);

  const handleGoogleSignIn = async () => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError(
        'Necesitás conexión a internet para iniciar sesión con Gmail. Consejo: usá «Bloquear» en lugar de «Salir» para poder entrar sin internet con tu PIN o huella.'
      );
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const isOwner = await isAuthorizedOwnerUser(cred.user);
      if (!isOwner) {
        clearInMemoryGoogleAccessToken();
        await signOut(auth);
        setAuthError(
          'Acceso denegado. Elegí la cuenta de Gmail autorizada para esta aplicación privada.'
        );
        return;
      }
      setUser(cred.user);
      setAuthError(null);
      setPinUnlocked(true);
      setManualPrivacyLock(false);
      setPinPreVerified(false);
      setAuthReady(true);
      void ensureOwnerBootstrap(cred.user).catch((err) => {
        console.warn('Bootstrap en segundo plano pendiente:', err);
      });
    } catch (err) {
      setAuthError(formatGoogleAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePinLogin = async (pin: string) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setAuthError(
        'Para entrar con PIN después de cerrar sesión necesitás conexión una vez. Luego con «Bloquear» funciona sin internet.'
      );
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/security/pin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
        signal: AbortSignal.timeout(6000),
      });
      const data = await safeReadJson<{
        unlocked?: boolean;
        sessionToken?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.unlocked || !data?.sessionToken) {
        setAuthError(data?.error || 'PIN incorrecto.');
        return;
      }
      setPinSessionToken(data.sessionToken);
      setPinPreVerified(true);
      if (user) {
        setPinUnlocked(true);
        await saveOfflinePinVerifier(user.uid, pin, security?.pinUpdatedAt);
      }
    } catch {
      setAuthError('No se pudo verificar el PIN con el servidor.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyPin = async (pin: string) => {
    if (!user) return;
    setAuthBusy(true);
    setAuthError(null);
    const expectedPinUpdatedAt = security?.pinUpdatedAt || '';
    try {
      // First check offline mode or local PBKDF2 verifier so PIN unlocks seamlessly without internet
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        const localRes = await verifyOfflinePin(user.uid, pin, expectedPinUpdatedAt);
        if (localRes === 'valid') {
          setPinUnlocked(true);
          return;
        }
        if (localRes === 'invalid') {
          setAuthError('PIN incorrecto.');
          return;
        }
        if (localRes === 'stale') {
          setAuthError(
            'Tu PIN cambió desde otro dispositivo. Conectate una vez con Wi-Fi para validar el nuevo PIN.'
          );
          return;
        }
        setAuthError(
          'Desbloqueá una vez con conexión en este navegador para guardar el acceso offline de tu PIN.'
        );
        return;
      }

      const token = await user.getIdToken();
      const res = await fetch('/api/security/pin/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          pin,
          pinHash: security?.pinEnabled ? security.pinHash : '',
          pinSalt: security?.pinEnabled ? security.pinSalt : '',
        }),
        signal: AbortSignal.timeout(4500),
      });
      const data = await safeReadJson<{ unlocked?: boolean; error?: string }>(res);
      if (res.ok && data?.unlocked) {
        await saveOfflinePinVerifier(user.uid, pin, expectedPinUpdatedAt);
        setPinUnlocked(true);
        return;
      }
      setAuthError(data?.error || 'PIN incorrecto.');
    } catch {
      // Fallback to local verifier if request errored due to flaky network
      const localRes = await verifyOfflinePin(user.uid, pin, expectedPinUpdatedAt);
      if (localRes === 'valid') {
        setPinUnlocked(true);
        return;
      }
      setAuthError(
        localRes === 'invalid'
          ? 'PIN incorrecto.'
          : localRes === 'stale'
          ? 'Tu PIN cambió desde otro dispositivo. Conectate una vez con Wi-Fi para validarlo.'
          : 'No se pudo verificar el PIN.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfigurePin = async (pin: string) => {
    if (!user) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      throw new Error('Conectate un momento a internet para configurar o cambiar tu PIN en la nube.');
    }
    await runMutation(async () => {
      const token = await user.getIdToken();
      const res = await fetch('/api/security/pin/hash', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pin }),
        signal: AbortSignal.timeout(8000),
      });
      const data = await safeReadJson<{
        pinHash?: string;
        pinSalt?: string;
        pinUpdatedAt?: string;
        error?: string;
      }>(res);
      if (!res.ok || !data?.pinHash || !data?.pinSalt || !data?.pinUpdatedAt) {
        throw new Error(data?.error || 'No se pudo generar el hash del PIN.');
      }
      await saveSecurityPin(user.uid, {
        pinHash: data.pinHash,
        pinSalt: data.pinSalt,
        pinUpdatedAt: data.pinUpdatedAt,
      });
      await saveOfflinePinVerifier(user.uid, pin, data.pinUpdatedAt);
      setServerPinMode((prev) => (prev === 'env' ? 'env' : 'owner_hash'));
      setPinUnlocked(true);
    });
  };

  const handleBiometricUnlock = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (user) {
        const res = await verifyDeviceBiometric(user.uid);
        if (res.ok) {
          setPinUnlocked(true);
          setManualPrivacyLock(false);
          return;
        }
        setAuthError(res.error || 'No se pudo verificar tu huella.');
        return;
      }

      const bioInfo = getEnrolledBiometricInfo();
      if (!bioInfo || !bioInfo.isAuthorizedOwner) {
        setAuthError(
          'Todavía no registraste tu huella en este dispositivo.'
        );
        return;
      }
      const res = await verifyDeviceBiometric(bioInfo.uid);
      if (res.ok) {
        setPinPreVerified(true);
        return;
      }
      setAuthError(res.error || 'No se pudo verificar tu huella.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleEnableBiometric = async (): Promise<{ ok: boolean; error?: string }> => {
    if (!user || !user.email) return { ok: false, error: 'Iniciá sesión primero.' };
    const res = await enrollDeviceBiometric(user.uid, user.email);
    if (res.ok) {
      setBiometricEnrolled(true);
      setBiometricSupported(true);
    }
    return res;
  };

  const handleDisableBiometric = () => {
    clearBiometricEnrollment();
    setBiometricEnrolled(false);
  };

  const handleLock = () => {
    setPrivacyVeilActive(false);
    if (pinLockAvailable) {
      setPinUnlocked(false);
    } else {
      setManualPrivacyLock(true);
    }
    setFarewellScreen(true);
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      const prevUid = user?.uid;
      clearInMemoryGoogleAccessToken();
      await signOut(auth);
      if (prevUid) {
        clearCachedCalendarEvents(prevUid);
        clearGoogleSyncQueue(prevUid);
      }
      clearAllPrivateClientStorage(prevUid);
      markPendingCloudWrites(false);
      void clearWorkerAlertsSnapshot();
      setCalendarConnectedInSession(false);
      setGoogleCalendarNeedsReconnect(false);
      setGoogleSyncQueueCount(0);
      setAgendaItems([]);
      setCalendarEvents([]);
      setCalendarSyncedAt(null);
      calendarFetchedThisSessionRef.current = false;
      setPinUnlocked(false);
      setManualPrivacyLock(false);
      setPrivacyVeilActive(false);
      setPinSessionToken(null);
      setPinPreVerified(false);
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      setGoalContributions([]);
      setInvoices([]);
      setServiceRates(null);
      setServicePlans([]);
      setClaraMemories([]);
      setClaraMessages([]);
      setAlertStates([]);
      setFloatingChatOpen(false);
      setFarewellScreen(true);
    } finally {
      setAuthBusy(false);
    }
  };

  if (farewellScreen) {
    return (
      <div className="h-full w-full overflow-hidden bg-[#FBF5E6] flex items-center justify-center p-4 text-[#4A2E1B]">
        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          className="doodle-card max-w-sm w-full p-6 text-center space-y-4"
        >
          <motion.div
            animate={{ y: [0, -5, 0] }}
            transition={{ repeat: Infinity, duration: 2.2, ease: 'easeInOut' }}
            className="flex justify-center"
          >
            <IllustrationImg
              src={ILLUSTRATIONS.metas}
              alt="Frasquito despidiéndose"
              className="w-24 h-24"
            />
          </motion.div>
          <div className="space-y-1">
            <h1 className="font-display font-bold text-2xl text-[#4A2E1B]">¡Hasta luego!</h1>
            <p className="text-xs sm:text-sm text-[#7B583E]">
              Tus datos quedaron guardados y sincronizados en tu espacio privado.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setFarewellScreen(false)}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2 font-display font-bold text-sm cursor-pointer"
          >
            Volver a entrar
          </button>
        </motion.div>
      </div>
    );
  }

  if (!authReady || (user && !securityLoaded)) {
    return (
      <div className="h-full w-full overflow-hidden bg-[#FBF5E6] relative flex items-center justify-center p-4 text-[#4A2E1B]">
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 bottom-0 h-36 sm:h-48 bg-[#FCE79C]/65 rounded-t-[55%]"
        />
        <div className="doodle-card relative z-10 max-w-[350px] sm:max-w-sm w-full px-6 py-8 sm:py-10 text-center flex flex-col items-center gap-4">
          <motion.div
            animate={{ y: [0, -6, 0] }}
            transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
          >
            <IllustrationImg
              src={ILLUSTRATIONS.inicio}
              alt="Frasquito cargando"
              className="w-28 h-28 sm:w-32 sm:h-32"
            />
          </motion.div>
          <div className="space-y-1">
            <h1 className="font-display font-bold text-2xl sm:text-[26px] text-[#4A2E1B] leading-tight">
              Creando la vida que sueño
            </h1>
            <p className="text-xs sm:text-sm text-[#7B583E]">
              {isOnline ? 'Iniciando app...' : 'Abriendo copia local...'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-2 pt-1" aria-hidden="true">
            <span className="w-10 h-2.5 rounded-full bg-[#FCE79C] border border-[#4A2E1B]/25 animate-pulse" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FCE79C] border border-[#4A2E1B]/25" />
            <span className="w-2.5 h-2.5 rounded-full bg-[#FCE79C] border border-[#4A2E1B]/25" />
          </div>
        </div>
      </div>
    );
  }

  if (!user) {
    const signedOutBioInfo = getEnrolledBiometricInfo();
    const signedOutBioReady = Boolean(
      signedOutBioInfo && signedOutBioInfo.isAuthorizedOwner
    );
    return (
      <AuthGate
        mode="signin"
        authError={authError}
        busy={authBusy}
        isOnline={isOnline}
        pinPreVerified={pinPreVerified}
        biometricReady={signedOutBioReady}
        onGoogleSignIn={handleGoogleSignIn}
        onPinLogin={handlePinLogin}
        onVerifyPin={handleVerifyPin}
        onBiometricUnlock={handleBiometricUnlock}
        onCancelPinPreVerify={() => {
          setPinPreVerified(false);
          setPinSessionToken(null);
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  if (needsPinUnlock) {
    return (
      <AuthGate
        mode="pin"
        authError={authError}
        busy={authBusy}
        isOnline={isOnline}
        pinPreVerified={pinPreVerified}
        biometricReady={Boolean(user && biometricEnrolled)}
        onGoogleSignIn={handleGoogleSignIn}
        onPinLogin={handlePinLogin}
        onVerifyPin={handleVerifyPin}
        onBiometricUnlock={handleBiometricUnlock}
        onSignOut={handleSignOut}
      />
    );
  }

  if (manualPrivacyLock) {
    return (
      <AuthGate
        mode="privacy_lock"
        authError={authError}
        busy={authBusy}
        isOnline={isOnline}
        pinPreVerified={false}
        biometricReady={Boolean(user && biometricEnrolled)}
        onGoogleSignIn={handleGoogleSignIn}
        onPinLogin={handlePinLogin}
        onVerifyPin={handleVerifyPin}
        onBiometricUnlock={handleBiometricUnlock}
        onLocalUnlock={() => {
          setAuthError(null);
          setManualPrivacyLock(false);
        }}
        onSignOut={handleSignOut}
      />
    );
  }

  const activeNavMeta = NAV_ITEMS.find((item) => item.id === activeSection);
  const previousSectionId = navHistory[navHistory.length - 1];
  const previousNavMeta = previousSectionId
    ? NAV_ITEMS.find((item) => item.id === previousSectionId)
    : undefined;
  const backButtonLabel = previousNavMeta
    ? previousNavMeta.shortLabel
    : 'Inicio';

  const hasClaraAlerts = Boolean(
    remindersOverview.urgentItems.length > 0 ||
      remindersOverview.hasMonotributoInvoiceWarning ||
      remindersOverview.unbilledIncomeStreams.length > 0 ||
      calendarOverview.anticipationEvents.length > 0 ||
      automationOverview.dueNowRules.length > 0 ||
      automationOverview.unlinkedSecretariaPlans.length > 0
  );

  const renderTopSyncBadge = (compact = false) => {
    if (!isOnline) {
      return (
        <span
          title={
            hasPendingCloudWrites
              ? 'Guardado en este dispositivo. Se subirá automáticamente al volver internet.'
              : 'Sin conexión · Modo local activo'
          }
          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/35 bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-bold text-[#4A2E1B] whitespace-nowrap shrink-0"
        >
          <CloudOff className="w-3 h-3 text-[#B85B14]" />
          {!compact && <span>{hasPendingCloudWrites ? 'Pendiente' : 'Local'}</span>}
        </span>
      );
    }
    if (syncError) {
      return (
        <span
          role="alert"
          title={syncError}
          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B] bg-[#FAD3CB] px-2 py-0.5 text-[10.5px] font-bold text-[#4A2E1B] whitespace-nowrap shrink-0 max-w-[130px] truncate"
        >
          <AlertCircle className="w-3 h-3 shrink-0" />
          <span className="truncate">Error sync</span>
        </span>
      );
    }
    if (cloudSyncing || hasPendingCloudWrites) {
      return (
        <button
          type="button"
          onClick={() => void syncAllDevicesNow(true)}
          title="Subiendo cambios pendientes a tu nube privada"
          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-bold text-[#4A2E1B] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Loader2 className="w-3 h-3 animate-spin text-[#B85B14]" />
          {!compact && <span>Sincronizando</span>}
        </button>
      );
    }
    if (saveStatus === 'saving') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#FCE79C] px-2 py-0.5 text-[10.5px] font-bold text-[#4A2E1B] whitespace-nowrap shrink-0">
          <Loader2 className="w-3 h-3 animate-spin text-[#B85B14]" />
          {!compact && <span>Guardando</span>}
        </span>
      );
    }
    if (saveStatus === 'saved') {
      return (
        <button
          type="button"
          onClick={() => void syncAllDevicesNow(true)}
          title="Sincronizar tus dispositivos ahora"
          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/30 bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 py-0.5 text-[10.5px] font-bold text-[#3C6E29] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Check className="w-3 h-3" />
          {!compact && <span>Guardado</span>}
        </button>
      );
    }
    if (!compact) {
      return (
        <button
          type="button"
          onClick={() => void syncAllDevicesNow(true)}
          title="Sincronizar datos y verificar actualizaciones"
          className="inline-flex items-center gap-1 rounded-full border border-[#4A2E1B]/15 bg-[#FFFDF7] hover:bg-[#FCE79C]/50 px-2 py-0.5 text-[10.5px] font-semibold text-[#3C6E29] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Cloud className="w-3 h-3" />
          <span>Al día</span>
        </button>
      );
    }
    return null;
  };

  return (
    <div className="h-full w-full overflow-hidden bg-[#FBF5E6] text-[#4A2E1B] flex flex-col md:flex-row relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 right-0 w-72 h-40 bg-[#FCE79C]/45 rounded-tl-[80%] -z-0"
      />

      <Navigation
        activeSection={activeSection}
        onSelect={(s) => navigateToSection(s)}
        onQuickAddTransaction={(type) => {
          setEditingTx(null);
          setTxModalDraft(null);
          setTxModalType(type);
          setTxModalOpen(true);
        }}
        pinEnabled={pinLockAvailable}
        discreetMode={discreetMode}
        onToggleDiscreetMode={handleToggleDiscreetMode}
        isOnline={isOnline}
        hasPendingCloudWrites={hasPendingCloudWrites}
        saveStatus={saveStatus}
        syncError={syncError}
        cloudSyncing={cloudSyncing}
        onSyncNow={() => void syncAllDevicesNow(true)}
        hasClaraAlerts={hasClaraAlerts}
        onLock={handleLock}
        onSignOut={() => void handleSignOut()}
      />

      <main className="order-1 md:order-2 flex-1 min-w-0 min-h-0 relative z-10 px-2 min-[360px]:px-3 sm:px-5 lg:px-7 py-1.5 min-[360px]:py-2 sm:py-3 lg:py-4 overflow-hidden flex flex-col max-w-[1360px] mx-auto w-full">
        {/* 1) MOBILE NATIVE TOP APP BAR (< 768px) — adapts cleanly down to 300px-360px screens */}
        <header className="md:hidden shrink-0 h-[48px] min-[360px]:h-[52px] pb-1.5 mb-1.5 border-b border-[#4A2E1B]/12 flex items-center justify-between gap-1 min-[360px]:gap-2 pt-safe">
          {activeSection === 'inicio' ? (
            <div className="flex items-center gap-1.5 min-[360px]:gap-2 min-w-0">
              <IllustrationImg src={ILLUSTRATIONS.inicio} alt="" className="w-8 h-8 min-[360px]:w-10 min-[360px]:h-10 shrink-0" />
              <span className="font-display font-bold text-[13.5px] min-[360px]:text-base text-[#4A2E1B] truncate">
                Creando <span className="hidden min-[390px]:inline">la vida que sueño</span>
                <span className="min-[390px]:hidden">mi vida</span>
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={navigateBack}
              aria-label={`Volver a ${backButtonLabel}`}
              className="inline-flex items-center justify-center gap-0.5 pl-1.5 pr-1.5 min-[360px]:pr-2.5 py-1 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B]/30 active:scale-95 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[34px] min-w-[34px] min-[360px]:min-h-[36px] min-[360px]:min-w-[36px] shrink-0 whitespace-nowrap"
            >
              <ChevronLeft className="w-4 h-4 min-[360px]:-ml-0.5 shrink-0" />
              <span className="hidden min-[360px]:inline max-w-[68px] truncate">{backButtonLabel}</span>
            </button>
          )}

          {activeSection !== 'inicio' && (
            <span className="font-display font-bold text-[13px] min-[360px]:text-[14px] text-[#4A2E1B] truncate px-1 text-center flex-1 min-w-0">
              {activeNavMeta?.shortLabel || activeNavMeta?.label || ''}
            </span>
          )}

          <div className="flex items-center gap-1 min-[360px]:gap-1.5 shrink-0">
            {renderTopSyncBadge(true)}

            <button
              type="button"
              onClick={handleToggleDiscreetMode}
              aria-label={discreetMode ? 'Mostrar montos' : 'Ocultar montos'}
              title={discreetMode ? 'Mostrar montos' : 'Ocultar montos (modo discreto)'}
              className={`${
                activeSection === 'inicio' ? 'flex' : 'hidden min-[380px]:flex'
              } w-8 h-8 min-[360px]:w-10 min-[360px]:h-10 rounded-full border-2 active:scale-95 items-center justify-center cursor-pointer shrink-0 ${
                discreetMode
                  ? 'border-[#4A2E1B] bg-[#FCE79C] text-[#4A2E1B]'
                  : 'border-[#4A2E1B]/30 bg-[#FFFDF7] text-[#4A2E1B]'
              }`}
            >
              {discreetMode ? (
                <EyeOff className="w-4 h-4 min-[360px]:w-5 min-[360px]:h-5" />
              ) : (
                <Eye className="w-4 h-4 min-[360px]:w-5 min-[360px]:h-5" />
              )}
            </button>

            {activeSection !== 'asistente' && (
              <button
                type="button"
                onClick={() => setFloatingChatOpen(true)}
                aria-label="Abrir chat rápido con Clara"
                title="Consultar a Clara"
                className="relative w-8 h-8 min-[360px]:w-10 min-[360px]:h-10 rounded-full border-2 border-[#4A2E1B] bg-[#FAF4E4] active:scale-95 flex items-center justify-center cursor-pointer shrink-0 overflow-hidden"
              >
                <img
                  src={ILLUSTRATIONS.contadoraAvatar}
                  alt="Clara"
                  className="w-full h-full object-cover object-center scale-[1.06] select-none pointer-events-none"
                  draggable={false}
                />
              </button>
            )}

            {activeSection === 'inicio' ? (
              <button
                type="button"
                onClick={handleLock}
                aria-label="Bloquear app"
                title="Bloquear app"
                className="w-8 h-8 min-[360px]:w-10 min-[360px]:h-10 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B]/30 hover:bg-[#FCE79C] active:scale-95 flex items-center justify-center text-[#4A2E1B] cursor-pointer shrink-0"
              >
                <Lock className="w-4 h-4 min-[360px]:w-5 min-[360px]:h-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setEditingTx(null);
                  setTxModalDraft(null);
                  setTxModalType('expense');
                  setTxModalOpen(true);
                }}
                aria-label="Registrar movimiento rápido"
                className="inline-flex items-center justify-center gap-1 px-2 min-[360px]:px-2.5 py-1 rounded-full bg-[#FCE79C] border-2 border-[#4A2E1B] active:scale-95 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[36px] min-w-[36px] shrink-0 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden min-[360px]:inline">Anotar</span>
              </button>
            )}
          </div>
        </header>

        {/* 2) TABLET NATIVE CONTEXT BAR (768px - 1023px) */}
        <header className="hidden md:flex lg:hidden shrink-0 pb-1.5 mb-1.5 border-b border-[#4A2E1B]/12 items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {activeSection !== 'inicio' && (
              <button
                type="button"
                onClick={navigateBack}
                aria-label={`Volver a ${backButtonLabel}`}
                className="inline-flex items-center gap-0.5 pl-1.5 pr-2.5 py-1 rounded-full bg-[#FFFDF7] border-2 border-[#4A2E1B]/30 hover:border-[#4A2E1B] active:scale-95 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[36px] shrink-0 whitespace-nowrap"
              >
                <ChevronLeft className="w-4 h-4 -ml-0.5 shrink-0" />
                <span>{backButtonLabel}</span>
              </button>
            )}
            <div className="flex items-center gap-1.5 text-xs font-display font-bold text-[#7B583E] min-w-0 truncate">
              <button
                type="button"
                onClick={() => navigateToSection('inicio')}
                className="hover:text-[#4A2E1B] cursor-pointer truncate"
              >
                Inicio
              </button>
              {activeSection !== 'inicio' && (
                <>
                  <span aria-hidden="true">›</span>
                  <span className="text-[#4A2E1B] truncate">{activeNavMeta?.label}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {renderTopSyncBadge(false)}
          </div>
        </header>

        {/* 3) DESKTOP NATIVE CONTEXT BREADCRUMB BAR (>= 1024px, shown in sub-sections) */}
        {activeSection !== 'inicio' && (
          <header className="hidden lg:flex shrink-0 pb-1.5 mb-1.5 border-b border-[#4A2E1B]/10 items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={navigateBack}
                title="Volver a la pantalla anterior (Alt+Izquierda)"
                className="inline-flex items-center gap-0.5 pl-1.5 pr-2.5 py-0.5 rounded-full bg-[#FFFDF7] border border-[#4A2E1B]/25 hover:border-[#4A2E1B] hover:bg-[#FCE79C]/50 active:scale-95 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[30px] shrink-0 whitespace-nowrap transition-colors"
              >
                <ChevronLeft className="w-3.5 h-3.5 -ml-0.5 shrink-0" />
                <span>Volver a {backButtonLabel}</span>
              </button>
              <nav aria-label="Ruta de navegación" className="flex items-center gap-1.5 text-xs font-semibold text-[#7B583E] truncate">
                <button
                  type="button"
                  onClick={() => navigateToSection('inicio')}
                  className="hover:text-[#4A2E1B] hover:underline cursor-pointer"
                >
                  Inicio
                </button>
                <span aria-hidden="true">›</span>
                <span className="font-bold text-[#4A2E1B] truncate">{activeNavMeta?.label}</span>
              </nav>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleDiscreetMode}
                title="Ocultar o mostrar montos en pantalla"
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  discreetMode
                    ? 'border-[#4A2E1B] bg-[#FCE79C] text-[#4A2E1B]'
                    : 'border-[#4A2E1B]/20 bg-[#FFFDF7] text-[#7B583E] hover:bg-[#FCE79C]/40'
                }`}
              >
                {discreetMode ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                <span>{discreetMode ? 'Montos ocultos' : 'Ocultar montos'}</span>
              </button>
              {renderTopSyncBadge(false)}
            </div>
          </header>
        )}

        <AnimatePresence mode="wait">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14, ease: 'easeOut' }}
            className="flex-1 min-h-0 min-w-0 flex flex-col overflow-hidden"
          >
            {activeSection === 'inicio' && (
              <InicioSection
                selectedPeriod={selectedPeriod}
                onChangePeriod={setSelectedPeriod}
                availablePeriods={availablePeriods}
                transactions={transactions}
                budgets={budgets}
                goals={goals}
                projectionCount={projectionGoals.length}
                goalContributions={goalContributions}
                invoices={invoices}
                remindersOverview={remindersOverview}
                automationOverview={automationOverview}
                calendarOverview={calendarOverview}
                agendaItems={agendaItems}
                settings={settings}
                ratesData={ratesData}
                onNavigate={(s) => navigateToSection(s)}
                onQuickAddTransaction={(type, draft) => {
                  setEditingTx(null);
                  setTxModalDraft(draft || null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
                onSetAvailableBalance={async ({
                  currency,
                  period,
                  targetAmount,
                  baseAvailable,
                  existingAdjustmentTxs,
                  resetToAuto,
                }) => {
                  const newDelta = roundMoney(targetAmount - baseAvailable);
                  const shouldClear = Boolean(resetToAuto) || Math.abs(newDelta) < 0.01;
                  await runMutation(async () => {
                    if (shouldClear) {
                      for (const tx of existingAdjustmentTxs) {
                        await removeTransaction(user.uid, tx.id);
                      }
                      return;
                    }
                    const nextType: 'income' | 'expense' = newDelta > 0 ? 'income' : 'expense';
                    const payload = {
                      type: nextType,
                      description: 'Ajuste de saldo disponible',
                      amount: roundMoney(Math.abs(newDelta)),
                      currency,
                      category: nextType === 'income' ? 'Otros ingresos' : 'Otros gastos',
                      date: period === getCurrentPeriod() ? getTodayDateStr() : `${period}-01`,
                      notes: `${BALANCE_ADJUSTMENT_NOTE_PREFIX} Ajuste manual desde Inicio para reflejar tu dinero disponible real.`,
                    };
                    if (existingAdjustmentTxs.length > 0) {
                      await updateTransaction(user.uid, existingAdjustmentTxs[0].id, payload);
                      for (const extraTx of existingAdjustmentTxs.slice(1)) {
                        await removeTransaction(user.uid, extraTx.id);
                      }
                    } else {
                      await createTransaction(user.uid, payload);
                    }
                  });
                }}
              />
            )}

            {activeSection === 'agenda' && (
              <AgendaSection
                items={agendaItems}
                calendarEvents={visibleCalendarEvents}
                hiddenCalendarEventIds={hiddenCalendarEventIds}
                paymentReminders={paymentReminders}
                isOnline={isOnline}
                googleConnected={calendarConnectedInSession}
                googleSyncing={calendarLoading}
                googleSyncQueueCount={googleSyncQueueCount}
                googleCalendarNeedsReconnect={googleCalendarNeedsReconnect}
                googleSyncError={calendarError}
                googleLastSyncedAt={calendarSyncedAt}
                focusItemId={focusAgendaItemId}
                onClearFocusItem={() => setFocusAgendaItemId(null)}
                onSyncGoogle={() => syncGoogleCalendar(true)}
                onCreateItem={handleCreateAgendaItem}
                onUpdateItem={handleUpdateAgendaItem}
                onToggleComplete={handleToggleAgendaItem}
                onDeleteItem={handleDeleteAgendaItem}
                onDeleteCalendarEvent={handleDeleteCalendarEvent}
                onHideCalendarEvent={handleHideCalendarEvent}
                onUpdatePaymentReminder={async (id, next) => {
                  if (!user) return;
                  await runMutation(() => updatePaymentReminder(user.uid, id, next));
                }}
                onRemovePaymentReminder={async (id) => {
                  if (!user) return;
                  await runMutation(() => removePaymentReminder(user.uid, id));
                }}
                onAskClaraDay={(prompt) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: prompt });
                }}
              />
            )}

            {activeSection === 'avisos' && (
              <AvisosSection
                remindersOverview={remindersOverview}
                calendarOverview={calendarOverview}
                calendarLoading={calendarLoading}
                automationOverview={automationOverview}
                alertStates={alertStates}
                settings={settings}
                notificationPermission={notificationPermission}
                notificationsPreferred={notificationsPreferred}
                onEnableNativeNotifications={handleEnableNativeNotifications}
                onToggleNotificationsPreferred={handleToggleNotificationsPreferred}
                onTestNativeNotification={handleTestNativeNotification}
                onResolveAlert={handleResolveAlert}
                onRestoreAlert={handleRestoreAlert}
                onConnectCalendar={() => void syncGoogleCalendar(true)}
                onOpenAutomations={() => setAutomationModalOpen(true)}
                onNavigate={(s) => navigateToSection(s)}
                onAskClara={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
                onQuickAddTransaction={(type, draft) => {
                  setEditingTx(null);
                  setTxModalDraft(draft || null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
              />
            )}

            {activeSection === 'asistente' && (
              <AsistenteSection
                selectedPeriod={selectedPeriod}
                onChangePeriod={setSelectedPeriod}
                availablePeriods={availablePeriods}
                transactions={transactions}
                goals={goals}
                goalContributions={goalContributions}
                automationOverview={automationOverview}
                onOpenAutomations={() => setAutomationModalOpen(true)}
                settings={settings}
                busy={mutationBusy}
                onCreateTransaction={async (payload) => {
                  await runMutation(() => createTransaction(user.uid, payload));
                }}
                onCreateGoal={async (payload) => {
                  await runMutation(() => createGoal(user.uid, payload));
                }}
                onContributeGoal={async (goal, amount, date, note) => {
                  const res = await runMutation(() =>
                    contributeToGoal(user.uid, goal, amount, date, note)
                  );
                  return res.completedNow;
                }}
                onCelebration={(goalName) => setCelebratingGoalName(goalName)}
                onAskAssistant={async (summary, meta) => {
                  return askContadoraLocal(
                    summary.question || '',
                    summary.history,
                    'asistente',
                    Boolean(meta?.viaVoice)
                  );
                }}
                onEditAgendaItem={handleOpenAgendaItemFromChat}
                onUndoActionCard={handleUndoActionCard}
                isOnline={isOnline}
                getAuthToken={getAuthToken}
                onNavigate={(s) => navigateToSection(s)}
              />
            )}

            {activeSection === 'movimientos' && (
              <MovimientosSection
                transactions={transactions}
                busy={mutationBusy}
                onOpenNew={(type) => {
                  setEditingTx(null);
                  setTxModalDraft(null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
                onOpenEdit={(tx) => {
                  setTxModalDraft(null);
                  setEditingTx(tx);
                  setTxModalType(tx.type);
                  setTxModalOpen(true);
                }}
                onDelete={async (id) => {
                  await runMutation(() => removeTransaction(user.uid, id));
                }}
              />
            )}

            {activeSection === 'facturacion' && (
              <FacturacionSection
                invoices={invoices}
                transactions={transactions}
                selectedPeriod={selectedPeriod}
                defaultCurrency={settings.defaultCurrency}
                ratesData={ratesData}
                benchmarksData={benchmarksData}
                unbilledIncomeStreams={remindersOverview.unbilledIncomeStreams}
                busy={mutationBusy}
                onCreateInvoice={async (input, alsoAddIncome) => {
                  await runMutation(async () => {
                    await createInvoice(user.uid, input);
                    if (alsoAddIncome) {
                      const descParts = [
                        input.voucherType,
                        input.invoiceNumber ? `N° ${input.invoiceNumber}` : '',
                        input.studioOrClient ||
                          (input.pilatesMode === 'freelance' ? 'Freelance' : input.activity),
                      ].filter(Boolean);
                      await createTransaction(user.uid, {
                        type: 'income',
                        description: descParts.join(' · ').slice(0, 120),
                        amount: input.amount,
                        currency: input.currency,
                        category: input.activity,
                        date: input.date,
                        notes: input.description || 'Registrado desde Facturación mensual',
                      });
                    }
                  });
                }}
                onUpdateInvoice={async (id, existing, input) => {
                  await runMutation(() => updateInvoice(user.uid, id, existing, input));
                }}
                onSetInvoiceCollected={async (invoice, collected) => {
                  await runMutation(async () => {
                    const matchedTx = findMatchingIncomeForInvoice(invoice, transactions);
                    if (collected) {
                      if (!matchedTx) {
                        await createTransaction(user.uid, buildIncomeInputFromInvoice(invoice));
                      }
                    } else if (matchedTx) {
                      await removeTransaction(user.uid, matchedTx.id);
                    }
                  });
                }}
                onDeleteInvoice={async (id) => {
                  await runMutation(() => removeInvoice(user.uid, id));
                }}
                onAskAccountant={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
              />
            )}

            {activeSection === 'metas' && (
              <MetasSection
                goals={goals}
                defaultCurrency={settings.defaultCurrency}
                selectedPeriod={selectedPeriod}
                transactions={transactions}
                goalContributions={goalContributions}
                busy={mutationBusy}
                onCreateGoal={async (payload: {
                  name: string;
                  description: string;
                  targetAmount: number;
                  savedAmount: number;
                  currency: CurrencyCode;
                  targetDate: string;
                  illustration: GoalIllustrationKey;
                }) => {
                  await runMutation(() => createGoal(user.uid, payload));
                }}
                onUpdateGoal={async (id, payload) => {
                  await runMutation(() => updateGoal(user.uid, id, payload));
                }}
                onDeleteGoal={async (id) => {
                  await runMutation(() => removeGoal(user.uid, id));
                }}
                onContribute={async (goal, amount, date, note) => {
                  const res = await runMutation(() =>
                    contributeToGoal(user.uid, goal, amount, date, note)
                  );
                  return res.completedNow;
                }}
                onCompleteGoal={async (goal) => {
                  await runMutation(() => markGoalCompleted(user.uid, goal));
                }}
              />
            )}

            {activeSection === 'proyeccion' && (
              <ProyeccionSection
                projections={projectionGoals}
                goals={goals}
                transactions={transactions}
                ratesData={ratesData}
                benchmarksData={benchmarksData}
                defaultCurrency={settings.defaultCurrency}
                selectedPeriod={selectedPeriod}
                busy={mutationBusy}
                onCreateProjection={async (payload) => {
                  await runMutation(() => createProjectionGoal(user.uid, payload));
                }}
                onUpdateProjection={async (id, patch) => {
                  await runMutation(() => updateProjectionGoal(user.uid, id, patch));
                }}
                onDeleteProjection={async (id) => {
                  await runMutation(() => removeProjectionGoal(user.uid, id));
                }}
                onContributeGoal={async (goal, amount, date, note) => {
                  await runMutation(() => contributeToGoal(user.uid, goal, amount, date, note));
                }}
                onAskClara={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
              />
            )}

            {activeSection === 'presupuesto' && (
              <PresupuestoSection
                selectedPeriod={selectedPeriod}
                onChangePeriod={setSelectedPeriod}
                availablePeriods={availablePeriods}
                budgets={budgets}
                transactions={transactions}
                defaultCurrency={settings.defaultCurrency}
                alertThresholdPct={settings.monthlyBudgetAlertPct}
                busy={mutationBusy}
                onCreateBudget={async (payload) => {
                  await runMutation(() => createBudget(user.uid, payload));
                }}
                onUpdateBudget={async (id, payload) => {
                  await runMutation(() => updateBudget(user.uid, id, payload));
                }}
                onDeleteBudget={async (id) => {
                  await runMutation(() => removeBudget(user.uid, id));
                }}
              />
            )}

            {activeSection === 'historial' && (
              <HistorialSection
                transactions={transactions}
                budgets={budgets}
                goals={goals}
                goalContributions={goalContributions}
              />
            )}

            {activeSection === 'crecimiento' && (
              <CrecimientoSection
                transactions={transactions}
                goals={goals}
                defaultCurrency={settings.defaultCurrency}
                ratesData={ratesData}
                automationOverview={automationOverview}
                onOpenAutomations={() => setAutomationModalOpen(true)}
                onQuickAddTransaction={(type) => {
                  setEditingTx(null);
                  setTxModalDraft(null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
                onAskClara={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
              />
            )}

            {activeSection === 'fitness' && (
              <FitnessSection
                workouts={fitnessWorkouts}
                checkins={fitnessCheckins}
                profile={fitnessProfile}
                busy={mutationBusy}
                onCreateWorkout={async (input) => {
                  await runMutation(() => createFitnessWorkout(user.uid, input));
                }}
                onUpdateWorkout={async (id, patch) => {
                  await runMutation(() => updateFitnessWorkout(user.uid, id, patch));
                }}
                onDeleteWorkout={async (id) => {
                  await runMutation(() => removeFitnessWorkout(user.uid, id));
                }}
                onCreateCheckin={async (input) => {
                  await runMutation(() => createFitnessCheckin(user.uid, input));
                }}
                onUpdateCheckin={async (id, patch) => {
                  await runMutation(() => updateFitnessCheckin(user.uid, id, patch));
                }}
                onDeleteCheckin={async (id) => {
                  await runMutation(() => removeFitnessCheckin(user.uid, id));
                }}
                onSaveProfile={async (input) => {
                  await runMutation(() => saveFitnessProfile(user.uid, input));
                }}
                onAskClara={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
                shortcutDraft={healthShortcutDraft}
                onConsumeShortcutDraft={() => setHealthShortcutDraft(null)}
              />
            )}

            {activeSection === 'configuracion' && (
              <ConfiguracionSection
                settings={settings}
                security={security}
                serviceRates={serviceRates}
                servicePlans={servicePlans}
                paymentReminders={paymentReminders}
                goals={goals}
                automationRules={automationRules}
                automationOverview={automationOverview}
                calendarOverview={calendarOverview}
                calendarLoading={calendarLoading}
                calendarError={calendarError}
                onConnectCalendar={() => void syncGoogleCalendar(true)}
                onDisconnectCalendar={handleDisconnectGoogleCalendar}
                onCreateAutomationRule={async (next: AutomationRuleInput) => {
                  await runMutation(() => createAutomationRule(user.uid, next));
                }}
                onUpdateAutomationRule={async (id: string, next: AutomationRuleInput) => {
                  await runMutation(() => updateAutomationRule(user.uid, id, next));
                }}
                onToggleAutomationRule={async (rule: AutomationRule) => {
                  await runMutation(() =>
                    updateAutomationRule(user.uid, rule.id, {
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
                      enabled: !rule.enabled,
                      notes: rule.notes,
                    })
                  );
                }}
                onDeleteAutomationRule={async (id: string) => {
                  await runMutation(() => removeAutomationRule(user.uid, id));
                }}
                onExecuteAutomationRule={executeAutomationRule}
                onRunPendingAutomations={runPendingAutomations}
                ratesData={ratesData}
                ratesError={ratesError}
                ratesLoading={ratesLoading}
                benchmarksData={benchmarksData}
                biometricSupported={biometricSupported}
                biometricEnrolled={biometricEnrolled}
                busy={mutationBusy}
                isOnline={isOnline}
                hasPendingCloudWrites={hasPendingCloudWrites}
                cloudSyncing={cloudSyncing}
                lastCloudSyncAt={lastCloudSyncAt}
                onSyncNow={() => syncAllDevicesNow(true)}
                notificationPermission={notificationPermission}
                notificationsPreferred={notificationsPreferred}
                onEnableNativeNotifications={handleEnableNativeNotifications}
                onToggleNotificationsPreferred={handleToggleNotificationsPreferred}
                onTestNativeNotification={handleTestNativeNotification}
                onSaveSettings={async (next) => {
                  await runMutation(() => updateSettings(user.uid, next));
                }}
                onSaveServiceRates={async (next) => {
                  await runMutation(() => upsertServiceRates(user.uid, next));
                }}
                onCreateServicePlan={async (next) => {
                  await runMutation(() => createServicePlan(user.uid, next));
                }}
                onUpdateServicePlan={async (id, next) => {
                  await runMutation(() => updateServicePlan(user.uid, id, next));
                }}
                onRemoveServicePlan={async (id) => {
                  await runMutation(() => removeServicePlan(user.uid, id));
                }}
                onCreatePaymentReminder={async (next) => {
                  await runMutation(() => createPaymentReminder(user.uid, next));
                }}
                onUpdatePaymentReminder={async (id, next) => {
                  await runMutation(() => updatePaymentReminder(user.uid, id, next));
                }}
                onRemovePaymentReminder={async (id) => {
                  await runMutation(() => removePaymentReminder(user.uid, id));
                }}
                onRefreshRates={() => fetchRates(true)}
                onConfigurePin={handleConfigurePin}
                onDisablePin={async () => {
                  await runMutation(async () => {
                    await disableSecurityPin(user.uid);
                    clearOfflinePinVerifier();
                    if (isOnline) {
                      try {
                        const token = await user.getIdToken();
                        await fetch('/api/security/pin/sync', {
                          method: 'DELETE',
                          headers: { Authorization: `Bearer ${token}` },
                        });
                      } catch {
                        // Ignore transient sync delete error
                      }
                    }
                    setServerPinMode((prev) => (prev === 'env' ? 'env' : 'none'));
                  });
                }}
                onEnableBiometric={handleEnableBiometric}
                onDisableBiometric={handleDisableBiometric}
                discreetMode={discreetMode}
                onToggleDiscreetMode={handleToggleDiscreetMode}
                autoLockPolicy={autoLockPolicy}
                onChangeAutoLockPolicy={handleChangeAutoLockPolicy}
                privacyVeilEnabled={privacyVeilEnabled}
                onTogglePrivacyVeil={handleTogglePrivacyVeil}
                discreetNotifications={discreetNotifications}
                onToggleDiscreetNotifications={handleToggleDiscreetNotifications}
                onLockNow={handleLock}
                onSignOut={handleSignOut}
                onDownloadProjectZip={async () => {
                  if (typeof navigator !== 'undefined' && !navigator.onLine) {
                    throw new Error('Necesitás conexión a internet para descargar el paquete del proyecto.');
                  }
                  const token = await user.getIdToken();
                  const res = await fetch('/api/export-project', {
                    headers: { Authorization: `Bearer ${token}` },
                  });
                  if (!res.ok) {
                    throw new Error('No se pudo descargar el paquete del proyecto.');
                  }
                  const blob = await res.blob();
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = 'creando-la-vida-que-sueno.zip';
                  document.body.appendChild(a);
                  a.click();
                  a.remove();
                  URL.revokeObjectURL(url);
                }}
                onAskClara={(presetQuestion) => {
                  setFloatingChatOpen(true);
                  setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <TransactionModal
        open={txModalOpen}
        initialType={txModalType}
        initialDraft={txModalDraft}
        defaultCurrency={settings.defaultCurrency}
        editingTransaction={editingTx}
        busy={mutationBusy}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
          setTxModalDraft(null);
        }}
        onSubmit={async (payload) => {
          if (editingTx) {
            await runMutation(() => updateTransaction(user.uid, editingTx.id, payload));
          } else {
            await runMutation(() => createTransaction(user.uid, payload));
          }
        }}
      />

      <ContributeModal
        goal={quickContribGoal}
        busy={mutationBusy}
        onClose={() => setQuickContribGoal(null)}
        onSubmit={async (goal, amount, date, note) => {
          const res = await runMutation(() =>
            contributeToGoal(user.uid, goal, amount, date, note)
          );
          return res.completedNow;
        }}
        onCelebration={(goalName) => setCelebratingGoalName(goalName)}
      />

      {celebratingGoalName && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCelebratingGoalName(null);
          }}
        >
          <div className="doodle-card max-w-sm w-full p-7 text-center space-y-4">
            <IllustrationImg
              src={ILLUSTRATIONS.exito}
              alt="¡Meta cumplida!"
              className="w-28 h-28 mx-auto"
            />
            <h3 className="font-display text-2xl font-bold text-[#4A2E1B]">¡Felicidades!</h3>
            <p className="text-sm text-[#7B583E]">
              Cumpliste tu meta <strong className="text-[#4A2E1B]">{celebratingGoalName}</strong>.
              Un paso más hacia la vida que sueñas.
            </p>
            <button
              type="button"
              onClick={() => setCelebratingGoalName(null)}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2.5 font-display font-bold text-sm cursor-pointer"
            >
              Seguir avanzando
            </button>
          </div>
        </div>
      )}

      <AutomationCenterModal
        open={automationModalOpen}
        onClose={() => setAutomationModalOpen(false)}
        overview={automationOverview}
        rules={automationRules}
        goals={goals}
        defaultCurrency={settings.defaultCurrency}
        busy={mutationBusy}
        onCreateRule={async (next) => {
          await runMutation(() => createAutomationRule(user.uid, next));
        }}
        onUpdateRule={async (id, next) => {
          await runMutation(() => updateAutomationRule(user.uid, id, next));
        }}
        onToggleRule={async (rule) => {
          await runMutation(() =>
            updateAutomationRule(user.uid, rule.id, {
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
              enabled: !rule.enabled,
              notes: rule.notes,
            })
          );
        }}
        onDeleteRule={async (id) => {
          await runMutation(() => removeAutomationRule(user.uid, id));
        }}
        onExecuteRule={executeAutomationRule}
        onRunPendingRules={runPendingAutomations}
        onAskClara={(presetQuestion) => {
          setAutomationModalOpen(false);
          setFloatingChatOpen(true);
          setFloatingChatPrompt({ id: Date.now(), text: presetQuestion });
        }}
      />

      {(activeSection !== 'asistente' || floatingChatOpen) && (
        <FloatingAssistant
          open={floatingChatOpen}
          onToggleOpen={setFloatingChatOpen}
          presetPrompt={floatingChatPrompt}
          onConsumePresetPrompt={() => setFloatingChatPrompt(null)}
          isOnline={isOnline}
          getAuthToken={getAuthToken}
          onEditAgendaItem={handleOpenAgendaItemFromChat}
          onUndoActionCard={handleUndoActionCard}
          onSendMessage={handleFloatingChatSend}
        />
      )}

      {isUnlocked && activeSection !== 'avisos' && visibleInAppAlerts.length > 0 && (
        <InAppAlertBanner
          alerts={visibleInAppAlerts}
          notificationPermission={notificationPermission}
          onEnableNativeNotifications={handleEnableNativeNotifications}
          onNavigate={(s) => navigateToSection(s)}
          onOpenAgendaItem={(itemId) => handleOpenAgendaItemFromChat(itemId)}
          onMarkDone={(alert: InAppAlertItem) =>
            void handleResolveAlert(alert.id, 'done', alert.period)
          }
          onSnooze={(alert: InAppAlertItem, hours: number) =>
            void handleResolveAlert(alert.id, 'snoozed', alert.period, hours)
          }
          onDismiss={(alert: InAppAlertItem) =>
            void handleResolveAlert(alert.id, 'dismissed', alert.period)
          }
        />
      )}

      {isUnlocked && !quickSecDismissed && (!security?.pinEnabled || quickSecCompletedPin) && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-sec-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setQuickSecDismissed(true);
              setQuickSecCompletedPin(false);
              try {
                localStorage.setItem('cely_quick_sec_dismissed_v1', '1');
              } catch {
                // Ignore storage errors
              }
            }
          }}
        >
          <div className="doodle-card max-w-sm w-full p-5 space-y-3.5 text-[#4A2E1B]">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <ShieldCheck className="w-5 h-5 text-[#3C6E29] shrink-0" />
                <h2 id="quick-sec-title" className="font-display text-lg font-bold leading-tight">
                  Acceso rápido con PIN y Huella
                </h2>
              </div>
              <button
                type="button"
                aria-label="Cerrar aviso"
                onClick={() => {
                  setQuickSecDismissed(true);
                  setQuickSecCompletedPin(false);
                  try {
                    localStorage.setItem('cely_quick_sec_dismissed_v1', '1');
                  } catch {
                    // Ignore storage errors
                  }
                }}
                className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#7B583E] leading-relaxed">
              Tu app es completamente privada y exclusiva para la titular. Guardá tu PIN secreto y,
              si querés, activá tu huella / Face ID en este dispositivo para entrar en un toque.
            </p>

            {quickSecFeedback && (
              <div
                className={`rounded-2xl border-2 border-[#4A2E1B] px-3 py-2 text-xs font-bold ${
                  quickSecFeedback.ok ? 'bg-[#E8F2DF]' : 'bg-[#FAD3CB]'
                }`}
              >
                {quickSecFeedback.msg}
              </div>
            )}

            {!security?.pinEnabled ? (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setQuickSecFeedback(null);
                  if (!/^\d{4,8}$/.test(quickPin1)) {
                    setQuickSecFeedback({
                      ok: false,
                      msg: 'Ingresá un PIN de 4 a 8 dígitos numéricos.',
                    });
                    return;
                  }
                  if (quickPin1 !== quickPin2) {
                    setQuickSecFeedback({ ok: false, msg: 'Los dos campos del PIN no coinciden.' });
                    return;
                  }
                  setQuickSecBusy(true);
                  try {
                    await handleConfigurePin(quickPin1);
                    setQuickPin1('');
                    setQuickPin2('');
                    setQuickSecCompletedPin(true);
                    setQuickSecFeedback({
                      ok: true,
                      msg: 'PIN guardado de forma segura en tu cuenta y navegador.',
                    });
                  } catch (err) {
                    setQuickSecFeedback({
                      ok: false,
                      msg: err instanceof Error ? err.message : 'No se pudo guardar el PIN.',
                    });
                  } finally {
                    setQuickSecBusy(false);
                  }
                }}
                className="space-y-2.5"
              >
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label
                      htmlFor="quick-pin-1"
                      className="flex items-center gap-1 text-[11px] font-bold text-[#7B583E]"
                    >
                      <KeyRound className="w-3 h-3" />
                      Tu PIN
                    </label>
                    <input
                      id="quick-pin-1"
                      type="password"
                      inputMode="numeric"
                      autoComplete="new-password"
                      data-lpignore="true"
                      maxLength={8}
                      value={quickPin1}
                      onChange={(e) => setQuickPin1(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-center font-numeric text-base tracking-[0.3em]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor="quick-pin-2"
                      className="block text-[11px] font-bold text-[#7B583E]"
                    >
                      Confirmar PIN
                    </label>
                    <input
                      id="quick-pin-2"
                      type="password"
                      inputMode="numeric"
                      autoComplete="new-password"
                      data-lpignore="true"
                      maxLength={8}
                      value={quickPin2}
                      onChange={(e) => setQuickPin2(e.target.value.replace(/\D/g, ''))}
                      placeholder="••••"
                      className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-2 text-center font-numeric text-base tracking-[0.3em]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={quickSecBusy}
                    onClick={() => {
                      setQuickSecDismissed(true);
                      try {
                        localStorage.setItem('cely_quick_sec_dismissed_v1', '1');
                      } catch {
                        // Ignore storage errors
                      }
                    }}
                    className="text-xs font-bold underline text-[#7B583E] hover:text-[#4A2E1B] px-2 py-2 cursor-pointer"
                  >
                    Ahora no
                  </button>
                  <button
                    type="submit"
                    disabled={quickSecBusy || quickPin1.length < 4}
                    className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-2 font-display font-bold text-xs sm:text-sm cursor-pointer disabled:opacity-50 min-h-[42px]"
                  >
                    {quickSecBusy ? 'Guardando...' : 'Guardar mi PIN'}
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-2.5">
                {biometricSupported && !biometricEnrolled && (
                  <button
                    type="button"
                    disabled={quickSecBusy}
                    onClick={async () => {
                      setQuickSecBusy(true);
                      setQuickSecFeedback(null);
                      try {
                        const res = await handleEnableBiometric();
                        setQuickSecFeedback({
                          ok: res.ok,
                          msg: res.ok
                            ? 'Huella / Face ID activada en este dispositivo.'
                            : res.error || 'No se pudo activar la huella.',
                        });
                      } finally {
                        setQuickSecBusy(false);
                      }
                    }}
                    className="doodle-pill-btn w-full bg-[#E8F2DF] hover:bg-[#D8EAC8] px-4 py-2.5 font-display font-bold text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 min-h-[44px]"
                  >
                    <Fingerprint className="w-4 h-4 text-[#3C6E29] shrink-0" />
                    <span>{quickSecBusy ? 'Activando...' : 'Activar Huella / Face ID'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setQuickSecDismissed(true);
                    setQuickSecCompletedPin(false);
                    try {
                      localStorage.setItem('cely_quick_sec_dismissed_v1', '1');
                    } catch {
                      // Ignore storage errors
                    }
                  }}
                  className="doodle-pill-btn w-full bg-[#FCE79C] hover:bg-[#F6D55C] px-4 py-2.5 font-display font-bold text-xs sm:text-sm cursor-pointer min-h-[44px]"
                >
                  Listo, entrar a mi app
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {isUnlocked && privacyVeilActive && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[70] bg-[#FBF5E6] flex flex-col items-center justify-center p-6 text-center gap-3"
        >
          <IllustrationImg
            src={ILLUSTRATIONS.configuracion}
            alt=""
            className="w-24 h-24"
          />
          <div className="inline-flex items-center gap-1.5 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] px-4 py-1 text-xs font-display font-bold text-[#4A2E1B]">
            <Lock className="w-3.5 h-3.5 text-[#3C6E29]" />
            <span>Espacio privado protegido</span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <TouchZoomController />
      <FinanceAppContent />
    </ErrorBoundary>
  );
}
