import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Minus, Plus, RotateCcw } from 'lucide-react';

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 2.8;
const SOFT_OVERSTRETCH = 0.1;
const SNAP_EPSILON = 0.07;
const STEP_ZOOM = 0.2;
const SETTLE_MS = 190;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function rubberBand(value: number, min: number, max: number): number {
  if (value < min) {
    const over = min - value;
    return min - Math.min(SOFT_OVERSTRETCH, over * 0.25);
  }
  if (value > max) {
    const over = value - max;
    return max + Math.min(SOFT_OVERSTRETCH, over * 0.25);
  }
  return value;
}

function getBaseViewport(): { vw: number; vh: number } {
  const de = document.documentElement;
  const vw = Math.max(1, de.clientWidth || window.innerWidth);
  const vh = Math.max(1, de.clientHeight || window.innerHeight);
  return { vw, vh };
}

function getTouchDistance(t1: Touch, t2: Touch): number {
  return Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
}

function getTouchMidpoint(t1: Touch, t2: Touch): { x: number; y: number } {
  return {
    x: (t1.clientX + t2.clientX) / 2,
    y: (t1.clientY + t2.clientY) / 2,
  };
}

function findTouchById(list: TouchList, id: number | null): Touch | null {
  if (id === null) return null;
  for (let i = 0; i < list.length; i += 1) {
    if (list[i].identifier === id) return list[i];
  }
  return null;
}

/**
 * Computes pan bounds for ANY (zoom, layoutZoom) pair.
 * Because #root's CSS box is (vw / layoutZoom) x (vh / layoutZoom):
 * - renderedW = (vw / layoutZoom) * zoom
 * - When renderedW <= vw, content stays centered (0 when zoom === layoutZoom!)
 * - When renderedW > vw, pan stays strictly inside [vw - renderedW, 0] with zero empty gaps.
 */
function computePan(
  rawPanX: number,
  rawPanY: number,
  zoom: number,
  layoutZoom: number,
  vw: number,
  vh: number
): { x: number; y: number } {
  const renderedW = (vw / layoutZoom) * zoom;
  const renderedH = (vh / layoutZoom) * zoom;
  const x =
    renderedW <= vw + 0.5 ? (vw - renderedW) / 2 : clamp(rawPanX, vw - renderedW, 0);
  const y =
    renderedH <= vh + 0.5 ? (vh - renderedH) / 2 : clamp(rawPanY, vh - renderedH, 0);
  return { x, y };
}

function isZoomUiTarget(target: EventTarget | null): boolean {
  return target instanceof Element && Boolean(target.closest('[data-zoom-ui="true"]'));
}

function isInteractiveDragTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return Boolean(
    target.closest('input[type="range"], .kawaii-slider, textarea, [contenteditable="true"]')
  );
}

function canScrollInDirection(target: EventTarget | null, dx: number, dy: number): boolean {
  if (!(target instanceof Element)) return false;
  const horizontal = Math.abs(dx) > Math.abs(dy);
  let node: Element | null = target;

  while (node && node !== document.body && node !== document.documentElement) {
    if (node.id === 'root') break;
    const style = window.getComputedStyle(node);
    if (horizontal) {
      const ox = style.overflowX;
      if ((ox === 'auto' || ox === 'scroll') && node.scrollWidth > node.clientWidth + 2) {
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
      layoutZoom: 1,
      panX: 0,
      panY: 0,
      animating: false,
      pinching: false,
      pinchId1: null as number | null,
      pinchId2: null as number | null,
      startDist: 0,
      startZoom: 1,
      startMidX: 0,
      startMidY: 0,
      startPanX: 0,
      startPanY: 0,
      panId: null as number | null,
      lastX: 0,
      lastY: 0,
      rafId: 0 as number,
      settleTimer: 0 as number,
      lastReportedPct: 100,
    };

    const clearTransitionTimer = () => {
      if (state.settleTimer) {
        window.clearTimeout(state.settleTimer);
        state.settleTimer = 0;
      }
      state.animating = false;
    };

    const resetRootStylesClean = () => {
      root.style.transition = '';
      root.style.transform = '';
      root.style.transformOrigin = '';
      root.style.width = '';
      root.style.height = '';
      root.style.maxWidth = '';
      root.style.maxHeight = '';
      root.style.willChange = '';
    };

    /**
     * Reads the live on-screen transform matrix when a new gesture interrupts an animation,
     * so pinching again never jumps visually.
     */
    const syncStateFromComputedTransform = () => {
      if (!state.animating) return;
      clearTransitionTimer();
      const computed = window.getComputedStyle(root).transform;
      root.style.transition = '';
      if (computed && computed !== 'none') {
        try {
          const m = new DOMMatrixReadOnly(computed);
          if (Number.isFinite(m.a) && m.a > 0.2) {
            const { vw, vh } = getBaseViewport();
            state.zoom = clamp(m.a, MIN_ZOOM - SOFT_OVERSTRETCH, MAX_ZOOM + SOFT_OVERSTRETCH);
            const clamped = computePan(m.e, m.f, state.zoom, state.layoutZoom, vw, vh);
            state.panX = clamped.x;
            state.panY = clamped.y;
            root.style.transformOrigin = '0 0';
            root.style.transform = `translate3d(${state.panX.toFixed(2)}px, ${state.panY.toFixed(2)}px, 0) scale(${state.zoom.toFixed(4)})`;
          }
        } catch {
          // Ignore matrix parse issues on older WebViews
        }
      }
    };

    const applyStylesNow = (animate = false) => {
      const { zoom, layoutZoom, panX, panY } = state;
      clearTransitionTimer();

      const isDefault = Math.abs(zoom - 1) < 0.001 && Math.abs(layoutZoom - 1) < 0.001;

      if (layoutZoom < 0.999) {
        const pctSize = `${(100 / layoutZoom).toFixed(4)}%`;
        root.style.width = pctSize;
        root.style.height = pctSize;
        root.style.maxWidth = 'none';
        root.style.maxHeight = 'none';
      } else {
        root.style.width = '';
        root.style.height = '';
        root.style.maxWidth = '';
        root.style.maxHeight = '';
      }

      if (animate) {
        state.animating = true;
        root.style.transition = `transform ${SETTLE_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        state.settleTimer = window.setTimeout(() => {
          state.settleTimer = 0;
          state.animating = false;
          root.style.transition = '';
          if (Math.abs(state.zoom - 1) < 0.001 && Math.abs(state.layoutZoom - 1) < 0.001) {
            resetRootStylesClean();
          }
        }, SETTLE_MS + 24);
      } else {
        root.style.transition = '';
      }

      if (isDefault && !animate) {
        resetRootStylesClean();
      } else {
        root.style.transformOrigin = '0 0';
        root.style.transform = `translate3d(${panX.toFixed(2)}px, ${panY.toFixed(2)}px, 0) scale(${zoom.toFixed(4)})`;
        root.style.willChange = 'transform';
      }

      const pct = Math.round(clamp(zoom, MIN_ZOOM, MAX_ZOOM) * 100);
      if (pct !== state.lastReportedPct) {
        state.lastReportedPct = pct;
        setDisplayPct(pct);
      }
    };

    const scheduleApply = () => {
      if (state.rafId) return;
      state.rafId = window.requestAnimationFrame(() => {
        state.rafId = 0;
        applyStylesNow(false);
      });
    };

    const anchorPinch = (t1: Touch, t2: Touch) => {
      syncStateFromComputedTransform();
      const mid = getTouchMidpoint(t1, t2);
      state.pinching = true;
      state.pinchId1 = t1.identifier;
      state.pinchId2 = t2.identifier;
      state.panId = null;
      state.startDist = Math.max(28, getTouchDistance(t1, t2));
      state.startZoom = state.zoom;
      state.startMidX = mid.x;
      state.startMidY = mid.y;
      state.startPanX = state.panX;
      state.startPanY = state.panY;
      root.style.transition = '';
    };

    /**
     * Normalizes layoutZoom ONLY when settled (on finger lift or button tap) so:
     * - While pinching, zero layout reflow happens (smooth 60fps!)
     * - Once settled at < 100%, #root fills 100% of the screen edge-to-edge with zero empty margins!
     * - Once settled near 100%, ALL inline styles are cleanly removed so the screen is pristine!
     */
    const settleToZoom = (
      targetZoomRaw: number,
      focalX: number,
      focalY: number,
      { snap = true, allowAnimate = true } = {}
    ) => {
      if (state.rafId) {
        window.cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }

      const { vw, vh } = getBaseViewport();
      const prevZoom = state.zoom;
      const prevLayout = state.layoutZoom;

      let targetZoom = clamp(targetZoomRaw, MIN_ZOOM, MAX_ZOOM);
      if (snap && Math.abs(targetZoom - 1) <= SNAP_EPSILON) {
        targetZoom = 1;
      }

      const nextLayout = targetZoom < 0.999 ? targetZoom : 1;
      const layoutChanged = Math.abs(nextLayout - prevLayout) > 0.002;

      if (targetZoom === 1) {
        state.zoom = 1;
        state.layoutZoom = 1;
        state.panX = 0;
        state.panY = 0;
        applyStylesNow(allowAnimate && !layoutChanged);
        return;
      }

      if (targetZoom < 1) {
        // Full-bleed edge-to-edge zoomed-out screen (zero empty borders!)
        state.zoom = targetZoom;
        state.layoutZoom = nextLayout;
        state.panX = 0;
        state.panY = 0;
        applyStylesNow(false);
        return;
      }

      // targetZoom > 1: ensure layoutZoom is back to 1 and keep focal point aligned
      state.layoutZoom = 1;
      const contentX = (focalX - state.panX) / prevZoom;
      const contentY = (focalY - state.panY) / prevZoom;
      const rawPanX = layoutChanged ? (vw - vw * targetZoom) / 2 : focalX - contentX * targetZoom;
      const rawPanY = layoutChanged ? (vh - vh * targetZoom) / 2 : focalY - contentY * targetZoom;
      const nextPan = computePan(rawPanX, rawPanY, targetZoom, 1, vw, vh);
      state.zoom = targetZoom;
      state.panX = nextPan.x;
      state.panY = nextPan.y;
      applyStylesNow(allowAnimate && !layoutChanged);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isZoomUiTarget(e.target)) return;

      if (e.touches.length >= 2) {
        anchorPinch(e.touches[0], e.touches[1]);
        return;
      }

      if (e.touches.length === 1) {
        syncStateFromComputedTransform();
        const { vw, vh } = getBaseViewport();
        const canPan =
          (vw / state.layoutZoom) * state.zoom > vw + 2 ||
          (vh / state.layoutZoom) * state.zoom > vh + 2;
        if (canPan && !isInteractiveDragTarget(e.target)) {
          state.panId = e.touches[0].identifier;
          state.lastX = e.touches[0].clientX;
          state.lastY = e.touches[0].clientY;
        } else {
          state.panId = null;
        }
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (isZoomUiTarget(e.target)) return;

      if (e.touches.length >= 2) {
        let t1 = findTouchById(e.touches, state.pinchId1);
        let t2 = findTouchById(e.touches, state.pinchId2);

        if (!state.pinching || !t1 || !t2) {
          anchorPinch(e.touches[0], e.touches[1]);
          t1 = e.touches[0];
          t2 = e.touches[1];
        }

        if (e.cancelable) e.preventDefault();

        const dist = Math.max(28, getTouchDistance(t1, t2));
        const mid = getTouchMidpoint(t1, t2);
        const rawZoom = state.startZoom * (dist / state.startDist);
        const nextZoom = rubberBand(rawZoom, MIN_ZOOM, MAX_ZOOM);

        const { vw, vh } = getBaseViewport();
        const contentX = (state.startMidX - state.startPanX) / state.startZoom;
        const contentY = (state.startMidY - state.startPanY) / state.startZoom;
        const nextPan = computePan(
          mid.x - contentX * nextZoom,
          mid.y - contentY * nextZoom,
          nextZoom,
          state.layoutZoom,
          vw,
          vh
        );
        state.zoom = nextZoom;
        state.panX = nextPan.x;
        state.panY = nextPan.y;

        scheduleApply();
        return;
      }

      if (e.touches.length === 1) {
        const { vw, vh } = getBaseViewport();
        const canPan =
          (vw / state.layoutZoom) * state.zoom > vw + 2 ||
          (vh / state.layoutZoom) * state.zoom > vh + 2;
        if (!canPan) return;

        const touch = findTouchById(e.touches, state.panId) || e.touches[0];
        if (!touch) return;
        if (state.panId !== touch.identifier) {
          state.panId = touch.identifier;
          state.lastX = touch.clientX;
          state.lastY = touch.clientY;
          return;
        }

        const dx = touch.clientX - state.lastX;
        const dy = touch.clientY - state.lastY;
        state.lastX = touch.clientX;
        state.lastY = touch.clientY;

        if (Math.abs(dx) < 0.4 && Math.abs(dy) < 0.4) return;
        if (isInteractiveDragTarget(e.target)) return;
        if (canScrollInDirection(e.target, dx, dy)) return;

        const next = computePan(
          state.panX + dx,
          state.panY + dy,
          state.zoom,
          state.layoutZoom,
          vw,
          vh
        );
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
      if (state.pinching && e.touches.length < 2) {
        const focalX = state.startMidX;
        const focalY = state.startMidY;
        state.pinching = false;
        state.pinchId1 = null;
        state.pinchId2 = null;
        settleToZoom(state.zoom, focalX, focalY, { snap: true, allowAnimate: true });
      }

      if (e.touches.length === 1) {
        const { vw, vh } = getBaseViewport();
        const canPan =
          (vw / state.layoutZoom) * state.zoom > vw + 2 ||
          (vh / state.layoutZoom) * state.zoom > vh + 2;
        if (canPan && !isInteractiveDragTarget(e.target)) {
          state.panId = e.touches[0].identifier;
          state.lastX = e.touches[0].clientX;
          state.lastY = e.touches[0].clientY;
        } else {
          state.panId = null;
        }
      } else {
        state.panId = null;
      }
    };

    const onGesturePrevent = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      if (e.cancelable) e.preventDefault();
      const factor = Math.exp(-e.deltaY * 0.005);
      settleToZoom(state.zoom * factor, e.clientX, e.clientY, {
        snap: false,
        allowAnimate: false,
      });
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
      const { vw, vh } = getBaseViewport();
      const next = computePan(state.panX, state.panY, state.zoom, state.layoutZoom, vw, vh);
      state.panX = next.x;
      state.panY = next.y;
      scheduleApply();
    };

    const onProgrammaticZoom = (ev: Event) => {
      const detail = (ev as CustomEvent<{ mode: 'reset' | 'delta'; delta?: number }>).detail;
      if (!detail) return;
      syncStateFromComputedTransform();
      const { vw, vh } = getBaseViewport();
      if (detail.mode === 'reset') {
        settleToZoom(1, vw / 2, vh / 2, { snap: false, allowAnimate: true });
      } else if (typeof detail.delta === 'number') {
        settleToZoom(state.zoom + detail.delta, vw / 2, vh / 2, {
          snap: true,
          allowAnimate: true,
        });
      }
    };

    updateVisualViewport();
    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    document.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    document.addEventListener('touchend', onTouchEndOrCancel, { passive: true, capture: true });
    document.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true, capture: true });
    document.addEventListener('gesturestart', onGesturePrevent, { passive: false, capture: true });
    document.addEventListener('gesturechange', onGesturePrevent, { passive: false, capture: true });
    document.addEventListener('gestureend', onGesturePrevent, { passive: false, capture: true });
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
      clearTransitionTimer();
      document.removeEventListener('touchstart', onTouchStart, true);
      document.removeEventListener('touchmove', onTouchMove, true);
      document.removeEventListener('touchend', onTouchEndOrCancel, true);
      document.removeEventListener('touchcancel', onTouchEndOrCancel, true);
      document.removeEventListener('gesturestart', onGesturePrevent, true);
      document.removeEventListener('gesturechange', onGesturePrevent, true);
      document.removeEventListener('gestureend', onGesturePrevent, true);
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
      resetRootStylesClean();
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
      className="fixed top-[max(0.5rem,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-[9999] flex items-center gap-0.5 px-1.5 py-1 rounded-full border-2 border-[#4A2E1B] bg-[#FFFDF7]/95 shadow-[0_6px_18px_rgba(74,46,27,0.22)] backdrop-blur-sm select-none"
      role="group"
      aria-label="Control de zoom"
    >
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'delta', delta: -STEP_ZOOM })}
        disabled={displayPct <= Math.round(MIN_ZOOM * 100)}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 disabled:opacity-35 cursor-pointer"
        aria-label="Achicar pantalla"
      >
        <Minus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'reset' })}
        className="px-2.5 h-9 rounded-full font-numeric font-bold text-xs text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 cursor-pointer tabular-nums"
        aria-label="Volver al 100%"
        title="Volver al tamaño normal (100%)"
      >
        {displayPct}%
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'delta', delta: STEP_ZOOM })}
        disabled={displayPct >= Math.round(MAX_ZOOM * 100)}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#4A2E1B] hover:bg-[#FCE79C]/60 active:scale-95 disabled:opacity-35 cursor-pointer"
        aria-label="Agrandar pantalla"
      >
        <Plus className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => dispatchZoom({ mode: 'reset' })}
        className="w-9 h-9 rounded-full flex items-center justify-center text-[#7B583E] hover:bg-[#FCE79C]/60 active:scale-95 cursor-pointer"
        aria-label="Restablecer zoom"
      >
        <RotateCcw className="w-4 h-4" />
      </button>
    </div>,
    document.body
  );
}
