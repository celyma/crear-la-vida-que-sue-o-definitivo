import React from 'react';
import { Cloud, CloudOff, Lock, LogOut } from 'lucide-react';
import { AUTHORIZED_EMAIL } from '../lib/firebase.ts';
import { ILLUSTRATIONS, type SectionId } from '../types.ts';
import { IllustrationImg } from './DoodleChrome.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

export interface NavItem {
  id: SectionId;
  label: string;
  shortLabel: string;
  iconSrc: string;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'inicio', label: 'Inicio', shortLabel: 'Inicio', iconSrc: ILLUSTRATIONS.inicio },
  {
    id: 'movimientos',
    label: 'Movimientos',
    shortLabel: 'Movim.',
    iconSrc: ILLUSTRATIONS.movimientos,
  },
  { id: 'metas', label: 'Sueños y metas', shortLabel: 'Metas', iconSrc: ILLUSTRATIONS.metas },
  {
    id: 'presupuesto',
    label: 'Presupuesto',
    shortLabel: 'Presup.',
    iconSrc: ILLUSTRATIONS.presupuesto,
  },
  { id: 'historial', label: 'Historial', shortLabel: 'Historial', iconSrc: ILLUSTRATIONS.historial },
  {
    id: 'configuracion',
    label: 'Configuración',
    shortLabel: 'Ajustes',
    iconSrc: ILLUSTRATIONS.configuracion,
  },
];

interface NavigationProps {
  activeSection: SectionId;
  onSelect: (section: SectionId) => void;
  pinEnabled: boolean;
  isOnline: boolean;
  onLock: () => void;
  onSignOut: () => void;
}

export function Navigation({
  activeSection,
  onSelect,
  pinEnabled,
  isOnline,
  onLock,
  onSignOut,
}: NavigationProps) {
  return (
    <>
      {/* Desktop & Tablet Native App Sidebar */}
      <aside
        aria-label="Navegación principal"
        className="hidden md:flex md:flex-col md:w-56 lg:w-64 shrink-0 h-full px-3 lg:px-4 py-4 justify-between border-r-2 border-[#4A2E1B]/15 bg-[#FBF5E6]"
      >
        <div className="space-y-3">
          {/* Approved hero mason jar emblem */}
          <div className="flex flex-col items-center text-center pt-0.5">
            <IllustrationImg
              src={ILLUSTRATIONS.inicio}
              alt="Frasquito de ahorros"
              className="w-24 h-24 lg:w-28 lg:h-28"
            />
          </div>

          <nav className="space-y-1.5">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelect(item.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-full text-left transition-all duration-150 active:scale-[0.98] cursor-pointer border-2 ${
                    active
                      ? 'bg-[#FCE79C] border-[#4A2E1B] shadow-[0_3px_0_#E5C86D] font-bold text-[#4A2E1B]'
                      : 'bg-transparent border-transparent hover:bg-[#FFFDF7]/85 hover:border-[#4A2E1B]/25 font-semibold text-[#4A2E1B]'
                  }`}
                >
                  <IllustrationImg
                    src={item.iconSrc}
                    alt=""
                    className="w-10 h-10 lg:w-11 lg:h-11 shrink-0"
                  />
                  <span className="font-display text-sm lg:text-[15px] whitespace-nowrap truncate">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-1.5 pt-2 border-t border-[#4A2E1B]/15">
          <div className="px-2.5 py-1.5 rounded-2xl bg-[#FFFDF7]/90 border border-[#4A2E1B]/20 flex items-center gap-2 text-[11px] font-semibold text-[#4A2E1B]">
            {isOnline ? (
              <Cloud className="w-3.5 h-3.5 text-[#3C6E29] shrink-0" />
            ) : (
              <CloudOff className="w-3.5 h-3.5 text-[#B85B14] shrink-0" />
            )}
            <span className="truncate" title={AUTHORIZED_EMAIL}>
              {isOnline ? 'Nube: celymadu' : 'Modo sin conexión'}
            </span>
          </div>
          <div className="pt-0.5">
            <PWAInstallButton compact />
          </div>
          {pinEnabled && (
            <button
              type="button"
              onClick={onLock}
              className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FFFDF7] transition-colors cursor-pointer"
            >
              <Lock className="w-4 h-4 shrink-0" />
              <span className="whitespace-nowrap">Bloquear con PIN</span>
            </button>
          )}
          <button
            type="button"
            onClick={onSignOut}
            className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#7B583E] hover:text-[#4A2E1B] hover:bg-[#FFFDF7] transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span className="whitespace-nowrap">Cerrar sesión</span>
          </button>
        </div>
      </aside>

      {/* Mobile Native Bottom Tab Bar (docked in flex column) */}
      <nav
        aria-label="Navegación móvil"
        className="md:hidden order-2 shrink-0 z-40 bg-[#FFFDF7]/95 backdrop-blur-md border-t-2 border-[#4A2E1B] pb-safe shadow-[0_-4px_16px_rgba(74,46,27,0.08)]"
      >
        <div className="grid grid-cols-6 items-center h-[68px] px-1 gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center justify-center py-1 px-0.5 rounded-2xl transition-all duration-150 active:scale-95 cursor-pointer min-h-[52px] ${
                  active ? 'bg-[#FCE79C] border-2 border-[#4A2E1B]' : 'bg-transparent border-2 border-transparent'
                }`}
              >
                <IllustrationImg src={item.iconSrc} alt="" className="w-8 h-8" />
                <span
                  className={`text-[10px] leading-tight mt-0.5 truncate max-w-full px-0.5 ${
                    active ? 'font-bold text-[#4A2E1B]' : 'font-semibold text-[#7B583E]'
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
