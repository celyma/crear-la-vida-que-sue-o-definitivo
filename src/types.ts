export type CurrencyCode = 'ARS' | 'USD' | 'EUR';

export type SectionId =
  | 'inicio'
  | 'agenda'
  | 'avisos'
  | 'asistente'
  | 'movimientos'
  | 'facturacion'
  | 'metas'
  | 'proyeccion'
  | 'presupuesto'
  | 'historial'
  | 'crecimiento'
  | 'fitness'
  | 'configuracion';

export type TransactionType = 'income' | 'expense';

export type GoalIllustrationKey =
  | 'vacaciones'
  | 'mudarme_sola'
  | 'jubilacion'
  | 'gym'
  | 'feriados'
  | 'autoregalo'
  | 'cumpleanos'
  | 'crear_meta'
  | 'metas';

export type SaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface Transaction {
  id: string;
  ownerId: string;
  type: TransactionType;
  description: string;
  amount: number;
  currency: CurrencyCode;
  category: string;
  date: string; // YYYY-MM-DD
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Budget {
  id: string;
  ownerId: string;
  name: string;
  scope: 'general' | 'category';
  category: string;
  limitAmount: number;
  currency: CurrencyCode;
  period: string; // YYYY-MM
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Goal {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  targetAmount: number;
  savedAmount: number;
  currency: CurrencyCode;
  targetDate: string; // YYYY-MM-DD or ''
  illustration: GoalIllustrationKey;
  status: 'active' | 'completed';
  completedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GoalContribution {
  id: string;
  ownerId: string;
  goalId: string;
  goalName: string;
  amount: number;
  currency: CurrencyCode;
  date: string; // YYYY-MM-DD
  note: string;
  createdAt?: unknown;
}

export type PilatesWorkMode = 'studio' | 'freelance' | 'none';

export type InvoiceVoucherType =
  | 'Factura C'
  | 'Factura B'
  | 'Factura A'
  | 'Factura E'
  | 'Recibo'
  | 'Otro';

export interface Invoice {
  id: string;
  ownerId: string;
  activity: string;
  pilatesMode: PilatesWorkMode;
  studioOrClient: string;
  voucherType: InvoiceVoucherType;
  invoiceNumber: string;
  amount: number;
  currency: CurrencyCode;
  date: string; // YYYY-MM-DD
  period: string; // YYYY-MM
  year: string; // YYYY
  description: string;
  fileName: string;
  fileMimeType: string;
  fileSize: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserSettings {
  ownerId: string;
  defaultCurrency: CurrencyCode;
  displayName: string;
  showConvertedTotals: boolean;
  monthlyBudgetAlertPct: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserServiceRates {
  ownerId: string;
  pilatesPresencialAmount: number;
  pilatesPresencialCurrency: CurrencyCode;
  pilatesOnlineAmount: number;
  pilatesOnlineCurrency: CurrencyCode;
  coachingOnlineAmount: number;
  coachingOnlineCurrency: CurrencyCode;
  ratesUpdatedAt: string; // YYYY-MM-DD or ''
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ServicePlanType = 'secretaria_async';

export interface ServicePlanRate {
  id: string;
  ownerId: string;
  serviceType: ServicePlanType;
  name: string;
  hoursPerMonth: number;
  amount: number;
  currency: CurrencyCode;
  rateUpdatedAt: string; // YYYY-MM-DD or ''
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PaymentReminder {
  id: string;
  ownerId: string;
  name: string;
  category: string;
  dueDay: number; // 1..31
  advanceDays: number; // 1..20
  requiresInvoiceCheck: boolean;
  expectedAmount: number; // 0 = auto-estimate from last payment
  currency: CurrencyCode;
  enabled: boolean;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AlertStateStatus = 'done' | 'dismissed' | 'snoozed';

export interface AlertState {
  id: string;
  ownerId: string;
  alertKey: string;
  status: AlertStateStatus;
  snoozeUntilMs: number;
  period: string; // YYYY-MM
  updatedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type AutomationStreamType =
  | 'finanzas_personales'
  | 'pilates_estudio'
  | 'pilates_freelance_online'
  | 'secretaria_async'
  | 'membresias_web'
  | 'productos_digitales_web';

export type AutomationRuleKind =
  | 'recurring_income'
  | 'recurring_expense'
  | 'auto_allocate'
  | 'web_tracker';

export type AutomationCadence = 'monthly' | 'weekly' | 'biweekly' | 'per_sale';

export interface AutomationRule {
  id: string;
  ownerId: string;
  name: string;
  streamType: AutomationStreamType;
  platformOrClient: string; // Estudio, clienta o dominio/nombre de la web propia
  kind: AutomationRuleKind;
  category: string;
  amount: number;
  currency: CurrencyCode;
  cadence: AutomationCadence;
  dueDay: number; // 1..31
  allocateGoalId: string;
  allocateGoalName: string;
  allocatePct: number; // 0..100
  requiresInvoice: boolean;
  enabled: boolean;
  lastAppliedPeriod: string; // YYYY-MM or ''
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const AUTOMATION_STREAM_OPTIONS: {
  id: AutomationStreamType;
  label: string;
  shortLabel: string;
  defaultCategory: string;
  defaultKind: AutomationRuleKind;
  platformPlaceholder: string;
  helperText: string;
}[] = [
  {
    id: 'finanzas_personales',
    label: 'Finanzas personales',
    shortLabel: 'Personales',
    defaultCategory: 'Hogar y servicios',
    defaultKind: 'recurring_expense',
    platformPlaceholder: 'Ej: Alquiler, ahorro automático, frasquito MP',
    helperText: 'Gastos fijos, reserva de impuestos o reparto automático a tus metas.',
  },
  {
    id: 'pilates_estudio',
    label: 'Pilates presencial (estudio)',
    shortLabel: 'Pilates estudio',
    defaultCategory: 'Profesora de Pilates',
    defaultKind: 'recurring_income',
    platformPlaceholder: 'Ej: Estudio Alma, Estudio Centro',
    helperText: 'Liquidación mensual o quincenal por clases dadas en cada estudio.',
  },
  {
    id: 'pilates_freelance_online',
    label: 'Pilates freelance online',
    shortLabel: 'Pilates online',
    defaultCategory: 'Profesora de Pilates',
    defaultKind: 'recurring_income',
    platformPlaceholder: 'Ej: Alumnas online, Pack mensual 1:1',
    helperText: 'Clases virtuales freelance en pesos, dólares o euros con cierre automático.',
  },
  {
    id: 'secretaria_async',
    label: 'Planes asincrónicos (Secretaria virtual)',
    shortLabel: 'Secretaria async',
    defaultCategory: 'Secretaria virtual',
    defaultKind: 'recurring_income',
    platformPlaceholder: 'Ej: Clienta / Plan 10 hs asincrónico',
    helperText: 'Abonos mensuales de Secretaría virtual asincrónica y control de factura.',
  },
  {
    id: 'membresias_web',
    label: 'Membresías de mis webs',
    shortLabel: 'Membresías webs',
    defaultCategory: 'Membresías web',
    defaultKind: 'recurring_income',
    platformPlaceholder: 'Ej: miwebpilates.com, Comunidad Club',
    helperText: 'Ingresos recurrentes mensuales (MRR) separados por cada sitio web tuyo.',
  },
  {
    id: 'productos_digitales_web',
    label: 'Productos digitales de mis webs',
    shortLabel: 'Digitales webs',
    defaultCategory: 'Productos digitales',
    defaultKind: 'web_tracker',
    platformPlaceholder: 'Ej: tienda.miweb.com, Hotmart / Tiendup',
    helperText: 'Cierre de ventas de cursos, guías y plantillas por cada web propia.',
  },
];

export interface UserSecurity {
  ownerId: string;
  pinEnabled: boolean;
  pinHash: string;
  pinSalt: string;
  pinUpdatedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExchangeRatesData {
  base: 'USD';
  rates: Record<CurrencyCode, number>;
  source: string;
  updatedAt: string;
  oficialCompra?: number;
  oficialVenta?: number;
  mepVenta?: number;
  blueVenta?: number;
  eurVenta?: number;
  liveSources?: string[];
}

export interface MonotributoScaleEntry {
  code: 'A' | 'B' | 'C';
  annualCapArs: number;
  monthlyAvgCapArs: number;
  integratedTaxServicesArs: number;
  integratedTaxGoodsArs: number;
  sipaArs: number;
  obraSocialArs: number;
  totalServicesArs: number;
  totalGoodsArs: number;
}

export interface ArgentinaBenchmarksData {
  fetchedAt: string;
  liveSourcesUsed: string[];
  monotributo: {
    vigencia: string;
    source: string;
    isLive: boolean;
    scales: Record<'A' | 'B' | 'C', MonotributoScaleEntry>;
  };
  inflation: {
    monthlyPct: number;
    monthlyPeriod: string;
    interannualPct: number;
    interannualPeriod: string;
    recentMonths?: { period: string; pct: number }[];
    source: string;
    isLive: boolean;
  };
  comercio: {
    agreement: string;
    category: string;
    fullTimeGrossArs: number;
    partTimeGrossArs: number;
    periodLabel: string;
    isLive?: boolean;
  };
  costOfLiving: {
    cbtAdultArs: number;
    cbaAdultArs: number;
    cbtFamilyArs: number;
    periodLabel: string;
    source: string;
    isLive?: boolean;
  };
  retirement: {
    femaleAge: number;
    maleAge: number;
    requiredYears: number;
    puamAge: number;
    minPensionArs: number;
    bonusArs: number;
    totalMinPensionArs: number;
    puamArs?: number;
    moratoriaStatus?: string;
    officialSources?: string[];
    periodLabel: string;
    isLive?: boolean;
  };
  marketHourlyRatesArs: {
    secretariaRemota: {
      min: number;
      max: number;
      usdMin?: number;
      usdMid?: number;
      usdMax?: number;
      source?: string;
    };
    pilatesPresencial: {
      min: number;
      max: number;
      commissionRange: string;
      source?: string;
    };
    pilatesOnline: {
      min: number;
      max: number;
      usdMin?: number;
      usdMax?: number;
      source?: string;
    };
    coachingOnline?: {
      min: number;
      max: number;
      usdMin?: number;
      usdMid?: number;
      usdMax?: number;
      source?: string;
    };
  };
  realEstateGbaNorte?: {
    periodLabel: string;
    monoambienteRentArs?: number;
    dosAmbientesRentArs?: number;
    tresAmbientesRentArs?: number;
    saleUsdPerM2?: number;
    iclSummary?: string;
    zonesSummary?: string;
    sources?: string[];
    source: string;
    isLive?: boolean;
  };
}

export const CURRENCIES: { code: CurrencyCode; label: string; symbol: string }[] = [
  { code: 'ARS', label: 'Pesos argentinos', symbol: '$' },
  { code: 'USD', label: 'Dólares estadounidenses', symbol: 'US$' },
  { code: 'EUR', label: 'Euros', symbol: '€' },
];

export const EXPENSE_CATEGORIES = [
  'Alimentación',
  'Café y salidas',
  'Supermercado',
  'Hogar y servicios',
  'Wifi',
  'Monotributo',
  'Papá',
  'Transporte',
  'Salud y bienestar',
  'Ropa y compras',
  'Educación',
  'Ocio y viajes',
  'Otros gastos',
];

export const INCOME_CATEGORIES = [
  'Profesora de Pilates',
  'Secretaria virtual',
  'Membresías web',
  'Productos digitales',
  'Sueldo',
  'Honorarios / Freelance',
  'Ventas',
  'Reembolsos',
  'Regalos / Bonos',
  'Otros ingresos',
];

export const ILLUSTRATIONS = {
  inicio: '/assets/illustrations/inicio.png',
  resumen: '/assets/illustrations/resumen.png',
  presupuesto: '/assets/illustrations/presupuesto.png',
  movimientos: '/assets/illustrations/movimientos.png',
  metas: '/assets/illustrations/metas.png',
  historial: '/assets/illustrations/historial.png',
  configuracion: '/assets/illustrations/configuracion.png',
  agregarGasto: '/assets/illustrations/agregar_gasto.png',
  agregarIngreso: '/assets/illustrations/agregar_ingreso.png',
  agregarAhorro: '/assets/illustrations/agregar_ahorro.png',
  crearMeta: '/assets/aistudio/IMG_2674_999c8ead.png',
  vacaciones: '/assets/illustrations/vacaciones.png',
  mudarmeSola: '/assets/aistudio/IMG_2672_c54aa60a.png',
  jubilacion: '/assets/illustrations/jubilacion.png',
  autoregalo: '/assets/illustrations/autoregalo.png',
  cumpleanos: '/assets/illustrations/cumpleanos.png',
  estadoVacio: '/assets/illustrations/estado_vacio.png',
  exito: '/assets/illustrations/exito.png',
  estrella: '/assets/illustrations/estrella.png',
  profePilates: '/assets/aistudio/profe_de_pilates_5e8d11b2.jpg',
  secretariaVirtual: '/assets/aistudio/image_2513e27a_f8196d28.jpg',
  facturacion: '/assets/aistudio/facturacion.jpg',
  crecimiento: '/assets/aistudio/image_4c37d70e_2ef3a13d.jpg',
  contadoraAvatar: '/assets/aistudio/image_731ad1e9_0f5f3455.jpg',
  avisos: '/assets/aistudio/avisos_campanita.jpg',
  gym: '/assets/aistudio/gym_70b672b2.jpg',
  cuidadoPersonal: '/assets/aistudio/IMG_2700_f5a88d45.png',
  feriados: '/assets/aistudio/image_23a6b9f5_bc38d889.jpg',
  findes: '/assets/aistudio/findes_4a249e2e.jfif',
  fondoEmergencia: '/assets/aistudio/fondo_de_emergencia_11aec5a2.jfif',
  aguinaldo: '/assets/aistudio/aguinaldo_ab42f265.jfif',
  wifi: '/assets/aistudio/IMG_2675_60e12cd0.png',
  descanso: '/assets/aistudio/image_3384e1b3_f308bef9.jpg',
  meditacion: '/assets/aistudio/meditacion.jpg',
  yoga: '/assets/aistudio/yoga.jpg',
  agenda: '/assets/aistudio/agenda_icono.jpg',
  agendaEvento: '/assets/aistudio/agenda_evento.jpg',
  agendaTarea: '/assets/aistudio/agenda_tarea.jpg',
  agendaReunion: '/assets/aistudio/agenda_reunion.jpg',
  agendaCompras: '/assets/aistudio/agenda_compras.jpg',
  agendaSalud: '/assets/aistudio/agenda_salud.jpg',
  agendaCasa: '/assets/aistudio/agenda_casa.jpg',
  agendaProyecto: '/assets/aistudio/agenda_proyecto.jpg',
  agendaNavidad: '/assets/aistudio/image_8c673bb_bd93f66e.jpg',
  agendaAnoNuevo: '/assets/aistudio/agenda_ano_nuevo.jpg',
  agendaMiCumpleanos: '/assets/aistudio/image_1ab3ee10_66782e02.jpg',
  agendaPascuas: '/assets/aistudio/agenda_pascuas.jpg',
  agendaDiaTrabajador: '/assets/aistudio/agenda_dia_trabajador.jpg',
  agendaDiaPadre: '/assets/aistudio/agenda_dia_padre.jpg',
  agendaDiaMadre: '/assets/aistudio/agenda_dia_madre.jpg',
  agendaDiaAmigo: '/assets/aistudio/agenda_dia_amigo.jpg',
  agendaDiaNinez: '/assets/aistudio/agenda_dia_ninez.jpg',
  agendaPrimavera: '/assets/aistudio/agenda_primavera.jpg',
  agendaReemplazo: '/assets/aistudio/agenda_reemplazo.jpg',
  agendaEntrevista: '/assets/aistudio/agenda_entrevista.jpg',
  agendaMeet: '/assets/aistudio/agenda_meet.jpg',
  agendaCancelacion: '/assets/aistudio/agenda_cancelacion.jpg',
  agendaNoTrabajo: '/assets/aistudio/IMG_2666_c1af9564.png',
  agendaPilatesPresencial: '/assets/aistudio/IMG_2701_e53c8540.png',
  agendaPilatesOnline: '/assets/aistudio/pilates_online.jpg',
} as const;

export const INVOICE_ACTIVITIES = [
  'Profesora de Pilates',
  'Secretaria virtual',
  'Membresías web',
  'Productos digitales',
  'Otros ingresos',
] as const;

export const INVOICE_VOUCHER_TYPES: InvoiceVoucherType[] = [
  'Factura C',
  'Factura E',
  'Factura B',
  'Factura A',
  'Recibo',
  'Otro',
];

export const INCOME_CATEGORY_ICONS: Record<string, string> = {
  'Profesora de Pilates': ILLUSTRATIONS.profePilates,
  'Secretaria virtual': ILLUSTRATIONS.secretariaVirtual,
};

export const EXPENSE_CATEGORY_ICONS: Record<string, string> = {
  Wifi: ILLUSTRATIONS.wifi,
};

export function hasCustomTransactionIcon(type: TransactionType, category?: string): boolean {
  return type === 'income' && Boolean(category && INCOME_CATEGORY_ICONS[category]);
}

export function getTransactionIconSrc(type: TransactionType, category?: string): string {
  if (type === 'income') {
    if (category && INCOME_CATEGORY_ICONS[category]) {
      return INCOME_CATEGORY_ICONS[category];
    }
    return ILLUSTRATIONS.agregarIngreso;
  }
  if (category && EXPENSE_CATEGORY_ICONS[category]) {
    return EXPENSE_CATEGORY_ICONS[category];
  }
  return ILLUSTRATIONS.agregarGasto;
}

export const GOAL_ILLUSTRATION_OPTIONS: {
  key: GoalIllustrationKey;
  label: string;
  src: string;
}[] = [
  { key: 'vacaciones', label: 'Vacaciones', src: ILLUSTRATIONS.vacaciones },
  { key: 'mudarme_sola', label: 'Mudarme sola', src: ILLUSTRATIONS.mudarmeSola },
  { key: 'jubilacion', label: 'Jubilación', src: ILLUSTRATIONS.jubilacion },
  { key: 'gym', label: 'Gym', src: ILLUSTRATIONS.gym },
  { key: 'feriados', label: 'Feriados', src: ILLUSTRATIONS.feriados },
  { key: 'autoregalo', label: 'Autoregalo', src: ILLUSTRATIONS.autoregalo },
  { key: 'cumpleanos', label: 'Cumpleaños', src: ILLUSTRATIONS.cumpleanos },
  { key: 'crear_meta', label: 'Proyecto / Meta', src: ILLUSTRATIONS.crearMeta },
  { key: 'metas', label: 'Frasco de ahorros', src: ILLUSTRATIONS.metas },
];

export function resolveGoalIllustrationKey(
  goal: Pick<Goal, 'name' | 'description' | 'illustration'>
): GoalIllustrationKey {
  if (goal.illustration === 'gym') return 'gym';
  if (goal.illustration === 'feriados') return 'feriados';
  const text = `${goal.name || ''} ${goal.description || ''}`;
  if (
    /\bferiad\w*\b/i.test(text) &&
    (goal.illustration === 'autoregalo' ||
      goal.illustration === 'metas' ||
      goal.illustration === 'crear_meta')
  ) {
    return 'feriados';
  }
  if (
    /\b(gym|gimnasio)\b/i.test(text) &&
    (goal.illustration === 'autoregalo' ||
      goal.illustration === 'metas' ||
      goal.illustration === 'crear_meta')
  ) {
    return 'gym';
  }
  return goal.illustration;
}

export function resolveGoalIllustrationSrc(
  goal: Pick<Goal, 'name' | 'description' | 'illustration'>
): string {
  const key = resolveGoalIllustrationKey(goal);
  const text = `${goal.name || ''} ${goal.description || ''}`;
  if (
    /\b(findes?|fines?\s+de\s+semana)\b/i.test(text) &&
    (key === 'autoregalo' || key === 'metas' || key === 'crear_meta')
  ) {
    return ILLUSTRATIONS.findes;
  }
  if (
    /\b(emergencias?|fondo\s+de\s+emergencia|colch[oó]n)\b/i.test(text) &&
    (key === 'metas' || key === 'crear_meta' || key === 'autoregalo')
  ) {
    return ILLUSTRATIONS.fondoEmergencia;
  }
  if (
    /\baguinaldo\b/i.test(text) &&
    (key === 'metas' || key === 'crear_meta' || key === 'autoregalo')
  ) {
    return ILLUSTRATIONS.aguinaldo;
  }
  if (
    /\b(wifi|wi-fi|internet)\b/i.test(text) &&
    (key === 'metas' || key === 'crear_meta' || key === 'autoregalo')
  ) {
    return ILLUSTRATIONS.wifi;
  }
  return GOAL_ILLUSTRATION_OPTIONS.find((o) => o.key === key)?.src || ILLUSTRATIONS.metas;
}

export interface ParsedGoalMeta {
  isMercadoPago: boolean;
  isFlexibleTarget: boolean;
  cleanDescription: string;
}

export function parseGoalMeta(description: string): ParsedGoalMeta {
  const raw = (description || '').trim();
  let isMercadoPago = false;
  let isFlexibleTarget = false;
  let clean = raw;

  if (clean.startsWith('[MP-LIBRE]')) {
    isMercadoPago = true;
    isFlexibleTarget = true;
    clean = clean.slice('[MP-LIBRE]'.length).trim();
  } else if (clean.startsWith('[MP]')) {
    isMercadoPago = true;
    clean = clean.slice('[MP]'.length).trim();
  } else if (clean.startsWith('[LIBRE]')) {
    isFlexibleTarget = true;
    clean = clean.slice('[LIBRE]'.length).trim();
  }

  if (clean.toLowerCase().includes('mercado pago')) {
    isMercadoPago = true;
  }

  return {
    isMercadoPago,
    isFlexibleTarget,
    cleanDescription: clean,
  };
}

export function buildGoalDescription(
  cleanDescription: string,
  opts: { isMercadoPago?: boolean; isFlexibleTarget?: boolean }
): string {
  const clean = cleanDescription.trim();
  const prefix =
    opts.isMercadoPago && opts.isFlexibleTarget
      ? '[MP-LIBRE] '
      : opts.isMercadoPago
      ? '[MP] '
      : opts.isFlexibleTarget
      ? '[LIBRE] '
      : '';
  return `${prefix}${clean}`.trim().slice(0, 300);
}

export type ClaraMemoryCategory =
  | 'personal'
  | 'negocio'
  | 'finanzas'
  | 'agenda'
  | 'preferencia'
  | 'otro';

export interface ClaraMemory {
  id: string;
  ownerId: string;
  factKey: string;
  category: ClaraMemoryCategory;
  topic: string;
  content: string;
  sourceSnippet: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClaraMemoryDraft {
  factKey: string;
  category: ClaraMemoryCategory;
  topic: string;
  content: string;
  sourceSnippet?: string;
  active?: boolean;
}

export type ClaraMessageChannel = 'floating' | 'asistente';

export interface ClaraMessage {
  id: string;
  ownerId: string;
  sender: 'user' | 'assistant';
  text: string;
  channel: ClaraMessageChannel;
  period: string;
  viaVoice: boolean;
  actionSummary: string;
  createdAtMs: number;
  createdAt?: unknown;
}

export type ClaraDataActionType =
  | 'create_transaction'
  | 'update_transaction'
  | 'delete_transaction'
  | 'update_service_rates'
  | 'create_service_plan'
  | 'update_service_plan'
  | 'delete_service_plan'
  | 'create_goal'
  | 'update_goal'
  | 'delete_goal'
  | 'contribute_goal'
  | 'create_budget'
  | 'update_budget'
  | 'delete_budget'
  | 'create_invoice'
  | 'update_invoice'
  | 'set_invoice_collection_status'
  | 'delete_invoice'
  | 'create_reminder'
  | 'update_reminder'
  | 'delete_reminder'
  | 'create_automation_rule'
  | 'update_automation_rule'
  | 'delete_automation_rule'
  | 'execute_pending_automations'
  | 'update_settings'
  | 'create_agenda_item'
  | 'update_agenda_item'
  | 'toggle_agenda_item'
  | 'delete_agenda_item';

export type AgendaItemKind = 'event' | 'task' | 'reminder' | 'note';
export type AgendaCategory =
  | 'trabajo'
  | 'pilates_presencial'
  | 'pilates_online'
  | 'franco'
  | 'personal'
  | 'bienestar'
  | 'proyectos'
  | 'feriado'
  | 'reemplazo'
  | 'navidad'
  | 'ano_nuevo'
  | 'pascuas'
  | 'dia_trabajador'
  | 'dia_padre'
  | 'dia_madre'
  | 'dia_amigo'
  | 'dia_ninez'
  | 'primavera'
  | 'cumpleanos'
  | 'medico'
  | 'entrevista'
  | 'meet'
  | 'cancelacion'
  | 'pago';
export type AgendaPriority = 'alta' | 'media' | 'baja';
export type AgendaRecurrence = 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly';
export type AgendaSource = 'local' | 'google_calendar' | 'google_tasks' | 'clara';
export type AgendaSyncState = 'synced' | 'pending_push' | 'pending_delete';

export interface AgendaItem {
  id: string;
  ownerId: string;
  kind: AgendaItemKind;
  title: string;
  description: string;
  category: AgendaCategory;
  priority: AgendaPriority;
  date: string; // '' or YYYY-MM-DD
  startTime: string; // '' or HH:mm
  endTime: string; // '' or HH:mm
  completed: boolean;
  recurrence: AgendaRecurrence;
  source: AgendaSource;
  externalId: string;
  externalCalendarId: string;
  syncState: AgendaSyncState;
  location: string;
  parentTaskId: string;
  completedAt: string;
  updatedAtMs: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const AGENDA_CATEGORIES: {
  id: AgendaCategory;
  label: string;
  bg: string;
  text: string;
  icon: string;
}[] = [
  { id: 'trabajo', label: 'Trabajo remoto', bg: 'bg-[#FCE79C]', text: 'text-[#4A2E1B]', icon: ILLUSTRATIONS.agendaReunion },
  { id: 'pilates_presencial', label: 'Pilates presencial', bg: 'bg-[#EFE9F9]', text: 'text-[#5B498B]', icon: ILLUSTRATIONS.agendaPilatesPresencial },
  { id: 'pilates_online', label: 'Pilates online', bg: 'bg-[#EAE4F7]', text: 'text-[#4D3B7D]', icon: ILLUSTRATIONS.agendaPilatesOnline },
  { id: 'franco', label: 'No trabajo', bg: 'bg-[#F8EFE0]', text: 'text-[#6A4A2E]', icon: ILLUSTRATIONS.agendaNoTrabajo },
  { id: 'personal', label: 'Personal', bg: 'bg-[#FAD3CB]', text: 'text-[#7A2F22]', icon: ILLUSTRATIONS.agendaEvento },
  { id: 'bienestar', label: 'Bienestar', bg: 'bg-[#E8F2DF]', text: 'text-[#3C6E29]', icon: ILLUSTRATIONS.descanso },
  { id: 'proyectos', label: 'Proyectos', bg: 'bg-[#E3EEF7]', text: 'text-[#285075]', icon: ILLUSTRATIONS.agendaProyecto },
  { id: 'feriado', label: 'Feriado', bg: 'bg-[#FFF3CF]', text: 'text-[#7B4D00]', icon: ILLUSTRATIONS.feriados },
  { id: 'reemplazo', label: 'Reemplazo', bg: 'bg-[#FCEAD2]', text: 'text-[#7D4916]', icon: ILLUSTRATIONS.agendaReemplazo },
  { id: 'navidad', label: 'Navidad', bg: 'bg-[#E6F0DF]', text: 'text-[#2F5B22]', icon: ILLUSTRATIONS.agendaNavidad },
  { id: 'ano_nuevo', label: 'Año Nuevo', bg: 'bg-[#FFF2C9]', text: 'text-[#7A5400]', icon: ILLUSTRATIONS.agendaAnoNuevo },
  { id: 'pascuas', label: 'Pascuas', bg: 'bg-[#FBE4DF]', text: 'text-[#7E3A2B]', icon: ILLUSTRATIONS.agendaPascuas },
  { id: 'dia_trabajador', label: 'Trabajador', bg: 'bg-[#FFF0CC]', text: 'text-[#7A4F0A]', icon: ILLUSTRATIONS.agendaDiaTrabajador },
  { id: 'dia_padre', label: 'Día del Padre', bg: 'bg-[#E4EFE6]', text: 'text-[#2E5536]', icon: ILLUSTRATIONS.agendaDiaPadre },
  { id: 'dia_madre', label: 'Día de la Madre', bg: 'bg-[#FCE4DF]', text: 'text-[#84382B]', icon: ILLUSTRATIONS.agendaDiaMadre },
  { id: 'dia_amigo', label: 'Día del Amigo', bg: 'bg-[#F9E7DC]', text: 'text-[#7A3F26]', icon: ILLUSTRATIONS.agendaDiaAmigo },
  { id: 'dia_ninez', label: 'Día de la Niñez', bg: 'bg-[#FBF0D9]', text: 'text-[#6E4D16]', icon: ILLUSTRATIONS.agendaDiaNinez },
  { id: 'primavera', label: 'Primavera', bg: 'bg-[#FDEBD3]', text: 'text-[#7A4818]', icon: ILLUSTRATIONS.agendaPrimavera },
  { id: 'cumpleanos', label: 'Cumpleaños', bg: 'bg-[#FCE1E4]', text: 'text-[#7E2D40]', icon: ILLUSTRATIONS.cumpleanos },
  { id: 'medico', label: 'Médico', bg: 'bg-[#E6F2EF]', text: 'text-[#265B50]', icon: ILLUSTRATIONS.agendaSalud },
  { id: 'entrevista', label: 'Entrevista', bg: 'bg-[#E9E6F7]', text: 'text-[#453874]', icon: ILLUSTRATIONS.agendaEntrevista },
  { id: 'meet', label: 'Meet', bg: 'bg-[#E2EFE8]', text: 'text-[#245A41]', icon: ILLUSTRATIONS.agendaMeet },
  { id: 'cancelacion', label: 'Cancelación', bg: 'bg-[#F5E2DF]', text: 'text-[#8C3226]', icon: ILLUSTRATIONS.agendaCancelacion },
  { id: 'pago', label: 'Pago', bg: 'bg-[#F9EDCC]', text: 'text-[#6A4A0B]', icon: ILLUSTRATIONS.facturacion },
];

export const AGENDA_PRIORITIES: { id: AgendaPriority; label: string; badge: string }[] = [
  { id: 'alta', label: 'Alta', badge: 'bg-[#FAD3CB] text-[#A23220] border-[#C5422D]/40' },
  { id: 'media', label: 'Media', badge: 'bg-[#FCE79C] text-[#7B4D00] border-[#B8860B]/35' },
  { id: 'baja', label: 'Baja', badge: 'bg-[#E8F2DF] text-[#3C6E29] border-[#3C6E29]/30' },
];

export interface ClaraActionCard {
  id: string;
  operation: 'created' | 'updated' | 'toggled' | 'deleted';
  entityType: 'agenda_item';
  itemId: string;
  kind: AgendaItemKind;
  title: string;
  subtitle: string;
  category: AgendaCategory;
  priority: AgendaPriority;
  date: string;
  startTime: string;
  endTime: string;
  completed: boolean;
  previousSnapshot?: Omit<AgendaItem, 'createdAt' | 'updatedAt'>;
  undone?: boolean;
}

export interface ClaraDataAction {
  actionType: ClaraDataActionType;
  targetId?: string;
  targetName?: string;
  summaryLabel?: string;
  txType?: TransactionType;
  description?: string;
  amount?: number;
  currency?: CurrencyCode;
  category?: string;
  date?: string;
  notes?: string;
  pilatesPresencialAmount?: number;
  pilatesPresencialCurrency?: CurrencyCode;
  pilatesOnlineAmount?: number;
  pilatesOnlineCurrency?: CurrencyCode;
  coachingOnlineAmount?: number;
  coachingOnlineCurrency?: CurrencyCode;
  name?: string;
  hoursPerMonth?: number;
  targetAmount?: number;
  savedAmount?: number;
  targetDate?: string;
  isMercadoPago?: boolean;
  isFlexibleTarget?: boolean;
  scope?: 'general' | 'category';
  limitAmount?: number;
  period?: string;
  activity?: string;
  pilatesMode?: PilatesWorkMode;
  studioOrClient?: string;
  voucherType?: InvoiceVoucherType;
  invoiceNumber?: string;
  collected?: boolean;
  dueDay?: number;
  advanceDays?: number;
  requiresInvoiceCheck?: boolean;
  expectedAmount?: number;
  enabled?: boolean;
  streamType?: AutomationStreamType;
  platformOrClient?: string;
  ruleKind?: AutomationRuleKind;
  cadence?: AutomationCadence;
  allocateGoalId?: string;
  allocateGoalName?: string;
  allocatePct?: number;
  requiresInvoice?: boolean;
  displayName?: string;
  defaultCurrency?: CurrencyCode;
  monthlyBudgetAlertPct?: number;
  // Agenda / Task / Reminder / Note fields
  agendaKind?: AgendaItemKind;
  agendaTitle?: string;
  agendaDescription?: string;
  agendaCategory?: AgendaCategory;
  agendaPriority?: AgendaPriority;
  startTime?: string;
  endTime?: string;
  completed?: boolean;
  recurrence?: AgendaRecurrence;
  location?: string;
  parentTaskId?: string;
}

export type ProjectionTemplateType =
  | 'monoambiente'
  | 'jubilacion'
  | 'fondo_emergencia'
  | 'personalizada';

export type ProjectionIconKey =
  | 'monoambiente'
  | 'jubilacion'
  | 'fondo_emergencia'
  | 'viaje'
  | 'vivienda'
  | 'meta_custom';

export interface ProjectionGoal {
  id: string;
  ownerId: string;
  templateType: ProjectionTemplateType;
  iconKey: ProjectionIconKey;
  name: string;
  currency: 'ARS' | 'USD';
  targetAmount: number;
  savedAmount: number;
  annualReturnPct: number;
  analysisPeriodMonths: 0 | 3 | 6 | 12; // 0 = capacidad manual
  manualMonthlySavingsUsd: number;
  mepRateRef: number;
  detailsJson: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type FitnessActivityType =
  | 'gym'
  | 'correr'
  | 'yoga'
  | 'meditacion'
  | 'caminata'
  | 'pilates'
  | 'movilidad'
  | 'otro';

export type FitnessIntensity = 'suave' | 'moderada' | 'alta';
export type FitnessMood = 'cansada' | 'baja' | 'bien' | 'genial';
export type FitnessEnergyLevel = 'baja' | 'media' | 'alta';
export type FitnessSleepQuality = 'mal' | 'regular' | 'bien';

export interface FitnessWorkout {
  id: string;
  ownerId: string;
  activity: FitnessActivityType;
  title: string;
  date: string; // YYYY-MM-DD
  durationMin: number;
  distanceKm: number;
  paceMinPerKm: string; // '' or 'M:SS'
  caloriesEst: number;
  intensity: FitnessIntensity;
  energyMood: FitnessMood;
  exercisesText: string;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FitnessCheckin {
  id: string;
  ownerId: string;
  date: string; // YYYY-MM-DD
  weightKg: number;
  waistCm: number; // 0 if omitted
  abdomenCm: number; // 0 if omitted
  hipCm: number; // 0 if omitted
  energy: FitnessEnergyLevel;
  sleepQuality: FitnessSleepQuality;
  waterLiters: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FitnessProfile {
  ownerId: string;
  heightCm: number; // 0 if unset
  startWeightKg: number;
  goalWeightKg: number;
  startWaistCm: number;
  goalWaistCm: number;
  weeklyGymGoal: number;
  weeklyRunGoal: number;
  weeklyYogaGoal: number;
  weeklyMeditationGoal: number;
  dailyWaterGoalL: number;
  dailyStepsGoal: number;
  notes: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export const FITNESS_ACTIVITY_META: Record<
  FitnessActivityType,
  { label: string; shortLabel: string; bg: string; text: string; defaultTitle: string; defaultDuration: number }
> = {
  gym: {
    label: 'Gym / Fuerza',
    shortLabel: 'Gym',
    bg: 'bg-[#FAD3CB]',
    text: 'text-[#7A2F22]',
    defaultTitle: 'Gym fuerza',
    defaultDuration: 55,
  },
  correr: {
    label: 'Correr',
    shortLabel: 'Correr',
    bg: 'bg-[#E8F2DF]',
    text: 'text-[#3C6E29]',
    defaultTitle: 'Salida a correr',
    defaultDuration: 35,
  },
  yoga: {
    label: 'Yoga',
    shortLabel: 'Yoga',
    bg: 'bg-[#EAE4F7]',
    text: 'text-[#4E3A7A]',
    defaultTitle: 'Práctica de Yoga',
    defaultDuration: 45,
  },
  meditacion: {
    label: 'Meditación / Respiración',
    shortLabel: 'Meditar',
    bg: 'bg-[#E6F2EF]',
    text: 'text-[#245A50]',
    defaultTitle: 'Meditación guiada',
    defaultDuration: 15,
  },
  caminata: {
    label: 'Caminata activa',
    shortLabel: 'Caminar',
    bg: 'bg-[#FCE79C]',
    text: 'text-[#6A4A0B]',
    defaultTitle: 'Caminata activa',
    defaultDuration: 45,
  },
  pilates: {
    label: 'Pilates propio',
    shortLabel: 'Pilates',
    bg: 'bg-[#E3EEF7]',
    text: 'text-[#285075]',
    defaultTitle: 'Práctica de Pilates',
    defaultDuration: 50,
  },
  movilidad: {
    label: 'Movilidad / Elongación',
    shortLabel: 'Movilidad',
    bg: 'bg-[#F3EBF7]',
    text: 'text-[#5A3F6E]',
    defaultTitle: 'Movilidad y estiramiento',
    defaultDuration: 20,
  },
  otro: {
    label: 'Otro movimiento',
    shortLabel: 'Otro',
    bg: 'bg-[#F6EDE0]',
    text: 'text-[#5C3A21]',
    defaultTitle: 'Entrenamiento',
    defaultDuration: 30,
  },
};
