import { describe, expect, it } from 'vitest';
import { drawingSchema } from './clinicalImage';

const drawing = (shape: unknown) => ({ schema: 1, width: 800, height: 600, shapes: [shape] });

describe('drawingSchema', () => {
  it('accepts a circle', () => {
    expect(drawingSchema.safeParse(drawing({ kind: 'circle', x: 10, y: 20, radiusX: 5, radiusY: 8, color: '#111111', width: 4 })).success).toBe(true);
  });
  it('rejects a circle with a negative radius', () => {
    expect(drawingSchema.safeParse(drawing({ kind: 'circle', x: 10, y: 20, radiusX: -5, radiusY: 8, color: '#111111', width: 4 })).success).toBe(false);
  });
  it('accepts black ink', () => {
    expect(drawingSchema.safeParse(drawing({ kind: 'pen', points: [0, 0, 1, 1], color: '#111111', width: 4 })).success).toBe(true);
  });
});
