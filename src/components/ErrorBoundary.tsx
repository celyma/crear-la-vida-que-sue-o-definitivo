import React, { Component, type ReactNode } from 'react';
import { ILLUSTRATIONS } from '../types.ts';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error.message || 'Ocurrió un inconveniente inesperado.',
    };
  }

  override render() {
    if (this.state.hasError) {
      let friendly = 'No pudimos completar esta operación. Tus datos guardados permanecen seguros.';
      if (this.state.errorMessage.includes('Missing or insufficient permissions')) {
        friendly = 'No tienes permisos para realizar esta acción o tu sesión expiró.';
      }
      return (
        <div className="h-[100dvh] w-full overflow-hidden flex items-center justify-center p-4 bg-[#FBF5E6] text-[#4A2E1B]">
          <div className="doodle-card max-w-md w-full p-6 text-center space-y-4">
            <img
              src={ILLUSTRATIONS.estadoVacio}
              alt="Frasco de aviso"
              className="w-24 h-24 mx-auto object-contain"
              draggable={false}
            />
            <h1 className="font-display text-2xl font-bold">Algo necesita atención</h1>
            <p className="text-sm text-[#7B583E] leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="doodle-pill-btn bg-[#FCE79C] hover:bg-[#F6D55C] px-6 py-2.5 font-display font-semibold text-sm cursor-pointer"
            >
              Recargar aplicación
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
