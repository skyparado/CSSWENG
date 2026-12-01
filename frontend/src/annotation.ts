import type { Shape } from './imageApi';

/**
 * Pure helpers for the S09 drawing screen, kept out of the component so they
 * can be unit tested without a canvas.
 */

/** A shape on screen. The id is for React and selection only, never saved. */
export type Drawn = Shape & { id: string };

export function withIds(shapes: readonly Shape[], makeId: () => string): Drawn[] {
  return shapes.map(shape => ({ ...shape, id: makeId() }));
}

/** The saved form: the same shapes without their screen-only ids. */
export function withoutIds(shapes: readonly Drawn[]): Shape[] {
  return shapes.map(({ id: _id, ...shape }) => shape as Shape);
}

/** Move a shape by (dx, dy) in image pixels. */
export function translate<T extends Shape>(shape: T, dx: number, dy: number): T {
  if (shape.kind === 'pen' || shape.kind === 'arrow') {
    return { ...shape, points: shape.points.map((v, i) => v + (i % 2 === 0 ? dx : dy)) };
  }
  return { ...shape, x: shape.x + dx, y: shape.y + dy };
}

/** An ellipse that fits the box dragged from one corner to the other. */
export function ellipseFromCorners(
  a: readonly [number, number],
  b: readonly [number, number],
): { x: number; y: number; radiusX: number; radiusY: number } {
  return {
    x: (a[0] + b[0]) / 2,
    y: (a[1] + b[1]) / 2,
    radiusX: Math.abs(b[0] - a[0]) / 2,
    radiusY: Math.abs(b[1] - a[1]) / 2,
  };
}

/**
 * The outline drawn around a label: dark around light text, light around dark
 * text, so a label stays readable over any part of the photo.
 */
export function outlineFor(color: string): string {
  let hex = color.replace('#', '');
  if (hex.length === 3 || hex.length === 4) hex = [...hex.slice(0, 3)].map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const linear = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.4 ? '#000000' : '#ffffff';
}

/* ------------------------------ Undo / redo ------------------------------- */

/** How many steps Undo can go back. */
export const HISTORY_LIMIT = 100;

export interface History {
  past: Drawn[][];
  present: Drawn[];
  future: Drawn[][];
}

export type HistoryAction =
  /**
   * A finished change: it can be undone. A function gets the latest shapes,
   * so quick pointer events never build on a stale copy.
   */
  | { type: 'commit'; shapes: Drawn[] | ((present: Drawn[]) => Drawn[]) }
  /** Live update while a stroke is drawn; the stroke's commit covers it. */
  | { type: 'live'; update: (shapes: Drawn[]) => Drawn[] }
  /**
   * Drop the change just committed, as if it never happened (a cancelled
   * stroke), but only if `when` (given the latest shapes) agrees.
   */
  | { type: 'cancel'; when?: (present: Drawn[]) => boolean }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Start over from these shapes, with nothing to undo (opening a saved layer). */
  | { type: 'reset'; shapes: Drawn[] };

export const emptyHistory: History = { past: [], present: [], future: [] };

export function historyReducer(state: History, action: HistoryAction): History {
  switch (action.type) {
    case 'commit': {
      const next = typeof action.shapes === 'function' ? action.shapes(state.present) : action.shapes;
      if (next === state.present) return state;
      return {
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        present: next,
        future: [],
      };
    }
    case 'live':
      return { ...state, present: action.update(state.present) };
    case 'cancel': {
      const previous = state.past[state.past.length - 1];
      if (!previous || (action.when && !action.when(state.present))) return state;
      return { ...state, past: state.past.slice(0, -1), present: previous };
    }
    case 'undo': {
      const previous = state.past[state.past.length - 1];
      if (previous) {
        return { past: state.past.slice(0, -1), present: previous, future: [state.present, ...state.future] };
      }
      // A reopened layer has no history of its own; Undo then takes off its
      // marks one at a time, newest first, as it always has.
      if (state.present.length === 0) return state;
      return { past: [], present: state.present.slice(0, -1), future: [state.present, ...state.future] };
    }
    case 'redo': {
      const [next, ...rest] = state.future;
      if (!next) return state;
      return { past: [...state.past, state.present].slice(-HISTORY_LIMIT), present: next, future: rest };
    }
    case 'reset':
      return { past: [], present: action.shapes, future: [] };
  }
}

export function canUndo(state: History): boolean {
  return state.past.length > 0 || state.present.length > 0;
}

export function canRedo(state: History): boolean {
  return state.future.length > 0;
}

/* --------------------------------- Zoom ----------------------------------- */

export const MIN_ZOOM = 1;
export const MAX_ZOOM = 8;

export function clampZoom(zoom: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

/**
 * Keep the zoomed image covering the canvas: no grey gap at any edge.
 * `pan` is where the image's top-left corner sits on the canvas, so it runs
 * from 0 (left edge showing) to view - content (right edge showing).
 */
export function clampPan(pan: { x: number; y: number }, view: { width: number; height: number }, zoom: number) {
  const limit = (value: number, size: number) => Math.min(0, Math.max(size - size * zoom, value));
  return { x: limit(pan.x, view.width), y: limit(pan.y, view.height) };
}

/**
 * The pan that keeps the image point under `anchor` (canvas pixels) in place
 * while zooming from `from` to `to`.
 */
export function zoomAround(
  pan: { x: number; y: number },
  anchor: { x: number; y: number },
  from: number,
  to: number,
): { x: number; y: number } {
  const ratio = to / from;
  return { x: anchor.x - (anchor.x - pan.x) * ratio, y: anchor.y - (anchor.y - pan.y) * ratio };
}
