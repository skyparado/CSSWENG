import { describe, it, expect } from 'vitest';
import { DEVICE_LABEL, STAGES, TROUBLESHOOTING, guideSteps, type Device } from './kioskGuide';

describe('tablet lock guide content', () => {
  const devices = Object.keys(DEVICE_LABEL) as Device[];

  it.each(devices)('has steps with text for every stage on %s', (device) => {
    for (const { value } of STAGES) {
      const steps = guideSteps(device, value);
      expect(steps.length).toBeGreaterThan(0);
      for (const s of steps) expect(s.title.trim()).not.toBe('');
    }
  });

  it.each(devices)('on %s, each patient starts from a new link and ends with the review queue', (device) => {
    expect(guideSteps(device, 'patient')[0].title).toContain('Start intake session');
    const done = guideSteps(device, 'done');
    expect(done[done.length - 1].path).toContain('Review queue');
  });

  it('covers the "Please see the secretary" message', () => {
    expect(TROUBLESHOOTING.some((t) => t.problem.includes('Please see the secretary'))).toBe(true);
  });
});
