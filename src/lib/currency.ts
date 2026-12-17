import { CURRENCIES, type CurrencyCode, type ExchangeRatesData } from '../types.ts';

const DISCREET_MODE_KEY = 'cely_discreet_mode_v1';

export function readDiscreetMode(): boolean {
  try {
    return (
      typeof window !== 'undefined' && window.localStorage.getItem(DISCREET_MODE_KEY) === '1'
    );
  } catch {
    return false;
  }
}

let moneyAmountsMasked = readDiscreetMode();

export function isMoneyAmountsMasked(): boolean {
  return moneyAmountsMasked;
}

export function setMoneyAmountsMasked(masked: boolean): void {
  moneyAmountsMasked = masked;
  try {
    if (typeof window !== 'undefined') {
      if (masked) {
        window.localStorage.setItem(DISCREET_MODE_KEY, '1');
      } else {
        window.localStorage.removeItem(DISCREET_MODE_KEY);
      }
    }
  } catch {
    // Ignore storage issues
  }
}

export function maskMoneyText(text: string): string {
  if (!moneyAmountsMasked || !text) return text;
  return text.replace(
    /(?:US\$|U\$S|€|\$)\s*\d[\d.,]*(?:\s*(?:ARS|USD|EUR))?/gi,
    '•••••'
  );
}

export function roundMoney(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function sumMoney(values: number[]): number {
  const totalCents = values.reduce((acc, val) => acc + Math.round((val + Number.EPSILON) * 100), 0);
  return totalCents / 100;
}

export function formatRawMoney(amount: number, currency: CurrencyCode): string {
  const meta = CURRENCIES.find((c) => c.code === currency);
  const symbol = meta?.symbol ?? '$';
  const rounded = roundMoney(amount);
  const formatted = new Intl.NumberFormat('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rounded);
  return `${symbol} ${formatted} ${currency}`;
}

export function formatMoney(amount: number, currency: CurrencyCode): string {
  if (moneyAmountsMasked) {
    const meta = CURRENCIES.find((c) => c.code === currency);
    const symbol = meta?.symbol ?? '$';
    return `${symbol} ••••• ${currency}`;
  }
  return formatRawMoney(amount, currency);
}

export function convertAmount(
  amount: number,
  from: CurrencyCode,
  to: CurrencyCode,
  ratesData: ExchangeRatesData | null
): number | null {
  if (from === to) return roundMoney(amount);
  if (!ratesData) return null;
  const fromRate = ratesData.rates[from];
  const toRate = ratesData.rates[to];
  if (!fromRate || !toRate || fromRate <= 0 || toRate <= 0) return null;
  const inUsd = amount / fromRate;
  return roundMoney(inUsd * toRate);
}

export function getMonthLabelEs(period: string): string {
  const [yearStr, monthStr] = period.split('-');
  const year = Number(yearStr);
  const monthIdx = Number(monthStr) - 1;
  const months = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  if (!Number.isFinite(year) || monthIdx < 0 || monthIdx > 11) return period;
  return `${months[monthIdx]} ${year}`;
}

export function getCurrentPeriod(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getTodayDateStr(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateShortEs(dateStr: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const today = getTodayDateStr();
  if (dateStr === today) return 'hoy';
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (
    target.getFullYear() === yesterday.getFullYear() &&
    target.getMonth() === yesterday.getMonth() &&
    target.getDate() === yesterday.getDate()
  ) {
    return 'ayer';
  }
  return target.toLocaleDateString('es-AR', {
    day: '2-digit',
    month: 'short',
    year: target.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}
