import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, RotateCcw } from 'lucide-react';

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 2.6;
const SNAP_EPSILON = 0.04;
const STEP_ZOOM = 0.15;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  const dx = t1.clientX - t2.clientX;
  const dy = t1.clientY - t2.clientY;
  return Math.hypot(dx, dy);
}

function getTouchMidpoint(t1: Touch, t2: Touch): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

function clampPan(
  panX: number,
  panY: number,
  zoom: number,
  vw: number,
  vh: number
): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const minX = vw - vw * zoom;
  const minY = vh - vh * zoom;
  return {
    x: clamp(panX, minX, 0),
    y: clamp(panY, minY, 0),
  };
}

function isZoomUiTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-zoom-ui="true"]'));
}

function isInteractiveDragTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest('input[type="range"], .kawaii-slider, textarea, [contenteditable="true"]'));
}

function canScrollInDirection(target: EventTarget | null, dx: number, dy: number): boolean {
  if (!(target instanceof Element)) return false;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  let node: Element | null = target;

  while (node && node !== document.body && node !== document.documentElement) {
    if (node.id === 'root') break;
    const style = window.getComputedStyle(node);
    if (horizontal) {
      const oy = style.overflowX;
      if ((oy === 'auto' || oy === 'scroll') && node.scrollWidth > node.clientWidth + 2) {
        if (dx > 0 && node.scrollLeft > 1) return true;
        if (dx < 0 && node.scrollLeft + node.clientWidth < node.scrollWidth - 1) return true;
      }
    } else {
      const ov = style.overflowY;
      if ((ov === 'auto' || ov === 'scroll') && node.scrollHeight > node.clientHeight + 2) {
        if (dy > 0 && node.scrollTop > 1) return true;
        if (dy < 0 && node.scrollTop + node.clientHeight < node.scrollHeight - 1) return true;
      }
    }
    node = node.parentElement;
  }

  return false;
}

export function TouchZoomController() {
  const [displayPct, setDisplayPct] = useState(100);

  useEffect(() => {
    const root = document.getElementById('root');
    if (!root) return;

    const state = {
      zoom: 1,
      panX: 0,
      panY: 0,
      pinching: false,
      startDist: 0,
      startZoom: 1,
      startMidX: 0,
      startMidY: 0,
      startPanX: 0,
      startPanY: 0,
      oneFingerActive: false,
      lastX: 0,
      lastY: 0,
      rafId: 0 as number | 0,
      lastReportedPct: 100,
    };

    const applyStylesNow = () => {
      const { zoom, panX, panY } = state;

      if (Math.abs(zoom - 1) < 0.001) {
        root.style.transform = '';
        root.style.transformOrigin = '';
        root.style.width = '';
        root.style.height = '';
        root.style.maxWidth = '';
        root.style.maxHeight = '';
        root.style.willChange = '';
      } else if (zoom < 1) {
        const pctSize = `${(100 / zoom).toFixed(4)}%`;
        root.style.width = pctSize;
        root.style.height = pctSize;
        root.style.maxWidth = 'none';
        root.style.maxHeight = 'none';
        root.style.transformOrigin = '0 0';
        root.style.transform = `scale(${zoom.toFixed(4)})`;
        root.style.willChange = 'transform';
      } else {
        root.style.width = '100%';
        root.style.height = '100%';
        root.style.maxWidth = 'none';
        root.style.maxHeight = 'none';
        root.style.transformOrigin = '0 0';
        root.style.transform = `translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`;
        root.style.willChange = 'transform';
      }

      const pct = Math.round(zoom * 100);
      if (pct !== state.lastReportedPct) {
        state.lastReportedPct = pct;
        setDisplayPct(pct);
      }
    };

    const scheduleApply = () => {
      if (state.rafId) return;
      state.rafId = window.requestAnimationFrame(() => {
        state.rafId = 0;
        applyStylesNow();
      });
    };

    const setZoomAroundPoint = (nextZoomRaw: number, focalX: number, focalY: number, snap = false) => {
      let nextZoom = clamp(nextZoomRaw, MIN_ZOOM, MAX_ZOOM);
      if (snap && Math.abs(nextZoom - 1) <= SNAP_EPSILON) {
        nextZoom = 1;
      }

      const vw = window.innerWidth;
      const vh = window.innerHeight;

      if (nextZoom <= 1) {
        state.zoom = nextZoom;
        state.panX = 0;
        state.panY = 0;
      } else {
        const contentX = (focalX - state.panX) / state.zoom;
        const contentY = (focalY - state.panY) / state.zoom;
        const clamped = clampPan(
          focalX - contentX * nextZoom,
          focalY - contentY * nextZoom,
          nextZoom,
          vw,
          vh
        );
        state.zoom = nextZoom;
        state.panX = clamped.x;
        state.panY = clamped.y;
      }
      scheduleApply();
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isZoomUiTarget(e.target)) return;

      if (e.touches.length === 2) {
        const [t1, t2] = [e.touches[0], e.touches[1]];
        const mid = getTouchMidpoint(t1, t2);
        state.pinching = true;
        state.oneFingerActive = false;
        state.startDist = Math.max(12, getTouchDistance(t1, t2));
        state.startZoom = state.zoom;
        state.startMidX = mid.x;
        state.startMidY = mid.y;
        state.startPanX = state.panX;
        state.startPanY = state.panY;
        return;
      }

      if (e.touches.length === 1 && state.zoom > 1.02 && !isInteractiveDragTarget(e.target)) {
        state.oneFingerActive = true;
        state.lastX = e.touches[0].clientX;
        state.lastY = e.touches[0].clientY;
      } else {
        state.oneFingerActive = false;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (isZoomUiTarget(e.target)) return;

      if (e.touches.length === 2) {
        const [t1, t2] = [e.touches[0], e.touches[1]];
        if (!state.pinching) {
          const mid = getTouchMidpoint(t1, t2);
          state.pinching = true;
          state.startDist = Math.max(12, getTouchDistance(t1, t2));
          state.startZoom = state.zoom;
          state.startMidX = mid.x;
          state.startMidY = mid.y;
          state.startPanX = state.panX;
          state.startPanY = state.panY;
        }

        if (e.cancelable) e.preventDefault();

        const dist = Math.max(12, getTouchDistance(t1, t2));
        const mid = getTouchMidpoint(t1, t2);
        const rawZoom = state.startZoom * (dist / state.startDist);
        const nextZoom = clamp(rawZoom, MIN_ZOOM, MAX_ZOOM);

        if (nextZoom <= 1) {
          state.zoom = nextZoom;
          state.panX = 0;
          state.panY = 0;
        } else {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          const contentX = (state.startMidX - state.startPanX) / state.startZoom;
          const contentY = (state.startMidY - state.startPanY) / state.startZoom;
          const clamped = clampPan(
            mid.x - contentX * nextZoom,
            mid.y - contentY * nextZoom,
            nextZoom,
            vw,
            vh
          );
          state.zoom = nextZoom;
          state.panX = clamped.x;
          state.panY = clamped.y;
        }

        scheduleApply();
        return;
      }

      if (e.touches.length === 1 && state.oneFingerActive && state.zoom > 1.02) {
        const tx = e.touches[0].clientX;
        const ty = e.touches[0].clientY;
        const dx = tx - state.lastX;
        const dy = ty - state.lastY;
        state.lastX = tx;
        state.lastY = ty;

        if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
        if (canScrollInDirection(e.target, dx, dy)) return;

        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const next = clampPan(state.panX + dx, state.panY + dy, state.zoom, vw, vh);
        const moved = Math.abs(next.x - state.panX) > 0.2 || Math.abs(next.y - state.panY) > 0.2;
        if (moved) {
          state.panX = next.x;
          state.panY = next.y;
          if (e.cancelable) e.preventDefault();
          scheduleApply();
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.touches.length < 2 && state.pinching) {
        state.pinching = false;
        if (Math.abs(state.zoom - 1) <= SNAP_EPSILON) {
          state.zoom = 1;
          state.panX = 0;
          state.panY = 0;
          scheduleApply();
        }
      }

      if (e.touches.length === 1 && state.zoom > 1.02 && !isInteractiveDragTarget(e.target)) {
        state.oneFingerActive = true;
        state.lastX = e.touches[0].clientX;
        state.lastY = e.touches[0].clientY;
      } else {
        state.oneFingerActive = false;
      }
    };

    const onGesturePrevent = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      if (e.cancelable) e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.004);
      setZoomAroundPoint(state.zoom * factor, e.clientX, e.clientY, false);
    };

    const updateVisualViewport = () => {
      const vv = window.visualViewport;
      const html = document.documentElement;
      if (!vv) return;
      const inset = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      if (inset > 60) {
        html.classList.add('keyboard-open');
        html.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
        html.style.setProperty('--vv-top', `${Math.round(vv.offsetTop)}px`);
        html.style.setProperty('--keyboard-inset', `${inset}px`);
      } else {
        html.classList.remove('keyboard-open');
        html.style.removeProperty('--vvh');
        html.style.removeProperty('--vv-top');
        html.style.removeProperty('--keyboard-inset');
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target;
      if (
        !(target instanceof HTMLElement) ||
        !target.matches('input, select, textarea') ||
        target.matches('input[type="checkbox"], input[type="radio"], input[type="range"]')
      ) {
        return;
      }
      if (!target.closest('[role="dialog"]')) return;
      window.setTimeout(() => {
        try {
          target.scrollIntoView({ block: 'center', behavior: 'smooth' });
        } catch {
          // Ignore older browser scroll errors
        }
      }, 280);
    };

    const onResize = () => {
      updateVisualViewport();
      const clamped = clampPan(state.panX, state.panY, state.zoom, window.innerWidth, window.innerHeight);
      state.panX = clamped.x;
      state.panY = clamped.y;
      scheduleApply();
    };

    const onProgrammaticZoom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode: 'reset' | 'delta'; delta?: number }>).detail;
      if (!detail) return;
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      if (detail.mode === 'reset') {
        state.zoom = 1;
        state.panX = 0;
        state.panY = 0;
        scheduleApply();
      } else if (typeof detail.delta === 'number') {
        setZoomAroundPoint(state.zoom + detail.delta, cx, cy, true);
      }
    };

    updateVisualViewport();
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    window.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    window.addEventListener('gesturestart', onGesturePrevent, { passive: false });
    window.addEventListener('gesturechange', onGesturePrevent, { passive: false });
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.addEventListener('focusin', onFocusIn);
    window.addEventListener('cely:zoom-control', onProgrammaticZoom);
    const vv = window.visualViewport;
    if (vv) {
      vv.addEventListener('resize', updateVisualViewport);
      vv.addEventListener('scroll', updateVisualViewport);
    }

    return () => {
      if (state.rafId) window.cancelAnimationFrame(state.rafId);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEndOrCancel);
      window.removeEventListener('touchcancel', onTouchEndOrCancel);
      window.removeEventListener('gesturestart', onGesturePrevent);
      window.removeEventListener('gesturechange', onGesturePrevent);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('cely:zoom-control', onProgrammaticZoom);
      if (vv) {
        vv.removeEventListener('resize', updateVisualViewport);
        vv.removeEventListener('scroll', updateVisualViewport);
      }
      const html = document.documentElement;
      html.classList.remove('keyboard-open');
      html.style.removeProperty('--vvh');
      html.style.removeProperty('--vv-top');
      html.style.removeProperty('--keyboard-inset');
      root.style.transform = '';
      root.style.transformOrigin = '';
      root.style.width = '';
      root.style.height = '';
      root.style.maxWidth = '';
      root.style.maxHeight = '';
      root.style.willChange = '';
    };
  }, []);

  if (displayPct === 100 || typeof document === 'undefined') {
    return null;
  }

  const dispatchZoom = (detail: { mode: 'reset' | 'delta'; delta?: number }) => {
    window.dispatchEvent(new CustomEvent('cely:zoom-control', { detail }));
  };

  return createPortal(
    <div
      data-zoom-ui="true"
      className="fixed top-[max(0.45rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-0.5 px-1.5 py-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]/95 shadow-[0_4px_14px_rgba(74,46,27,0.22)] backdrop-blur-xs select-none"
      role="group"
      aria-label="Control de zoom"
    >
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'delta', delta: -STEP_ZOOM })}
        disabled={displayPct <= Math.round(MIN_ZOOM * 100)}
        className="w-7 h-7 rounded-full flex items-center justify-center text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 disabled:opacity-35 cursor-pointer"
        aria-label="Achicar pantalla"
      >
        <Minus className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'reset' })}
        className="px-2 h-7 rounded-full font-numeric font-bold text-xs text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 cursor-pointer"
        aria-label="Volver al 100%"
        title="Volver al tamaño normal (100%)"
      >
        {displayPct}%
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'delta', delta: STEP_ZOOM })}
        disabled={displayPct >= Math.round(MAX_ZOOM * 100)}
        className="w-7 h-7 rounded-full flex items-center justify-center text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 disabled:opacity-35 cursor-pointer"
        aria-label="Agrandar pantalla"
      >
        <Plus className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'reset' })}
        className="w-7 h-7 rounded-full flex items-center justify-center text-[#7B583E] hover:bg-[#FCE79C]/60 active:scale-95 cursor-pointer"
        aria-label="Restablecer zoom"
      >
        <RotateCcw className="w-3.5 h-3.5" />
      </button>
    </div>,
    document.body
  );
}
