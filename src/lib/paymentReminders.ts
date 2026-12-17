import type { CurrencyCode, Invoice, PaymentReminder, Transaction } from '../types.ts';
import { formatRawMoney as formatMoney, getMonthLabelEs, roundMoney, sumMoney } from './currency.ts';

export type PaymentReminderStatus =
  | 'paid'
  | 'overdue'
  | 'due_today'
  | 'upcoming'
  | 'scheduled';

export interface EvaluatedPaymentReminder {
  id: string;
  isDefault: boolean;
  name: string;
  category: string;
  dueDay: number;
  effectiveDueDay: number;
  advanceDays: number;
  daysUntilDue: number;
  requiresInvoiceCheck: boolean;
  expectedAmount: number;
  estimatedAmount: number;
  currency: CurrencyCode;
  enabled: boolean;
  notes: string;
  status: PaymentReminderStatus;
  paidThisMonth: boolean;
  paidAmountThisMonth: number;
  paidDateThisMonth: string | null;
  hasInvoicesThisMonth: boolean;
  monthInvoicesCount: number;
  monthInvoicesTotalArs: number;
  needsAttention: boolean;
  shortAlertText: string;
}

export interface PaymentRemindersOverview {
  currentPeriod: string;
  currentPeriodLabel: string;
  todayDay: number;
  items: EvaluatedPaymentReminder[];
  urgentItems: EvaluatedPaymentReminder[];
  pendingItems: EvaluatedPaymentReminder[];
  hasMonotributoInvoiceWarning: boolean;
  monthInvoicesCount: number;
  monthInvoicesTotalArs: number;
  unbilledIncomeStreams: { category: string; incomeArs: number }[];
  briefingText: string;
}

export const DEFAULT_PAYMENT_REMINDERS: Omit<PaymentReminder, 'ownerId'>[] = [
  {
    id: 'default_monotributo',
    name: 'Monotributo',
    category: 'Monotributo',
    dueDay: 20,
    advanceDays: 7,
    requiresInvoiceCheck: true,
    expectedAmount: 0,
    currency: 'ARS',
    enabled: true,
    notes: 'Vence alrededor del 20 y chequear facturas emitidas del mes',
  },
  {
    id: 'default_wifi',
    name: 'Wi-Fi',
    category: 'Wifi',
    dueDay: 28,
    advanceDays: 5,
    requiresInvoiceCheck: false,
    expectedAmount: 0,
    currency: 'ARS',
    enabled: true,
    notes: 'Pago mensual de internet (fin de mes)',
  },
  {
    id: 'default_papa',
    name: 'Plata a papá',
    category: 'Papá',
    dueDay: 28,
    advanceDays: 5,
    requiresInvoiceCheck: false,
    expectedAmount: 0,
    currency: 'ARS',
    enabled: true,
    notes: 'Aporte mensual para papá (fin de mes)',
  },
];

function normalizeKey(value: string): string {
  return (value || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

function getEffectiveReminders(stored: PaymentReminder[]): (Omit<PaymentReminder, 'ownerId'> & { isDefault: boolean })[] {
  if (stored.length > 0) {
    return stored.map((r) => ({ ...r, isDefault: false }));
  }
  return DEFAULT_PAYMENT_REMINDERS.map((r) => ({ ...r, isDefault: true }));
}

function matchesReminderTransaction(reminder: Omit<PaymentReminder, 'ownerId'>, tx: Transaction): boolean {
  if (tx.type !== 'expense') return false;
  const txCat = normalizeKey(tx.category);
  const remCat = normalizeKey(reminder.category);
  if (remCat && txCat === remCat) return true;

  const haystack = normalizeKey(`${tx.description} ${tx.notes}`);
  const remName = normalizeKey(reminder.name);

  if (remCat === 'monotributo' || remName.includes('monotributo')) {
    return /\b(monotributo|afip|arca|cuota\s+monotributo)\b/.test(haystack);
  }
  if (remCat === 'wifi' || remName.includes('wifi') || remName.includes('wi-fi')) {
    return /\b(wi[\s-]?fi|internet|fibertel|flow|personal|telecentro|movistar\s+fibra)\b/.test(haystack);
  }
  if (remCat === 'papa' || remName.includes('papa')) {
    return /\b(papa|viejo)\b/.test(haystack);
  }

  const tokens = remName.split(/\s+/).filter((w) => w.length >= 4);
  return tokens.length > 0 && tokens.every((tok) => haystack.includes(tok));
}

export function evaluatePaymentReminders(params: {
  reminders: PaymentReminder[];
  transactions: Transaction[];
  invoices: Invoice[];
  now?: Date;
}): PaymentRemindersOverview {
  const now = params.now || new Date();
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const todayDay = now.getDate();
  const daysInMonth = new Date(year, month, 0).getDate();
  const currentPeriod = `${year}-${String(month).padStart(2, '0')}`;
  const currentPeriodLabel = getMonthLabelEs(currentPeriod);

  const monthTxs = params.transactions.filter((t) => t.date.startsWith(currentPeriod));
  const monthInvoices = params.invoices.filter((inv) => inv.period === currentPeriod);
  const monthInvoicesCount = monthInvoices.length;
  const monthInvoicesTotalArs = sumMoney(
    monthInvoices.filter((inv) => inv.currency === 'ARS').map((inv) => inv.amount)
  );

  // Detect income categories logged this month that don't yet have an invoice in Facturación
  const invoicedActivities = new Set(monthInvoices.map((inv) => normalizeKey(inv.activity)));
  const incomeByCategory = new Map<string, number>();
  for (const tx of monthTxs) {
    if (tx.type !== 'income') continue;
    if (tx.currency !== 'ARS') continue;
    incomeByCategory.set(
      tx.category,
      roundMoney((incomeByCategory.get(tx.category) || 0) + tx.amount)
    );
  }
  const billableCategories = [
    'Profesora de Pilates',
    'Secretaria virtual',
    'Membresías web',
    'Productos digitales',
  ];
  const unbilledIncomeStreams = billableCategories
    .map((cat) => ({
      category: cat,
      incomeArs: incomeByCategory.get(cat) || 0,
    }))
    .filter((entry) => entry.incomeArs > 0 && !invoicedActivities.has(normalizeKey(entry.category)));

  const effective = getEffectiveReminders(params.reminders);
  const items: EvaluatedPaymentReminder[] = [];

  for (const rem of effective) {
    if (!rem.enabled) continue;
    const effectiveDueDay = Math.min(Math.max(1, rem.dueDay), daysInMonth);
    const daysUntilDue = effectiveDueDay - todayDay;

    const matchingThisMonth = monthTxs
      .filter((t) => matchesReminderTransaction(rem, t))
      .sort((a, b) => b.date.localeCompare(a.date));

    const paidThisMonth = matchingThisMonth.length > 0;
    const paidAmountThisMonth = sumMoney(matchingThisMonth.map((t) => t.amount));
    const paidDateThisMonth = matchingThisMonth[0]?.date || null;

    // Auto-estimate from expectedAmount or last paid transaction in this category
    let estimatedAmount = rem.expectedAmount > 0 ? rem.expectedAmount : 0;
    if (estimatedAmount <= 0) {
      const lastPaid = params.transactions
        .filter((t) => matchesReminderTransaction(rem, t) && t.currency === rem.currency)
        .sort((a, b) => b.date.localeCompare(a.date))[0];
      if (lastPaid) {
        estimatedAmount = lastPaid.amount;
      }
    }

    let status: PaymentReminderStatus = 'scheduled';
    if (paidThisMonth) {
      status = 'paid';
    } else if (daysUntilDue < 0) {
      status = 'overdue';
    } else if (daysUntilDue === 0) {
      status = 'due_today';
    } else if (daysUntilDue <= rem.advanceDays) {
      status = 'upcoming';
    } else {
      status = 'scheduled';
    }

    const hasInvoicesThisMonth = monthInvoicesCount > 0;
    // Flag Monotributo invoice attention whenever we're in the reminder window OR near month-end (>= day 22)
    const invoiceAttention =
      rem.requiresInvoiceCheck &&
      !hasInvoicesThisMonth &&
      (status === 'overdue' || status === 'due_today' || status === 'upcoming' || todayDay >= 22);

    const needsAttention =
      status === 'overdue' || status === 'due_today' || status === 'upcoming' || invoiceAttention;

    const amtHint =
      estimatedAmount > 0 ? ` (ref. ${formatMoney(estimatedAmount, rem.currency)})` : '';

    let shortAlertText = '';
    if (status === 'paid') {
      shortAlertText = `${rem.name}: ya pagado este mes (${formatMoney(paidAmountThisMonth, rem.currency)})`;
      if (invoiceAttention) {
        shortAlertText += ' · todavía sin facturas cargadas en el mes';
      }
    } else if (status === 'overdue') {
      const lateDays = Math.abs(daysUntilDue);
      shortAlertText = `${rem.name}: vencía el día ${effectiveDueDay} (hace ${lateDays} ${lateDays === 1 ? 'día' : 'días'})${amtHint}`;
    } else if (status === 'due_today') {
      shortAlertText = `${rem.name}: vence hoy (día ${effectiveDueDay})${amtHint}`;
    } else if (status === 'upcoming') {
      shortAlertText = `${rem.name}: vence en ${daysUntilDue} ${daysUntilDue === 1 ? 'día' : 'días'} (día ${effectiveDueDay})${amtHint}`;
    } else {
      shortAlertText = `${rem.name}: vence el día ${effectiveDueDay}${amtHint}`;
    }

    if (rem.requiresInvoiceCheck && status !== 'paid') {
      shortAlertText += hasInvoicesThisMonth
        ? ` · ya tenés ${monthInvoicesCount} factura${monthInvoicesCount === 1 ? '' : 's'} cargada${monthInvoicesCount === 1 ? '' : 's'}`
        : ' · todavía no cargaste factura este mes';
    }

    items.push({
      id: rem.id,
      isDefault: rem.isDefault,
      name: rem.name,
      category: rem.category,
      dueDay: rem.dueDay,
      effectiveDueDay,
      advanceDays: rem.advanceDays,
      daysUntilDue,
      requiresInvoiceCheck: rem.requiresInvoiceCheck,
      expectedAmount: rem.expectedAmount,
      estimatedAmount,
      currency: rem.currency,
      enabled: rem.enabled,
      notes: rem.notes,
      status,
      paidThisMonth,
      paidAmountThisMonth,
      paidDateThisMonth,
      hasInvoicesThisMonth,
      monthInvoicesCount,
      monthInvoicesTotalArs,
      needsAttention,
      shortAlertText,
    });
  }

  items.sort((a, b) => {
    const rank = (s: PaymentReminderStatus) =>
      s === 'overdue' ? 0 : s === 'due_today' ? 1 : s === 'upcoming' ? 2 : s === 'scheduled' ? 3 : 4;
    return rank(a.status) - rank(b.status) || a.effectiveDueDay - b.effectiveDueDay;
  });

  const urgentItems = items.filter((i) => i.needsAttention);
  const pendingItems = items.filter((i) => !i.paidThisMonth);
  const hasMonotributoInvoiceWarning = items.some(
    (i) => i.requiresInvoiceCheck && !i.hasInvoicesThisMonth
  );

  // Build Clara's warm, spoken-friendly proactive briefing
  const briefingParts: string[] = [];
  if (urgentItems.length > 0) {
    briefingParts.push(
      `Te aviso con tiempo para ${currentPeriodLabel}: ${urgentItems
        .map((u) => u.shortAlertText)
        .join('. ')}.`
    );
  } else if (pendingItems.length > 0) {
    const nextItem = pendingItems[0];
    briefingParts.push(
      `Venís al día con los vencimientos próximos de ${currentPeriodLabel}. El próximo pago es ${nextItem.name} el día ${nextItem.effectiveDueDay}.`
    );
    if (hasMonotributoInvoiceWarning) {
      briefingParts.push(
        `Acordate que todavía no hay facturas cargadas en ${currentPeriodLabel} en la sección Facturación.`
      );
    }
  } else {
    briefingParts.push(
      `¡Excelente! Ya registraste todos tus pagos fijos de ${currentPeriodLabel}.`
    );
    if (hasMonotributoInvoiceWarning) {
      briefingParts.push(
        `Solo te recuerdo chequear si tenés que emitir o subir alguna factura de ${currentPeriodLabel} en Facturación.`
      );
    }
  }

  if (unbilledIncomeStreams.length > 0) {
    const names = unbilledIncomeStreams.map((u) => u.category).join(' y ');
    briefingParts.push(
      `También veo ingresos cargados en ${names} que todavía no tienen factura asociada en Facturación.`
    );
  }

  return {
    currentPeriod,
    currentPeriodLabel,
    todayDay,
    items,
    urgentItems,
    pendingItems,
    hasMonotributoInvoiceWarning,
    monthInvoicesCount,
    monthInvoicesTotalArs,
    unbilledIncomeStreams,
    briefingText: briefingParts.join(' '),
  };
}
