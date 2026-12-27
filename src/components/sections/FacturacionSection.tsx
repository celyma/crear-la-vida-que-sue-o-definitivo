import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  Eye,
  FileText,
  Folder,
  FolderOpen,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getLast12Periods } from '../../lib/assistantSummary.ts';
import {
  convertAmount,
  formatDateShortEs,
  formatMoney,
  getMonthLabelEs,
  getTodayDateStr,
  roundMoney,
  sumMoney,
} from '../../lib/currency.ts';
import type { InvoiceInput } from '../../lib/firestoreService.ts';
import {
  getInvoiceFileBlob,
  listStoredInvoiceFileIds,
  saveInvoiceFileBlob,
} from '../../lib/invoiceFileStore.ts';
import { mapInvoicesToIncomeTransactions } from '../../lib/invoiceCollection.ts';
import { MONOTRIBUTO_SCALES } from '../../lib/claraAdvisor.ts';
import {
  CURRENCIES,
  getTransactionIconSrc,
  hasCustomTransactionIcon,
  ILLUSTRATIONS,
  INVOICE_ACTIVITIES,
  INVOICE_VOUCHER_TYPES,
  type ArgentinaBenchmarksData,
  type CurrencyCode,
  type ExchangeRatesData,
  type Invoice,
  type InvoiceVoucherType,
  type PilatesWorkMode,
  type Transaction,
  type TransactionType,
} from '../../types.ts';
import { ConfirmModal, EmptyStateCard, IllustrationImg, PhotoIllustrationImg, SlimProgressBar } from '../DoodleChrome.tsx';

interface FacturacionSectionProps {
  invoices: Invoice[];
  transactions?: Transaction[];
  selectedPeriod: string;
  defaultCurrency: CurrencyCode;
  ratesData: ExchangeRatesData | null;
  benchmarksData?: ArgentinaBenchmarksData | null;
  unbilledIncomeStreams?: { category: string; incomeArs: number }[];
  busy: boolean;
  onCreateInvoice: (input: InvoiceInput, alsoAddIncome: boolean) => Promise<void>;
  onUpdateInvoice: (id: string, existing: Invoice, input: InvoiceInput) => Promise<void>;
  onSetInvoiceCollected?: (invoice: Invoice, collected: boolean) => Promise<void>;
  onDeleteInvoice: (id: string) => Promise<void>;
  onAskAccountant: (presetQuestion: string) => void;
}

const MONTH_SHORT_ES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

function getMonthNameShort(period: string): string {
  const m = Number(period.split('-')[1]);
  return MONTH_SHORT_ES[m - 1] || period;
}

function getInvoicesPerPage(): number {
  if (typeof window === 'undefined') return 4;
  if (window.innerWidth < 768) return window.innerHeight < 760 ? 2 : 3;
  return window.innerHeight < 760 ? 3 : 4;
}

function getSubfolderKey(inv: Invoice): string {
  if (inv.activity === 'Profesora de Pilates') {
    if (inv.pilatesMode === 'freelance') {
      return 'pilates::freelance';
    }
    const studio = inv.studioOrClient.trim() || 'Estudio sin nombre';
    return `pilates::studio::${studio.toLowerCase()}`;
  }
  return `act::${inv.activity.toLowerCase()}`;
}

function getSubfolderLabel(inv: Invoice): string {
  if (inv.activity === 'Profesora de Pilates') {
    if (inv.pilatesMode === 'freelance') {
      return 'Pilates · Freelance';
    }
    const studio = inv.studioOrClient.trim() || 'Estudio';
    return `Pilates · ${studio}`;
  }
  return inv.activity;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FacturacionSection({
  invoices,
  transactions = [],
  selectedPeriod,
  defaultCurrency,
  ratesData,
  benchmarksData = null,
  unbilledIncomeStreams = [],
  busy,
  onCreateInvoice,
  onUpdateInvoice,
  onSetInvoiceCollected,
  onDeleteInvoice,
  onAskAccountant,
}: FacturacionSectionProps) {
  const currentYear = selectedPeriod.slice(0, 4) || String(new Date().getFullYear());
  const [activeYear, setActiveYear] = useState<string>(currentYear);
  const [activePeriod, setActivePeriod] = useState<string>(selectedPeriod);
  const [activeSubfolder, setActiveSubfolder] = useState<string>('all');
  const [mobilePane, setMobilePane] = useState<'folders' | 'list'>('list');
  const [searchTerm, setSearchTerm] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(() => getInvoicesPerPage());
  const [localFileIds, setLocalFileIds] = useState<Set<string>>(() => new Set());

  // Upload / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [activity, setActivity] = useState<string>(INVOICE_ACTIVITIES[0]);
  const [pilatesMode, setPilatesMode] = useState<PilatesWorkMode>('studio');
  const [studioOrClient, setStudioOrClient] = useState('');
  const [voucherType, setVoucherType] = useState<InvoiceVoucherType>('Factura C');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [amountStr, setAmountStr] = useState('');
  const [currency, setCurrency] = useState<CurrencyCode>(defaultCurrency);
  const [date, setDate] = useState(getTodayDateStr());
  const [description, setDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [alsoAddIncome, setAlsoAddIncome] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const invoiceIncomeMap = useMemo(
    () => mapInvoicesToIncomeTransactions(invoices, transactions),
    [invoices, transactions]
  );

  // Preview & Delete modals
  const [previewState, setPreviewState] = useState<{
    invoice: Invoice;
    url: string;
    mimeType: string;
  } | null>(null);
  const [crossDeviceFileNotice, setCrossDeviceFileNotice] = useState<Invoice | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Invoice | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reattachTargetRef = useRef<Invoice | null>(null);
  const reattachInputRef = useRef<HTMLInputElement | null>(null);

  const refreshLocalFiles = async () => {
    const ids = await listStoredInvoiceFileIds();
    setLocalFileIds(ids);
  };

  useEffect(() => {
    void refreshLocalFiles();
  }, [invoices.length]);

  useEffect(() => {
    const onResize = () => setPageSize(getInvoicesPerPage());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    return () => {
      if (previewState?.url) {
        URL.revokeObjectURL(previewState.url);
      }
    };
  }, [previewState]);

  useEffect(() => {
    if (!modalOpen && !previewState) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !busy) {
        setModalOpen(false);
        setPreviewState(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, previewState, busy]);

  // Discovered years (sorted desc)
  const years = useMemo(() => {
    const set = new Set<string>([currentYear, activeYear]);
    invoices.forEach((inv) => {
      if (inv.year) set.add(inv.year);
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [invoices, currentYear, activeYear]);

  // Month folders within activeYear (either months that have invoices + current month if same year)
  const monthFolders = useMemo(() => {
    const map = new Map<string, { count: number; totalArs: number }>();
    if (selectedPeriod.startsWith(`${activeYear}-`)) {
      map.set(selectedPeriod, { count: 0, totalArs: 0 });
    }
    if (activePeriod.startsWith(`${activeYear}-`)) {
      map.set(activePeriod, { count: 0, totalArs: 0 });
    }
    for (const inv of invoices) {
      if (inv.year !== activeYear) continue;
      const prev = map.get(inv.period) || { count: 0, totalArs: 0 };
      const arsVal =
        inv.currency === 'ARS'
          ? inv.amount
          : ratesData
          ? convertAmount(inv.amount, inv.currency, 'ARS', ratesData) || 0
          : 0;
      map.set(inv.period, {
        count: prev.count + 1,
        totalArs: roundMoney(prev.totalArs + arsVal),
      });
    }
    // Also ensure all months of activeYear up to current month if empty? Keep clean: months with invoices + selectedPeriod
    return Array.from(map.entries())
      .map(([period, info]) => ({ period, ...info }))
      .sort((a, b) => b.period.localeCompare(a.period));
  }, [invoices, activeYear, selectedPeriod, activePeriod, ratesData]);

  // When changing year, snap activePeriod to newest month in that year
  const handleSelectYear = (yr: string) => {
    setActiveYear(yr);
    const matching = invoices
      .filter((inv) => inv.year === yr)
      .map((inv) => inv.period)
      .sort((a, b) => b.localeCompare(a));
    if (matching.length > 0) {
      setActivePeriod(matching[0]);
    } else if (selectedPeriod.startsWith(`${yr}-`)) {
      setActivePeriod(selectedPeriod);
    } else {
      setActivePeriod(`${yr}-01`);
    }
    setActiveSubfolder('all');
    setPage(1);
  };

  const monthInvoices = useMemo(
    () => invoices.filter((inv) => inv.period === activePeriod),
    [invoices, activePeriod]
  );

  // Subfolders inside activePeriod (by activity / Pilates studio / Pilates freelance)
  const subfolders = useMemo(() => {
    const map = new Map<string, { key: string; label: string; count: number }>();
    for (const inv of monthInvoices) {
      const key = getSubfolderKey(inv);
      const label = getSubfolderLabel(inv);
      const prev = map.get(key);
      if (prev) {
        prev.count += 1;
      } else {
        map.set(key, { key, label, count: 1 });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [monthInvoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return monthInvoices.filter((inv) => {
      if (activeSubfolder !== 'all' && getSubfolderKey(inv) !== activeSubfolder) {
        return false;
      }
      if (!q) return true;
      return (
        inv.activity.toLowerCase().includes(q) ||
        inv.studioOrClient.toLowerCase().includes(q) ||
        inv.description.toLowerCase().includes(q) ||
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.fileName.toLowerCase().includes(q)
      );
    });
  }, [monthInvoices, activeSubfolder, searchTerm]);

  const totalPages = Math.max(1, Math.ceil(filteredInvoices.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedInvoices = useMemo(
    () => filteredInvoices.slice((currentPage - 1) * pageSize, currentPage * pageSize),
    [filteredInvoices, currentPage, pageSize]
  );

  // Known studios from previous Pilates invoices for 1-tap quick pick
  const knownStudios = useMemo(() => {
    const set = new Set<string>();
    invoices.forEach((inv) => {
      if (inv.activity === 'Profesora de Pilates' && inv.pilatesMode === 'studio' && inv.studioOrClient.trim()) {
        set.add(inv.studioOrClient.trim());
      }
    });
    return Array.from(set).slice(0, 6);
  }, [invoices]);

  const catAScale = benchmarksData?.monotributo?.scales?.A || MONOTRIBUTO_SCALES.A;
  const catBScale = benchmarksData?.monotributo?.scales?.B || MONOTRIBUTO_SCALES.B;

  // Monotributo 12-month & current month totals in ARS
  const monotributoStats = useMemo(() => {
    const last12 = new Set(getLast12Periods(activePeriod));
    const toArs = (inv: Invoice): number => {
      if (inv.currency === 'ARS') return inv.amount;
      if (!ratesData) return 0;
      return convertAmount(inv.amount, inv.currency, 'ARS', ratesData) || 0;
    };
    const monthArs = sumMoney(monthInvoices.map(toArs));
    const last12Ars = sumMoney(invoices.filter((i) => last12.has(i.period)).map(toArs));
    const yearArs = sumMoney(invoices.filter((i) => i.year === activeYear).map(toArs));
    const capUsedPct =
      catAScale.annualCapArs > 0
        ? Math.round((last12Ars / catAScale.annualCapArs) * 1000) / 10
        : 0;
    const capRemainingArs = Math.max(0, roundMoney(catAScale.annualCapArs - last12Ars));
    return { monthArs, last12Ars, yearArs, capUsedPct, capRemainingArs };
  }, [invoices, monthInvoices, activePeriod, activeYear, ratesData, catAScale.annualCapArs]);

  const openCreateModal = () => {
    setEditingInvoice(null);
    setActivity('Profesora de Pilates');
    setPilatesMode('studio');
    setStudioOrClient('');
    setVoucherType('Factura C');
    setInvoiceNumber('');
    setAmountStr('');
    setCurrency(defaultCurrency);
    const today = getTodayDateStr();
    setDate(today.startsWith(activePeriod) ? today : `${activePeriod}-28`);
    setDescription('');
    setSelectedFile(null);
    setAlsoAddIncome(false);
    setFormError(null);
    setModalOpen(true);
  };

  const openCreateModalForStream = (stream: { category: string; incomeArs: number }) => {
    setEditingInvoice(null);
    const matchedAct = (INVOICE_ACTIVITIES as readonly string[]).includes(stream.category)
      ? stream.category
      : 'Otros ingresos';
    setActivity(matchedAct);
    setPilatesMode(matchedAct === 'Profesora de Pilates' ? 'studio' : 'none');
    setStudioOrClient('');
    setVoucherType(defaultCurrency === 'ARS' ? 'Factura C' : 'Factura E');
    setInvoiceNumber('');
    setAmountStr(stream.incomeArs > 0 ? String(roundMoney(stream.incomeArs)) : '');
    setCurrency('ARS');
    const today = getTodayDateStr();
    setDate(today.startsWith(selectedPeriod) ? today : `${selectedPeriod}-28`);
    setDescription(`Facturación ${matchedAct} (${getMonthLabelEs(selectedPeriod)})`);
    setSelectedFile(null);
    // Income is already logged in Movimientos, default checkbox off to prevent double counting
    setAlsoAddIncome(false);
    setFormError(null);
    setModalOpen(true);
  };

  const handleExportCsv = () => {
    const rowsToExport = filteredInvoices.length > 0 ? filteredInvoices : monthInvoices;
    if (rowsToExport.length === 0) return;
    const escapeCsv = (val: string | number) => {
      const s = String(val ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    const headers = [
      'Fecha',
      'Período',
      'Actividad',
      'Modalidad Pilates',
      'Estudio / Cliente',
      'Comprobante',
      'Número',
      'Importe',
      'Moneda',
      'Concepto',
    ];
    const lines = [
      headers.map(escapeCsv).join(','),
      ...rowsToExport.map((inv) =>
        [
          inv.date,
          inv.period,
          inv.activity,
          inv.activity === 'Profesora de Pilates' ? inv.pilatesMode : '',
          inv.studioOrClient,
          inv.voucherType,
          inv.invoiceNumber,
          inv.amount,
          inv.currency,
          inv.description,
        ]
          .map(escapeCsv)
          .join(',')
      ),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `facturas-${activePeriod}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const openEditModal = (inv: Invoice) => {
    setEditingInvoice(inv);
    setActivity(inv.activity);
    setPilatesMode(inv.pilatesMode);
    setStudioOrClient(inv.studioOrClient);
    setVoucherType(inv.voucherType);
    setInvoiceNumber(inv.invoiceNumber);
    setAmountStr(String(inv.amount));
    setCurrency(inv.currency);
    setDate(inv.date);
    setDescription(inv.description);
    setSelectedFile(null);
    setAlsoAddIncome(invoiceIncomeMap.has(inv.id));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const amount = Number(amountStr.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0) {
      setFormError('Ingresá un importe válido mayor a cero.');
      return;
    }
    if (activity === 'Profesora de Pilates' && pilatesMode === 'studio' && !studioOrClient.trim()) {
      setFormError('Indicá el nombre del estudio de Pilates o elegí Freelance / Independiente.');
      return;
    }

    const resolvedMode: PilatesWorkMode =
      activity === 'Profesora de Pilates' ? pilatesMode : 'none';
    const resolvedStudioOrClient =
      activity === 'Profesora de Pilates'
        ? pilatesMode === 'freelance'
          ? 'Freelance / Independiente'
          : studioOrClient.trim()
        : studioOrClient.trim();

    const payload: InvoiceInput = {
      activity,
      pilatesMode: resolvedMode,
      studioOrClient: resolvedStudioOrClient,
      voucherType,
      invoiceNumber: invoiceNumber.trim(),
      amount,
      currency,
      date,
      description: description.trim(),
      file: selectedFile,
    };

    try {
      if (editingInvoice) {
        await onUpdateInvoice(editingInvoice.id, editingInvoice, payload);
        if (onSetInvoiceCollected) {
          const wasCollected = invoiceIncomeMap.has(editingInvoice.id);
          if (alsoAddIncome !== wasCollected) {
            await onSetInvoiceCollected(
              { ...editingInvoice, ...payload, fileName: payload.fileName ?? editingInvoice.fileName },
              alsoAddIncome
            );
          }
        }
      } else {
        await onCreateInvoice(payload, alsoAddIncome);
      }
      setActiveYear(date.slice(0, 4));
      setActivePeriod(date.slice(0, 7));
      setActiveSubfolder('all');
      setModalOpen(false);
      void refreshLocalFiles();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'No pude guardar la factura.');
    }
  };

  const handlePreviewInvoice = async (inv: Invoice) => {
    const stored = await getInvoiceFileBlob(inv.id);
    if (!stored) {
      if (inv.fileName) {
        setCrossDeviceFileNotice(inv);
        return;
      }
      reattachTargetRef.current = inv;
      reattachInputRef.current?.click();
      return;
    }
    if (previewState?.url) {
      URL.revokeObjectURL(previewState.url);
    }
    const url = URL.createObjectURL(stored.blob);
    setPreviewState({
      invoice: inv,
      url,
      mimeType: stored.mimeType || inv.fileMimeType,
    });
  };

  const handleReattachFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = reattachTargetRef.current;
    e.target.value = '';
    if (!file || !target) return;
    await saveInvoiceFileBlob(target.id, file);
    if (!target.fileName) {
      await onUpdateInvoice(target.id, target, {
        activity: target.activity,
        pilatesMode: target.pilatesMode,
        studioOrClient: target.studioOrClient,
        voucherType: target.voucherType,
        invoiceNumber: target.invoiceNumber,
        amount: target.amount,
        currency: target.currency,
        date: target.date,
        description: target.description,
        fileName: file.name,
        fileMimeType: file.type || 'application/octet-stream',
        fileSize: file.size,
      });
    }
    await refreshLocalFiles();
  };

  const getActivityIcon = (act: string) => {
    if (hasCustomTransactionIcon('income' as TransactionType, act)) {
      return { src: getTransactionIconSrc('income', act), isPhoto: true };
    }
    return { src: ILLUSTRATIONS.facturacion, isPhoto: true };
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-y-auto overscroll-contain md:overflow-hidden">
      <input
        ref={reattachInputRef}
        type="file"
        accept="application/pdf,image/*"
        onChange={(e) => void handleReattachFile(e)}
        className="hidden"
      />

      {/* Header (title on md+; mobile uses unified top app bar) */}
      <div className="shrink-0 flex flex-wrap items-center justify-end md:justify-between gap-2">
        <div className="hidden md:flex items-center gap-2.5 min-w-0">
          <PhotoIllustrationImg
            src={ILLUSTRATIONS.facturacion}
            alt="Carpetas de facturación"
            framed
            className="w-16 h-16 lg:w-20 lg:h-20"
          />
          <div className="min-w-0">
            <h1 className="font-display text-xl lg:text-2xl font-bold text-[#4A2E1B] truncate">
              Facturación mensual
            </h1>
            <p className="text-xs text-[#7B583E] truncate">
              Carpetas por año, mes, actividad y estudio · Monotributo Categoría A
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap">
          {monthInvoices.length > 0 && (
            <button
              type="button"
              onClick={handleExportCsv}
              title={`Descargar detalle de ${getMonthNameShort(activePeriod)} en CSV`}
              className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#E8F2DF] px-2 min-[360px]:px-2.5 py-1 sm:py-1.5 flex items-center gap-1 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
            >
              <Download className="w-3.5 h-3.5 text-[#3C6E29]" />
              <span>CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              onAskAccountant(
                '¿Cómo vengo con los valores actuales del Monotributo Categoría A según mi facturación de los últimos 12 meses y qué debo revisar este mes?'
              )
            }
            className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 min-[360px]:px-3 py-1 sm:py-1.5 flex items-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <MessageCircle className="w-3.5 h-3.5 text-[#F58E3C]" />
            <span className="hidden sm:inline">Consultar a mi Contadora</span>
            <span className="sm:hidden">Contadora</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 min-[360px]:px-3.5 py-1 sm:py-1.5 flex items-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[34px] sm:min-h-[38px]"
          >
            <Plus className="w-4 h-4" />
            <span>Subir factura</span>
          </button>
        </div>
      </div>

      {/* Monotributo & Monthly Totals Bar */}
      <div className="shrink-0 grid grid-cols-2 min-[420px]:grid-cols-3 gap-1.5 sm:gap-2">
        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFFDF7] px-2 sm:px-3 py-1 sm:py-1.5 min-w-0 flex flex-col justify-between">
          <p className="text-[9.5px] sm:text-[11px] text-[#7B583E] truncate">
            {getMonthNameShort(activePeriod)} {activeYear} · {monthInvoices.length} comp.
          </p>
          <p className="font-numeric font-bold text-[11px] sm:text-base text-[#4A2E1B] truncate">
            {formatMoney(monotributoStats.monthArs, 'ARS')}
          </p>
        </div>
        <div className="rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFFDF7] px-2 sm:px-3 py-1 sm:py-1.5 min-w-0 space-y-0.5">
          <div className="flex items-center justify-between gap-1">
            <p className="text-[9.5px] sm:text-[11px] text-[#7B583E] truncate">
              12m Cat. A ({monotributoStats.capUsedPct}%)
            </p>
            <span className="hidden sm:inline text-[10px] font-numeric font-semibold text-[#7B583E] shrink-0">
              Cuota {formatMoney(catAScale.totalServicesArs, 'ARS')}
              {benchmarksData?.monotributo?.vigencia
                ? ` · ${benchmarksData.monotributo.isLive ? 'ARCA vivo' : benchmarksData.monotributo.vigencia}`
                : ''}
            </span>
          </div>
          <p
            className={`font-numeric font-bold text-[11px] sm:text-sm truncate ${
              monotributoStats.capUsedPct >= 92
                ? 'text-[#C5422D]'
                : monotributoStats.capUsedPct >= 75
                ? 'text-[#B85B14]'
                : 'text-[#3C6E29]'
            }`}
          >
            {formatMoney(monotributoStats.last12Ars, 'ARS')}
          </p>
          <SlimProgressBar
            percent={monotributoStats.capUsedPct}
            fillClass={
              monotributoStats.capUsedPct >= 92
                ? 'bg-[#FAD3CB]'
                : monotributoStats.capUsedPct >= 75
                ? 'bg-[#F58E3C]'
                : 'bg-[#A5C48D]'
            }
          />
          <p className="hidden sm:block text-[9.5px] font-numeric text-[#7B583E] truncate">
            {monotributoStats.capRemainingArs > 0
              ? `Margen Cat. A: ${formatMoney(monotributoStats.capRemainingArs, 'ARS')}`
              : `Supera Cat. A (tope Cat. B ${formatMoney(catBScale.annualCapArs, 'ARS')})`}
          </p>
        </div>
        <div className="col-span-2 min-[420px]:col-span-1 rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FFFDF7] px-2 sm:px-3 py-1 sm:py-1.5 min-w-0 flex flex-col justify-between">
          <p className="text-[9.5px] sm:text-[11px] text-[#7B583E] truncate">
            Año {activeYear}
          </p>
          <p className="font-numeric font-bold text-[11px] sm:text-base text-[#4A2E1B] truncate">
            {formatMoney(monotributoStats.yearArs, 'ARS')}
          </p>
        </div>
      </div>

      {/* Unbilled Income Streams Prompt for Selected Period */}
      {unbilledIncomeStreams.length > 0 && activePeriod === selectedPeriod && (
        <div className="shrink-0 rounded-2xl border-2 border-[#4A2E1B] bg-[#FFF3CF] px-2.5 py-1.5 sm:px-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] sm:text-xs font-semibold text-[#4A2E1B] min-w-0">
            Ingresos cobrados en <strong>{getMonthNameShort(activePeriod)}</strong> sin factura cargada:
          </p>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {unbilledIncomeStreams.slice(0, 3).map((stream) => (
              <button
                key={stream.category}
                type="button"
                onClick={() => openCreateModalForStream(stream)}
                className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-2.5 py-1 text-[10.5px] sm:text-[11px] font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap"
              >
                + Facturar {stream.category} ({formatMoney(stream.incomeArs, 'ARS')})
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Mobile/Tablet Segmented Switcher: Carpetas vs Facturas */}
      <div className="lg:hidden shrink-0 grid grid-cols-2 gap-1 p-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]">
        <button
          type="button"
          onClick={() => setMobilePane('list')}
          className={`py-1 px-2 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
            mobilePane === 'list'
              ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
              : 'text-[#7B583E] border-2 border-transparent'
          }`}
        >
          Facturas ({filteredInvoices.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('folders')}
          className={`py-1 px-2 rounded-full text-xs font-display font-bold cursor-pointer transition-colors ${
            mobilePane === 'folders'
              ? 'bg-[#FCE79C] border-2 border-[#4A2E1B] text-[#4A2E1B]'
              : 'text-[#7B583E] border-2 border-transparent'
          }`}
        >
          Carpetas ({years.length}a · {getMonthNameShort(activePeriod)})
        </button>
      </div>

      {/* Main Folder Explorer Workspace */}
      <div className="flex-1 min-h-[260px] md:min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Folder Tree Panel: Year -> Month -> Activity/Studio */}
        <aside
          className={`${
            mobilePane === 'folders' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-4 doodle-card p-3 flex-col justify-between gap-2 min-h-0 overflow-hidden`}
        >
          <div className="space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
            {/* Year Folders */}
            <div className="space-y-1">
              <p className="text-[11px] font-display font-bold text-[#7B583E]">
                Carpetas por año
              </p>
              <div className="flex flex-wrap gap-1.5">
                {years.map((yr) => {
                  const active = yr === activeYear;
                  const count = invoices.filter((i) => i.year === yr).length;
                  return (
                    <button
                      key={yr}
                      type="button"
                      onClick={() => handleSelectYear(yr)}
                      className={`px-2.5 py-1 rounded-2xl border-2 text-xs font-display font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                          : 'bg-[#FBF5E6] border-[#4A2E1B]/25 text-[#7B583E] hover:border-[#4A2E1B]'
                      }`}
                    >
                      {active ? (
                        <FolderOpen className="w-4 h-4 text-[#B85B14] shrink-0" />
                      ) : (
                        <Folder className="w-4 h-4 shrink-0" />
                      )}
                      <span className="font-numeric">{yr}</span>
                      <span className="text-[10px] opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Month Folders inside activeYear */}
            <div className="space-y-1">
              <p className="text-[11px] font-display font-bold text-[#7B583E]">
                Meses de {activeYear}
              </p>
              <div className="grid grid-cols-2 min-[380px]:grid-cols-3 sm:grid-cols-4 lg:grid-cols-2 gap-1.5">
                {monthFolders.slice(0, 6).map((mf) => {
                  const active = mf.period === activePeriod;
                  return (
                    <button
                      key={mf.period}
                      type="button"
                      onClick={() => {
                        setActivePeriod(mf.period);
                        setActiveSubfolder('all');
                        setPage(1);
                      }}
                      className={`px-2.5 py-1.5 rounded-2xl border-2 text-left cursor-pointer transition-colors flex items-center justify-between gap-1 ${
                        active
                          ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                          : 'bg-[#FBF5E6]/80 border-[#4A2E1B]/20 text-[#4A2E1B] hover:border-[#4A2E1B]'
                      }`}
                    >
                      <span className="inline-flex items-center gap-1 text-xs font-display font-bold truncate">
                        {active ? (
                          <FolderOpen className="w-3.5 h-3.5 text-[#B85B14] shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-[#7B583E] shrink-0" />
                        )}
                        <span>{getMonthNameShort(mf.period)}</span>
                      </span>
                      <span className="text-[10px] font-numeric font-bold text-[#7B583E] shrink-0">
                        {mf.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Activity / Studio Subfolders inside activePeriod */}
            <div className="space-y-1">
              <p className="text-[11px] font-display font-bold text-[#7B583E]">
                Subcarpetas del mes
              </p>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveSubfolder('all');
                    setPage(1);
                    setMobilePane('list');
                  }}
                  className={`px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer whitespace-nowrap ${
                    activeSubfolder === 'all'
                      ? 'bg-[#4A2E1B] border-[#4A2E1B] text-[#FFFDF7]'
                      : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#4A2E1B]'
                  }`}
                >
                  Todas ({monthInvoices.length})
                </button>
                {subfolders.slice(0, 5).map((sf) => (
                  <button
                    key={sf.key}
                    type="button"
                    onClick={() => {
                      setActiveSubfolder(sf.key);
                      setPage(1);
                      setMobilePane('list');
                    }}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-bold cursor-pointer truncate max-w-[190px] ${
                      activeSubfolder === sf.key
                        ? 'bg-[#E8F2DF] border-[#4A2E1B] text-[#3C6E29]'
                        : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#4A2E1B]'
                    }`}
                  >
                    {sf.label} ({sf.count})
                  </button>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Active Folder Contents */}
        <section
          className={`${
            mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
          } lg:col-span-8 doodle-card p-3 sm:p-4 flex-col justify-between gap-2 min-h-0 overflow-hidden`}
        >
          {/* Breadcrumb + Search */}
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-display font-bold text-[#4A2E1B] min-w-0">
              <FolderOpen className="w-4 h-4 text-[#F58E3C] shrink-0" />
              <span className="truncate">
                {activeYear} / {getMonthLabelEs(activePeriod)}
                {activeSubfolder !== 'all'
                  ? ` / ${subfolders.find((s) => s.key === activeSubfolder)?.label || ''}`
                  : ''}
              </span>
            </div>

            <div className="relative w-full sm:w-52">
              <Search className="w-3.5 h-3.5 text-[#7B583E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setPage(1);
                }}
                placeholder="Buscar estudio o N°..."
                aria-label="Buscar facturas"
                className="w-full rounded-full border-2 border-[#4A2E1B]/35 focus:border-[#4A2E1B] bg-[#FFFDF7] pl-8 pr-3 py-1 text-xs outline-none"
              />
            </div>
          </div>

          {/* Invoice List */}
          {pagedInvoices.length === 0 ? (
            <div className="flex-1 min-h-0 flex items-center justify-center overflow-y-auto py-1">
              <EmptyStateCard
                title="Esta carpeta está vacía"
                description={`Subí tus facturas de ${getMonthLabelEs(
                  activePeriod
                )} indicando si son de Pilates (estudio o freelance), Secretaria virtual o tus webs.`}
                actionLabel="Subir primera factura"
                onAction={openCreateModal}
                illustration={ILLUSTRATIONS.facturacion}
              />
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col justify-between gap-2 overflow-hidden">
              <ul className="space-y-2 flex-1 min-h-0 overflow-y-auto overscroll-contain pr-0.5">
                {pagedInvoices.map((inv) => {
                  const icon = getActivityIcon(inv.activity);
                  const hasLocalFile = localFileIds.has(inv.id);
                  const contextDetail =
                    inv.activity === 'Profesora de Pilates'
                      ? inv.pilatesMode === 'freelance'
                        ? 'Freelance / Independiente'
                        : inv.studioOrClient || 'Estudio de Pilates'
                      : inv.studioOrClient;

                  const isCollected = invoiceIncomeMap.has(inv.id);
                  return (
                    <li
                      key={inv.id}
                      className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/65 px-2 min-[360px]:px-2.5 sm:px-3 py-2 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2"
                    >
                      <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
                        <PhotoIllustrationImg
                          src={icon.src}
                          alt=""
                          framed
                          className="w-16 h-16 sm:w-[72px] sm:h-[72px]"
                        />
                        <div className="min-w-0">
                          <p className="font-display font-bold text-xs sm:text-sm text-[#4A2E1B] truncate">
                            {inv.activity}
                            {contextDetail ? ` · ${contextDetail}` : ''}
                          </p>
                          <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] truncate">
                            {inv.voucherType}
                            {inv.invoiceNumber ? ` N° ${inv.invoiceNumber}` : ''} ·{' '}
                            {formatDateShortEs(inv.date)}
                            {inv.fileName ? ` · ${inv.fileName}` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 ml-auto max-w-full">
                        {onSetInvoiceCollected && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void onSetInvoiceCollected(inv, !isCollected)}
                            title={
                              isCollected
                                ? 'Tocá para marcar como pendiente de cobro (la factura queda intacta)'
                                : 'Tocá para marcar como cobrada y sumarla a tus ingresos'
                            }
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-display font-bold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50 whitespace-nowrap ${
                              isCollected
                                ? 'border-[#3C6E29]/45 bg-[#E8F2DF] text-[#3C6E29] hover:bg-[#D8EAC8]'
                                : 'border-[#B85B14]/45 bg-[#FFF3CF] text-[#9A4B0F] hover:bg-[#FCE79C]'
                            }`}
                          >
                            {isCollected ? (
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                            ) : (
                              <Clock className="w-3 h-3 shrink-0" />
                            )}
                            <span>{isCollected ? 'Cobrada' : 'Pendiente'}</span>
                          </button>
                        )}
                        <span
                          className={`font-numeric font-bold text-xs sm:text-sm whitespace-nowrap mr-0.5 ${
                            isCollected ? 'text-[#3C6E29]' : 'text-[#9A4B0F]'
                          }`}
                        >
                          {formatMoney(inv.amount, inv.currency)}
                        </span>

                        {inv.fileName || hasLocalFile ? (
                          <button
                            type="button"
                            onClick={() => void handlePreviewInvoice(inv)}
                            title={
                              hasLocalFile
                                ? 'Ver / Descargar comprobante'
                                : 'Archivo guardado en el otro dispositivo · Tocá para ver detalle o adjuntar copia acá'
                            }
                            aria-label={
                              hasLocalFile
                                ? `Ver ${inv.fileName || inv.activity}`
                                : 'Comprobante guardado en otro dispositivo'
                            }
                            className={`w-8 h-8 rounded-full border-2 flex items-center justify-center cursor-pointer ${
                              hasLocalFile
                                ? 'border-[#4A2E1B]/40 bg-[#E8F2DF] hover:border-[#4A2E1B]'
                                : 'border-[#4A2E1B]/30 bg-[#FFFDF7] hover:bg-[#FCE79C]'
                            }`}
                          >
                            {hasLocalFile ? (
                              <Eye className="w-3.5 h-3.5 text-[#3C6E29]" />
                            ) : (
                              <Upload className="w-3.5 h-3.5 text-[#7B583E]" />
                            )}
                          </button>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => openEditModal(inv)}
                          aria-label={`Editar factura ${inv.activity}`}
                          className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/35 hover:border-[#4A2E1B] hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(inv)}
                          aria-label={`Eliminar factura ${inv.activity}`}
                          className="w-8 h-8 rounded-full border-2 border-[#4A2E1B]/35 hover:border-[#4A2E1B] hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>

              {totalPages > 1 && (
                <div className="shrink-0 flex items-center justify-center gap-3 pt-1 border-t border-[#4A2E1B]/10">
                  <button
                    type="button"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    Anterior
                  </button>
                  <span className="text-xs font-numeric font-bold text-[#4A2E1B]">
                    {currentPage} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    className="doodle-pill-btn bg-[#FFFDF7] hover:bg-[#FCE79C] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                  >
                    Siguiente
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Create / Edit Invoice Modal */}
      {modalOpen && (
        <div
          className="fixed modal-overlay-vv z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setModalOpen(false);
          }}
        >
          <div className="doodle-card modal-card-vv w-full sm:max-w-lg overflow-y-auto overscroll-contain rounded-b-none sm:rounded-[26px] p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <PhotoIllustrationImg
                  src={ILLUSTRATIONS.facturacion}
                  alt=""
                  framed
                  className="w-16 h-16 sm:w-20 sm:h-20"
                />
                <h2 className="font-display text-lg font-bold text-[#4A2E1B]">
                  {editingInvoice ? 'Editar factura' : 'Subir factura del mes'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar"
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-2.5">
              {formError && (
                <div className="rounded-2xl border-2 border-[#4A2E1B] bg-[#FAD3CB] px-3 py-1.5 text-xs font-semibold">
                  {formError}
                </div>
              )}

              {/* File Upload */}
              <div className="space-y-1">
                <span className="block text-xs font-bold text-[#7B583E]">
                  Comprobante PDF o foto (opcional)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/*"
                  onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full rounded-2xl border-2 border-dashed border-[#4A2E1B]/45 hover:border-[#4A2E1B] bg-[#FBF5E6] px-3 py-2 flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <span className="flex items-center gap-2 min-w-0 font-semibold text-[#4A2E1B] truncate">
                    <FileText className="w-4 h-4 text-[#F58E3C] shrink-0" />
                    <span className="truncate">
                      {selectedFile
                        ? `${selectedFile.name} (${formatFileSize(selectedFile.size)})`
                        : editingInvoice?.fileName
                        ? `Actual: ${editingInvoice.fileName}`
                        : 'Tocá para elegir PDF o imagen de tu factura'}
                    </span>
                  </span>
                  <span className="font-display font-bold text-[#3C6E29] shrink-0">Elegir</span>
                </button>
              </div>

              {/* Activity Selector */}
              <div className="space-y-1">
                <span className="block text-xs font-bold text-[#7B583E]">Actividad / Rubro</span>
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {INVOICE_ACTIVITIES.map((act) => {
                    const icon = getActivityIcon(act);
                    const active = activity === act;
                    return (
                      <button
                        key={act}
                        type="button"
                        onClick={() => setActivity(act)}
                        className={`rounded-2xl border-2 px-2 py-1.5 flex items-center gap-1.5 text-left text-[11px] font-bold cursor-pointer ${
                          active
                            ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                            : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
                        }`}
                      >
                        <PhotoIllustrationImg
                          src={icon.src}
                          alt=""
                          framed
                          className="w-14 h-14 sm:w-16 sm:h-16"
                        />
                        <span className="truncate">{act}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Pilates Mode & Studio Name */}
              {activity === 'Profesora de Pilates' ? (
                <div className="rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#FBF5E6]/80 p-2.5 space-y-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPilatesMode('studio')}
                      className={`py-1.5 px-2 rounded-xl border-2 text-xs font-display font-bold cursor-pointer ${
                        pilatesMode === 'studio'
                          ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                          : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
                      }`}
                    >
                      Estudio de Pilates
                    </button>
                    <button
                      type="button"
                      onClick={() => setPilatesMode('freelance')}
                      className={`py-1.5 px-2 rounded-xl border-2 text-xs font-display font-bold cursor-pointer ${
                        pilatesMode === 'freelance'
                          ? 'bg-[#E8F2DF] border-[#4A2E1B] text-[#3C6E29]'
                          : 'bg-[#FFFDF7] border-[#4A2E1B]/25 text-[#7B583E]'
                      }`}
                    >
                      Freelance / Independiente
                    </button>
                  </div>

                  {pilatesMode === 'studio' && (
                    <div className="space-y-1.5">
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={studioOrClient}
                        onChange={(e) => setStudioOrClient(e.target.value)}
                        placeholder="Nombre del estudio (ej. Estudio Alma)"
                        aria-label="Nombre del estudio de Pilates"
                        className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm"
                      />
                      {knownStudios.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {knownStudios.map((st) => (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStudioOrClient(st)}
                              className="px-2 py-0.5 rounded-full border border-[#4A2E1B]/30 bg-[#FFFDF7] hover:bg-[#FCE79C] text-[10.5px] font-bold text-[#4A2E1B] cursor-pointer"
                            >
                              {st}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">
                    Cliente, web o plataforma (opcional)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={studioOrClient}
                    onChange={(e) => setStudioOrClient(e.target.value)}
                    placeholder="Ej. Cliente particular, Tienda online, Hotmart"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm"
                  />
                </div>
              )}

              {/* Amount, Currency, Date */}
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">Importe</label>
                  <input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    required
                    value={amountStr}
                    onChange={(e) => setAmountStr(e.target.value)}
                    placeholder="0.00"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-base sm:text-sm font-numeric font-bold"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">Moneda</label>
                  <select
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-sm font-display font-bold"
                  >
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 min-[400px]:grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">Tipo</label>
                  <select
                    value={voucherType}
                    onChange={(e) => setVoucherType(e.target.value as InvoiceVoucherType)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1.5 text-xs font-bold"
                  >
                    {INVOICE_VOUCHER_TYPES.map((vt) => (
                      <option key={vt} value={vt}>
                        {vt}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">N° (opc.)</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={invoiceNumber}
                    onChange={(e) => setInvoiceNumber(e.target.value)}
                    placeholder="0001-0042"
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 py-1.5 text-xs font-numeric"
                  />
                </div>
                <div className="col-span-2 min-[400px]:col-span-1">
                  <label className="block text-xs font-bold text-[#7B583E] mb-0.5">Fecha</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-2 py-1.5 text-xs font-numeric"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#7B583E] mb-0.5">
                  Nota o concepto (opcional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Ej. Clases grupales diciembre"
                  className="w-full rounded-2xl border-2 border-[#4A2E1B] bg-[#FFFDF7] px-3 py-1.5 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 rounded-2xl border-2 border-[#4A2E1B]/20 bg-[#E8F2DF]/55 px-3 py-2 text-xs font-semibold text-[#4A2E1B] cursor-pointer">
                <input
                  type="checkbox"
                  checked={alsoAddIncome}
                  onChange={(e) => setAlsoAddIncome(e.target.checked)}
                  className="accent-[#3C6E29]"
                />
                <span>
                  {editingInvoice
                    ? 'Ya la cobré (incluir importe en Ingresos del mes)'
                    : 'Ya lo cobré (registrar también como Ingreso del mes)'}
                </span>
              </label>

              <div className="modal-footer-sticky flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="doodle-pill-btn bg-[#FFFDF7] px-4 py-2 text-xs font-bold cursor-pointer min-h-[40px]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-5 py-2 text-xs font-display font-bold cursor-pointer disabled:opacity-50 min-h-[40px]"
                >
                  {busy ? 'Guardando...' : editingInvoice ? 'Guardar cambios' : 'Guardar factura'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Invoice File Modal */}
      {previewState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#4A2E1B]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewState(null);
          }}
        >
          <div className="doodle-card max-w-2xl w-full p-4 space-y-3 max-h-[90dvh] flex flex-col">
            <div className="flex items-center justify-between gap-2 shrink-0">
              <div className="min-w-0">
                <h3 className="font-display text-base font-bold text-[#4A2E1B] truncate">
                  {previewState.invoice.voucherType} · {previewState.invoice.activity}
                </h3>
                <p className="text-xs text-[#7B583E] truncate">
                  {previewState.invoice.fileName}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewState.url}
                  download={previewState.invoice.fileName || 'factura'}
                  className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-3 py-1 text-xs font-display font-bold inline-flex items-center gap-1"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Descargar</span>
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewState(null)}
                  aria-label="Cerrar"
                  className="w-8 h-8 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-[300px] rounded-2xl border-2 border-[#4A2E1B]/25 bg-[#FBF5E6] overflow-hidden flex items-center justify-center">
              {previewState.mimeType.startsWith('image/') ? (
                <img
                  src={previewState.url}
                  alt={previewState.invoice.fileName}
                  className="max-h-[65dvh] w-auto object-contain"
                />
              ) : (
                <iframe
                  src={previewState.url}
                  title={previewState.invoice.fileName}
                  className="w-full h-[65dvh] border-0"
                />
              )}
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(crossDeviceFileNotice)}
        title="Archivo guardado en otro dispositivo"
        message={
          crossDeviceFileNotice
            ? `La factura (${crossDeviceFileNotice.voucherType} · ${formatMoney(
                crossDeviceFileNotice.amount,
                crossDeviceFileNotice.currency
              )}) ya está sincronizada en todos tus dispositivos, pero el archivo original (${
                crossDeviceFileNotice.fileName
              }) queda guardado solo en el dispositivo donde lo subiste. ¿Querés adjuntar una copia también acá?`
            : ''
        }
        confirmLabel="Adjuntar copia acá"
        onCancel={() => setCrossDeviceFileNotice(null)}
        onConfirm={() => {
          const target = crossDeviceFileNotice;
          setCrossDeviceFileNotice(null);
          if (!target) return;
          reattachTargetRef.current = target;
          reattachInputRef.current?.click();
        }}
      />

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title="¿Eliminar factura?"
        message="Se borrará esta factura de tu carpeta mensual. Los ingresos que hayas cargado aparte no se eliminarán."
        confirmLabel="Sí, eliminar"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          const id = deleteTarget.id;
          setDeleteTarget(null);
          void onDeleteInvoice(id);
        }}
      />
    </div>
  );
}
