import type { Invoice, Transaction } from '../types.ts';
import type { TransactionInput } from './firestoreService.ts';

function normText(raw: string | undefined): string {
  return (raw || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

/**
 * Matches an income transaction that was logged for a specific invoice.
 * Strictly checks income type, currency, and exact amount before checking metadata.
 */
export function findMatchingIncomeForInvoice(
  invoice: Invoice,
  transactions: Transaction[],
  excludeIds?: Set<string>
): Transaction | undefined {
  const candidates = transactions.filter(
    (t) =>
      t.type === 'income' &&
      t.currency === invoice.currency &&
      Math.abs(Number(t.amount) - Number(invoice.amount)) < 0.01 &&
      (!excludeIds || !excludeIds.has(t.id))
  );
  if (candidates.length === 0) return undefined;

  const invNumNorm = normText(invoice.invoiceNumber);
  const invVoucherNorm = normText(invoice.voucherType);
  const invClientNorm = normText(invoice.studioOrClient);
  const invActNorm = normText(invoice.activity);

  if (invNumNorm.length >= 2) {
    const byNumber = candidates.find((t) => normText(t.description).includes(invNumNorm));
    if (byNumber) return byNumber;
  }

  const byBillingNoteAndDate = candidates.find((t) => {
    const note = normText(t.notes);
    return (
      note.includes('facturacion mensual') &&
      (t.date === invoice.date || normText(t.category) === invActNorm)
    );
  });
  if (byBillingNoteAndDate) return byBillingNoteAndDate;

  if (invClientNorm.length >= 2) {
    const byVoucherAndClient = candidates.find((t) => {
      const desc = normText(t.description);
      return desc.includes(invVoucherNorm) && desc.includes(invClientNorm);
    });
    if (byVoucherAndClient) return byVoucherAndClient;
  }

  const byVoucherAndDate = candidates.find(
    (t) => t.date === invoice.date && normText(t.description).includes(invVoucherNorm)
  );
  if (byVoucherAndDate) return byVoucherAndDate;

  return candidates.find(
    (t) => t.date === invoice.date && normText(t.category) === invActNorm
  );
}

/**
 * Returns a map from invoice.id -> matching income Transaction (if already collected).
 */
export function mapInvoicesToIncomeTransactions(
  invoices: Invoice[],
  transactions: Transaction[]
): Map<string, Transaction> {
  const result = new Map<string, Transaction>();
  const usedTxIds = new Set<string>();
  for (const inv of invoices) {
    const match = findMatchingIncomeForInvoice(inv, transactions, usedTxIds);
    if (match) {
      result.set(inv.id, match);
      usedTxIds.add(match.id);
    }
  }
  return result;
}

export function buildIncomeInputFromInvoice(invoice: Invoice): TransactionInput {
  const descParts = [
    invoice.voucherType,
    invoice.invoiceNumber ? `N° ${invoice.invoiceNumber}` : '',
    invoice.studioOrClient ||
      (invoice.pilatesMode === 'freelance' ? 'Freelance' : invoice.activity),
  ].filter(Boolean);

  return {
    type: 'income',
    description: descParts.join(' · ').slice(0, 120),
    amount: invoice.amount,
    currency: invoice.currency,
    category: invoice.activity,
    date: invoice.date,
    notes: invoice.description || 'Registrado desde Facturación mensual',
  };
}
