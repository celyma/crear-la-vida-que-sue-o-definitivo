import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Heart,
  Home,
  LineChart,
  MessageCircle,
  Minus,
  Plus,
  SlidersHorizontal,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import {
  FITNESS_ACTIVITY_META,
  ILLUSTRATIONS,
  type FitnessActivityType,
  type FitnessCheckin,
  type FitnessEnergyLevel,
  type FitnessIntensity,
  type FitnessMood,
  type FitnessProfile,
  type FitnessSleepQuality,
  type FitnessWorkout,
} from '../../types.ts';
import type {
  FitnessCheckinInput,
  FitnessProfileInput,
  FitnessWorkoutInput,
} from '../../lib/firestoreService.ts';
import {
  WORKOUT_STARTER_TEMPLATES,
  buildFitnessSummary,
  buildShortDateEs,
  buildTrendLinePoints,
  estimateWorkoutCalories,
  formatCm,
  formatKg,
  formatKm,
  formatPaceMinPerKm,
  formatSignedDelta,
} from '../../lib/fitnessEngine.ts';
import { getTodayDateStr } from '../../lib/currency.ts';
import {
  buildHealthIcs,
  triggerFileDownload,
  type HealthShortcutDraft,
} from '../../lib/healthSync.ts';
import { IllustrationImg, PhotoIllustrationImg } from '../DoodleChrome.tsx';
import { HealthSyncView } from './HealthSyncView.tsx';

const STICKER_CORRER = '/src/assets/images/fitness_correr_sticker_1798731149092.jpg';
const STICKER_MEDIDAS = '/src/assets/images/fitness_medidas_sticker_1798731148399.jpg';
const STICKER_NUTRICION = '/src/assets/images/fitness_nutricion_sticker_1798731148664.jpg';

type FitnessView = 'resumen' | 'entrenos' | 'avances' | 'plan' | 'sincronizar' | 'clara';
type ActivityFilter = 'todos' | 'gym' | 'correr' | 'yoga' | 'meditacion' | 'otros';

interface FitnessSectionProps {
  workouts: FitnessWorkout[];
  checkins: FitnessCheckin[];
  profile: FitnessProfile | null;
  busy: boolean;
  onCreateWorkout: (input: FitnessWorkoutInput) => Promise<void>;
  onUpdateWorkout: (id: string, patch: Partial<FitnessWorkoutInput>) => Promise<void>;
  onDeleteWorkout: (id: string) => Promise<void>;
  onCreateCheckin: (input: FitnessCheckinInput) => Promise<void>;
  onUpdateCheckin: (id: string, patch: Partial<FitnessCheckinInput>) => Promise<void>;
  onDeleteCheckin: (id: string) => Promise<void>;
  onSaveProfile: (input: FitnessProfileInput) => Promise<void>;
  onAskClara: (prompt: string) => void;
  shortcutDraft?: HealthShortcutDraft | null;
  onConsumeShortcutDraft?: () => void;
}

const ACTIVITY_ORDER: FitnessActivityType[] = [
  'gym',
  'correr',
  'yoga',
  'meditacion',
  'caminata',
  'pilates',
  'movilidad',
  'otro',
];

const INTENSITY_LABELS: Record<FitnessIntensity, string> = {
  suave: 'Suave',
  moderada: 'Moderada',
  alta: 'Alta',
};

const MOOD_LABELS: Record<FitnessMood, string> = {
  cansada: 'Cansada',
  baja: 'Energía baja',
  bien: 'Bien',
  genial: 'Con mucha energía',
};

const ENERGY_LABELS: Record<FitnessEnergyLevel, string> = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
};

const SLEEP_LABELS: Record<FitnessSleepQuality, string> = {
  mal: 'Dormí mal',
  regular: 'Regular',
  bien: 'Dormí bien',
};

const VIEW_TITLES: Record<FitnessView, string> = {
  resumen: 'Cuidado personal',
  entrenos: 'Sesiones',
  avances: 'Avances',
  plan: 'Mi plan',
  sincronizar: 'Sincronizar',
  clara: 'Clara · Bienestar',
};

function getStickerForActivity(activity: FitnessActivityType): string {
  if (activity === 'gym') return ILLUSTRATIONS.gym;
  if (activity === 'correr' || activity === 'caminata') return STICKER_CORRER;
  if (activity === 'meditacion') return ILLUSTRATIONS.meditacion;
  if (activity === 'yoga' || activity === 'movilidad') {
    return ILLUSTRATIONS.yoga;
  }
  if (activity === 'pilates') return ILLUSTRATIONS.profePilates;
  return STICKER_MEDIDAS;
}

function getStickerForFilter(filter: ActivityFilter): string {
  if (filter === 'gym') return ILLUSTRATIONS.gym;
  if (filter === 'correr') return STICKER_CORRER;
  if (filter === 'yoga') return ILLUSTRATIONS.yoga;
  if (filter === 'meditacion') return ILLUSTRATIONS.meditacion;
  if (filter === 'otros') return ILLUSTRATIONS.profePilates;
  return ILLUSTRATIONS.cuidadoPersonal;
}

function StickerThumb({
  src,
  alt,
  className = 'w-12 h-12',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (failed) {
    return (
      <div
        className={`${className} rounded-2xl bg-[#F6EDE0] border border-[#4A2E1B]/12 flex items-center justify-center shrink-0 text-[#7A5B44] text-xs font-semibold`}
        aria-label={alt}
      >
        {alt.slice(0, 2).toUpperCase()}
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} rounded-2xl object-contain bg-[#FAF4E4] border border-[#4A2E1B]/25 shrink-0`}
    />
  );
}

function formatGroupDateLabel(ymd: string, todayYmd: string): string {
  if (ymd === todayYmd) return 'Hoy';
  const [ty, tm, td] = todayYmd.split('-').map(Number);
  const yesterday = new Date(ty, (tm || 1) - 1, (td || 1) - 1);
  const yStr = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(yesterday.getDate()).padStart(2, '0')}`;
  if (ymd === yStr) return 'Ayer';
  return buildShortDateEs(ymd);
}

function buildWeekDaysFromMonday(todayYmd: string): { ymd: string; letter: string; isToday: boolean }[] {
  const [y, m, d] = todayYmd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  const letters = ['L', 'M', 'M', 'J', 'V', 'S', 'D'];
  return letters.map((letter, idx) => {
    const cur = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + idx);
    const ymd = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(
      cur.getDate()
    ).padStart(2, '0')}`;
    return { ymd, letter, isToday: ymd === todayYmd };
  });
}

function SimpleTrendChart({
  title,
  unit,
  strokeColor,
  fillColor,
  items,
  emptyText,
}: {
  title: string;
  unit: string;
  strokeColor: string;
  fillColor: string;
  items: { date: string; value: number }[];
  emptyText: string;
}) {
  const width = 340;
  const height = 112;
  const chart = useMemo(() => buildTrendLinePoints(items, width, height, 20, 18), [items]);

  if (chart.points.length === 0) {
    return (
      <div className="rounded-3xl bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4">
        <div className="text-sm font-bold text-[#4A2E1B]">{title}</div>
        <p className="mt-2.5 text-xs text-[#7A5B44] leading-relaxed">{emptyText}</p>
      </div>
    );
  }

  const first = chart.points[0];
  const last = chart.points[chart.points.length - 1];

  return (
    <div className="rounded-3xl bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4">
      <div className="flex items-baseline justify-between gap-2 mb-2">
        <div className="text-sm font-bold text-[#4A2E1B]">{title}</div>
        <div className="text-xs font-semibold text-[#7A5B44] tabular-nums">
          {chart.minVal.toLocaleString('es-AR')} – {chart.maxVal.toLocaleString('es-AR')} {unit}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-28 overflow-visible"
        role="img"
        aria-label={`Evolución de ${title}`}
      >
        {chart.areaD && <path d={chart.areaD} fill={fillColor} opacity={0.48} />}
        {chart.pathD && (
          <path
            d={chart.pathD}
            fill="none"
            stroke={strokeColor}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}
        {chart.points.map((pt, idx) => (
          <circle
            key={`${pt.date}-${idx}`}
            cx={pt.x}
            cy={pt.y}
            r={idx === chart.points.length - 1 ? 5 : 3.5}
            fill="#FFFDF7"
            stroke={strokeColor}
            strokeWidth={2.5}
          />
        ))}
      </svg>

      <div className="mt-1 flex items-center justify-between text-[11px] text-[#7A5B44] tabular-nums">
        <span>
          {buildShortDateEs(first.date)} · {first.value.toLocaleString('es-AR')} {unit}
        </span>
        {chart.points.length >= 2 && (
          <span className="font-semibold text-[#4A2E1B]">
            {buildShortDateEs(last.date)} · {last.value.toLocaleString('es-AR')} {unit}
          </span>
        )}
      </div>
    </div>
  );
}

function HabitTile({
  label,
  done,
  goal,
  subtitle,
  stickerSrc,
  stickerAlt,
  barColor,
  tintBg,
  onQuickAdd,
}: {
  label: string;
  done: number;
  goal: number;
  subtitle: string;
  stickerSrc: string;
  stickerAlt: string;
  barColor: string;
  tintBg: string;
  onQuickAdd: () => void;
}) {
  const pct = goal > 0 ? Math.min(100, Math.round((done / goal) * 100)) : done > 0 ? 100 : 0;
  const completedGoal = goal > 0 && done >= goal;
  return (
    <button
      type="button"
      onClick={onQuickAdd}
      className={`text-left rounded-[24px] ${tintBg} border border-[#4A2E1B]/12 p-3 sm:p-4 flex flex-col gap-2.5 sm:gap-3 active:scale-[0.98] transition-transform cursor-pointer w-full min-h-[146px] hover:border-[#4A2E1B]/30`}
    >
      <div className="flex items-start justify-between gap-2">
        <StickerThumb src={stickerSrc} alt={stickerAlt} className="w-[72px] h-[72px] sm:w-20 sm:h-20" />
        <span
          className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 border transition-colors ${
            completedGoal
              ? 'bg-[#3C6E29] text-[#FFFDF7] border-[#3C6E29]'
              : 'bg-[#FFFDF7] text-[#4A2E1B] border-[#4A2E1B]/15'
          }`}
          aria-hidden="true"
        >
          {completedGoal ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <div className="text-sm font-bold text-[#4A2E1B] leading-tight truncate">{label}</div>
        <div className="text-[11px] text-[#7A5B44] truncate mt-0.5 tabular-nums">{subtitle}</div>
      </div>

      <div className="space-y-1">
        <div className="flex items-baseline justify-between text-xs tabular-nums">
          <span className="font-bold text-[#4A2E1B]">
            {done}
            {goal > 0 ? (
              <span className="font-medium text-[#7A5B44]"> / {goal} sem</span>
            ) : null}
          </span>
          {goal > 0 && <span className="text-[11px] font-semibold text-[#7A5B44]">{pct}%</span>}
        </div>
        <div className="h-2 rounded-full bg-[#FFFDF7]/85 overflow-hidden">
          <div
            className={`h-full rounded-full transition-all duration-300 ${barColor}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    </button>
  );
}

function StepperRow({
  label,
  hint,
  value,
  min = 0,
  max = 21,
  onChange,
}: {
  label: string;
  hint: string;
  value: number;
  min?: number;
  max?: number;
  onChange: (next: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-3">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-[#4A2E1B]">{label}</div>
        <div className="text-xs text-[#7A5B44]">{hint}</div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onChange(Math.max(min, value - 1))}
          disabled={value <= min}
          aria-label={`Restar ${label}`}
          className="w-10 h-10 rounded-2xl bg-[#F6EDE0] hover:bg-[#FCE79C] disabled:opacity-40 text-[#4A2E1B] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-7 text-center text-base font-bold text-[#4A2E1B] tabular-nums">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(Math.min(max, value + 1))}
          disabled={value >= max}
          aria-label={`Sumar ${label}`}
          className="w-10 h-10 rounded-2xl bg-[#F6EDE0] hover:bg-[#FCE79C] disabled:opacity-40 text-[#4A2E1B] flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function FitnessSection({
  workouts,
  checkins,
  profile,
  busy,
  onCreateWorkout,
  onUpdateWorkout,
  onDeleteWorkout,
  onCreateCheckin,
  onUpdateCheckin,
  onDeleteCheckin,
  onSaveProfile,
  onAskClara,
  shortcutDraft,
  onConsumeShortcutDraft,
}: FitnessSectionProps) {
  const scrollBodyRef = useRef<HTMLDivElement>(null);
  const [activeView, setActiveView] = useState<FitnessView>('resumen');
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>('todos');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // Workout bottom-sheet state
  const [workoutModalOpen, setWorkoutModalOpen] = useState(false);
  const [editingWorkout, setEditingWorkout] = useState<FitnessWorkout | null>(null);
  const [wkActivity, setWkActivity] = useState<FitnessActivityType>('gym');
  const [wkTitle, setWkTitle] = useState('');
  const [wkDate, setWkDate] = useState(getTodayDateStr());
  const [wkDuration, setWkDuration] = useState('50');
  const [wkDistance, setWkDistance] = useState('');
  const [wkIntensity, setWkIntensity] = useState<FitnessIntensity>('moderada');
  const [wkMood, setWkMood] = useState<FitnessMood>('bien');
  const [wkExercises, setWkExercises] = useState('');
  const [wkNotes, setWkNotes] = useState('');
  const [confirmDeleteWorkoutId, setConfirmDeleteWorkoutId] = useState<string | null>(null);

  // Check-in bottom-sheet state
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [editingCheckin, setEditingCheckin] = useState<FitnessCheckin | null>(null);
  const [ckDate, setCkDate] = useState(getTodayDateStr());
  const [ckWeight, setCkWeight] = useState('');
  const [ckWaist, setCkWaist] = useState('');
  const [ckAbdomen, setCkAbdomen] = useState('');
  const [ckHip, setCkHip] = useState('');
  const [ckEnergy, setCkEnergy] = useState<FitnessEnergyLevel>('media');
  const [ckSleep, setCkSleep] = useState<FitnessSleepQuality>('bien');
  const [ckWater, setCkWater] = useState('2');
  const [ckNotes, setCkNotes] = useState('');
  const [confirmDeleteCheckinId, setConfirmDeleteCheckinId] = useState<string | null>(null);
  const [confirmModalDelete, setConfirmModalDelete] = useState(false);

  // Plan form state
  const [planHeight, setPlanHeight] = useState(profile?.heightCm ? String(profile.heightCm) : '');
  const [planStartWeight, setPlanStartWeight] = useState(
    profile?.startWeightKg ? String(profile.startWeightKg) : ''
  );
  const [planGoalWeight, setPlanGoalWeight] = useState(
    profile?.goalWeightKg ? String(profile.goalWeightKg) : ''
  );
  const [planStartWaist, setPlanStartWaist] = useState(
    profile?.startWaistCm ? String(profile.startWaistCm) : ''
  );
  const [planGoalWaist, setPlanGoalWaist] = useState(
    profile?.goalWaistCm ? String(profile.goalWaistCm) : ''
  );
  const [planGymGoal, setPlanGymGoal] = useState(profile?.weeklyGymGoal ?? 3);
  const [planRunGoal, setPlanRunGoal] = useState(profile?.weeklyRunGoal ?? 2);
  const [planYogaGoal, setPlanYogaGoal] = useState(profile?.weeklyYogaGoal ?? 2);
  const [planMedGoal, setPlanMedGoal] = useState(profile?.weeklyMeditationGoal ?? 4);
  const [planWaterGoal, setPlanWaterGoal] = useState(String(profile?.dailyWaterGoalL ?? 2));
  const [planStepsGoal, setPlanStepsGoal] = useState(String(profile?.dailyStepsGoal ?? 8000));
  const [planNotes, setPlanNotes] = useState(profile?.notes || '');

  const todayYmd = getTodayDateStr();
  const summary = useMemo(
    () => buildFitnessSummary(workouts, checkins, profile, todayYmd),
    [workouts, checkins, profile, todayYmd]
  );
  const weekDays = useMemo(() => buildWeekDaysFromMonday(todayYmd), [todayYmd]);

  useEffect(() => {
    if (!workoutModalOpen && !checkinModalOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setWorkoutModalOpen(false);
        setCheckinModalOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [workoutModalOpen, checkinModalOpen]);

  useEffect(() => {
    if (!shortcutDraft) return;
    setConfirmModalDelete(false);
    setErrorMsg(null);
    if (shortcutDraft.kind === 'checkin' && shortcutDraft.checkin) {
      const ck = shortcutDraft.checkin;
      setEditingCheckin(null);
      setCkDate(ck.date || getTodayDateStr());
      setCkWeight(ck.weightKg ? String(ck.weightKg) : '');
      setCkWaist(ck.waistCm ? String(ck.waistCm) : '');
      setCkAbdomen(ck.abdomenCm ? String(ck.abdomenCm) : '');
      setCkHip(ck.hipCm ? String(ck.hipCm) : '');
      setCkEnergy('media');
      setCkSleep('bien');
      setCkWater(ck.waterLiters ? String(ck.waterLiters) : String(profile?.dailyWaterGoalL ?? 2));
      setCkNotes(ck.notes || '');
      setCheckinModalOpen(true);
    } else if (shortcutDraft.workout) {
      const wk = shortcutDraft.workout;
      const act = wk.activity || 'gym';
      const meta = FITNESS_ACTIVITY_META[act];
      setEditingWorkout(null);
      setWkActivity(act);
      setWkTitle(wk.title || meta.defaultTitle);
      setWkDate(wk.date || getTodayDateStr());
      setWkDuration(String(wk.durationMin || meta.defaultDuration));
      setWkDistance(wk.distanceKm ? String(wk.distanceKm) : '');
      setWkIntensity(act === 'yoga' || act === 'meditacion' ? 'suave' : 'moderada');
      setWkMood('bien');
      setWkExercises('');
      setWkNotes(wk.notes || '');
      setWorkoutModalOpen(true);
    }
    onConsumeShortcutDraft?.();
  }, [shortcutDraft, profile?.dailyWaterGoalL, onConsumeShortcutDraft]);

  const showToast = (msg: string) => {
    setSavedNotice(msg);
    window.setTimeout(() => setSavedNotice(null), 3200);
  };

  const navigateView = (next: FitnessView) => {
    setErrorMsg(null);
    setConfirmDeleteWorkoutId(null);
    setConfirmDeleteCheckinId(null);
    setConfirmModalDelete(false);
    if (next === 'plan') {
      setPlanHeight(profile?.heightCm ? String(profile.heightCm) : '');
      setPlanStartWeight(profile?.startWeightKg ? String(profile.startWeightKg) : '');
      setPlanGoalWeight(profile?.goalWeightKg ? String(profile.goalWeightKg) : '');
      setPlanStartWaist(profile?.startWaistCm ? String(profile.startWaistCm) : '');
      setPlanGoalWaist(profile?.goalWaistCm ? String(profile.goalWaistCm) : '');
      setPlanGymGoal(profile?.weeklyGymGoal ?? 3);
      setPlanRunGoal(profile?.weeklyRunGoal ?? 2);
      setPlanYogaGoal(profile?.weeklyYogaGoal ?? 2);
      setPlanMedGoal(profile?.weeklyMeditationGoal ?? 4);
      setPlanWaterGoal(String(profile?.dailyWaterGoalL ?? 2));
      setPlanStepsGoal(String(profile?.dailyStepsGoal ?? 8000));
      setPlanNotes(profile?.notes || '');
    }
    setActiveView(next);
    scrollBodyRef.current?.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleDeleteWorkoutSafe = async (id: string, closeSheet = false) => {
    setErrorMsg(null);
    try {
      await onDeleteWorkout(id);
      setConfirmDeleteWorkoutId(null);
      setConfirmModalDelete(false);
      if (closeSheet) {
        setEditingWorkout(null);
        setWorkoutModalOpen(false);
      }
      showToast('Sesión eliminada.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pude borrar la sesión.');
    }
  };

  const handleDeleteCheckinSafe = async (id: string, closeSheet = false) => {
    setErrorMsg(null);
    try {
      await onDeleteCheckin(id);
      setConfirmDeleteCheckinId(null);
      setConfirmModalDelete(false);
      if (closeSheet) {
        setEditingCheckin(null);
        setCheckinModalOpen(false);
      }
      showToast('Control eliminado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pude borrar el control.');
    }
  };

  const openNewWorkoutModal = (presetActivity: FitnessActivityType = 'gym') => {
    const meta = FITNESS_ACTIVITY_META[presetActivity];
    setEditingWorkout(null);
    setWkActivity(presetActivity);
    setWkTitle(meta.defaultTitle);
    setWkDate(getTodayDateStr());
    setWkDuration(String(meta.defaultDuration));
    setWkDistance(presetActivity === 'correr' ? '4' : '');
    setWkIntensity(
      presetActivity === 'yoga' || presetActivity === 'meditacion' || presetActivity === 'movilidad'
        ? 'suave'
        : 'moderada'
    );
    setWkMood('bien');
    setWkExercises('');
    setWkNotes('');
    setConfirmModalDelete(false);
    setErrorMsg(null);
    setWorkoutModalOpen(true);
  };

  const openEditWorkoutModal = (w: FitnessWorkout) => {
    setEditingWorkout(w);
    setWkActivity(w.activity);
    setWkTitle(w.title);
    setWkDate(w.date);
    setWkDuration(String(w.durationMin));
    setWkDistance(w.distanceKm > 0 ? String(w.distanceKm) : '');
    setWkIntensity(w.intensity);
    setWkMood(w.energyMood);
    setWkExercises(w.exercisesText);
    setWkNotes(w.notes);
    setConfirmModalDelete(false);
    setErrorMsg(null);
    setWorkoutModalOpen(true);
  };

  const applyStarterTemplate = (tplId: string) => {
    const tpl = WORKOUT_STARTER_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    setWkActivity(tpl.activity);
    setWkTitle(tpl.title);
    setWkDuration(String(tpl.durationMin));
    setWkDistance(tpl.distanceKm > 0 ? String(tpl.distanceKm) : '');
    setWkIntensity(tpl.intensity);
    setWkExercises(tpl.exercisesText);
  };

  const handleSubmitWorkout = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const durationMin = Number(wkDuration.replace(',', '.'));
    if (!Number.isFinite(durationMin) || durationMin < 1) {
      setErrorMsg('Ingresá cuántos minutos duró la sesión.');
      return;
    }
    const distanceKm = wkDistance.trim() ? Number(wkDistance.replace(',', '.')) || 0 : 0;
    const paceMinPerKm = distanceKm > 0 ? formatPaceMinPerKm(durationMin, distanceKm) : '';
    const refWeight = summary.latestCheckin?.weightKg || profile?.startWeightKg || 68;
    const caloriesEst = estimateWorkoutCalories(wkActivity, durationMin, wkIntensity, refWeight);
    const payload: FitnessWorkoutInput = {
      activity: wkActivity,
      title: wkTitle.trim() || FITNESS_ACTIVITY_META[wkActivity].defaultTitle,
      date: wkDate || getTodayDateStr(),
      durationMin: Math.round(durationMin),
      distanceKm: Math.max(0, Math.round(distanceKm * 100) / 100),
      paceMinPerKm,
      caloriesEst,
      intensity: wkIntensity,
      energyMood: wkMood,
      exercisesText: wkExercises.trim(),
      notes: wkNotes.trim(),
    };

    try {
      if (editingWorkout) {
        await onUpdateWorkout(editingWorkout.id, payload);
        showToast('Sesión actualizada.');
      } else {
        await onCreateWorkout(payload);
        showToast('¡Sesión guardada!');
      }
      setWorkoutModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pude guardar el registro.');
    }
  };

  const openNewCheckinModal = () => {
    setEditingCheckin(null);
    setCkDate(getTodayDateStr());
    setCkWeight(summary.latestCheckin ? String(summary.latestCheckin.weightKg) : '');
    setCkWaist(summary.latestCheckin?.waistCm ? String(summary.latestCheckin.waistCm) : '');
    setCkAbdomen(summary.latestCheckin?.abdomenCm ? String(summary.latestCheckin.abdomenCm) : '');
    setCkHip(summary.latestCheckin?.hipCm ? String(summary.latestCheckin.hipCm) : '');
    setCkEnergy('media');
    setCkSleep('bien');
    setCkWater(String(profile?.dailyWaterGoalL ?? 2));
    setCkNotes('');
    setConfirmModalDelete(false);
    setErrorMsg(null);
    setCheckinModalOpen(true);
  };

  const openEditCheckinModal = (c: FitnessCheckin) => {
    setEditingCheckin(c);
    setCkDate(c.date);
    setCkWeight(String(c.weightKg));
    setCkWaist(c.waistCm > 0 ? String(c.waistCm) : '');
    setCkAbdomen(c.abdomenCm > 0 ? String(c.abdomenCm) : '');
    setCkHip(c.hipCm > 0 ? String(c.hipCm) : '');
    setCkEnergy(c.energy);
    setCkSleep(c.sleepQuality);
    setCkWater(c.waterLiters > 0 ? String(c.waterLiters) : '0');
    setCkNotes(c.notes);
    setConfirmModalDelete(false);
    setErrorMsg(null);
    setCheckinModalOpen(true);
  };

  const handleSubmitCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const weightKg = Number(ckWeight.replace(',', '.'));
    if (!Number.isFinite(weightKg) || weightKg < 25 || weightKg > 300) {
      setErrorMsg('Ingresá tu peso en kg (entre 25 y 300).');
      return;
    }
    const payload: FitnessCheckinInput = {
      date: ckDate || getTodayDateStr(),
      weightKg: Math.round(weightKg * 10) / 10,
      waistCm: ckWaist.trim() ? Number(ckWaist.replace(',', '.')) || 0 : 0,
      abdomenCm: ckAbdomen.trim() ? Number(ckAbdomen.replace(',', '.')) || 0 : 0,
      hipCm: ckHip.trim() ? Number(ckHip.replace(',', '.')) || 0 : 0,
      energy: ckEnergy,
      sleepQuality: ckSleep,
      waterLiters: ckWater.trim() ? Number(ckWater.replace(',', '.')) || 0 : 0,
      notes: ckNotes.trim(),
    };

    try {
      if (editingCheckin) {
        await onUpdateCheckin(editingCheckin.id, payload);
        showToast('Control actualizado.');
      } else {
        await onCreateCheckin(payload);
        showToast('¡Peso y medidas guardados!');
      }
      setCheckinModalOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pude guardar el control.');
    }
  };

  const handleSavePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const payload: FitnessProfileInput = {
      heightCm: planHeight.trim() ? Number(planHeight.replace(',', '.')) || 0 : 0,
      startWeightKg: planStartWeight.trim() ? Number(planStartWeight.replace(',', '.')) || 0 : 0,
      goalWeightKg: planGoalWeight.trim() ? Number(planGoalWeight.replace(',', '.')) || 0 : 0,
      startWaistCm: planStartWaist.trim() ? Number(planStartWaist.replace(',', '.')) || 0 : 0,
      goalWaistCm: planGoalWaist.trim() ? Number(planGoalWaist.replace(',', '.')) || 0 : 0,
      weeklyGymGoal: Math.max(0, Math.min(14, planGymGoal)),
      weeklyRunGoal: Math.max(0, Math.min(14, planRunGoal)),
      weeklyYogaGoal: Math.max(0, Math.min(21, planYogaGoal)),
      weeklyMeditationGoal: Math.max(0, Math.min(21, planMedGoal)),
      dailyWaterGoalL: Math.max(0, Math.min(10, Number(planWaterGoal.replace(',', '.')) || 0)),
      dailyStepsGoal: Math.max(0, Math.min(50000, Number(planStepsGoal) || 0)),
      notes: planNotes.trim(),
    };
    try {
      await onSaveProfile(payload);
      showToast('Tu plan personal quedó guardado.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No pude guardar tu plan.');
    }
  };

  const filteredWorkouts = useMemo(() => {
    const base =
      activityFilter === 'todos'
        ? workouts
        : activityFilter === 'otros'
        ? workouts.filter((w) => !['gym', 'correr', 'yoga', 'meditacion'].includes(w.activity))
        : workouts.filter((w) => w.activity === activityFilter);
    return [...base].sort((a, b) => b.date.localeCompare(a.date));
  }, [workouts, activityFilter]);

  const groupedWorkouts = useMemo(() => {
    const groups: { date: string; label: string; items: FitnessWorkout[] }[] = [];
    for (const w of filteredWorkouts) {
      const prev = groups[groups.length - 1];
      if (prev && prev.date === w.date) {
        prev.items.push(w);
      } else {
        groups.push({ date: w.date, label: formatGroupDateLabel(w.date, todayYmd), items: [w] });
      }
    }
    return groups;
  }, [filteredWorkouts, todayYmd]);

  const recentWorkouts = useMemo(
    () => [...workouts].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3),
    [workouts]
  );

  const weightChartItems = useMemo(
    () => checkins.filter((c) => c.weightKg > 0).map((c) => ({ date: c.date, value: c.weightKg })),
    [checkins]
  );
  const waistChartItems = useMemo(
    () => checkins.filter((c) => c.waistCm > 0).map((c) => ({ date: c.date, value: c.waistCm })),
    [checkins]
  );
  const abdomenChartItems = useMemo(
    () => checkins.filter((c) => c.abdomenCm > 0).map((c) => ({ date: c.date, value: c.abdomenCm })),
    [checkins]
  );

  const weeklySessionCount = summary.weekWorkouts.length;
  const claraPrompts = [
    {
      label: 'Comidas para bajar barriga (+40)',
      desc: 'Menú diario argentino rico en proteína sin pasar hambre.',
      prompt:
        'Como especialista en nutrición para mujeres de 44 años que van al gym, corren, hacen yoga y meditan, revisá mis datos registrados y armame un ejemplo práctico de día de comidas argentinas ricas en proteína para bajar grasa abdominal sin pasar hambre.',
      sticker: STICKER_NUTRICION,
    },
    {
      label: 'Equilibrar gym, correr, yoga y calma',
      desc: 'Cómo distribuir tu semana sin disparar el cortisol.',
      prompt:
        'Según lo que tengo registrado esta semana, ¿cómo me conviene organizar mis días de gym de fuerza, correr, yoga y meditación para bajar peso y barriga a los 44 años sin subir el cortisol ni agotarme?',
      sticker: STICKER_CORRER,
    },
    {
      label: 'Interpretar peso, cintura y hormonas',
      desc: 'Qué mirar más allá de la balanza y chequeos anuales.',
      prompt:
        'Explicame como especialista en metabolismo femenino de 44 años cómo interpretar mi evolución de peso y cintura, qué hábitos más ayudan a bajar barriga (proteína, fuerza, sueño, meditación/estrés) y qué chequeo médico conviene hacer anualmente.',
      sticker: STICKER_MEDIDAS,
    },
  ];

  const segmentedTabs: { id: FitnessView; label: string; icon: React.ReactNode }[] = [
    { id: 'resumen', label: 'Hoy', icon: <Home className="w-4 h-4 shrink-0" /> },
    { id: 'entrenos', label: 'Sesiones', icon: <CalendarDays className="w-4 h-4 shrink-0" /> },
    { id: 'avances', label: 'Avances', icon: <LineChart className="w-4 h-4 shrink-0" /> },
    { id: 'plan', label: 'Mi plan', icon: <SlidersHorizontal className="w-4 h-4 shrink-0" /> },
  ];

  return (
    <div className="h-full min-h-0 flex flex-col overflow-hidden">
      {/* Native Pinned Top Bar (changes cleanly between hub & sub-views) */}
      <header className="shrink-0 z-20 pt-0.5 pb-2 space-y-2.5">
        {activeView === 'resumen' ? (
          <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 px-3.5 py-3 sm:px-5 sm:py-4 flex flex-col min-[410px]:flex-row min-[410px]:items-center min-[410px]:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <PhotoIllustrationImg
                src={ILLUSTRATIONS.cuidadoPersonal}
                alt="Cuidado personal"
                framed
                className="w-[72px] h-[72px] sm:w-20 sm:h-20 shrink-0"
              />
              <div className="min-w-0">
                <h1 className="font-display text-lg min-[360px]:text-xl sm:text-2xl font-bold text-[#4A2E1B] leading-tight">
                  Cuidado personal
                </h1>
                <p className="text-xs sm:text-sm text-[#7A5B44] mt-0.5 tabular-nums leading-snug">
                  {weeklySessionCount === 0
                    ? 'Tu espacio de cuerpo, calma y avances'
                    : `${weeklySessionCount} ${
                        weeklySessionCount === 1 ? 'sesión' : 'sesiones'
                      } esta semana · ${summary.weekTotalMin} min`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => openNewWorkoutModal('gym')}
              aria-label="Registrar sesión"
              className="w-full min-[410px]:w-auto min-h-[44px] px-3.5 sm:px-4 rounded-2xl bg-[#4A2E1B] hover:bg-[#5E3B23] text-[#FFFDF7] text-sm font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span>Registrar</span>
            </button>
          </div>
        ) : (
          <div className="rounded-[22px] bg-[#FFFDF7] border border-[#4A2E1B]/12 px-2.5 py-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigateView('resumen')}
              className="min-h-[44px] pl-1.5 pr-3 rounded-2xl hover:bg-[#F6EDE0] text-[#4A2E1B] inline-flex items-center gap-1 font-display font-bold text-sm active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <ChevronLeft className="w-5 h-5" />
              <span>Hoy</span>
            </button>

            <h1 className="font-display text-base sm:text-lg font-bold text-[#4A2E1B] truncate">
              {VIEW_TITLES[activeView]}
            </h1>

            <div className="shrink-0">
              {activeView === 'entrenos' && (
                <button
                  type="button"
                  onClick={() => openNewWorkoutModal('gym')}
                  className="min-h-[40px] px-3 rounded-2xl bg-[#4A2E1B] text-[#FFFDF7] text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Nueva</span>
                </button>
              )}
              {activeView === 'avances' && (
                <button
                  type="button"
                  onClick={openNewCheckinModal}
                  className="min-h-[40px] px-3 rounded-2xl bg-[#FCE79C] text-[#4A2E1B] text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Medir</span>
                </button>
              )}
              {(activeView === 'plan' || activeView === 'clara' || activeView === 'sincronizar') && (
                <div className="w-10 h-10 flex items-center justify-center">
                  {activeView === 'sincronizar' ? (
                    <span className="w-9 h-9 rounded-xl bg-[#E2F0ED] text-[#2F645B] flex items-center justify-center">
                      <Smartphone className="w-4 h-4" />
                    </span>
                  ) : (
                    <IllustrationImg
                      src={
                        activeView === 'clara'
                          ? ILLUSTRATIONS.contadoraAvatar
                          : ILLUSTRATIONS.cuidadoPersonal
                      }
                      alt=""
                      className="w-9 h-9"
                    />
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Native iOS-style Segmented Tab Control */}
        <nav
          aria-label="Navegación de Cuidado personal"
          className="rounded-2xl bg-[#EFE6D5] p-1 grid grid-cols-4 gap-1 border border-[#4A2E1B]/8"
        >
          {segmentedTabs.map((tab) => {
            const active =
              activeView === tab.id ||
              ((activeView === 'clara' || activeView === 'sincronizar') && tab.id === 'resumen');
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateView(tab.id)}
                aria-current={activeView === tab.id ? 'page' : undefined}
                className={`min-h-[46px] min-[390px]:min-h-[42px] px-1 min-[390px]:px-1.5 py-1.5 min-[390px]:py-0 rounded-xl flex flex-col min-[390px]:flex-row items-center justify-center gap-0.5 min-[390px]:gap-1.5 text-[10.5px] min-[390px]:text-xs sm:text-[13px] font-display font-bold whitespace-nowrap transition-all cursor-pointer active:scale-[0.98] ${
                  active
                    ? 'bg-[#FFFDF7] text-[#4A2E1B] shadow-[0_1px_3px_rgba(74,46,27,0.12)]'
                    : 'text-[#7A5B44] hover:text-[#4A2E1B]'
                }`}
              >
                {tab.icon}
                <span className="truncate max-w-full">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div
        ref={scrollBodyRef}
        className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-4 pb-24 lg:pb-6 pr-0.5"
      >
      {savedNotice && (
        <div
          role="status"
          className="rounded-2xl bg-[#E8F2DF] border border-[#3C6E29]/25 px-4 py-3 text-sm font-medium text-[#2F5B22] flex items-center gap-2"
        >
          <Check className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      {errorMsg && !workoutModalOpen && !checkinModalOpen && (
        <div className="rounded-2xl bg-[#FAD3CB] border border-[#A23220]/30 px-4 py-3 text-sm font-medium text-[#7A2F22]">
          {errorMsg}
        </div>
      )}

      {/* VIEW 1: HOY (HUB PRINCIPAL) */}
      {activeView === 'resumen' && (
        <div className="space-y-4">
          {/* 7-day Rhythm Strip */}
          <section className="rounded-[24px] bg-[#FFFDF7] border border-[#4A2E1B]/12 px-4 py-3.5">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-display font-bold text-[#7A5B44]">
                Tu ritmo esta semana
              </span>
              <span className="text-xs font-semibold text-[#4A2E1B] tabular-nums">
                {summary.last7DaysActiveDates.size} días con movimiento
              </span>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {weekDays.map((d) => {
                const active = summary.last7DaysActiveDates.has(d.ymd);
                return (
                  <div
                    key={d.ymd}
                    className={`rounded-2xl py-2 flex flex-col items-center justify-center gap-1 ${
                      d.isToday
                        ? 'bg-[#FCE79C]/65 border border-[#4A2E1B]/25'
                        : 'bg-[#FBF5E6]'
                    }`}
                  >
                    <span className="text-[11px] font-bold text-[#7A5B44]">{d.letter}</span>
                    <span
                      className={`w-6 h-6 rounded-full flex items-center justify-center ${
                        active
                          ? 'bg-[#3C6E29] text-[#FFFDF7]'
                          : 'bg-[#EDE3D1] text-transparent'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* 2x2 Tactile Habit Action Tiles */}
          <section aria-label="Registro rápido de hábitos">
            <div className="grid grid-cols-1 min-[355px]:grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
              <HabitTile
                label="Gym / Fuerza"
                done={summary.weekGymCount}
                goal={profile?.weeklyGymGoal ?? 3}
                subtitle="Tocá para sumar"
                stickerSrc={ILLUSTRATIONS.gym}
                stickerAlt="Gym fuerza"
                barColor="bg-[#D97B66]"
                tintBg="bg-[#FAD3CB]/45"
                onQuickAdd={() => openNewWorkoutModal('gym')}
              />
              <HabitTile
                label="Correr"
                done={summary.weekRunCount}
                goal={profile?.weeklyRunGoal ?? 2}
                subtitle={summary.weekRunKm > 0 ? `${formatKm(summary.weekRunKm)} sem.` : 'Tocá para sumar'}
                stickerSrc={STICKER_CORRER}
                stickerAlt="Correr"
                barColor="bg-[#5D8F49]"
                tintBg="bg-[#E8F2DF]/65"
                onQuickAdd={() => openNewWorkoutModal('correr')}
              />
              <HabitTile
                label="Yoga"
                done={summary.weekYogaCount}
                goal={profile?.weeklyYogaGoal ?? 2}
                subtitle="Movilidad y calma"
                stickerSrc={ILLUSTRATIONS.yoga}
                stickerAlt="Yoga"
                barColor="bg-[#8B76BD]"
                tintBg="bg-[#EEE9F9]/75"
                onQuickAdd={() => openNewWorkoutModal('yoga')}
              />
              <HabitTile
                label="Meditación"
                done={summary.weekMeditationCount}
                goal={profile?.weeklyMeditationGoal ?? 4}
                subtitle={
                  summary.monthMeditationMin > 0
                    ? `${summary.monthMeditationMin} min mes`
                    : 'Respiración y descanso'
                }
                stickerSrc={ILLUSTRATIONS.meditacion}
                stickerAlt="Meditación"
                barColor="bg-[#4C8A7E]"
                tintBg="bg-[#E2F0ED]/70"
                onQuickAdd={() => openNewWorkoutModal('meditacion')}
              />
            </div>
          </section>

          {/* Compact Weight & Waist Snapshot + Quick Check-in */}
          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={openNewCheckinModal}
              className="text-left rounded-[24px] bg-[#FFFDF7] border border-[#4A2E1B]/12 hover:border-[#4A2E1B]/30 p-3.5 sm:p-4 flex items-center gap-3 sm:gap-3.5 active:scale-[0.99] transition-transform cursor-pointer"
            >
              <StickerThumb src={STICKER_MEDIDAS} alt="Peso y medidas" className="w-[72px] h-[72px] sm:w-20 sm:h-20" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#7A5B44]">Peso y cintura</div>
                <div className="mt-0.5 flex items-baseline gap-2.5 flex-wrap tabular-nums">
                  <span className="text-xl font-bold text-[#4A2E1B]">
                    {summary.latestCheckin ? formatKg(summary.latestCheckin.weightKg) : 'Cargar peso'}
                  </span>
                  {summary.latestCheckin && summary.latestCheckin.waistCm > 0 && (
                    <span className="text-sm font-semibold text-[#7A5B44]">
                      · {formatCm(summary.latestCheckin.waistCm)}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-[#7A5B44] mt-0.5 truncate tabular-nums">
                  {summary.weightDeltaFromStart !== null
                    ? `Avance: ${formatSignedDelta(summary.weightDeltaFromStart, 'kg')}`
                    : 'Tocá para registrar hoy'}
                  {summary.waistDeltaFromStart !== null
                    ? ` · ${formatSignedDelta(summary.waistDeltaFromStart, 'cm')} cintura`
                    : ''}
                </div>
              </div>
              <span className="w-9 h-9 rounded-2xl bg-[#FCE79C] text-[#4A2E1B] flex items-center justify-center shrink-0">
                <Plus className="w-4 h-4" />
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigateView('avances')}
              className="text-left rounded-[24px] bg-[#FFFDF7] border border-[#4A2E1B]/12 hover:border-[#4A2E1B]/30 p-3.5 sm:p-4 flex items-center gap-3 sm:gap-3.5 active:scale-[0.99] transition-transform cursor-pointer"
            >
              <StickerThumb src={STICKER_NUTRICION} alt="Este mes" className="w-[72px] h-[72px] sm:w-20 sm:h-20" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-[#7A5B44]">Resumen del mes</div>
                <div className="mt-0.5 text-xl font-bold text-[#4A2E1B] tabular-nums">
                  {summary.monthWorkoutsCount}{' '}
                  {summary.monthWorkoutsCount === 1 ? 'sesión' : 'sesiones'}
                </div>
                <div className="text-[11px] text-[#7A5B44] mt-0.5 truncate tabular-nums">
                  {summary.monthTotalMin} min
                  {summary.monthRunKm > 0 ? ` · ${formatKm(summary.monthRunKm)}` : ''}
                  {summary.latestWaterL > 0
                    ? ` · Agua ${summary.latestWaterL.toLocaleString('es-AR')} L`
                    : ''}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#7A5B44] shrink-0" />
            </button>
          </section>

          {/* Recent Saved Sessions on Hoy (direct Edit & Delete access) */}
          {recentWorkouts.length > 0 && (
            <section aria-label="Últimas sesiones guardadas" className="space-y-1.5">
              <div className="px-2 flex items-center justify-between gap-2">
                <h2 className="text-xs font-display font-bold text-[#7A5B44]">
                  Últimas sesiones guardadas
                </h2>
                <button
                  type="button"
                  onClick={() => navigateView('entrenos')}
                  className="text-xs font-semibold text-[#4A2E1B] hover:underline cursor-pointer"
                >
                  Ver todas
                </button>
              </div>
              <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden">
                {recentWorkouts.map((w) => {
                  const meta = FITNESS_ACTIVITY_META[w.activity];
                  const confirming = confirmDeleteWorkoutId === w.id;
                  return (
                    <div
                      key={w.id}
                      className="px-3.5 py-3 flex flex-wrap items-center gap-2.5 sm:gap-3 hover:bg-[#FBF5E6]/70 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => openEditWorkoutModal(w)}
                        className="flex items-center gap-3 min-w-0 flex-1 basis-[180px] text-left cursor-pointer"
                      >
                        <StickerThumb
                          src={getStickerForActivity(w.activity)}
                          alt={meta.label}
                          className="w-[72px] h-[72px] sm:w-20 sm:h-20"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-bold text-[#4A2E1B] truncate">
                            {w.title}
                          </div>
                          <div className="text-xs text-[#7A5B44] truncate tabular-nums">
                            {formatGroupDateLabel(w.date, todayYmd)} · {w.durationMin} min
                            {w.distanceKm > 0 ? ` · ${formatKm(w.distanceKm)}` : ''}
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditWorkoutModal(w)}
                          aria-label={`Editar ${w.title}`}
                          className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {confirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteWorkoutSafe(w.id)}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#C5422D] text-white text-xs font-semibold cursor-pointer"
                            >
                              Borrar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteWorkoutId(null)}
                              className="min-h-[36px] px-2 rounded-xl bg-[#F6EDE0] text-[#4A2E1B] text-xs cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteWorkoutId(w.id)}
                            aria-label={`Borrar ${w.title}`}
                            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#FAD3CB] flex items-center justify-center text-[#7A5B44] hover:text-[#A23220] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Native iOS-style Grouped Navigation Menu */}
          <section
            aria-label="Secciones de cuidado personal"
            className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden"
          >
            <button
              type="button"
              onClick={() => navigateView('entrenos')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left min-h-[62px]"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#FAD3CB]/60 text-[#7A2F22] flex items-center justify-center shrink-0">
                <CalendarDays className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#4A2E1B]">Historial de sesiones</div>
                <div className="text-xs text-[#7A5B44] truncate">
                  {workouts.length === 0
                    ? 'Gym, correr, yoga, meditación y más'
                    : `${workouts.length} ${workouts.length === 1 ? 'registro guardado' : 'registros guardados'}`}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9A7B63] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateView('avances')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left min-h-[62px]"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#E8F2DF] text-[#3C6E29] flex items-center justify-center shrink-0">
                <LineChart className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#4A2E1B]">Avances y gráficos</div>
                <div className="text-xs text-[#7A5B44] truncate">
                  {checkins.length === 0
                    ? 'Seguimiento de peso, cintura y abdomen'
                    : `${checkins.length} ${checkins.length === 1 ? 'control cargado' : 'controles cargados'}`}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9A7B63] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateView('plan')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left min-h-[62px]"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#FCE79C]/80 text-[#6F4E12] flex items-center justify-center shrink-0">
                <Heart className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#4A2E1B]">Mi plan y metas semanales</div>
                <div className="text-xs text-[#7A5B44] truncate">
                  {profile?.goalWeightKg
                    ? `Meta: ${formatKg(profile.goalWeightKg)}${
                        profile.goalWaistCm ? ` · ${formatCm(profile.goalWaistCm)}` : ''
                      }`
                    : 'Configurá tus metas a tu ritmo'}
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9A7B63] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateView('sincronizar')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left min-h-[62px]"
            >
              <span className="w-10 h-10 rounded-2xl bg-[#E2F0ED] text-[#2F645B] flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#4A2E1B]">
                  Sincronizar con salud (iOS y Android)
                </div>
                <div className="text-xs text-[#7A5B44] truncate">
                  Apple Salud, Google Fit, podómetro, Strava y calendario
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9A7B63] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => navigateView('clara')}
              className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left min-h-[62px]"
            >
              <StickerThumb
                src={ILLUSTRATIONS.contadoraAvatar}
                alt="Clara"
                className="w-10 h-10 rounded-full"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#4A2E1B]">Consultá con Clara</div>
                <div className="text-xs text-[#7A5B44] truncate">
                  Nutrición +40 · Fuerza, running, yoga y metabolismo
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#9A7B63] shrink-0" />
            </button>
          </section>
        </div>
      )}

      {/* VIEW 2: SESIONES (AGRUPADAS POR FECHA) */}
      {activeView === 'entrenos' && (
        <div className="space-y-4">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1">
            {(
              [
                { id: 'todos', label: 'Todas' },
                { id: 'gym', label: 'Gym' },
                { id: 'correr', label: 'Correr' },
                { id: 'yoga', label: 'Yoga' },
                { id: 'meditacion', label: 'Meditación' },
                { id: 'otros', label: 'Otras' },
              ] as { id: ActivityFilter; label: string }[]
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setActivityFilter(f.id)}
                className={`min-h-[46px] pl-2 pr-3.5 py-1.5 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-2 ${
                  activityFilter === f.id
                    ? 'bg-[#4A2E1B] text-[#FFFDF7]'
                    : 'bg-[#FFFDF7] border border-[#4A2E1B]/12 text-[#7A5B44] hover:text-[#4A2E1B]'
                }`}
              >
                <StickerThumb
                  src={getStickerForFilter(f.id)}
                  alt=""
                  className="w-8 h-8 rounded-xl"
                />
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          {groupedWorkouts.length === 0 ? (
            <div className="rounded-[28px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-8 text-center">
              <StickerThumb
                src={getStickerForFilter(activityFilter)}
                alt={
                  activityFilter === 'todos'
                    ? 'Todavía sin sesiones'
                    : `Sin sesiones de ${activityFilter}`
                }
                className="w-20 h-20 mx-auto mb-3"
              />
              <h3 className="text-base font-bold text-[#4A2E1B]">Todavía no hay sesiones acá</h3>
              <p className="mt-1 text-sm text-[#7A5B44] max-w-sm mx-auto">
                Registrá tu gym, corrida, práctica de yoga o meditación para seguir tu constancia.
              </p>
              <button
                type="button"
                onClick={() =>
                  openNewWorkoutModal(
                    activityFilter === 'correr'
                      ? 'correr'
                      : activityFilter === 'yoga'
                      ? 'yoga'
                      : activityFilter === 'meditacion'
                      ? 'meditacion'
                      : 'gym'
                  )
                }
                className="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#4A2E1B] text-[#FFFDF7] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Registrar sesión
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {groupedWorkouts.map((group) => (
                <section key={group.date} className="space-y-1.5">
                  <h2 className="px-2 text-xs font-display font-bold text-[#7A5B44]">
                    {group.label}
                  </h2>
                  <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden">
                    {group.items.map((w) => {
                      const meta = FITNESS_ACTIVITY_META[w.activity];
                      const confirming = confirmDeleteWorkoutId === w.id;
                      return (
                        <article key={w.id} className="p-4 flex flex-col gap-2">
                          <div className="flex flex-wrap items-start gap-2.5 sm:gap-3">
                            <button
                              type="button"
                              onClick={() => openEditWorkoutModal(w)}
                              className="flex items-start gap-3 min-w-0 flex-1 basis-[180px] text-left cursor-pointer"
                            >
                              <StickerThumb
                                src={getStickerForActivity(w.activity)}
                                alt={meta.label}
                                className="w-[72px] h-[72px] sm:w-20 sm:h-20"
                              />
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-x-2">
                                  <h3 className="text-sm font-bold text-[#4A2E1B]">{w.title}</h3>
                                  <span className="text-xs text-[#7A5B44]">{meta.shortLabel}</span>
                                </div>
                                <div className="mt-0.5 text-xs text-[#7A5B44] tabular-nums">
                                  {w.durationMin} min
                                  {w.distanceKm > 0 ? ` · ${formatKm(w.distanceKm)}` : ''}
                                  {w.paceMinPerKm ? ` · ${w.paceMinPerKm} min/km` : ''}
                                  {w.caloriesEst > 0 ? ` · ~${w.caloriesEst} kcal` : ''}
                                </div>
                                <div className="mt-0.5 text-xs text-[#7A5B44]">
                                  {INTENSITY_LABELS[w.intensity]} · {MOOD_LABELS[w.energyMood]}
                                </div>
                              </div>
                            </button>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => openEditWorkoutModal(w)}
                                aria-label="Editar sesión"
                                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {confirming ? (
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => void handleDeleteWorkoutSafe(w.id)}
                                    className="min-h-[36px] px-2.5 rounded-xl bg-[#C5422D] text-white text-xs font-semibold cursor-pointer"
                                  >
                                    Borrar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteWorkoutId(null)}
                                    className="min-h-[36px] px-2 rounded-xl bg-[#F6EDE0] text-[#4A2E1B] text-xs cursor-pointer"
                                  >
                                    No
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteWorkoutId(w.id)}
                                  aria-label="Eliminar sesión"
                                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#FAD3CB] flex items-center justify-center text-[#7A5B44] hover:text-[#A23220] cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>

                          {w.exercisesText && (
                            <p className="text-xs text-[#4A2E1B] bg-[#FBF5E6] rounded-2xl px-3.5 py-2.5 leading-relaxed whitespace-pre-line">
                              {w.exercisesText}
                            </p>
                          )}
                          {w.notes && <p className="text-xs text-[#7A5B44] italic">{w.notes}</p>}
                        </article>
                      );
                    })}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 3: AVANCES Y GRÁFICOS */}
      {activeView === 'avances' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-[24px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4">
              <div className="text-xs font-semibold text-[#7A5B44]">Peso actual</div>
              <div className="mt-1 text-2xl font-bold text-[#4A2E1B] tabular-nums">
                {summary.latestCheckin ? formatKg(summary.latestCheckin.weightKg) : '—'}
              </div>
              <div className="mt-1 text-[11px] text-[#7A5B44] tabular-nums">
                {summary.weightDeltaFromStart !== null
                  ? formatSignedDelta(summary.weightDeltaFromStart, 'kg')
                  : 'Sin variación aún'}
                {profile && profile.goalWeightKg > 0 ? ` · meta ${formatKg(profile.goalWeightKg)}` : ''}
              </div>
              {summary.weightProgressPct !== null && (
                <div className="mt-2.5 h-2 rounded-full bg-[#F1E8D8] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#5D8F49]"
                    style={{ width: `${summary.weightProgressPct}%` }}
                  />
                </div>
              )}
            </div>

            <div className="rounded-[24px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4">
              <div className="flex items-center justify-between gap-1">
                <span className="text-xs font-semibold text-[#7A5B44]">Cintura</span>
                {summary.waistToHeightRatio !== null && (
                  <span className="text-[11px] font-semibold text-[#7A5B44] tabular-nums">
                    ICA {summary.waistToHeightRatio.toLocaleString('es-AR')}
                  </span>
                )}
              </div>
              <div className="mt-1 text-2xl font-bold text-[#4A2E1B] tabular-nums">
                {summary.latestCheckin && summary.latestCheckin.waistCm > 0
                  ? formatCm(summary.latestCheckin.waistCm)
                  : '—'}
              </div>
              <div className="mt-1 text-[11px] text-[#7A5B44] tabular-nums">
                {summary.waistDeltaFromStart !== null
                  ? formatSignedDelta(summary.waistDeltaFromStart, 'cm')
                  : 'Foco grasa abdominal'}
              </div>
              {summary.waistProgressPct !== null && (
                <div className="mt-2.5 h-2 rounded-full bg-[#F1E8D8] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#D97B66]"
                    style={{ width: `${summary.waistProgressPct}%` }}
                  />
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
            <SimpleTrendChart
              title="Evolución del peso"
              unit="kg"
              strokeColor="#5D8F49"
              fillColor="#E8F2DF"
              items={weightChartItems}
              emptyText="Cuando registres tu primer peso, acá vas a ver tu curva con calma."
            />
            <SimpleTrendChart
              title="Cintura (grasa abdominal)"
              unit="cm"
              strokeColor="#D97B66"
              fillColor="#FAD3CB"
              items={waistChartItems}
              emptyText="Sumá tu medida de cintura: a los 44 años bajar cm importa tanto como la balanza."
            />
          </div>

          {abdomenChartItems.length > 0 && (
            <SimpleTrendChart
              title="Abdomen / ombligo"
              unit="cm"
              strokeColor="#8B76BD"
              fillColor="#EAE4F7"
              items={abdomenChartItems}
              emptyText="Sin registros todavía."
            />
          )}

          {checkins.length === 0 ? (
            <div className="rounded-[28px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-8 text-center">
              <StickerThumb
                src={STICKER_MEDIDAS}
                alt="Medidas y peso"
                className="w-20 h-20 mx-auto mb-3"
              />
              <h3 className="text-base font-bold text-[#4A2E1B]">Empezá tu registro de avances</h3>
              <p className="mt-1 text-sm text-[#7A5B44] max-w-sm mx-auto">
                Pesate una vez por semana en ayunas y anotá cintura o abdomen cada 2 semanas.
              </p>
              <button
                type="button"
                onClick={openNewCheckinModal}
                className="mt-4 min-h-[44px] px-5 rounded-2xl bg-[#FCE79C] text-[#4A2E1B] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Cargar peso y medidas
              </button>
            </div>
          ) : (
            <section className="space-y-1.5">
              <h2 className="px-2 text-xs font-display font-bold text-[#7A5B44]">
                Últimos controles
              </h2>
              <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden">
                {checkins.map((c) => {
                  const confirming = confirmDeleteCheckinId === c.id;
                  return (
                    <article key={c.id} className="p-4 flex flex-wrap items-start gap-2.5 sm:gap-3">
                      <button
                        type="button"
                        onClick={() => openEditCheckinModal(c)}
                        className="flex items-start gap-3 min-w-0 flex-1 basis-[180px] text-left cursor-pointer"
                      >
                        <StickerThumb src={STICKER_MEDIDAS} alt="Control" className="w-[72px] h-[72px] sm:w-20 sm:h-20" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-base font-bold text-[#4A2E1B] tabular-nums">
                              {formatKg(c.weightKg)}
                            </span>
                            <span className="text-xs text-[#7A5B44]">
                              {formatGroupDateLabel(c.date, todayYmd)}
                            </span>
                          </div>
                          <div className="mt-0.5 text-xs text-[#7A5B44] tabular-nums">
                            {c.waistCm > 0 ? `Cintura ${formatCm(c.waistCm)}` : 'Sin cintura'}
                            {c.abdomenCm > 0 ? ` · Abdomen ${formatCm(c.abdomenCm)}` : ''}
                            {c.hipCm > 0 ? ` · Cadera ${formatCm(c.hipCm)}` : ''}
                          </div>
                          <div className="mt-0.5 text-xs text-[#7A5B44]">
                            Energía {ENERGY_LABELS[c.energy].toLowerCase()} · {SLEEP_LABELS[c.sleepQuality]}
                            {c.waterLiters > 0 ? ` · ${c.waterLiters.toLocaleString('es-AR')} L` : ''}
                          </div>
                          {c.notes && <p className="mt-1 text-xs text-[#4A2E1B] italic">{c.notes}</p>}
                        </div>
                      </button>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openEditCheckinModal(c)}
                          aria-label="Editar control"
                          className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {confirming ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteCheckinSafe(c.id)}
                              className="min-h-[36px] px-2.5 rounded-xl bg-[#C5422D] text-white text-xs font-semibold cursor-pointer"
                            >
                              Borrar
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteCheckinId(null)}
                              className="min-h-[36px] px-2 rounded-xl bg-[#F6EDE0] text-[#4A2E1B] text-xs cursor-pointer"
                            >
                              No
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteCheckinId(c.id)}
                            aria-label="Eliminar control"
                            className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#FAD3CB] flex items-center justify-center text-[#7A5B44] hover:text-[#A23220] cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      )}

      {/* VIEW 4: MI PLAN (AJUSTES AGRUPADOS ESTILO APP NATIVA) */}
      {activeView === 'plan' && (
        <form onSubmit={handleSavePlan} className="space-y-4">
          <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-[#4A2E1B]">Tu cuerpo y metas</h2>
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Altura (cm)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planHeight}
                  onChange={(e) => setPlanHeight(e.target.value)}
                  placeholder="Ej. 165"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Peso inicial (kg)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planStartWeight}
                  onChange={(e) => setPlanStartWeight(e.target.value)}
                  placeholder="Ej. 72"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Peso meta (kg)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planGoalWeight}
                  onChange={(e) => setPlanGoalWeight(e.target.value)}
                  placeholder="Ej. 64"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Cintura inicial (cm)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planStartWaist}
                  onChange={(e) => setPlanStartWaist(e.target.value)}
                  placeholder="Ej. 88"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Cintura meta (cm)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planGoalWaist}
                  onChange={(e) => setPlanGoalWaist(e.target.value)}
                  placeholder="Ej. 78"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
            </div>
          </section>

          <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 px-4 sm:px-5 py-2 divide-y divide-[#4A2E1B]/8">
            <div className="py-3">
              <h2 className="text-sm font-display font-bold text-[#4A2E1B]">Ritmo semanal</h2>
              <p className="text-xs text-[#7A5B44]">
                Elegí metas realistas que te sumen energía sin estresarte.
              </p>
            </div>
            <StepperRow
              label="Gym / Fuerza"
              hint="Sesiones por semana"
              value={planGymGoal}
              max={14}
              onChange={setPlanGymGoal}
            />
            <StepperRow
              label="Correr"
              hint="Salidas por semana"
              value={planRunGoal}
              max={14}
              onChange={setPlanRunGoal}
            />
            <StepperRow
              label="Yoga"
              hint="Prácticas por semana"
              value={planYogaGoal}
              max={21}
              onChange={setPlanYogaGoal}
            />
            <StepperRow
              label="Meditación"
              hint="Pausas conscientes por semana"
              value={planMedGoal}
              max={21}
              onChange={setPlanMedGoal}
            />
          </section>

          <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4 sm:p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-[#4A2E1B]">
              Hábitos diarios y notas
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Agua diaria (L)
                <input
                  type="text"
                  inputMode="decimal"
                  value={planWaterGoal}
                  onChange={(e) => setPlanWaterGoal(e.target.value)}
                  placeholder="2"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
              <label className="block text-xs font-semibold text-[#7A5B44]">
                Pasos diarios
                <input
                  type="number"
                  min={0}
                  max={50000}
                  step={500}
                  value={planStepsGoal}
                  onChange={(e) => setPlanStepsGoal(e.target.value)}
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold text-[#7A5B44]">
              Preferencias, horarios o cuidados físicos
              <textarea
                rows={3}
                maxLength={300}
                value={planNotes}
                onChange={(e) => setPlanNotes(e.target.value)}
                placeholder="Ej: Gym a la mañana, cuidar rodilla derecha, medito antes de dormir..."
                className="mt-1 w-full rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 py-2.5 text-sm text-[#4A2E1B]"
              />
            </label>
          </section>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[50px] rounded-2xl bg-[#4A2E1B] hover:bg-[#5E3B23] disabled:opacity-60 text-[#FFFDF7] text-sm font-display font-bold active:scale-[0.99] transition-transform cursor-pointer"
          >
            Guardar mi plan
          </button>
        </form>
      )}

      {/* VIEW 5: CLARA · NUTRICIÓN, ENTRENO Y BIENESTAR */}
      {activeView === 'clara' && (
        <div className="space-y-4">
          <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-5 flex items-center gap-4">
            <StickerThumb
              src={ILLUSTRATIONS.contadoraAvatar}
              alt="Clara"
              className="w-16 h-16 rounded-full"
            />
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold text-[#4A2E1B]">
                Clara te acompaña con tus datos reales
              </h2>
              <p className="text-xs text-[#7A5B44] mt-0.5 leading-relaxed">
                Nutrición femenina a los 44 años, gym de fuerza + correr + yoga + meditación, estrés/cortisol y etapa hormonal.
              </p>
            </div>
          </div>

          <div className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden">
            {claraPrompts.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => onAskClara(item.prompt)}
                className="w-full p-4 flex items-center gap-3.5 hover:bg-[#FBF5E6] active:bg-[#F6EDE0] transition-colors cursor-pointer text-left"
              >
                <StickerThumb src={item.sticker} alt={item.label} className="w-12 h-12" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#4A2E1B]">{item.label}</div>
                  <div className="text-xs text-[#7A5B44] mt-0.5">{item.desc}</div>
                </div>
                <MessageCircle className="w-5 h-5 text-[#7A5B44] shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* VIEW 6: SINCRONIZAR CON APPS DE SALUD (iOS Y ANDROID) */}
      {activeView === 'sincronizar' && (
        <HealthSyncView
          workouts={workouts}
          checkins={checkins}
          profile={profile}
          busy={busy}
          onCreateWorkout={onCreateWorkout}
          onCreateCheckin={onCreateCheckin}
          onNotify={showToast}
        />
      )}
      </div>

      {/* BOTTOM SHEET: REGISTRAR / EDITAR SESIÓN */}
      {workoutModalOpen && (
        <div
          className="modal-overlay-vv fixed inset-0 z-50 bg-[#2C1A0E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWorkoutModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitWorkout}
            className="modal-card-vv w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-[#FFFDF7] border border-[#4A2E1B]/15 flex flex-col max-h-[90dvh] overflow-hidden"
          >
            <div className="pt-2.5 px-5 pb-3 border-b border-[#4A2E1B]/8 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/20 mx-auto mb-2 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#4A2E1B]">
                  {editingWorkout ? 'Editar sesión' : 'Registrar sesión'}
                </h2>
                <div className="flex items-center gap-1 shrink-0">
                  {editingWorkout && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerFileDownload(
                          buildHealthIcs([editingWorkout]),
                          `sesion-${editingWorkout.date}.ics`,
                          'text/calendar;charset=utf-8'
                        );
                        showToast('Archivo .ics listo para tu calendario.');
                      }}
                      aria-label="Agregar sesión al calendario"
                      title="Agregar al calendario (.ics)"
                      className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                    >
                      <CalendarPlus className="w-4 h-4" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setWorkoutModalOpen(false)}
                    aria-label="Cerrar"
                    className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>
            </div>

            <div className="overflow-y-auto overscroll-contain p-5 space-y-4">
              {!editingWorkout && (
                <div>
                  <div className="text-xs font-semibold text-[#7A5B44] mb-1.5">Atajos rápidos</div>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {WORKOUT_STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyStarterTemplate(tpl.id)}
                        className="min-h-[40px] pl-1.5 pr-3 rounded-xl bg-[#F6EDE0] hover:bg-[#FCE79C] text-xs font-semibold text-[#4A2E1B] whitespace-nowrap shrink-0 transition-colors cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <StickerThumb
                          src={getStickerForActivity(tpl.activity)}
                          alt=""
                          className="w-7 h-7 rounded-lg"
                        />
                        <span>{tpl.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <div className="text-xs font-semibold text-[#4A2E1B] mb-1.5">Actividad</div>
                <div className="grid grid-cols-2 min-[355px]:grid-cols-4 gap-1.5 sm:gap-2">
                  {ACTIVITY_ORDER.map((act) => {
                    const meta = FITNESS_ACTIVITY_META[act];
                    const active = wkActivity === act;
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => {
                          setWkActivity(act);
                          if (!editingWorkout) {
                            setWkTitle(meta.defaultTitle);
                            setWkDuration(String(meta.defaultDuration));
                            if (act === 'correr' && !wkDistance) setWkDistance('4');
                            if (act === 'yoga' || act === 'meditacion') {
                              setWkDistance('');
                              setWkIntensity('suave');
                            }
                          }
                        }}
                        className={`min-h-[82px] px-1.5 py-2 rounded-2xl text-[11px] sm:text-xs font-semibold border transition-colors cursor-pointer flex flex-col items-center justify-center gap-1.5 ${
                          active
                            ? `${meta.bg} ${meta.text} border-[#4A2E1B]/40 ring-1 ring-[#4A2E1B]/20`
                            : 'bg-[#FBF5E6] text-[#7A5B44] border-[#4A2E1B]/10 hover:border-[#4A2E1B]/25'
                        }`}
                      >
                        <StickerThumb
                          src={getStickerForActivity(act)}
                          alt=""
                          className="w-12 h-12 sm:w-14 sm:h-14"
                        />
                        <span className="leading-tight truncate max-w-full">{meta.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-[#4A2E1B] min-[360px]:col-span-2">
                  Título
                  <input
                    type="text"
                    maxLength={100}
                    value={wkTitle}
                    onChange={(e) => setWkTitle(e.target.value)}
                    placeholder="Ej. Gym piernas / Corrí / Yoga suave"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 text-sm text-[#4A2E1B]"
                  />
                </label>

                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Fecha
                  <input
                    type="date"
                    value={wkDate}
                    onChange={(e) => setWkDate(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>

                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Duración (min)
                  <input
                    type="number"
                    min={1}
                    max={600}
                    value={wkDuration}
                    onChange={(e) => setWkDuration(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>

                {(wkActivity === 'correr' || wkActivity === 'caminata' || wkActivity === 'otro') && (
                  <label className="block text-xs font-semibold text-[#4A2E1B] col-span-2">
                    Distancia (km, opcional)
                    <input
                      type="text"
                      inputMode="decimal"
                      value={wkDistance}
                      onChange={(e) => setWkDistance(e.target.value)}
                      placeholder="Ej. 5"
                      className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 text-sm text-[#4A2E1B]"
                    />
                    {Number(wkDistance.replace(',', '.')) > 0 && Number(wkDuration) > 0 && (
                      <span className="mt-1 block text-[11px] text-[#7A5B44] tabular-nums">
                        Ritmo estimado:{' '}
                        {formatPaceMinPerKm(Number(wkDuration), Number(wkDistance.replace(',', '.')))}{' '}
                        min/km
                      </span>
                    )}
                  </label>
                )}

                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Intensidad
                  <select
                    value={wkIntensity}
                    onChange={(e) => setWkIntensity(e.target.value as FitnessIntensity)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  >
                    <option value="suave">Suave</option>
                    <option value="moderada">Moderada</option>
                    <option value="alta">Alta</option>
                  </select>
                </label>

                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  ¿Cómo te sentiste?
                  <select
                    value={wkMood}
                    onChange={(e) => setWkMood(e.target.value as FitnessMood)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  >
                    <option value="genial">Con mucha energía</option>
                    <option value="bien">Bien</option>
                    <option value="baja">Energía baja</option>
                    <option value="cansada">Cansada</option>
                  </select>
                </label>
              </div>

              <label className="block text-xs font-semibold text-[#4A2E1B]">
                {wkActivity === 'meditacion'
                  ? 'Tipo de meditación / respiración (opcional)'
                  : wkActivity === 'yoga'
                  ? 'Posturas / enfoque (opcional)'
                  : 'Qué hiciste / ejercicios y pesos (opcional)'}
                <textarea
                  rows={2}
                  maxLength={500}
                  value={wkExercises}
                  onChange={(e) => setWkExercises(e.target.value)}
                  placeholder={
                    wkActivity === 'meditacion'
                      ? 'Ej. Respiración 4-6 y escaneo corporal'
                      : wkActivity === 'yoga'
                      ? 'Ej. Vinyasa suave, cadera y savasana'
                      : 'Ej. Sentadilla 3x10 30kg, prensa 3x12 60kg'
                  }
                  className="mt-1 w-full rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 py-2.5 text-sm text-[#4A2E1B]"
                />
              </label>

              <label className="block text-xs font-semibold text-[#4A2E1B]">
                Notas (opcional)
                <input
                  type="text"
                  maxLength={300}
                  value={wkNotes}
                  onChange={(e) => setWkNotes(e.target.value)}
                  placeholder="Ej. Dormí poco pero igual sumé movimiento"
                  className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 text-sm text-[#4A2E1B]"
                />
              </label>

              {errorMsg && (
                <div className="rounded-xl bg-[#FAD3CB] px-3 py-2 text-xs font-medium text-[#7A2F22]">
                  {errorMsg}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#4A2E1B]/8 bg-[#FFFDF7] space-y-2 shrink-0 pb-safe">
              {editingWorkout && confirmModalDelete && (
                <div className="rounded-2xl bg-[#FAD3CB]/75 border border-[#C5422D]/25 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#7A2F22]">
                    ¿Borrar esta sesión?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmModalDelete(false)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#FFFDF7] text-[#4A2E1B] text-xs font-semibold cursor-pointer"
                    >
                      No
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteWorkoutSafe(editingWorkout.id, true)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#C5422D] text-white text-xs font-semibold cursor-pointer"
                    >
                      Sí, borrar
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2">
                {editingWorkout && !confirmModalDelete && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmModalDelete(true)}
                    aria-label="Borrar sesión"
                    className="min-h-[46px] min-w-[46px] px-3 rounded-2xl bg-[#FAD3CB]/70 hover:bg-[#FAD3CB] text-[#A23220] flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span className="hidden min-[390px]:inline">Borrar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModalDelete(false);
                    setWorkoutModalOpen(false);
                  }}
                  className="flex-1 min-h-[46px] rounded-2xl bg-[#F6EDE0] text-[#4A2E1B] text-sm font-semibold cursor-pointer"
                >
                  {editingWorkout ? 'Cancelar' : 'No guardar'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-[1.5] min-h-[46px] rounded-2xl bg-[#4A2E1B] hover:bg-[#5E3B23] disabled:opacity-60 text-[#FFFDF7] text-sm font-display font-bold cursor-pointer"
                >
                  {editingWorkout ? 'Guardar cambios' : 'Guardar sesión'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* BOTTOM SHEET: REGISTRAR / EDITAR PESO Y MEDIDAS */}
      {checkinModalOpen && (
        <div
          className="modal-overlay-vv fixed inset-0 z-50 bg-[#2C1A0E]/45 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setCheckinModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSubmitCheckin}
            className="modal-card-vv w-full sm:max-w-lg rounded-t-[28px] sm:rounded-[28px] bg-[#FFFDF7] border border-[#4A2E1B]/15 flex flex-col max-h-[90dvh] overflow-hidden"
          >
            <div className="pt-2.5 px-5 pb-3 border-b border-[#4A2E1B]/8 shrink-0">
              <div className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/20 mx-auto mb-2 sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold text-[#4A2E1B]">
                  {editingCheckin ? 'Editar peso y medidas' : 'Registrar peso y medidas'}
                </h2>
                <button
                  type="button"
                  onClick={() => setCheckinModalOpen(false)}
                  aria-label="Cerrar"
                  className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F6EDE0] flex items-center justify-center text-[#7A5B44] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="overflow-y-auto overscroll-contain p-5 space-y-4">
              <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Fecha
                  <input
                    type="date"
                    value={ckDate}
                    onChange={(e) => setCkDate(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Peso (kg) *
                  <input
                    type="text"
                    inputMode="decimal"
                    required
                    value={ckWeight}
                    onChange={(e) => setCkWeight(e.target.value)}
                    placeholder="Ej. 69,5"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm font-semibold text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Cintura (cm)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={ckWaist}
                    onChange={(e) => setCkWaist(e.target.value)}
                    placeholder="Parte angosta"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Abdomen (cm)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={ckAbdomen}
                    onChange={(e) => setCkAbdomen(e.target.value)}
                    placeholder="Ombligo"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Cadera (cm)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={ckHip}
                    onChange={(e) => setCkHip(e.target.value)}
                    placeholder="Opcional"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Agua (L)
                  <input
                    type="text"
                    inputMode="decimal"
                    value={ckWater}
                    onChange={(e) => setCkWater(e.target.value)}
                    placeholder="Ej. 2"
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  />
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Energía hoy
                  <select
                    value={ckEnergy}
                    onChange={(e) => setCkEnergy(e.target.value as FitnessEnergyLevel)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  >
                    <option value="alta">Alta</option>
                    <option value="media">Media</option>
                    <option value="baja">Baja</option>
                  </select>
                </label>
                <label className="block text-xs font-semibold text-[#4A2E1B]">
                  Sueño
                  <select
                    value={ckSleep}
                    onChange={(e) => setCkSleep(e.target.value as FitnessSleepQuality)}
                    className="mt-1 w-full min-h-[44px] rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3 text-sm text-[#4A2E1B]"
                  >
                    <option value="bien">Dormí bien</option>
                    <option value="regular">Regular</option>
                    <option value="mal">Dormí mal</option>
                  </select>
                </label>
              </div>

              <label className="block text-xs font-semibold text-[#4A2E1B]">
                Notas (retención, ciclo, descanso, sensaciones)
                <textarea
                  rows={2}
                  maxLength={300}
                  value={ckNotes}
                  onChange={(e) => setCkNotes(e.target.value)}
                  placeholder="Ej. Antes del ciclo, dormí 7 hs, me siento más desinflamada"
                  className="mt-1 w-full rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 py-2.5 text-sm text-[#4A2E1B]"
                />
              </label>

              {errorMsg && (
                <div className="rounded-xl bg-[#FAD3CB] px-3 py-2 text-xs font-medium text-[#7A2F22]">
                  {errorMsg}
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-[#4A2E1B]/8 bg-[#FFFDF7] space-y-2 shrink-0 pb-safe">
              {editingCheckin && confirmModalDelete && (
                <div className="rounded-2xl bg-[#FAD3CB]/75 border border-[#C5422D]/25 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#7A2F22]">
                    ¿Borrar este control?
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setConfirmModalDelete(false)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#FFFDF7] text-[#4A2E1B] text-xs font-semibold cursor-pointer"
                    >
                      No
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleDeleteCheckinSafe(editingCheckin.id, true)}
                      className="min-h-[36px] px-3 rounded-xl bg-[#C5422D] text-white text-xs font-semibold cursor-pointer"
                    >
                      Sí, borrar
                    </button>
                  </div>
                </div>
              )}
              <div className="flex items-center gap-2">
                {editingCheckin && !confirmModalDelete && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmModalDelete(true)}
                    aria-label="Borrar control"
                    className="min-h-[46px] min-w-[46px] px-3 rounded-2xl bg-[#FAD3CB]/70 hover:bg-[#FAD3CB] text-[#A23220] flex items-center justify-center gap-1.5 text-sm font-semibold cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4 shrink-0" />
                    <span className="hidden min-[390px]:inline">Borrar</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setConfirmModalDelete(false);
                    setCheckinModalOpen(false);
                  }}
                  className="flex-1 min-h-[46px] rounded-2xl bg-[#F6EDE0] text-[#4A2E1B] text-sm font-semibold cursor-pointer"
                >
                  {editingCheckin ? 'Cancelar' : 'No guardar'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="flex-[1.5] min-h-[46px] rounded-2xl bg-[#4A2E1B] hover:bg-[#5E3B23] disabled:opacity-60 text-[#FFFDF7] text-sm font-display font-bold cursor-pointer"
                >
                  {editingCheckin ? 'Guardar cambios' : 'Guardar control'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
