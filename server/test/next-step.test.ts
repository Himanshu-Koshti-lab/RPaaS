import { describe, expect, it } from 'vitest';
import { nextStep } from '../../client/src/components/releaseStatus';

const base = { needsRfc: true, evidence: { dev: 1, qa: 1 }, requestForChange: 'CHG1', window: 'completed' as const };

describe('next step once the window has passed', () => {
  it('shows Canceled for a canceled RFC, not Completed', () => {
    expect(nextStep({ ...base, rfcState: '4' })).toEqual({ label: 'Canceled', tone: 'danger' });
    expect(nextStep({ ...base, rfcState: '4', window: 'upcoming' })).toEqual({ label: 'Canceled', tone: 'danger' });
  });
  it('shows None for a closed RFC', () => {
    expect(nextStep({ ...base, rfcState: '3' })).toEqual({ label: 'None', tone: 'muted' });
  });
  it('asks to close or cancel an RFC still open after its window', () => {
    expect(nextStep({ ...base, rfcState: '-1' }).label).toBe('Window passed: close or cancel the RFC');
    expect(nextStep({ ...base, rfcState: '-3' }).tone).toBe('warn');
  });
  it('is Completed when there is no RFC', () => {
    expect(nextStep({ ...base, needsRfc: false, requestForChange: '' })).toEqual({ label: 'Completed', tone: 'ok' });
  });
});
