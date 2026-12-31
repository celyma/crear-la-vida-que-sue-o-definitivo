import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  Eye,
  EyeOff,
  LayoutGrid,
  Loader2,
  Lock,
  LogOut,
  Plus,
  X,
} from 'lucide-react';
import { ILLUSTRATIONS, type SaveStatus, type SectionId, type TransactionType } from '../types.ts';
import { IllustrationImg, PhotoIllustrationImg } from './DoodleChrome.tsx';
import { IconProyeccion } from './icons/ProyeccionIcons.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export interface NavItem {
  id: SectionId;
  label: string;
  shortLabel: string;
  iconSrc?: string;
  isPhotoIcon?: boolean;
  renderCustomIcon?: (className: string) => React.ReactNode;
  group: 'main' | 'planning' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Inicio', shortLabel: 'Inicio', iconSrc: ILLUSTRATIONS.inicio, group: 'main' },
  {
    id: 'agenda',
    label: 'Agenda y tareas',
    shortLabel: 'Agenda',
    iconSrc: ILLUSTRATIONS.agenda,
    isPhotoIcon: true,
    group: 'main',
  },
  {
    id: 'avisos',
    label: 'Avisos y tareas',
    shortLabel: 'Avisos',
    iconSrc: ILLUSTRATIONS.avisos,
    isPhotoIcon: true,
    group: 'main',
  },
  {
    id: 'asistente',
    label: 'Clara · Asistente',
    shortLabel: 'Clara',
    iconSrc: ILLUSTRATIONS.contadoraAvatar,
    isPhotoIcon: true,
    group: 'main',
  },
  {
    id: 'movimientos',
    label: 'Movimientos',
    shortLabel: 'Movim.',
    iconSrc: ILLUSTRATIONS.movimientos,
    group: 'main',
  },
  {
    id: 'facturacion',
    label: 'Facturación',
    shortLabel: 'Facturas',
    iconSrc: ILLUSTRATIONS.facturacion,
    isPhotoIcon: true,
    group: 'main',
  },
  {
    id: 'metas',
    label: 'Sueños y metas',
    shortLabel: 'Metas',
    iconSrc: ILLUSTRATIONS.metas,
    group: 'planning',
  },
  {
    id: 'proyeccion',
    label: 'Proyección',
    shortLabel: 'Proyec.',
    renderCustomIcon: (className) => <IconProyeccion className={className} />,
    group: 'planning',
  },
  {
    id: 'presupuesto',
    label: 'Presupuesto',
    shortLabel: 'Presup.',
    iconSrc: ILLUSTRATIONS.presupuesto,
    group: 'planning',
  },
  {
    id: 'historial',
    label: 'Historial',
    shortLabel: 'Historial',
    iconSrc: ILLUSTRATIONS.historial,
    group: 'planning',
  },
  {
    id: 'crecimiento',
    label: 'Crecimiento',
    shortLabel: 'Crecim.',
    iconSrc: ILLUSTRATIONS.crecimiento,
    isPhotoIcon: true,
    group: 'planning',
  },
  {
    id: 'fitness',
    label: 'Cuidado personal',
    shortLabel: 'Cuidado',
    iconSrc: ILLUSTRATIONS.cuidadoPersonal,
    isPhotoIcon: false,
    group: 'planning',
  },
  {
    id: 'configuracion',
    label: 'Configuración',
    shortLabel: 'Ajustes',
    iconSrc: ILLUSTRATIONS.configuracion,
    group: 'system',
  },
];

const MOBILE_LEFT_TAB_IDS: SectionId[] = ['inicio', 'agenda'];
const MOBILE_RIGHT_TAB_IDS: SectionId[] = ['movimientos'];

interface NavigationProps {
  activeSection: SectionId;
  onSelect: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType) => void;
  pinEnabled: boolean;
  discreetMode?: boolean;
  onToggleDiscreetMode?: () => void;
  isOnline: boolean;
  hasPendingCloudWrites?: boolean;
  saveStatus: SaveStatus;
  syncError: string | null;
  cloudSyncing?: boolean;
  onSyncNow?: () => void;
  hasClaraAlerts?: boolean;
  onLock: () => void;
  onSignOut: () => void;
}

export function Navigation({
  activeSection,
  onSelect,
  onQuickAddTransaction,
  pinEnabled,
  discreetMode = false,
  onToggleDiscreetMode,
  isOnline,
  hasPendingCloudWrites = false,
  saveStatus,
  syncError,
  cloudSyncing = false,
  onSyncNow,
  hasClaraAlerts = false,
  onLock,
  onSignOut,
}: NavigationProps) {
  const [moreDrawerOpen, setMoreDrawerOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const mainItems = NAV_ITEMS.filter((i) => i.group === 'main');
  const planningItems = NAV_ITEMS.filter((i) => i.group === 'planning');
  const systemItems = NAV_ITEMS.filter((i) => i.group === 'system');

  const mobileLeftTabs = NAV_ITEMS.filter((i) => MOBILE_LEFT_TAB_IDS.includes(i.id));
  const mobileRightTabs = NAV_ITEMS.filter((i) => MOBILE_RIGHT_TAB_IDS.includes(i.id));
  const isOverflowSectionActive =
    !MOBILE_LEFT_TAB_IDS.includes(activeSection) && !MOBILE_RIGHT_TAB_IDS.includes(activeSection);

  useEffect(() => {
    if (!moreDrawerOpen && !quickAddOpen) return;
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setMoreDrawerOpen(false);
        setQuickAddOpen(false);
      }
    };
    const onPopState = () => {
      setMoreDrawerOpen(false);
      setQuickAddOpen(false);
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('popstate', onPopState);
    };
  }, [moreDrawerOpen, quickAddOpen]);

  const handleSelectSection = (id: SectionId) => {
    setMoreDrawerOpen(false);
    setQuickAddOpen(false);
    onSelect(id);
  };

  const renderDesktopItem = (item: NavItem) => {
    const active = activeSection === item.id;
    const isAssistant = item.id === 'asistente';
    const isAvisos = item.id === 'avisos';
    const shortcutNum = NAV_ITEMS.findIndex((n) => n.id === item.id) + 1;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectSection(item.id)}
        aria-current={active ? 'page' : undefined}
        title={`${item.label} (Alt+${shortcutNum})`}
        className={`relative w-full flex items-center gap-3 px-2.5 py-2 rounded-2xl text-left transition-all duration-150 active:scale-[0.98] cursor-pointer border-2 min-h-[54px] ${
          active
            ? 'bg-[#FCE79C] border-[#4A2E1B] shadow-[0_2px_0_#E5C86D] font-bold text-[#4A2E1B]'
            : isAssistant
            ? 'bg-[#FCE79C]/35 border-[#4A2E1B]/20 hover:bg-[#FCE79C]/65 hover:border-[#4A2E1B]/45 font-bold text-[#4A2E1B]'
            : 'bg-transparent border-transparent hover:bg-[#FBF5E6] hover:border-[#4A2E1B]/20 font-semibold text-[#4A2E1B]'
        }`}
      >
        <div className="relative shrink-0">
          {item.renderCustomIcon ? (
            item.renderCustomIcon('w-14 h-14')
          ) : item.isPhotoIcon ? (
            <PhotoIllustrationImg src={item.iconSrc || ''} alt="" framed className="w-14 h-14" />
          ) : (
            <IllustrationImg src={item.iconSrc || ''} alt="" className="w-14 h-14" />
          )}
          {isAvisos && hasClaraAlerts && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#4A2E1B] bg-[#F58E3C]"
            />
          )}
        </div>
        <span className="font-display text-[14.5px] whitespace-nowrap truncate flex-1">
          {item.label}
        </span>
      </button>
    );
  };

  const renderSyncIcon = () => {
    if (!isOnline) return <CloudOff className="w-3.5 h-3.5 text-[#B85B14] shrink-0" />;
    if (syncError) return <AlertCircle className="w-3.5 h-3.5 text-[#C5422D] shrink-0" />;
    if (saveStatus === 'saving' || cloudSyncing) {
      return <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B85B14] shrink-0" />;
    }
    if (saveStatus === 'saved') return <Check className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />;
    return <Cloud className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />;
  };

  const syncLabel = !isOnline
    ? hasPendingCloudWrites
      ? 'Offline · Pendiente subir'
      : 'Sin conexión · Local'
    : syncError
    ? syncError
    : cloudSyncing
    ? 'Sincronizando...'
    : saveStatus === 'saving'
    ? 'Guardando...'
    : hasPendingCloudWrites
    ? 'Subiendo cambios...'
    : saveStatus === 'saved'
    ? 'Sincronizado'
    : 'Nube privada activa';

  const renderMobileTab = (item: NavItem) => {
    const active = activeSection === item.id && !moreDrawerOpen;
    const isAssistant = item.id === 'asistente';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectSection(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`relative flex flex-col items-center justify-center py-1 px-0.5 min-[360px]:px-1 rounded-2xl transition-all duration-150 active:scale-95 cursor-pointer min-h-[54px] min-w-0 overflow-hidden ${
          active
            ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]'
            : isAssistant
            ? 'bg-[#FCE79C]/35 border-2 border-[#4A2E1B]/20'
            : 'bg-transparent border-2 border-transparent'
        }`}
      >
        <div className="relative">
          {item.renderCustomIcon ? (
            item.renderCustomIcon('w-8 h-8 min-[360px]:w-9 min-[360px]:h-9')
          ) : item.isPhotoIcon ? (
            <PhotoIllustrationImg src={item.iconSrc || ''} alt="" className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9" />
          ) : (
            <IllustrationImg src={item.iconSrc || ''} alt="" className="w-8 h-8 min-[360px]:w-9 min-[360px]:h-9" />
          )}
          {isAssistant && hasClaraAlerts && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-[#F58E3C] border border-[#4A2E1B]"
            />
          )}
        </div>
        <span
          className={`text-[10px] min-[360px]:text-[11px] leading-tight mt-0.5 truncate max-w-full ${
            active || isAssistant ? 'font-bold text-[#4A2E1B]' : 'font-semibold text-[#7B583E]'
          }`}
        >
          {item.shortLabel}
        </span>
      </button>
    );
  };

  const renderTabletRailButton = (item: NavItem) => {
    const active = activeSection === item.id;
    const isAssistant = item.id === 'asistente';
    const isAvisos = item.id === 'avisos';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelectSection(item.id)}
        aria-current={active ? 'page' : undefined}
        title={item.label}
        className={`relative w-full py-1.5 px-1 rounded-2xl flex flex-col items-center justify-center gap-1 transition-all active:scale-95 cursor-pointer border-2 min-h-[62px] ${
          active
            ? 'bg-[#FCE79C] border-[#4A2E1B] shadow-[0_2px_0_#E5C86D] text-[#4A2E1B]'
            : isAssistant
            ? 'bg-[#FCE79C]/35 border-[#4A2E1B]/20 text-[#4A2E1B]'
            : 'bg-transparent border-transparent hover:bg-[#FBF5E6] text-[#7B583E]'
        }`}
      >
        <div className="relative">
          {item.renderCustomIcon ? (
            item.renderCustomIcon('w-12 h-12')
          ) : item.isPhotoIcon ? (
            <PhotoIllustrationImg src={item.iconSrc || ''} alt="" framed className="w-12 h-12" />
          ) : (
            <IllustrationImg src={item.iconSrc || ''} alt="" className="w-12 h-12" />
          )}
          {isAvisos && hasClaraAlerts && (
            <span
              aria-hidden="true"
              className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#4A2E1B] bg-[#F58E3C]"
            />
          )}
        </div>
        <span className="text-[11px] font-display font-bold leading-tight truncate max-w-full">
          {item.shortLabel}
        </span>
      </button>
    );
  };

  return (
    <>
      {/* 1) TABLET NATIVE NAVIGATION RAIL (768px - 1023px: iPad / Android Tablet portrait & compact landscape) */}
      <aside
        aria-label="Barra lateral de tableta"
        className="hidden md:flex lg:hidden flex-col w-[104px] shrink-0 h-full px-1.5 py-2.5 justify-between border-r-2 border-[#4A2E1B]/15 bg-[#FFFDF7] overflow-hidden"
      >
        <div className="flex flex-col items-center gap-1.5 shrink-0 pb-2 border-b border-[#4A2E1B]/10">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onQuickAddTransaction('income')}
              title="+ Ingreso"
              aria-label="Agregar ingreso"
              className="w-11 h-11 rounded-full border-2 border-[#4A2E1B] bg-[#E8F2DF] hover:bg-[#D8EAC8] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-7 h-7" />
            </button>
            <button
              type="button"
              onClick={() => onQuickAddTransaction('expense')}
              title="+ Gasto"
              aria-label="Agregar gasto"
              className="w-11 h-11 rounded-full border-2 border-[#4A2E1B] bg-[#FCE79C] hover:bg-[#F6D55C] flex items-center justify-center cursor-pointer active:scale-95"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-7 h-7" />
            </button>
          </div>
          <span className="text-[10.5px] font-display font-bold text-[#7B583E]">Anotar</span>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col items-center gap-1.5 py-2">
          {mainItems.map(renderTabletRailButton)}
          <div className="w-12 border-t border-[#4A2E1B]/15 my-1 shrink-0" aria-hidden="true" />
          {planningItems.map(renderTabletRailButton)}
          <div className="w-12 border-t border-[#4A2E1B]/15 my-1 shrink-0" aria-hidden="true" />
          {systemItems.map(renderTabletRailButton)}
        </nav>

        <div className="shrink-0 pt-2 border-t border-[#4A2E1B]/10 flex flex-col items-center gap-1.5">
          <div
            title={syncLabel}
            className="w-10 h-8 rounded-full border border-[#4A2E1B]/20 bg-[#FBF5E6] flex items-center justify-center"
          >
            {renderSyncIcon()}
          </div>
          {onToggleDiscreetMode && (
            <button
              type="button"
              onClick={onToggleDiscreetMode}
              title={discreetMode ? 'Mostrar montos' : 'Ocultar montos (modo discreto)'}
              aria-label={discreetMode ? 'Mostrar montos' : 'Ocultar montos'}
              className={`w-11 h-10 rounded-full border border-[#4A2E1B]/20 flex items-center justify-center cursor-pointer ${
                discreetMode ? 'bg-[#FCE79C] text-[#4A2E1B]' : 'hover:bg-[#FCE79C]'
              }`}
            >
              {discreetMode ? (
                <EyeOff className="w-5 h-5 text-[#4A2E1B]" />
              ) : (
                <Eye className="w-5 h-5 text-[#7B583E]" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onLock}
            title={pinEnabled ? 'Bloquear con PIN' : 'Bloquear pantalla'}
            aria-label="Bloquear pantalla"
            className="w-11 h-10 rounded-full border border-[#4A2E1B]/20 hover:bg-[#FCE79C] flex items-center justify-center cursor-pointer"
          >
            <Lock className="w-5 h-5 text-[#4A2E1B]" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title="Cerrar sesión"
            aria-label="Cerrar sesión"
            className="w-11 h-10 rounded-full border border-[#4A2E1B]/20 hover:bg-[#FAD3CB] flex items-center justify-center cursor-pointer"
          >
            <LogOut className="w-5 h-5 text-[#7B583E]" />
          </button>
        </div>
      </aside>

      {/* 2) PC / LARGE LANDSCAPE TABLET NATIVE SIDEBAR (>= 1024px) */}
      <aside
        aria-label="Navegación principal"
        className="hidden lg:flex lg:flex-col lg:w-[274px] xl:w-[292px] shrink-0 h-full px-3.5 py-3 justify-between border-r-2 border-[#4A2E1B]/15 bg-[#FFFDF7] overflow-hidden"
      >
        <div className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
          <div className="flex items-center gap-3 px-1">
            <IllustrationImg
              src={ILLUSTRATIONS.inicio}
              alt="Frasquito de ahorros"
              className="w-[72px] h-[72px] shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-lg text-[#4A2E1B] leading-tight truncate">
                Creando la vida
              </p>
              <p className="text-xs font-semibold text-[#7B583E] truncate">
                Espacio privado
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onQuickAddTransaction('income')}
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-6 h-6" />
              <span>+ Ingreso</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAddTransaction('expense')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 py-2 flex items-center justify-center gap-1.5 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[42px]"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-6 h-6" />
              <span>+ Gasto</span>
            </button>
          </div>

          <nav className="space-y-3">
            <div className="space-y-1">
              <p className="px-2 text-xs font-display font-bold text-[#7B583E]">
                Día a día
              </p>
              {mainItems.map(renderDesktopItem)}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-xs font-display font-bold text-[#7B583E]">
                Planificación y metas
              </p>
              {planningItems.map(renderDesktopItem)}
            </div>

            <div className="space-y-1">
              <p className="px-2 text-xs font-display font-bold text-[#7B583E]">
                Cuenta y tarifas
              </p>
              {systemItems.map(renderDesktopItem)}
            </div>
          </nav>
        </div>

        <div className="space-y-1.5 pt-2 border-t-2 border-[#4A2E1B]/10 shrink-0">
          <button
            type="button"
            disabled={!isOnline || cloudSyncing || !onSyncNow}
            onClick={() => onSyncNow?.()}
            title={isOnline ? 'Tocá para sincronizar y buscar actualizaciones ahora' : 'Sin conexión'}
            className={`w-full px-2.5 py-1 rounded-2xl border flex items-center gap-2 text-[11px] font-semibold text-left transition-colors ${
              !isOnline
                ? 'bg-[#FCE79C]/60 border-[#4A2E1B]/30 text-[#4A2E1B]'
                : syncError
                ? 'bg-[#FAD3CB] border-[#4A2E1B]/40 text-[#4A2E1B]'
                : saveStatus === 'saving' || cloudSyncing
                ? 'bg-[#FCE79C]/60 border-[#4A2E1B]/25 text-[#4A2E1B]'
                : 'bg-[#FBF5E6] border-[#4A2E1B]/15 text-[#4A2E1B] hover:bg-[#FCE79C]/45 cursor-pointer'
            }`}
          >
            {renderSyncIcon()}
            <span className="truncate">{syncLabel}</span>
          </button>

          {onToggleDiscreetMode && (
            <button
              type="button"
              onClick={onToggleDiscreetMode}
              title="Ocultar o mostrar montos en pantalla"
              className={`w-full flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-full text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                discreetMode
                  ? 'bg-[#FCE79C] border-[#4A2E1B] text-[#4A2E1B]'
                  : 'bg-[#FFFDF7] border-[#4A2E1B]/15 text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FBF5E6]'
              }`}
            >
              {discreetMode ? (
                <EyeOff className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <Eye className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{discreetMode ? 'Montos ocultos' : 'Ocultar montos'}</span>
            </button>
          )}

          <PWAInstallButton compact />

          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={onLock}
              title={pinEnabled ? 'Bloquear con PIN' : 'Bloquear pantalla'}
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-full text-[11px] font-bold text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FBF5E6] border border-[#4A2E1B]/15 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 shrink-0" />
              <span>Bloquear</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              title="Cerrar sesión"
              className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-full text-[11px] font-bold text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FBF5E6] border border-[#4A2E1B]/15 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5 shrink-0" />
              <span>Salir</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Floating Quick Add Menu (+ Ingreso / + Gasto) triggered by Center Yellow FAB */}
      {quickAddOpen && (
        <div
          className="md:hidden fixed inset-0 z-40 bg-[#4A2E1B]/25 backdrop-blur-[1px]"
          onClick={() => setQuickAddOpen(false)}
          aria-hidden="true"
        />
      )}

      {quickAddOpen && (
        <div className="md:hidden fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 z-50 max-w-[calc(100%-1rem)] flex items-center gap-1.5 min-[360px]:gap-2.5 px-2 min-[360px]:px-3 py-1.5 min-[360px]:py-2 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7] shadow-[0_6px_20px_rgba(74,46,27,0.22)]">
          <button
            type="button"
            onClick={() => {
              setQuickAddOpen(false);
              onQuickAddTransaction('income');
            }}
            className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2.5 min-[360px]:px-3.5 py-1.5 min-[360px]:py-2 flex items-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[40px] min-[360px]:min-h-[42px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-4 h-4 min-[360px]:w-5 min-[360px]:h-5" />
            <span>+ Ingreso</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQuickAddOpen(false);
              onQuickAddTransaction('expense');
            }}
            className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2.5 min-[360px]:px-3.5 py-1.5 min-[360px]:py-2 flex items-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap min-h-[40px] min-[360px]:min-h-[42px]"
          >
            <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-4 h-4 min-[360px]:w-5 min-[360px]:h-5" />
            <span>+ Gasto</span>
          </button>
        </div>
      )}

      {/* 3) MOBILE NATIVE BOTTOM TAB BAR (< 768px) WITH CENTER '+' FAB */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden order-2 shrink-0 z-40 bg-[#FFFDF7]/95 backdrop-blur-md border-t-2 border-[#4A2E1B] pb-safe shadow-[0_-4px_16px_rgba(74,46,27,0.08)]"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 items-center h-[62px] min-[360px]:h-[66px] px-1 min-[360px]:px-2 gap-0.5 min-[360px]:gap-1">
          {mobileLeftTabs.map(renderMobileTab)}

          <div className="flex items-center justify-center min-w-0">
            <button
              type="button"
              onClick={() => {
                setMoreDrawerOpen(false);
                setQuickAddOpen((v) => !v);
              }}
              aria-expanded={quickAddOpen}
              aria-label="Registrar ingreso o gasto"
              className={`-mt-3 min-[360px]:-mt-4 w-12 h-12 min-[360px]:w-14 min-[360px]:h-14 rounded-full border-2 border-[#4A2E1B] flex items-center justify-center shadow-[0_3px_0_#E5C86D] active:scale-95 transition-transform cursor-pointer shrink-0 ${
                quickAddOpen ? 'bg-[#F58E3C] text-[#FFFDF7]' : 'bg-[#F6D55C] text-[#4A2E1B]'
              }`}
            >
              {quickAddOpen ? (
                <X className="w-6 h-6 min-[360px]:w-7 min-[360px]:h-7 stroke-[2.6]" />
              ) : (
                <Plus className="w-6 h-6 min-[360px]:w-7 min-[360px]:h-7 stroke-[2.8]" />
              )}
            </button>
          </div>

          {mobileRightTabs.map(renderMobileTab)}

          <button
            type="button"
            onClick={() => {
              setQuickAddOpen(false);
              setMoreDrawerOpen((v) => !v);
            }}
            aria-expanded={moreDrawerOpen}
            aria-label="Más secciones y opciones"
            className={`relative flex flex-col items-center justify-center py-1 px-0.5 min-[360px]:px-1 rounded-2xl transition-all duration-150 active:scale-95 cursor-pointer min-h-[54px] min-w-0 overflow-hidden ${
              moreDrawerOpen || isOverflowSectionActive
                ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]'
                : 'bg-transparent border-2 border-transparent'
            }`}
          >
            <div className="relative">
              <LayoutGrid className="w-6 h-6 min-[360px]:w-7 min-[360px]:h-7 text-[#4A2E1B] shrink-0" />
              {(isOverflowSectionActive || hasClaraAlerts) && !moreDrawerOpen && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 w-2.5 h-2.5 rounded-full bg-[#F58E3C] border border-[#4A2E1B]"
                />
              )}
            </div>
            <span
              className={`text-[10px] min-[360px]:text-[11px] leading-tight mt-0.5 truncate max-w-full ${
                moreDrawerOpen || isOverflowSectionActive
                  ? 'font-bold text-[#4A2E1B]'
                  : 'font-semibold text-[#7B583E]'
              }`}
            >
              Más
            </span>
          </button>
        </div>
      </nav>

      {/* Mobile Native Bottom Sheet for Full App Menu */}
      {moreDrawerOpen && (
        <div
          className="md:hidden fixed inset-0 z-50 flex items-end bg-[#4A2E1B]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Todas las secciones de la app"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMoreDrawerOpen(false);
          }}
        >
          <div className="w-full rounded-t-[24px] min-[360px]:rounded-t-[26px] border-t-2 border-x-2 border-[#4A2E1B] bg-[#FFFDF7] px-2.5 min-[360px]:px-3.5 pt-2 min-[360px]:pt-2.5 pb-safe max-h-[88dvh] overflow-y-auto overscroll-contain space-y-2.5 min-[360px]:space-y-3 shadow-[0_-8px_28px_rgba(74,46,27,0.2)]">
            <div className="w-10 h-1.5 rounded-full bg-[#4A2E1B]/25 mx-auto" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-display font-bold text-sm min-[360px]:text-base text-[#4A2E1B] truncate">
                  Todas las secciones
                </h2>
                <p className="text-[10.5px] min-[360px]:text-[11px] text-[#7B583E] inline-flex items-center gap-1 truncate max-w-full">
                  {renderSyncIcon()}
                  <span className="truncate">{syncLabel}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMoreDrawerOpen(false)}
                aria-label="Cerrar menú"
                className="w-9 h-9 rounded-full border-2 border-[#4A2E1B] bg-[#FBF5E6] flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-4 h-4 text-[#4A2E1B]" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 min-[360px]:gap-2">
              <button
                type="button"
                onClick={() => {
                  setMoreDrawerOpen(false);
                  onQuickAddTransaction('income');
                }}
                className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 min-[360px]:px-3 py-1.5 min-[360px]:py-2 flex items-center justify-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[42px] min-[360px]:min-h-[44px]"
              >
                <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5" />
                <span>+ Ingreso</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreDrawerOpen(false);
                  onQuickAddTransaction('expense');
                }}
                className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2 min-[360px]:px-3 py-1.5 min-[360px]:py-2 flex items-center justify-center gap-1 min-[360px]:gap-1.5 text-[11px] min-[360px]:text-xs font-display font-bold text-[#4A2E1B] cursor-pointer min-h-[42px] min-[360px]:min-h-[44px]"
              >
                <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5" />
                <span>+ Gasto</span>
              </button>
            </div>

            <div className="space-y-3.5">
              {(
                [
                  {
                    title: 'Día a día',
                    items: mainItems,
                    gridClass: 'grid-cols-2 min-[460px]:grid-cols-3',
                  },
                  {
                    title: 'Planificación y metas',
                    items: planningItems,
                    gridClass: 'grid-cols-2',
                  },
                  {
                    title: 'Cuenta y tarifas',
                    items: systemItems,
                    gridClass: 'grid-cols-1',
                  },
                ] as const
              ).map((group) => (
                <div key={group.title} className="space-y-1.5">
                  <p className="px-1 text-xs font-display font-bold text-[#7B583E]">
                    {group.title}
                  </p>
                  <div className={`grid ${group.gridClass} gap-2`}>
                    {group.items.map((item) => {
                      const active = activeSection === item.id;
                      const isCompactSingle = group.items.length === 1;
                      const showAlertDot = item.id === 'avisos' && hasClaraAlerts;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleSelectSection(item.id)}
                          className={`relative rounded-2xl border-2 transition-transform active:scale-95 cursor-pointer min-w-0 ${
                            isCompactSingle
                              ? 'flex items-center justify-between gap-2.5 min-[360px]:gap-3 px-2.5 min-[360px]:px-3.5 py-2.5 min-[360px]:py-3 min-h-[82px]'
                              : 'flex flex-col items-center justify-center gap-1.5 min-[360px]:gap-2 text-center p-2 min-[360px]:p-3 min-h-[126px]'
                          } ${
                            active
                              ? 'bg-[#FCE79C] border-[#4A2E1B] shadow-[0_2px_0_#E5C86D]'
                              : 'bg-[#FBF5E6] border-[#4A2E1B]/20 hover:border-[#4A2E1B]'
                          }`}
                        >
                          <div className={`relative flex items-center ${isCompactSingle ? 'gap-2.5 min-[360px]:gap-3.5 min-w-0' : 'flex-col gap-1.5 min-[360px]:gap-2 max-w-full'}`}>
                            {item.renderCustomIcon ? (
                              item.renderCustomIcon('w-[72px] h-[72px]')
                            ) : item.isPhotoIcon ? (
                              <PhotoIllustrationImg src={item.iconSrc || ''} alt="" framed className="w-[72px] h-[72px]" />
                            ) : (
                              <IllustrationImg src={item.iconSrc || ''} alt="" className="w-[72px] h-[72px]" />
                            )}
                            {showAlertDot && (
                              <span
                                aria-hidden="true"
                                className="absolute -top-0.5 right-0 w-3.5 h-3.5 rounded-full bg-[#F58E3C] border-2 border-[#4A2E1B]"
                              />
                            )}
                            <span className="font-display font-bold text-xs min-[380px]:text-[13px] text-[#4A2E1B] leading-tight truncate max-w-full">
                              {isCompactSingle ? 'Ajustes, tarifas y privacidad' : item.id === 'asistente' ? 'Clara' : item.label}
                            </span>
                          </div>
                          {isCompactSingle && (
                            <span className="text-xs font-bold text-[#7B583E] shrink-0">Abrir ›</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-1.5 pb-2 flex flex-wrap items-center justify-between gap-1.5 border-t border-[#4A2E1B]/10">
              <PWAInstallButton compact />
              <div className="flex flex-wrap items-center gap-1 min-[360px]:gap-1.5 ml-auto">
                {onToggleDiscreetMode && (
                  <button
                    type="button"
                    onClick={onToggleDiscreetMode}
                    className={`doodle-pill-btn px-2.5 min-[360px]:px-3 py-1.5 text-[11px] min-[360px]:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[38px] min-[360px]:min-h-[40px] whitespace-nowrap ${
                      discreetMode ? 'bg-[#FCE79C]' : 'bg-[#FFFDF7]'
                    }`}
                  >
                    {discreetMode ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                    <span>{discreetMode ? 'Mostrar' : 'Discreto'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMoreDrawerOpen(false);
                    onLock();
                  }}
                  className="doodle-pill-btn bg-[#FFFDF7] px-2.5 min-[360px]:px-3 py-1.5 text-[11px] min-[360px]:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[38px] min-[360px]:min-h-[40px] whitespace-nowrap"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Bloquear</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMoreDrawerOpen(false);
                    onSignOut();
                  }}
                  className="doodle-pill-btn bg-[#FAD3CB]/70 px-2.5 min-[360px]:px-3 py-1.5 text-[11px] min-[360px]:text-xs font-display font-bold inline-flex items-center gap-1 cursor-pointer min-h-[38px] min-[360px]:min-h-[40px] whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Salir</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
