import {
  FITNESS_ACTIVITY_META,
  type FitnessActivityType,
  type FitnessCheckin,
  type FitnessEnergyLevel,
  type FitnessIntensity,
  type FitnessMood,
  type FitnessProfile,
  type FitnessSleepQuality,
  type FitnessWorkout,
} from '../types.ts';
import type { FitnessCheckinInput, FitnessWorkoutInput } from './firestoreService.ts';
import { estimateWorkoutCalories, formatPaceMinPerKm } from './fitnessEngine.ts';
import { getTodayDateStr } from './currency.ts';

export type HealthSourceKind =
  | 'apple_health_xml'
  | 'gpx'
  | 'tcx'
  | 'json'
  | 'csv'
  | 'texto'
  | 'unknown';

export interface HealthImportWorkoutCandidate {
  tempId: string;
  input: FitnessWorkoutInput;
  sourceLabel: string;
  isDuplicate: boolean;
}

export interface HealthImportCheckinCandidate {
  tempId: string;
  input: FitnessCheckinInput;
  sourceLabel: string;
  isDuplicate: boolean;
}

export interface HealthDailyStepsEntry {
  date: string;
  steps: number;
}

export interface HealthImportPreview {
  source: HealthSourceKind;
  sourceName: string;
  workouts: HealthImportWorkoutCandidate[];
  checkins: HealthImportCheckinCandidate[];
  dailySteps: HealthDailyStepsEntry[];
  warnings: string[];
}

export interface HealthShortcutDraft {
  kind: 'workout' | 'checkin';
  workout?: Partial<FitnessWorkoutInput>;
  checkin?: Partial<FitnessCheckinInput>;
  steps?: number;
}

const VALID_YMD = /^\d{4}-\d{2}-\d{2}$/;

function normalizeText(raw: string): string {
  return String(raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function parseLocaleNumber(raw: string | number | undefined | null): number {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : 0;
  if (!raw) return 0;
  const cleaned = String(raw).trim().replace(/\s+/g, '');
  if (!cleaned) return 0;
  // Handle both "1.234,5" and "68,5" and "68.5"
  let norm = cleaned;
  if (norm.includes(',') && norm.includes('.')) {
    if (norm.lastIndexOf(',') > norm.lastIndexOf('.')) {
      norm = norm.replace(/\./g, '').replace(',', '.');
    } else {
      norm = norm.replace(/,/g, '');
    }
  } else if (norm.includes(',')) {
    norm = norm.replace(',', '.');
  }
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
}

function parseAnyDateToYmd(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;
  // Already YYYY-MM-DD or starts with YYYY-MM-DD
  const isoMatch = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }
  // Apple Health / ISO timestamp
  const parsed = Date.parse(s.replace(' ', 'T').replace(/\s+([+-]\d{4})$/, '$1'));
  if (!Number.isNaN(parsed)) {
    const dt = new Date(parsed);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
      dt.getDate()
    ).padStart(2, '0')}`;
  }
  return null;
}

export function mapRawActivityToFitness(raw: string): FitnessActivityType {
  const n = normalizeText(raw);
  if (!n) return 'otro';
  if (
    n.includes('running') ||
    n.includes('correr') ||
    n.includes('trote') ||
    n.includes('run') ||
    n.includes('jog') ||
    n.includes('trail')
  ) {
    return 'correr';
  }
  if (
    n.includes('strength') ||
    n.includes('fuerza') ||
    n.includes('gym') ||
    n.includes('pesas') ||
    n.includes('weight') ||
    n.includes('cross') ||
    n.includes('hiit') ||
    n.includes('musculacion') ||
    n.includes('functional')
  ) {
    return 'gym';
  }
  if (n.includes('yoga')) return 'yoga';
  if (
    n.includes('mindful') ||
    n.includes('mindandbody') ||
    n.includes('medit') ||
    n.includes('respir') ||
    n.includes('breath') ||
    n.includes('calm') ||
    n.includes('recovery')
  ) {
    return 'meditacion';
  }
  if (n.includes('pilates')) return 'pilates';
  if (n.includes('mobil') || n.includes('stretch') || n.includes('flex') || n.includes('elong')) {
    return 'movilidad';
  }
  if (n.includes('walk') || n.includes('camin') || n.includes('hike') || n.includes('sender')) {
    return 'caminata';
  }
  return 'otro';
}

function getAttr(tag: string, name: string): string {
  const re = new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'i');
  const m = tag.match(re);
  return m ? m[1] : '';
}

function isDuplicateWorkout(
  candidate: FitnessWorkoutInput,
  existing: FitnessWorkout[]
): boolean {
  return existing.some(
    (w) =>
      w.date === candidate.date &&
      w.activity === candidate.activity &&
      Math.abs(w.durationMin - candidate.durationMin) <= 3
  );
}

function isDuplicateCheckin(
  candidate: FitnessCheckinInput,
  existing: FitnessCheckin[]
): boolean {
  return existing.some(
    (c) => c.date === candidate.date && Math.abs(c.weightKg - candidate.weightKg) <= 0.1
  );
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function parseAppleHealthXml(
  text: string,
  existingWorkouts: FitnessWorkout[],
  existingCheckins: FitnessCheckin[]
): HealthImportPreview {
  const workouts: HealthImportWorkoutCandidate[] = [];
  const checkinsMap = new Map<
    string,
    { weightKg: number; waistCm: number; countWeight: number; countWaist: number }
  >();
  const stepsByDate = new Map<string, number>();
  const warnings: string[] = [];

  // Scan <Workout ...> tags without heavy DOM allocation
  const workoutTagRe = /<Workout\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;
  while ((match = workoutTagRe.exec(text)) !== null) {
    const tag = match[0];
    const typeRaw = getAttr(tag, 'workoutActivityType').replace(/^HKWorkoutActivityType/, '');
    const startRaw = getAttr(tag, 'startDate');
    const date = parseAnyDateToYmd(startRaw);
    if (!date) continue;

    const durRaw = parseLocaleNumber(getAttr(tag, 'duration'));
    const durUnit = normalizeText(getAttr(tag, 'durationUnit'));
    let durationMin = durRaw;
    if (durUnit === 's' || durUnit === 'sec') durationMin = durRaw / 60;
    else if (durUnit === 'hr' || durUnit === 'h') durationMin = durRaw * 60;
    durationMin = Math.max(1, Math.min(600, Math.round(durationMin || 0)));

    const distRaw = parseLocaleNumber(getAttr(tag, 'totalDistance'));
    const distUnit = normalizeText(getAttr(tag, 'totalDistanceUnit'));
    let distanceKm = distRaw;
    if (distUnit === 'mi') distanceKm = distRaw * 1.60934;
    else if (distUnit === 'm') distanceKm = distRaw / 1000;
    distanceKm = Math.max(0, Math.min(200, Math.round(distanceKm * 100) / 100));

    const energyRaw = parseLocaleNumber(getAttr(tag, 'totalEnergyBurned'));
    const energyUnit = normalizeText(getAttr(tag, 'totalEnergyBurnedUnit'));
    let caloriesEst = energyRaw;
    if (energyUnit === 'kj') caloriesEst = energyRaw / 4.184;
    caloriesEst = Math.max(0, Math.min(5000, Math.round(caloriesEst)));

    const activity = mapRawActivityToFitness(typeRaw);
    const meta = FITNESS_ACTIVITY_META[activity];
    const intensity: FitnessIntensity =
      activity === 'yoga' || activity === 'meditacion' || activity === 'movilidad'
        ? 'suave'
        : activity === 'correr' && distanceKm > 0 && durationMin / distanceKm < 6.0
        ? 'alta'
        : 'moderada';

    const input: FitnessWorkoutInput = {
      activity,
      title: meta.defaultTitle,
      date,
      durationMin,
      distanceKm,
      paceMinPerKm: distanceKm > 0 ? formatPaceMinPerKm(durationMin, distanceKm) : '',
      caloriesEst:
        caloriesEst > 0 ? caloriesEst : estimateWorkoutCalories(activity, durationMin, intensity),
      intensity,
      energyMood: 'bien',
      exercisesText: '',
      notes: 'Importado de Apple Salud',
    };
    workouts.push({
      tempId: `ah_wk_${idx++}`,
      input,
      sourceLabel: `Apple Salud · ${typeRaw || meta.shortLabel}`,
      isDuplicate: isDuplicateWorkout(input, existingWorkouts),
    });
  }

  // Scan BodyMass, WaistCircumference, StepCount
  const recordRe = /<Record\b[^>]*>/gi;
  while ((match = recordRe.exec(text)) !== null) {
    const tag = match[0];
    const recType = getAttr(tag, 'type');
    if (
      recType !== 'HKQuantityTypeIdentifierBodyMass' &&
      recType !== 'HKQuantityTypeIdentifierWaistCircumference' &&
      recType !== 'HKQuantityTypeIdentifierStepCount'
    ) {
      continue;
    }
    const date = parseAnyDateToYmd(getAttr(tag, 'startDate'));
    if (!date) continue;
    const val = parseLocaleNumber(getAttr(tag, 'value'));
    const unit = normalizeText(getAttr(tag, 'unit'));
    if (val <= 0) continue;

    if (recType === 'HKQuantityTypeIdentifierStepCount') {
      stepsByDate.set(date, Math.round((stepsByDate.get(date) || 0) + val));
    } else if (recType === 'HKQuantityTypeIdentifierBodyMass') {
      const kg = unit.includes('lb') ? val * 0.453592 : val;
      if (kg < 25 || kg > 300) continue;
      const cur = checkinsMap.get(date) || { weightKg: 0, waistCm: 0, countWeight: 0, countWaist: 0 };
      cur.weightKg += kg;
      cur.countWeight += 1;
      checkinsMap.set(date, cur);
    } else if (recType === 'HKQuantityTypeIdentifierWaistCircumference') {
      const cm = unit.includes('in') ? val * 2.54 : unit === 'm' ? val * 100 : val;
      if (cm < 30 || cm > 220) continue;
      const cur = checkinsMap.get(date) || { weightKg: 0, waistCm: 0, countWeight: 0, countWaist: 0 };
      cur.waistCm += cm;
      cur.countWaist += 1;
      checkinsMap.set(date, cur);
    }
  }

  workouts.sort((a, b) => b.input.date.localeCompare(a.input.date));
  const recentWorkouts = workouts.slice(0, 60);
  if (workouts.length > 60) {
    warnings.push(`Se muestran las 60 sesiones más recientes de ${workouts.length} encontradas.`);
  }

  const checkins: HealthImportCheckinCandidate[] = [];
  let cIdx = 0;
  for (const [date, agg] of Array.from(checkinsMap.entries()).sort((a, b) =>
    b[0].localeCompare(a[0])
  )) {
    if (agg.countWeight === 0) continue;
    const weightKg = Math.round((agg.weightKg / agg.countWeight) * 10) / 10;
    const waistCm = agg.countWaist > 0 ? Math.round((agg.waistCm / agg.countWaist) * 10) / 10 : 0;
    const input: FitnessCheckinInput = {
      date,
      weightKg,
      waistCm,
      abdomenCm: 0,
      hipCm: 0,
      energy: 'media',
      sleepQuality: 'bien',
      waterLiters: 0,
      notes: 'Importado de Apple Salud',
    };
    checkins.push({
      tempId: `ah_ck_${cIdx++}`,
      input,
      sourceLabel: 'Apple Salud',
      isDuplicate: isDuplicateCheckin(input, existingCheckins),
    });
  }

  const dailySteps = Array.from(stepsByDate.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, 14)
    .map(([date, steps]) => ({ date, steps }));

  return {
    source: 'apple_health_xml',
    sourceName: 'Apple Salud (XML)',
    workouts: recentWorkouts,
    checkins: checkins.slice(0, 30),
    dailySteps,
    warnings,
  };
}

function parseGpx(
  text: string,
  existingWorkouts: FitnessWorkout[]
): HealthImportPreview {
  const warnings: string[] = [];
  const nameMatch = text.match(/<name[^>]*>([^<]+)<\/name>/i);
  const typeMatch = text.match(/<type[^>]*>([^<]+)<\/type>/i);
  const rawName = nameMatch ? nameMatch[1].trim() : '';
  const rawType = typeMatch ? typeMatch[1].trim() : '';

  const ptRe = /<trkpt\b[^>]*lat="([^"]+)"[^>]*lon="([^"]+)"[^>]*>([\s\S]*?)<\/trkpt>/gi;
  const pts: { lat: number; lon: number; ts: number | null }[] = [];
  let match: RegExpExecArray | null;
  while ((match = ptRe.exec(text)) !== null) {
    const lat = Number(match[1]);
    const lon = Number(match[2]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const tMatch = match[3].match(/<time[^>]*>([^<]+)<\/time>/i);
    const ts = tMatch ? Date.parse(tMatch[1].trim()) : NaN;
    pts.push({ lat, lon, ts: Number.isNaN(ts) ? null : ts });
  }

  if (pts.length === 0) {
    warnings.push('El archivo GPX no contiene puntos de recorrido.');
    return {
      source: 'gpx',
      sourceName: 'Recorrido GPS (GPX)',
      workouts: [],
      checkins: [],
      dailySteps: [],
      warnings,
    };
  }

  let distKm = 0;
  for (let i = 1; i < pts.length; i += 1) {
    const seg = haversineKm(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    if (seg < 2) distKm += seg; // Filter GPS glitch jumps
  }
  distKm = Math.round(distKm * 100) / 100;

  const firstTs = pts.find((p) => p.ts !== null)?.ts ?? null;
  const lastTs = [...pts].reverse().find((p) => p.ts !== null)?.ts ?? null;
  const durationMin =
    firstTs !== null && lastTs !== null && lastTs > firstTs
      ? Math.max(1, Math.min(600, Math.round((lastTs - firstTs) / 60000)))
      : Math.max(1, Math.round(distKm * 7.5) || 30);

  const date = firstTs !== null ? parseAnyDateToYmd(new Date(firstTs).toISOString()) || getTodayDateStr() : getTodayDateStr();
  const avgKmh = durationMin > 0 ? distKm / (durationMin / 60) : 0;
  let activity: FitnessActivityType = mapRawActivityToFitness(`${rawType} ${rawName}`);
  if (activity === 'otro') {
    activity = avgKmh >= 6.2 ? 'correr' : 'caminata';
  }
  const intensity: FitnessIntensity =
    activity === 'correr' && avgKmh >= 10 ? 'alta' : activity === 'caminata' ? 'suave' : 'moderada';

  const input: FitnessWorkoutInput = {
    activity,
    title: rawName || FITNESS_ACTIVITY_META[activity].defaultTitle,
    date,
    durationMin,
    distanceKm: distKm,
    paceMinPerKm: distKm > 0 ? formatPaceMinPerKm(durationMin, distKm) : '',
    caloriesEst: estimateWorkoutCalories(activity, durationMin, intensity),
    intensity,
    energyMood: 'bien',
    exercisesText: '',
    notes: 'Importado desde ruta GPX',
  };

  return {
    source: 'gpx',
    sourceName: 'Recorrido GPS (GPX)',
    workouts: [
      {
        tempId: 'gpx_0',
        input,
        sourceLabel: rawName || 'GPX',
        isDuplicate: isDuplicateWorkout(input, existingWorkouts),
      },
    ],
    checkins: [],
    dailySteps: [],
    warnings,
  };
}

function parseTcx(
  text: string,
  existingWorkouts: FitnessWorkout[]
): HealthImportPreview {
  const workouts: HealthImportWorkoutCandidate[] = [];
  const actRe = /<Activity\b[^>]*Sport="([^"]*)"[^>]*>([\s\S]*?)<\/Activity>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = actRe.exec(text)) !== null) {
    const sport = match[1] || '';
    const body = match[2];
    const idMatch = body.match(/<Id[^>]*>([^<]+)<\/Id>/i);
    const lapStartMatch = body.match(/<Lap\b[^>]*StartTime="([^"]+)"/i);
    const date = parseAnyDateToYmd(lapStartMatch?.[1] || idMatch?.[1]) || getTodayDateStr();

    let totalSec = 0;
    let totalMeters = 0;
    let totalCal = 0;
    const secRe = /<TotalTimeSeconds[^>]*>([^<]+)<\/TotalTimeSeconds>/gi;
    const distRe = /<DistanceMeters[^>]*>([^<]+)<\/DistanceMeters>/gi;
    const calRe = /<Calories[^>]*>([^<]+)<\/Calories>/gi;
    let m: RegExpExecArray | null;
    while ((m = secRe.exec(body)) !== null) totalSec += parseLocaleNumber(m[1]);
    while ((m = distRe.exec(body)) !== null) totalMeters += parseLocaleNumber(m[1]);
    while ((m = calRe.exec(body)) !== null) totalCal += parseLocaleNumber(m[1]);

    const durationMin = Math.max(1, Math.min(600, Math.round(totalSec / 60) || 30));
    const distanceKm = Math.max(0, Math.min(200, Math.round((totalMeters / 1000) * 100) / 100));
    const activity = mapRawActivityToFitness(sport);
    const intensity: FitnessIntensity =
      activity === 'yoga' || activity === 'meditacion' || activity === 'caminata'
        ? 'suave'
        : 'moderada';

    const input: FitnessWorkoutInput = {
      activity,
      title: FITNESS_ACTIVITY_META[activity].defaultTitle,
      date,
      durationMin,
      distanceKm,
      paceMinPerKm: distanceKm > 0 ? formatPaceMinPerKm(durationMin, distanceKm) : '',
      caloriesEst:
        totalCal > 0
          ? Math.round(totalCal)
          : estimateWorkoutCalories(activity, durationMin, intensity),
      intensity,
      energyMood: 'bien',
      exercisesText: '',
      notes: `Importado desde TCX (${sport || 'entrenamiento'})`,
    };
    workouts.push({
      tempId: `tcx_${idx++}`,
      input,
      sourceLabel: `TCX · ${sport || 'Sesión'}`,
      isDuplicate: isDuplicateWorkout(input, existingWorkouts),
    });
  }

  return {
    source: 'tcx',
    sourceName: 'Entrenamiento TCX',
    workouts: workouts.slice(0, 60),
    checkins: [],
    dailySteps: [],
    warnings: [],
  };
}

function splitCsvLine(line: string, sep: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === sep && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsvOrText(
  text: string,
  existingWorkouts: FitnessWorkout[],
  existingCheckins: FitnessCheckin[],
  isExplicitCsv: boolean
): HealthImportPreview {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const workouts: HealthImportWorkoutCandidate[] = [];
  const checkins: HealthImportCheckinCandidate[] = [];
  const stepsByDate = new Map<string, number>();
  const warnings: string[] = [];

  if (lines.length === 0) {
    return {
      source: isExplicitCsv ? 'csv' : 'texto',
      sourceName: isExplicitCsv ? 'Planilla CSV' : 'Texto pegado',
      workouts,
      checkins,
      dailySteps: [],
      warnings: ['No se encontraron datos para importar.'],
    };
  }

  // Detect CSV header row
  const first = lines[0];
  const sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
  const headerCells = splitCsvLine(first, sep).map(normalizeText);
  const looksLikeCsvHeader =
    headerCells.length >= 2 &&
    headerCells.some((h) =>
      /^(fecha|date|start|dia|day|activity|actividad|tipo|type|peso|weight|pasos|steps|distancia|distance|duracion|duration|minutos)/.test(
        h
      )
    );

  if (looksLikeCsvHeader) {
    const findCol = (re: RegExp) => headerCells.findIndex((h) => re.test(h));
    const dateCol = findCol(/fecha|date|start|dia|day/);
    const actCol = findCol(/actividad|activity|tipo|type|sport|deporte|workout/);
    const titleCol = findCol(/titulo|title|nombre|name/);
    const durCol = findCol(/durac|duration|minut|\bmin\b|tiempo|moving time|elapsed/);
    const distCol = findCol(/distanc|distance|\bkm\b|kilom/);
    const calCol = findCol(/calor|kcal/);
    const weightCol = findCol(/peso|weight|mass/);
    const waistCol = findCol(/cintura|waist/);
    const abdCol = findCol(/abdom/);
    const hipCol = findCol(/cadera|hip/);
    const waterCol = findCol(/agua|water/);
    const stepsCol = findCol(/pasos|steps/);
    const notesCol = findCol(/nota|note|observ|coment/);

    let wIdx = 0;
    let cIdx = 0;
    for (let i = 1; i < lines.length && i <= 250; i += 1) {
      const cells = splitCsvLine(lines[i], sep);
      const date = (dateCol >= 0 ? parseAnyDateToYmd(cells[dateCol]) : null) || getTodayDateStr();

      const stepsVal = stepsCol >= 0 ? Math.round(parseLocaleNumber(cells[stepsCol])) : 0;
      if (stepsVal > 0) {
        stepsByDate.set(date, Math.max(stepsByDate.get(date) || 0, stepsVal));
      }

      const weightVal = weightCol >= 0 ? parseLocaleNumber(cells[weightCol]) : 0;
      const waistVal = waistCol >= 0 ? parseLocaleNumber(cells[waistCol]) : 0;
      if (weightVal >= 25 && weightVal <= 300) {
        const input: FitnessCheckinInput = {
          date,
          weightKg: Math.round(weightVal * 10) / 10,
          waistCm: waistVal > 0 && waistVal <= 220 ? Math.round(waistVal * 10) / 10 : 0,
          abdomenCm: abdCol >= 0 ? Math.min(220, Math.max(0, Math.round(parseLocaleNumber(cells[abdCol]) * 10) / 10)) : 0,
          hipCm: hipCol >= 0 ? Math.min(220, Math.max(0, Math.round(parseLocaleNumber(cells[hipCol]) * 10) / 10)) : 0,
          energy: 'media',
          sleepQuality: 'bien',
          waterLiters: waterCol >= 0 ? Math.min(10, Math.max(0, Math.round(parseLocaleNumber(cells[waterCol]) * 10) / 10)) : 0,
          notes:
            (notesCol >= 0 ? cells[notesCol] : '') ||
            (stepsVal > 0 ? `Pasos: ${stepsVal.toLocaleString('es-AR')}` : 'Importado de CSV'),
        };
        checkins.push({
          tempId: `csv_ck_${cIdx++}`,
          input,
          sourceLabel: 'CSV',
          isDuplicate: isDuplicateCheckin(input, existingCheckins),
        });
      }

      const rawDur = durCol >= 0 ? parseLocaleNumber(cells[durCol]) : 0;
      const rawDist = distCol >= 0 ? parseLocaleNumber(cells[distCol]) : 0;
      const rawAct = actCol >= 0 ? cells[actCol] : titleCol >= 0 ? cells[titleCol] : '';
      if (rawAct && (rawDur > 0 || rawDist > 0)) {
        // Handle Google Fit / Strava distances in meters (> 250 likely meters)
        const distKm = rawDist > 250 ? rawDist / 1000 : rawDist;
        // Handle moving time in seconds (> 600 likely seconds)
        const durMin = rawDur > 600 ? Math.round(rawDur / 60) : Math.round(rawDur) || 30;
        const activity = mapRawActivityToFitness(rawAct);
        const intensity: FitnessIntensity =
          activity === 'yoga' || activity === 'meditacion' || activity === 'caminata'
            ? 'suave'
            : 'moderada';
        const rawCal = calCol >= 0 ? Math.round(parseLocaleNumber(cells[calCol])) : 0;
        const input: FitnessWorkoutInput = {
          activity,
          title:
            (titleCol >= 0 && cells[titleCol]) || FITNESS_ACTIVITY_META[activity].defaultTitle,
          date,
          durationMin: Math.max(1, Math.min(600, durMin)),
          distanceKm: Math.max(0, Math.min(200, Math.round(distKm * 100) / 100)),
          paceMinPerKm: distKm > 0 ? formatPaceMinPerKm(durMin, distKm) : '',
          caloriesEst:
            rawCal > 0 ? Math.min(5000, rawCal) : estimateWorkoutCalories(activity, durMin, intensity),
          intensity,
          energyMood: 'bien',
          exercisesText: '',
          notes:
            (notesCol >= 0 ? cells[notesCol] : '') ||
            (stepsVal > 0 ? `Pasos del día: ${stepsVal.toLocaleString('es-AR')}` : 'Importado de CSV'),
        };
        workouts.push({
          tempId: `csv_wk_${wIdx++}`,
          input,
          sourceLabel: 'CSV',
          isDuplicate: isDuplicateWorkout(input, existingWorkouts),
        });
      }
    }

    return {
      source: 'csv',
      sourceName: 'Planilla CSV',
      workouts: workouts.slice(0, 60),
      checkins: checkins.slice(0, 30),
      dailySteps: Array.from(stepsByDate.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .slice(0, 14)
        .map(([date, steps]) => ({ date, steps })),
      warnings,
    };
  }

  // Fallback: free-text lines like "2026-12-31 correr 35 min 5 km" or "peso 68,5 cintura 82"
  let wIdx = 0;
  let cIdx = 0;
  for (const line of lines.slice(0, 60)) {
    const dateMatch = line.match(/(\d{4}[-/]\d{1,2}[-/]\d{1,2}|\d{1,2}[-/]\d{1,2}[-/]\d{4})/);
    const date = (dateMatch ? parseAnyDateToYmd(dateMatch[1]) : null) || getTodayDateStr();
    const norm = normalizeText(line);

    const stepsMatch = norm.match(/(\d[\d.,]*)\s*pasos\b|\bpasos[:\s]+(\d[\d.,]*)/);
    if (stepsMatch) {
      const stepsVal = Math.round(parseLocaleNumber(stepsMatch[1] || stepsMatch[2]));
      if (stepsVal > 0) stepsByDate.set(date, stepsVal);
    }

    const weightMatch = norm.match(/\bpeso[:\s]+(\d+(?:[.,]\d+)?)/);
    const waistMatch = norm.match(/\bcintura[:\s]+(\d+(?:[.,]\d+)?)/);
    if (weightMatch) {
      const wKg = parseLocaleNumber(weightMatch[1]);
      if (wKg >= 25 && wKg <= 300) {
        const input: FitnessCheckinInput = {
          date,
          weightKg: Math.round(wKg * 10) / 10,
          waistCm: waistMatch ? Math.round(parseLocaleNumber(waistMatch[1]) * 10) / 10 : 0,
          abdomenCm: 0,
          hipCm: 0,
          energy: 'media',
          sleepQuality: 'bien',
          waterLiters: 0,
          notes: 'Importado desde texto',
        };
        checkins.push({
          tempId: `txt_ck_${cIdx++}`,
          input,
          sourceLabel: 'Texto',
          isDuplicate: isDuplicateCheckin(input, existingCheckins),
        });
      }
    }

    const minMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*(?:min|minutos|m)\b/);
    const kmMatch = norm.match(/(\d+(?:[.,]\d+)?)\s*km\b/);
    const act = mapRawActivityToFitness(norm);
    if (act !== 'otro' || minMatch || kmMatch) {
      if (weightMatch && !minMatch && !kmMatch && act === 'otro') continue;
      const durMin = minMatch
        ? Math.max(1, Math.min(600, Math.round(parseLocaleNumber(minMatch[1]))))
        : kmMatch
        ? Math.max(1, Math.min(600, Math.round(parseLocaleNumber(kmMatch[1]) * 7.5)))
        : FITNESS_ACTIVITY_META[act].defaultDuration;
      const distKm = kmMatch ? Math.max(0, Math.min(200, parseLocaleNumber(kmMatch[1]))) : 0;
      const intensity: FitnessIntensity =
        act === 'yoga' || act === 'meditacion' || act === 'caminata' ? 'suave' : 'moderada';
      const input: FitnessWorkoutInput = {
        activity: act,
        title: FITNESS_ACTIVITY_META[act].defaultTitle,
        date,
        durationMin: durMin,
        distanceKm: Math.round(distKm * 100) / 100,
        paceMinPerKm: distKm > 0 ? formatPaceMinPerKm(durMin, distKm) : '',
        caloriesEst: estimateWorkoutCalories(act, durMin, intensity),
        intensity,
        energyMood: 'bien',
        exercisesText: '',
        notes: 'Importado desde texto',
      };
      workouts.push({
        tempId: `txt_wk_${wIdx++}`,
        input,
        sourceLabel: 'Texto',
        isDuplicate: isDuplicateWorkout(input, existingWorkouts),
      });
    }
  }

  return {
    source: isExplicitCsv ? 'csv' : 'texto',
    sourceName: isExplicitCsv ? 'Planilla CSV' : 'Texto pegado',
    workouts,
    checkins,
    dailySteps: Array.from(stepsByDate.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .slice(0, 14)
      .map(([date, steps]) => ({ date, steps })),
    warnings,
  };
}

function parseJsonHealth(
  text: string,
  existingWorkouts: FitnessWorkout[],
  existingCheckins: FitnessCheckin[]
): HealthImportPreview {
  const workouts: HealthImportWorkoutCandidate[] = [];
  const checkins: HealthImportCheckinCandidate[] = [];
  const warnings: string[] = [];

  try {
    const parsed = JSON.parse(text) as Record<string, unknown> | unknown[];
    const rawWorkouts = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.workouts)
      ? parsed.workouts
      : Array.isArray(parsed.sesiones)
      ? parsed.sesiones
      : [];
    const rawCheckins = !Array.isArray(parsed)
      ? Array.isArray(parsed.checkins)
        ? parsed.checkins
        : Array.isArray(parsed.controles)
        ? parsed.controles
        : []
      : [];

    let wIdx = 0;
    for (const item of rawWorkouts.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const actRaw = String(obj.activity || obj.actividad || obj.type || obj.tipo || '');
      const activity = mapRawActivityToFitness(actRaw);
      const date = parseAnyDateToYmd(String(obj.date || obj.fecha || obj.startDate || '')) || getTodayDateStr();
      const durationMin = Math.max(
        1,
        Math.min(600, Math.round(parseLocaleNumber(obj.durationMin as string | number) || parseLocaleNumber(obj.duration as string | number) || FITNESS_ACTIVITY_META[activity].defaultDuration))
      );
      const distanceKm = Math.max(
        0,
        Math.min(200, Math.round(parseLocaleNumber((obj.distanceKm ?? obj.distance ?? 0) as string | number) * 100) / 100)
      );
      const intensityRaw = String(obj.intensity || 'moderada');
      const intensity: FitnessIntensity =
        intensityRaw === 'suave' || intensityRaw === 'alta' ? intensityRaw : 'moderada';
      const moodRaw = String(obj.energyMood || obj.mood || 'bien');
      const energyMood: FitnessMood =
        moodRaw === 'cansada' || moodRaw === 'baja' || moodRaw === 'genial' ? moodRaw : 'bien';
      const input: FitnessWorkoutInput = {
        activity,
        title: String(obj.title || obj.titulo || FITNESS_ACTIVITY_META[activity].defaultTitle).slice(0, 100),
        date,
        durationMin,
        distanceKm,
        paceMinPerKm: distanceKm > 0 ? formatPaceMinPerKm(durationMin, distanceKm) : '',
        caloriesEst: Math.max(
          0,
          Math.min(
            5000,
            Math.round(
              parseLocaleNumber((obj.caloriesEst ?? obj.calories ?? 0) as string | number) ||
                estimateWorkoutCalories(activity, durationMin, intensity)
            )
          )
        ),
        intensity,
        energyMood,
        exercisesText: String(obj.exercisesText || '').slice(0, 500),
        notes: String(obj.notes || 'Importado desde JSON').slice(0, 300),
      };
      workouts.push({
        tempId: `json_wk_${wIdx++}`,
        input,
        sourceLabel: 'JSON',
        isDuplicate: isDuplicateWorkout(input, existingWorkouts),
      });
    }

    let cIdx = 0;
    for (const item of rawCheckins.slice(0, 60)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const weightKg = Math.round(parseLocaleNumber((obj.weightKg ?? obj.weight ?? 0) as string | number) * 10) / 10;
      if (weightKg < 25 || weightKg > 300) continue;
      const energyRaw = String(obj.energy || 'media');
      const energy: FitnessEnergyLevel =
        energyRaw === 'baja' || energyRaw === 'alta' ? energyRaw : 'media';
      const sleepRaw = String(obj.sleepQuality || 'bien');
      const sleepQuality: FitnessSleepQuality =
        sleepRaw === 'mal' || sleepRaw === 'regular' ? sleepRaw : 'bien';
      const input: FitnessCheckinInput = {
        date: parseAnyDateToYmd(String(obj.date || obj.fecha || '')) || getTodayDateStr(),
        weightKg,
        waistCm: Math.min(220, Math.max(0, Math.round(parseLocaleNumber((obj.waistCm ?? obj.waist ?? 0) as string | number) * 10) / 10)),
        abdomenCm: Math.min(220, Math.max(0, Math.round(parseLocaleNumber((obj.abdomenCm ?? 0) as string | number) * 10) / 10)),
        hipCm: Math.min(220, Math.max(0, Math.round(parseLocaleNumber((obj.hipCm ?? 0) as string | number) * 10) / 10)),
        energy,
        sleepQuality,
        waterLiters: Math.min(10, Math.max(0, Math.round(parseLocaleNumber((obj.waterLiters ?? 0) as string | number) * 10) / 10)),
        notes: String(obj.notes || 'Importado desde JSON').slice(0, 300),
      };
      checkins.push({
        tempId: `json_ck_${cIdx++}`,
        input,
        sourceLabel: 'JSON',
        isDuplicate: isDuplicateCheckin(input, existingCheckins),
      });
    }
  } catch {
    warnings.push('No pude leer el archivo JSON. Revisá que tenga un formato válido.');
  }

  return {
    source: 'json',
    sourceName: 'Respaldo JSON',
    workouts,
    checkins,
    dailySteps: [],
    warnings,
  };
}

export function parseHealthImportText(
  rawText: string,
  fileName: string,
  existingWorkouts: FitnessWorkout[],
  existingCheckins: FitnessCheckin[]
): HealthImportPreview {
  const lowerName = (fileName || '').toLowerCase();
  const trimmed = rawText.trim();

  if (!trimmed) {
    return {
      source: 'unknown',
      sourceName: 'Sin datos',
      workouts: [],
      checkins: [],
      dailySteps: [],
      warnings: ['El archivo o texto está vacío.'],
    };
  }

  if (lowerName.endsWith('.gpx') || /<gpx\b/i.test(trimmed)) {
    return parseGpx(trimmed, existingWorkouts);
  }
  if (lowerName.endsWith('.tcx') || /<TrainingCenterDatabase\b/i.test(trimmed)) {
    return parseTcx(trimmed, existingWorkouts);
  }
  if (lowerName.endsWith('.xml') || /<HealthData\b/i.test(trimmed) || /<Workout\b/i.test(trimmed)) {
    return parseAppleHealthXml(trimmed, existingWorkouts, existingCheckins);
  }
  if (lowerName.endsWith('.json') || trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJsonHealth(trimmed, existingWorkouts, existingCheckins);
  }
  return parseCsvOrText(trimmed, existingWorkouts, existingCheckins, lowerName.endsWith('.csv'));
}

export function parseHealthShortcutUrl(search: string): HealthShortcutDraft | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const flag = params.get('cuidado_import') || params.get('salud_import');
  if (!flag) return null;

  const dateRaw = params.get('fecha') || params.get('date') || '';
  const date = VALID_YMD.test(dateRaw) ? dateRaw : parseAnyDateToYmd(dateRaw) || getTodayDateStr();
  const steps = Math.round(parseLocaleNumber(params.get('pasos') || params.get('steps')));
  const weightKg = parseLocaleNumber(params.get('peso') || params.get('weight'));
  const waistCm = parseLocaleNumber(params.get('cintura') || params.get('waist'));
  const abdomenCm = parseLocaleNumber(params.get('abdomen'));
  const waterLiters = parseLocaleNumber(params.get('agua') || params.get('water'));
  const notesParam = (params.get('notas') || params.get('notes') || '').trim();

  if (weightKg >= 25 && weightKg <= 300) {
    const notesParts: string[] = [];
    if (notesParam) notesParts.push(notesParam);
    if (steps > 0) notesParts.push(`Pasos: ${steps.toLocaleString('es-AR')}`);
    return {
      kind: 'checkin',
      steps: steps > 0 ? steps : undefined,
      checkin: {
        date,
        weightKg: Math.round(weightKg * 10) / 10,
        waistCm: waistCm > 0 && waistCm <= 220 ? Math.round(waistCm * 10) / 10 : 0,
        abdomenCm: abdomenCm > 0 && abdomenCm <= 220 ? Math.round(abdomenCm * 10) / 10 : 0,
        waterLiters: waterLiters > 0 && waterLiters <= 10 ? Math.round(waterLiters * 10) / 10 : 0,
        notes: notesParts.join(' · ') || 'Traído desde app de Salud',
      },
    };
  }

  const tipoRaw = params.get('tipo') || params.get('activity') || 'gym';
  const activity = mapRawActivityToFitness(tipoRaw);
  const durRaw = Math.round(parseLocaleNumber(params.get('min') || params.get('duration')));
  const durationMin = durRaw >= 1 && durRaw <= 600 ? durRaw : FITNESS_ACTIVITY_META[activity].defaultDuration;
  const distRaw = parseLocaleNumber(params.get('km') || params.get('distance'));
  const distanceKm = distRaw > 0 && distRaw <= 200 ? Math.round(distRaw * 100) / 100 : 0;
  const titleParam = (params.get('titulo') || params.get('title') || '').trim();
  const notesParts: string[] = [];
  if (notesParam) notesParts.push(notesParam);
  if (steps > 0) notesParts.push(`Pasos: ${steps.toLocaleString('es-AR')}`);

  return {
    kind: 'workout',
    steps: steps > 0 ? steps : undefined,
    workout: {
      activity,
      title: titleParam || FITNESS_ACTIVITY_META[activity].defaultTitle,
      date,
      durationMin,
      distanceKm,
      notes: notesParts.join(' · ') || 'Traído desde Atajo / app de Salud',
    },
  };
}

function escapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsDate(ymd: string): string {
  return ymd.replace(/-/g, '');
}

export function buildHealthIcs(workouts: FitnessWorkout[]): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Creando la vida que sueno//Cuidado personal//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Cuidado personal',
  ];

  for (const w of workouts) {
    const dtStart = formatIcsDate(w.date);
    const meta = FITNESS_ACTIVITY_META[w.activity];
    const descParts = [`${meta.label} · ${w.durationMin} min`];
    if (w.distanceKm > 0) descParts.push(`${w.distanceKm} km`);
    if (w.paceMinPerKm) descParts.push(`Ritmo ${w.paceMinPerKm} min/km`);
    if (w.caloriesEst > 0) descParts.push(`~${w.caloriesEst} kcal`);
    if (w.exercisesText) descParts.push(w.exercisesText);
    if (w.notes) descParts.push(w.notes);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:cuidado-${w.id}@vidasueno.app`);
    lines.push(`DTSTAMP:${nowStamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`SUMMARY:${escapeIcsText(`${meta.shortLabel}: ${w.title}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(descParts.join(' · '))}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

function csvCell(val: string | number): string {
  const s = String(val ?? '');
  if (/[",;\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildHealthWorkoutsCsv(workouts: FitnessWorkout[]): string {
  const header = [
    'fecha',
    'actividad',
    'titulo',
    'duracion_min',
    'distancia_km',
    'ritmo_min_km',
    'calorias_est',
    'intensidad',
    'animo',
    'ejercicios',
    'notas',
  ].join(',');
  const rows = [...workouts]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((w) =>
      [
        csvCell(w.date),
        csvCell(w.activity),
        csvCell(w.title),
        w.durationMin,
        w.distanceKm,
        csvCell(w.paceMinPerKm),
        w.caloriesEst,
        csvCell(w.intensity),
        csvCell(w.energyMood),
        csvCell(w.exercisesText),
        csvCell(w.notes),
      ].join(',')
    );
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function buildHealthCheckinsCsv(checkins: FitnessCheckin[]): string {
  const header = ['fecha', 'peso_kg', 'cintura_cm', 'abdomen_cm', 'cadera_cm', 'agua_l', 'energia', 'sueno', 'notas'].join(',');
  const rows = [...checkins]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((c) =>
      [
        csvCell(c.date),
        c.weightKg,
        c.waistCm,
        c.abdomenCm,
        c.hipCm,
        c.waterLiters,
        csvCell(c.energy),
        csvCell(c.sleepQuality),
        csvCell(c.notes),
      ].join(',')
    );
  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

export function buildHealthJsonBackup(
  workouts: FitnessWorkout[],
  checkins: FitnessCheckin[],
  profile: FitnessProfile | null
): string {
  return JSON.stringify(
    {
      app: 'Creando la vida que sueño - Cuidado personal',
      exportedAt: new Date().toISOString(),
      workouts: workouts.map(({ id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest),
      checkins: checkins.map(({ id: _id, ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest),
      profile: profile
        ? (({ ownerId: _o, createdAt: _c, updatedAt: _u, ...rest }) => rest)(profile)
        : null,
    },
    null,
    2
  );
}

export function triggerFileDownload(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function buildShortcutTemplateUrl(origin: string): string {
  return `${origin}/?cuidado_import=1&tipo=correr&min=35&km=5&pasos=8500&notas=Apple%20Salud`;
}
