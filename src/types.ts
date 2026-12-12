export type CurrencyCode = 'ARS' | 'USD' | 'EUR';

export type SectionId =
  | 'inicio'
  | 'asistente'
  | 'movimientos'
  | 'facturacion'
  | 'metas'
  | 'presupuesto'
  | 'historial'
  | 'crecimiento'
  | 'configuracion';

export type TransactionType = 'income' | 'expense';

export type GoalIllustrationKey =
  | 'vacaciones'
  | 'mudarme_sola'
  | 'jubilacion'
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
  };
  costOfLiving: {
    cbtAdultArs: number;
    cbaAdultArs: number;
    cbtFamilyArs: number;
    periodLabel: string;
    source: string;
  };
  retirement: {
    femaleAge: number;
    maleAge: number;
    requiredYears: number;
    puamAge: number;
    minPensionArs: number;
    bonusArs: number;
    totalMinPensionArs: number;
    periodLabel: string;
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
  crearMeta: '/assets/illustrations/crear_meta.png',
  vacaciones: '/assets/illustrations/vacaciones.png',
  mudarmeSola: '/assets/illustrations/mudarme_sola.png',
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
  { key: 'autoregalo', label: 'Autoregalo', src: ILLUSTRATIONS.autoregalo },
  { key: 'cumpleanos', label: 'Cumpleaños', src: ILLUSTRATIONS.cumpleanos },
  { key: 'crear_meta', label: 'Proyecto / Meta', src: ILLUSTRATIONS.crearMeta },
  { key: 'metas', label: 'Frasco de ahorros', src: ILLUSTRATIONS.metas },
];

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
