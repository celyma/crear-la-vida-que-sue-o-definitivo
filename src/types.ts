export type CurrencyCode = 'ARS' | 'USD' | 'EUR';

export type SectionId =
  | 'inicio'
  | 'asistente'
  | 'movimientos'
  | 'metas'
  | 'presupuesto'
  | 'historial'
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

export interface UserSettings {
  ownerId: string;
  defaultCurrency: CurrencyCode;
  displayName: string;
  showConvertedTotals: boolean;
  monthlyBudgetAlertPct: number;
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
} as const;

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
