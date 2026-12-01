import { describe, expect, it } from 'vitest';
import {
  canRedo,
  canUndo,
  clampPan,
  ellipseFromCorners,
  emptyHistory,
  historyReducer,
  HISTORY_LIMIT,
  outlineFor,
  translate,
  withIds,
  withoutIds,
  zoomAround,
  type Drawn,
  type History,
} from './annotation';

const pen = (id: string) => ({ id, kind: 'pen' as const, points: [0, 0, 1, 1], color: '#e23b3b', width: 4 }) satisfies Drawn;

describe('ids', () => {
  it('are added for the screen and left out of what is saved', () => {
    let n = 0;
    const saved = [{ kind: 'text' as const, x: 1, y: 2, text: 'Drusen', color: '#111111', fontSize: 24 }];
    const drawn = withIds(saved, () => `id-${++n}`);
    expect(drawn[0]!.id).toBe('id-1');
    expect(withoutIds(drawn)).toEqual(saved);
  });
});

describe('translate', () => {
  it('moves every point of a line', () => {
    expect(translate(pen('a'), 10, -5).points).toEqual([10, -5, 11, -4]);
  });
  it('moves a label and a circle by their position', () => {
    const label = translate({ kind: 'text', x: 5, y: 5, text: 'x', color: '#fff', fontSize: 12 }, 3, 4);
    expect([label.x, label.y]).toEqual([8, 9]);
    const circle = translate({ kind: 'circle', x: 0, y: 0, radiusX: 2, radiusY: 3, color: '#fff', width: 2 }, -1, 1);
    expect(circle).toMatchObject({ x: -1, y: 1, radiusX: 2, radiusY: 3 });
  });
});

describe('ellipseFromCorners', () => {
  it('fits the box whichever way it was dragged', () => {
    expect(ellipseFromCorners([10, 40], [30, 20])).toEqual({ x: 20, y: 30, radiusX: 10, radiusY: 10 });
  });
});

describe('outlineFor', () => {
  it('outlines light text in black and dark text in white', () => {
    expect(outlineFor('#ffffff')).toBe('#000000');
    expect(outlineFor('#f5a524')).toBe('#000000');
    expect(outlineFor('#111111')).toBe('#ffffff');
    expect(outlineFor('#1e5fb4')).toBe('#ffffff');
    expect(outlineFor('#fff')).toBe('#000000');
  });
});

describe('historyReducer', () => {
  it('undoes and redoes committed changes', () => {
    let state = historyReducer(emptyHistory, { type: 'commit', shapes: [pen('a')] });
    state = historyReducer(state, { type: 'commit', shapes: [pen('a'), pen('b')] });
    state = historyReducer(state, { type: 'undo' });
    expect(state.present.map(s => s.id)).toEqual(['a']);
    expect(canRedo(state)).toBe(true);
    state = historyReducer(state, { type: 'redo' });
    expect(state.present.map(s => s.id)).toEqual(['a', 'b']);
    expect(canRedo(state)).toBe(false);
  });

  it('forgets redo once something new is drawn', () => {
    let state = historyReducer(emptyHistory, { type: 'commit', shapes: [pen('a')] });
    state = historyReducer(state, { type: 'undo' });
    state = historyReducer(state, { type: 'commit', shapes: [pen('b')] });
    expect(canRedo(state)).toBe(false);
  });

  it('folds live stroke updates into the stroke\'s one undo step', () => {
    let state = historyReducer(emptyHistory, { type: 'commit', shapes: [pen('a')] });
    state = historyReducer(state, { type: 'live', update: list => list.map(s => ({ ...s, width: 9 })) });
    expect(state.past).toHaveLength(1);
    state = historyReducer(state, { type: 'undo' });
    expect(state.present).toEqual([]);
  });

  it('cancels a stroke without leaving anything to redo', () => {
    let state = historyReducer(emptyHistory, { type: 'commit', shapes: [pen('a')] });
    state = historyReducer(state, { type: 'cancel' });
    expect(state).toEqual({ past: [], present: [], future: [] });
  });

  it('takes marks off a reopened layer one at a time', () => {
    let state: History = historyReducer(emptyHistory, { type: 'reset', shapes: [pen('a'), pen('b')] });
    expect(canUndo(state)).toBe(true);
    state = historyReducer(state, { type: 'undo' });
    expect(state.present.map(s => s.id)).toEqual(['a']);
    state = historyReducer(state, { type: 'redo' });
    expect(state.present.map(s => s.id)).toEqual(['a', 'b']);
  });

  it('brings marks back after Clear', () => {
    let state = historyReducer(emptyHistory, { type: 'reset', shapes: [pen('a')] });
    state = historyReducer(state, { type: 'commit', shapes: [] });
    expect(canUndo(state)).toBe(true);
    state = historyReducer(state, { type: 'undo' });
    expect(state.present.map(s => s.id)).toEqual(['a']);
  });

  it('keeps a bounded history', () => {
    let state = emptyHistory;
    for (let i = 0; i < HISTORY_LIMIT + 20; i++) state = historyReducer(state, { type: 'commit', shapes: [pen(String(i))] });
    expect(state.past).toHaveLength(HISTORY_LIMIT);
  });
});

describe('zoom', () => {
  const view = { width: 400, height: 300 };
  it('never shows a gap past the image edge', () => {
    expect(clampPan({ x: 50, y: 50 }, view, 2)).toEqual({ x: 0, y: 0 });
    expect(clampPan({ x: -900, y: -900 }, view, 2)).toEqual({ x: -400, y: -300 });
    expect(clampPan({ x: -10, y: -10 }, view, 1)).toEqual({ x: 0, y: 0 });
  });
  it('keeps the point under the fingers in place', () => {
    const pan = zoomAround({ x: 0, y: 0 }, { x: 100, y: 100 }, 1, 2);
    expect(pan).toEqual({ x: -100, y: -100 });
    // The image point at (100,100) is still drawn at canvas (100,100).
    expect(pan.x + 100 * 2).toBe(100);
  });
});
