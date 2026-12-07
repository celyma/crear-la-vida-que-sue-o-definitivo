import React from 'react';
import { AlertCircle, Check, Cloud, CloudOff, Loader2, Lock, LogOut } from 'lucide-react';
import { ILLUSTRATIONS, type SaveStatus, type SectionId, type TransactionType } from '../types.ts';
import { IllustrationImg } from './DoodleChrome.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export interface NavItem {
  id: SectionId;
  label: string;
  shortLabel: string;
  iconSrc: string;
  isPhotoIcon?: boolean;
  group: 'main' | 'planning' | 'system';
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Inicio', shortLabel: 'Inicio', iconSrc: ILLUSTRATIONS.inicio, group: 'main' },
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
    id: 'configuracion',
    label: 'Configuración',
    shortLabel: 'Ajustes',
    iconSrc: ILLUSTRATIONS.configuracion,
    group: 'system',
  },
];

interface NavigationProps {
  activeSection: SectionId;
  onSelect: (section: SectionId) => void;
  onQuickAddTransaction: (type: TransactionType) => void;
  pinEnabled: boolean;
  isOnline: boolean;
  saveStatus: SaveStatus;
  syncError: string | null;
  onLock: () => void;
  onSignOut: () => void;
}

export function Navigation({
  activeSection,
  onSelect,
  onQuickAddTransaction,
  pinEnabled,
  isOnline,
  saveStatus,
  syncError,
  onLock,
  onSignOut,
}: NavigationProps) {
  const mainItems = NAV_ITEMS.filter((i) => i.group === 'main');
  const planningItems = NAV_ITEMS.filter((i) => i.group === 'planning');
  const systemItems = NAV_ITEMS.filter((i) => i.group === 'system');

  const renderDesktopItem = (item: NavItem) => {
    const active = activeSection === item.id;
    const isAssistant = item.id === 'asistente';
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => onSelect(item.id)}
        aria-current={active ? 'page' : undefined}
        className={`w-full flex items-center gap-3 px-2.5 py-1.5 rounded-2xl text-left transition-all duration-150 active:scale-[0.98] cursor-pointer border-2 ${
          active
            ? 'bg-[#FCE79C] border-[#4A2E1B] shadow-[0_2px_0_#E5C86D] font-bold text-[#4A2E1B]'
            : isAssistant
            ? 'bg-[#FCE79C]/35 border-[#4A2E1B]/20 hover:bg-[#FCE79C]/65 hover:border-[#4A2E1B]/45 font-bold text-[#4A2E1B]'
            : 'bg-transparent border-transparent hover:bg-[#FBF5E6] hover:border-[#4A2E1B]/20 font-semibold text-[#4A2E1B]'
        }`}
      >
        {item.isPhotoIcon ? (
          <img
            src={item.iconSrc}
            alt=""
            className="w-9 h-9 lg:w-10 lg:h-10 rounded-xl border border-[#4A2E1B]/45 object-contain p-0.5 shrink-0 bg-[#FAF4E4]"
            draggable={false}
          />
        ) : (
          <IllustrationImg src={item.iconSrc} alt="" className="w-9 h-9 lg:w-10 lg:h-10 shrink-0" />
        )}
        <span className="font-display text-[13.5px] lg:text-sm whitespace-nowrap truncate">
          {item.label}
        </span>
      </button>
    );
  };

  const mobileTabs = NAV_ITEMS.filter((i) =>
    ['inicio', 'asistente', 'movimientos', 'facturacion', 'metas'].includes(i.id)
  );

  return (
    <>
      {/* Desktop Native App Sidebar (PC & Landscape Large Tablets >= 1024px) */}
      <aside
        aria-label="Navegación principal"
        className="hidden lg:flex lg:flex-col lg:w-[272px] shrink-0 h-full px-3 py-2.5 justify-between border-r-2 border-[#4A2E1B]/15 bg-[#FFFDF7] overflow-hidden"
      >
        <div className="space-y-2 min-h-0">
          {/* Native App Brand Header */}
          <div className="flex items-center gap-2.5 px-1">
            <IllustrationImg
              src={ILLUSTRATIONS.inicio}
              alt="Frasquito de ahorros"
              className="w-12 h-12 shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-base text-[#4A2E1B] leading-tight truncate">
                Creando la vida
              </p>
              <p className="text-[10.5px] font-semibold text-[#7B583E] truncate">
                Espacio privado
              </p>
            </div>
          </div>

          {/* Native Quick Actions (accessible from every section on PC) */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onQuickAddTransaction('income')}
              className="doodle-pill-btn bg-[#E8F2DF] hover:bg-[#D8EAC8] px-2 py-1.5 flex items-center justify-center gap-1.5 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarIngreso} alt="" className="w-5 h-5" />
              <span>+ Ingreso</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickAddTransaction('expense')}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-2 py-1.5 flex items-center justify-center gap-1.5 text-xs font-display font-bold text-[#4A2E1B] cursor-pointer whitespace-nowrap"
            >
              <IllustrationImg src={ILLUSTRATIONS.agregarGasto} alt="" className="w-5 h-5" />
              <span>+ Gasto</span>
            </button>
          </div>

          {/* Grouped Native Navigation */}
          <nav className="space-y-1.5">
            <div className="space-y-0.5">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#7B583E]/80">
                Principal
              </p>
              {mainItems.map(renderDesktopItem)}
            </div>

            <div className="space-y-0.5">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#7B583E]/80">
                Planificación
              </p>
              {planningItems.map(renderDesktopItem)}
            </div>

            <div className="space-y-0.5">
              <p className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#7B583E]/80">
                Sistema
              </p>
              {systemItems.map(renderDesktopItem)}
            </div>
          </nav>
        </div>

        {/* Docked Account & Sync Status Footer */}
        <div className="space-y-1.5 pt-2 border-t-2 border-[#4A2E1B]/10 shrink-0">
          <div
            className={`px-2.5 py-1 rounded-2xl border flex items-center gap-2 text-[11px] font-semibold ${
              !isOnline
                ? 'bg-[#FCE79C]/60 border-[#4A2E1B]/30 text-[#4A2E1B]'
                : syncError
                ? 'bg-[#FAD3CB] border-[#4A2E1B]/40 text-[#4A2E1B]'
                : saveStatus === 'saving'
                ? 'bg-[#FCE79C]/60 border-[#4A2E1B]/25 text-[#4A2E1B]'
                : 'bg-[#FBF5E6] border-[#4A2E1B]/15 text-[#4A2E1B]'
            }`}
          >
            {!isOnline ? (
              <CloudOff className="w-3.5 h-3.5 text-[#B85B14] shrink-0" />
            ) : syncError ? (
              <AlertCircle className="w-3.5 h-3.5 text-[#C5422D] shrink-0" />
            ) : saveStatus === 'saving' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B85B14] shrink-0" />
            ) : saveStatus === 'saved' ? (
              <Check className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />
            ) : (
              <Cloud className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />
            )}
            <span className="truncate">
              {!isOnline
                ? 'Sin conexión · Local'
                : syncError
                ? syncError
                : saveStatus === 'saving'
                ? 'Guardando...'
                : saveStatus === 'saved'
                ? 'Sincronizado'
                : 'Nube privada activa'}
            </span>
          </div>

          <PWAInstallButton compact />

          <div className={`grid gap-1 ${pinEnabled ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {pinEnabled && (
              <button
                type="button"
                onClick={onLock}
                title="Bloquear con PIN"
                className="flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-full text-[11px] font-bold text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FBF5E6] border border-[#4A2E1B]/15 transition-colors cursor-pointer whitespace-nowrap"
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>Bloquear</span>
              </button>
            )}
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

      {/* Mobile & Tablet Spacious Bottom Tab Bar (5 Core Destinations + Full Hub in Inicio) */}
      <nav
        aria-label="Navegación móvil y tablet"
        className="lg:hidden order-2 shrink-0 z-40 bg-[#FFFDF7]/95 backdrop-blur-md border-t-2 border-[#4A2E1B] pb-safe shadow-[0_-4px_16px_rgba(74,46,27,0.08)]"
      >
        <div className="max-w-xl mx-auto grid grid-cols-5 items-center h-[52px] sm:h-[58px] px-1 sm:px-1.5 gap-0.5 sm:gap-1">
          {mobileTabs.map((item) => {
            const active = activeSection === item.id;
            const isAssistant = item.id === 'asistente';
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex flex-col items-center justify-center py-0.5 sm:py-1 px-0.5 sm:px-1 rounded-xl transition-all duration-150 active:scale-95 cursor-pointer min-h-[44px] sm:min-h-[48px] min-w-0 ${
                  active
                    ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]'
                    : isAssistant
                    ? 'bg-[#FCE79C]/40 border-2 border-[#4A2E1B]/25'
                    : 'bg-transparent border-2 border-transparent'
                }`}
              >
                {item.isPhotoIcon ? (
                  <img
                    src={item.iconSrc}
                    alt=""
                    className="w-5 h-5 sm:w-7 sm:h-7 rounded-lg border border-[#4A2E1B]/40 object-contain p-0.5 shrink-0 bg-[#FAF4E4]"
                    draggable={false}
                  />
                ) : (
                  <IllustrationImg src={item.iconSrc} alt="" className="w-5 h-5 sm:w-7 sm:h-7 shrink-0" />
                )}
                <span
                  className={`text-[9.5px] sm:text-[11px] leading-tight mt-0.5 truncate max-w-full ${
                    active || isAssistant ? 'font-bold text-[#4A2E1B]' : 'font-semibold text-[#7B583E]'
                  }`}
                >
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
