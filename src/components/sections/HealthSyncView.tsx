import React, { useMemo, useRef, useState } from 'react';
import {
  CalendarPlus,
  Check,
  Copy,
  Download,
  FileSpreadsheet,
  FileUp,
  Footprints,
  Smartphone,
} from 'lucide-react';
import {
  FITNESS_ACTIVITY_META,
  type FitnessCheckin,
  type FitnessProfile,
  type FitnessWorkout,
} from '../../types.ts';
import type { FitnessCheckinInput, FitnessWorkoutInput } from '../../lib/firestoreService.ts';
import {
  buildHealthCheckinsCsv,
  buildHealthIcs,
  buildHealthJsonBackup,
  buildHealthWorkoutsCsv,
  buildShortcutTemplateUrl,
  parseHealthImportText,
  triggerFileDownload,
  type HealthImportPreview,
} from '../../lib/healthSync.ts';
import { buildShortDateEs, formatCm, formatKg, formatKm } from '../../lib/fitnessEngine.ts';
import { getTodayDateStr } from '../../lib/currency.ts';

interface HealthSyncViewProps {
  workouts: FitnessWorkout[];
  checkins: FitnessCheckin[];
  profile: FitnessProfile | null;
  busy: boolean;
  onCreateWorkout: (input: FitnessWorkoutInput) => Promise<void>;
  onCreateCheckin: (input: FitnessCheckinInput) => Promise<void>;
  onNotify: (msg: string) => void;
}

const MAX_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB safety limit on mobile browsers

export function HealthSyncView({
  workouts,
  checkins,
  profile,
  busy,
  onCreateWorkout,
  onCreateCheckin,
  onNotify,
}: HealthSyncViewProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [platformTab, setPlatformTab] = useState<'ios' | 'android'>('ios');
  const [pasteText, setPasteText] = useState('');
  const [preview, setPreview] = useState<HealthImportPreview | null>(null);
  const [selectedWorkoutIds, setSelectedWorkoutIds] = useState<Set<string>>(new Set());
  const [selectedCheckinIds, setSelectedCheckinIds] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);
  const [readingFile, setReadingFile] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedShortcut, setCopiedShortcut] = useState(false);

  const shortcutUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://tu-app';
    return buildShortcutTemplateUrl(origin);
  }, []);

  const loadPreview = (result: HealthImportPreview) => {
    setPreview(result);
    setSelectedWorkoutIds(
      new Set(result.workouts.filter((w) => !w.isDuplicate).map((w) => w.tempId))
    );
    setSelectedCheckinIds(
      new Set(result.checkins.filter((c) => !c.isDuplicate).map((c) => c.tempId))
    );
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setErrorMsg(null);

    if (file.name.toLowerCase().endsWith('.zip')) {
      setErrorMsg(
        'Si exportaste un .zip de Apple Salud, primero descomprimilo en Archivos y elegí el archivo export.xml que está adentro.'
      );
      return;
    }

    if (file.size > MAX_IMPORT_BYTES) {
      setErrorMsg(
        'Ese archivo es muy grande para procesarlo desde el celular (más de 25 MB). Podés exportar un rango más corto o pegar las filas/sesiones abajo.'
      );
      return;
    }

    setReadingFile(true);
    try {
      const text = await file.text();
      const result = parseHealthImportText(text, file.name, workouts, checkins);
      loadPreview(result);
      if (
        result.workouts.length === 0 &&
        result.checkins.length === 0 &&
        result.dailySteps.length === 0 &&
        result.warnings.length === 0
      ) {
        setErrorMsg('No encontré sesiones, peso ni pasos compatibles en ese archivo.');
      }
    } catch {
      setErrorMsg('No pude leer ese archivo. Probá con .xml, .gpx, .tcx, .csv o .json.');
    } finally {
      setReadingFile(false);
    }
  };

  const handleParsePaste = () => {
    setErrorMsg(null);
    if (!pasteText.trim()) {
      setErrorMsg('Pegá primero alguna sesión, fila CSV o texto de pasos/peso.');
      return;
    }
    const result = parseHealthImportText(pasteText, 'pegado.txt', workouts, checkins);
    loadPreview(result);
    if (
      result.workouts.length === 0 &&
      result.checkins.length === 0 &&
      result.dailySteps.length === 0
    ) {
      setErrorMsg(
        'No pude reconocer datos. Ejemplo: "2026-12-31 correr 35 min 5 km" o "peso 68,5 cintura 82 pasos 8400".'
      );
    }
  };

  const toggleWorkoutId = (id: string) => {
    setSelectedWorkoutIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCheckinId = (id: string) => {
    setSelectedCheckinIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalSelectedCount = selectedWorkoutIds.size + selectedCheckinIds.size;

  const handleSaveSelected = async () => {
    if (!preview || totalSelectedCount === 0) return;
    setErrorMsg(null);
    setImporting(true);
    let savedWorkouts = 0;
    let savedCheckins = 0;
    let failed = 0;

    for (const wk of preview.workouts) {
      if (!selectedWorkoutIds.has(wk.tempId)) continue;
      try {
        await onCreateWorkout(wk.input);
        savedWorkouts += 1;
      } catch {
        failed += 1;
      }
    }

    for (const ck of preview.checkins) {
      if (!selectedCheckinIds.has(ck.tempId)) continue;
      try {
        await onCreateCheckin(ck.input);
        savedCheckins += 1;
      } catch {
        failed += 1;
      }
    }

    setImporting(false);
    const parts: string[] = [];
    if (savedWorkouts > 0) {
      parts.push(`${savedWorkouts} ${savedWorkouts === 1 ? 'sesión' : 'sesiones'}`);
    }
    if (savedCheckins > 0) {
      parts.push(`${savedCheckins} ${savedCheckins === 1 ? 'control' : 'controles'}`);
    }
    if (parts.length > 0) {
      onNotify(`Se guardaron ${parts.join(' y ')}.`);
    }
    if (failed > 0) {
      setErrorMsg(`No se pudieron guardar ${failed} registro(s). Revisá tu conexión.`);
    } else {
      setPreview(null);
      setPasteText('');
      setSelectedWorkoutIds(new Set());
      setSelectedCheckinIds(new Set());
    }
  };

  const handleCopyShortcut = async () => {
    try {
      await navigator.clipboard.writeText(shortcutUrl);
      setCopiedShortcut(true);
      onNotify('Enlace de Atajo copiado.');
      window.setTimeout(() => setCopiedShortcut(false), 2600);
    } catch {
      setErrorMsg('No pude copiar automáticamente. Mantené presionado el enlace para copiarlo.');
    }
  };

  const today = getTodayDateStr();

  return (
    <div className="space-y-4">
      {/* Honest Explainer Card */}
      <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4 sm:p-5 space-y-2">
        <div className="flex items-start gap-3">
          <span className="w-11 h-11 rounded-2xl bg-[#E2F0ED] text-[#2F645B] flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="font-display text-base font-bold text-[#4A2E1B]">
              Conectá tus apps de salud (iOS y Android)
            </h2>
            <p className="mt-1 text-xs text-[#7A5B44] leading-relaxed">
              Los navegadores no permiten leer Apple Salud ni Health Connect automáticamente en segundo plano. Acá podés{' '}
              <strong className="text-[#4A2E1B]">importar directo</strong> tus archivos reales (Apple Salud, Google Fit, Health Connect, Samsung Health, Strava, Garmin o podómetros), revisar qué querés guardar, y{' '}
              <strong className="text-[#4A2E1B]">exportar</strong> tus sesiones a tu calendario o planilla.
            </p>
          </div>
        </div>
      </section>

      {errorMsg && (
        <div className="rounded-2xl bg-[#FAD3CB] border border-[#A23220]/30 px-4 py-3 text-xs sm:text-sm font-medium text-[#7A2F22]">
          {errorMsg}
        </div>
      )}

      {/* Import Card */}
      <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4 sm:p-5 space-y-3.5">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-sm font-bold text-[#4A2E1B]">
              Importar sesiones, peso y pasos
            </h3>
            <p className="text-xs text-[#7A5B44]">
              Elegí un archivo exportado o pegá texto de tu app. Siempre revisás antes de guardar.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".xml,.gpx,.tcx,.csv,.json,.txt"
          onChange={(e) => void handleFileSelected(e)}
          className="hidden"
        />

        <button
          type="button"
          disabled={readingFile || importing || busy}
          onClick={() => fileInputRef.current?.click()}
          className="w-full min-h-[52px] rounded-2xl bg-[#4A2E1B] hover:bg-[#5E3B23] disabled:opacity-60 text-[#FFFDF7] px-4 text-sm font-display font-bold flex items-center justify-center gap-2 active:scale-[0.99] transition-transform cursor-pointer"
        >
          <FileUp className="w-4 h-4 shrink-0" />
          <span>
            {readingFile
              ? 'Leyendo archivo…'
              : 'Elegir archivo (.xml, .gpx, .tcx, .csv, .json)'}
          </span>
        </button>

        <div className="space-y-2 pt-1 border-t border-[#4A2E1B]/8">
          <label className="block text-xs font-semibold text-[#7A5B44]">
            O pegá tus datos acá (CSV o líneas rápidas)
            <textarea
              rows={3}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'Ej:\n2026-12-31 correr 35 min 5 km\n2026-12-30 yoga 40 min\npeso 68,5 cintura 82 pasos 8400'}
              className="mt-1.5 w-full rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/15 px-3.5 py-2.5 text-xs sm:text-sm text-[#4A2E1B]"
            />
          </label>
          <button
            type="button"
            disabled={importing || busy || !pasteText.trim()}
            onClick={handleParsePaste}
            className="min-h-[42px] px-4 rounded-2xl bg-[#FCE79C] hover:bg-[#F6D55C] disabled:opacity-50 text-[#4A2E1B] text-xs font-display font-bold cursor-pointer"
          >
            Leer datos pegados
          </button>
        </div>
      </section>

      {/* Preview Before Saving */}
      {preview && (
        <section className="rounded-[26px] bg-[#FFFDF7] border-2 border-[#4A2E1B]/25 p-4 sm:p-5 space-y-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-display text-sm font-bold text-[#4A2E1B]">
                Vista previa · {preview.sourceName}
              </h3>
              <p className="text-xs text-[#7A5B44]">
                Marcá solo lo que quieras guardar en Cuidado personal.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPreview(null)}
              className="min-h-[34px] px-3 rounded-xl bg-[#F6EDE0] text-xs font-semibold text-[#4A2E1B] cursor-pointer"
            >
              Descartar
            </button>
          </div>

          {preview.warnings.map((w, i) => (
            <div
              key={i}
              className="rounded-xl bg-[#FCE79C]/50 px-3 py-2 text-xs text-[#5E3F0E]"
            >
              {w}
            </div>
          ))}

          {preview.dailySteps.length > 0 && (
            <div className="rounded-2xl bg-[#E8F2DF]/65 p-3.5 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2F5B22]">
                <Footprints className="w-4 h-4 shrink-0" />
                <span>
                  Pasos detectados · Último día:{' '}
                  {preview.dailySteps[0].steps.toLocaleString('es-AR')} pasos (
                  {buildShortDateEs(preview.dailySteps[0].date)})
                </span>
              </div>
              {preview.dailySteps.length > 1 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  {preview.dailySteps.slice(0, 7).map((st) => (
                    <div
                      key={st.date}
                      className="rounded-xl bg-[#FFFDF7] px-2.5 py-1.5 text-[11px] tabular-nums shrink-0 border border-[#3C6E29]/15"
                    >
                      <div className="font-semibold text-[#4A2E1B]">
                        {st.steps.toLocaleString('es-AR')}
                      </div>
                      <div className="text-[#7A5B44]">{buildShortDateEs(st.date)}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {preview.workouts.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#7A5B44]">
                Sesiones encontradas ({preview.workouts.length})
              </div>
              <div className="rounded-2xl border border-[#4A2E1B]/10 divide-y divide-[#4A2E1B]/8 max-h-64 overflow-y-auto overscroll-contain">
                {preview.workouts.map((wk) => {
                  const checked = selectedWorkoutIds.has(wk.tempId);
                  const meta = FITNESS_ACTIVITY_META[wk.input.activity];
                  return (
                    <label
                      key={wk.tempId}
                      className="px-3 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-[#FBF5E6]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleWorkoutId(wk.tempId)}
                        className="w-4 h-4 accent-[#4A2E1B] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs font-bold text-[#4A2E1B]">
                          <span className="truncate">{wk.input.title}</span>
                          {wk.isDuplicate && (
                            <span className="text-[10px] font-semibold text-[#9A5B22]">
                              Ya guardada
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7A5B44] tabular-nums">
                          {buildShortDateEs(wk.input.date)} · {meta.shortLabel} ·{' '}
                          {wk.input.durationMin} min
                          {wk.input.distanceKm > 0 ? ` · ${formatKm(wk.input.distanceKm)}` : ''}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {preview.checkins.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#7A5B44]">
                Controles de peso y cintura ({preview.checkins.length})
              </div>
              <div className="rounded-2xl border border-[#4A2E1B]/10 divide-y divide-[#4A2E1B]/8 max-h-56 overflow-y-auto overscroll-contain">
                {preview.checkins.map((ck) => {
                  const checked = selectedCheckinIds.has(ck.tempId);
                  return (
                    <label
                      key={ck.tempId}
                      className="px-3 py-2.5 flex items-center gap-3 cursor-pointer hover:bg-[#FBF5E6]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleCheckinId(ck.tempId)}
                        className="w-4 h-4 accent-[#4A2E1B] shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 text-xs font-bold text-[#4A2E1B] tabular-nums">
                          <span>{formatKg(ck.input.weightKg)}</span>
                          {ck.input.waistCm > 0 && (
                            <span className="font-semibold text-[#7A5B44]">
                              · {formatCm(ck.input.waistCm)}
                            </span>
                          )}
                          {ck.isDuplicate && (
                            <span className="text-[10px] font-semibold text-[#9A5B22]">
                              Ya guardado
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#7A5B44]">
                          {buildShortDateEs(ck.input.date)} · {ck.sourceLabel}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {(preview.workouts.length > 0 || preview.checkins.length > 0) && (
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="flex-1 min-h-[46px] rounded-2xl bg-[#F6EDE0] text-[#4A2E1B] text-sm font-semibold cursor-pointer"
              >
                No guardar
              </button>
              <button
                type="button"
                disabled={importing || busy || totalSelectedCount === 0}
                onClick={() => void handleSaveSelected()}
                className="flex-[1.5] min-h-[46px] rounded-2xl bg-[#3C6E29] hover:bg-[#315B21] disabled:opacity-50 text-[#FFFDF7] text-sm font-display font-bold cursor-pointer"
              >
                {importing
                  ? 'Guardando…'
                  : `Guardar (${totalSelectedCount})`}
              </button>
            </div>
          )}
        </section>
      )}

      {/* Export / Send To Calendar & Spreadsheets */}
      <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 divide-y divide-[#4A2E1B]/8 overflow-hidden">
        <div className="px-4 py-3">
          <h3 className="font-display text-sm font-bold text-[#4A2E1B]">
            Exportar lo que ya guardaste
          </h3>
          <p className="text-xs text-[#7A5B44]">
            Llevá tus sesiones a Apple Calendario, Google Calendar, Excel/Numbers o guardá un respaldo.
          </p>
        </div>

        <button
          type="button"
          disabled={workouts.length === 0}
          onClick={() => {
            triggerFileDownload(
              buildHealthIcs(workouts),
              `cuidado-personal-${today}.ics`,
              'text/calendar;charset=utf-8'
            );
            onNotify('Calendario .ics listo para abrir en tu celular.');
          }}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] disabled:opacity-45 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-2xl bg-[#FAD3CB]/60 text-[#7A2F22] flex items-center justify-center shrink-0">
            <CalendarPlus className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#4A2E1B]">
              Pasar sesiones al calendario (.ics)
            </div>
            <div className="text-xs text-[#7A5B44]">
              {workouts.length === 0
                ? 'Todavía no tenés sesiones guardadas'
                : `${workouts.length} ${workouts.length === 1 ? 'sesión lista' : 'sesiones listas'} para Apple Calendario / Google Calendar`}
            </div>
          </div>
          <Download className="w-4 h-4 text-[#7A5B44] shrink-0" />
        </button>

        <button
          type="button"
          disabled={workouts.length === 0}
          onClick={() => {
            triggerFileDownload(
              buildHealthWorkoutsCsv(workouts),
              `sesiones-cuidado-personal-${today}.csv`,
              'text/csv;charset=utf-8'
            );
            onNotify('Planilla de sesiones descargada.');
          }}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] disabled:opacity-45 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-2xl bg-[#E8F2DF] text-[#3C6E29] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#4A2E1B]">Descargar sesiones (.csv)</div>
            <div className="text-xs text-[#7A5B44]">Para Excel, Numbers o Google Sheets</div>
          </div>
          <Download className="w-4 h-4 text-[#7A5B44] shrink-0" />
        </button>

        <button
          type="button"
          disabled={checkins.length === 0}
          onClick={() => {
            triggerFileDownload(
              buildHealthCheckinsCsv(checkins),
              `peso-medidas-${today}.csv`,
              'text/csv;charset=utf-8'
            );
            onNotify('Planilla de peso y medidas descargada.');
          }}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] disabled:opacity-45 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-2xl bg-[#FCE79C]/75 text-[#6F4E12] flex items-center justify-center shrink-0">
            <FileSpreadsheet className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#4A2E1B]">
              Descargar peso y medidas (.csv)
            </div>
            <div className="text-xs text-[#7A5B44]">
              {checkins.length === 0
                ? 'Todavía no cargaste controles'
                : `${checkins.length} ${checkins.length === 1 ? 'control guardado' : 'controles guardados'}`}
            </div>
          </div>
          <Download className="w-4 h-4 text-[#7A5B44] shrink-0" />
        </button>

        <button
          type="button"
          disabled={workouts.length === 0 && checkins.length === 0 && !profile}
          onClick={() => {
            triggerFileDownload(
              buildHealthJsonBackup(workouts, checkins, profile),
              `respaldo-cuidado-personal-${today}.json`,
              'application/json;charset=utf-8'
            );
            onNotify('Respaldo completo descargado.');
          }}
          className="w-full px-4 py-3.5 flex items-center gap-3.5 hover:bg-[#FBF5E6] disabled:opacity-45 transition-colors cursor-pointer text-left"
        >
          <span className="w-10 h-10 rounded-2xl bg-[#EEE9F9] text-[#5B498B] flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-[#4A2E1B]">
              Respaldo completo (.json)
            </div>
            <div className="text-xs text-[#7A5B44]">
              Sesiones, peso, medidas y plan listos para restaurar
            </div>
          </div>
          <Download className="w-4 h-4 text-[#7A5B44] shrink-0" />
        </button>
      </section>

      {/* Step-by-Step Guide for iOS & Android */}
      <section className="rounded-[26px] bg-[#FFFDF7] border border-[#4A2E1B]/12 p-4 sm:p-5 space-y-3">
        <h3 className="font-display text-sm font-bold text-[#4A2E1B]">
          Cómo traer tus datos desde tu celular
        </h3>

        <div className="rounded-2xl bg-[#EFE6D5] p-1 grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => setPlatformTab('ios')}
            className={`min-h-[38px] rounded-xl text-xs font-display font-bold cursor-pointer transition-all ${
              platformTab === 'ios'
                ? 'bg-[#FFFDF7] text-[#4A2E1B] shadow-[0_1px_3px_rgba(74,46,27,0.12)]'
                : 'text-[#7A5B44]'
            }`}
          >
            iPhone (iOS)
          </button>
          <button
            type="button"
            onClick={() => setPlatformTab('android')}
            className={`min-h-[38px] rounded-xl text-xs font-display font-bold cursor-pointer transition-all ${
              platformTab === 'android'
                ? 'bg-[#FFFDF7] text-[#4A2E1B] shadow-[0_1px_3px_rgba(74,46,27,0.12)]'
                : 'text-[#7A5B44]'
            }`}
          >
            Android
          </button>
        </div>

        {platformTab === 'ios' ? (
          <div className="space-y-3 text-xs text-[#5E422C] leading-relaxed">
            <div>
              <p className="font-bold text-[#4A2E1B]">1. Apple Salud (exportar todo)</p>
              <p>
                Abrí la app <strong>Salud</strong> → tocá tu foto arriba a la derecha →{' '}
                <strong>Exportar todos los datos de salud</strong>. Guardalo en Archivos, descomprimilo y subí{' '}
                <strong>export.xml</strong> acá arriba (trae gym, correr, yoga, meditación, peso, cintura y pasos).
              </p>
            </div>
            <div>
              <p className="font-bold text-[#4A2E1B]">2. Strava, Garmin o Nike Run Club</p>
              <p>
                Exportá tu carrera o caminata en formato <strong>.gpx</strong> o <strong>.tcx</strong> y subila arriba: calcula km, duración y ritmo automáticamente.
              </p>
            </div>
            <div className="rounded-2xl bg-[#FBF5E6] border border-[#4A2E1B]/12 p-3 space-y-2">
              <p className="font-bold text-[#4A2E1B]">
                3. Enlace rápido para iPhone Atajos (Shortcuts)
              </p>
              <p>
                En la app <strong>Atajos</strong> podés leer tus entrenos, pasos o peso de Apple Salud y usar la acción{' '}
                <strong>Abrir URL</strong> con este formato. La app se abre precargada para que elijas si guardar o no:
              </p>
              <div className="rounded-xl bg-[#FFFDF7] border border-[#4A2E1B]/10 px-2.5 py-2 text-[11px] font-mono break-all text-[#4A2E1B]">
                {shortcutUrl}
              </div>
              <button
                type="button"
                onClick={() => void handleCopyShortcut()}
                className="min-h-[38px] px-3.5 rounded-xl bg-[#4A2E1B] text-[#FFFDF7] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedShortcut ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copiar enlace modelo</span>
                  </>
                )}
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3 text-xs text-[#5E422C] leading-relaxed">
            <div>
              <p className="font-bold text-[#4A2E1B]">1. Google Fit / Health Connect / Samsung Health</p>
              <p>
                Desde <strong>Google Takeout</strong> (Fit) o desde la configuración de exportación de{' '}
                <strong>Samsung Health / Zepp / Huawei Health</strong>, descargá tu archivo{' '}
                <strong>.csv</strong> o <strong>.json</strong> y subilo acá arriba.
              </p>
            </div>
            <div>
              <p className="font-bold text-[#4A2E1B]">2. Podómetro y apps de correr</p>
              <p>
                Si tu podómetro o app de running (Strava, Adidas Running, Garmin, Polar) exporta{' '}
                <strong>.gpx</strong>, <strong>.tcx</strong> o <strong>.csv</strong> con fecha, actividad, minutos, km o pasos, se carga y revisa antes de guardar.
              </p>
            </div>
            <div>
              <p className="font-bold text-[#4A2E1B]">3. Google Calendar en 1 toque</p>
              <p>
                Tocá <strong>Pasar sesiones al calendario (.ics)</strong> arriba para importar tus entrenos guardados a Google Calendar en tu Android.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
