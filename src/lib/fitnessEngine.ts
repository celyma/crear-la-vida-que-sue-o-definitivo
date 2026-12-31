import type {
  FitnessActivityType,
  FitnessCheckin,
  FitnessIntensity,
  FitnessProfile,
  FitnessWorkout,
} from '../types.ts';
import { getTodayDateStr } from './currency.ts';

export function formatKg(val: number): string {
  if (!Number.isFinite(val)) return '—';
  return `${val.toLocaleString('es-AR', { minimumFractionDigits: val % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 })} kg`;
}

export function formatCm(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '—';
  return `${val.toLocaleString('es-AR', { minimumFractionDigits: val % 1 === 0 ? 0 : 1, maximumFractionDigits: 1 })} cm`;
}

export function formatKm(val: number): string {
  if (!Number.isFinite(val) || val <= 0) return '0 km';
  return `${val.toLocaleString('es-AR', { minimumFractionDigits: val % 1 === 0 ? 0 : 1, maximumFractionDigits: 2 })} km`;
}

export function formatSignedDelta(val: number, unit: string): string {
  if (!Number.isFinite(val)) return '—';
  const rounded = Math.round(val * 10) / 10;
  if (rounded === 0) return `0 ${unit}`;
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded).toLocaleString('es-AR', {
    minimumFractionDigits: Math.abs(rounded) % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })} ${unit}`;
}

export function formatPaceMinPerKm(durationMin: number, distanceKm: number): string {
  if (!Number.isFinite(durationMin) || !Number.isFinite(distanceKm) || durationMin <= 0 || distanceKm <= 0) {
    return '';
  }
  const secPerKm = Math.round((durationMin * 60) / distanceKm);
  if (!Number.isFinite(secPerKm) || secPerKm <= 0 || secPerKm > 3600) return '';
  const mins = Math.floor(secPerKm / 60);
  const secs = secPerKm % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function estimateWorkoutCalories(
  activity: FitnessActivityType,
  durationMin: number,
  intensity: FitnessIntensity,
  weightKg = 68
): number {
  const safeDur = Math.max(0, Math.min(600, Number(durationMin) || 0));
  const safeWeight = weightKg >= 30 && weightKg <= 200 ? weightKg : 68;
  const baseMetByActivity: Record<FitnessActivityType, number> = {
    gym: 5.0,
    correr: 8.5,
    yoga: 3.0,
    meditacion: 1.3,
    caminata: 3.8,
    pilates: 3.4,
    movilidad: 2.3,
    otro: 4.5,
  };
  const intensityMul: Record<FitnessIntensity, number> = {
    suave: 0.85,
    moderada: 1.0,
    alta: 1.22,
  };
  const met = baseMetByActivity[activity] * intensityMul[intensity];
  return Math.round(((met * 3.5 * safeWeight) / 200) * safeDur);
}

export interface WorkoutStarterTemplate {
  id: string;
  activity: FitnessActivityType;
  label: string;
  title: string;
  durationMin: number;
  distanceKm: number;
  intensity: FitnessIntensity;
  exercisesText: string;
}

export const WORKOUT_STARTER_TEMPLATES: WorkoutStarterTemplate[] = [
  {
    id: 'gym_lower',
    activity: 'gym',
    label: 'Tren inferior',
    title: 'Gym tren inferior + glúteos',
    durationMin: 55,
    distanceKm: 0,
    intensity: 'moderada',
    exercisesText: 'Sentadilla 3x10 · Prensa 3x12 · Peso muerto rumano 3x10 · Hip thrust 3x12 · Plancha 3x40s',
  },
  {
    id: 'gym_upper',
    activity: 'gym',
    label: 'Tren superior',
    title: 'Gym tren superior + core',
    durationMin: 50,
    distanceKm: 0,
    intensity: 'moderada',
    exercisesText: 'Remo en polea 3x12 · Press mancuernas 3x10 · Jalón al pecho 3x12 · Vuelos laterales 3x12 · Dead bug 3x10',
  },
  {
    id: 'run_easy',
    activity: 'correr',
    label: 'Trote suave',
    title: 'Trote suave zona 2',
    durationMin: 35,
    distanceKm: 4,
    intensity: 'suave',
    exercisesText: 'Entrada en calor caminando 5 min · Trote continuo conversacional · Estiramiento pantorrillas y caderas',
  },
  {
    id: 'run_intervals',
    activity: 'correr',
    label: 'Intervalos',
    title: 'Correr intervalos',
    durationMin: 30,
    distanceKm: 3.5,
    intensity: 'alta',
    exercisesText: '5 min caminata · 6 bloques de 2 min trote firme / 2 min caminata rápida · 5 min vuelta a la calma',
  },
  {
    id: 'yoga_flow',
    activity: 'yoga',
    label: 'Yoga flow',
    title: 'Yoga suave y movilidad',
    durationMin: 40,
    distanceKm: 0,
    intensity: 'suave',
    exercisesText: 'Respiración inicial · Saludos al sol suaves · Caderas, espalda baja y torsiones · Savasana 5 min',
  },
  {
    id: 'meditation_calm',
    activity: 'meditacion',
    label: 'Meditación 15 min',
    title: 'Meditación y respiración calmante',
    durationMin: 15,
    distanceKm: 0,
    intensity: 'suave',
    exercisesText: 'Respiración 4-6 para bajar cortisol · Escaneo corporal · Atención plena en la respiración',
  },
];

function getWeekStartYmd(todayYmd: string): string {
  const [y, m, d] = todayYmd.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  const day = dt.getDay(); // 0 = Sun, 1 = Mon
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
    dt.getDate()
  ).padStart(2, '0')}`;
}

export interface FitnessDashboardSummary {
  weekStartYmd: string;
  weekWorkouts: FitnessWorkout[];
  weekGymCount: number;
  weekRunCount: number;
  weekYogaCount: number;
  weekMeditationCount: number;
  weekWalkPilatesOtherCount: number;
  weekRunKm: number;
  weekTotalMin: number;
  monthWorkoutsCount: number;
  monthRunKm: number;
  monthTotalMin: number;
  monthMeditationMin: number;
  totalWorkouts: number;
  latestCheckin: FitnessCheckin | null;
  previousCheckin: FitnessCheckin | null;
  firstCheckin: FitnessCheckin | null;
  weightDeltaFromPrev: number | null;
  weightDeltaFromStart: number | null;
  waistDeltaFromPrev: number | null;
  waistDeltaFromStart: number | null;
  abdomenDeltaFromStart: number | null;
  weightProgressPct: number | null;
  waistProgressPct: number | null;
  waistToHeightRatio: number | null;
  latestWaterL: number;
  last7DaysActiveDates: Set<string>;
}

export function buildFitnessSummary(
  workouts: FitnessWorkout[],
  checkins: FitnessCheckin[],
  profile: FitnessProfile | null,
  todayYmd = getTodayDateStr()
): FitnessDashboardSummary {
  const weekStartYmd = getWeekStartYmd(todayYmd);
  const monthPrefix = todayYmd.slice(0, 7);

  const weekWorkouts = workouts.filter((w) => w.date >= weekStartYmd && w.date <= todayYmd);
  const monthWorkouts = workouts.filter((w) => w.date.startsWith(monthPrefix));

  const weekGymCount = weekWorkouts.filter((w) => w.activity === 'gym').length;
  const weekRunCount = weekWorkouts.filter((w) => w.activity === 'correr').length;
  const weekYogaCount = weekWorkouts.filter((w) => w.activity === 'yoga').length;
  const weekMeditationCount = weekWorkouts.filter((w) => w.activity === 'meditacion').length;
  const weekWalkPilatesOtherCount = weekWorkouts.filter(
    (w) => !['gym', 'correr', 'yoga', 'meditacion'].includes(w.activity)
  ).length;
  const weekRunKm = Math.round(
    weekWorkouts
      .filter((w) => w.activity === 'correr')
      .reduce((acc, w) => acc + (Number(w.distanceKm) || 0), 0) * 10
  ) / 10;
  const weekTotalMin = weekWorkouts.reduce((acc, w) => acc + (Number(w.durationMin) || 0), 0);

  const monthRunKm = Math.round(
    monthWorkouts
      .filter((w) => w.activity === 'correr')
      .reduce((acc, w) => acc + (Number(w.distanceKm) || 0), 0) * 10
  ) / 10;
  const monthTotalMin = monthWorkouts.reduce((acc, w) => acc + (Number(w.durationMin) || 0), 0);
  const monthMeditationMin = monthWorkouts
    .filter((w) => w.activity === 'meditacion')
    .reduce((acc, w) => acc + (Number(w.durationMin) || 0), 0);

  const sortedCheckinsDesc = [...checkins].sort((a, b) => b.date.localeCompare(a.date));
  const latestCheckin = sortedCheckinsDesc[0] || null;
  const previousCheckin = sortedCheckinsDesc[1] || null;
  const firstCheckin =
    sortedCheckinsDesc.length > 0 ? sortedCheckinsDesc[sortedCheckinsDesc.length - 1] : null;

  const refStartWeight =
    profile && profile.startWeightKg > 0 ? profile.startWeightKg : firstCheckin?.weightKg ?? 0;
  const refStartWaist =
    profile && profile.startWaistCm > 0
      ? profile.startWaistCm
      : [...sortedCheckinsDesc].reverse().find((c) => c.waistCm > 0)?.waistCm ?? 0;

  const latestWaistCheckin = sortedCheckinsDesc.find((c) => c.waistCm > 0) || null;
  const prevWaistCheckin =
    latestWaistCheckin
      ? sortedCheckinsDesc.find((c) => c.id !== latestWaistCheckin.id && c.waistCm > 0) || null
      : null;

  const latestAbdCheckin = sortedCheckinsDesc.find((c) => c.abdomenCm > 0) || null;
  const firstAbdCheckin =
    [...sortedCheckinsDesc].reverse().find((c) => c.abdomenCm > 0) || null;

  const weightDeltaFromPrev =
    latestCheckin && previousCheckin
      ? Math.round((latestCheckin.weightKg - previousCheckin.weightKg) * 10) / 10
      : null;
  const weightDeltaFromStart =
    latestCheckin && refStartWeight > 0 && sortedCheckinsDesc.length >= (profile?.startWeightKg ? 1 : 2)
      ? Math.round((latestCheckin.weightKg - refStartWeight) * 10) / 10
      : null;

  const waistDeltaFromPrev =
    latestWaistCheckin && prevWaistCheckin
      ? Math.round((latestWaistCheckin.waistCm - prevWaistCheckin.waistCm) * 10) / 10
      : null;
  const waistDeltaFromStart =
    latestWaistCheckin && refStartWaist > 0 && (profile?.startWaistCm || prevWaistCheckin)
      ? Math.round((latestWaistCheckin.waistCm - refStartWaist) * 10) / 10
      : null;

  const abdomenDeltaFromStart =
    latestAbdCheckin && firstAbdCheckin && latestAbdCheckin.id !== firstAbdCheckin.id
      ? Math.round((latestAbdCheckin.abdomenCm - firstAbdCheckin.abdomenCm) * 10) / 10
      : null;

  let weightProgressPct: number | null = null;
  if (
    profile &&
    profile.goalWeightKg > 0 &&
    refStartWeight > 0 &&
    latestCheckin &&
    refStartWeight !== profile.goalWeightKg
  ) {
    const totalToLose = refStartWeight - profile.goalWeightKg;
    const lost = refStartWeight - latestCheckin.weightKg;
    weightProgressPct = Math.max(0, Math.min(100, Math.round((lost / totalToLose) * 100)));
  }

  let waistProgressPct: number | null = null;
  if (
    profile &&
    profile.goalWaistCm > 0 &&
    refStartWaist > 0 &&
    latestWaistCheckin &&
    refStartWaist !== profile.goalWaistCm
  ) {
    const totalToLose = refStartWaist - profile.goalWaistCm;
    const lost = refStartWaist - latestWaistCheckin.waistCm;
    waistProgressPct = Math.max(0, Math.min(100, Math.round((lost / totalToLose) * 100)));
  }

  const waistToHeightRatio =
    profile && profile.heightCm > 0 && latestWaistCheckin
      ? Math.round((latestWaistCheckin.waistCm / profile.heightCm) * 100) / 100
      : null;

  const last7DaysActiveDates = new Set<string>(weekWorkouts.map((w) => w.date));

  return {
    weekStartYmd,
    weekWorkouts,
    weekGymCount,
    weekRunCount,
    weekYogaCount,
    weekMeditationCount,
    weekWalkPilatesOtherCount,
    weekRunKm,
    weekTotalMin,
    monthWorkoutsCount: monthWorkouts.length,
    monthRunKm,
    monthTotalMin,
    monthMeditationMin,
    totalWorkouts: workouts.length,
    latestCheckin,
    previousCheckin,
    firstCheckin,
    weightDeltaFromPrev,
    weightDeltaFromStart,
    waistDeltaFromPrev,
    waistDeltaFromStart,
    abdomenDeltaFromStart,
    weightProgressPct,
    waistProgressPct,
    waistToHeightRatio,
    latestWaterL: latestCheckin?.waterLiters || 0,
    last7DaysActiveDates,
  };
}

export function buildShortDateEs(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [, m, d] = ymd.split('-');
  const months = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
  return `${Number(d)} ${months[Math.max(0, Math.min(11, Number(m) - 1))]}`;
}

export function buildTrendLinePoints(
  items: { date: string; value: number }[],
  width = 320,
  height = 112,
  padX = 16,
  padY = 16
): {
  points: { x: number; y: number; date: string; value: number }[];
  pathD: string;
  areaD: string;
  minVal: number;
  maxVal: number;
} {
  const valid = items.filter((i) => Number.isFinite(i.value) && i.value > 0);
  if (valid.length === 0) {
    return { points: [], pathD: '', areaD: '', minVal: 0, maxVal: 0 };
  }
  const sorted = [...valid].sort((a, b) => a.date.localeCompare(b.date));
  const vals = sorted.map((i) => i.value);
  const rawMin = Math.min(...vals);
  const rawMax = Math.max(...vals);
  const range = rawMax - rawMin || 1;
  const minVal = rawMin - range * 0.15;
  const maxVal = rawMax + range * 0.15;
  const span = maxVal - minVal || 1;

  const usableW = Math.max(10, width - padX * 2);
  const usableH = Math.max(10, height - padY * 2);

  const points = sorted.map((item, idx) => {
    const x = sorted.length === 1 ? width / 2 : padX + (idx / (sorted.length - 1)) * usableW;
    const y = padY + (1 - (item.value - minVal) / span) * usableH;
    return { x, y, date: item.date, value: item.value };
  });

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaD =
    points.length >= 2
      ? `${pathD} L ${points[points.length - 1].x.toFixed(1)} ${(height - padY).toFixed(1)} L ${points[0].x.toFixed(1)} ${(height - padY).toFixed(1)} Z`
      : '';

  return {
    points,
    pathD,
    areaD,
    minVal: Math.round(rawMin * 10) / 10,
    maxVal: Math.round(rawMax * 10) / 10,
  };
}
