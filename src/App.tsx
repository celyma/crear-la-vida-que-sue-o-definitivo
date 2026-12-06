import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { AlertCircle, Check, CloudOff, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthGate } from './components/AuthGate.tsx';
import { ContributeModal } from './components/ContributeModal.tsx';
import { IllustrationImg } from './components/DoodleChrome.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { Navigation } from './components/Navigation.tsx';
import { TransactionModal } from './components/TransactionModal.tsx';
import { AsistenteSection } from './components/sections/AsistenteSection.tsx';
import { ConfiguracionSection } from './components/sections/ConfiguracionSection.tsx';
import { HistorialSection } from './components/sections/HistorialSection.tsx';
import { InicioSection } from './components/sections/InicioSection.tsx';
import { MetasSection } from './components/sections/MetasSection.tsx';
import { MovimientosSection } from './components/sections/MovimientosSection.tsx';
import { PresupuestoSection } from './components/sections/PresupuestoSection.tsx';
import { useOnlineStatus } from './hooks/useOnlineStatus.ts';
import { getCurrentPeriod } from './lib/currency.ts';
import { AUTHORIZED_EMAIL, auth, googleProvider } from './lib/firebase.ts';
import {
  contributeToGoal,
  createBudget,
  createGoal,
  createTransaction,
  disableSecurityPin,
  ensureOwnerBootstrap,
  markGoalCompleted,
  removeBudget,
  removeGoal,
  removeTransaction,
  saveSecurityPin,
  subscribeBudgets,
  subscribeGoalContributions,
  subscribeGoals,
  subscribeSecurity,
  subscribeSettings,
  subscribeTransactions,
  updateBudget,
  updateGoal,
  updateSettings,
  updateTransaction,
} from './lib/firestoreService.ts';
import {
  ILLUSTRATIONS,
  type Budget,
  type CurrencyCode,
  type ExchangeRatesData,
  type Goal,
  type GoalContribution,
  type GoalIllustrationKey,
  type SaveStatus,
  type SectionId,
  type Transaction,
  type TransactionType,
  type UserSecurity,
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

function FinanceAppContent() {
  const isOnline = useOnlineStatus();
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pinUnlocked, setPinUnlocked] = useState(false);
  const [pinSessionToken, setPinSessionToken] = useState<string | null>(null);
  const [pinPreVerified, setPinPreVerified] = useState(false);
  const [serverPinMode, setServerPinMode] = useState<'env' | 'none'>('none');

  const [activeSection, setActiveSection] = useState<SectionId>('inicio');
  const [selectedPeriod, setSelectedPeriod] = useState<string>(getCurrentPeriod());

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [goalContributions, setGoalContributions] = useState<GoalContribution[]>([]);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [security, setSecurity] = useState<UserSecurity | null>(null);
  const [securityLoaded, setSecurityLoaded] = useState(false);

  const [saveStatus, setSaveStatus] = useState<SaveStatus>('idle');
  const [syncError, setSyncError] = useState<string | null>(null);
  const [mutationBusy, setMutationBusy] = useState(false);

  // Live Exchange Rates (with offline local cache fallback)
  const [ratesData, setRatesData] = useState<ExchangeRatesData | null>(() => readCachedRates());
  const [ratesLoading, setRatesLoading] = useState(false);
  const [ratesError, setRatesError] = useState<string | null>(null);
  const [farewellScreen, setFarewellScreen] = useState(false);

  // Transaction Modal
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalType, setTxModalType] = useState<TransactionType>('expense');
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);

  // Quick Goal Contribute from Inicio
  const [quickContribGoal, setQuickContribGoal] = useState<Goal | null>(null);
  const [celebratingGoalName, setCelebratingGoalName] = useState<string | null>(null);
  const ratesFetchedThisSessionRef = useRef(false);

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

  useEffect(() => {
    let cancelled = false;
    fetch('/api/security/pin/status')
      .then((r) => (r.ok ? r.json() : { mode: 'none' }))
      .then((data: { mode?: 'env' | 'none' }) => {
        if (!cancelled && data.mode) {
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      if (!nextUser) {
        setUser(null);
        setPinUnlocked(false);
        setSecurity(null);
        setSecurityLoaded(false);
        setAuthReady(true);
        return;
      }

      if (nextUser.email !== AUTHORIZED_EMAIL || !nextUser.emailVerified) {
        await signOut(auth);
        setUser(null);
        setAuthError('Acceso denegado. Esta aplicación es privada y exclusiva para la titular.');
        setAuthReady(true);
        return;
      }

      try {
        await ensureOwnerBootstrap(nextUser);
        setUser(nextUser);
        setAuthError(null);
        if (pinSessionToken) {
          setPinUnlocked(true);
        }
      } catch (err) {
        setAuthError(
          err instanceof Error ? err.message : 'No se pudo inicializar el perfil autorizado.'
        );
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, [pinSessionToken]);

  useEffect(() => {
    if (!authReady || !user) return;
    setSyncError(null);

    const unsubSecurity = subscribeSecurity(
      user.uid,
      (next) => {
        setSecurity(next);
        setSecurityLoaded(true);
      },
      (msg) => setSyncError(msg)
    );

    return () => {
      unsubSecurity();
    };
  }, [authReady, user]);

  const pinLockAvailable = Boolean(security?.pinEnabled || serverPinMode === 'env');
  const needsPinUnlock = Boolean(user && securityLoaded && pinLockAvailable && !pinUnlocked);
  const isUnlocked = Boolean(user && securityLoaded && !needsPinUnlock);

  useEffect(() => {
    if (!authReady || !user || !isUnlocked) {
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      setGoalContributions([]);
      return;
    }
    setSyncError(null);

    const unsubs = [
      subscribeSettings(
        user.uid,
        (next) => {
          if (next) setSettings(next);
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
      subscribeGoalContributions(
        user.uid,
        (list) => setGoalContributions(list),
        (msg) => setSyncError(msg)
      ),
    ];

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, isUnlocked]);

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
        return;
      }
      setRatesLoading(true);
      setRatesError(null);
      try {
        const token = await user.getIdToken();
        if (!token) return;
        const res = await fetch(`/api/exchange-rates${forceRefresh ? '?refresh=1' : ''}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = (await res.json()) as ExchangeRatesData & { error?: string };
        if (!res.ok) {
          throw new Error(data.error || 'Error al obtener cotizaciones.');
        }
        setRatesData(data);
        writeCachedRates(data);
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

  useEffect(() => {
    if (isUnlocked && isOnline && !ratesLoading && !ratesFetchedThisSessionRef.current) {
      ratesFetchedThisSessionRef.current = true;
      void fetchRates(false);
    }
  }, [isUnlocked, isOnline, ratesLoading, fetchRates]);

  const availablePeriods = useMemo(() => {
    const set = new Set<string>([getCurrentPeriod(), selectedPeriod]);
    transactions.forEach((t) => set.add(t.date.slice(0, 7)));
    budgets.forEach((b) => set.add(b.period));
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [transactions, budgets, selectedPeriod]);

  const runMutation = async <T,>(fn: () => Promise<T>): Promise<T> => {
    setMutationBusy(true);
    setSaveStatus('saving');
    setSyncError(null);
    try {
      const promise = fn();
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        promise.catch((err) => {
          const msg = err instanceof Error ? err.message : 'Error al sincronizar cambios.';
          setSyncError(msg);
        });
        const result = await Promise.race([
          promise,
          new Promise<T>((resolve) => {
            window.setTimeout(() => resolve(undefined as T), 200);
          }),
        ]);
        setSaveStatus('saved');
        return result;
      }
      const result = await promise;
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
  };

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      if (cred.user.email !== AUTHORIZED_EMAIL || !cred.user.emailVerified) {
        await signOut(auth);
        setAuthError(
          `Acceso denegado para ${cred.user.email || 'esta cuenta'}. Esta aplicación es privada.`
        );
        return;
      }
      setPinUnlocked(true);
      setPinPreVerified(false);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión.'
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handlePinLogin = async (pin: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/security/pin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as {
        unlocked?: boolean;
        sessionToken?: string;
        error?: string;
      };
      if (!res.ok || !data.unlocked || !data.sessionToken) {
        setAuthError(data.error || 'PIN incorrecto.');
        return;
      }
      setPinSessionToken(data.sessionToken);
      setPinPreVerified(true);
      if (user) {
        setPinUnlocked(true);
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
    try {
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
      });
      const data = (await res.json()) as { unlocked?: boolean; error?: string };
      if (res.ok && data.unlocked) {
        setPinUnlocked(true);
        return;
      }
      setAuthError(data.error || 'PIN incorrecto.');
    } catch {
      setAuthError('No se pudo verificar el PIN con el servidor.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleConfigurePin = async (pin: string) => {
    if (!user) return;
    await runMutation(async () => {
      const token = await user.getIdToken();
      const res = await fetch('/api/security/pin/hash', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ pin }),
      });
      const data = (await res.json()) as {
        pinHash?: string;
        pinSalt?: string;
        pinUpdatedAt?: string;
        error?: string;
      };
      if (!res.ok || !data.pinHash || !data.pinSalt || !data.pinUpdatedAt) {
        throw new Error(data.error || 'No se pudo generar el hash del PIN.');
      }
      await saveSecurityPin(user.uid, {
        pinHash: data.pinHash,
        pinSalt: data.pinSalt,
        pinUpdatedAt: data.pinUpdatedAt,
      });
      setPinUnlocked(true);
    });
  };

  const handleLock = () => {
    setPinUnlocked(false);
    setFarewellScreen(true);
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      setPinUnlocked(false);
      setPinSessionToken(null);
      setPinPreVerified(false);
      setTransactions([]);
      setBudgets([]);
      setGoals([]);
      setGoalContributions([]);
      setFarewellScreen(true);
    } finally {
      setAuthBusy(false);
    }
  };

  if (farewellScreen) {
    return (
      <div className="h-[100dvh] w-full overflow-hidden bg-[#FBF5E6] flex items-center justify-center p-4 text-[#4A2E1B]">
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
      <div className="h-[100dvh] w-full overflow-hidden bg-[#FBF5E6] flex flex-col items-center justify-center p-4 gap-3 text-[#4A2E1B]">
        <motion.div
          animate={{ y: [0, -7, 0] }}
          transition={{ repeat: Infinity, duration: 1.8, ease: 'easeInOut' }}
        >
          <IllustrationImg
            src={ILLUSTRATIONS.inicio}
            alt="Frasquito cargando"
            className="w-24 h-24"
          />
        </motion.div>
        <div className="text-center space-y-1">
          <p className="font-display font-bold text-xl text-[#4A2E1B]">Cargando...</p>
          <p className="text-xs text-[#7B583E]">
            {isOnline
              ? 'Esta web es privada · Sincronizando...'
              : 'Abriendo copia local sin conexión...'}
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthGate
        mode="signin"
        authError={authError}
        busy={authBusy}
        pinPreVerified={pinPreVerified}
        onGoogleSignIn={handleGoogleSignIn}
        onPinLogin={handlePinLogin}
        onVerifyPin={handleVerifyPin}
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
        pinPreVerified={pinPreVerified}
        onGoogleSignIn={handleGoogleSignIn}
        onPinLogin={handlePinLogin}
        onVerifyPin={handleVerifyPin}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className="h-[100dvh] w-full max-w-[100vw] overflow-hidden bg-[#FBF5E6] text-[#4A2E1B] flex flex-col md:flex-row relative">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed bottom-0 right-0 w-72 h-40 bg-[#FCE79C]/45 rounded-tl-[80%] -z-0"
      />

      <Navigation
        activeSection={activeSection}
        onSelect={(s) => setActiveSection(s)}
        onQuickAddTransaction={(type) => {
          setEditingTx(null);
          setTxModalType(type);
          setTxModalOpen(true);
        }}
        pinEnabled={pinLockAvailable}
        isOnline={isOnline}
        saveStatus={saveStatus}
        syncError={syncError}
        onLock={handleLock}
        onSignOut={() => void handleSignOut()}
      />

      {(!isOnline || saveStatus !== 'idle' || syncError) && (
        <div className="md:hidden fixed top-2 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
          {!isOnline ? (
            <div className="pointer-events-auto rounded-full border-2 border-[#4A2E1B] bg-[#FCE79C] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap">
              <CloudOff className="w-3.5 h-3.5 text-[#B85B14]" />
              <span>Sin conexión</span>
            </div>
          ) : syncError ? (
            <div
              role="alert"
              className="pointer-events-auto rounded-full border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1.5 shadow-sm max-w-[90vw] truncate"
            >
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{syncError}</span>
            </div>
          ) : saveStatus === 'saving' ? (
            <div className="rounded-full border-2 border-[#4A2E1B] bg-[#FCE79C] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Guardando...</span>
            </div>
          ) : (
            <div className="rounded-full border-2 border-[#4A2E1B] bg-[#E8F2DF] px-3 py-1 text-[11px] font-bold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap">
              <Check className="w-3.5 h-3.5" />
              <span>Sincronizado</span>
            </div>
          )}
        </div>
      )}

      <main className="order-1 md:order-2 flex-1 min-w-0 min-h-0 relative z-10 px-3 sm:px-5 lg:px-7 py-2.5 md:py-4 overflow-hidden flex flex-col max-w-7xl mx-auto w-full">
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
                settings={settings}
                ratesData={ratesData}
                pinEnabled={pinLockAvailable}
                onLock={handleLock}
                onNavigate={setActiveSection}
                onQuickAddTransaction={(type) => {
                  setEditingTx(null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
                onEditTransaction={(tx) => {
                  setEditingTx(tx);
                  setTxModalType(tx.type);
                  setTxModalOpen(true);
                }}
                onQuickContributeGoal={(goal) => setQuickContribGoal(goal)}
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
                onAskAssistant={async (summary) => {
                  const token = await user.getIdToken();
                  const res = await fetch('/api/assistant', {
                    method: 'POST',
                    headers: {
                      'Content-Type': 'application/json',
                      Authorization: `Bearer ${token}`,
                    },
                    body: JSON.stringify(summary),
                  });
                  const data = (await res.json()) as { reply?: string; error?: string };
                  if (!res.ok || !data.reply) {
                    throw new Error(data.error || 'No se pudo consultar al asistente.');
                  }
                  return data.reply;
                }}
                onNavigate={setActiveSection}
              />
            )}

            {activeSection === 'movimientos' && (
              <MovimientosSection
                transactions={transactions}
                busy={mutationBusy}
                onOpenNew={(type) => {
                  setEditingTx(null);
                  setTxModalType(type);
                  setTxModalOpen(true);
                }}
                onOpenEdit={(tx) => {
                  setEditingTx(tx);
                  setTxModalType(tx.type);
                  setTxModalOpen(true);
                }}
                onDelete={async (id) => {
                  await runMutation(() => removeTransaction(user.uid, id));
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

            {activeSection === 'configuracion' && (
              <ConfiguracionSection
                settings={settings}
                security={security}
                ratesData={ratesData}
                ratesError={ratesError}
                ratesLoading={ratesLoading}
                busy={mutationBusy}
                isOnline={isOnline}
                onSaveSettings={async (next) => {
                  await runMutation(() => updateSettings(user.uid, next));
                }}
                onRefreshRates={() => fetchRates(true)}
                onConfigurePin={handleConfigurePin}
                onDisablePin={async () => {
                  await runMutation(() => disableSecurityPin(user.uid));
                }}
                onLockNow={handleLock}
                onSignOut={handleSignOut}
                onDownloadProjectZip={async () => {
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
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <TransactionModal
        open={txModalOpen}
        initialType={txModalType}
        defaultCurrency={settings.defaultCurrency}
        editingTransaction={editingTx}
        busy={mutationBusy}
        onClose={() => {
          setTxModalOpen(false);
          setEditingTx(null);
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
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FinanceAppContent />
    </ErrorBoundary>
  );
}
